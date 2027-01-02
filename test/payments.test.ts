import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignAround, assignPayments, careful, markManual, returnedFor, type Payable } from '../src/core/assignPayment.ts';
import { parseBankCsv, parseBankLine, toBankCsv } from '../src/core/bankFile.ts';
import type { Entry } from '../src/core/books.ts';
import { applyPrivateRules } from '../src/core/privatePayments.ts';
import { checkRule } from '../src/core/rules.ts';
import { readText } from '../src/core/readText.ts';
import { decide } from '../src/core/decide.ts';
import { payables } from '../src/flow/payables.ts';
import { linkClear, parseCashLine } from '../src/payments.ts';
import { inEuro } from '../src/rates/ecb.ts';
import { bankLines } from '../testdaten/umsaetze.ts';

const today = '2026-12-24';
const line = (text: string) => parseBankLine(text, today);
const entry = (number: string, name: string, cents: number, more: Partial<Entry> = {}): Entry => ({ id: number, type: 'purchaseinvoice', status: 'overdue', name, number, date: '2026-10-05', created: '2026-10-05', grossCents: cents, openCents: cents, ...more });
const books = [
  entry('T77-8', 'Turmfunk 77 GmbH', 3990, { date: '2026-08-05' }), entry('T77-9', 'Turmfunk 77 GmbH', 3990, { date: '2026-09-05' }), entry('T77-10', 'Turmfunk 77 GmbH', 3990),
  entry('2026-1107', 'Steuerbüro Federkiel', 21420), entry('RE0003', 'Burgbau Zinnen GmbH', 11900, { type: 'invoice', openCents: 7140 }),
];

const inTexts = (ofVoucher: (id: string) => string | undefined) => ({ ofVoucher, reading: () => undefined });

test('Umsatz von Hand: Vorzeichen, Datum und alle Angaben sind Pflicht', () => {
  assert.deepEqual(line(' 05.11.2026 ;Turmfunk;  Rechnung  0815 ; −1.900,00 € '), { date: '2026-11-05', name: 'Turmfunk', purpose: 'Rechnung 0815', cents: -190000 });
  assert.equal(line('05.11.2026; A; B; +0,05').cents, 5);
  for (const [text, message] of [
    ['05.11.2026; A; B; 39,90', /Vorzeichen/], ['05.11.2026; A; B; -39.90', /kein Betrag/], ['05.11.2026; A; B; -0,00', /0,00/], ['31.02.2026; A; B; -1,00', /kein Datum/],
    ['25.12.2026; A; B; -1,00', /Zukunft/], ['31.12.2013; A; B; -1,00', /01\.01\.2014/], ['05.11.2026; A; ; -1,00', /leer/], ['05.11.2026; A; -1,00', /vier Angaben/],
  ] as const) assert.throws(() => line(text), message, text);
});

test('die Datei für Lexware: Komma im Betrag, Anführungszeichen geschützt', () => {
  assert.equal(toBankCsv([{ date: '2026-11-05', name: 'Café „Zinne“ "Süd"', purpose: 'a;b', cents: -123456 }, { date: '2026-11-06', name: 'A', purpose: 'B', cents: 5 }]),
    '"Buchungsdatum";"Auftraggeber / Empfänger";"Verwendungszweck";"Betrag"\r\n"05.11.2026";"Café „Zinne“ ""Süd""";"a;b";"-1234,56"\r\n"06.11.2026";"A";"B";"0,05"\r\n');
});

test('E1 bis E5: Zahlung zu Beleg, zwei Belege, Skonto, ohne Beleg, Eingang', () => {
  const results = assignPayments(bankLines('77').map(line), books);
  assert.deepEqual(results.map((r) => r.kind === 'none' ? r.kind : [r.ids, r.sure, r.discountCents]), [
    [['T77-8'], true, undefined], [['T77-9', 'T77-10'], true, undefined], [['2026-1107'], false, 428], 'none', 'none', [['RE0003'], true, undefined],
  ]);
  assert.match(results[2]!.message, /Es fehlen 4,28 €, vermutlich Skonto/);
});

test('eine schon woanders gebuchte Zahlung nimmt der offenen ihren Beleg nicht weg, sicher ist es dann aber auch nicht', () => {
  const both = [line('29.10.2026;Turmfunk GmbH;Rechnung T-1;-49,99'), line('29.11.2026;Turmfunk GmbH;Rechnung T-1;-49,99')], bill = [entry('T-1', 'Turmfunk GmbH', 4999, { date: '2026-10-20' })];
  const taken = assignPayments(both, bill).map((a) => a.kind), at = taken.indexOf('vouchers'), other = 1 - at;
  assert.deepEqual([...taken].sort(), ['none', 'vouchers']);
  const found = assignAround((l) => l === both[at], both, bill)[other]!;
  assert.ok(found.kind === 'vouchers' && !found.sure);
  assert.match(found.message, /^Dieser Beleg passt auch zu einer Zahlung, die du abgehakt hast\./);
  assert.deepEqual(assignAround(() => false, both, bill), assignPayments(both, bill));
  assert.equal(assignAround((l) => l === both[other], both, bill)[other]!.kind, 'none', 'zwei offene teilen sich keinen');
});

