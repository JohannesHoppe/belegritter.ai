import { generateText, Output, type LanguageModel } from 'ai';
import { z } from 'zod';
import { discountIn } from '../core/discount.ts';
import { plain } from '../core/rules.ts';
import type { SalesItem, SalesWish } from '../core/salesDraft.ts';
import { askModel } from './askModel.ts';
import { mentions, numbers, open as unveiled, type Veil } from './sentence.ts';

const answerSchema = z.object({
  kind: z.enum(['rechnung', 'angebot', 'unklar']),
  customer: z.string(),
  items: z.array(z.object({ name: z.string(), quantity: z.number(), unit: z.string(), priceEuro: z.number(), priceIs: z.enum(['jeEinheit', 'gesamt']) })),
});
type Answer = z.infer<typeof answerSchema>;

const examples: [string, Answer][] = [
  ['Schreib eine Rechnung an die Schmiede Amboss über drei Stunden Beratung zu je 90 €', { kind: 'rechnung', customer: 'Schmiede Amboss', items: [{ name: 'Beratung', quantity: 3, unit: 'Stunde', priceEuro: 90, priceIs: 'jeEinheit' }] }],
  ['Angebot für Gasthof Fallgitter: 12 Lampen à 24,50 € und Montage pauschal 180 €', { kind: 'angebot', customer: 'Gasthof Fallgitter', items: [{ name: 'Lampen', quantity: 12, unit: 'Stück', priceEuro: 24.5, priceIs: 'jeEinheit' }, { name: 'Montage', quantity: 1, unit: 'pauschal', priceEuro: 180, priceIs: 'gesamt' }] }],
  ['Rechnung an Mühle Grünwald, 2 Tage Schulung für zusammen 1.500 € netto', { kind: 'rechnung', customer: 'Mühle Grünwald', items: [{ name: 'Schulung', quantity: 2, unit: 'Tag', priceEuro: 1500, priceIs: 'gesamt' }] }],
  ['Stell Burg Zinne 5 Tage Gerüst für insgesamt 350 € in Rechnung', { kind: 'rechnung', customer: 'Burg Zinne', items: [{ name: 'Gerüst', quantity: 5, unit: 'Tag', priceEuro: 350, priceIs: 'gesamt' }] }],
  ['Heute ist schönes Wetter', { kind: 'unklar', customer: '', items: [] }],
];

const instructions = `Du liest aus einem deutschen Satz, welche Rechnung oder welches Angebot jemand schreiben will. Erfinde nichts, was nicht im Satz steht.
kind: "rechnung", "angebot" oder "unklar".
customer: der Kunde, wie im Satz, aber in der Grundform. Ohne Kunde "".
items: jede Leistung oder Ware einzeln, in der Reihenfolge des Satzes.
name: was geliefert oder geleistet wird, mit den Worten des Satzes, ohne Menge und Preis.
quantity und unit: Menge und Einheit in der Einzahl. Ohne Menge 1 und "pauschal", bei Dingen "Stück".
priceEuro: der Preis als Zahl. Nennt der Satz keinen, 0.
priceIs: "jeEinheit", wenn der Preis für ein Stück oder eine Stunde gilt ("zu 90 €", "je", "à", "pro"). "gesamt", wenn er für die ganze Menge gilt ("für zusammen", "pauschal", "insgesamt").

Beispiele:
${examples.map(([sentence, answer]) => `Satz: ${sentence}\nAntwort: ${JSON.stringify(answer)}`).join('\n')}`;

const spelled: Record<string, number> = { ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12 };
const plurals: Record<string, string> = { Stunde: 'Stunden', Tag: 'Tage', Woche: 'Wochen', Monat: 'Monate' };
/** Gehört zu keiner Position. Das Modell würde es übergehen, und im Entwurf fehlte es still. */
const unsupported: [RegExp, string][] = [
  [/skonto|gutschrift|storn/i, 'Skonto, Gutschriften und Stornos'],
  [/rabatt|nachlass/i, 'Rabatte ohne Zahl davor oder dahinter, etwa „10 % Rabatt“,'],
  [/anderthalb|eineinhalb|\bhalbe|\bdutzend\b|(?<!\p{L})(?:drei)?viertel ?stunden?(?!\p{L})/iu, 'Mengen wie „anderthalb“'],
  [/[$£]|\b(?:usd|chf)\b|pfund sterling|\d\s*(?:us-|schweizer )?(?:dollar|franken)\b/i, 'Fremde Währungen'],
];

/**
 * Liest den Satz des Nutzers mit einem Modell. Das Ergebnis ist ein Vorschlag, den der Nutzer bestätigt.
 * An das Modell geht nur der Satz, weder Kunden noch Preise aus Lexware.
 */
/** Nur direkt am Preis oder vor einer Einheit: „je 70 €“, „70 €/Stunde“. In „Rechnung zu Auftrag Dach“ sagt „zu“ nichts über den Preis. */
const pricedEach = /(?<!\p{L})(je|pro|per)\s+(\d|stunde|std|tag|woche|monat|stück|stk|meter|quadratmeter|kilo|liter|paket|karton|person|einheit|km|kg|qm|m²)|(?<!\p{L})(zu|a)\s+(je\s+)?\d[\d.,]*\s*(€|euro)|à\s*\d|(€|euro)\s*(\/|(je|pro|per|die|das|der)(?!\p{L}))|stundensatz|tagessatz/iu;

