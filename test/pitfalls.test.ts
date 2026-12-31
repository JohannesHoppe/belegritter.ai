import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entry } from '../src/core/books.ts';
import type { Receipt } from '../src/core/decide.ts';
import { referencesOf } from '../src/knowledge/sources.ts';
import { crossesLimit, bigCash, buildingTax, gym, onlyPdf, pitfallsFor, type PitfallFacts } from '../src/core/pitfalls.ts';
import { topics } from '../src/knowledge/topics.ts';

let count = 0;
const entry = (type: string, euros: number, date: string, name = `Kunde ${count}`, openEuros = 0): Entry => ({ id: `e${++count}`, type, status: openEuros > 0 ? 'open' : 'paid', name, date, created: date, grossCents: euros * 100, openCents: openEuros * 100 });
const paid = (name: string, purpose: string, euros: number, date: string) => ({ name, purpose, cents: -euros * 100, date });
const keys = (facts: Partial<PitfallFacts>) => {
  const found = pitfallsFor({ today: '2026-10-15', entries: [], transactions: [], smallBusiness: false, taxFree: false, company: false, ...facts });
  for (const p of found) { assert.ok(p.topic in topics, p.topic); assert.match(p.text, /Steuerberat(?:er|ung)/, p.key); assert.ok(topics[p.topic as keyof typeof topics].sources.length > 0, `${p.key}: ohne Quelle fehlt die Zeile, dass das keine Steuerberatung ist`); }
  return found.map((p) => p.key.replace(':2026', ''));
};
const old = entry('invoice', 5000, '2025-06-01');

test('Kleinunternehmer: vor der Rechnung, die über die Grenze führt, sagt er es', () => {
  const at = (cents: number, ...entries: Entry[]) => crossesLimit(entries, '2026-12-10', cents * 100);
  const already = (euros: number) => entry('invoice', euros, '2026-05-01');
  assert.equal(at(1000, old, already(24000)), undefined, 'genau 25.000 € sind noch erlaubt');
  assert.match(at(2000, old, already(24000))!, /ab Januar Umsatzsteuer/);
  assert.doesNotMatch(at(2000, old, already(24000))!, /gegründet/);
  assert.match(at(2000, already(24000))!, /dieses Jahr gegründet, schon auf dieser/);
  assert.match(at(2000, old, entry('invoice', 24000, '2026-05-01', 'A', 24000))!, /wenn alle bezahlt werden/);
  assert.equal(at(2000, old, already(30000)), undefined, 'dazu hat er schon etwas gesagt');
  assert.match(at(2000, old, already(99000))!, /Schon diese Rechnung braucht dann Umsatzsteuer/);
  assert.match(at(2000, already(24000))!, /Steuerberater/);
});

test('Kleinunternehmer: gewarnt wird vor der Grenze, an ihr und nach dem Jahr, und es zählt nur, was bezahlt ist', () => {
  const at = (...entries: Entry[]) => keys({ smallBusiness: true, taxFree: true, company: true, entries: [old, ...entries] });
  assert.deepEqual(at(entry('invoice', 19000, '2026-05-01')), []);
  assert.deepEqual(at(entry('invoice', 21000, '2026-05-01')), ['klein-20']);
  assert.deepEqual(at(entry('invoice', 30000, '2026-05-01', 'A', 15000)), []);
  assert.deepEqual(at(entry('invoice', 26000, '2026-05-01')), ['klein-25']);
  assert.deepEqual(at(entry('invoice', 26000, '2026-05-01'), entry('creditnote', 3000, '2026-05-09')), ['klein-20']);
  assert.deepEqual(at(entry('invoice', 85000, '2026-05-01')), ['klein-80']);
  assert.deepEqual(at(entry('invoice', 101000, '2026-05-01')), ['klein-100']);
  assert.deepEqual(at(entry('invoice', 26000, '2025-05-01')), ['klein-vorjahr']);
  assert.match(pitfallsFor({ today: '2026-10-15', entries: [entry('invoice', 26000, '2026-05-01')], transactions: [], smallBusiness: true, taxFree: true, company: true })[0]!.text, /erst dieses Jahr gegründet/);
});

