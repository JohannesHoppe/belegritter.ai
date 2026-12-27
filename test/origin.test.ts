import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { tools } from '../src/agent/tools.ts';
import { Heard, unheard, watchedFields } from '../src/core/origin.ts';

const after = (...said: string[]) => { const heard = new Heard(); for (const text of said) heard.add(text, true); return heard; };

test('was niemand genannt hat, wird benannt, auch tief in den Positionen', () => {
  const input = { kunde: 'Burg Zinne', positionen: [{ bezeichnung: 'Workshop', menge: 2, preisJeEinheit: 1200 }, { bezeichnung: 'Anfahrt', menge: 1, preisJeEinheit: 80.5 }], rabattProzent: 0 };
  assert.deepEqual(unheard(input, after('2 Tage Workshop zu je 1.200 Euro')), ['Preis 80,50 €']);
  assert.deepEqual(unheard({ kilometer: 412 }, after('Ich war gestern in Musterstadt')), ['Strecke 412 km']);
  assert.deepEqual(unheard({ email: 'info@burg.example', telefon: '', plz: '12345' }, after('Leg die Burg Zinne an')), ['E-Mail-Adresse info@burg.example', 'Postleitzahl 12345']);
  assert.deepEqual(unheard({ iban: '""', telefon: ' ' }, after('Turmfunk ist Telekommunikation')), []);
});

test('jede Schreibweise zählt als genannt', () => {
  for (const [said, input] of [
    ['12,40 bezahlt', { betrag: 12.4 }], ['1.200,50 €', { betrag: 1200.5 }], ['{"betrag":1200.5}', { betrag: 1200.5 }], ['1200 Euro', { betrag: 1200 }], ['1.200 Euro', { betrag: 1200 }], ['1.234.567,89', { betrag: 1234567.89 }],
    ['zwei Stunden', { menge: 2 }], ['einen Tag, fünf Euro', { betrag: 5 }], ['zweitausend Euro', { preisJeEinheit: 2000 }], ['anderthalb Tage, also fünfzehnhundert', { betrag: 1500 }],
    ['Tel. 030/23125 123', { telefon: '030 23125123' }], ['Info@Burg.example', { email: 'info@burg.example' }],
  ] as const) assert.deepEqual(unheard(input, after(said)), [], said);
});

test('ein Zahlwort zählt nur als ganzes Wort', () => {
  for (const said of ['Ich war gestern in Leipzig', 'Kannst du mir helfen?', 'Das ist der einzige Kunde in Danzig', 'Tausendschön war dabei']) assert.deepEqual(unheard({ kilometer: 412 }, after(said)), ['Strecke 412 km'], said);
  for (const said of ['vierhundertzwölf Kilometer', 'Zwölf', 'fünfunddreißig Euro', 'siebenhundert', 'sechsundsechzig', 'dreieinhalb Tage', 'zweitausendfünfhunderteins']) assert.deepEqual(unheard({ kilometer: 412 }, after(said)), [], said);
});

test('Zahlen in Worten zählen nur beim Nutzer', () => {
  const heard = new Heard();
  heard.add('Hundert Dinge sind erledigt.');
  assert.deepEqual(unheard({ betrag: 100 }, heard), ['Betrag 100,00 €']);
});

/** Zahlen, die nur auf etwas zeigen oder einen Tag nennen. `termine` zählt, was der Nutzer aufgezählt hat, und führt höchstens zu einer Frage. */
const harmless = ['nummer', 'streichen', 'tagImMonat', 'termine'];
test('jede Zahl in einem Werkzeug, das etwas ändert, wird beobachtet oder ist bewusst ausgenommen', () => {
  type Schema = { type?: string | string[]; anyOf?: Schema[]; properties?: Record<string, Schema>; items?: Schema };
  const found = new Set<string>();
  const walk = (schema: Schema, key: string): void => {
    for (const s of schema.anyOf ?? []) walk(s, key);
    for (const [k, s] of Object.entries(schema.properties ?? {})) walk(s, k);
    if (schema.items) walk(schema.items, key);
    if ([schema.type].flat().some((t) => t === 'number' || t === 'integer')) found.add(key);
  };
  for (const tool of Object.values(tools)) if (tool.effect === 'fragt') walk(z.toJSONSchema(tool.fields, { io: 'input' }) as Schema, '');
  assert.ok(found.size > 8);
  assert.deepEqual([...found].filter((key) => !watchedFields.includes(key) && !harmless.includes(key)), []);
});
