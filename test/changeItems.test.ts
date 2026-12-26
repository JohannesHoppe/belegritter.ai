import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeItems, positionsTotal, withoutDraftName, type Position } from '../src/core/changeItems.ts';
import { likeLastIn } from '../src/core/likeLast.ts';

const items: Position[] = [
  { name: 'Beratung vor Ort', quantity: 3, unit: 'Stunde', unitCents: 9000, taxPercent: 19 }, { name: 'Lampen', quantity: 12, unit: 'Stück', unitCents: 2450, taxPercent: 19 }, { name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 5000, taxPercent: 19 },
];
/** So, wie der Wunsch aus dem ganzen Satz ankommt. Hausnummer, Postleitzahl und die 7 im Namen sind keine Mengen. */
const change = (wish: string) => { const { changes } = likeLastIn(`Mach ein Angebot wie letztes Mal, ${wish}, für den neuen Kunden Burg Zinne 7, Am Wall 3, 12345 Zinnstadt`); return changes === undefined ? undefined : changeItems(items, changes); };

test('Mengen, Preise, Rabatt und Gestrichenes', () => {
  for (const [wish, said, total] of [
    ['aber mit fünf Stunden', ['Beratung vor Ort: Menge 5 statt 3'], 94486], ['5 Stunden statt 3', ['Beratung vor Ort: Menge 5 statt 3'], 94486], ['aber mit 5 Stunden Beratung und ohne die Anfahrt', ['Beratung vor Ort: Menge 5 statt 3', 'Ohne: Anfahrt'], 88536],
    ['mit 4 Stunden und 10 Lampen', ['Beratung vor Ort: Menge 4 statt 3', 'Lampen: Menge 10 statt 12'], 77945], ['anderthalb Stunden Beratung', ['Beratung vor Ort: Menge 1,5 statt 3'], 57001], ['nur die Beratung', ['Ohne: Lampen', 'Ohne: Anfahrt'], 32130],
    ['aber mit 20 Lampen zu je 19,90 €', ['Lampen: Menge 20 statt 12', 'Lampen: 19,90 € statt 24,50 € je Stück'], 85442], ['aber die Anfahrt kostet 60 €', ['Anfahrt: 60,00 € statt 50,00 €'], 74256], ['Stundensatz 95 €', ['Beratung vor Ort: 95,00 € statt 90,00 € je Stunde'], 74851],
    ['plus Schulung für 100 €', ['Neu: Schulung'], 84966], ['aber mit 5 Stunden plus 2 Tage Schulung vor Ort zu je 80 € und ohne die Anfahrt', ['Beratung vor Ort: Menge 5 statt 3', 'Neu: Schulung vor Ort', 'Ohne: Anfahrt'], 107576],
    ['außerdem 4 Schalter à 12,50 €', ['Neu: Schalter'], 79016], ['mit 10 % Rabatt auf alles', ['Rabatt auf alles: 10 %'], 65759], ['mit 5 % Rabatt auf die Lampen', ['Lampen: 5 % Rabatt'], 71317],
  ] as const) {
    const changed = change(wish);
    assert.ok(changed && !('why' in changed), `${wish}: ${JSON.stringify(changed)}`);
    assert.deepEqual([changed.said.map((s) => s.replaceAll('\u00a0', ' ')), positionsTotal([...changed.items.filter((i) => i !== undefined), ...changed.added], true, changed.discount)], [said, total], wish);
  }
  assert.equal(items[0]!.quantity, 3, 'die Vorlage bleibt, wie sie ist');
});

