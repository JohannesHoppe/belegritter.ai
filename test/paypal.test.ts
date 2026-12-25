import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignPayments, type Payable } from '../src/core/assignPayment.ts';
import { isPaypalFile, parsePaypal } from '../src/core/paypalFile.ts';
import { cashMove, findTransit, otherSide } from '../src/core/transit.ts';
import { isFee } from '../src/core/withoutReceipt.ts';

const head = 'Datum,Uhrzeit,Zeitzone,Beschreibung,Währung,Brutto,Entgelt,Netto,Guthaben,Transaktionscode,Name,Rechnungsnummer,Zugehöriger Transaktionscode,Auswirkung auf Guthaben';
type Told = [at: string, kind: string, currency: string, gross: string, fee: string, net: string, balance: string, code: string, name?: string, invoice?: string, related?: string, impact?: string];
const file = (...rows: Told[]) => `\ufeff${[head, ...rows.map(([at, kind, currency, gross, fee, net, balance, code, name = '', invoice = '', related = '', impact = '']) =>
  [...at.split(' '), 'Europe/Berlin', kind, currency, gross, fee, net, balance, code, name, invoice, related, impact].map((c) => `"${c.replaceAll('"', '""')}"`).join(','))].join('\r\n')}\r\n`;

const sale: Told = ['05.10.2026 09:00:00', 'Allgemeine Zahlung', 'EUR', '1.120,00', '-22,15', '1.097,85', '1.097,85', 'A1', 'Schmiede "Amboss", Inh. Glut', 'RE-2001'];
const second: Told = ['05.10.2026 10:00:00', 'Allgemeine Zahlung', 'EUR', '50,00', '-1,60', '48,40', '1.146,25', 'A2', 'Gasthof Zum Fallgitter', 'RE-2002'];
const payout: Told = ['06.10.2026 08:00:00', 'Von Nutzer eingeleitete Abbuchung', 'EUR', '-1.146,25', '0,00', '-1.146,25', '0,00', 'A3'];

test('eine Auszahlung wird aufgeschlüsselt: jede Zahlung ganz, die Gebühr für sich, zusammen auf den Cent', () => {
  const { lines, otherCurrency } = parsePaypal(file(sale, second, payout));
  assert.deepEqual(lines.map((l) => [l.date, l.name, l.cents]), [
    ['2026-10-05', 'Schmiede "Amboss", Inh. Glut', 112000], ['2026-10-05', 'PayPal', -2215], ['2026-10-05', 'Gasthof Zum Fallgitter', 5000], ['2026-10-05', 'PayPal', -160], ['2026-10-06', 'PayPal', -114625],
  ]);
  assert.equal(lines.reduce((s, l) => s + l.cents, 0), 0);
  assert.equal(otherCurrency, 0);
  assert.deepEqual(lines.map((l) => isFee(l)), [false, true, false, true, false]);
  const invoice: Payable = { id: 'r', type: 'salesinvoice', status: 'open', name: 'Schmiede "Amboss", Inh. Glut', number: 'RE-2001', date: '2026-10-01', created: '2026-10-01', grossCents: 112000, openCents: 112000 };
  const [first] = assignPayments(lines, [invoice]);
  assert.ok(first!.kind === 'vouchers' && first!.sure, first!.message);
});

test('die neueste Zahlung darf auch oben stehen, und gleiche Uhrzeiten in beliebiger Folge', () => {
  const newestFirst = parsePaypal(file(payout, second, sale));
  assert.equal(newestFirst.lines.at(-1)!.cents, -114625);
  const buy: Told = ['07.10.2026 08:00:00', 'PayPal Express-Zahlung', 'EUR', '-21,99', '0,00', '-21,99', '-21,99', 'B1', 'Turmfunk'];
  const funding: Told = ['07.10.2026 08:00:00', 'Bankgutschrift auf PayPal-Konto', 'EUR', '21,99', '0,00', '21,99', '0,00', 'B2', '', '', 'B1'];
  for (const rows of [[buy, funding], [funding, buy]]) assert.equal(parsePaypal(file(sale, second, payout, ...rows)).lines.length, 7);
});

