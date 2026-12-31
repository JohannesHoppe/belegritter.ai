import { euro, foreignAmount, type Foreign, type Position, type Receipt } from './decide.ts';
import { readInvoice, splitInvoices } from './eInvoice.ts';
import { isAbroad, readForeignNames, readInvoiceSupplier, readTillSupplier } from './readSupplier.ts';
import { readTill } from './readTill.ts';
import { german } from './day.ts';
import { readVatReturn } from './vatReturn.ts';
import { companyKey, containsName, similarCompany } from './rules.ts';

export type ReadValues = Pick<Receipt, 'kind' | 'supplier' | 'number' | 'date' | 'grossCents' | 'foreign' | 'ibans' | 'positions' | 'foreignNames' | 'taxOnMe' | 'electronic' | 'doubts' | 'vatReturn'>;

/** Texterkennung macht aus dem Komma manchmal einen Punkt. Das bleibt eindeutig, weil auf einen Tausenderpunkt immer drei Ziffern folgen. */
const amountPattern = String.raw`([-−–]?\s?(?:\d{1,3}(?:\.\d{3})+|\d+)[.,]\d{2})\s*(?:€|EUR)`;
/** In der Summe trennt manchmal ein Leerzeichen die Tausender. In einer Position stünde davor eher die Menge. */
const totalAmount = amountPattern.replace(String.raw`(?:\.\d{3})+`, String.raw`(?:[. \u00a0\u202f]\d{3})+`);
const totalPattern = new RegExp(String.raw`^(?:gesamtbetrag|rechnungsbetrag|gesamtsumme|bruttobetrag|summe brutto)\b.*?\s${totalAmount}$`, 'i');
const currencies = 'USD|GBP|CHF|CAD|AUD|JPY|SEK|NOK|DKK|PLN|CZK';
const foreignValue = String.raw`(\d{1,3}(?:[.,'’ ]\d{3})+[.,]\d{2}|\d+[.,]\d{2})`;
const foreignTotal = new RegExp(String.raw`^(?:gesamtbetrag|rechnungsbetrag|gesamtsumme|grand total|total due|total paid|total|amount due|amount paid)\b[^\d$£]*?(?:(US\$|\$|£|${currencies})\s*${foreignValue}(?:\s*(${currencies}))?|${foreignValue}\s*(${currencies}|US\$|\$|£))$`, 'i');
/** So überschreiben Lieferanten eine Gutschrift. */
const creditLine = /^(?:ihre |rechnung\s*[-–/]\s*)?(?:(?:rechnungs)?gutschrift(?:sanzeige)?|rechnungskorrektur|korrekturrechnung|storno(?:-?rechnung|beleg)?|stornierung|credit (?:note|memo))(?![\p{L}])/iu;
/** Danach folgt in einer Überschrift nichts, eine Nummer oder ein Bezug. „Gutschrift erfolgt bei Rückgabe“ ist dagegen ein Hinweis. */
const creditRest = /^\s*(?:$|[:#(-]|(?:nr|nummer|no|number|zu|zur|zum|für|vom|der rechnung|ihrer rechnung)(?!\p{L})|(?!(?:bis|ab|am|nach|vor|von|über)(?!\p{L}))\p{L}{0,5}[-/ ]?\d[\p{L}\d/.-]*\s*(?:$|\(|(?:vom|zu|zur|zum|für|datum|seite|kunden?-?(?:nr|nummer)|rechnung(?:s?-?(?:nr|nummer|datum))?)(?!\p{L})))/iu;
/** Kein gedruckter Satz ist so lang. Wer es doch versucht, hielte damit die Mustersuche auf. */
const longestLine = 1000;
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
  if (invoices.length > 1) return { ...printed, electronic: true, doubts: [...(printed.doubts ?? []), 'Zu diesem Beleg gehören mehrere E-Rechnungen. Welche gilt?'] };
  let data: ReadValues & { doubts: string[] };
  try { data = readInvoice(invoices[0]!, ownName); } catch { return { ...printed, electronic: true, doubts: [...(printed.doubts ?? []), 'Die Daten dieser E-Rechnung sind beschädigt. Ich kenne nur den gedruckten Text.'] }; }
  const amount = (v: ReadValues) => (v.foreign ? foreignAmount(v.foreign) : v.grossCents === undefined ? undefined : euro(Math.abs(v.grossCents)));
  const doubts = ([['den Betrag', amount(printed), amount(data)], ['das Datum', printed.date && german(printed.date), data.date && german(data.date)], ['die Belegnummer', printed.number, data.number]] as const)
    .filter(([, seen, meant]) => seen !== undefined && meant !== undefined && seen !== meant)
    .map(([what, seen, meant]) => `Gedruckt und in den Daten der E-Rechnung steht Verschiedenes für ${what}: ${seen} und ${meant}.`);
  if (printed.kind === 'creditNote' && data.kind === 'invoice') doubts.push('Gedruckt ist es eine Gutschrift, in den Daten der E-Rechnung eine Rechnung.');
  if (printed.supplier && data.supplier && !similarCompany(printed.supplier, data.supplier) && !containsName(rest, companyKey(data.supplier))) doubts.push(`Gedruckt und in den Daten der E-Rechnung steht Verschiedenes für den Lieferanten: ${printed.supplier} und ${data.supplier}.`);
  const all = [...data.doubts, ...(data.kind === 'invoice' ? printed.doubts ?? [] : []), ...doubts];
  const { doubts: _, ...values } = data;
  return {
    ...values, electronic: true, ...(printed.taxOnMe || values.taxOnMe ? { taxOnMe: true as const } : {}), ibans: [...new Set([...data.ibans, ...printed.ibans])],
    ...(all.length > 0 ? { doubts: all } : {}),
  };
}

/** Versicherungsteuer sieht mit ihren 19 % aus wie Umsatzsteuer, ist aber keine Vorsteuer. Es zählt der volle Betrag. */
const insuranceTax = /\bversicherungs?steuer/i;

/** So steht auf Rechnungen, dass der Empfänger die Umsatzsteuer schuldet. Der Hinweis auf § 48 oder eine Freistellung gehört nicht dazu. */
const taxOnMe = /steuerschuldnerschaft (?:des|der) leistungsempfänger|(?:umsatz|mehrwert)?steuer schuldet (?:der|die) (?:leistungsempfänger|auftraggeber|rechnungsempfänger)|reverse[- ]?charge|(?:gem(?:äß|\.)|nach) § ?13b (?:abs|ustg)/i;

/** Damit weist sich ein Lieferant als in Deutschland gemeldet aus. Dieselbe Angabe des Empfängers zählt nicht. */
const germanTaxId = /(?<![\dA-Z])DE\s?\d{3}\s?\d{3}\s?\d{3}(?!\s?\d)|steuer-?(?:nummer|nr\.?)\s*:?\s*\d/i;
const chargedTax = /(?<!\p{L})(?:umsatzsteuer|mehrwertsteuer|ust|mwst|vat)(?!\p{L}).{0,20}?(?<!\d)(?:19|7)(?:[.,]0+)? ?%/iu;
const ofRecipient = /(?<!\p{L})(?:ihre?|kunden?|empfänger|leistungsempfänger|your|customer|client|bill to)(?!\p{L})/iu;

/** Liest den gedruckten Text, eine Zeile je gedruckter Zeile. Was fehlt oder sich widerspricht, bleibt leer und führt zur Rückfrage. Auf Rechnungen lässt sich der Lieferant nur vom Empfänger unterscheiden, wenn der eigene Firmenname bekannt ist. */
function readPrinted(text: string, ownName?: string): ReadValues {
  const lines = text.normalize('NFC').replaceAll('\u00a0', ' ').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim().slice(0, longestLine)).filter(Boolean);

  const collect = <T>(pattern: RegExp, convert: (match: RegExpExecArray) => T | undefined) =>
    lines.flatMap((line) => {
      const match = pattern.exec(line);
      const value = match ? convert(match) : undefined;
      return value === undefined ? [] : [value];
    });
  const only = <T>(values: T[]): T | undefined => (new Set(values).size === 1 ? values[0] : undefined);

  const filed = readVatReturn(text);
  if (filed) {
    const { cents, period, until } = filed;
    return {
      kind: (cents ?? 0) < 0 ? 'creditNote' : 'invoice', supplier: 'Finanzamt', ibans: [], vatReturn: true, positions: cents === undefined ? [] : [{ text: `Umsatzsteuer-Voranmeldung${period ? ` ${period}` : ''}`, netCents: cents, taxPercent: 0 }],
      ...(period && until ? { number: `Umsatzsteuer-Voranmeldung ${period}`, date: until } : {}), ...(cents === undefined ? {} : { grossCents: cents }),
    };
  }

  // Ohne die Wörter einer Rechnung könnte es ein Kassenbon sein.
  if (!lines.some((l) => totalPattern.test(l))) {
    const till = readTill(lines);
    if (till) {
      const supplier = readTillSupplier(lines);
      return { kind: till.grossCents < 0 ? 'creditNote' : 'invoice', ibans: readIbans(lines.join('\n')), ...till, ...(supplier !== undefined ? { supplier } : {}) };
    }
  }

  const number = only(collect(/^(?:(?:rechnungs|gutschrifts|beleg|quittungs)(?:nummer|-?nr\.?)|(?:invoice|receipt) (?:number|no\.?|#))\s*:?\s*(\S*\d\S*)$/i, (m) => m[1]));
  const date = only([...collect(/^(?:invoice date|date of issue|date paid|date)\s*:?\s*([a-z]+) (\d{1,2}), (\d{4})$/i, (m) => {
    const month = months.findIndex((name) => name === m[1]!.toLowerCase() || name.slice(0, 3) === m[1]!.toLowerCase());
    return month < 0 ? undefined : isoDate(m[2]!.padStart(2, '0'), String(month + 1).padStart(2, '0'), m[3]!);
  }), ...collect(/^(?:rechnungs|beleg)?datum\s*:?\s*(\d{2})\.(\d{2})\.(\d{4})$/i, (m) => isoDate(m[1]!, m[2]!, m[3]!))]);
  const printedCents = only(collect(totalPattern, (m) => cents(m[1]!)));
  const credit = lines.flatMap((l) => creditLine.exec(l) ?? []);
  const headed = lines.some((l) => { const m = creditLine.exec(l); return m !== null && creditRest.test(l.slice(m[0].length)); });
  // Eine Rechnung mit negativer Summe ist eine Gutschrift, auch wenn sie anders heißt.
  const kind = headed || (printedCents ?? 0) < 0 ? 'creditNote' : 'invoice';
  // Viele Gutschriften nennen ihre Beträge ohne Minus. Im Kern sind sie negativ.
  const credited = (amount: number) => (kind === 'creditNote' && (printedCents ?? 0) > 0 && amount !== 0 ? -amount : amount);
  const grossCents = printedCents === undefined ? undefined : credited(printedCents);

  const foreign = grossCents === undefined ? readForeign(lines) : undefined;

  const supplier = readInvoiceSupplier(lines, ownName);
  const foreignNames = readForeignNames(lines, ownName);
  // Steht daneben auch Umsatzsteuer, etwa für eine Dienstleistung, bleibt der Beleg eine Rückfrage.
  const insured = lines.some((l) => insuranceTax.test(l)) && !lines.some((l) => /\b(?:umsatzsteuer|mehrwertsteuer|mwst|ust)\b\.?[^\d]*\d/i.test(l) && !/\bust-?id|identifikation|steuer-?(?:nummer|nr)|befreit|steuerfrei/i.test(l));

  const positions = insured && grossCents !== undefined ? [{ text: 'Versicherungsbeitrag mit Versicherungsteuer', taxPercent: 0, netCents: grossCents }] : insured ? [] : readPositions(lines).map((p) => ({ ...p, netCents: credited(p.netCents) }));
  const taxedAbroad = kind === 'invoice' && supplier !== undefined && (positions.some((p) => p.taxPercent > 0) || lines.some((l) => chargedTax.test(l))) && isAbroad(lines, supplier, ownName) && !lines.some((l) => germanTaxId.test(l) && !ofRecipient.test(l));
  const doubts = [
    ...(kind === 'invoice' && credit.length > 0 ? [`Auf dem Beleg steht „${credit[0]}“. Ist es eine Gutschrift?`] : []),
    ...(taxedAbroad ? [`${supplier} sitzt im Ausland und berechnet trotzdem deutsche Umsatzsteuer, nennt dazu aber keine deutsche Steuernummer. Meist schuldest du die Steuer dann selbst und bekommst die berechnete nicht zurück. Frag bitte beim Lieferanten nach, bevor ich das buche.`] : []),
  ];

  return {
    kind, positions, ibans: readIbans(lines.join('\n')),
    ...(taxOnMe.test(lines.join(' ')) ? { taxOnMe: true as const } : {}), ...(supplier !== undefined ? { supplier } : {}), ...(number !== undefined ? { number } : {}), ...(date !== undefined ? { date } : {}), ...(grossCents !== undefined ? { grossCents } : {}), ...(foreign ? { foreign } : {}), ...(doubts.length > 0 ? { doubts } : {}), ...(foreignNames.length > 0 ? { foreignNames } : {}),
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
  if (found.some((f) => f.currency === 'USD') && !lines.some((l) => /\bUSD\b|US\$/i.test(l)) && lines.some((l) => /\b(?:CAD|AUD|NZD|SGD|HKD)\b|(?<!\p{L})(?:CA?|AU?|NZ|HK|S|R)\$/u.test(l))) return undefined;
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

/** Länder, deren Banken IBANs vergeben. Die kürzeste hat 15 Zeichen. */
const ibanCountries = new Set('AD AE AL AT AZ BA BE BG BH BI BR BY CH CR CY CZ DJ DK DO EE EG ES FI FK FO FR GB GE GI GL GR GT HN HR HU IE IL IQ IS IT JO KW KZ LB LC LI LT LU LV LY MC MD ME MK MN MR MT MU NI NL NO OM PK PL PS PT QA RO RS RU SA SC SD SE SI SK SM SO ST SV TL TN TR UA VA VG XK YE'.split(' '));

/** Auch IBANs mit falscher Prüfziffer zählen: Sie sind erst recht ein Grund nachzusehen. */
function readIbans(text: string): string[] {
  const german = /\bDE\d{2}(?: ?\d){18}(?!\d)/g;
  const foreign = /\b(?!DE)[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g;
  // Eine Rechnungsnummer wie RE2026110001 sieht ähnlich aus.
  const abroad = (text.match(foreign) ?? []).map((iban) => iban.replaceAll(' ', '')).filter((iban) => iban.length >= 15 && ibanCountries.has(iban.slice(0, 2)));
  return [...new Set([...(text.match(german) ?? []).map((iban) => iban.replaceAll(' ', '')), ...abroad])];
}
