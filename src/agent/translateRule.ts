import { generateText, Output, type LanguageModel } from 'ai';
import { z } from 'zod';
import { fuelStations } from '../core/catalog.ts';
import { checkRule, containsName, plain, type Condition, type Rule } from '../core/rules.ts';
import { besidesPurpose, taxNamed, transferWish } from '../core/transferSentence.ts';
import { askModel } from './askModel.ts';
import { mentions, numbers, open, type Veil } from './sentence.ts';

/** Bewusst flach und mit festen Auswahlen, damit auch kleine lokale Modelle es treffen. */
const answerSchema = z.object({
  /** Zuerst: Kleine Modelle entscheiden besser, wenn sie den Wunsch vorher ausgeschrieben haben. */
  wish: z.string(),
  suppliers: z.array(z.string()),
  fuelStation: z.boolean(),
  words: z.array(z.string()),
  amountIs: z.enum(['egal', 'unter', 'hoechstens', 'mindestens', 'ueber']),
  amountEuro: z.number(),
  /** Mit den Worten des Satzes. Den Namen in Lexware sucht ein zweiter Schritt, weil über hundert Kategorien ein kleines Modell beim Verstehen stören. */
  category: z.string(),
  dueDay: z.number().int(),
  kind: z.enum(['kategorie', 'vorlegen', 'frist', 'unklar']),
  title: z.string(),
});

type Answer = z.infer<typeof answerSchema>;
const empty: Answer = { wish: '', suppliers: [], fuelStation: false, words: [], amountIs: 'egal', amountEuro: 0, category: '', dueDay: 0, kind: 'kategorie', title: '' };
const examples: [string, Answer][] = [
  ['Schreibwaren Tintenfass ist immer Bürobedarf', { ...empty, wish: 'Belege als Bürobedarf buchen.', title: 'Schreibwaren', suppliers: ['Schreibwaren Tintenfass'], category: 'Bürobedarf' }],
  ['Rechnungen vom Kaufhaus Krone unter 30 € sind immer privat', { ...empty, wish: 'Kleine Belege als privat buchen.', title: 'Kleines vom Kaufhaus', suppliers: ['Kaufhaus Krone'], amountIs: 'unter', amountEuro: 30, category: 'privat' }],
  ['Tankbelege ab 90 € sind Kraftstoff', { ...empty, wish: 'Große Tankbelege als Kraftstoff buchen.', title: 'Volltanken', fuelStation: true, amountIs: 'mindestens', amountEuro: 90, category: 'Kraftstoff' }],
  ['Wenn vom Kaufhaus Krone etwas über 250 € kommt, buch es nicht selbst, sondern zeig es mir', { ...empty, wish: 'Große Belege nicht buchen, sondern zeigen.', kind: 'vorlegen', title: 'Großes vom Kaufhaus', suppliers: ['Kaufhaus Krone'], amountIs: 'ueber', amountEuro: 250 }],
  ['Belege von Schmiede Amboss möchte ich immer sehen', { ...empty, wish: 'Belege immer zeigen.', kind: 'vorlegen', title: 'Schmiede', suppliers: ['Schmiede Amboss'] }],
  ['Die Miete an Hausverwaltung Zinne muss bis zum 3. bezahlt sein, sonst sag mir Bescheid', { ...empty, wish: 'An eine fehlende Zahlung erinnern.', kind: 'frist', title: 'Miete', suppliers: ['Hausverwaltung Zinne'], dueDay: 3 }],
  ['Heute ist schönes Wetter', { ...empty, wish: 'Keine Regel.', kind: 'unklar' }],
];

