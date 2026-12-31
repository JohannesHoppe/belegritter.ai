import { monthLabel, monthNames, shiftDay, shiftMonth } from './period.ts';

/** Was auf einer Umsatzsteuer-Voranmeldung steht. `cents` ist negativ, wenn das Finanzamt etwas erstattet. */
export interface VatReturn { /** Etwa „November 2026“ oder „4. Quartal 2026“. */ period?: string; /** Der letzte Tag des Zeitraums. */ until?: string; cents?: number }

const title = /^\W*(?:\d{4}\W+)?umsatzsteuer-? ?voranmeldung(?!\p{L})/iu;
const remaining = /verbleibende[rn]? (?:umsatzsteuer-? ?)?(?:vorauszahlung|überschuss|betrag)/i;
/** Eine Rechnung der Kanzlei über die Voranmeldung ist keine. */
const billed = /rechnungs-?(?:nummer|nr|betrag|datum)|(?<!\p{L})honorar/iu;
const amount = String.raw`(-? ?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2} ?-?) ?(?:€|eur)?$`;
/** Kennzahl 83 im amtlichen Vordruck USt 1 A: die Zahlung, die übrig bleibt, oder mit Minus der Überschuss. */
const code83 = new RegExp(String.raw`(?:^|[^\d.,])83[ .:]+${amount}`, 'i'), labelled = new RegExp(String.raw`${remaining.source}[^\d,]*(?:83 )?${amount}`, 'i');
const monthName = new RegExp(String.raw`(?<!\p{L})(${monthNames.join('|')})(?!\p{L})`, 'giu'), quarterName = /(?<![\p{L}\d])(iv|i{1,3}|[1-4])\. ?(?:kalender)?(?:vierteljahr|quartal)/giu;
const quarters: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4 };

const centsOf = (text: string) => { const n = Number(text.replace(/[^\d]/g, '')); return text.includes('-') ? -n : n; };
const only = <T>(found: T[]): T | undefined => (new Set(found).size === 1 ? found[0] : undefined);

/** Erkennt das PDF, das Kanzlei, ELSTER oder Steuerprogramm von einer Voranmeldung ausgibt. Nennt es mehrere Zeiträume oder Beträge, bleibt das Feld leer, geraten wird nichts. */
export function readVatReturn(text: string): VatReturn | undefined {
  const lines = text.normalize('NFC').replaceAll('\u00a0', ' ').replaceAll('−', '-').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const head = lines.find((l) => title.test(l));
  if (!head || lines.some((l) => billed.test(l)) || !lines.some((l) => remaining.test(l) || code83.test(l))) return undefined;
  const cents = only(lines.flatMap((l) => { const m = code83.exec(l) ?? labelled.exec(l); return m ? [centsOf(m[1]!)] : []; }));
  const near = lines.flatMap((l, i) => (/zeitraum/i.test(l) ? [`${l} ${lines[i + 1] ?? ''}`] : [])).concat(head).join(' ');
  const month = [...near.matchAll(monthName)].map((m) => monthNames.indexOf(m[1]!.toLowerCase()) + 1), quarter = [...near.matchAll(quarterName)].map((m) => quarters[m[1]!.toLowerCase()] ?? Number(m[1]));
  const year = only([...near.matchAll(/(?<![\d.])(20\d\d)(?!\d)/g)].map((m) => m[1]!)) ?? only(lines.flatMap((l) => /^(20\d\d)$/.exec(l)?.[1] ?? []));
  const m = quarter.length === 0 ? only(month) : undefined, q = month.length === 0 ? only(quarter) : undefined, end = m ?? (q === undefined ? undefined : q * 3);
  const last = year && end ? `${year}-${String(end).padStart(2, '0')}` : undefined;
  return {
    ...(cents === undefined ? {} : { cents }),
    ...(last ? { period: q ? `${q}. Quartal ${year}` : monthLabel(last), until: shiftDay(`${shiftMonth(last, 1)}-01`, -1) } : {}),
  };
}