test('im Dezember nennt er offene Rechnungen von Lieferanten, die bezahlt noch dieses Jahr zählen', () => {
  const good = entry('invoice', 60000, '2026-05-01'), bill = (euros: number) => entry('purchaseinvoice', euros, '2026-12-10', 'Holzhandel Jahresring', euros);
  const at = (more: Partial<PitfallFacts>) => keys({ today: '2026-12-28', entries: [good, bill(900)], ...more }).includes('bezahlen');
  assert.equal(at({}), true);
  for (const quiet of [{ today: '2026-11-28' }, { balance: true }, { company: true }, { entries: [good, bill(100)] }, { entries: [entry('invoice', 9000, '2026-05-01'), bill(900)] }, { entries: [good, entry('purchaseinvoice', 900, '2026-12-10')] }]) assert.equal(at(quiet), false, JSON.stringify(quiet).slice(0, 60));
  const text = (income: number, more: Partial<PitfallFacts> = {}) => pitfallsFor({ today: '2026-12-28', entries: [entry('invoice', income, '2026-05-01'), bill(5950), bill(5950)], transactions: [], smallBusiness: false, taxFree: false, company: false, ...more })[0]!.text;
  assert.match(text(60000), /noch 2 Rechnungen von Lieferanten über rund 11\.900 € als offen/);
  assert.doesNotMatch(text(60000), /80\.000/);
  assert.match(text(100000), /Bleiben sie offen, liegt dein Gewinn vielleicht über 80\.000 €/);
  assert.doesNotMatch(text(100000, { freelance: true }), /80\.000/);
  const ahead = (balance: boolean) => pitfallsFor({ today: '2026-12-28', entries: [good], transactions: [], smallBusiness: false, taxFree: false, company: false, balance }).find((p) => p.key.startsWith('jahresende'))!.text;
  assert.match(ahead(false), /Besprich mit deinem Steuerberater, ob es sich lohnt, jetzt noch zum Beispiel 1\.000 € auszugeben/);
  assert.doesNotMatch(ahead(true), /1\.000 €/, 'in einer Bilanz senkt gekauftes Material den Gewinn erst, wenn es verbraucht ist');
});

test('freie Berufe erinnert er nicht an Gewerbesteuer und Bilanz', () => {
  const rich = [entry('invoice', 150000, '2026-05-01')];
  assert.deepEqual(['gewerbe', 'bilanz'].filter((k) => keys({ entries: rich }).includes(k)), ['gewerbe', 'bilanz']);
  assert.deepEqual(['gewerbe', 'bilanz'].filter((k) => keys({ entries: rich, freelance: true }).includes(k)), []);
  assert.deepEqual(['gewerbe', 'bilanz'].filter((k) => keys({ entries: rich, balance: true }).includes(k)), ['gewerbe']);
});

test('für steuerfreie Leistungen ohne Kleinunternehmerregelung gibt es keine Umsatzgrenze', () => {
  assert.deepEqual(keys({ taxFree: true, company: true, entries: [old, entry('invoice', 150000, '2026-05-01')] }), []);
});

test('Einkommensteuer: an die Rücklage erinnert er nur ohne Vorauszahlung oder wenn das Jahr viel besser läuft', () => {
  const good = [entry('invoice', 23800, '2026-05-01'), entry('invoice', 2000, '2026-06-01')], tax = [paid('Finanzamt Zinnburg', 'EINK.ST 3.VJ.26', 900, '2026-09-10')];
  assert.deepEqual(keys({ entries: good }), ['steuer', 'kasse-privat']);
  const said = (transactions: PitfallFacts['transactions']) => pitfallsFor({ today: '2026-10-15', entries: good, transactions, smallBusiness: false, taxFree: false, company: false })[0]!.text;
  assert.match(said([]), /noch nicht gelesen/, 'ohne gelesene Umsätze behauptet er nichts über das Konto');
  assert.match(said([paid('Turmfunk', 'Rechnung', 40, '2026-09-10')]), /sehe ich auf deinem Konto nicht/);
  assert.deepEqual(keys({ entries: good, transactions: [paid('Finanzamt Zinnburg', 'UMS.ST AUG.26', 900, '2026-09-10')] }), ['steuer', 'kasse-privat']);
  assert.deepEqual(keys({ entries: good, transactions: tax }), ['kasse-privat']);
  const before = ['01', '02', '03', '04', '05', '06'].map((m) => entry('invoice', 2000, `2025-${m}-01`));
  assert.deepEqual(keys({ entries: [...before, ...good], transactions: tax }), ['mehr', 'kasse-privat']);
  assert.deepEqual(keys({ entries: good, company: true }), [], 'eine GmbH zahlt andere Steuern');
  assert.deepEqual(keys({ entries: [entry('invoice', 23800, '2026-05-01'), entry('purchaseinvoice', 15000, '2026-05-02')] }), []);
});

