import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { bookVoucher, NotBooked, readState, resolveOpen, type Booking } from '../src/lexware/bookVoucher.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { Logbook, type Intent, type LogEntry, type VoucherState } from '../src/storage/logbook.ts';
import { full, FullLogbook } from './fixtures/watchedLogbook.ts';
import { testFolder } from './fixtures/testFolder.ts';

async function file(t: TestContext): Promise<string> {
  const dir = await testFolder(t, undefined, 'belegritter logbuch ä-');
  return join(dir, 'logbuch.db');
}

const state: VoucherState = { status: 'unchecked', grossCents: 3990, contact: '', items: [] };
const intent: Intent = { voucherId: 'v1', subject: 'Turmfunk', before: state, after: state, trigger: { kind: 'rule', rules: [{ id: 7, version: 2, text: 'Turmfunk ist Telekommunikation.' }] }, reason: 'Betrag wie üblich' };

test('Einträge überstehen den Neustart und lassen sich weder ändern noch löschen noch ersetzen', async (t) => {
  const path = await file(t);
  let book = new Logbook(path);
  book.conclude(book.intend(intent), 'done');
  book.close();
  const db = new DatabaseSync(path);
  for (const sql of ["UPDATE intents SET content = '{}'", 'DELETE FROM intents', "INSERT OR REPLACE INTO intents VALUES (1, '', 'user', '{}')", "UPDATE results SET outcome = 'failed'", 'DELETE FROM results', "INSERT OR REPLACE INTO results VALUES (1, 1, '', 'failed', '')"]) {
    assert.throws(() => db.exec(sql), /unveränderlich|steht schon fest/, sql);
  }
  db.close();
  book = new Logbook(path);
  const [entry] = book.list();
  assert.deepEqual({ ...entry, at: '' }, { ...intent, id: 1, at: '', outcome: 'done' });
  assert.throws(() => book.conclude(1, 'failed'), /steht schon fest/);
  assert.throws(() => book.conclude(99, 'done'), /FOREIGN KEY/);
  book.close();
});

test('F1: Was wurde letzte Woche allein gebucht, und was von dieser Regel?', () => {
  let now = new Date('2026-12-10T10:00:00Z');
  const book = new Logbook(':memory:', () => now);
  book.intend(intent);
  now = new Date('2026-12-16T10:00:00Z');
  book.intend(intent);
  book.intend({ ...intent, trigger: { kind: 'user', device: 'handy' } });
  now = new Date('2026-12-21T00:00:00Z');
  book.intend(intent);
  const lastWeek = { from: new Date('2026-12-14T00:00:00Z'), to: new Date('2026-12-21T00:00:00Z') };
  assert.deepEqual(book.list({ ...lastWeek, trigger: 'rule' }).map((e) => e.id), [2]);
  assert.deepEqual(book.list(lastWeek).map((e) => e.id), [2, 3]);
  assert.deepEqual([book.byRule(7).length, book.byRule(8).length], [3, 0]);
  // Führten zwei Regeln zu derselben Buchung, gehört sie zu beiden.
  book.intend({ ...intent, trigger: { kind: 'rule', rules: [{ id: 8, version: 1, text: 'Büroanschluss ist Telekommunikation.' }, { id: 7, version: 2, text: 'Turmfunk ist Telekommunikation.' }] } });
  assert.deepEqual([book.byRule(7).length, book.byRule(8).length], [4, 1]);
  book.close();
});

const categories = [{ id: 'k1', name: 'Telekommunikation', type: 'outgo' }, { id: 'k2', name: 'Einnahmen', type: 'income' }];
const booking: Booking = { voucherId: 'v1', supplier: 'Turmfunk', shares: [{ category: 'Telekommunikation', taxPercent: 19, grossCents: 3990, rule: 'Telefon' }], trigger: intent.trigger, reason: 'Betrag wie üblich' };

/** Ein gespieltes Lexware mit einem Beleg. `onPut` bestimmt, was beim Schreiben geschieht. */
function lexware(changes: object = {}, onPut: (apply: () => void) => void = (apply) => apply()) {
  let voucher: Record<string, unknown> = { id: 'v1', organizationId: 'o', type: 'purchaseinvoice', voucherStatus: 'unchecked', voucherNumber: '0815', taxType: 'gross', totalGrossAmount: 39.9, voucherItems: [], files: ['f1'], version: 3, ...changes };
  const puts: Record<string, unknown>[] = [];
  return {
    puts, change: (more: object) => { voucher = { ...voucher, ...more }; },
    get: async <T>(path: string) => structuredClone(path === '/posting-categories' ? categories : voucher) as T,
    put: async <T>(_: string, body: unknown) => {
      puts.push(body as Record<string, unknown>);
      onPut(() => { voucher = { ...voucher, ...body as object, voucherStatus: 'overdue', version: 4 }; });
      return {} as T;
    },
  };
}

