import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { crossCheck } from '../src/core/decide.ts';
import type { Rule } from '../src/core/rules.ts';
import { acceptProposal, answeredAs, processReceipts, type Flow } from '../src/flow/processReceipts.ts';
import { showEntry, showResult } from '../src/flow/showReceipts.ts';
import { goThroughQuestions } from '../src/receipts.ts';
import { LexwareError } from '../src/lexware/publicApi.ts';
import { readEntries } from '../src/lexware/readBooks.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { checkMayWrite, PermissionStore } from '../src/storage/permissionStore.ts';
import { QuestionStore } from '../src/storage/questionStore.ts';
import { RuleStore } from '../src/storage/ruleStore.ts';
import { ShareStore } from '../src/storage/shareStore.ts';
import { TextStore } from '../src/storage/textStore.ts';
import type { PlayedVoucher } from './fixtures/playedVoucher.ts';
import { testFolder } from './fixtures/testFolder.ts';

const phone: Rule = { type: 'book', name: 'Telefon', text: 'Turmfunk ist immer Telekommunikation.', when: { suppliers: ['Turmfunk'] }, category: 'Telekommunikation', autonomous: true };
const invoice = (number: string, date: string, net = '33,53', tax = '6,37', gross = '39,90', iban = 'DE80123456780000001001') => `Turmfunk Telekom GmbH
Signalstraße 7, 10001 Beispielstadt
Elektro Ritterberg
Burgweg 1
12345 Musterstadt
Rechnung
Rechnungsnummer: ${number}
Datum: ${date}
Büroanschluss  19 %  ${net} €
Umsatzsteuer 19 %  ${tax} €
Gesamtbetrag brutto  ${gross} €
IBAN ${iban}`;

interface Fake { id: string; status: string; text: string; date: string; gross: number; number?: string; name?: string; category?: string }

/** Ein gespieltes Lexware im Speicher. Die Datei eines Belegs ist sein Text. */
function setup(fakes: Fake[], rules: Rule[] = [phone]) {
  const lagging = new Set<string>();
  const vouchers = new Map(fakes.map((f) => [f.id, {
    id: f.id, type: 'purchaseinvoice', voucherStatus: f.status, voucherNumber: f.number, voucherDate: f.date, contactName: f.name ?? 'Turmfunk Telekom GmbH', totalGrossAmount: f.gross, taxType: 'gross', version: 1,
    files: [`datei-${f.id}`], voucherItems: f.category ? [{ amount: f.gross, taxAmount: 0, taxRatePercent: 19, categoryId: f.category }] : [],
  } as PlayedVoucher]));
  const calls = { downloads: 0, puts: 0 };
  const flow: Flow & { close(): void } = {
    api: {
      get: async <T>(path: string) => {
        if (path === '/profile') return { companyName: 'Elektro Ritterberg' } as T;
        if (path === '/posting-categories') return [{ id: 'tele', name: 'Telekommunikation', type: 'outgo' }, { id: 'essen', name: 'Bewirtungskosten (mit Geschäftspartnern)', type: 'outgo' }] as T;
        if (path.startsWith('/voucherlist')) return { last: true, content: [...vouchers.values()].map((v) => ({ ...v, voucherType: v.type, totalAmount: v.totalGrossAmount, createdDate: v.voucherDate, archived: false, ...(lagging.has(v.id) ? { voucherStatus: 'unchecked' } : {}) })) } as T;
        return structuredClone(vouchers.get(path.split('/')[2]!)) as T;
      },
      put: async <T>(path: string, body: unknown) => { calls.puts++; vouchers.set(path.split('/')[2]!, { ...body as PlayedVoucher, id: path.split('/')[2]! }); return {} as T; },
      download: async (file) => { calls.downloads++; return Buffer.from(fakes.find((f) => `datei-${f.id}` === file)!.text); },
    },
    rules: new RuleStore(':memory:'), questions: new QuestionStore(':memory:'), logbook: new Logbook(':memory:'), texts: new TextStore(':memory:'), today: '2026-12-23',
    readFile: async (file) => { const text = Buffer.from(file).toString(); if (text === 'kaputt') throw new Error('nicht lesbar'); return text; },
    close() { for (const s of [this.rules, this.questions, this.logbook, this.texts]) s.close(); },
  };
  for (const rule of rules) flow.rules.add(rule);
  return { flow, vouchers, calls, lagging };
}
const booked = (n: number): Fake => ({ id: `alt${n}`, status: 'paid', text: '', date: `2026-0${n + 6}-05`, gross: 39.9, number: `ALT-${n}`, category: 'tele' });
const fresh = (id: string, more: Partial<Fake> = {}): Fake => ({ id, status: 'unchecked', text: invoice(`TT-4711-${id}`, '05.11.2026'), date: '2026-11-05', gross: 39.9, number: `TT-4711-${id}`, ...more });
const reasons = (r: { decision: { questions: { reason: string }[] } }) => r.decision.questions.map((q) => q.reason);