test('ein schwaches Jahr: er rät, die Vorauszahlungen senken zu lassen, aber nicht wegen eines Rückstands beim Buchen', () => {
  const each = (year: string, euros: number, last = 12) => Array.from({ length: last }, (_, i) => entry('invoice', euros, `${year}-${String(i + 1).padStart(2, '0')}-05`));
  const tax = [paid('Finanzamt Zinnburg', 'EINK.ST 2.VJ.26', 900, '2026-06-10')], before = each('2025', 4000);
  const at = (more: Partial<PitfallFacts>) => keys({ today: '2026-09-01', entries: [...before, ...each('2026', 2000, 8)], transactions: tax, ...more }).includes('weniger');
  assert.equal(at({}), true);
  assert.equal(at({ entries: [...before, ...each('2026', 4000, 7)] }), false, 'August fehlt nur, weil noch nicht gebucht ist');
  assert.equal(at({ entries: [...before, ...each('2026', 4000, 3)] }), false, 'drei Monate gebucht, der Rest liegt noch');
  assert.equal(at({ entries: [...before, ...each('2026', 4000, 3), ...['04', '05', '06', '07'].map((m) => entry('purchaseinvoice', 100, `2026-${m}-05`))] }), false, 'Ausgaben sind gebucht, Einnahmen noch nicht');
  assert.equal(at({ entries: [...before, ...each('2026', 3500, 8)] }), false);
  for (const quiet of [{ transactions: [] }, { company: true }, { today: '2026-04-20' }, { entries: each('2026', 2000, 8) }]) assert.equal(at(quiet), false);
  const said = pitfallsFor({ today: '2026-09-01', entries: [...before, ...each('2026', 2000, 8)], transactions: tax, smallBusiness: false, taxFree: true, company: false }).find((p) => p.key === 'weniger:2026')!.text;
  assert.match(said, /Von Januar bis Juli 2026 bleiben dir nach deinen gebuchten Belegen rund 14\.000 €, im gleichen Zeitraum davor waren es rund 28\.000 €/);
});

test('Krankenkasse: auffällig ist ein kleiner Beitrag bei gutem Gewinn, nicht der Beitrag für Angestellte', () => {
  const entries = [entry('invoice', 47600, '2026-05-01'), entry('invoice', 11900, '2026-06-01')], tax = paid('Finanzamt Zinnburg', 'Einkommensteuer', 900, '2026-09-10');
  const monthly = (euros: number, name = 'AOK Zinnburg') => ['06', '07', '08', '09'].map((m) => paid(name, 'Beitrag', euros, `2026-${m}-15`));
  assert.deepEqual(keys({ entries, transactions: [tax, ...monthly(230)] }), ['kasse', 'gewerbe']);
  assert.deepEqual(keys({ entries, transactions: [tax, ...monthly(900)] }), ['gewerbe']);
  assert.deepEqual(keys({ entries, transactions: [tax, ...monthly(230), paid('Knappe Kuno', 'Gehalt Juni', 1800, '2026-06-30')] }), ['gewerbe']);
  assert.deepEqual(keys({ entries, transactions: [tax, ...monthly(230), ...monthly(120, 'Barmer')] }), ['gewerbe']);
});