test('erst die Absicht, dann schreiben, dann zurücklesen', async () => {
  const book = new Logbook(':memory:');
  const api = lexware({}, (apply) => { assert.equal(book.unresolved().length, 1, 'die Absicht steht vor dem Schreiben'); apply(); });
  assert.deepEqual(await bookVoucher(api, book, booking), { entry: 1, outcome: 'done', detail: '' });
  assert.deepEqual(api.puts, [{ type: 'purchaseinvoice', voucherStatus: 'open', voucherNumber: '0815', taxType: 'gross', totalGrossAmount: 39.9, files: ['f1'], version: 3, useCollectiveContact: true, contactName: 'Turmfunk', totalTaxAmount: 6.37,
    voucherItems: [{ amount: 39.9, taxAmount: 6.37, taxRatePercent: 19, categoryId: 'k1' }] }]);
  const [entry] = book.list();
  assert.equal(entry!.subject, 'Turmfunk, Nr. 0815, 39,90 €');
  assert.deepEqual((entry as LogEntry).after.items, [{ category: 'Telekommunikation', taxPercent: 19, grossCents: 3990, taxCents: 637 }]);
  await assert.rejects(bookVoucher(api, book, booking), /schon genau so gebucht/);
  book.close();
});

test('hat Lexware den Betrag nicht erkannt, trägt Belegritter seinen ein', async () => {
  const book = new Logbook(':memory:');
  const api = lexware({ totalGrossAmount: undefined });
  assert.equal((await bookVoucher(api, book, booking)).outcome, 'done');
  assert.equal(api.puts[0]!.totalGrossAmount, 39.9);
  const [entry] = book.list() as LogEntry[];
  assert.deepEqual([entry!.subject, entry!.before.grossCents, entry!.after.grossCents], ['Turmfunk, Nr. 0815, 39,90 €', 0, 3990]);
  await assert.rejects(bookVoucher(lexware({ totalGrossAmount: undefined }), book, { ...booking, shares: [] }), NotBooked);
  book.close();
});

test('gibt es eine Kategorie zweimal, wählt er nicht selbst', async () => {
  const book = new Logbook(':memory:');
  const api = lexware();
  const twice = { ...api, get: async <T>(path: string) => (path === '/posting-categories' ? [...categories, { ...categories[0]!, id: 'k3' }] as T : api.get<T>(path)) };
  await assert.rejects(bookVoucher(twice, book, booking), /mehrfach/);
  assert.deepEqual([api.puts, book.list()], [[], []]);
  book.close();
});

test('ohne Logbucheintrag wird nicht geschrieben', async () => {
  const book = new Logbook(':memory:');
  book.close();
  const api = lexware();
  await assert.rejects(bookVoucher(api, book, booking));
  assert.deepEqual(api.puts, []);
});

test('nimmt das Logbuch die Absicht nicht an, wird nicht geschrieben', async () => {
  const book = new FullLogbook(), api = lexware();
  await assert.rejects(bookVoucher(api, book, booking), full);
  assert.deepEqual(api.puts, []);
  book.close();
});

test('bezahlt, überwiesen, eingezogen, storniert oder noch nicht gelesen: gesperrte Belege bleiben unberührt', async () => {
  const book = new Logbook(':memory:');
  for (const [voucherStatus, why] of [['paid', /schon bezahlt/], ['paidoff', /schon bezahlt/], ['transferred', /schon eine Überweisung/], ['sepadebit', /schon eine Lastschrift/], ['voided', /storniert/], ['blank', /liest den Beleg noch/], ['etwasNeues', /kennt den Stand dieses Belegs nicht \(etwasNeues\)/]] as const) {
    const api = lexware({ voucherStatus });
    await assert.rejects(bookVoucher(api, book, booking), why);
    assert.deepEqual(api.puts, [], voucherStatus);
  }
  assert.deepEqual(book.list(), []);
  book.close();
});