test('geraten wird nicht', () => {
  const pay = (purpose: string, cents: number, entries: Payable[] = books, name = 'Turmfunk 77 GmbH') => assignPayments([{ date: '2026-11-01', name, purpose, cents }], entries)[0]!;
  const brief = (a: ReturnType<typeof pay>) => a.kind === 'none' ? 'none' : [a.ids, a.sure];
  assert.deepEqual(brief(pay('Danke', -3990)), [['T77-8'], false], 'eine Zahlung, drei gleiche Belege');
  assert.deepEqual(brief(pay('Danke', -3990, [books[0]!])), [['T77-8'], true]);
  assert.equal(brief(pay('Danke', -7980)), 'none', 'drei gleiche Belege ergeben mehrere Paare');
  assert.deepEqual(brief(pay('Danke', -7980, books.slice(0, 2))), [['T77-8', 'T77-9'], false]);
  assert.match(pay('T77-8', -5000).message, /offen sind 39,90 € und gezahlt wurden 50,00 €/);
  assert.match(pay('T77-8', -3990, [books[0]!, { ...books[0]!, id: 'zweiter' }]).message, /gibt es mehrfach/);
  assert.match(pay('Einkauf', -3990, [books[0]!], 'Ganz Anders').message, /Betrag passt.*der Name nicht/);
  assert.equal(pay('T77-80', -100).kind, 'none', 'T77-8 steckt nicht in T77-80');
  assert.equal(pay('T77-8', 3990).kind, 'none', 'ein Eingang bezahlt keine Ausgabe');
  assert.equal(pay('T77-8', -3990, [{ ...books[0]!, openCents: 0 }]).kind, 'none', 'schon bezahlt');
  assert.equal(pay('T77-8', -3990, [{ ...books[0]!, date: '2027-03-01' }]).kind, 'none', 'Beleg erst Monate später');
});

test('passt ein noch nicht gebuchter Beleg genauso gut, verknüpft er nicht von allein', () => {
  const pay = (unchecked: Entry[]) => assignPayments([{ date: '2026-09-07', name: 'Turmfunk 77 GmbH', purpose: 'Danke', cents: -3990 }], [books[0]!], unchecked)[0]!;
  const sure = (a: ReturnType<typeof pay>) => a.kind !== 'none' && a.sure;
  const waiting = entry('T77-9', 'Turmfunk 77 GmbH', 3990, { date: '2026-09-05', status: 'unchecked' });
  assert.equal(sure(pay([waiting])), false);
  assert.match(pay([waiting]).message, /Genauso passt .*T77-9.*noch nicht gebucht/);
  assert.equal(sure(pay([{ ...waiting, grossCents: 5000 }])), true, 'anderer Betrag');
  assert.equal(sure(pay([{ ...waiting, name: 'Kistenwerk' }])), true, 'anderer Lieferant');
});

test('was der Nutzer gelöst hat, verknüpft er nicht von allein wieder', () => {
  const found = { kind: 'vouchers' as const, ids: ['a'], sure: true, message: '' };
  assert.deepEqual([careful(found, true).sure, careful(found, false).sure], [false, true]);
});

const month = (m: number) => entry(`S-${m}00`, 'Spielfeld Cloud GmbH', 1200, { date: `2026-${String(m).padStart(2, '0')}-03` });
const paypal = (date: string, cents = -1200, shop = 'Spielfeld Cloud'): string => `${date}; PayPal Europe; 1044/PP.77.PP/. ${shop}, Ihr Einkauf bei ${shop}; ${(cents / 100).toFixed(2).replace('.', ',')}`;

test('PayPal ohne Nummer: ältester Umsatz zum ältesten Beleg, dann in der Zeit nach vorn', () => {
  const entries = [month(10), month(8), month(9)];
  const run = (dates: string[], from = entries) => assignPayments(dates.map((d) => line(paypal(d))), from).map((a) => a.kind === 'none' ? 'none' : [a.ids[0], a.sure]);
  assert.deepEqual(run(['06.10.2026', '05.08.2026', '04.09.2026']), [['S-1000', true], ['S-800', true], ['S-900', true]], 'jeder zu seinem Monat, gleich in welcher Reihenfolge die Umsätze kommen');
  assert.deepEqual(run(['10.10.2026', '11.10.2026', '12.10.2026']), [['S-800', true], ['S-900', true], ['S-1000', true]], 'alles auf einmal bezahlt');
  assert.deepEqual(run(['10.10.2026', '11.10.2026']), [['S-800', false], ['S-900', false]], 'einer bleibt übrig, welcher ist offen');
  assert.deepEqual(run(['05.08.2026', '04.09.2026', '06.10.2026'], [month(8), month(10)]), [['S-800', true], 'none', ['S-1000', true]], 'der Beleg vom September fehlt und wird gemeldet');
  assert.equal(assignPayments([line(paypal('05.08.2026', -1200, 'Ganz Anders'))], [month(8), { ...month(8), id: 'x' }])[0]!.kind, 'none', 'PayPal allein ist kein Händler');
  assert.equal(assignPayments([line('05.08.2026; BUERO MUELLER; Karte; -12,00')], [{ ...month(8), name: 'Büro Müller' }])[0]!.kind === 'vouchers', true, 'ausgeschriebene Umlaute');
});