test('nur ein Auftraggeber über Monate, das gute Jahresende und die Nähe zur Bilanz', () => {
  const tax = [paid('Finanzamt Zinnburg', 'Einkommensteuer', 900, '2026-09-10'), paid('Knappe Kuno', 'Gehalt', 10, '2026-09-10')];
  const alone = ['03', '04', '05', '06'].map((m) => entry('invoice', 2000, `2026-${m}-01`, 'Burg Zinne'));
  assert.deepEqual(keys({ entries: alone }), ['ein-kunde']);
  assert.deepEqual(keys({ entries: alone.slice(1) }), []);
  assert.deepEqual(keys({ entries: [...alone, entry('invoice', 3000, '2026-06-02', 'Mühle')] }), []);
  assert.deepEqual(keys({ entries: [entry('invoice', 90000, '2026-05-01')], transactions: tax, today: '2026-12-01' }), ['kasse-voraus', 'jahresende', 'zuschlaege', 'feier', 'geschenke', 'geraet', 'gewerbe', 'bilanz']);
});

test('was an Silvester verfällt, kommt zuerst, damit er es bei einem Hinweis am Tag noch rechtzeitig sagt', () => {
  const good = [entry('invoice', 90000, '2026-05-01'), entry('purchaseinvoice', 900, '2026-12-10', 'Holzhandel Jahresring', 900)];
  assert.deepEqual(keys({ today: '2026-12-28', entries: good }).slice(0, 3), ['bezahlen', 'kasse-voraus', 'jahresende']);
  assert.deepEqual(keys({ today: '2026-10-28', entries: good }).filter((k) => ['bezahlen', 'kasse-voraus', 'jahresende', 'geraet'].includes(k)), []);
  assert.ok(!keys({ today: '2026-12-28', entries: [entry('invoice', 400000, '2026-05-01')] }).includes('geraet'), 'über 200.000 € Gewinn gibt es keinen Investitionsabzugsbetrag');
});

test('mit Angestellten erinnert er im Winter an die Erstattung bei Krankheit und vor dem Sommer an Extras zum Urlaub', () => {
  const at = (day: string, more: Partial<PitfallFacts> = {}) => keys({ today: day, company: true, transactions: [paid('Knappe Kuno', 'Gehalt', 1800, `${day.slice(0, 8)}01`)], ...more });
  assert.deepEqual(at('2026-02-10'), ['krank']);
  assert.deepEqual(at('2026-06-10'), ['urlaub']);
  assert.deepEqual(at('2026-09-10'), []);
  for (const day of ['2026-02-10', '2026-06-10']) assert.deepEqual(at(day, { transactions: [] }), [], 'ohne Angestellte nützt beides nichts');
});

test('mit Angestellten denkt er an Weihnachtsfeier und Zuschläge, auch bei einer GmbH', () => {
  const pay = [paid('Knappe Kuno', 'Gehalt November', 1800, '2026-11-30')];
  assert.deepEqual(keys({ today: '2026-12-02', transactions: pay, company: true }), ['zuschlaege', 'feier']);
  assert.deepEqual(keys({ today: '2026-12-28', transactions: pay, company: true }), ['zuschlaege', 'mindestlohn'], 'nach dem Fest nützt der Hinweis zur Feier nichts mehr');
  assert.deepEqual(keys({ today: '2026-12-02', company: true }), []);
});

test('Anfang 2027 sagt er einmal, dass größere Lieferanten jetzt E-Rechnungen schicken müssen', () => {
  const at = (today: string, more: Partial<PitfallFacts> = {}) => pitfallsFor({ today, entries: [entry('purchaseinvoice', 300, '2027-01-04')], transactions: [], smallBusiness: false, taxFree: false, company: true, ...more }).map((p) => p.key).filter((key) => key.startsWith('erechnung'));
  assert.deepEqual(at('2027-01-05'), ['erechnung:2027']);
  assert.deepEqual(at('2027-01-05', { taxFree: true }), [], 'ohne Vorsteuer geht ihn das nichts an');
  assert.deepEqual(at('2027-05-05'), []);
});

