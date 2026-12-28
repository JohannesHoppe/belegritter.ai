/** Die Pannen D2 bis D5 aus docs/testszenarien.md im Testkonto. Legt je Lauf fünf Belege an und braucht für D4 und D5 ein angemeldetes Lexware-Fenster (`npm run login:testkonto`). */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { openBrowser } from '../../src/browser.ts';
import { bookVoucher, resolveOpen, type Booking } from '../../src/lexware/bookVoucher.ts';
import { LexwareError, type PublicApi } from '../../src/lexware/publicApi.ts';
import { readEntries } from '../../src/lexware/readBooks.ts';
import { checkAccount, NotSignedIn, readAssignments, readTransactions, releaseTransaction } from '../../src/lexware/transactions.ts';
import { parseSettings } from '../../src/settings.ts';
import { Logbook } from '../../src/storage/logbook.ts';
import { openTestAccount, testAccount } from '../../testdaten/testkonto.ts';

const run = String(Date.now()).slice(-7);
type Voucher = Record<string, unknown> & { voucherStatus: string; version: number; voucherNumber: string };
let api: PublicApi;
before(async () => { api = await openTestAccount(); });

const read = (id: string) => api.get<Voucher>(`/vouchers/${id}`);
async function create(number: string): Promise<Booking> {
  const { id } = await api.post<{ id: string }>('/vouchers', {
    type: 'purchaseinvoice', voucherStatus: 'unchecked', voucherNumber: `${number}-${run}`, voucherDate: '2026-12-01T00:00:00.000+01:00', dueDate: '2026-12-15T00:00:00.000+01:00',
    totalGrossAmount: 39.9, totalTaxAmount: 0, taxType: 'gross', useCollectiveContact: true, contactName: `Pannenhilfe ${run}`, voucherItems: [],
  });
  return { voucherId: id, supplier: `Pannenhilfe ${run}`, shares: [{ category: 'Telekommunikation', taxPercent: 19, grossCents: 3990, rule: 'Test' }], trigger: { kind: 'user', device: 'desktop' }, reason: 'Test' };
}
const offline = () => { throw new Error('Kein Internet'); };

test('D2: Verbindung bricht nach dem Schreiben ab: beim nächsten Start nachgesehen, nicht noch einmal gebucht', async () => {
  const booking = await create('D2a');
  const logbook = new Logbook(':memory:');
  let sent = false;
  const broken = {
    get: <T>(path: string): Promise<T> => (sent ? offline() : api.get<T>(path)),
    put: async <T>(path: string, body: unknown): Promise<T> => { await api.put(path, body); sent = true; return offline(); },
  };
  assert.equal((await bookVoucher(broken, logbook, booking)).outcome, 'unclear');
  const { version } = await read(booking.voucherId);
  assert.deepEqual((await resolveOpen(api, logbook)).map((r) => r.outcome), ['done']);
  assert.deepEqual([(await read(booking.voucherId)).version, logbook.unresolved().length], [version, 0]);
});

test('D2: Absturz vor dem Schreiben: der Beleg ist unverändert, und das steht fest', async () => {
  const booking = await create('D2b');
  const logbook = new Logbook(':memory:');
  let down = false;
  const broken = { get: <T>(path: string): Promise<T> => (down ? offline() : api.get<T>(path)), put: <T>(): Promise<T> => { down = true; return Promise.reject(new Error('Absturz')); } };
  assert.equal((await bookVoucher(broken, logbook, booking)).outcome, 'unclear');
  assert.deepEqual((await resolveOpen(api, logbook)).map((r) => r.outcome), ['failed']);
  assert.equal((await read(booking.voucherId)).voucherStatus, 'unchecked');
});

test('D3: der Nutzer bucht den Beleg im selben Moment selbst: seine Buchung bleibt stehen', async () => {
  const booking = await create('D3');
  const theirs = { ...booking, shares: booking.shares.map((s) => ({ ...s, category: 'Bürobedarf' })) };
  const racing = {
    get: <T>(path: string) => api.get<T>(path),
    put: async <T>(path: string, body: unknown): Promise<T> => {
      assert.equal((await bookVoucher(api, new Logbook(':memory:'), theirs)).outcome, 'done');
      return api.put<T>(path, body);
    },
  };
  const result = await bookVoucher(racing, new Logbook(':memory:'), booking);
  assert.equal(result.outcome, 'failed');
  assert.match(result.detail, /in der Zwischenzeit geändert/);
  const categories = await api.get<{ id: string; name: string }[]>('/posting-categories');
  const { voucherItems } = await api.get<{ voucherItems: { categoryId: string }[] }>(`/vouchers/${booking.voucherId}`);
  assert.deepEqual(voucherItems.map((i) => categories.find((c) => c.id === i.categoryId)?.name), ['Bürobedarf']);
});