/** Zerlegt den Satz so, dass jeder Teil genau einen Preis enthält. Was hinter dem Preis bis zum nächsten Komma oder „und“ steht, gehört noch zu ihm: „20 € je Stück“. */
function clausesOf(text: string): { text: string; price: number; others: number[] }[] {
  const parts: { text: string; price: number; others: number[] }[] = [];
  let from = 0;
  for (const m of text.matchAll(/\d[\d.,]*\s*(?:€|euro?(?!\p{L}))[^,;.]*?(?=,|;|\.|$|\s(?:und|sowie|plus)\s)/giu)) {
    const [price = NaN, ...after] = numbers(m[0]);
    parts.push({ text: text.slice(from, m.index + m[0].length), price, others: [...numbers(text.slice(from, m.index)), ...after] });
    from = m.index + m[0].length;
  }
  return parts;
}

/** `veil` tauscht Namen von Personen aus, bevor der Satz an das Modell geht. */
export async function translateSales(sentence: string, model: Exclude<LanguageModel, string>, veil: Veil = unveiled): Promise<SalesWish> {
  const unclear = (why: string): never => { throw new Error(`Daraus kann ich keinen Entwurf machen: ${why}`); };
  const said = discountIn(sentence.trim());
  if ('why' in said) return unclear(said.why);
  const { rest: text, discount } = said;
  for (const [pattern, what] of unsupported) if (pattern.test(text)) unclear(`${what} kann ich noch nicht. Lass es weg und trag es danach in Lexware nach.`);
  // Steuer und Preisart liest der Code selbst: Ein kleines Modell darf hier nicht raten.
  const percents = [...text.matchAll(/(\d+(?:,\d+)?)\s*(?:%|prozent)/gi)].map((m) => m[1]!);
  if (new Set(percents).size > 1 || percents.some((p) => p !== '7' && p !== '19')) unclear('Ich kann einen Steuersatz von 19 % oder 7 % eintragen, für alles denselben.');
  if (/(?<![\d.,])\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:,\d{1,2})?\s*(?:€|euro?(?!\p{L}))/iu.test(text)) unclear('Schreib große Beträge bitte ohne Leerzeichen, etwa 1.200 €.');
  const net = /\bnetto|zzgl|zuzüglich/i.test(text), gross = /\bbrutto|inkl|inklusive/i.test(text);
  if (net && gross) unclear('Sag bitte entweder netto oder brutto.');
  const rest = text.replace(/\d+(?:,\d+)?\s*(?:%|prozent)/gi, ' ');

  const asked = veil.hide(text), { output: heard } = await askModel(() => generateText({
    model, temperature: 0, maxRetries: 1, abortSignal: AbortSignal.timeout(120_000),
    output: Output.object({ schema: answerSchema }), instructions, prompt: asked,
  }));
  const answer = { ...heard, customer: veil.show(heard.customer), items: heard.items.map((i) => ({ ...i, name: veil.show(i.name) })) };
  if (answer.kind === 'unklar' || !new RegExp(answer.kind === 'angebot' ? 'angebot|anbiet|biete' : 'rechnung|berechne|stell', 'i').test(text)) unclear('Sag bitte dazu, ob es eine Rechnung oder ein Angebot werden soll.');
  if (answer.customer.trim() === '') unclear('Der Kunde fehlt.');
  if (answer.items.length === 0) unclear('Es fehlt, wofür.');
  // Was das Modell nennt, muss im Satz stehen. So fällt Erfundenes auf, bevor es der Nutzer übersieht.
  for (const name of [heard.customer, ...heard.items.map((i) => i.name)]) if (name.trim() === '' || !mentions(asked, name)) unclear(`„${veil.show(name)}“ steht nicht in deinem Satz.`);

  // Kleine Modelle nennen eine Position manchmal zweimal. Fehlt durch das Weglassen etwas, bleibt unten eine Zahl übrig.
  const listed = answer.items.filter((item, i) => answer.items.findIndex((other) => plain(other.name) === plain(item.name)) === i);
  // Ob ein Preis je Stück oder für alles gilt, vervielfacht die Summe. Das muss der Satz sagen, nicht das Modell.
  const perUnit = pricedEach.test(rest), altogether = /gesamt|zusammen|pauschal/i.test(rest);

  // Umgekehrt muss jede Zahl des Satzes ihren Platz finden, sonst fehlt etwas.
  const open = numbers(rest);
  const words = plain(rest).split(/[^\p{L}]+/u).flatMap((w) => spelled[w] ?? []);
  const openWords = words.filter((n) => n > 1);
  const takeWord = (n: number) => { const i = openWords.indexOf(n); if (i >= 0) openWords.splice(i, 1); };
  for (const name of [answer.customer, ...answer.items.map((i) => i.name)]) for (const w of plain(name).split(/[^\p{L}]+/u)) if (spelled[w]) takeWord(spelled[w]);
  const clauses = clausesOf(rest);
  const take = (n: number) => { const i = open.indexOf(n); if (i >= 0) open.splice(i, 1); return i >= 0; };
  const named = [answer.customer, ...answer.items.map((i) => i.name)].flatMap(numbers);
  for (const n of named) take(n);
  const items = listed.map(({ name, quantity, unit, ...price }): SalesItem => {
    if (!(price.priceEuro > 0)) unclear(`Für „${name}“ fehlt der Preis.`);
    // Kleine Modelle teilen einen Gesamtpreis manchmal selbst durch die Menge. Dann steht nur das Produkt im Satz.
    const total = Math.round(price.priceEuro * quantity * 100) / 100;
    const divided = !numbers(rest).includes(price.priceEuro) && altogether && numbers(rest).includes(total);
    const priceEuro = divided ? total : price.priceEuro;
    if (quantity !== 1 && !perUnit && !altogether) unclear(`Gilt der Preis für „${name}“ je ${unit.trim() || 'Stück'} oder für alles zusammen? Schreib bitte „je“ oder „zusammen“ dazu.`);
    // Bei mehreren Positionen steht zu jeder dabei, wie viel sie kostet und wofür das gilt. Sonst vertauscht das Modell sie unbemerkt.
    const clause = clauses.length === listed.length && listed.length > 1 ? clauses.find((c) => mentions(c.text, name)) : undefined;
    if (clause !== undefined && quantity !== 1) {
      if (!pricedEach.test(clause.text) && !/gesamt|zusammen|pauschal/i.test(clause.text)) unclear(`Gilt der Preis für „${name}“ je ${unit.trim() || 'Stück'} oder für alles zusammen? Schreib bitte „je“ oder „zusammen“ dazu.`);
      if (!clause.others.includes(quantity) && !plain(clause.text).split(/[^\p{L}]+/u).some((w) => spelled[w] === quantity)) unclear(`Die Menge für „${name}“ verstehe ich nicht. Schreib bitte jede Position in einen eigenen Satzteil, etwa: 2 Lampen zu je 20 €, 3 Kabel zu je 5 €.`);
    }
    if (clause !== undefined && clause.price !== priceEuro) unclear(`Der Preis für „${name}“ steht in deinem Satz woanders. Schreib ihn bitte direkt dazu.`);
    const priceIs = divided || !perUnit ? 'gesamt' : altogether ? price.priceIs : 'jeEinheit';
    if (!take(priceEuro) && !numbers(rest).includes(priceEuro)) unclear(`Der Preis für „${name}“ steht nicht in deinem Satz.`);
    if (!(quantity > 0) || (!take(quantity) && quantity !== 1 && !words.includes(quantity))) unclear(`Die Menge für „${name}“ steht nicht in deinem Satz.`);
    takeWord(quantity);
    const cents = Math.round(priceEuro * 100);
    const what = name.trim(), per = unit.trim() || 'Stück';
    if (priceIs === 'jeEinheit' || quantity === 1) return { name: what, quantity, unit: per, unitCents: cents };
    // Ein Gesamtpreis, der sich nicht glatt teilen lässt, bleibt eine Pauschale. Geteilt käme eine andere Summe heraus.
    const each = cents / quantity;
    return Number.isInteger(each) ? { name: what, quantity, unit: per, unitCents: each } : { name: `${what} (${String(quantity).replace('.', ',')} ${plurals[per] ?? per})`, quantity: 1, unit: 'pauschal', unitCents: cents };
  });
  if (open.length > 0) unclear(`Die Zahl ${String(open[0]).replace('.', ',')} kann ich keiner Position zuordnen. Lass sie weg und trag sie danach in Lexware nach.`);
  if (openWords.length > 0) unclear(`Die Menge ${openWords[0]} kann ich keiner Position zuordnen. Schreib sie bitte als Zahl direkt vor die Position.`);
  const { on, whole, ...value } = discount ?? {}, meant = on ? items.filter((i) => mentions(i.name, on)) : [];
  if (on && meant.length !== 1) unclear(`Worauf der Rabatt gilt, verstehe ich nicht. „${on}“ ist keine einzelne Position.`);
  if (on && value.percent === undefined) unclear('Auf eine einzelne Position geht in Lexware nur ein Rabatt in Prozent.');
  if (discount && !on && !whole && items.length > 1) unclear('Gilt der Rabatt für alles oder nur für eine Position? Schreib bitte „Rabatt auf alles“ oder nenn die Position dazu.');
  for (const item of meant) item.discountPercent = value.percent!;
  return { kind: answer.kind === 'angebot' ? 'quotation' : 'invoice', customer: answer.customer.trim(), items, ...(net ? { prices: 'net' as const } : gross ? { prices: 'gross' as const } : {}), ...(percents[0] ? { taxPercent: Number(percents[0]) as 7 | 19 } : {}), ...(discount && !on ? { discount: value } : {}) };
}