test('Alltag: bekannte Rechnung wird gebucht und steht im Logbuch, mit dem Wortlaut der Regel', async () => {
  const { flow, vouchers } = setup([booked(1), booked(2), booked(3), fresh('neu')]);
  const [result] = await processReceipts(flow, { write: true });
  assert.equal(result!.did, 'booked');
  assert.match(showResult(result!), /^Turmfunk Telekom GmbH, 05\.11\.2026, 39,90 €\n {2}Gebucht: Telekommunikation 39,90 € \(19 %\)$/);
  assert.deepEqual([vouchers.get('neu')!.voucherStatus, vouchers.get('neu')!.contactName], ['open', 'Turmfunk Telekom GmbH']);
  assert.match(showEntry(flow.logbook.list()[0]!), /ohne Kategorie → Telekommunikation 39,90 €\n {2}gebucht und nachgesehen, selbstständig nach „Turmfunk ist immer Telekommunikation\.“/);
  assert.deepEqual(await processReceipts(flow, { write: true }), [], 'beim nächsten Mal ist nichts mehr zu tun');
  flow.close();
});

test('soll er nur fragen, bucht er auch nicht, was eine Regel allein dürfte, und das Ja bucht es danach', async () => {
  const { flow, calls } = setup([booked(1), booked(2), booked(3), fresh('neu')]);
  const [result] = await processReceipts(flow, { write: true, onlyAsk: true });
  assert.deepEqual([result!.did, reasons(result!), calls.puts], ['asked', ['notAutonomous'], 0]);
  assert.equal((await acceptProposal(flow, flow.questions.open()[0]!, 'desktop'))!.outcome, 'done');
  flow.close();
});

test('einen eben gelöschten Beleg, den die Liste noch nennt, übergeht er, und die übrigen kommen dran', async () => {
  const { flow } = setup([booked(1), booked(2), booked(3), fresh('weg'), fresh('neu')]), { get } = flow.api;
  const gone: Flow = { ...flow, api: { ...flow.api, get: async <T>(path: string) => { if (path === '/vouchers/weg') throw new LexwareError('Das gibt es in Lexware nicht mehr.', 404); return get<T>(path); } } };
  assert.deepEqual((await processReceipts(gone, { write: true })).map((r) => [r.receipt.id, r.did]), [['neu', 'booked']]);
  await assert.rejects(processReceipts(gone, { write: true, only: new Set(['weg']) }), /nicht mehr/);
  flow.close();
});

test('die Vorschau ändert nichts und liest beim zweiten Mal nicht erneut', async () => {
  const { flow, calls } = setup([booked(1), booked(2), booked(3), fresh('neu'), fresh('hoch', { text: invoice('TT-4711-hoch', '05.12.2026', '1.596,64', '303,36', '1.900,00'), date: '2026-12-05', gross: 1900 })]);
  const shown = (await processReceipts(flow, { write: false })).map(showResult);
  assert.match(shown[0]!, /Würde buchen/);
  assert.match(shown[1]!, /Würde fragen:\n {4}1\.900,00 € ist ungewöhnlich/);
  await processReceipts(flow, { write: false });
  assert.deepEqual([calls.puts, calls.downloads, flow.questions.open().length, flow.logbook.list().length], [0, 2, 0, 0]);
  flow.close();
});

test('Zweifel werden zur Rückfrage: anderer Betrag in Lexware, unlesbar, Dublette, fremde IBAN', async () => {
  const { flow, calls } = setup([
    booked(1), booked(2), booked(3), { ...booked(4), text: invoice('ALT-4', '05.10.2026') },
    fresh('betrag', { gross: 399 }), fresh('kaputt', { text: 'kaputt' }), fresh('erst'), fresh('doppelt', { text: invoice('TT-4711-erst', '05.11.2026') }),
    fresh('iban', { text: invoice('TT-4711-iban', '05.11.2026', '33,53', '6,37', '39,90', 'DE55123456780000003003') }),
  ]);
  flow.texts.put('alt4', 'datei-alt4', invoice('ALT-4', '05.10.2026'));
  const results = await processReceipts(flow, { write: true });
  assert.deepEqual(results.map((r) => [r.receipt.id, r.did, reasons(r)]), [
    ['betrag', 'asked', ['mismatch']], ['kaputt', 'asked', ['incomplete', 'incomplete']], ['erst', 'booked', []], ['doppelt', 'asked', ['duplicate']], ['iban', 'asked', ['iban']],
  ]);
  assert.equal(calls.puts, 1);
  flow.close();
});

