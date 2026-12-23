import { generateText, Output, type LanguageModel } from 'ai';
import { z } from 'zod';
import { fuelStations } from '../core/catalog.ts';
import { checkRule, containsName, plain, type Condition, type Rule } from '../core/rules.ts';

/** Bewusst flach und mit festen Auswahlen, damit auch kleine lokale Modelle es treffen. */
const answerSchema = z.object({
  /** Zuerst: Kleine Modelle entscheiden besser, wenn sie den Wunsch vorher ausgeschrieben haben. */
  wish: z.string(),
  suppliers: z.array(z.string()),
  fuelStation: z.boolean(),
  words: z.array(z.string()),
  amountIs: z.enum(['egal', 'unter', 'hoechstens', 'mindestens', 'ueber']),
  amountEuro: z.number(),
  category: z.string(),
  dueDay: z.number().int(),
  kind: z.enum(['kategorie', 'vorlegen', 'frist', 'unklar']),
  title: z.string(),
});

type Answer = z.infer<typeof answerSchema>;
const empty: Answer = { wish: '', suppliers: [], fuelStation: false, words: [], amountIs: 'egal', amountEuro: 0, category: '', dueDay: 0, kind: 'kategorie', title: '' };
const examples: [string, Answer][] = [
  ['Schreibwaren Tintenfass ist immer Bürobedarf', { ...empty, wish: 'Belege als Bürobedarf buchen.', title: 'Schreibwaren', suppliers: ['Schreibwaren Tintenfass'], category: 'Bürobedarf' }],
  ['Rechnungen vom Kaufhaus Krone unter 30 € sind immer privat', { ...empty, wish: 'Kleine Belege als privat buchen.', title: 'Kleines vom Kaufhaus', suppliers: ['Kaufhaus Krone'], amountIs: 'unter', amountEuro: 30, category: 'Privatentnahmen' }],
  ['Tankbelege ab 90 € sind Kraftstoff', { ...empty, wish: 'Große Tankbelege als Kraftstoff buchen.', title: 'Volltanken', fuelStation: true, amountIs: 'mindestens', amountEuro: 90, category: 'Kraftstoff/Ladestrom' }],
  ['Wenn vom Kaufhaus Krone etwas über 250 € kommt, buch es nicht selbst, sondern zeig es mir', { ...empty, wish: 'Große Belege nicht buchen, sondern zeigen.', kind: 'vorlegen', title: 'Großes vom Kaufhaus', suppliers: ['Kaufhaus Krone'], amountIs: 'ueber', amountEuro: 250 }],
  ['Belege von Schmiede Amboss möchte ich immer sehen', { ...empty, wish: 'Belege immer zeigen.', kind: 'vorlegen', title: 'Schmiede', suppliers: ['Schmiede Amboss'] }],
  ['Die Miete an Hausverwaltung Zinne muss bis zum 3. bezahlt sein, sonst sag mir Bescheid', { ...empty, wish: 'An eine fehlende Zahlung erinnern.', kind: 'frist', title: 'Miete', suppliers: ['Hausverwaltung Zinne'], dueDay: 3 }],
  ['Heute ist schönes Wetter', { ...empty, wish: 'Keine Regel.', kind: 'unklar' }],
];

const instructions = (categories: string[]) => `Du übersetzt eine Buchhaltungsregel aus normalem Deutsch in Felder. Erfinde nichts, was nicht im Satz steht.
wish: Was soll mit den Belegen passieren? In einem kurzen Satz.
suppliers: Namen von Firmen, Händlern oder Ämtern, wie im Satz, aber in der Grundform, sonst leere Liste.
fuelStation: true, wenn es allgemein um Tankstellen oder Tankquittungen geht.
words: Waren oder Leistungen auf dem Beleg, die der Satz nennt, sonst leere Liste.
amountIs und amountEuro: "unter 10 €" ist unter 10, "bis 10 €" hoechstens 10, "ab 10 €" mindestens 10, "über 10 €" ueber 10. Ohne Betrag: egal und 0.
category: genau ein Name aus der Liste, wenn der Satz sagt, was die Belege sind. "privat" ist Privatentnahmen. Sonst "".
dueDay: nur bei kind "frist" der Tag im Monat, sonst 0.
kind: "kategorie" = Belege bekommen eine Kategorie. "vorlegen" = Belege nicht automatisch buchen, sondern dem Nutzer zeigen. "frist" = eine Zahlung muss jeden Monat bis zu einem Tag erfolgt sein. "unklar" = nichts davon.
title: zwei bis vier Wörter.
Kategorien: ${categories.join('; ')}

Beispiele:
${examples.map(([sentence, answer]) => `Satz: ${sentence}\nAntwort: ${JSON.stringify(answer)}`).join('\n')}`;