const instructions = `Du übersetzt eine Buchhaltungsregel aus normalem Deutsch in Felder. Erfinde nichts, was nicht im Satz steht.
wish: Was soll mit den Belegen passieren? In einem kurzen Satz.
suppliers: Namen von Firmen, Händlern oder Ämtern, wie im Satz, aber in der Grundform, sonst leere Liste.
fuelStation: true, wenn es allgemein um Tankstellen oder Tankquittungen geht.
words: Waren oder Leistungen auf dem Beleg, die der Satz nennt, sonst leere Liste.
amountIs und amountEuro: "unter 10 €" ist unter 10, "bis 10 €" hoechstens 10, "ab 10 €" mindestens 10, "über 10 €" ueber 10. Ohne Betrag: egal und 0.
category: das Wort oder die Wörter, mit denen der Satz sagt, was die Belege sind, zum Beispiel "Bürobedarf" oder "privat". Sonst "".
dueDay: nur bei kind "frist" der Tag im Monat, sonst 0.
kind: "kategorie" = Belege bekommen eine Kategorie. "vorlegen" = Belege nicht automatisch buchen, sondern dem Nutzer zeigen. "frist" = eine Zahlung muss jeden Monat bis zu einem Tag erfolgt sein. "unklar" = nichts davon.
title: zwei bis vier Wörter.

Beispiele:
${examples.map(([sentence, answer]) => `Satz: ${sentence}\nAntwort: ${JSON.stringify(answer)}`).join('\n')}`;

/**
 * Übersetzt den Satz des Nutzers in eine Regel. Das Ergebnis ist ein Vorschlag, den der Nutzer bestätigt.
 * An das Modell gehen nur der Satz und die Namen der Kategorien, keine Belegdaten. `veil` tauscht vorher Namen von Personen aus.
 */
export async function translateRule(sentence: string, categories: string[], model: Exclude<LanguageModel, string>, veil: Veil = open): Promise<Rule> {
  const text = sentence.trim().replace(/^neue regel\s*[:.]?\s*/i, '');
  const transfer = transferWish(text), asked = veil.hide(text);
  const { output: said } = await askModel(() => generateText({
    model, temperature: 0, maxRetries: 1, abortSignal: AbortSignal.timeout(120_000),
    output: Output.object({ schema: answerSchema }), instructions, prompt: asked,
  }));

  const unclear = (why: string): never => { throw new Error(`Das habe ich nicht verstanden: ${why}`); };
  if (!transfer && said.kind === 'unklar') unclear('Der Satz nennt weder eine Kategorie noch einen Anlass zum Vorlegen oder eine Frist.');
  // Was das Modell nennt, muss im Satz stehen. So fällt Erfundenes auf, bevor es der Nutzer übersieht.
  for (const name of [...said.suppliers, ...said.words]) {
    if (!mentions(asked, name)) unclear(`„${veil.show(name)}“ steht nicht in deinem Satz.`);
  }
  const answer: Answer = { ...said, title: veil.show(said.title), suppliers: said.suppliers.map(veil.show), words: said.words.map(veil.show) };

  const name = answer.title.trim() || text.slice(0, 40);
  if (!transfer && answer.kind === 'frist') {
    if (!numbers(text).includes(answer.dueDay)) unclear('Der Tag im Monat fehlt.');
    return checkRule({ type: 'expect', name, text, payees: answer.suppliers, dueDay: answer.dueDay });
  }

  const when: Condition = {};
  const generic = ['tankstelle', 'tankstellen', 'tankquittung', 'tankquittungen', 'tankbeleg', 'tankbelege'];
  const suppliers = [...answer.suppliers.filter((s) => !generic.includes(plain(s))), ...(answer.fuelStation && /tank/i.test(text) ? fuelStations : [])];
  if (suppliers.length > 0) when.suppliers = suppliers;
  // Kleine Modelle nennen hier auch „Rechnungen“ oder die Kategorie selbst. Als Bedingung wäre das falsch: Die Regel träfe dann kaum einen Beleg.
  const document = /^(rechnung|beleg|quittung|bon|kassenbon)(en|e|s)?$/i;
  const words = answer.words.filter((w) => !generic.includes(plain(w)) && !document.test(w.trim()) && plain(w) !== plain(answer.category) && !answer.suppliers.some((s) => containsName(s, w)));
  if (words.length > 0) when.words = words;

  const cents = Math.round(answer.amountEuro * 100);
  if (/(?<!\p{L})(?:zwischen|von)\s+\d[\d.,]*\s*(?:€|eur|euro)?\s*(?:und|bis)\s+\d/iu.test(text)) unclear('Ich kann nur eine Grenze eintragen, etwa: unter 50 €.');
  if (answer.amountIs !== 'egal') {
    if (!numbers(text).includes(answer.amountEuro)) unclear('Der Betrag steht nicht in deinem Satz.');
    if (answer.amountIs === 'unter') when.toCents = cents - 1;
    if (answer.amountIs === 'hoechstens') when.toCents = cents;
    if (answer.amountIs === 'mindestens') when.fromCents = cents;
    if (answer.amountIs === 'ueber') when.fromCents = cents + 1;
  } else if (/€|(?<!\p{L})euro?(?!\p{L})/iu.test(text)) unclear('Der Satz nennt einen Betrag, die Übersetzung nicht.');

  if (transfer) {
    // Worum es geht, nennt ein kleines Modell mal als Ware, mal als Kategorie. Was zur Überweisung selbst gehört, ist keine Bedingung.
    const tax = taxNamed(text), besides = besidesPurpose(text);
    const about = tax ? [tax] : [...new Set([...answer.words, answer.category].map((w) => w.trim()))]
      .filter((w) => w !== '' && mentions(besides, w) && !document.test(w) && !/^(überweisung|zahlung|verwendungszweck|steuernummer|monat|vormonat|jahr|immer|nie)/i.test(w) && !suppliers.some((s) => containsName(s, w)));
    if (about.length > 0) when.words = about;
    else delete when.words;
    if (!when.suppliers && !when.words) unclear('Der Satz sagt nicht, für welche Belege das gelten soll.');
    return checkRule({ type: 'transfer', name, text, when, ...transfer });
  }
  if (answer.kind === 'vorlegen') return checkRule({ type: 'ask', name, text, when });
  // Hat das Modell die Worte vergessen oder erfunden, sucht der zweite Schritt im Rest des Satzes.
  const named = answer.category.trim() !== '' && mentions(text, answer.category);
  const wanted = named ? answer.category : answer.suppliers.reduce((rest, s) => rest.replace(s, ''), text).replace(/\s+/g, ' ').trim();
  if (!/\p{L}{4}/u.test(wanted)) unclear('Der Satz sagt nicht, was die Belege sind.');
  const category = await findCategory(wanted, categories, model, veil) ?? unclear(`Zu „${wanted}“ finde ich keine passende Kategorie.`);
  // Hat das Modell das Wort für die Kategorie nur unter den Waren genannt, ist es keine Bedingung.
  if (!named && when.words) {
    const goods = when.words.filter((w) => !parts(category).includes(plain(w)));
    if (goods.length > 0) when.words = goods;
    else delete when.words;
  }
  return checkRule({ type: 'book', name, text, when, category, autonomous: false });
}