test('eine neue Position bekommt Menge, Einheit und den Steuersatz der Vorlage', () => {
  for (const [wish, expected] of [
    ['plus Schulung für 100 €', ['Schulung', 1, 'pauschal', 10000]], ['zusätzlich 2 Stunden Schulung zu je 80 €', ['Schulung', 2, 'Stunde', 8000]], ['plus drei Tage Gerüst je 70 €', ['Gerüst', 3, 'Tag', 7000]],
    ['außerdem 4 Schalter à 12,50 €', ['Schalter', 4, 'Stück', 1250]], ['noch eine Einweisung für 1.200 € dazu', ['Einweisung', 1, 'pauschal', 120000]], ['plus Schulung 80 € pro Stunde', ['Schulung', 1, 'Stunde', 8000]],
  ] as const) {
    const changed = change(wish);
    assert.ok(changed && !('why' in changed), `${wish}: ${JSON.stringify(changed)}`);
    assert.deepEqual(changed.added.map((p) => [p.name, p.quantity, p.unit, p.unitCents, p.taxPercent]), [[...expected, 19]], wish);
  }
  const mixed = changeItems([items[0]!, { ...items[1]!, taxPercent: 7 }], 'plus Schulung für 100 €');
  assert.ok('why' in mixed && /verschiedene Steuersätze/.test(mixed.why));
});

test('der Name des Kunden endet, wo die Änderung beginnt', () => {
  for (const wish of ['aber mit 5 Stunden', 'plus Schulung für 100 €', 'ohne Anfahrt', 'nur mit 2 Stunden']) {
    const { customer, changes } = likeLastIn(`Mach ein Angebot wie letztes Mal für Burg Zinne ${wish}`);
    assert.deepEqual([customer, changes?.endsWith(wish)], ['Burg Zinne', true], wish);
  }
});

test('was er nicht sicher versteht, übergeht er nie still', () => {
  for (const [wish, why] of [
    ['aber 5 statt 4 Stunden', /Menge 3, nicht 4/], ['95 € statt 80 € für die Beratung', /90,00.€, nicht 80,00/], ['aber mit 5 Tagen', /Welche Position/], ['aber mit 5 Schaltern', /Welche Position/], ['plus Schulung', /fehlt der Preis/], ['plus 2 Stunden Schulung für 100 €', /je Stunde oder für alles/], ['plus 3 Lampen zu je 20 €', /steht schon in der Vorlage/], ['plus für 100 €', /neue Position verstehe ich nicht/],
    ['aber Lampen für 20 €', /je Stück\?/], ['aber mit 7 % Steuer', /nur als Rabatt/], ['aber zwei Stunden mehr', /nicht den Unterschied/], ['aber schöner', /Was anders werden soll/], ['ohne alles', /wegfallen soll/], ['ohne Beratung, ohne Lampen und ohne Anfahrt', /keine Position übrig/], ['mit 0 Lampen', /größer als null/],
  ] as const) {
    const changed = change(wish);
    assert.ok(changed && 'why' in changed, wish);
    assert.match(changed.why, why, wish);
  }
  const single = changeItems([items[0]!], 'aber mit 5 Lampen');
  assert.ok('why' in single, 'auch bei einer einzigen Position nicht geraten');
});

/** Je Zeile Menge, Preis, Rabatt und Steuersatz, dann der Rabatt auf alles und die Summe, die Lexware am 2026-12-26 im Testkonto dafür ausrechnete. */
test('rundet wie Lexware', () => {
  for (const [type, rows, discount, gross] of [
    ['net', [[4, 4150, 10, 19]], {percent: 7.5}, 16445],
    ['net', [[1, 1005, 0, 19]], {percent: 10}, 1076],
    ['net', [[3, 3333, 7.5, 19], [1.5, 3333, 10, 19]], {}, 16361],
    ['net', [[3, 3333, 7.5, 19], [1.5, 3333, 10, 7]], {}, 15821],
    ['net', [[1, 10003, 0, 19], [1, 5001, 0, 7]], {percent: 7.5}, 15961],
    ['net', [[1, 10005, 0, 19], [1, 5009, 0, 7]], {cents: 1000}, 16115],
    ['net', [[1.5, 3333, 0, 19], [2.5, 3333, 0, 19], [0.5, 3333, 0, 19]], {percent: 3}, 17315],
    ['gross', [[1.5, 3333, 10, 19], [1, 1005, 0, 7]], {percent: 7.5}, 5092],
    ['gross', [[4, 4150, 10, 19]], {percent: 7.5}, 13819],
    ['gross', [[1.5, 3333, 0, 19], [2.5, 3333, 0, 19]], {cents: 777}, 12556],
    ['net', [[1, 3, 0, 19], [1, 3, 0, 19], [1, 3, 0, 19]], {}, 11],
    ['net', [[7, 1999, 3.3, 19], [11, 777, 1.7, 7]], {percent: 2.2}, 24539],
  ] as ['net' | 'gross', [number, number, number, number][], { percent?: number; cents?: number }, number][]) {
    const positions = rows.map(([quantity, unitCents, discountPercent, taxPercent]) => ({ name: 'x', unit: 'Stück', quantity, unitCents, discountPercent, taxPercent }));
    assert.equal(positionsTotal(positions, type === 'net', discount), gross, JSON.stringify(rows));
  }
});