test('jeden Monat derselbe Betrag: Fehlt eine Abbuchung, rutscht keine andere einen Monat weiter', () => {
  const invoice = (m: number, more: Partial<Entry> = {}) => entry(`TT-${m}`, 'Turmfunk 77 GmbH', 3990, { date: `2026-${String(m).padStart(2, '0')}-05`, ...more });
  const run = (months: number[], from: number[]) => assignPayments(months.map((m) => line(`07.${String(m).padStart(2, '0')}.2026; Turmfunk 77; Lastschrift; -39,90`)), from.map((m) => invoice(m))).map((a) => (a.kind === 'none' ? 'none' : [a.ids[0], a.sure]));
  assert.deepEqual(run([7, 8, 10, 11, 12], [7, 8, 9, 10, 11, 12]), [['TT-7', true], ['TT-8', true], ['TT-10', false], ['TT-11', false], ['TT-12', false]]);
  assert.deepEqual(run([10, 11, 12], [9, 10, 11, 12]).map((a) => a[0]), ['TT-10', 'TT-11', 'TT-12'], 'auch wenn die früheren schon zugeordnet sind');
  assert.equal(run([10, 11], [9, 10])[0]![1], false, 'gleich viele Zahlungen wie Belege, aber verschoben: nie ohne Rückfrage');
  assert.deepEqual(run([10, 11, 12], [10, 11, 12]), [['TT-10', true], ['TT-11', true], ['TT-12', true]]);
  const [found] = assignPayments([line('07.10.2026; Turmfunk 77; Lastschrift; -39,90')], [invoice(9), invoice(10)]);
  assert.match(found!.message, /TT-10 .*dieser liegt am nächsten an der Zahlung.*Stimmt das/);
});

test('um diesen Beleg kümmert sich der Nutzer selbst: keine Aufforderung, ihn zu buchen, und kein fehlender Beleg', () => {
  const card = { ...entry('KK-11', 'Burgbank Kartenservice', 41237, { status: 'unchecked', date: '2026-12-01' }), aside: true }, paid = line('03.12.2026; Burgbank Kartenservice; Abrechnung; -412,37');
  const [mine] = assignPayments([paid], [], [card]), [his] = assignPayments([paid], [], [{ ...card, aside: false }]);
  assert.deepEqual([mine!.kind, 'missing' in mine!], ['none', false]);
  assert.match(mine!.message, /kümmerst du dich selbst/);
  assert.match(his!.message, /Buche ihn zuerst/);
});

const dollarInvoice = `Dragonsoft Inc.
Invoice number: DS-2041
Date of issue: October 5, 2026
Subtotal $20.00
Total $20.00
Amount due $20.00 USD`;

test('Beleg in Dollar: Summe lesen, nie als Euro, immer nachfragen', () => {
  const read = readText(dollarInvoice, 'Elektro Ritterberg');
  assert.deepEqual([read.number, read.date, read.foreign, read.grossCents], ['DS-2041', '2026-10-05', { currency: 'USD', cents: 2000 }, undefined]);
  const total = (l: string) => readText(l).foreign;
  assert.deepEqual(total('Total: USD 1,234.56'), { currency: 'USD', cents: 123456 });
  assert.deepEqual(total('Gesamtbetrag 1’234.50 CHF'), { currency: 'CHF', cents: 123450 });
  assert.deepEqual(total('Amount paid £9.99'), { currency: 'GBP', cents: 999 });
  assert.equal(total('Total $20.00\nAmount due $25.00'), undefined, 'widersprüchlich');
  assert.equal(total('Total $20.00\nAll prices in CAD'), undefined, 'welcher Dollar?');
  assert.equal(readText('Gesamtbetrag 19,00 €\nTotal $20.00').foreign, undefined, 'Euro geht vor');
  const decision = decide({ id: 'x', ...read, supplier: 'Dragonsoft' }, { rules: [], booked: [], today });
  assert.equal(decision.action, 'ask');
  assert.match(decision.questions.map((q) => q.message).join(' '), /über 20,00 USD, gebucht wird in Euro/);
});

test('Dollar-Beleg und Euro-Abbuchung: die Abbuchung gilt, der Tageskurs prüft nur', async () => {
  const unchecked: Entry = { id: 'd', type: 'purchaseinvoice', status: 'unchecked', name: 'Dragonsoft', created: '2026-10-06', grossCents: 2000 };
  const entries = await payables([unchecked, month(8)], inTexts((id) => id === 'd' ? dollarInvoice : undefined), 'Elektro Ritterberg', async () => 1869);
  const pay = (amount: number, from = entries) => assignPayments([line(paypal('06.10.2026', amount, 'Dragonsoft'))], from)[0]!;
  assert.deepEqual(pay(-1900), { kind: 'vouchers', ids: ['d'], sure: true, euroCents: 1900, message: 'Bezahlt DS-2041 von Dragonsoft vom 05.10.2026 über 20,00 USD. Abgebucht wurden 19,00 €, dieser Betrag gilt.' });
  assert.equal(pay(-2100).kind, 'none', 'zu weit vom Kurs weg');
  const withoutRate = pay(-1900, await payables([unchecked], inTexts(() => dollarInvoice), 'Elektro Ritterberg', async () => undefined));
  assert.equal(withoutRate.kind, 'none', 'ohne Kurs keine Zuordnung');
  assert.match(withoutRate.message, /DS-2041.*20,00 USD.*Tageskurs fehlt/);
});

