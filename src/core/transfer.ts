import { fits, type Receipt } from './decide.ts';
import { german } from './day.ts';
import { companyKey, validIban, type Rule, type TransferRule } from './rules.ts';

/** Eine Überweisung, wie sie in Lexware vorbereitet wird. Übermittelt wird sie nur vom Nutzer. */
export interface Transfer { recipient: string; iban: string; cents: number; purpose: string }

/** `ask`: Es spricht etwas dafür, aber der Nutzer muss hinsehen. Mit `transfer` genügt sein Ja, ohne fehlt eine Angabe. */
export type TransferPlan =
  | { action: 'prepare'; transfer: Transfer; why: string; /** Der Nutzer will es so, ein Ja ist nicht mehr nötig. */ byRule?: true }
  | { action: 'none'; why: string }
  | { action: 'ask'; why: string[]; transfer?: Transfer };

export type HowPaid = 'transfer' | 'debit' | 'paid' | 'unclear';

/** Wie `\b`, aber auch vor und nach Umlauten. */
const word = (pattern: string) => new RegExp(`(?<!\\p{L})(?:${pattern})(?!\\p{L})`, 'iu');
/** Bis hierhin gehört es zum selben Satz. Der Punkt in einem Datum oder Betrag beendet ihn nicht. */
const within = String.raw`(?:[^.;]|\.(?=\d)){0,120}?`;

const debit = [
  word(String.raw`(?:wird|werden|wurde|haben wir|buchen|ziehen)(?!\p{L})${within}(?<!\p{L})(?:abgebucht|eingezogen|abbuchen|einziehen)`),
  word(String.raw`(?:(?:buchen|ziehen) wir|wir (?:buchen|ziehen))(?!\p{L})${within}(?<!\p{L})(?:ab|ein)(?=\s*(?:[.,;!)]|$))`),
  /(?<!rück)lastschrift(?!gebühr)/iu, word('bankeinzug'), word('mandatsreferenz'),
];
const cards = 'paypal|kreditkarte|visa|master ?card|american express|amex|giro ?card|ec-?karte|debitkarte|karte|bar|apple pay|google pay|amazon pay';
/** Steht davor eine Bedingung oder dahinter ein Betrag, sagt das noch nicht, dass die ganze Rechnung bezahlt ist. */
const saysPaid = /(?<!\p{L})(?:(?:bereits|schon) (?:bezahlt|beglichen|gezahlt)|(?:bezahlt|gezahlt|beglichen) (?:mit|per|via|über|am))(?!\p{L})/giu;
const condition = /(?<!\p{L})(?:sollten|sollte|falls|sofern|wenn|soweit)(?!\p{L})(?:[^.;]|\.(?=\d))*$/iu;
const inPart = /(?<!\p{L})(?:anzahlung|abschlag|teilbetrag|teilzahlung|rate)\p{L}*(?:[^.;]|\.(?=\d)){0,40}$/iu;
const amountAfter = /^[\s:]{0,10}(?:€ ?|eur ?)?(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2})(?!\d)/iu;
const paid = [
  word('betrag (?:dankend |in bar )?erhalten'), word(String.raw`(?:zahlungsart|zahlungsmethode|zahlungsweise|zahlart|zahlungsmittel|bezahlung)[\s:]{1,20}(?:per |mit )?(?:${cards})`),
  word('kreditkarte (?:wurde |wird )?(?:mit [^;]{0,40}?)?belastet'), /(?<!\p{L})(?:offener betrag|noch offen|zu zahlen|restbetrag)[\s:]{1,20}(?:€ ?|eur ?)?0,00(?!\d)/iu,
];
const asked = word('überweis(?:en|ung|e)');
/** „Bitte nicht überweisen“ ist keine Aufforderung. */
const notAsked = /(?<!\p{L})(?:(?:nicht|keine) (?:zu )?überweis(?:en|ung)|überweisen sie (?:bitte )?(?:nicht|nichts|keinen))(?!\p{L})/giu;
const due = word('zahlbar (?:bis|innerhalb|binnen|sofort|ohne|spätestens|nach|am)|zahlungsziel|(?:zahlen|begleichen) sie|fällig (?:am|bis|zum)|zahlung (?:bis|innerhalb|binnen)');

/** Kennziffern der E-Rechnung (UNTDID 4461). */
const codes: Record<string, HowPaid> = { 30: 'transfer', 31: 'transfer', 58: 'transfer', 49: 'debit', 59: 'debit', 10: 'paid', 48: 'paid', 54: 'paid', 55: 'paid' };
const codePattern = /<(?:\w+:)?PaymentMeansCode\b[^>]*>\s*(\d+)\s*<|<(?:\w+:)?SpecifiedTradeSettlementPaymentMeans\b[^>]*>\s*<(?:\w+:)?TypeCode>\s*(\d+)\s*</g;