test('versteht auch, wie der Assistent und Menschen eine Änderung am Entwurf ausdrücken', () => {
  const draft: Position[] = [{ name: 'Workshop', quantity: 2, unit: 'Tag', unitCents: 90000, taxPercent: 19 }, { name: 'Anfahrt', quantity: 1, unit: 'pauschal', unitCents: 6000, taxPercent: 19 }];
  for (const [wish, said] of [
    ['Ändere im Angebot an die   die Menge von zwei Tagen auf drei Tage und gib 5 % Rabatt auf alles.', ['Workshop: Menge 3 statt 2', 'Rabatt auf alles: 5 %']],
    ['Ändere im Entwurf der Rechnung an die   den Preis für den Workshop auf 850 Euro je Tag und entferne die Position Anfahrt.', ['Workshop: 850,00 € statt 900,00 € je Tag', 'Ohne: Anfahrt']],
    ['Ergänze im Angebot an die   die Position Material, 1 pauschal zu 60 €.', ['Neu: Material']], ['Beim Angebot für   fehlt noch Material, 60 Euro', ['Neu: Material']], ['Füge im Angebot 2 Stunden Einweisung zu je 80 € hinzu', ['Neu: Einweisung']],
    ['Geh in der Rechnung mit dem Workshop auf 850 Euro am Tag runter und nimm die Anfahrt raus', ['Workshop: 850,00 € statt 900,00 € je Tag', 'Ohne: Anfahrt']], ['Mach im Angebot aus zwei Tagen drei', ['Workshop: Menge 3 statt 2']],
    ['Ändere den Entwurf des Angebots an die  : Füge eine zusätzliche Position „Material“ hinzu, 1 pauschal zu 60 €. Alles andere bleibt unverändert.', ['Neu: Material']], ['Ändere den Entwurf des Angebots an die  : aus 2 Tagen werden 3 Tage', ['Workshop: Menge 3 statt 2']],
    ['Erhöhe im Angebot den Preis für den Workshop von 900 € auf 950 €', ['Workshop: 950,00 € statt 900,00 € je Tag']], ['Setz im Angebot den Rabatt von 5 % auf 10 %', ['Rabatt auf alles: 10 %']], ['Entferne im Angebot den Rabatt', ['Ohne Rabatt']],
  ] as const) {
    const changed = changeItems(draft, withoutDraftName(wish));
    assert.deepEqual('why' in changed ? changed.why : changed.said.map((s) => s.replaceAll('\u00a0', ' ')), said, wish);
  }
});

test('nennt der Satz eine Position, ohne dass klar ist, was mit ihr geschieht, fragt er, statt sie zu übergehen', () => {
  for (const wish of ['Verlänger die Beratung und streich die Anfahrt', '10 % Rabatt auf alles, und die Lampen anders']) {
    const changed = changeItems(items, wish);
    assert.ok('why' in changed && /geschehen soll/.test(changed.why), wish);
  }
});