test('EZB-Kurs: letzter Banktag, und ohne Antwort kein Wert', async () => {
  const csv = 'KEY,CURRENCY,TIME_PERIOD,OBS_VALUE,TITLE\nK,USD,2026-10-02,1.0700,"a, b"\nK,USD,2026-10-01,1.0600,x\n';
  let asked = '';
  const answer = (body: string, status = 200) => (async (url: string) => { asked = url; return new Response(body, { status }); }) as unknown as typeof fetch;
  assert.equal(await inEuro({ currency: 'USD', cents: 2000 }, '2026-10-04', answer(csv)), 1869);
  assert.match(asked, /D\.USD\.EUR\.SP00\.A\?startPeriod=2026-09-24&endPeriod=2026-10-04&/);
  assert.equal(await inEuro({ currency: 'USD', cents: 2000 }, '2026-10-04', answer('', 404)), undefined);
  assert.equal(await inEuro({ currency: 'USD', cents: 2000 }, '2026-10-04', (async () => { throw new Error('kein Netz'); }) as typeof fetch), undefined);
  let tries = 0;
  assert.equal(await inEuro({ currency: 'USD', cents: 2000 }, '2026-10-04', (async () => { if (tries++ === 0) throw new Error('kein Netz'); return new Response(csv); }) as typeof fetch), 1869, 'ein zweiter Versuch');
  assert.equal(await inEuro({ currency: '../x', cents: 1 }, '2026-10-04', answer(csv)), undefined);
});

test('die geschriebene Datei lässt sich wieder lesen', () => {
  const lines = bankLines('77').map(line);
  assert.deepEqual(parseBankCsv(toBankCsv(lines), today), lines);
  assert.throws(() => parseBankCsv('a;b\n1;2', today), /nicht die Spalten/);
});

test('verknüpft nur Eindeutiges und hört auf, wenn zwei Ergebnisse hintereinander unklar sind', async () => {
  const transactions = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => ({ id, account: '', state: 'open' as const, date: '2026-10-12', name: id, purpose: '', cents: -100 }));
  const clear = (id: string) => ({ kind: 'vouchers' as const, ids: [id], sure: true, message: `Bezahlt ${id}.` });
  const linked: string[] = [], shown: string[] = [];
  await linkClear(transactions, [{ ...clear('1'), sure: false }, clear('2'), clear('3'), clear('4'), clear('5'), clear('6'), clear('7'), clear('8')], async (t) => {
    linked.push(t.id);
    if (t.id === 'b') throw new Error('Nicht verknüpft: Der Beleg ist weg.');
    return ['c', 'e'].includes(t.id) ? { outcome: 'done', detail: '' } : { outcome: 'unclear', detail: 'Keine Antwort.' };
  }, (text) => shown.push(text));
  assert.deepEqual(linked, ['b', 'c', 'd', 'e', 'f', 'g']);
  assert.deepEqual(shown.map((s) => /Rückfrage|Nicht verknüpft|nachgesehen|Unklar|höre hier auf/.exec(s)?.[0]), ['Rückfrage', 'Nicht verknüpft', 'nachgesehen', 'Unklar', 'nachgesehen', 'Unklar', 'Unklar', 'höre hier auf']);
});

test('ein gescheitertes Verknüpfen heißt auch so, und mit dem nächsten geht es weiter', async () => {
  const transactions = ['a', 'b'].map((id) => ({ id, account: '', state: 'open' as const, date: '2026-10-12', name: id, purpose: '', cents: -100 }));
  const shown: string[] = [];
  await linkClear(transactions, transactions.map(({ id }) => ({ kind: 'vouchers' as const, ids: [id], sure: true, message: `Bezahlt ${id}.` })),
    async (t) => t.id === 'a' ? { outcome: 'failed', detail: 'In Lexware steht etwas anderes.' } : { outcome: 'done', detail: '' }, (text) => shown.push(text.split('\n')[1]!.trim()));
  assert.deepEqual(shown, ['Nicht verknüpft: In Lexware steht etwas anderes.', 'Verknüpft und nachgesehen: Bezahlt b.']);
});

test('Kasse: Kategorie am Ende ist wahlweise', () => {
  assert.equal(parseCashLine('05.11.2026; Ich; Wechselgeld; +100,00; Privateinlagen', '2026-12-24').category, 'Privateinlagen');
  assert.equal(parseCashLine('05.11.2026; Turmfunk; Rechnung 0815; -39,90', '2026-12-24').category, undefined);
  assert.throws(() => parseCashLine('05.11.2026; Ich; Wechselgeld; +100,00;', '2026-12-24'), /Kategorie/);
});

