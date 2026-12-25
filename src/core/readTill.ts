import type { Position } from './decide.ts';
import { isoDate } from './readText.ts';

export interface TillValues { number?: string; date?: string; grossCents: number; positions: Position[] }
interface Item { text: string; cents: number; mark: string }
interface Tax { percent: number; mark: string; taxCents: number; grossCents?: number }

const amount = String.raw`[-−–]?\d{1,3}(?:\.\d{3})+[.,]\d{2}|[-−–]?\d+[.,]\d{2}`;
const amounts = new RegExp(String.raw`(?<![\d.,])(?:${amount})(?![\d.,]*\d|\s*%)`, 'g');
const itemLine = new RegExp(String.raw`^(.*?\p{L}.*?)\s+(${amount})(\s?[-−–])?\s*(?:€|EUR)?\s*\*?\s*([A-Z0-9])?$`, 'u');
const totalLine = new RegExp(String.raw`^(?:summe|total|zu zahlen|endbetrag|betrag|gesamt)(?:\s*(?:€|eur))?\s*:?\s+(${amount})\s*(?:€|EUR)?$`, 'i');
const quantityLine = /^\d+(?:[.,]\d+)?\s*(?:stk?\.?|x|kg|l|liter)\b.*\d[.,]\d{2,3}/i;
const paymentLine = /^(?:geg(?:eben|\.)?\s|bar\b|bargeld|ec\b|ec-|girocard|kartenzahlung|karte\b|kreditkarte|kontaktlos|visa|mastercard|maestro|bezahlt|r(?:ü|ue)ckgeld|wechselgeld)/i;
const changeLine = /^(?:r(?:ü|ue)ckgeld|wechselgeld)/i;

const foreignCurrency = /(?<!\p{L})(?:USD|GBP|CHF|CAD|AUD|JPY|SEK|NOK|DKK|PLN|CZK|HUF|TRY)(?!\p{L})|[£$¥]\s?\d|\d\s?(?:£|kr\b|zł|Kč)/u;

const cents = (text: string) => Number(text.replace(/\D/g, '')) * (/^[-−–]/.test(text) ? -1 : 1);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const containedTax = (grossCents: number, percent: number) => (grossCents * percent) / (100 + percent);

/**
 * Liest einen Kassenbon. Die Summe zählt nur, wenn der Bon sie selbst bestätigt: durch seine Posten, die Zahlung oder die Steuertabelle.
 * Die Posten fehlen, wenn sie nicht genau aufgehen oder offen bleibt, welcher Steuersatz zu welchem gehört.
 */
export function readTill(lines: string[]): TillValues | undefined {
  const end = lines.findIndex((l) => totalLine.test(l));
  if (end < 0) return undefined;
  // Ein Bon in Kronen oder Pfund nennt seine Währung oft nur bei der Zahlung.
  if (lines.some((l) => foreignCurrency.test(l))) return undefined;
  const totals = new Set(lines.flatMap((l) => totalLine.exec(l)?.[1] ?? []).map(cents));
  if (totals.size !== 1) return undefined;
  const grossCents = [...totals][0]!;

  const items = lines.slice(0, end).flatMap((line): Item[] => {
    const match = quantityLine.test(line) || /zwischensumme|^summe/i.test(line) ? null : itemLine.exec(line);
    if (!match) return [];
    // Zwischen Text und Betrag steht oft noch „2 x 4,99“.
    const text = match[1]!.replace(new RegExp(String.raw`\s+\d+(?:[.,]\d+)?\s*x\s*(?:${amount})?$`, 'i'), '').trim();
    return [{ text, cents: match[3] ? -Math.abs(cents(match[2]!)) : cents(match[2]!), mark: match[4] ?? '' }];
  });
  const after = lines.slice(end + 1);
  const taxes = after.flatMap(readTax);

  const paid = after.filter((l) => paymentLine.test(l)).map((l) => ({ change: changeLine.test(l), cents: cents(l.match(amounts)?.at(-1) ?? '0') }));
  const itemsFit = items.length > 0 && sum(items.map((i) => i.cents)) === grossCents;
  const paymentFits = paid.length > 0 && sum(paid.map((p) => (p.change ? -Math.abs(p.cents) : p.cents))) === grossCents;
  const taxesFit = taxes.length > 0 && taxes.every((t) => t.grossCents !== undefined) && sum(taxes.map((t) => t.grossCents!)) === grossCents;
  if (!itemsFit && !paymentFits && !taxesFit) return undefined;
  // Auf Rechnungen ist „Summe“ oft netto. Dann passt die Steuer nicht als enthaltener Anteil dazu, oder sie fehlt ganz.
  const implied = sum(taxes.map((t) => t.grossCents ?? (t.taxCents * (100 + t.percent)) / t.percent));
  const tolerance = sum(taxes.map((t) => (t.grossCents !== undefined ? 0 : (100 + t.percent) / t.percent))) + 1;
  if (taxes.some((t) => t.percent === 0) || (taxes.length > 0 ? Math.abs(implied - grossCents) > tolerance : !paymentFits)) return undefined;

  const number = single(lines.flatMap((l) => /^(?:beleg|bon|quittung)s?(?:\s*-?\s*(?:nr|nummer))?\.?\s*:?\s*([\w/-]*\d[\w/-]*)(?:\s|$)/i.exec(l)?.[1] ?? /\b(?:beleg|bon)\s*-?\s*(?:nr|nummer)\.?\s*:?\s*([\w/-]*\d[\w/-]*)/i.exec(l)?.[1] ?? []));
  // Ohne das Wort „Datum“ zählt nur ein Tag, der allein oder neben einer Uhrzeit steht.
  const date = single(lines.flatMap((l) => {
    const m = /(?<!\d)(\d{2})\.(\d{2})\.(\d{4}|\d{2})(?!\d)/.exec(l);
    // „Gewinnspiel bis 31.01.2026 18:00 Uhr“ nennt eine Frist und nicht den Tag des Einkaufs.
    if (!m || /(?<!\p{L})(?:bis|gültig|ab)(?!\p{L})/iu.test(l.slice(0, m.index)) || !(/datum/i.test(l) || /\b\d{1,2}:\d{2}\b/.test(l) || m[0] === l)) return [];
    return isoDate(m[1]!, m[2]!, m[3]!.length === 2 ? `20${m[3]}` : m[3]!) ?? [];
  }));
  return { ...(number !== undefined ? { number } : {}), ...(date !== undefined ? { date } : {}), grossCents, positions: itemsFit ? assignTaxes(items, taxes) : [] };
}