test('was nicht passt, wird vor dem Eintrag abgelehnt', async () => {
  const book = new Logbook(':memory:');
  const share = booking.shares[0]!;
  const cases: [object, Partial<Booking>, RegExp][] = [
    [{ type: 'salesinvoice' }, {}, /kein Eingangsbeleg/], [{ voucherStatus: 'paid' }, {}, /schon bezahlt/], [{ taxType: 'net' }, {}, /Bruttobeträgen/],
    [{}, { shares: [{ ...share, grossCents: 3989 }] }, /ergeben 39,89 €/], [{}, { shares: [] }, /ergeben 0,00 €/], [{}, { shares: [{ ...share, category: 'Einnahmen' }] }, /gibt es in diesem Konto nicht/],
    [{ type: 'purchasecreditnote' }, {}, /ergeben -39,90 €/],
  ];
  for (const [changes, more, message] of cases) {
    const api = lexware(changes);
    await assert.rejects(bookVoucher(api, book, { ...booking, ...more }), message);
    assert.deepEqual(api.puts, []);
  }
  assert.deepEqual(book.list(), []);
  const named = lexware();
  await bookVoucher(named, book, { ...booking, contact: 'Tanken' });
  assert.equal(named.puts[0]!.contactName, 'Tanken');
  const fixed = lexware({ contactId: 'c1' });
  await bookVoucher(fixed, book, { ...booking, contact: 'Tanken' });
  assert.deepEqual([fixed.puts[0]!.contactId, 'useCollectiveContact' in fixed.puts[0]!], ['c1', false], 'ein fester Kontakt bleibt');
  const credit = lexware({ type: 'purchasecreditnote' });
  assert.equal((await bookVoucher(credit, book, { ...booking, shares: [{ ...share, grossCents: -3990 }] })).outcome, 'done');
  book.close();
});

test('D5: Festgeschriebenes lehnt Lexware mit einem nackten 500 ab: verständlich gemeldet, und nichts bleibt offen', async () => {
  const book = new Logbook(':memory:');
  const locked = await bookVoucher(lexware({}, () => { throw new LexwareError('Lexware antwortet mit 500.', 500); }), book, booking, 0);
  assert.equal(locked.outcome, 'failed');
  assert.match(locked.detail, /festgeschriebenen Belegen.*unverändert/);
  assert.equal(book.unresolved().length, 0);
  // Kam die Änderung trotz der Fehlermeldung an, zählt, was in Lexware steht.
  assert.equal((await bookVoucher(lexware({}, (apply) => { apply(); throw new LexwareError('Lexware antwortet mit 500.', 500); }), book, booking, 0)).outcome, 'done');
  book.close();
});

test('Ablehnung, abweichender Wert und Zeitüberschreitung', async () => {
  const outcome = async (onPut: (apply: () => void) => void) => {
    const book = new Logbook(':memory:');
    const api = lexware({}, onPut);
    const result = await bookVoucher(api, book, booking);
    assert.equal(api.puts.length, 1, 'nie ein zweiter Versuch');
    assert.equal(book.list()[0]!.outcome, result.outcome);
    book.close();
    return result.outcome;
  };
  assert.equal(await outcome(() => { throw new LexwareError('abgelehnt', 409); }), 'failed');
  assert.equal(await outcome(() => { throw new LexwareError('überlastet', 503); }), 'unclear', 'die Änderung kann noch nachkommen');
  assert.equal(await outcome(() => {}), 'failed', 'Lexware sagt ja, hat aber nichts geändert');
  assert.equal(await outcome(() => { throw new Error('Zeitüberschreitung'); }), 'unclear');
  assert.equal(await outcome((apply) => { apply(); throw new Error('Zeitüberschreitung'); }), 'done', 'angekommen, nur die Antwort fehlt');
});

test('steht nach dem Schreiben etwas anderes in Lexware als gewollt, ist es kein Erfolg', async () => {
  const written = { amount: 39.9, taxAmount: 6.37, taxRatePercent: 19, categoryId: 'k1' };
  for (const [what, more] of [
    ['andere Kategorie', { voucherItems: [{ ...written, categoryId: 'k2' }] }], ['anderer Steuerbetrag', { voucherItems: [{ ...written, taxAmount: 6.36 }] }], ['anderer Steuersatz', { voucherItems: [{ ...written, taxRatePercent: 7 }] }],
    ['anderer Gesamtbetrag', { totalGrossAmount: 40 }], ['anderer Lieferant', { contactName: 'Zugbrücke' }], ['anderer Stand', { voucherStatus: 'unchecked' }],
  ] as const) {
    const book = new Logbook(':memory:');
    const api = lexware({}, (apply) => { apply(); queueMicrotask(() => api.change(more)); });
    const { outcome, detail } = await bookVoucher(api, book, booking);
    assert.equal(outcome, 'failed', what);
    assert.match(detail, /In Lexware steht etwas anderes/, what);
    assert.deepEqual([book.list()[0]!.outcome, api.puts.length], ['failed', 1], what);
    book.close();
  }
});