test('fehlt zu einer Abbuchung der Beleg, sagt er das, außer er liegt noch ungebucht in Lexware', () => {
  const none = (text: string, unchecked: Entry[] = []) => { const [a] = assignPayments([line(text)], books, unchecked); assert.equal(a!.kind, 'none'); return a!; };
  const rent = '05.11.2026; Hausverwaltung Zugbrücke; Miete; -800,00';
  const unchecked = (name: string, cents: number, date: string, type = 'purchaseinvoice') => entry('M-11/26', name, cents, { status: 'unchecked', date, type });
  assert.equal('missing' in none(rent), true);
  assert.equal('missing' in none('05.11.2026; Kunde; Danke; +800,00'), false, 'zu einer Einnahme fehlt kein Beleg eines Lieferanten');
  const waiting = none(rent, [unchecked('Hausverwaltung Zugbrücke', 80000, '2026-10-01')]);
  assert.equal('missing' in waiting, false);
  assert.match(waiting.message, /M-11\/26 von Hausverwaltung Zugbrücke vom 01\.10\.2026.*noch nicht gebucht/);
  // Ohne brauchbaren Namen zählen Betrag und zeitliche Nähe.
  assert.match(none(rent, [unchecked('', 80000, '2026-11-01')]).message, /ein Beleg ohne Lieferanten/);
  for (const other of [unchecked('', 80000, '2026-10-01'), unchecked('Hausverwaltung Zugbrücke', 80001, '2026-11-01'), unchecked('Hausverwaltung Zugbrücke', 80000, '2026-11-01', 'salesinvoice')]) assert.equal('missing' in none(rent, [other]), true);
});

test('private Abbuchung: nur ohne Beleg, nur nach einer Regel, die Privates meint, und nie gegen eine andere', () => {
  const rule = (id: number, category: string, when: object, autonomous = false) => ({ id, rule: checkRule({ type: 'book', name: 'x', text: `Regel ${id}`, when, category, autonomous }) });
  const ask = { id: 9, rule: checkRule({ type: 'ask', name: 'x', text: 'Alles über 15 € zeigen', when: { fromCents: 1500 } }) };
  const old = { id: 10, rule: checkRule({ type: 'ask', name: 'x', text: 'Altes zeigen', when: { before: '2027-01-01' } }) };
  const kino = { date: '2026-12-11', name: 'Kino Zinnenblick', purpose: 'Kartenzahlung', cents: -1850 };
  const run = (rules: Parameters<typeof applyPrivateRules>[2], l = kino, entries: Payable[] = books) => applyPrivateRules([l], assignPayments([l], entries), rules)[0]!;
  const cinema = rule(1, 'Privatentnahmen', { suppliers: ['Kino Zinnenblick'] });
  const hit = run([cinema]);
  assert.deepEqual(run([cinema, old]), hit, 'eine Regel über alte Belege sagt nichts über Umsätze');
  assert.deepEqual([hit.kind, hit.kind === 'category' && [hit.category, hit.rule, hit.sure]], ['category', ['Privatentnahmen allgemein', 1, false]]);
  assert.match(hit.message, /„Regel 1“.*Stimmt das\?/);
  assert.equal(run([rule(1, 'Privat', { suppliers: ['Kino Zinnenblick'] }, true)]).kind, 'category');
  assert.equal(run([cinema], { ...kino, name: 'PayPal Europe', purpose: 'Ihr Einkauf bei Kino Zinnenblick' }).kind, 'category', 'der Händler steht im Zweck');
  assert.equal(run([rule(1, 'Reisekosten', { suppliers: ['Kino Zinnenblick'] })]).kind, 'none', 'Betriebliches braucht einen Beleg');
  assert.equal(run([cinema, rule(2, 'Bewirtung', { words: ['Kartenzahlung'] })]).kind, 'none', 'zwei Regeln widersprechen sich');
  const alone = rule(2, 'Privat', { words: ['Kartenzahlung'] }, true);
  for (const rules of [[alone, cinema], [cinema, alone]]) assert.equal((run(rules) as { sure: boolean }).sure, false, 'eine der Regeln will gefragt werden');
  assert.equal((run([alone]) as { sure: boolean }).sure, true);
  assert.equal(run([cinema, ask]).kind, 'none', 'der Nutzer will es sehen');
  const coffee = rule(3, 'Privat', { words: ['Kaffee'] }, true), about = (purpose: string) => run([coffee], { ...kino, purpose }).kind;
  assert.deepEqual(['Kaffee und Kuchen', 'Röstkaffee', 'Wartung Kaffeemaschine'].map(about), ['category', 'category', 'none'], 'das Grundwort zählt');
  const noTransfer = { id: 8, rule: checkRule({ type: 'transfer', name: 'x', text: 'Kino nie überweisen', when: { suppliers: ['Kino Zinnenblick'] }, prepare: 'never' }) };
  assert.equal(run([noTransfer, cinema]).kind, 'category', 'eine Regel über Überweisungen sagt nichts darüber, was gebucht wird');
  assert.equal(run([rule(1, 'Privat', { suppliers: ['Kino Zinnenblick'], toCents: 1000 })]).kind, 'none', 'über der Grenze');
  assert.equal(run([cinema], { ...kino, cents: 1850 }).kind, 'none', 'ein Eingang ist keine Entnahme');
  assert.equal(run([cinema], kino, [entry('K-1', 'Kino Zinnenblick', 1850, { date: '2026-12-10' })]).kind, 'vouchers', 'mit Beleg gilt der Beleg');
});