test('C5: eine Rechnung an jemand anderen wird nie allein gebucht, auch wenn Lexware den Lieferanten kennt', async () => {
  const other = invoice('TT-4711-fremd', '05.11.2026').replace('Elektro Ritterberg\nBurgweg 1', 'Bäckerei Mühlrad\nMehlgasse 2');
  const { flow, calls } = setup([booked(1), booked(2), booked(3), fresh('fremd', { text: other })]);
  const [result] = await processReceipts(flow, { write: true });
  assert.deepEqual([result!.did, reasons(result!), calls.puts], ['asked', ['recipient'], 0]);
  assert.match(result!.decision.questions[0]!.message, /„Bäckerei Mühlrad“/);
});

test('derselbe Beleg zweimal ungeprüft fällt auf, auch wenn der erste noch offen ist', async () => {
  const { flow } = setup([fresh('a'), fresh('b', { text: invoice('TT-4711-a', '05.11.2026') })]);
  assert.deepEqual((await processReceipts(flow, { write: true })).map(reasons), [['fewComparisons'], ['duplicate', 'fewComparisons']]);
  flow.close();
});

test('was der Nutzer selbst übernommen hat, bucht auch eine neue Regel nicht, außer er nennt genau diesen Beleg', async () => {
  const { flow, calls } = setup([booked(1), booked(2), booked(3), fresh('a')], []);
  await processReceipts(flow, { write: true });
  flow.questions.answer(flow.questions.open()[0]!.id, { kind: 'leave', device: 'desktop' });
  flow.rules.add(phone);
  assert.deepEqual([(await processReceipts(flow, { write: true })).map((r) => r.did), calls.puts], [['left'], 0]);
  assert.deepEqual((await processReceipts(flow, { write: true, only: new Set(['a']) })).map((r) => r.did), ['booked']);
  flow.close();
});

test('nimmt Lexware eine Buchung nicht an, wird daraus eine Rückfrage', async () => {
  const { flow } = setup([booked(1), booked(2), booked(3), fresh('a')]);
  flow.api.put = async () => { throw new LexwareError('Lexware antwortet mit 406.', 406); };
  const [result] = await processReceipts(flow, { write: true });
  assert.deepEqual([result!.did, reasons(result!), flow.questions.open().length], ['asked', ['refused'], 1]);
  assert.match(flow.questions.open()[0]!.decision.questions[0]!.message, /nicht angenommen/);
  flow.close();
});

test('bricht die Verbindung nach dem Ja ab, bevor etwas geschrieben ist, bleibt die Frage offen', async () => {
  const { flow, calls } = setup([fresh('a')]);
  await processReceipts(flow, { write: true });
  const question = flow.questions.open()[0]!, { get } = flow.api;
  let reads = 0;
  // Der erste Blick gilt dem Stand des Belegs, erst danach beginnt das Buchen.
  flow.api.get = async <T>(path: string) => { if (path.startsWith('/vouchers/') && ++reads > 1) throw new TypeError('fetch failed'); return get<T>(path); };
  await assert.rejects(acceptProposal(flow, question, 'desktop'), /fetch failed/);
  assert.deepEqual([flow.questions.open().length, flow.logbook.list().length, calls.puts], [1, 0, 0]);
  flow.close();
});

test('B4: auch ein Beleg, der seit einem früheren Lauf auf Antwort wartet, zählt als Dublette, bis er in Lexware gelöscht ist', async () => {
  for (const leave of [false, true]) {
    const { flow, calls, vouchers } = setup([booked(1), booked(2), booked(3), fresh('scan', { text: invoice('TT-4711-a', '05.11.2026') }), fresh('a', { text: invoice('TT-4711-a', '05.11.2026'), gross: 399 })]);
    await processReceipts(flow, { write: true, only: new Set(['a']) });
    if (leave) flow.questions.answer(flow.questions.open()[0]!.id, { kind: 'leave', device: 'desktop' });
    const [scan] = await processReceipts(flow, { write: true });
    assert.deepEqual([scan!.receipt.id, scan!.did, reasons(scan!), calls.puts], ['scan', 'asked', ['duplicate'], 0]);
    vouchers.delete('a');
    assert.deepEqual((await processReceipts(flow, { write: true })).map((r) => [r.receipt.id, r.did]), [['scan', 'booked']]);
    flow.close();
  }
});