test('im ersten Halbjahr 2027 sagt er, dass der Steuerbescheid jetzt ins Postfach bei ELSTER kommt', () => {
  const at = (today: string, entries = [entry('invoice', 300, '2026-11-04')]) => pitfallsFor({ today, entries, transactions: [], smallBusiness: true, taxFree: false, company: false }).map((p) => p.key).includes('bescheid:2027');
  assert.deepEqual([at('2027-01-02'), at('2027-06-30')], [true, true]);
  assert.deepEqual([at('2026-12-30'), at('2027-07-01'), at('2028-01-02'), at('2027-01-02', [])], [false, false, false, false]);
});

test('ab 2027 fragt er bei einer Firma nach, die mehr als 250 € nur als PDF berechnet', () => {
  const bill: Receipt = { id: 'a', kind: 'invoice', supplier: 'Holzhandel Jahresring GmbH', number: 'HJ-1', date: '2027-01-12', grossCents: 47600, ibans: [], positions: [{ text: 'Eiche', netCents: 40000, taxPercent: 19 }] };
  const hint = onlyPdf(bill)!;
  assert.match(hint.text, /Holzhandel Jahresring GmbH über 476,00\s€ ist keine E-Rechnung.*Steuerberater/);
  assert.match(hint.text, /Arbeit aus 2026, ist die Rechnung so noch in Ordnung/, 'bis Ende Juni gilt für Leistungen aus 2026 die Übergangsregel');
  assert.doesNotMatch(onlyPdf({ ...bill, date: '2027-07-01' })!.text, /2026/);
  assert.ok(hint.topic in topics);
  assert.equal(onlyPdf({ ...bill, id: 'b', number: 'HJ-2' })!.key, hint.key, 'je Lieferant nur einmal');
  const quiet: Partial<Receipt>[] = [{ date: '2026-12-30' }, { grossCents: 25000 }, { electronic: true }, { taxOnMe: true }, { supplier: 'Malermeisterin Pinselstrich' }, { kind: 'creditNote' }, { positions: [{ text: 'Versicherung', netCents: 47600, taxPercent: 0 }] }];
  for (const other of quiet) assert.equal(onlyPdf({ ...bill, ...other }), undefined, JSON.stringify(other));
});

test('bei einer großen Handwerkerrechnung fragt er vor dem Bezahlen nach der Freistellungsbescheinigung', () => {
  const bill = { id: 'b', kind: 'invoice', supplier: 'Dachwerk Ziegelfein GmbH', date: '2027-03-10', grossCents: 833000 } as const, today = '2027-03-15', text = 'Rechnung\nDachsanierung Werkstatt\nGesamtbetrag 8.330,00 €';
  const hint = buildingTax(bill, text, today)!;
  assert.match(hint.text, /Dachwerk Ziegelfein GmbH über 8\.330,00\s€.*vor dem Bezahlen.*15 %.*Steuerberater/);
  assert.deepEqual(referencesOf([hint.topic]).filter((r) => r.form).map((r) => r.address), ['https://eibe.bff-online.de/eibe/']);
  for (const work of ['Malerarbeiten im Büro', 'Elektroinstallation', 'Bauleistungen gemäß Angebot']) assert.ok(buildingTax(bill, work, today), work);
  for (const other of ['Fliesen, 40 Kartons', 'Lackierarbeiten am Transporter', 'Umbau der Webseite', 'Gartenarbeiten', `${text}\nFreistellungsbescheinigung liegt bei`]) assert.equal(buildingTax(bill, other, today), undefined, other);
  for (const other of [{ grossCents: 500000 }, { kind: 'creditNote' as const }, { date: '2026-11-01' }]) assert.equal(buildingTax({ ...bill, ...other }, text, today), undefined, JSON.stringify(other));
});

