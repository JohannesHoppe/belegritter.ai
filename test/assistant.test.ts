import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MockLanguageModelV4 } from 'ai/test';
import { assistantWith, usualPrompt, type Turn } from '../src/agent/assistant.ts';
import { Aliases } from '../src/core/aliases.ts';
import { inventedIban } from '../testdaten/belege.ts';
import type { SalesWish } from '../src/core/salesDraft.ts';
import { calculate } from '../src/core/calculate.ts';

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
type Call = { tool: string; input: object };
type Reply = string | Call | Call[];
/** Ein gespieltes Modell. Es merkt sich, was es zu sehen bekam. */
function played(replies: Reply[]) {
  const seen: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      seen.push(JSON.stringify({ prompt: options.prompt.filter((p) => p.role !== 'system'), choice: options.toolChoice }));
      const reply = replies[seen.length - 1] ?? 'Fertig.';
      return typeof reply === 'string' ? { content: [{ type: 'text', text: reply }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] }
        : { content: [reply].flat().map((c, n) => ({ type: 'tool-call' as const, toolCallId: `t${seen.length}-${n}`, toolName: c.tool, input: JSON.stringify(c.input) })), finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage, warnings: [] };
    },
  });
  return { seen, assistant: assistantWith(model) };
}
function turn(text: string, over: Partial<Turn> = {}): Turn {
  const aliases = new Aliases();
  aliases.learn([{ name: 'Zita Amboss', also: ['Amboss'] }]);
  return { today: '2026-12-26', before: [{ by: 'user', text }], aliases, run: async () => [], propose: async () => [], search: () => [], questions: { list: () => [], book: async () => [], leave: async () => 0, send: async () => [] }, works: { list: () => [], withdraw: () => '', goOn: () => '' }, followUps: { list: () => [], add: () => {}, remove: () => false }, signal: new AbortController().signal, ...over };
}
const order = (satz: string, command = 'draftSales') => ({ tool: 'kommando', input: { command, satz, name: '[Person 1]', kategorie: '' } });

test('Namen von Personen verlassen den Rechner nicht, die Kommandos bekommen die echten, Firmen stehen offen da', async () => {
  const ran: unknown[] = [], { seen, assistant } = played([order('Schreib [Person 1] ein Angebot'), 'Das Angebot für [Person 1] liegt bereit.']);
  const answer = await assistant(turn('Angebot für Zita Amboss, wie bei Burg Zinne GmbH, Ansprechpartner ist Herr Klinke, klinke@burg.example', { run: async (sentence, wish) => { ran.push([sentence, wish]); return [{ text: 'Entwurf für Zita Amboss', items: ['Beratung: 100,00 €'], waiting: false }]; } }));
  assert.equal(answer, 'Das Angebot für Zita Amboss liegt bereit.');
  assert.deepEqual(ran, [['Schreib Zita Amboss ein Angebot', { command: 'draftSales', name: 'Zita Amboss' }]]);
  assert.equal(seen.length, 2);
  assert.match(seen[0]!, /Burg Zinne GmbH/);
  assert.doesNotMatch(seen.join(), /Amboss|Klinke|klinke/);
  assert.match(seen[1]!, /100,00/);
});

test('wartet eine Frage auf den Nutzer, läuft kein weiteres Kommando daran vorbei', async () => {
  let ran = 0;
  const { seen, assistant } = played([[order('Schreib ein Angebot'), order('Verschick es', 'sendDocument')], 'Sag Ja, dann verschicke ich es.']);
  assert.equal(await assistant(turn('Angebot schreiben und verschicken', { run: async () => { ran++; return [{ text: 'Soll ich?', waiting: true }]; } })), 'Sag Ja, dann verschicke ich es.');
  assert.equal(ran, 1);
  assert.match(seen[1]!, /Eine Frage wartet noch/);
  assert.match(seen[1]!, /"choice":\{"type":"none"\}/);
});