const single = <T>(values: T[]): T | undefined => (new Set(values).size === 1 ? values[0] : undefined);

/** Steuerzeilen nennen einen Satz und nur die Steuer oder dazu Netto und Brutto, in beliebiger Reihenfolge. */
function readTax(line: string): Tax[] {
  const rate = /(?:^|\s)(?:([A-Z0-9])\s*[=:]?\s+|([A-Z])=\s*)?(\d{1,2})(?:[.,]0{1,2})?\s*%/.exec(line);
  if (!rate) return [];
  const percent = Number(rate[3]);
  const mark = rate[1] ?? rate[2] ?? '';
  const values = (line.slice(rate.index + rate[0].length).match(amounts) ?? []).map(cents);
  if (values.length === 1) return [{ percent, mark, taxCents: values[0]! }];
  for (const net of values) for (const tax of values) {
    if (net === tax || Math.abs((net * percent) / 100 - tax) > 1) continue;
    if (values.length === 2 || values.includes(net + tax)) return [{ percent, mark, taxCents: tax, grossCents: net + tax }];
  }
  return [];
}

function assignTaxes(items: Item[], taxes: Tax[]): Position[] {
  const position = ({ text, cents: gross }: Item, percent: number): Position => ({ text, taxPercent: percent, netCents: (gross * 100) / (100 + percent) });
  // Je Posten darf die Kasse einzeln gerundet haben.
  const fits = (rates: number[]) => taxes.every((t) => {
    const gross = sum(items.filter((_, i) => rates[i] === t.percent).map((i) => i.cents));
    return Math.abs(containedTax(gross, t.percent) - t.taxCents) <= 1 && (t.grossCents === undefined || t.grossCents === gross);
  });
  const result = (rates: number[]) => items.map((item, i) => position(item, rates[i]!));
  if (taxes.length === 0 || new Set(taxes.map((t) => t.percent)).size !== taxes.length) return [];

  const byMark = items.map((i) => taxes.find((t) => t.mark !== '' && t.mark === i.mark)?.percent ?? -1);
  if (!byMark.includes(-1)) return fits(byMark) ? result(byMark) : [];
  if (taxes.length === 1) {
    const rates = items.map(() => taxes[0]!.percent);
    return fits(rates) ? result(rates) : [];
  }
  // Ohne Kennbuchstaben: Geht nur eine einzige Verteilung auf, ist sie sicher.
  if (taxes.length !== 2 || items.length > 14) return [];
  let found: number[] | undefined;
  for (let mask = 0; mask < 2 ** items.length; mask++) {
    const rates = items.map((_, i) => taxes[(mask >> i) & 1]!.percent);
    if (!fits(rates)) continue;
    if (found) return [];
    found = rates;
  }
  return found ? result(found) : [];
}