test('mehrere kleine Rechnungen desselben Handwerkers zählen für die Bauabzugsteuer zusammen', () => {
  const bill = { id: 'b', kind: 'invoice', supplier: 'Dachwerk Ziegelfein GmbH', number: 'Z-3', date: '2027-03-10', grossCents: 200000 } as const, text = 'Dachsanierung Werkstatt';
  const other = (more: Partial<Entry>): Entry => ({ ...entry('purchaseinvoice', 3500, '2027-02-01'), id: 'a', name: 'Dachwerk Ziegelfein GmbH', number: 'Z-2', ...more });
  const ask = (...others: Entry[]) => buildingTax(bill, text, '2027-03-15', others);
  assert.match(ask(other({}))!.text, /über 2\.000,00\s€.*im Jahr 2027 schon 5\.500,00\s€.*vor dem Bezahlen/);
  assert.equal(ask(), undefined);
  for (const quiet of [{ id: 'b' }, { number: 'Z-3' }, { status: 'voided' }, { date: '2026-12-30' }, { name: 'Malerei Pinselstrich' }, { type: 'invoice' }, { grossCents: 300000 }]) assert.equal(ask(other(quiet)), undefined, JSON.stringify(quiet));
  assert.equal(ask(other({}), other({ id: 'c', number: 'Z-2G', type: 'purchasecreditnote', grossCents: 100000 })), undefined, 'eine Gutschrift zählt dagegen');
  assert.doesNotMatch(buildingTax({ ...bill, grossCents: 600000 }, text, '2027-03-15', [other({})])!.text, /anderen Rechnungen/);
});

test('an Geschenke denkt er vor Weihnachten, an die Künstlersozialkasse vor dem 31. März', () => {
  const income = [entry('invoice', 1000, '2026-05-01')];
  assert.ok(keys({ today: '2026-11-20', entries: income }).includes('geschenke'));
  for (const today of ['2026-11-01', '2026-12-28']) assert.ok(!keys({ today, entries: income }).includes('geschenke'), today);
  assert.ok(keys({ today: '2027-01-15', advertised: true }).includes('ksk:2027'));
  assert.ok(!keys({ today: '2027-01-15' }).includes('ksk:2027'), 'ohne Werbung im letzten Jahr');
  assert.ok(!keys({ today: '2027-04-01', advertised: true }).includes('ksk:2027'), 'nach dem Stichtag');
});

test('steht auf einer großen Rechnung etwas von Barzahlung, nennt er rechtzeitig die Grenze ab Juli 2027', () => {
  const bill = { kind: 'invoice', supplier: 'Gabelstapler Hubmann', date: '2027-06-20', grossCents: 1_428_000 } as const, cash = 'Zahlung in bar bei Abholung.';
  const before = bigCash(bill, cash)!;
  assert.match(before.text.replace(/\s/g, ' '), /Gabelstapler Hubmann über 14\.280,00 € .*Ab dem 10\. Juli dürfen.*Steuerberater/);
  assert.match(bigCash({ ...bill, date: '2027-08-01' }, 'Barzahlung')!.text, /Seit dem 10\. Juli 2027 dürfen/);
  assert.equal(referencesOf([before.topic]).length, 2);
  for (const other of [{ grossCents: 1_000_000 }, { date: '2027-05-01' }, { kind: 'creditNote' as const }]) assert.equal(bigCash({ ...bill, ...other }, cash), undefined);
  for (const text of ['Bitte überweisen Sie den Betrag.', 'Keine Barzahlung.', 'Eine Barzahlung ist leider nicht möglich.', 'Zahlung nicht in bar.', 'Barcode und Barhocker', 'lieferbar']) assert.equal(bigCash(bill, text), undefined, text);
});

test('der Beitrag fürs Fitnessstudio ist privat, für Angestellte kann er steuerfrei sein', () => {
  const hint = gym({ kind: 'invoice', supplier: 'Fitness Hantelwerk GmbH' })!;
  assert.match(hint.text, /Hantelwerk GmbH klingt .*privat.*Angestellten.*50 €.*Steuerberater/);
  assert.equal(referencesOf([hint.topic]).length, 3);
  for (const supplier of ['Fitnessgeräte Eisenhart', 'Gymnasium Beispielstadt', 'Hotel Gutenacht', '']) assert.equal(gym({ kind: 'invoice', supplier }), undefined, supplier);
});