test('ein Angebot mit Agenda geht ohne Umweg über einen Satz, Unvollständiges geht zurück', async () => {
  const wishes: SalesWish[] = [], input = { art: 'angebot', kunde: 'Burg Zinne GmbH', positionen: [{ bezeichnung: 'Workshop', beschreibung: 'Tag 1: Grundlagen\nTag 2: Übungen', menge: 2, einheit: 'Tag', preisJeEinheit: 1500 }], preise: 'netto', rabattProzent: 0, einleitung: 'Guten Tag, [Person 1],', schluss: '' };
  const { seen, assistant } = played([{ tool: 'entwurf', input: { ...input, positionen: [{ ...input.positionen[0]!, preisJeEinheit: 0 }] } }, { tool: 'entwurf', input }, 'Passt es so?']);
  await assistant(turn('Angebot für Zita Amboss', { propose: async (wish) => { wishes.push(wish); return [{ text: 'Soll ich?', waiting: true }]; } }));
  assert.match(seen[1]!, /Menge und Preis über 0/);
  assert.deepEqual(wishes, [{ kind: 'quotation', customer: 'Burg Zinne GmbH', prices: 'net', introduction: 'Guten Tag, Zita Amboss,', items: [{ name: 'Workshop', description: 'Tag 1: Grundlagen\nTag 2: Übungen', quantity: 2, unit: 'Tag', unitCents: 150000 }] }]);
});

test('rechnen, Datum und ältere Nachrichten', async () => {
  const { seen, assistant } = played([{ tool: 'rechnen', input: { aufgabe: '3 * 1.250,00 + 2 * 180 * 0,30' } }, { tool: 'datum', input: { tag: '2026-12-26', tage: 14 } }, { tool: 'gespraech', input: { wort: 'Fahrt' } }, 'Gut.']);
  await assistant(turn('Und?', { search: () => [{ by: 'ritter', text: 'Fahrt zu Amboss' }] }));
  assert.match(seen[1]!, /3\.858/);
  assert.match(seen[2]!, /2027-01-09.*Samstag/);
  assert.match(seen[3]!, /Du: Fahrt zu \[Person 1\]/);
});

test('der Taschenrechner kennt deutsche Zahlen und lehnt alles andere ab', () => {
  for (const [task, result] of [['1.234,56 * 2', 2469.12], ['100 - 7,5%', 99.925], ['(2+3)×4', 20], ['-3 + 5', 2], ['0.3 * 100', 30], ['0,1 + 0,2', 0.3], ['1190 / 1,19', 1000]] as const) assert.equal(calculate(task), result, task);
  for (const task of ['', '1/0', '2 +', 'process.exit()', '(1+2', '3 4']) assert.throws(() => calculate(task), /kann ich nicht ausrechnen/, task);
});

test('Platzhalter bleiben im Gespräch gleich und kommen auch verändert zurück', () => {
  const aliases = new Aliases();
  aliases.learn([{ name: 'Zita Amboss', also: ['Amboss'] }]);
  const hidden = aliases.hide(`Zita Amboss, das Angebot, AMBOSS, RE-1007, ${inventedIban('0000000001')}`);
  assert.equal(hidden, '[Person 1], das Angebot, [Person 1], RE-1007, [Konto 1]');
  assert.equal(aliases.show('Person 1 und [Person 1], nicht Person 12'), 'Zita Amboss und Zita Amboss, nicht Person 12');
});

test('eine Wiedervorlage braucht einen Tag in der Zukunft und behält den echten Namen', async () => {
  const kept: [string, string][] = [], { seen, assistant } = played([{ tool: 'wiedervorlage', input: { tag: '2026-12-26', text: 'Angebot nachfassen' } }, { tool: 'wiedervorlage', input: { tag: '2027-01-09', text: '[Person 1] wegen AG-7 fragen' } }, { tool: 'wiedervorlagen', input: { streichen: 3 } }, 'Gut.']);
  await assistant(turn('Frag Zita Amboss in zwei Wochen', { followUps: { add: (day, text) => { kept.push([day, text]); }, list: () => [{ id: 4, day: '2027-01-09', text: 'Amboss fragen' }], remove: (id) => id === 3 } }));
  assert.match(seen[1]!, /in der Zukunft/);
  assert.deepEqual(kept, [['2027-01-09', 'Zita Amboss wegen AG-7 fragen']]);
  assert.match(seen[3]!, /gestrichen.*true.*\[Person 1\] fragen/);
});