/** Was der Beleg selbst darüber sagt, wie er bezahlt wird. Widerspricht er sich, ist es unklar. */
export function howPaid(text: string): HowPaid {
  const flat = text.replace(/\s+/g, ' ');
  const signs = new Set<HowPaid>([...flat.matchAll(codePattern)].map((m) => codes[m[1] ?? m[2]!]).filter((c) => c !== undefined));
  if (debit.some((p) => p.test(flat))) signs.add('debit');
  const settled = paid.some((p) => p.test(flat));
  if (settled) signs.add('paid');
  for (const m of flat.matchAll(saysPaid)) {
    const before = flat.slice(Math.max(0, m.index - 160), m.index), amount = amountAfter.exec(flat.slice(m.index + m[0].length))?.[1];
    if (condition.test(before) || (amount !== undefined && /^-?[0.,]+$/.test(amount))) continue;
    if (amount === undefined && !inPart.test(before)) signs.add('paid');
    // Ob das die ganze Summe ist, sagt der Betrag allein nicht.
    else if (!settled) signs.add('unclear');
  }
  if (asked.test(flat.replace(notAsked, ' '))) signs.add('transfer');
  // Ein Fälligkeitstag steht auch auf Rechnungen, die abgebucht werden. Er zählt nur, wenn sonst nichts dasteht.
  if (signs.size === 0 && due.test(flat)) return 'transfer';
  const [only, ...more] = signs;
  return only === undefined || more.length > 0 ? 'unclear' : only;
}