test('steht unter dem Kontakt eines Marktplatzes der wahre Verkäufer auf dem Papier, fällt sein Doppel auch nach einem Beleg des Marktplatzes auf', async () => {
  const market = 'Marktplatz Zinnenberg', paper = invoice('TT-7', '05.10.2026');
  const old: Fake = { id: 'alt', status: 'paid', text: paper, date: '2026-10-05', gross: 39.9, number: 'TT-7', category: 'tele', name: market };
  const first = fresh('a', { name: market, number: 'MZ-1', text: invoice('MZ-1', '05.11.2026').replace('Turmfunk Telekom GmbH', market) });
  const double = fresh('b', { text: paper, date: '2026-10-05', number: 'TT-7' });
  for (const fakes of [[old, double], [old, first, double]]) {
    const { flow } = setup(fakes);
    flow.texts.put('alt', 'datei-alt', paper);
    const result = (await processReceipts(flow, { write: true })).at(-1)!;
    assert.ok(reasons(result).includes('duplicate'), `${fakes.length} Belege: ${reasons(result).join()}`);
    flow.close();
  }
});

test('selbst Gebuchtes zählt als Vergleich, auch wenn die Belegliste es noch als ungeprüft führt und erst später nennt', async () => {
  const { flow, lagging } = setup([fresh('neu', { text: invoice('TT-4711-neu', '05.12.2026'), date: '2026-12-05' }), ...[1, 2, 3].map((n) => fresh(`m${n}`, { text: invoice(`TT-m${n}`, `05.0${n + 5}.2026`), date: `2026-0${n + 5}-05` }))]);
  await processReceipts(flow, { write: true, only: new Set(['m1', 'm2', 'm3']) });
  await goThroughQuestions(flow, async () => 'ja', () => {});
  for (const id of ['m1', 'm2', 'm3']) lagging.add(id);
  assert.deepEqual((await processReceipts(flow, { write: true, only: new Set(['neu']) })).map((r) => [r.receipt.id, r.did]), [['neu', 'booked']]);
  flow.close();
});

test('A6: Hat Lexware die Belegnummer nicht erkannt, trägt Belegritter die gelesene ein, und das Logbuch hält es fest', async () => {
  const { flow, vouchers } = setup([booked(1), booked(2), booked(3), fresh('neu')]);
  delete vouchers.get('neu')!.voucherNumber;
  assert.equal((await processReceipts(flow, { write: true }))[0]!.did, 'booked');
  assert.equal(vouchers.get('neu')!.voucherNumber, 'TT-4711-neu');
  const [entry] = flow.logbook.list();
  assert.ok(entry && 'voucherId' in entry && entry.outcome === 'done');
  assert.deepEqual([entry.before.number, entry.after.number], [undefined, 'TT-4711-neu']);
  flow.close();
});

test('drei Rückfragen bestätigt, die vierte Rechnung läuft allein', async () => {
  const { flow } = setup([1, 2, 3, 4].map((n) => fresh(`m${n}`, { text: invoice(`TT-m${n}`, `05.0${n + 5}.2026`), date: `2026-0${n + 5}-05` })));
  const only = new Set(['m1', 'm2', 'm3']);
  assert.deepEqual((await processReceipts(flow, { write: true, only })).map((r) => r.did), ['asked', 'asked', 'asked']);
  const shown: string[] = [];
  const answers = ['äh', 'ja', 'ja', 'ja'];
  await goThroughQuestions(flow, async () => answers.shift(), (t) => shown.push(t));
  assert.equal(shown.filter((t) => t === 'Gebucht und nachgesehen.').length, 3);
  assert.deepEqual((await processReceipts(flow, { write: true })).map((r) => [r.receipt.id, r.did]), [['m4', 'booked']]);
  assert.deepEqual(flow.logbook.list().map((e) => e.trigger.kind), ['user', 'user', 'user', 'rule']);
  flow.close();
});

test('eine nachhinkende Belegliste führt weder zu neuen Fragen noch zu doppelten Buchungen, und Gebuchtes zählt als Vergleich', async () => {
  const { flow, calls, lagging } = setup([booked(1), booked(2), booked(3), fresh('neu')]);
  for (const id of ['alt1', 'alt2', 'alt3']) lagging.add(id);
  assert.deepEqual((await processReceipts(flow, { write: true })).map((r) => [r.receipt.id, r.did]), [['neu', 'booked']]);
  lagging.add('neu');
  assert.deepEqual(await processReceipts(flow, { write: true }), []);
  assert.deepEqual([calls.puts, flow.questions.open().length], [1, 0]);
  flow.close();
});

test('„selbst“ wird nicht wieder gefragt, „später“ schon, und Erledigtes verschwindet', async () => {
  const { flow, vouchers } = setup([fresh('a'), fresh('b'), fresh('c')]);
  await processReceipts(flow, { write: true });
  const answers = ['selbst', 'später', undefined];
  await goThroughQuestions(flow, async () => answers.shift(), () => {});
  vouchers.get('c')!.voucherStatus = 'open';
  assert.deepEqual((await processReceipts(flow, { write: true })).map((r) => [r.receipt.id, r.did]), [['a', 'left'], ['b', 'asked']]);
  assert.deepEqual(flow.questions.open().map((q) => q.receipt.id), ['b']);
  flow.close();
});