test('D5: ein bezahlter Beleg wird nicht angefasst, und Belegritter sagt verständlich, warum', async () => {
  const paid = (await readEntries(api)).find((e) => e.type === 'purchaseinvoice' && ['paid', 'paidoff'].includes(e.status));
  assert.ok(paid, 'Im Testkonto fehlt ein Beleg, der mit einer Zahlung verknüpft ist.');
  const logbook = new Logbook(':memory:');
  const booking = await create('D5'), before = await read(paid.id);
  await assert.rejects(bookVoucher(api, logbook, { ...booking, voucherId: paid.id }), (e: Error) => !(e instanceof LexwareError) && /schon bezahlt.*in Lexware/.test(e.message));
  assert.deepEqual([await read(paid.id), logbook.list().length], [before, 0]);
});

/** Beides liegt festgeschrieben im Testkonto und ändert sich durch den Test nie. */
const missing = 'Im neuen Testkonto erst anlegen: einen offenen Beleg D5-FEST und eine verknüpfte Zahlung von „Siegelwachs“, beide vom Januar 2026, dann unter Einstellungen, Festschreibung bis zum 31.01.2026 festschreiben.';

test('D5: ein festgeschriebener Beleg bleibt, wie er ist, und danach geht es weiter', async () => {
  const locked = (await readEntries(api)).find((e) => e.number === 'D5-FEST');
  assert.ok(locked, missing);
  const before = await read(locked.id), logbook = new Logbook(':memory:');
  const result = await bookVoucher(api, logbook, { ...await create('D5b'), voucherId: locked.id });
  assert.equal(result.outcome, 'failed', result.detail);
  assert.match(result.detail, /festgeschriebenen Belegen/);
  assert.deepEqual([await read(locked.id), logbook.unresolved().length], [before, 0]);
});

test('D5: eine festgeschriebene Zuordnung wird nicht storniert', async (t) => {
  const browser = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  t.after(() => browser.close());
  const page = browser.context.pages()[0]!, logbook = new Logbook(':memory:');
  await checkAccount(page, await testAccount(api));
  const find = async () => (await readTransactions(page)).find((x) => x.name.startsWith('Siegelwachs') && x.date === '2026-01-14');
  const transaction = await find();
  assert.ok(transaction, missing);
  const { outcome, detail } = await releaseTransaction(page, logbook, { transaction, was: await readAssignments(page, transaction), trigger: { kind: 'user', device: 'desktop' }, reason: 'Test' });
  assert.equal(outcome, 'failed', detail);
  assert.match(detail, /festgeschrieben.*stornieren/);
  assert.deepEqual([(await find())!.state, logbook.unresolvedReleases().length], ['assigned', 0]);
});

test('D4: ohne Anmeldung hält er an, nach dem Anmelden geht es weiter, und läuft sie ab, hält er wieder an', async (t) => {
  const signedIn = await openBrowser(parseSettings(['--testkonto', '--unsichtbar']));
  const cookies = await signedIn.context.cookies();
  await signedIn.close();
  // Ein eigenes Profil, damit die Anmeldung des Testkontos erhalten bleibt.
  const profileDir = await mkdtemp(join(tmpdir(), 'belegritter-abgemeldet-'));
  const browser = await openBrowser({ visible: false, profileDir });
  t.after(async () => { await browser.close(); await rm(profileDir, { recursive: true, force: true, maxRetries: 5 }); });
  const page = browser.context.pages()[0]!;
  await assert.rejects(checkAccount(page, await testAccount(api)), NotSignedIn);
  await browser.context.addCookies(cookies);
  await checkAccount(page, await testAccount(api));
  assert.ok((await readTransactions(page)).length > 0);
  await browser.context.clearCookies();
  await assert.rejects(readTransactions(page), NotSignedIn);
});