test('geht das Guthaben nicht auf, liest er nichts ein; Vorgemerktes zählt nicht', () => {
  assert.throws(() => parsePaypal(file(sale, payout)), /geht am 06\.10\.2026 nicht auf/);
  const memo = (impact: string): Told => ['05.10.2026 09:30:00', 'Allgemeine Autorisierung', 'EUR', '-30,00', '0,00', '-30,00', '1.097,85', 'M1', 'Turmfunk', '', '', impact];
  assert.throws(() => parsePaypal(file(sale, memo(''), second)), /Auswirkung auf Guthaben/);
  assert.equal(parsePaypal(file(sale, memo('Memo'), second)).lines.length, 4);
});

test('bei fremder Währung zählt, was in Euro abging, mit dem Namen des Händlers', () => {
  const dollars: Told = ['04.11.2026 15:05:52', 'Handyzahlung', 'USD', '-20,00', '0,00', '-20,00', '-20,00', 'C1', 'Dragonsoft', 'DS-77001'];
  const rows: Told[] = [
    ['04.11.2026 15:05:52', 'Bankgutschrift auf PayPal-Konto', 'EUR', '18,69', '0,00', '18,69', '18,69', 'C2', '', '', 'C1'],
    ['04.11.2026 15:05:52', 'Allgemeine Währungsumrechnung', 'EUR', '-18,69', '0,00', '-18,69', '0,00', 'C3', '', '', 'C1'],
    dollars, ['04.11.2026 15:05:52', 'Allgemeine Währungsumrechnung', 'USD', '20,00', '0,00', '20,00', '0,00', 'C4', '', '', 'C1'],
  ];
  const { lines, otherCurrency } = parsePaypal(file(...rows));
  assert.deepEqual(lines.map((l) => [l.name, l.purpose, l.cents]), [
    ['PayPal', 'Bankgutschrift auf PayPal-Konto, Code C2', 1869], ['Dragonsoft', 'Allgemeine Währungsumrechnung, 20,00 USD, Rechnung DS-77001, Code C3', -1869],
  ]);
  assert.equal(otherCurrency, 0);
  assert.deepEqual(parsePaypal(file(dollars)), { lines: [], otherCurrency: 1 }, 'ohne Umrechnung bleibt das Geld auf einem Dollar-Guthaben');
});

test('was er nicht sicher lesen kann, lehnt er ab', () => {
  assert.ok(isPaypalFile(file(sale)));
  assert.ok(!isPaypalFile('"Buchungsdatum";"Auftraggeber / Empfänger";"Verwendungszweck";"Betrag"'));
  assert.throws(() => parsePaypal(file(sale).replace('Guthaben,', 'Stand,')), /fehlt: Guthaben/);
  assert.throws(() => parsePaypal(file(sale).replace('1.120,00', '1,120.00')), /kein Betrag/);
  assert.throws(() => parsePaypal(file(sale).replace('-22,15', '-22,16')), /Brutto und Entgelt/);
  assert.throws(() => parsePaypal(file(sale).replace('05.10.2026', '10\/05\/2026')), /kein Zeitpunkt/);
  assert.throws(() => parsePaypal(file(sale).trimEnd().slice(0, -3)), /bricht mitten/);
});

const move = (id: string, account: string, date: string, cents: number, name: string, purpose: string, state = 'open') => ({ id, account, date, cents, name, purpose, state });
const out = move('p', 'PayPal', '2026-10-06', -114625, 'PayPal', 'Von Nutzer eingeleitete Abbuchung, Code A3');
const into = move('b', 'Burgbank', '2026-10-08', 114625, 'PayPal Europe', 'Auszahlung');