test('eine unklare Buchung beendet den Lauf, hält den nächsten aber nicht auf', async () => {
  const { flow, calls } = setup([booked(1), booked(2), booked(3), fresh('a'), fresh('b')]);
  const { put } = flow.api;
  flow.api.put = async () => { throw new Error('Zeitüberschreitung'); };
  assert.equal((await processReceipts(flow, { write: true })).length, 1);
  assert.equal(calls.puts, 0);
  flow.api.put = put;
  assert.deepEqual((await processReceipts(flow, { write: true })).map((r) => [r.receipt.id, r.did]), [['a', 'booked'], ['b', 'asked']]);
  assert.deepEqual(flow.questions.open().map((q) => [q.receipt.id, q.decision.questions.map((d) => d.reason)]), [['b', ['duplicate']]], 'gleicher Tag und Betrag wie a, in der Nummer nur ein Zeichen anders');
  assert.equal(calls.puts, 1);
  flow.close();
});

test('Vergleich zweier Texterkennungen', () => {
  const receipt = { id: 'x', kind: 'creditNote' as const, supplier: 'Tankstelle Zur Zugbrücke', date: '2026-11-05', grossCents: -4153, ibans: [], positions: [] };
  assert.deepEqual(crossCheck(receipt, { kind: 'creditNote', supplier: 'Zur Zugbrücke', date: '2026-11-05', grossCents: 4153 }), []);
  assert.deepEqual(crossCheck(receipt, { kind: 'creditNote' }), []);
  assert.match(crossCheck(receipt, { kind: 'invoice', supplier: 'Drachenfels', date: '2026-05-11', grossCents: 4158 })[0]!.message, /Gutschrift.*41,53 € oder 41,58 €.*Datum.*Drachenfels/);
});

test('die Kommandozeile schreibt nur in Betriebe, die in der Anwendung freigegeben sind', async (t) => {
  const directory = await testFolder(t);
  const path = join(directory, 'belegritter.db');
  const permissions = new PermissionStore(path);
  permissions.set('eigener', true);
  permissions.close();
  assert.doesNotThrow(() => checkMayWrite(path, 'eigener'));
  assert.throws(() => checkMayWrite(path, 'anderer'), /Nur ansehen/);
});

test('lehnt Lexware einen Beleg ab, wird daraus eine Rückfrage, und die übrigen kommen trotzdem dran', async () => {
  // Lexware hat auf dem ersten keinen Betrag erkannt. Einen Vorschlag gibt es dazu nicht, denn auch nach einem Ja ginge er nicht.
  const { flow, calls } = setup([booked(1), booked(2), booked(3), fresh('ohne', { gross: 0 }), fresh('gut')]);
  const results = await processReceipts(flow, { write: true });
  assert.deepEqual(results.map((r) => [r.receipt.id, r.did, reasons(r)]), [['ohne', 'asked', ['refused']], ['gut', 'booked', []]]);
  assert.match(flow.questions.open()[0]!.decision.questions[0]!.message, /Nicht gebucht: .*0,00/);
  assert.deepEqual([flow.questions.open()[0]!.decision.shares, calls.puts], [[], 1]);
  flow.close();
});

test('eine gedruckte Gutschrift ohne Minus wird richtig herum gebucht, allein und nach dem Ja', async () => {
  const text = invoice('GS-1', '05.11.2026').replace('Rechnung\n', 'Gutschrift\n');
  for (const [earlier, questions] of [[[booked(1), booked(2), booked(3)], 0], [[], 1]] as const) {
    const { flow, vouchers } = setup([...earlier, fresh('gut', { text, number: 'GS-1' })]);
    vouchers.get('gut')!.type = 'purchasecreditnote';
    await processReceipts(flow, { write: true });
    assert.equal(flow.questions.open().length, questions);
    for (const question of flow.questions.open()) assert.equal((await acceptProposal(flow, question, 'desktop'))!.outcome, 'done');
    assert.equal(vouchers.get('gut')!.voucherStatus, 'open');
    assert.equal(vouchers.get('gut')!.voucherItems[0]!.amount, 39.9);
    flow.close();
  }
});