test('bis zum 10. Februar erinnert er an die Sondervorauszahlung, wenn letztes Jahr eine bezahlt ist', () => {
  const deposit = paid('Finanzkasse Beispielstadt', 'UMS.ST SONDERVORAUSZAHLUNG 2026', 1250, '2026-02-10');
  const at = (more: Partial<PitfallFacts> = {}) => pitfallsFor({ today: '2027-01-08', entries: [], transactions: [deposit], smallBusiness: false, taxFree: false, company: false, ...more }).find((p) => p.topic === 'sondervorauszahlung');
  assert.match(at()!.text.replace(/\s/g, ' '), /1\.250,00 € als Sondervorauszahlung.*Dezember.*Bis zum 10\.02\.2027.*für 2027.*Steuerberater/);
  assert.ok(at({ today: '2027-02-10', transactions: [{ ...deposit, purpose: 'USt 1/11 2026' }] }));
  const rate = paid('Leasing Beispiel GmbH', 'Leasing Rate 1/11', 400, '2026-02-10');
  assert.equal(at({ transactions: [rate] }), undefined, 'eine fremde Rate');
  assert.match(at({ transactions: [rate, deposit] })!.text, /1\.250,00/, 'die fremde Rate zählt nicht mit');
  for (const purpose of ['1/11 2026', 'Sondervorauszahlung']) assert.ok(at({ transactions: [{ ...deposit, purpose }] }), purpose);
  for (const purpose of ['UST 1/11', 'Umsatzsteuer 1/11 2026', 'UMS.ST 1/11']) assert.ok(at({ transactions: [paid('Landeskasse Beispiel', purpose, 1250, '2026-02-10')] }), purpose);
  for (const quiet of [{ today: '2027-02-11' }, { taxFree: true }, { transactions: [paid('Finanzkasse Beispielstadt', 'Umsatzsteuer 11/2026', 900, '2026-12-10')] }, { transactions: [{ ...deposit, date: '2025-02-10' }] }]) assert.equal(at(quiet), undefined, JSON.stringify(quiet));
});

test('sind freie Mitarbeiter gebucht, erklärt er, wann sie als angestellt gelten', () => {
  assert.deepEqual(keys({ freelancers: true }), ['frei']);
  assert.deepEqual(keys({}), []);
});

test('zum Jahreswechsel nennt er den neuen Mindestlohn, auch wenn im Januar noch kein Lohn abgebucht ist', () => {
  const wage = paid('Aushilfe Beispiel', 'Lohn November', 603, '2026-11-30');
  const at = (today: string, transactions = [wage]) => pitfallsFor({ today, entries: [], transactions, smallBusiness: false, taxFree: false, company: false }).map((p) => p.topic);
  for (const today of ['2026-12-31', '2027-01-04']) assert.ok(at(today).includes('mindestlohn'), today);
  for (const today of ['2026-12-01', '2027-03-01']) assert.ok(!at(today).includes('mindestlohn'), today);
  assert.ok(!at('2027-01-04', []).includes('mindestlohn'), 'wer niemanden angestellt hat');
  assert.ok(at('2027-01-04').includes('krank_erstattung'));
});

test('an die Kassenpflicht erinnert er ein Jahr vorher, wenn der Umsatz reicht und Bargeld hereinkommt', () => {
  const has = (facts: Partial<PitfallFacts>) => keys({ today: '2027-02-10', ...facts }).includes('kassenpflicht:2027');
  const entries = [entry('invoice', 130_000, '2026-06-01')], till = true;
  assert.ok(has({ entries, till }));
  assert.ok(has({ entries, transactions: [{ name: 'Muster Bank', purpose: 'Bareinzahlung', cents: 50_000, date: '2026-11-02' }] }), 'eingezahltes Bargeld genügt');
  assert.ok(!has({ entries }), 'ohne Bargeld');
  assert.ok(!has({ entries: [entry('invoice', 110_000, '2026-06-01')], till }), 'ohne Umsatzsteuer liegt er darunter');
  assert.ok(!has({ entries, till, taxFree: true }), 'steuerfreie Umsätze zählen meist nicht mit');
  assert.ok(!keys({ entries, till }).includes('kassenpflicht'), '2026 ist noch kein ganzes Jahr bekannt');
  assert.match(pitfallsFor({ today: '2028-02-10', entries: [entry('invoice', 130_000, '2027-06-01')], transactions: [], smallBusiness: false, taxFree: false, company: false, till }).find((p) => p.topic === 'kassenpflicht')!.text, /spätestens ab dem 1\. Juli 2028/);
});