test('Geldtransit: beide Seiten einer Auszahlung, und nur zusammen', () => {
  const both = findTransit([out, into]);
  assert.deepEqual([...both].map(([id, t]) => [id, t.partner, t.sure]), [['p', 'b', true], ['b', 'p', true]]);
  assert.match(both.get('b')!.message, /Auszahlung von PayPal.*06\.10\.2026 auf „PayPal“\.$/);
  const none = (...all: (typeof out)[]) => assert.equal(findTransit(all).size, 0);
  none(out);
  none(out, { ...into, name: 'Schmiede Amboss' });
  none(out, { ...into, date: '2026-10-13' });
  none(out, { ...into, cents: 114624 });
  none(out, into, { ...into, id: 'b2' });
  none(out, { ...out, id: 'p2' }, into);
  none(out, { ...into, state: 'partial' });
});

test('Geldtransit: im Zweifel fragt er', () => {
  for (const all of [[{ ...out, purpose: 'Zahlung an Turmfunk' }, into], [out, { ...into, state: 'assigned' }]]) {
    const found = findTransit(all);
    assert.equal(found.size, 2);
    assert.ok([...found.values()].every((t) => !t.sure && t.message.endsWith('Stimmt das?')));
  }
});

const from = move('g', 'Burgbank', '2026-12-11', -50000, 'Elektro Ritterberg', 'Rate 12');
const saved = move('r', 'Turmsparen', '2026-12-14', 50000, 'E. Ritterberg', 'Gutschrift');

test('Geldtransit zwischen eigenen Konten: erkannt am eigenen Namen, am anderen Konto oder am Wort, und er fragt immer', () => {
  for (const [a, b, own] of [
    [from, saved, 'Elektro Ritterberg'], [{ ...from, purpose: 'Umbuchung Dezember' }, saved, ''], [{ ...from, purpose: 'an Turmsparen' }, saved, ''], [from, { ...saved, purpose: 'Kreditkartenabrechnung 12/26' }, ''], [from, { ...saved, purpose: 'Rücklage' }, ''],
  ] as const) {
    const both = findTransit([a, b], own);
    assert.deepEqual([...both].map(([id, t]) => [id, t.partner, t.sure]), [['g', 'r', false], ['r', 'g', false]]);
    assert.match(both.get('g')!.message, /^Umbuchung von „Burgbank“ auf „Turmsparen“: .*14\.12\.2026 auf „Turmsparen“\. Stimmt das\?$/);
  }
  assert.equal(findTransit([from, saved], '').size, 0, 'nur derselbe Betrag ist Zufall');
  assert.equal(findTransit([from, { ...saved, account: 'Burgbank' }], 'Elektro Ritterberg').size, 0, 'auf demselben Konto ist es eine Erstattung');
  assert.equal(findTransit([from, saved, { ...saved, id: 'r2' }], 'Elektro Ritterberg').size, 0, 'zwei Gegenstücke');
});

test('sagt es der Nutzer selbst, genügt der Betrag, und es zählt der nächste Tag', () => {
  const plainOut = { ...from, name: 'Turm', purpose: '' }, later = { ...saved, id: 'r2', date: '2026-12-15' };
  assert.equal(otherSide([plainOut, later, saved], plainOut)?.id, 'r');
  assert.equal(otherSide([plainOut, saved, { ...later, date: saved.date }], plainOut), undefined);
  assert.equal(otherSide([plainOut, { ...saved, state: 'assigned' }], plainOut), undefined);
});

test('Bargeld: Kasse und Richtung aus dem Satz', () => {
  assert.deepEqual(cashMove('Ich habe 200 € abgehoben und in die Kasse gelegt'), { cash: true, withdrawn: true, direction: 'out' });
  assert.deepEqual(cashMove('300 € aus der Kasse aufs Konto eingezahlt'), { cash: true, withdrawn: false, direction: 'in' });
  assert.deepEqual(cashMove('Die 500 € von der Sparkasse sind auf der Rücklage'), { cash: false, withdrawn: false });
});
