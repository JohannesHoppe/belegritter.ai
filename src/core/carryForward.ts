import { otherWish } from './commands.ts';

/** Belege, aus denen ein anderer entsteht, und was daraus werden kann. Die Namen sind die der Belegliste von Lexware. */
export type Origin = 'quotation' | 'orderconfirmation' | 'invoice';
export type Target = 'invoice' | 'orderconfirmation' | 'deliverynote';
export const originsOf: Record<Target, Origin[]> = { invoice: ['quotation', 'orderconfirmation'], orderconfirmation: ['quotation'], deliverynote: ['quotation', 'orderconfirmation', 'invoice'] };

const words = { angebot: 'quotation', auftragsbestätigung: 'orderconfirmation', auftrag: 'orderconfirmation', rechnung: 'invoice', lieferschein: 'deliverynote' } as const;
const origin = /(?<!\p{L})(?:aus|zu|zum|zur|nach|laut)\s+(?:(?:dem|der|den|diesem|dieser|meinem|meiner|unserem|unserer)\s+)?(?:\p{L}+\s+)?(angebot|auftragsbestätigung|auftrag|rechnung|lieferschein)(?!\p{L})/iu;
const create = /(?<!\p{L})(?:schreib|mach|erstell|leg|brauch|bestätig|fertige?|neue[nrs]?(?!\p{L})|will|möchte|wandle)/iu;
const other = /(?<!\p{L})(?:abschl[aä]g|anzahlung|schlussrechnung|storn|lösch|gutschr|wo(?!\p{L})|welche|privat)/iu;

/** Was entstehen soll und woraus. „Aus dem Angebot“ ist die Herkunft, was sonst dasteht, das Ziel. */
export function carryIn(text: string): { from?: Origin | 'deliverynote'; to?: Target } {
  const source = origin.exec(text), rest = source ? text.replace(source[0], ' ') : text, from = source && words[source[1]!.toLowerCase() as keyof typeof words];
  const has = (word: string) => new RegExp(`(?<!\\p{L})(?:${word})`, 'iu').test(rest);
  const to = has('lieferschein') ? 'deliverynote' : has('auftragsbestätigung|bestätig\\p{L}*\\s.*auftrag') ? 'orderconfirmation' : has('rechnung') ? 'invoice' : undefined;
  return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

/** Kleine Modelle halten Lieferschein und Auftragsbestätigung für eine gewöhnliche Rechnung. Eine Rechnung aus dem Angebot erkennt das Modell selbst. */
export function meansCarryForward(text: string): 'furtherDocument' | 'invoiceFromQuote' | undefined {
  if (!create.test(text) || otherWish.test(text) || other.test(text)) return undefined;
  const { from, to } = carryIn(text);
  if (to === 'deliverynote' || to === 'orderconfirmation') return 'furtherDocument';
  return to === 'invoice' && (from === 'orderconfirmation' || from === 'deliverynote') ? 'invoiceFromQuote' : undefined;
}