test('Die Zahlung zu einem Dollar-Beleg wartet, bis er gebucht ist, und ein fehlender Kurs verdeckt nichts', async () => {
  const unchecked: Entry = { id: 'd', type: 'purchaseinvoice', status: 'unchecked', name: 'Dragonsoft', created: '2026-10-06', grossCents: 2000 };
  const entries = await payables([unchecked], inTexts(() => dollarInvoice), 'Elektro Ritterberg', async () => 1869);
  const [manual] = markManual(assignPayments([line(paypal('06.10.2026', -1900, 'Dragonsoft'))], entries), entries);
  assert.ok(manual?.kind === 'vouchers' && !manual.sure && manual.manual && /sobald der Beleg gebucht ist/.test(manual.message));
  const withoutRate = await payables([unchecked], inTexts(() => dollarInvoice), 'Elektro Ritterberg', async () => undefined);
  const later = assignPayments([{ ...line(paypal('06.10.2026', -1900, 'Dragonsoft')), date: '2027-03-20' }], withoutRate)[0]!;
  assert.ok(later.kind === 'none' && later.missing, later.message);
});

test('eine Zahl im Verwendungszweck zählt bei einem fremden Empfänger nicht als Belegnummer', () => {
  const run = (name: string, purpose: string, number: string, cents = 5000) => assignPayments([{ date: '2026-10-07', name, purpose, cents: -cents }], [entry(number, 'Malerei Pinsel', cents), entry('SW-77', 'Stadtwerke Burgstadt', cents)])[0]!;
  const own = run('Stadtwerke Burgstadt', 'Kundennummer 1001 Abschlag Oktober', '1001');
  assert.deepEqual(own.kind === 'vouchers' && [own.ids, own.sure], [['SW-77'], true]);
  for (const [purpose, number] of [['Abschlag vom 05.12.2026', '0512'], ['Miete 2026/12', '2026-12'], ['Rate 50,00 EUR', '5000'], ['Miete 12/2026', '122026']] as const) {
    const other = run('Haus Zinne', purpose, number);
    assert.ok(other.kind === 'none' || !other.sure, purpose);
  }
  const clear = run('Inhaber Pinsel', 'RE-471100', 'RE-471100');
  assert.deepEqual(clear.kind === 'vouchers' && [clear.ids, clear.sure], [['RE-471100'], true], 'eine lange Nummer ist eindeutig');
});

test('nennt die Zahlung eine Rechnung, die fehlt, verknüpft er keine andere von allein', () => {
  const run = (purpose: string) => assignPayments([{ date: '2026-10-07', name: 'Turmfunk 77 GmbH', purpose, cents: -3990 }], [entry('TF-4711', 'Turmfunk 77 GmbH', 3990)])[0]!;
  for (const purpose of ['Rechnung TF-4712', 'TF-4712', 'Rechnungsnummer: 98765', 'RG-Nr. 98765 vom 01.10.2026']) {
    const found = run(purpose);
    assert.equal(found.kind === 'vouchers' && found.sure, false, purpose);
    assert.match(found.message, /dieser Beleg fehlt mir/, purpose);
  }
  for (const purpose of ['Danke', 'Rechnung vom 05.10.2026', 'Rechnung Oktober 2026', 'Kundennummer 55512', 'Rechnung 4711']) { const found = run(purpose); assert.equal(found.kind === 'vouchers' && found.sure, true, purpose); }
});

test('bezahlt eine Abbuchung mehrere noch nicht gebuchte Belege, fehlt keiner', () => {
  const laptops = ['BC-5510', 'BC-5511'].map((n) => entry(n, 'Blechkiste', 118900, { status: 'unchecked', openCents: 0 }));
  const pay = (cents: number) => assignPayments([{ date: '2026-10-06', name: 'Blechkiste', purpose: 'BC-5510 BC-5511', cents }], [], laptops)[0]!;
  assert.match(pay(-237800).message, /BC-5510.* und .*BC-5511.*buche sie zuerst/);
  assert.match(pay(-237900).message, /zu BC-5510.* und BC-5511.*Zusammen lauten sie auf 2\.378,00.€, gezahlt wurden 2\.379,00/);
  assert.deepEqual([pay(-237800), pay(-237900)].map((a) => a.kind === 'none' && a.missing), [undefined, undefined], 'sie sind da, nur nicht gebucht');
});