test('eine unklare Kategorie hält das nächste Ja nicht auf, eine unklare Zahlung nur am selben Beleg', async () => {
  const { flow, calls } = setup([fresh('a'), fresh('b')]);
  await processReceipts(flow, { write: true });
  const [first, second] = flow.questions.open();
  const { get, put } = flow.api;
  let sent = false;
  flow.api = { ...flow.api, put: async () => { sent = true; throw new Error('Zeitüberschreitung.'); }, get: async (path) => { if (sent && path.startsWith('/vouchers/')) throw new Error('kein Netz'); return get(path); } };
  assert.equal((await acceptProposal(flow, first!, 'desktop'))!.outcome, 'unclear');
  flow.api = { ...flow.api, get, put };
  const open = { status: 'open', grossCents: 100, contact: 'Zugbrücke', items: [] };
  const payment = flow.logbook.intend({ voucherId: second!.receipt.id, subject: 'Zahlung', before: open, after: { ...open, status: 'paid' }, trigger: { kind: 'user', device: 'desktop' }, reason: 'Test' });
  flow.logbook.intend({ voucherId: 'c', subject: 'Andere Zahlung', before: open, after: { ...open, status: 'paid' }, trigger: { kind: 'user', device: 'desktop' }, reason: 'Test' });
  flow.api.get = async (path) => { if (path === `/vouchers/${second!.receipt.id}` || path === '/vouchers/c') throw new Error('kein Netz'); return get(path); };
  await assert.rejects(acceptProposal(flow, second!, 'desktop'), /unklarem Ergebnis/);
  assert.equal(flow.questions.open().length, 1, 'die Frage bleibt offen');
  flow.logbook.conclude(payment, 'done');
  flow.api.get = async (path) => { if (path === '/vouchers/c') throw new Error('kein Netz'); return get(path); };
  assert.equal((await acceptProposal(flow, second!, 'desktop'))!.outcome, 'done', 'sobald es geklärt ist, geht es weiter');
  assert.equal(calls.puts, 1);
  flow.close();
});

test('was der Nutzer inzwischen selbst gebucht hat, überschreibt ein alter Vorschlag nicht', async () => {
  const { flow, vouchers, calls } = setup([fresh('a')]);
  await processReceipts(flow, { write: true });
  const [question] = flow.questions.open();
  vouchers.get('a')!.voucherStatus = 'open';
  await assert.rejects(acceptProposal(flow, question!, 'desktop'), /inzwischen schon gebucht/);
  assert.deepEqual([calls.puts, flow.logbook.list().length, flow.questions.open().length], [0, 0, 0]);
  flow.close();
});

test('bucht der Nutzer den Beleg selbst, während Belegritter ihn liest, bleibt es bei seiner Buchung', async () => {
  const { flow, vouchers, calls } = setup([booked(1), booked(2), booked(3), fresh('a')], [phone]);
  const read = flow.readFile;
  flow.readFile = async (file) => { vouchers.get('a')!.voucherStatus = 'open'; return read(file); };
  assert.deepEqual(await processReceipts(flow, { write: true }), []);
  assert.deepEqual([calls.puts, flow.logbook.list().length, flow.questions.open().length], [0, 0, 0]);
  flow.close();
});

test('lehnt Lexware nach dem Ja ab, bleibt der Beleg eine Rückfrage', async () => {
  const { flow } = setup([fresh('a')]);
  await processReceipts(flow, { write: true });
  flow.api.put = async () => { throw new LexwareError('Lexware antwortet mit 406.', 406); };
  assert.equal((await acceptProposal(flow, flow.questions.open()[0]!, 'desktop'))!.outcome, 'failed');
  assert.deepEqual(flow.questions.open().map((q) => [q.decision.shares.length, q.decision.questions[0]!.reason]), [[0, 'refused']]);
  flow.close();
});

test('zwei Antworten zur selben Zeit buchen nur einmal', async () => {
  const { flow, calls } = setup([fresh('a')]);
  await processReceipts(flow, { write: true });
  const [question] = flow.questions.open();
  const results = await Promise.all([acceptProposal(flow, question!, 'desktop'), acceptProposal(flow, question!, 'handy')]);
  assert.deepEqual(results.map((r) => r?.outcome), ['done', undefined]);
  assert.deepEqual([calls.puts, flow.logbook.list().length], [1, 1]);
  flow.close();
});

test('eine schon gebuchte Gutschrift ohne Nummer fällt als Dublette auf', async () => {
  const text = invoice('GS-1', '05.11.2026').replace('Rechnung\n', 'Gutschrift\n').replace('39,90 €', '-39,90 €').replace('33,53', '-33,53').replace('6,37', '-6,37');
  const { flow, vouchers } = setup([booked(1), booked(2), booked(3), { ...booked(4), id: 'frueher', date: '2026-11-05' }, fresh('neu', { text, number: 'GS-1' })]);
  for (const id of ['frueher', 'neu']) vouchers.get(id)!.type = 'purchasecreditnote';
  delete vouchers.get('frueher')!.voucherNumber;
  const [result] = await processReceipts(flow, { write: true });
  assert.equal(result!.receipt.grossCents, -3990);
  assert.ok(reasons(result!).includes('duplicate'), reasons(result!).join());
  flow.close();
});

