import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MockLanguageModelV4 } from 'ai/test';
import { z } from 'zod';
import { assistantWith, type Shown, type Turn } from '../src/agent/assistant.ts';
import { tools } from '../src/agent/tools.ts';
import { Aliases } from '../src/core/aliases.ts';
import { inventedIban } from '../testdaten/belege.ts';

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
const secret = `Zita Amboss, Frau Klinke, zita@burg.example, 030 23125 123, ${inventedIban('0000000001')}`;
const leaks = /Amboss|Zita|Klinke|burg\.example|23125|0000000001/i;

type Schema = { type?: string | string[]; enum?: unknown[]; anyOf?: Schema[]; pattern?: string; format?: string; properties?: Record<string, Schema>; items?: Schema; minimum?: number; maximum?: number; minItems?: number };
/** Eine gültige Angabe zu jedem Feld. Freier Text nennt eine Person, so wie das Modell sie kennt. */
function sample(schema: Schema, key = ''): unknown {
  if (schema.enum) return schema.enum[0];
  if (schema.anyOf) return sample(schema.anyOf[0]!, key);
  switch ([schema.type].flat()[0]) {
    case 'object': return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, s]) => [k, sample(s, k)]));
    case 'array': return [sample(schema.items!, key)];
    case 'boolean': return true;
    case 'integer': case 'number': return Math.min(Math.max(1, schema.minimum ?? 1), schema.maximum ?? 1);
    default:
      if (schema.format === 'date') return '2027-01-09';
      if (schema.pattern?.includes('0[1-9]|1[0-2]')) return '2026-11';
      if (key === 'kennung') return 'x';
      return key === 'aufgabe' ? '1 + 1' : '[Person 1]';
  }
}

/** Wo Angaben zueinander passen müssen. */
const address = { strasse: 'Am Wall 3', plz: '12345', ort: 'Musterstadt', email: '[Mail 1]', telefon: '[Telefon 1]' };
const fitting: Record<string, object> = {
  verpflegung_eintragen: { losUm: '07:00', zurueckUm: '18:00' },
  rueckfragen: { beleg: 0 },
  entwurf_wie_letztes_mal: address, kontakt_anlegen: address, kontakt_aendern: address,
  entwurf: { zahlungsziel: 14, skonto: { prozent: 2, tage: 7 } }, beleg_weiterfuehren: { zu: 'rechnung', zahlungsziel: 14, skonto: null },
  abschlag_berechnen: { prozent: null }, zahlungserinnerung: { gebuehr: 0 }, regel_anlegen: { regeln: [{ art: 'vorlegen', satz: 'Immer zeigen', titel: 'Zeigen', lieferanten: ['Turmfunk'], tankstellen: false, woerter: [], abEuro: null, bisEuro: null, vorTag: null, kategorie: '', ohneRueckfrage: false, tagImMonat: null, verwendungszweck: '', ersetzt: '', iban: '' }] }, entwurf_aendern: { kennung: 'invoice/x/1' }, steuernummer_merken: { nummer: '1234567890' }, regeln: { suche: '' },
};
const inputFor = (name: string) => ({ ...sample(z.toJSONSchema(tools[name]!.fields, { io: 'input' }) as Schema) as object, ...fitting[name] });

/** Ruft ein Werkzeug auf und gibt zurück, was danach an das Modell geht. */
async function sentAfter(name: string, over: Partial<Turn>): Promise<string> {
  const requests: string[] = [], aliases = new Aliases();
  aliases.learn([{ name: 'Zita Amboss', also: ['Amboss'] }]);
  const shown: Shown[] = [{ id: 1, text: `Marke ${secret}`, items: [secret], waiting: false }, { text: secret, items: [secret], waiting: false, lacks: 'several' }];
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      requests.push(JSON.stringify(options.prompt));
      return requests.length === 1
        ? { content: [{ type: 'tool-call', toolCallId: 't1', toolName: name, input: JSON.stringify(inputFor(name)) }], finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage, warnings: [] }
        : { content: [{ type: 'text', text: 'Gut.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
    },
  });
  await assistantWith(model)({
    today: '2026-12-26', before: [{ by: 'user', text: secret }], aliases, relearn: async () => {}, said: () => secret, run: async () => shown, results: () => shown,
    drafts: async () => ({ drafts: [{ id: 'x', kind: 'invoice', version: 1, customer: secret, net: true, grossCents: 11900, items: [{ name: secret, quantity: 1, unit: 'Stunde', unitCents: 10000, taxPercent: 19 }], discount: { percent: 0 }, introduction: `Oben ${secret}`, remark: `Unten ${secret}`, descriptions: [`Einzelheit ${secret}`], texts: [`Zeile ${secret}`], terms: `Ziel ${secret}` }], more: 0 }),
    pitfalls: async () => [{ topic: 'steuer_ruecklage', text: secret }], categories: async () => [secret], rules: () => [{ text: secret, meaning: secret, autonomous: true }], search: () => [{ by: 'user', text: secret }],
    questions: { left: () => [{ supplier: secret, number: secret, reason: secret }], list: () => [{ id: 1, supplier: secret, number: secret, doubts: [secret] }], book: async () => shown, bookUsual: async () => shown, tell: async () => shown, askAgain: () => 1, leave: async () => ({ shown, open: 1 }), send: async () => shown },
    plan: { keep: () => [secret], finish: () => [secret] }, works: { list: () => [{ id: 'x', text: secret, state: secret }], withdraw: () => secret, accept: async () => [{ text: secret, waiting: false }], goOn: () => secret },
    followUps: { list: () => [{ id: 1, day: '2027-01-09', text: secret }], add: () => {}, remove: () => true }, mutes: { list: () => [], set: () => {} }, setFiler: () => {}, signal: new AbortController().signal, ...over,
  } as Turn);
  assert.equal(requests.length, 2, name);
  return requests[1]!;
}

/** Gibt nur Zahlen oder Festes zurück, nie Text aus Belegen, Kontakten oder dem Gespräch. */
const plainAnswers = ['rueckfrage_lassen', 'rueckfrage_zurueckholen', 'wiedervorlage', 'vorschlaege_abstellen', 'voranmeldung_merken', 'rechnen', 'datum', 'nachschlagen'];

for (const name of Object.keys(tools)) test(`${name}: Person, Mail, Telefon und Konto bleiben auf dem Rechner`, async () => {
  const sent = await sentAfter(name, {});
  assert.doesNotMatch(sent, leaks);
  const result = sent.slice(sent.indexOf('"type":"tool-result"'));
  assert.doesNotMatch(result, /"fehler"|Invalid|error-text/, 'der Aufruf selbst muss gelingen');
  if (!plainAnswers.includes(name)) assert.match(result, /\[(Person|Mail|Telefon|Konto) \d+\]/, 'das Ergebnis kam an');
});

test('auch eine Fehlermeldung nennt niemanden', async () => {
  const sent = await sentAfter('offene_rechnungen', { run: async () => { throw new Error(secret); } });
  assert.match(sent, /"fehler":"\[Person/);
  assert.doesNotMatch(sent, leaks);
});