test('fehlt Geld wegen einer Retoure, vermutet er kein Skonto', () => {
  const invoice: Payable = { id: 'r', type: 'invoice', status: 'open', name: 'Hotel Schlossblick', number: 'RE-0711', date: '2026-11-30', created: '2026-11-30', grossCents: 140000, openCents: 140000 };
  const pay = (purpose: string) => assignPayments([{ date: '2026-12-24', name: invoice.name, purpose, cents: 136250 }], [invoice])[0]!;
  assert.deepEqual([pay('RE-0711'), pay('RE-0711 abzgl. Retoure 37,50')].map((a) => a.kind === 'vouchers' && a.discountCents), [3750, undefined]);
  assert.match(pay('RE-0711 abzgl. Retoure 37,50').message, /„Retoure“.*kein Skonto/);
});

test('eine Anzahlung ist eine Teilzahlung, und der Rest geht nicht von allein an einen anderen Beleg', () => {
  const bill = (id: string, number: string, date: string, openCents: number): Payable => ({ id, type: 'purchaseinvoice', status: 'open', name: 'Getränke Quellhof', number, date, created: date, grossCents: openCents, openCents });
  const [rest, first] = assignPayments([
    { date: '2026-12-24', name: 'Getränke Quellhof', purpose: 'Rest', cents: -66000 }, { date: '2026-12-10', name: 'Getränke Quellhof', purpose: 'GQ-3335 Anzahlung', cents: -60000 },
  ], [bill('a', 'GQ-3335', '2026-12-03', 126000), bill('b', 'GQ-3342', '2026-12-20', 66000)]);
  assert.ok(first?.kind === 'vouchers' && first.partial && !first.sure);
  assert.match(first.message, /600,00 € von 1\.260,00 €. Danach sind noch 660,00 € offen/);
  assert.ok(rest?.kind === 'vouchers' && !rest.sure);
  assert.deepEqual(rest.ids, ['a']);
  assert.match(rest.message, /ordne zuerst die zu/);
});

test('nennen zwei Zahlungen denselben Beleg, wartet die zweite auf die erste', () => {
  const pay = (part: number, cents: number) => ({ date: '2026-12-24', name: 'Papierhof', purpose: `PB-1497 Teil ${part}`, cents }), bill = (openCents: number) => entry('PB-1497', 'Papierhof', 6499, { openCents });
  const [first, second] = assignPayments([pay(1, -3999), pay(2, -2500)], [bill(6499)]);
  assert.ok(first?.kind === 'vouchers' && first.partial && !first.later && second?.kind === 'vouchers' && second.later && !second.sure);
  assert.match(second.message, /Ordne zuerst die frühere Teilzahlung zu/);
  const [alone] = assignPayments([pay(2, -2500)], [bill(2500)]);
  assert.ok(alone?.kind === 'vouchers' && alone.sure && !alone.later, 'hängt die erste schon daran, ist die zweite eindeutig');
});

test('steht Skonto und Guthaben im Zweck, nennt er beides und rät keine Aufteilung', () => {
  const [found] = assignPayments([{ date: '2026-10-20', name: 'Farbmühle', purpose: 'FM-2261 abzgl. Skonto und Guthaben', cents: -47760 }], [entry('FM-2261', 'Farbmühle', 50000)]);
  assert.match(found!.message, /stehen „Skonto“ und „Guthaben“.*zum anderen gehört eine Gutschrift/);
  assert.equal(found!.kind === 'vouchers' && found!.discountCents, undefined);
});

test('nennt eine Zahlung auch einen ungebuchten Beleg, sagt er, welcher noch zu buchen ist', () => {
  const second = entry('BC-5510', 'Blechkiste', 118900, { status: 'unchecked', openCents: 0 }), pay = (cents: number, purpose = 'BC-5510 BC-5511') => assignPayments([{ date: '2026-10-06', name: 'Blechkiste', purpose, cents }], [entry('BC-5511', 'Blechkiste', 118900)], [second])[0]!;
  assert.match(pay(-237800).message, /Bezahlt 2 Belege.*BC-5510 ist noch nicht gebucht. Buch ihn zuerst, dann geht der Betrag genau auf/);
  assert.doesNotMatch(pay(-240000).message, /genau auf/);
  assert.match(pay(-100000, 'BC-5510').message, /Gehört laut Verwendungszweck zu BC-5510.*lautet auf 1\.189,00.€, gezahlt wurden 1\.000,00.€.*noch nicht gebucht/);
});

test('zwei Kunden mit ähnlichem Namen und demselben Betrag: Er nennt beide und bietet keinen an', () => {
  const invoice = (number: string, name: string) => entry(number, name, 35700, { type: 'invoice' }), of = (...all: Payable[]) => assignPayments([{ date: '2026-10-20', name: 'Praxis Nord', purpose: 'Wartung', cents: 35700 }], all)[0]!;
  const both = of(invoice('RE-1201', 'Praxis Nord GmbH'), invoice('RE-1202', 'Praxis Nord MVZ'));
  assert.deepEqual(both.kind === 'vouchers' && [both.ids, both.sure, both.undecided], [['RE-1201', 'RE-1202'], false, true]);
  assert.match(both.message, /RE-1201 von Praxis Nord GmbH.*genauso zu RE-1202 von Praxis Nord MVZ/);
  const same = of(invoice('RE-1201', 'Praxis Nord GmbH'), invoice('RE-1202', 'Praxis Nord'));
  assert.equal(same.kind === 'vouchers' && same.undecided, undefined, 'dieselbe Firma, einmal ohne Rechtsform');
});