test('führen zwei Regeln zur selben Kategorie, stehen beide im Logbuch', async () => {
  const one: Rule = { ...phone, name: 'Büro', text: 'Büroanschluss ist Telekommunikation.', when: { suppliers: ['Turmfunk'], words: ['Büroanschluss'] } } as Rule;
  const two: Rule = { ...phone, name: 'Mobil', text: 'Mobilanschluss ist Telekommunikation.', when: { suppliers: ['Turmfunk'], words: ['Mobilanschluss'] } } as Rule;
  const text = invoice('TT-4711-zwei', '05.11.2026').replace('Büroanschluss  19 %  33,53 €', 'Büroanschluss  19 %  20,00 €\nMobilanschluss  19 %  13,53 €');
  const { flow } = setup([booked(1), booked(2), booked(3), fresh('zwei', { text })], [one, two]);
  assert.equal((await processReceipts(flow, { write: true }))[0]!.did, 'booked');
  const [entry] = flow.logbook.list();
  assert.deepEqual(entry!.trigger.kind === 'rule' && entry!.trigger.rules.map((r) => r.text), [one.text, two.text]);
  flow.close();
});

test('gibt Lexware eine Datei nicht heraus, wird der Beleg zur Rückfrage, und die übrigen kommen trotzdem dran', async () => {
  const { flow } = setup([booked(1), booked(2), booked(3), fresh('fehlt'), fresh('neu')]);
  const download = flow.api.download;
  let status = 404;
  flow.api.download = async (file) => { if (file === 'datei-fehlt') throw new LexwareError('Nicht da.', status); return download(file); };
  const results = await processReceipts(flow, { write: true });
  assert.deepEqual(results.map((r) => r.did).sort(), ['asked', 'booked']);
  assert.match(JSON.stringify(flow.questions.open()), /gibt mir die Datei zu diesem Beleg nicht heraus/);
  flow.close();
  const down = setup([fresh('fehlt')]).flow;
  status = 503;
  down.api.download = flow.api.download;
  await assert.rejects(processReceipts(down, { write: true }), 'ist Lexware gestört, fragt er nicht zu jedem Beleg');
  assert.equal(down.questions.open().length, 0);
  down.close();
});

test('hat der Nutzer die Datei an einem gebuchten Beleg getauscht, zählt die IBAN der alten nicht mehr', async () => {
  for (const [file, expected] of [['datei-alt1', ['iban']], ['getauscht', []]] as const) {
    const { flow } = setup([booked(1), booked(2), booked(3), fresh('neu')]);
    flow.texts.put('alt1', file, invoice('ALT-1', '05.07.2026', '33,53', '6,37', '39,90', 'DE55123456780000003003'));
    const [result] = await processReceipts(flow, { write: false });
    assert.deepEqual(reasons(result!), expected, file);
    flow.close();
  }
});

test('Geschäftsessen: Er fragt nach Anlass und Teilnehmern und schreibt beides an den Beleg', async () => {
  const meals: Rule = { type: 'book', name: 'Essen', text: 'Turmfunk ist Essen.', when: { suppliers: ['Turmfunk'] }, category: 'Bewirtungskosten (mit Geschäftspartnern)', autonomous: true };
  const run = async (more: Partial<Fake> = {}, remark?: string) => {
    const { flow, vouchers } = setup([...[1, 2, 3].map((n) => ({ ...booked(n), category: 'essen' })), fresh('neu', more)], [meals]);
    if (remark) vouchers.get('neu')!.remark = remark;
    return { flow, vouchers, result: (await processReceipts(flow, { write: true }))[0]! };
  };
  const { flow, vouchers, result } = await run();
  assert.deepEqual([result.did, reasons(result)], ['asked', ['meal']]);
  const [question] = flow.questions.open();
  await assert.rejects(acceptProposal(flow, question!, 'desktop'), /Anlass und Teilnehmer/);
  assert.equal(flow.questions.open().length, 1, 'die Frage bleibt offen');
  assert.equal((await acceptProposal(flow, question!, 'desktop', { occasion: 'Folgeauftrag', guests: 'Morgenstern, Ritterberg' }))!.outcome, 'done');
  assert.deepEqual([vouchers.get('neu')!.remark, vouchers.get('neu')!.voucherStatus], ['Anlass: Folgeauftrag. Teilnehmer: Morgenstern, Ritterberg', 'open']);
  assert.match(showEntry(flow.logbook.list()[0]!), /„Anlass: Folgeauftrag\. Teilnehmer: Morgenstern, Ritterberg“/);
  assert.equal((await run({}, 'Essen mit Morgenstern zum Folgeauftrag')).result.did, 'booked', 'in Lexware steht schon etwas dazu');
  assert.equal((await run({ text: `${invoice('TT-4711-neu', '05.11.2026')}\nAnlass: Folgeauftrag\nTeilnehmer: Morgenstern` })).result.did, 'booked', 'es steht auf dem Beleg');
});

