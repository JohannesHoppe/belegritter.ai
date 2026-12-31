import { rateDays, type PlannedTax, type Rate } from './taxPlan.ts';

/** Was in einem Steuerbescheid über die Vorauszahlungen steht. `unsure` sind Termine, zu denen sich kein Betrag sicher zuordnen ließ. */
export interface Assessment { rates: Rate[]; unsure: { tax: PlannedTax; day: string }[] }

const months = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
const datePattern = /(?<![\d.,])(\d{1,2})\.\s?(?:(\d{1,2})\.|(Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez)\p{L}*\.?)(?:\s?(20\d\d|\d\d(?![\d.,]|\s?(?:€|EUR))))?/giu;
const amountPattern = /(?<![\d.,])(?:(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?![\d.,]*\d)|(?:€|EUR)\s?(\d{1,3}(?:\.\d{3})+|\d+)(?![\d.,]*\d)|(\d{1,3}(?:\.\d{3})+|\d+)(?:,-+)?\s?(?:€|EUR\b|Euro\b))/gu;
const wholePattern = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?![\d.,]*\d)/gu;

const own: Record<PlannedTax, RegExp> = { income: /einkommen-?\s?steuer|körperschaft-?\s?steuer/iu, trade: /gewerbe-?\s?steuer/iu };
/** Umsatzsteuer und Grundsteuer haben dieselben Termine, Gebühren stehen oft auf demselben Bescheid der Gemeinde. */
const others = /umsatzsteuer|grundsteuer|hundesteuer|lohnsteuer|gebühr|abfall|müll|straßenreinigung|abwasser|beitrag/iu;
const sameDays = /umsatzsteuer|grundsteuer/iu;
/** Diese Beträge auf einem Bescheid sind keine Rate. */
const notRate = /nachzahlung|abschlusszahlung|säumnis|zinsen|erstattung|guthaben|bisher|geleistet|gezahlt|messbetrag/iu;
const total = /summe|gesamt|insgesamt|zu zahlen/iu, part = /steuer|soli/giu, each = /(?<!\p{L})(?:je|jeweils|vierteljährlich\p{L}*|pro (?:quartal|vierteljahr))(?!\p{L})/iu;

interface Due { tax: PlannedTax; day: string }
const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);
const whole = (text: string) => Number(text.replaceAll('.', '')) * 100;
const withoutDates = (line: string) => line.replace(datePattern, ' ');
const amountsIn = (line: string): number[] => [...withoutDates(line).matchAll(amountPattern)].map(([, euros, cents, before, after]) => whole(euros ?? before ?? after ?? '0') + Number(cents ?? 0));

