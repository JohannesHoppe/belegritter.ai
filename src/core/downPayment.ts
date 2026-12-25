import { amountsIn } from './commands.ts';

const other = /(?<!\p{L})(?:zeig|öffne|verschick|versend|schicke?|sende?|mahn|erinner|storn|lösch|gutschr|regel|merk|notier|warum|wieso|bezahlt|überwiesen|eingegangen|bekommen|erhalten)/iu;
const asks = (text: string) => text.trim().endsWith('?') && !/^\s*(?:kannst|könntest|würdest|machst|schreibst|stellst) du/iu.test(text);
/** Ob der Nutzer einen Abschlag oder die Schlussrechnung schreiben will. Kleine Modelle halten beides für eine gewöhnliche Rechnung, und dann fehlte der Abzug. Den Kunden liest das Modell. */
export function meansDownPayment(text: string): 'downPayment' | 'closingInvoice' | undefined {
  if (/(?<!\p{L})(?:schluss|end)(?:rechnung|abrechnung)/iu.test(text)) return other.test(text.replace(/bezahlt\p{L}* abschl/giu, '')) || asks(text) ? undefined : 'closingInvoice';
  return /(?<!\p{L})(?:abschl[aä]g|anzahlung)/iu.test(text) && !other.test(text) && !asks(text) ? 'downPayment' : undefined;
}

/** Wie hoch der Abschlag sein soll. Prozente beziehen sich auf das Angebot. */
export interface DownPaymentWish { cents?: number; percent?: number; prices?: 'net' | 'gross'; /** Der Nutzer will ihn nicht an ein Angebot hängen. */ free: boolean }
export function downPaymentIn(text: string): DownPaymentWish {
  const [cents, ...more] = amountsIn(text), vat = /(?:7|19)\s*(?:%|prozent)\s*(?:mwst|ust|umsatzsteuer|mehrwertsteuer|steuer)/giu;
  const percents = [...text.replace(vat, ' ').matchAll(/(?<![\d.,])(\d{1,2})(?:,(\d))?\s*(?:%|prozent)/giu)].map((m) => Number(`${m[1]}.${m[2] ?? 0}`)).filter((p) => p > 0);
  const prices = /(?<!\p{L})brutto/iu.test(text) ? 'gross' : /(?<!\p{L})netto|zuzüglich|zzgl|plus (?:mwst|ust|umsatzsteuer|mehrwertsteuer)/iu.test(text) ? 'net' : undefined;
  return { ...(cents !== undefined && cents > 0 && more.length === 0 ? { cents } : cents === undefined && percents.length === 1 ? { percent: percents[0]! } : {}), ...(prices ? { prices } : {}), free: /ohne (?:das |ein )?angebot/iu.test(text) };
}