test('zurückgenommen wird genau das, was der Nutzer meint', async () => {
  const gone: string[] = [], { seen, assistant } = played([{ tool: 'offen', input: {} }, { tool: 'zuruecknehmen', input: { kennung: 'A7' } }, 'Die Erinnerung mache ich nicht.']);
  const works = { list: () => [{ id: 'A7', text: 'Zahlungserinnerung an Zita Amboss', state: 'steht an' }], withdraw: (id: string) => { gone.push(id); return 'Zurückgenommen.'; }, goOn: () => '' };
  assert.equal(await assistant(turn('Die Erinnerung an Zita Amboss doch nicht', { works })), 'Die Erinnerung mache ich nicht.');
  assert.deepEqual(gone, ['A7']);
  assert.match(seen[1]!, /A7.*Person 1.*steht an/);
});

test('eine Rückfrage geht er mit dem Nutzer durch: Die Namen bleiben hier, und nach dem Vorlegen wartet er', async () => {
  const booked: unknown[] = [], left: number[] = [];
  const { seen, assistant } = played([{ tool: 'rueckfragen', input: {} }, { tool: 'rueckfrage_lassen', input: { nummer: 3 } }, [{ tool: 'rueckfrage_buchen', input: { nummer: 4, kategorie: '', anlass: 'Angebot für [Person 1]', teilnehmer: '[Person 1], ich' } }, { tool: 'rueckfrage_buchen', input: { nummer: 5, kategorie: 'Porto', anlass: '', teilnehmer: '' } }], 'Passt das so?']);
  const questions: Turn['questions'] = {
    list: () => [{ id: 3, supplier: 'Rabenpost', number: 'RP-1', date: '2026-12-02', grossCents: 1249, doubts: ['Dafür steht „Zita Amboss“ auf dem Beleg.'], proposal: [{ category: 'Porto', grossCents: 1249, taxPercent: 19 }] }, { id: 4, supplier: 'Gasthof Fallgitter', doubts: ['Es fehlt der Anlass.'], needsMeal: true }],
    book: async (id, answer) => { booked.push([id, answer]); return [{ text: 'Soll ich diesen Beleg so buchen?', waiting: true }]; }, send: async () => [], leave: async (id) => { left.push(id); return 1; },
  };
  assert.equal(await assistant(turn('Lass uns die Belege durchgehen', { questions })), 'Passt das so?');
  assert.match(seen[1]!, /12,49 €.*\[Person 1\].*Porto, 12,49 € mit 19 % Umsatzsteuer.*Anlass und Teilnehmer/);
  assert.doesNotMatch(seen.join(), /Zita/);
  assert.deepEqual([left, booked], [[3], [[4, { meal: { occasion: 'Angebot für Zita Amboss', guests: 'Zita Amboss, ich' } }]]]);
  assert.match(seen[3]!, /wartet noch auf den Nutzer.*"choice":\{"type":"none"\}/);
});

test('der eigene Startprompt ersetzt den mitgelieferten ab der nächsten Nachricht, die Kommandos kennt das Modell trotzdem, und Namen von Personen gehen nicht hinaus', async () => {
  const systems: string[] = [];
  let own: string | undefined;
  const assistant = assistantWith(new MockLanguageModelV4({ doGenerate: async ({ prompt }) => { systems.push(prompt.flatMap((p) => (p.role === 'system' ? [p.content] : [])).join()); return { content: [{ type: 'text', text: 'Gut.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] }; } }), () => own);
  await assistant(turn('Hallo'));
  own = 'Sprich wie ein Ritter. Meine Chefin ist Zita Amboss.';
  await assistant(turn('Hallo'));
  assert.ok(systems[0]!.startsWith(usualPrompt));
  assert.match(systems[1]!, /^Sprich wie ein Ritter\. Meine Chefin ist \[Person 1\]\.\n\nKommandos:\n- /);
  for (const s of systems) assert.match(s, /- openInvoices[^]*Heute ist der 2026-12-26/);
});