/** Die gesetzlichen Termine in einer Zeile. An ihnen ist schon zu sehen, um welche der beiden Steuern es geht. */
function dueIn(line: string, year?: string): Due[] {
  return [...line.matchAll(datePattern)].flatMap(([, day = '', number, name, written]): Due[] => {
    const y = written ? written.padStart(4, '20') : year;
    if (!y) return [];
    const month = number ? Number(number) : months.indexOf(name!.toLowerCase().slice(0, 3)) + 1, date = `${y}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
    return (['income', 'trade'] as const).flatMap((tax) => {
      const days = rateDays(tax, y), usual = tax === 'income' ? { months: [3, 6, 9, 12], day: 10 } : { months: [2, 5, 8, 11], day: 15 }, i = usual.months.indexOf(month);
      return i >= 0 && (Number(day) === usual.day || days[i] === date) ? [{ tax, day: days[i]! }] : [];
    });
  });
}

/** Der Betrag einer Zeile mit einem Termin. Stehen mehrere Steuern nebeneinander, zählt ihre Summe. */
function amountOf(cents: number[], heads: string[]): number | undefined {
  const last = cents.at(-1), rest = cents.slice(0, -1);
  if (last === undefined) return undefined;
  if (rest.length === 0 || last === sum(rest)) return last;
  if (cents[0] === sum(cents.slice(1))) return cents[0];
  return heads.some((h) => (h.match(part) ?? []).length === cents.length && !total.test(h)) && !heads.some((h) => notRate.test(h)) ? sum(cents) : undefined;
}

/**
 * Sucht in einem Bescheid die Vorauszahlungen. Jedes Amt gestaltet ihn anders, die Termine stehen aber im Gesetz (§ 37 EStG, § 19 GewStG). Deshalb geht er von ihnen aus und braucht keine Vorlage.
 * Widerspricht sich etwas, bleibt der Betrag offen: Ein leeres Feld fällt auf, ein falscher Betrag nicht.
 */
export function readAssessment(text: string): Assessment {
  const found = new Map<string, Due & { cents: Set<number | undefined> }>();
  const note = ({ tax, day }: Due, cents: number | undefined) => {
    const known = found.get(tax + day) ?? { tax, day, cents: new Set() };
    found.set(tax + day, { ...known, cents: known.cents.add(cents) });
  };
  if (!/voraus-?\s?zahlung/iu.test(text)) return { rates: [], unsure: [] };

  // Ein Datum wie „15. Mai“ kann über zwei Zeilen gehen.
  const lines = text.replace(/(?<![\d.,])(\d{1,2}\.)[ \t]*\n[ \t]*(?=(?:Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez))/gu, '\n$1 ').split('\n').map((l) => l.replace(/\s+/gu, ' ').trim()).filter(Boolean);
  let year: string | undefined, about: { tax?: PlannedTax; other: boolean } = { other: false }, sticky = false;
  const seen = lines.map((line) => {
    const bare = withoutDates(line), named = /voraus-?\s?zahlung|abgabenbescheid/iu.test(bare) ? bare.match(/(?<![\d.,])20\d\d(?![\d.,]*\d)/u)?.[0] : undefined;
    year = named ?? year;
    const taxes = (['income', 'trade'] as const).filter((tax) => own[tax].test(line)), other = others.test(line);
    if (taxes.length > 0 || other) about = { ...(taxes.length === 1 ? { tax: taxes[0]! } : {}), other: other || taxes.length > 1 };
    // Ein neuer Abschnitt über Vorauszahlungen. Was davor etwa über Beiträge stand, gilt dann nicht mehr.
    else if (named && !sticky) about = { other: false };
    if (taxes.length > 0 || other) sticky = sameDays.test(line);
    return { line, due: dueIn(line, year), cents: amountsIn(line), about };
  });
  type Seen = (typeof seen)[number];
  const fits = (s: Seen, due: Due) => own[due.tax].test(text) && !s.about.other && (s.about.tax === undefined || s.about.tax === due.tax);

  for (const [i, s] of seen.entries()) {
    const due = s.due.filter((d) => fits(s, d));
    if (due.length === 0) continue;
    const heads = seen.slice(0, i).filter((h) => h.due.length === 0 && h.cents.length === 0).slice(-2).map((h) => h.line);
    if (due.length === 1 && s.due.length === 1 && !each.test(s.line)) {
      // Finanzämter runden auf volle Euro und schreiben das Zeichen dann oft nur in den Kopf der Tabelle.
      const bare = withoutDates(s.line), plain = /^[\d.\s€|:]+$/u.test(bare.replace(/fällig|zum|am|EUR/giu, '')) ? [...bare.matchAll(wholePattern)].map(([, n]) => whole(n!)) : [];
      const cents = s.cents.length > 0 ? s.cents : plain;
      if (cents.length > 0 && !notRate.test(s.line)) note(due[0]!, amountOf(cents, heads));
      if (cents.length > 0) continue;
    } else if (s.cents.length === due.length && !each.test(s.line) && !notRate.test(s.line)) {
      for (const [k, d] of due.entries()) note(d, s.cents[k]);
      continue;
    } else if (s.cents.length === 0 && due.length > 1) {
      // Die Termine sind der Kopf einer Tabelle, darunter steht je Steuer eine Zeile.
      const end = seen.findIndex((n, k) => k > i && n.due.length > 0), below = seen.slice(i + 1, end < 0 ? i + 9 : Math.min(end, i + 9)).filter((r) => r.cents.length >= due.length), mixed = below.some((r) => r.about.other);
      // Stehen andere Abgaben dabei, gilt deren gemeinsame Summe nicht, nur die eigene Zeile.
      const rows = below.filter((r) => !notRate.test(r.line) && !r.about.other && (!mixed || own[due[0]!.tax].test(r.line)));
      const sums = rows.filter((r) => total.test(r.line)), used = sums.length > 0 ? sums : rows;
      const columns = used.map((r) => (r.cents.length === due.length ? r.cents : r.cents.length === due.length + 1 && r.cents.at(-1) === sum(r.cents.slice(0, -1)) ? r.cents.slice(0, -1) : undefined));
      if (rows.length > 0) {
        for (const [k, d] of due.entries()) note(d, sums.length > 1 || columns.includes(undefined) ? undefined : sum(columns.map((c) => c![k]!)));
        continue;
      }
    }
    // Ein Satz: „je 500 € am 15.02., 15.05., 15.08. und 15.11.“, auch über mehrere Zeilen.
    const near = seen.slice(Math.max(0, i - 2), i + 3).filter((n) => !n.about.other && !notRate.test(n.line)), said = near.map((n) => n.line).join(' ');
    const cents = [...new Set(near.flatMap((n) => n.cents))].sort((a, b) => a - b);
    if (each.test(said) && near.flatMap((n) => n.due).length > 1 && cents.length > 0) for (const d of due) note(d, cents.length === 1 || (cents.length === 2 && cents[1] === cents[0]! * 4) ? cents[0] : undefined);
  }

  const all = [...found.values()].sort((a, b) => a.tax.localeCompare(b.tax) || a.day.localeCompare(b.day));
  const sure = (cents: Set<number | undefined>) => (cents.size === 1 ? [...cents][0] : undefined);
  return {
    rates: all.flatMap(({ tax, day, cents }) => (sure(cents) ? [{ tax, day, cents: sure(cents)! }] : [])),
    unsure: all.filter(({ cents }) => sure(cents) === undefined).map(({ tax, day }) => ({ tax, day })),
  };
}