/** Banken nehmen nur diese Zeichen an. Lexware ersetzt die übrigen selbst; so steht schon vorher fest, was herauskommt. */
export const bankText = (text: string) => text.normalize('NFC')
  .replace(/[äöüÄÖÜß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' })[c]!)
  .replace(/&/g, '+').replace(/[\u2010-\u2015]/g, '-').normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[^A-Za-z\d/?:().,'+ -]/g, ' ').replace(/ +/g, ' ').trim();

const monthOf = (day: string, back = 0) => { const [y, m] = day.split('-').map(Number); return new Date(Date.UTC(y!, m! - 1 - back, 1)); };
const monthWord = (d: Date) => new Intl.DateTimeFormat('de-DE', { month: 'long', timeZone: 'UTC' }).format(d);

type Facts = Pick<Receipt, 'supplier' | 'number' | 'date'> & { taxNumber?: string };
const placeholders: Record<string, { missing: string; value: (f: Facts) => string | undefined }> = {
  Monat: { missing: 'das Belegdatum', value: ({ date }) => date && monthWord(monthOf(date)) },
  Jahr: { missing: 'das Belegdatum', value: ({ date }) => date?.slice(0, 4) },
  Vormonat: { missing: 'das Belegdatum', value: ({ date }) => date && monthWord(monthOf(date, 1)) },
  'Jahr des Vormonats': { missing: 'das Belegdatum', value: ({ date }) => date && String(monthOf(date, 1).getUTCFullYear()) },
  Belegnummer: { missing: 'die Belegnummer', value: ({ number }) => number },
  Belegdatum: { missing: 'das Belegdatum', value: ({ date }) => date && german(date) },
  Lieferant: { missing: 'der Name des Lieferanten', value: ({ supplier }) => supplier },
  Steuernummer: { missing: 'deine Steuernummer', value: ({ taxNumber }) => taxNumber },
};
export const maxPurpose = 140, maxRecipient = 70;

function purposeOf(template: string, facts: Facts): { purpose: string; missing: string[] } {
  const missing: string[] = [];
  const purpose = template.replace(/\{([^{}]+)\}/g, (_, name: string) => {
    const known = placeholders[name.trim()];
    const value = known?.value(facts);
    if (value === undefined) missing.push(known?.missing ?? `eine Angabe „${name.trim()}“`);
    return value ?? '';
  });
  return { purpose: bankText(purpose), missing: [...new Set(missing)] };
}

export interface TransferFacts {
  receipt: Receipt;
  /** Der gelesene Text des Belegs. */
  text: string;
  /** Wie er gebucht ist. */
  categories: string[];
  /** Was laut Lexware noch zu zahlen ist. */
  openCents: number;
  rules: Rule[];
  /** Bankverbindungen aus früheren Belegen desselben Lieferanten. */
  knownIbans: string[];
  taxNumber?: string;
}

const wrongIban = 'Die Bankverbindung auf dem Beleg kann nicht stimmen, oder ich habe sie falsch gelesen. Vergleich sie bitte mit dem Beleg.';

/** Ob für einen gebuchten Beleg eine Überweisung vorzubereiten ist. */
export function planTransfer({ receipt, text, categories, openCents, rules, knownIbans, taxNumber }: TransferFacts): TransferPlan {
  const none = (why: string): TransferPlan => ({ action: 'none', why });
  if (receipt.kind === 'creditNote' || (receipt.grossCents ?? 0) < 0) return none('Eine Gutschrift bezahlst du nicht.');
  if (openCents <= 0) return none('Der Beleg ist schon bezahlt.');

  // Anders als beim Buchen zählt hier der ganze Beleg: Ein Steuerbescheid hat keine Positionen.
  const fitting = rules.filter((r): r is TransferRule => r.type === 'transfer' && fits(r.when, receipt.supplier ?? '', receipt.grossCents ?? openCents, [text, ...categories].join('\n')));
  const never = fitting.find((r) => r.prepare === 'never'), always = fitting.find((r) => r.prepare === 'always');
  const how = howPaid(text);
  if (never && !always) return none(`Deine Regel sagt: „${never.text}“`);
  if (!always && how === 'debit') return none('Der Betrag wird abgebucht.');
  if (!always && how === 'paid') return none('Laut Beleg ist er schon bezahlt.');

  const why: string[] = [];
  if (never && always) why.push(`Zwei deiner Regeln widersprechen sich: „${always.text}“ und „${never.text}“`);
  if (always && how === 'debit') why.push('Auf dem Beleg steht, dass der Betrag abgebucht wird. Deine Regel will trotzdem eine Überweisung.');
  if (always && how === 'paid') why.push('Laut Beleg ist er schon bezahlt. Deine Regel will trotzdem eine Überweisung.');
  if (!always && how === 'unclear') why.push('Der Beleg sagt nicht eindeutig, ob du ihn überweisen musst.');

  const lacking: string[] = [];
  if (receipt.foreign) lacking.push('Der Beleg rechnet in fremder Währung.');
  const compact = (iban: string) => iban.replace(/\s/g, '').toUpperCase();
  const known = new Set(knownIbans.map(compact).filter(validIban)), printed = [...new Set(receipt.ibans.map(compact))], given = printed.filter(validIban);
  const ruleIban = fitting.map((r) => r.iban).find((i) => i !== undefined);
  const familiar = given.filter((i) => known.has(i));
  let iban = ruleIban && compact(ruleIban);
  if (!iban && given.length > 0 && known.size > 0 && familiar.length === 0) lacking.push(`Vorsicht, möglicher Betrug: ${receipt.supplier ?? 'Der Lieferant'} nennt eine andere Bankverbindung als bisher. Frag bitte unter einer bekannten Telefonnummer nach, bevor du überweist.`);
  else if (!iban) {
    const choice = familiar.length > 0 ? familiar : given;
    if (choice.length === 1) iban = choice[0];
    else if (choice.length > 1) lacking.push('Der Beleg nennt mehrere Bankverbindungen.');
    // Ein Amt schreibt seine Bankverbindung oft nicht auf den Beleg. Die von früher ist dann ein guter Vorschlag, aber kein Beweis.
    else if (known.size === 1) { [iban] = known; why.push(`${printed.length > 0 ? wrongIban : 'Auf dem Beleg finde ich keine Bankverbindung.'} Ich nehme die von früheren Belegen.`); }
    else lacking.push(printed.length > 0 ? wrongIban : 'Auf dem Beleg finde ich keine gültige IBAN.');
  }

  const facts = { ...receipt, ...(taxNumber ? { taxNumber } : {}) };
  const template = fitting.map((r) => r.purpose).find((p) => p !== undefined) ?? (receipt.number ? 'Rechnung {Belegnummer} vom {Belegdatum}' : 'Rechnung vom {Belegdatum}');
  const { purpose, missing } = purposeOf(template, facts);
  if (missing.length > 0) lacking.push(`Für den Verwendungszweck fehlt ${missing.join(' und ')}.`);
  if (purpose.length > maxPurpose) lacking.push(`Der Verwendungszweck hat ${purpose.length} Zeichen, erlaubt sind ${maxPurpose}.`);
  const recipient = bankText(receipt.supplier ?? '').slice(0, maxRecipient).trim();
  if (companyKey(recipient) === '') lacking.push('Der Name des Empfängers fehlt.');

  if (lacking.length > 0 || iban === undefined) return { action: 'ask', why: [...why, ...lacking] };
  const transfer = { recipient, iban, cents: openCents, purpose };
  if (why.length > 0) return { action: 'ask', why, transfer };
  return { action: 'prepare', transfer, ...(always ? { why: `Deine Regel sagt: „${always.text}“`, byRule: true as const } : { why: 'Der Beleg bittet um eine Überweisung.' }) };
}

/** 10 bis 13 Ziffern, auch mit Leerzeichen und Schrägstrichen dazwischen. */
export const isTaxNumber = (text: string): boolean => /^\d[\d/ ]*\d$/.test(text) && /^\d{10,13}$/.test(text.replace(/\D/g, ''));