test('nennt der Nutzer nur einen Posten, fragt er nach dem Rest, und ein Geschäftsessen bleibt für sich', () => {
  const positions = [{ text: 'Rosinen', netCents: 10000, taxPercent: 7 }, { text: 'Leihgebühr Silo', netCents: 1000, taxPercent: 19 }], receipt = { id: 'b', kind: 'invoice' as const, supplier: 'Mühle', grossCents: 11890, ibans: [], positions };
  const question = (...categories: string[]) => ({ id: 1, askedAt: '', receipt, decision: { action: 'ask' as const, questions: [{ reason: 'noRule' as const, message: 'x' }], shares: categories.map((category) => ({ category, taxPercent: 7, grossCents: 1, rule: '' })) } });
  const parts = [{ position: 2, category: 'Miete für Maschinen und Geräte' }], shares = (q: ReturnType<typeof answeredAs>) => q.decision.shares.map((s) => [s.category, s.taxPercent, s.grossCents]);
  const { grossCents: _, ...dollar } = question().receipt;
  assert.throws(() => answeredAs({ ...question(), receipt: { ...dollar, positions: [], foreign: { currency: 'USD', cents: 4500 } } }, { category: 'Lizenzen und Konzessionen' }), /45,00 USD.*Betrag in Euro/, 'gelesen ist er, nur der Betrag in Euro fehlt');
  assert.throws(() => answeredAs(question(), { parts }), /Worauf gehört der Rest: „Rosinen“\?/);
  const both = [['Wareneinkauf', 7, 10700], ['Miete für Maschinen und Geräte', 19, 1190]];
  assert.deepEqual(shares(answeredAs(question(), { category: 'Wareneinkauf', parts })), both);
  assert.deepEqual(shares(answeredAs(question('Wareneinkauf'), { parts })), both, 'der Rest bleibt, wie vorgeschlagen');
  assert.throws(() => answeredAs(question('Wareneinkauf'), { parts: [...parts, ...parts] }), /passen nicht/);
  assert.throws(() => answeredAs(question('Wareneinkauf'), { parts: [{ position: 2, category: 'Bewirtungskosten (mit Geschäftspartnern)' }] }), /Geschäftsessen/);
  assert.throws(() => answeredAs(question('Wareneinkauf'), { parts: [{ position: 2, category: 'Fremdleistungen §13b' }] }), /Umsatzsteuer/);
  assert.throws(() => answeredAs(question('Wareneinkauf'), { parts: [{ position: 2, category: 'Büroeinrichtung' }] }), /Neben einer Anschaffung/);
  const untaxed = { ...question(), receipt: { ...receipt, grossCents: 1000, positions: [{ text: 'Bildbearbeitung', netCents: 1000, taxPercent: 0 }] } };
  assert.deepEqual(shares(answeredAs(untaxed, { category: 'Fremdleistungen §13b' })), [['Fremdleistungen §13b', 19, 1000]]);
  assert.throws(() => answeredAs(untaxed, { category: 'Fremdleistungen §13b' }, true), /passt nicht zu deinem Betrieb/);
  assert.throws(() => answeredAs(question(), { category: 'Büroeinrichtung' }), /Neben einer Anschaffung/, 'auch zwei Steuersätze auf derselben Kategorie');
});

test('einmal Gelesenes liest der nächste Lauf nicht neu: Liste, Kategorien und Vergleichsbelege', async (t) => {
  const { flow, vouchers } = setup([booked(1), booked(2), booked(3), fresh('neu')]);
  const known = new ShareStore(':memory:'), asked: string[] = [], { get } = flow.api;
  t.after(() => { flow.close(); known.close(); });
  flow.shares = known;
  flow.api.get = async <T>(path: string) => { asked.push(path); return get<T>(path); };
  for (const v of vouchers.values()) Object.assign(v, { updatedDate: '2026-12-02T10:00:00.000+01:00' });
  await processReceipts(flow, { write: false });
  const old = () => asked.filter((path) => path.startsWith('/vouchers/alt')).length;
  assert.equal(old(), 3);
  const listed = await readEntries({ get });
  asked.length = 0;
  const [result] = await processReceipts(flow, { write: true, listed });
  assert.deepEqual([result!.did, old(), asked.filter((path) => path.startsWith('/voucherlist')).length, asked.filter((path) => path === '/posting-categories').length], ['booked', 0, 0, 1]);
});