test('hat ein Kunde wegen einer Rückgabe weniger gezahlt, fehlt eine Gutschrift und keine Zahlung', () => {
  const invoice = entry('RE-0711', 'Hotel Schlossblick', 140000, { type: 'invoice', openCents: 3750 }), paid = (purpose: string, cents = 136250) => returnedFor(invoice, [{ date: '2026-12-24', name: 'Hotel Schlossblick', purpose, cents }]);
  assert.deepEqual([paid('RE-0711 abzgl. Retoure 37,50'), paid('RE-0711'), paid('RE-0710 abzgl. Retoure'), paid('RE-0711 abzgl. Retoure', -100)], [true, false, false, false]);
});

test('eine Gutschrift, die gleich abgezogen wurde, gehört mit zur Zahlung', () => {
  const credit = (number: string, cents: number, more: Partial<Entry> = {}) => entry(number, 'Holzhandel Birke', cents, { type: 'purchasecreditnote', ...more }), bill = entry('HB-1044', 'Holzhandel Birke', 45100);
  const one = (text: string, entries: Entry[]) => markManual(assignPayments([line(text)], entries), entries)[0]!;
  const both = one('20.10.2026; Holzhandel Birke; Rechnung HB-1044; -400,00', [bill, credit('HG-2031', 5100)]);
  assert.deepEqual([both.kind === 'vouchers' && both.ids, both.kind === 'vouchers' && both.manual], [['HB-1044', 'HG-2031'], undefined]);
  assert.match(both.message, /verrechnet mit der Gutschrift HG-2031.*51,00/);
  const unnumbered = one('20.10.2026; Holzhandel Birke; Danke; -400,00', [bill, credit('HG-2031', 5100)]);
  assert.deepEqual([unnumbered.kind === 'vouchers' && unnumbered.ids, unnumbered.kind === 'vouchers' && unnumbered.sure], [['HB-1044', 'HG-2031'], false]);
  const customer = one('20.10.2026; Burgbau; Rechnung RE-1009; +400,00', [entry('RE-1009', 'Burgbau', 45100, { type: 'invoice' }), entry('GS-3007', 'Burgbau', 5100, { type: 'creditnote' })]);
  assert.deepEqual(customer.kind === 'vouchers' && customer.ids, ['RE-1009', 'GS-3007'], 'auch wenn der Kunde weniger überweist');
  const small = one('20.10.2026; Holzhandel Birke; Rechnung HB-1044; -442,00', [bill, credit('HG-2031', 900)]);
  assert.deepEqual(small.kind === 'vouchers' && [small.ids, small.discountCents], [['HB-1044', 'HG-2031'], undefined], 'kein Skonto, wenn eine Gutschrift genau passt');
  for (const credits of [[credit('HG-2031', 5100), credit('HG-2032', 5100)], [credit('HG-2031', 5100, { name: 'Farben Kunterbunt' })], [credit('HG-2031', 5000)], [credit('HG-2031', 5100, { openCents: 0 })]]) {
    const other = one('20.10.2026; Holzhandel Birke; Rechnung HB-1044; -400,00', [bill, ...credits]);
    assert.deepEqual(other.kind === 'vouchers' && other.ids, ['HB-1044'], 'mehrdeutig, fremd, anderer Betrag oder schon verrechnet');
  }
});

test('eine Vermutung nach dem Betrag nimmt der richtigen Zahlung nicht den Beleg weg', () => {
  const [coffee, phone] = assignPayments([line('07.10.2026;Kaffeerösterei;Bohnen;-50,00'), line('09.10.2026;Turmfunk 77 GmbH;Danke;-50,00')], [entry('T77-1', 'Turmfunk 77 GmbH', 5000)]);
  assert.deepEqual([coffee!.kind, phone!.kind === 'vouchers' && phone!.ids], ['none', ['T77-1']]);
});

test('schreibt die Bank Umlaute aus, bleibt eine Rücksendung eine Rücksendung', () => {
  const [found] = assignPayments([line('20.10.2026;Burgbau Zinnen GmbH;RE-0711 abzgl. Ruecksendung 37,50;+1362,50')], [entry('RE-0711', 'Burgbau Zinnen GmbH', 140000, { type: 'invoice' })]);
  assert.match(found!.message, /gehört also eine Gutschrift und kein Skonto/);
});

test('hat ein Modell den Beleg in fremder Währung abgelesen, sucht er auch dazu die Abbuchung', async () => {
  const unchecked = entry('d', 'Dragonsoft Inc.', 0, { status: 'unchecked' });
  const [found] = await payables([unchecked], { ofVoucher: () => 'verschmiert', reading: () => ({ kind: 'invoice', supplier: 'Dragonsoft Inc.', date: '2026-10-05', number: 'DS-1', foreign: { cents: 4500, currency: 'USD' }, ibans: [], positions: [] }) }, 'Elektro Ritterberg', async () => 4100);
  assert.deepEqual([found!.number, found!.foreign], ['DS-1', { cents: 4500, currency: 'USD', euroCents: 4100 }]);
});