/**
 * Übersetzt den Satz des Nutzers in eine Regel. Das Ergebnis ist ein Vorschlag, den der Nutzer bestätigt.
 * An das Modell gehen nur der Satz und die Namen der Kategorien, keine Belegdaten.
 */
export async function translateRule(sentence: string, categories: string[], model: Exclude<LanguageModel, string>): Promise<Rule> {
  const text = sentence.trim().replace(/^neue regel\s*[:.]?\s*/i, '');
  const { output: answer } = await generateText({
    model, temperature: 0, maxRetries: 1, abortSignal: AbortSignal.timeout(120_000),
    output: Output.object({ schema: answerSchema }), instructions: instructions(categories), prompt: text,
  });

  const unclear = (why: string): never => { throw new Error(`Das habe ich nicht verstanden: ${why}`); };
  if (answer.kind === 'unklar') unclear('Der Satz nennt weder eine Kategorie noch einen Anlass zum Vorlegen oder eine Frist.');
  // Was das Modell nennt, muss im Satz stehen. So fällt Erfundenes auf, bevor es der Nutzer übersieht.
  for (const name of [...answer.suppliers, ...answer.words]) {
    if (!mentions(text, name)) unclear(`„${name}“ steht nicht in deinem Satz.`);
  }

  const name = answer.title.trim() || text.slice(0, 40);
  if (answer.kind === 'frist') {
    if (!numbers(text).includes(answer.dueDay)) unclear('Der Tag im Monat fehlt.');
    return checkRule({ type: 'expect', name, text, payees: answer.suppliers, dueDay: answer.dueDay });
  }

  const when: Condition = {};
  const generic = ['tankstelle', 'tankstellen', 'tankquittung', 'tankquittungen', 'tankbeleg', 'tankbelege'];
  const suppliers = [...answer.suppliers.filter((s) => !generic.includes(plain(s))), ...(answer.fuelStation && /tank/i.test(text) ? fuelStations : [])];
  if (suppliers.length > 0) when.suppliers = suppliers;
  const words = answer.words.filter((w) => !generic.includes(plain(w)) && !answer.suppliers.some((s) => containsName(s, w)));
  if (words.length > 0) when.words = words;

  const cents = Math.round(answer.amountEuro * 100);
  if (answer.amountIs !== 'egal') {
    if (!numbers(text).includes(answer.amountEuro)) unclear('Der Betrag steht nicht in deinem Satz.');
    if (answer.amountIs === 'unter') when.toCents = cents - 1;
    if (answer.amountIs === 'hoechstens') when.toCents = cents;
    if (answer.amountIs === 'mindestens') when.fromCents = cents;
    if (answer.amountIs === 'ueber') when.fromCents = cents + 1;
  } else if (/€|euro/i.test(text)) unclear('Der Satz nennt einen Betrag, die Übersetzung nicht.');

  if (answer.kind === 'vorlegen') return checkRule({ type: 'ask', name, text, when });
  const category = categories.find((c) => plain(c) === plain(answer.category)) ?? unclear(`Die Kategorie „${answer.category}“ gibt es nicht.`);
  return checkRule({ type: 'book', name, text, when, category, autonomous: false });
}

/** Findet einen Namen auch gebeugt: „von der Deutschen Post“ nennt „Deutsche Post“. */
function mentions(text: string, name: string): boolean {
  const words = (s: string) => plain(s).split(/[^\p{L}\p{N}&]+/u).filter(Boolean);
  const inText = words(text);
  return words(name).every((w) => inText.some((t) =>
    t === w || (Math.min(t.length, w.length) >= 4 && Math.abs(t.length - w.length) <= 2 && (t.startsWith(w) || w.startsWith(t)))));
}

const numbers = (text: string) =>
  [...text.matchAll(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g)].map(([n]) => Number(n.replaceAll('.', '').replace(',', '.')));
