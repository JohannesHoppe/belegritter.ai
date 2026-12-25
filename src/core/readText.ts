import { euro, foreignAmount, type Foreign, type Position, type Receipt } from './decide.ts';
import { readInvoice, splitInvoices } from './eInvoice.ts';
import { readForeignNames, readInvoiceSupplier, readTillSupplier } from './readSupplier.ts';
import { readTill } from './readTill.ts';
import { german } from './day.ts';

export type ReadValues = Pick<Receipt, 'kind' | 'supplier' | 'number' | 'date' | 'grossCents' | 'foreign' | 'ibans' | 'positions' | 'foreignNames' | 'doubts'>;

/** Texterkennung macht aus dem Komma manchmal einen Punkt. Das bleibt eindeutig, weil auf einen Tausenderpunkt immer drei Ziffern folgen. */
const amountPattern = String.raw`([-−–]?\s?(?:\d{1,3}(?:\.\d{3})+|\d+)[.,]\d{2})\s*(?:€|EUR)`;
/** In der Summe trennt manchmal ein Leerzeichen die Tausender. In einer Position stünde davor eher die Menge. */
const totalAmount = amountPattern.replace(String.raw`(?:\.\d{3})+`, String.raw`(?:[. \u00a0\u202f]\d{3})+`);
const totalPattern = new RegExp(String.raw`^(?:gesamtbetrag|rechnungsbetrag|gesamtsumme|bruttobetrag|summe brutto)\b.*?\s${totalAmount}$`, 'i');
const currencies = 'USD|GBP|CHF|CAD|AUD|JPY|SEK|NOK|DKK|PLN|CZK';
const foreignValue = String.raw`(\d{1,3}(?:[.,'’ ]\d{3})+[.,]\d{2}|\d+[.,]\d{2})`;
const foreignTotal = new RegExp(String.raw`^(?:gesamtbetrag|rechnungsbetrag|gesamtsumme|grand total|total due|total paid|total|amount due|amount paid)\b[^\d$£]*?(?:(US\$|\$|£|${currencies})\s*${foreignValue}(?:\s*(${currencies}))?|${foreignValue}\s*(${currencies}|US\$|\$|£))$`, 'i');
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

const cents = (text: string) => {
  const value = Number(text.replace(/\D/g, ''));
  return /^[-−–]/.test(text) ? -value : value;
};

/** Gewinnt die Angaben eines Belegs. Bei einer E-Rechnung gelten ihre Daten; der gedruckte Text dient als Gegenprobe, denn der Mensch sieht nur ihn. */
export function readText(text: string, ownName?: string): ReadValues {
  const { rest, invoices } = splitInvoices(text);
  const printed = readPrinted(rest, ownName);
  if (invoices.length === 0) return printed;
  if (invoices.length > 1) return { ...printed, doubts: ['Zu diesem Beleg gehören mehrere E-Rechnungen. Welche gilt?'] };
  let data: ReadValues & { doubts: string[] };
  try { data = readInvoice(invoices[0]!, ownName); } catch { return { ...printed, doubts: ['Die Daten dieser E-Rechnung sind beschädigt. Ich kenne nur den gedruckten Text.'] }; }
  const amount = (v: ReadValues) => (v.foreign ? foreignAmount(v.foreign) : v.grossCents === undefined ? undefined : euro(Math.abs(v.grossCents)));
  const doubts = ([['den Betrag', amount(printed), amount(data)], ['das Datum', printed.date && german(printed.date), data.date && german(data.date)], ['die Belegnummer', printed.number, data.number]] as const)
    .filter(([, seen, meant]) => seen !== undefined && meant !== undefined && seen !== meant)
    .map(([what, seen, meant]) => `Gedruckt und in den Daten der E-Rechnung steht Verschiedenes für ${what}: ${seen} und ${meant}.`);
  const all = [...data.doubts, ...doubts];
  const { doubts: _, ...values } = data;
  return {
    ...values, ibans: [...new Set([...data.ibans, ...printed.ibans])],
    ...(all.length > 0 ? { doubts: all } : {}),
  };
}