const parts = (category: string) => category.split(/[/,]/).map(plain);

/** Nennt der Satz eine Kategorie beim Namen, braucht es kein Modell. Sonst wählt es eine aus der Liste; ob sie passt, sieht der Nutzer vor dem Bestätigen. */
async function findCategory(wanted: string, categories: string[], model: Exclude<LanguageModel, string>, veil: Veil): Promise<string | undefined> {
  const named = (name: string) => categories.find((c) => plain(c) === name);
  if (/^privat(e|es|er|en)?$/i.test(wanted.trim())) return named('privatentnahmen') ?? named('privat');
  const exact = named(plain(wanted));
  if (exact) return exact;
  // „Visitenkarten“ steht wörtlich in „Geschäftspapier/Visitenkarten“. Passt mehr als eine Kategorie, entscheidet das Modell.
  const words = plain(wanted).split(/[^\p{L}-]+/u);
  const partly = categories.filter((c) => parts(c).some((part) => words.includes(part)));
  if (partly.length === 1) return partly[0];
  const none = 'keine davon';
  const { output } = await askModel(() => generateText({
    model, temperature: 0, maxRetries: 1, abortSignal: AbortSignal.timeout(120_000),
    output: Output.object({ schema: z.object({ category: z.enum([none, ...categories]) }) }),
    instructions: `Welche Kategorie der Buchhaltung passt zu den Worten des Nutzers? Wähle genau eine aus der Liste oder "${none}".\nKategorien:\n${categories.join('\n')}`,
    prompt: veil.hide(wanted),
  }));
  return output.category === none ? undefined : output.category;
}