test('hat jemand den Beleg in der Zwischenzeit geändert, sagt er das', async () => {
  const book = new Logbook(':memory:');
  const { outcome, detail } = await bookVoucher(lexware({}, () => { throw new LexwareError('Lexware antwortet mit 409.', 409); }), book, booking);
  assert.equal(outcome, 'failed');
  assert.match(detail, /in der Zwischenzeit geändert\. Ich habe nichts überschrieben/);
  book.close();
});

test('Absturz bei einer Teilzahlung: Der Beleg bleibt offen, deshalb entscheidet der offene Betrag', async () => {
  for (const [openAmount, expected] of [[69, 'done'], [119, 'failed'], [40, 'unclear']] as const) {
    const book = new Logbook(':memory:'), state = { status: 'open', grossCents: 11900, contact: 'Schmiede Amboss', items: [] };
    const api = { get: async <T>(path: string): Promise<T> => {
      if (path === '/posting-categories') return [] as T;
      if (path.startsWith('/payments/')) return { openAmount } as T;
      if (path.startsWith('/invoices/')) return { voucherStatus: 'open', voucherNumber: 'RE-1007', address: { name: 'Schmiede Amboss' }, totalPrice: { totalGrossAmount: 119 } } as T;
      throw new LexwareError('Lexware antwortet mit 404.', 404);
    } };
    book.intend({ voucherId: 'r1', subject: 'Rechnung RE-1007', before: { ...state, openCents: 11900 }, after: { ...state, openCents: 6900 }, reason: 'Anzahlung', trigger: { kind: 'user', device: 'desktop' }, paidBy: 'u1' });
    assert.equal((await resolveOpen(api, book, Date.now() + 11 * 60_000))[0]!.outcome, expected);
    book.close();
  }
});

test('Absturz zwischen Absicht und Ergebnis: nach dem Neustart prüfen, nicht noch einmal buchen', async (t) => {
  const crash = async (written: boolean) => {
    const path = await file(t);
    const before = new Logbook(path);
    const api = lexware({}, (apply) => { if (written) apply(); before.close(); });
    await assert.rejects(bookVoucher(api, before, booking));
    return { api, book: new Logbook(path) };
  };
  for (const [written, expected] of [[true, 'done'], [false, 'failed']] as const) {
    const { api, book } = await crash(written);
    assert.equal((await resolveOpen(api, book))[0]!.outcome, expected);
    assert.equal(api.puts.length, 1);
    assert.deepEqual(await resolveOpen(api, book), []);
    book.close();
  }
  // Was der Nutzer seither geändert hat, bleibt stehen und hält nichts auf.
  for (const [change, expected] of [[{ voucherStatus: 'paid' }, 'done'], [{ voucherItems: [] }, 'failed']] as const) {
    const { api, book } = await crash(true);
    api.change({ ...change } as Parameters<typeof api.change>[0]);
    assert.equal((await resolveOpen(api, book))[0]!.outcome, expected);
    assert.deepEqual([book.unresolved(), api.puts.length], [[], 1]);
    book.close();
  }
});

test('eine Zahlung, die Lexware noch nicht zeigt, gilt erst nach zehn Minuten als gescheitert', async (t) => {
  const book = new Logbook(await file(t));
  const api = lexware({});
  const before = (await readState(api, booking.voucherId)).state;
  book.intend({ voucherId: booking.voucherId, subject: 'Zahlung', before, after: { ...before, status: 'paid' }, trigger: booking.trigger, reason: 'Test' });
  assert.equal((await resolveOpen(api, book))[0]!.outcome, 'unclear');
  assert.equal(book.unresolved().length, 1, 'bleibt gesperrt');
  assert.equal((await resolveOpen(api, book, Date.now() + 11 * 60_000))[0]!.outcome, 'failed');
  assert.equal(book.unresolved().length, 0);
  book.close();
});

test('kennt der Auftrag die Kategorien schon, liest er sie nur neu, wenn die gewünschte darin fehlt', async (t) => {
  const book = new Logbook(':memory:');
  t.after(() => book.close());
  const count = async (known?: typeof categories) => {
    let lists = 0;
    const api = lexware(), counted = { ...api, get: async <T>(path: string) => { if (path === '/posting-categories') lists++; return api.get<T>(path); } };
    assert.equal((await bookVoucher(counted, book, booking, 0, known)).outcome, 'done');
    return lists;
  };
  assert.deepEqual([await count(categories), await count([categories[1]!]), await count()], [0, 1, 1]);
});