/** Liest den gedruckten Text, eine Zeile je gedruckter Zeile. Was fehlt oder sich widerspricht, bleibt leer und führt zur Rückfrage. Auf Rechnungen lässt sich der Lieferant nur vom Empfänger unterscheiden, wenn der eigene Firmenname bekannt ist. */
function readPrinted(text: string, ownName?: string): ReadValues {
  const lines = text.normalize('NFC').replaceAll('\u00a0', ' ').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const collect = <T>(pattern: RegExp, convert: (match: RegExpExecArray) => T | undefined) =>
    lines.flatMap((line) => {
      const match = pattern.exec(line);
      const value = match ? convert(match) : undefined;
      return value === undefined ? [] : [value];
    });
  const only = <T>(values: T[]): T | undefined => (new Set(values).size === 1 ? values[0] : undefined);

  // Ohne die Wörter einer Rechnung könnte es ein Kassenbon sein.
  if (!lines.some((l) => totalPattern.test(l))) {
    const till = readTill(lines);
    if (till) {
      const supplier = readTillSupplier(lines);
      return { kind: 'invoice', ibans: readIbans(lines.join('\n')), ...till, ...(supplier !== undefined ? { supplier } : {}) };
    }
  }

  const kind = lines.some((l) => /^(gutschrift|rechnungskorrektur|stornorechnung)\b/i.test(l)) ? 'creditNote' : 'invoice';
  const number = only(collect(/^(?:(?:rechnungs|gutschrifts|beleg|quittungs)(?:nummer|-?nr\.?)|(?:invoice|receipt) (?:number|no\.?|#))\s*:?\s*(\S+)$/i, (m) => m[1]));
  const date = only([...collect(/^(?:invoice date|date of issue|date paid|date)\s*:?\s*([a-z]+) (\d{1,2}), (\d{4})$/i, (m) => {
    const month = months.findIndex((name) => name === m[1]!.toLowerCase() || name.slice(0, 3) === m[1]!.toLowerCase());
    return month < 0 ? undefined : isoDate(m[2]!.padStart(2, '0'), String(month + 1).padStart(2, '0'), m[3]!);
  }), ...collect(/^(?:rechnungs|beleg)?datum\s*:?\s*(\d{2})\.(\d{2})\.(\d{4})$/i, (m) => isoDate(m[1]!, m[2]!, m[3]!))]);
  const printedCents = only(collect(totalPattern, (m) => cents(m[1]!)));
  // Viele Gutschriften nennen ihre Beträge ohne Minus. Im Kern sind sie negativ.
  const credited = (amount: number) => (kind === 'creditNote' && (printedCents ?? 0) > 0 && amount !== 0 ? -amount : amount);
  const grossCents = printedCents === undefined ? undefined : credited(printedCents);

  const foreign = grossCents === undefined ? readForeign(lines) : undefined;

  const supplier = readInvoiceSupplier(lines, ownName);
  const foreignNames = readForeignNames(lines, ownName);

  return {
    kind, positions: readPositions(lines).map((p) => ({ ...p, netCents: credited(p.netCents) })), ibans: readIbans(lines.join('\n')),
    ...(supplier !== undefined ? { supplier } : {}), ...(number !== undefined ? { number } : {}), ...(date !== undefined ? { date } : {}), ...(grossCents !== undefined ? { grossCents } : {}), ...(foreign ? { foreign } : {}), ...(foreignNames.length > 0 ? { foreignNames } : {}),
  };
}

/** Summe in fremder Währung. Nennen die Summenzeilen Verschiedenes, bleibt sie leer. */
function readForeign(lines: string[]): Foreign | undefined {
  const found = lines.flatMap((line): Foreign[] => {
    const m = foreignTotal.exec(line);
    if (!m) return [];
    const sign = (m[3] ?? m[1] ?? m[5])!.toUpperCase();
    return [{ currency: sign === '£' ? 'GBP' : sign.includes('$') ? 'USD' : sign, cents: Number((m[2] ?? m[4])!.replace(/\D/g, '')) }];
  });
  // Das Dollarzeichen führen mehrere Länder. Nennt der Beleg eines davon, ist es nicht sicher der US-Dollar.
  if (found.some((f) => f.currency === 'USD') && !lines.some((l) => /\bUSD\b|US\$/i.test(l)) && lines.some((l) => /\b(?:CAD|AUD|NZD|SGD|HKD)\b|(?:CA|AU|NZ|HK)\$/.test(l))) return undefined;
  return new Set(found.map((f) => `${f.currency} ${f.cents}`)).size === 1 ? found[0] : undefined;
}

export function isoDate(day: string, month: string, year: string): string | undefined {
  const iso = `${year}-${month}-${day}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(iso) ? iso : undefined;
}

/** Zeilen aus Text, Steuersatz und Betrag. Ob die Beträge netto sind, zeigt erst der Vergleich mit der Summe in `decide`. */
function readPositions(lines: string[]): Position[] {
  const pattern = new RegExp(String.raw`^(.+?)\s+(\d{1,2})\s*%\s+${amountPattern}$`);
  return lines.flatMap((line) => {
    const match = pattern.exec(line);
    if (!match || /^(umsatzsteuer|mehrwertsteuer|ust|mwst|summe|zwischensumme|gesamt)/i.test(line)) return [];
    return [{ text: match[1]!, taxPercent: Number(match[2]), netCents: cents(match[3]!) }];
  });
}

/** Auch IBANs mit falscher Prüfziffer zählen: Sie sind erst recht ein Grund nachzusehen. */
function readIbans(text: string): string[] {
  const german = /\bDE\d{2}(?: ?\d){18}(?!\d)/g;
  const foreign = /\b(?!DE)[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g;
  const found = [...(text.match(german) ?? []), ...(text.match(foreign) ?? [])];
  return [...new Set(found.map((iban) => iban.replaceAll(' ', '')))];
}
