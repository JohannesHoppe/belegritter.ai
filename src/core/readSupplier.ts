import { containsName } from './rules.ts';

/** Auch „L-1855 Luxemburg“, „1010 Wien“ und „D-12345 Musterstadt“. */
const postcode = String.raw`(?:[A-Z]{1,2}[-–]\s?)?\d{4,5}\s+\p{L}`;
/** „Springfield, IL 62701“ oder „San Francisco, California 94105“. */
const americanTown = String.raw`\p{L}[\p{L} .'’-]{1,40},\s(?:[A-Z]{2}|\p{L}[\p{L} ]{2,20})\s\d{5}(?!\d)`;
/** „Dublin 2, D02 XY45“, „Dublin 4“ oder „Cork, Ireland“. Die Postleitzahl fehlt dort oft oder steht hinter dem Ort. */
const irishTown = String.raw`(?:Dublin\s\d{1,2}(?!\d)|\p{L}[\p{L} .'’-]{1,40},\s(?:[A-Z]\d[\dW]\s?[\dA-Z]{4}(?![\dA-Z])|Ireland|Irland))`;
const town = `(?:${postcode}|${americanTown}|${irishTown})`;
/** Im Ausland steht die Hausnummer oft vorn. */
const street = String.raw`(?:\p{L}[^,·•|]*\s\d{1,4}\s?[a-z]?|\d{1,4}[a-z]?,?\s\p{L}[^,·•|]*)`;
const separator = String.raw`\s*(?:[,·•|]|\s[-–]\s)\s*`;
/** Vor der Postleitzahl zählt auch ein Punkt, weil die Texterkennung das Komma manchmal so liest. */
const beforeTown = String.raw`\s*(?:[,.·•|]|\s[-–]\s)\s*`;
/** „Name · Straße 1 · 12345 Ort“, wie über dem Adressfenster oder in der Fußzeile. */
const inOneLine = new RegExp(`^(.+?)${separator}${street}${beforeTown}${town}`, 'iu');
const streetWithTown = new RegExp(`^${street}${beforeTown}${town}`, 'iu');
const streetOnly = new RegExp(`^${street}$`, 'iu');
const townOnly = new RegExp(`^${town}`, 'iu');

/** Diese Rechtsformen enden mit einem Punkt, ohne dass ein Satz zu Ende ist. */
const form = /\s(?:e\.\s?(?:K|Kfm|Kfr|V|G)|Co|Ltd|Inc|Corp|S\.\s?A|S\.\s?à\s?r\.\s?l|B\.\s?V|N\.\s?V)\.$/iu;
/** Ein Name hat Buchstaben, ist kein Satz und steht nicht neben einer zweiten Spalte. */
const isName = (line: string) => /\p{L}{2}/u.test(line) && line.length <= 60 && !/\s{2}|[:!?]|\.$/.test(line.replace(form, ''));

/** Alle fremden Namen, die über einer Anschrift stehen. */
function readAddressed(lines: string[], ownName: string): string[] {
  const isOwn = (text = '') => containsName(text, ownName);
  const found = lines.flatMap((line, i) => {
    const inline = inOneLine.exec(line)?.[1];
    if (inline) return isName(inline) && !isOwn(inline) ? [inline] : [];
    const next = lines[i + 1] ?? '';
    const addressed = streetWithTown.test(next) || (streetOnly.test(next) && townOnly.test(lines[i + 2] ?? ''));
    // Unter dem Firmennamen steht beim Empfänger oft noch ein Ansprechpartner.
    return addressed && isName(line) && !isOwn(line) && !isOwn(lines[i - 1]) ? [line] : [];
  });
  return [...new Map(found.map((name) => [name.toLocaleLowerCase('de'), name])).values()];
}

/**
 * Der Rechnungssteller steht über seiner Anschrift, der Empfänger aber auch. Deshalb braucht es den eigenen Firmennamen, um ihn auszuschließen.
 * Bleibt mehr als ein Name übrig, etwa bei einer abweichenden Lieferanschrift, ist der Lieferant offen.
 */
export function readInvoiceSupplier(lines: string[], ownName: string | undefined): string | undefined {
  const names = ownName ? readAddressed(lines, ownName) : [];
  return names.length === 1 ? names[0] : undefined;
}

const abroad = new RegExp(String.raw`(?<!\p{L})(?:${irishTown}|Irland|Ireland|Luxemb[uo]u?rg|Niederlande|Netherlands|Nederland|Österreich|Austria|Schweiz|Switzerland|Frankreich|France|Belgien|Belgium|Italien|Italy|Spanien|Spain|Portugal|Polen|Poland|Tschechien|Dänemark|Denmark|Schweden|Sweden|Finnland|Finland|Estland|Estonia|Litauen|Lithuania|Zypern|Cyprus|Malta|USA|United States|United Kingdom|Großbritannien)(?!\p{L})`, 'iu');

/** Ob in der Anschrift des Lieferanten ein anderes Land steht. Das Land des Empfängers zählt nicht. */
export function isAbroad(lines: string[], supplier: string, ownName: string | undefined): boolean {
  return lines.some((line, i) => {
    const inline = inOneLine.exec(line)?.[1];
    if (inline !== undefined) return inline === supplier && abroad.test(line.slice(supplier.length));
    if (line !== supplier) return false;
    const below = lines.slice(i + 1, i + 5), end = below.findIndex((l) => l === '' || (ownName !== undefined && containsName(l, ownName)) || inOneLine.test(l) || /[:€]/.test(l));
    return below.slice(0, end < 0 ? undefined : end).some((l) => abroad.test(l));
  });
}

/** Mehrere fremde Anschriften, und der eigene Firmenname steht nirgends: Der Beleg ist wohl für jemand anderen. Kleine Quittungen nennen gar keinen Empfänger und zählen nicht. */
export function readForeignNames(lines: string[], ownName: string | undefined): string[] {
  if (!ownName || lines.some((line) => containsName(line, ownName))) return [];
  const names = readAddressed(lines, ownName);
  return names.length > 1 ? names : [];
}

const tillDetail = /^(?:tel\b|telefon|fon\b|fax\b|ust|uid|steuer|st\.?-?nr|datum|beleg|bon\b|bon-|quittung|kasse|filiale|www\.|\d)/i;
const greeting = /willkommen|vielen dank|guten tag|kassenbon|kundenbeleg/i;

/** Auf einem Kassenbon steht der Händler ganz oben, vor Anschrift, Telefon oder Datum. Kette und Inhaber stehen oft in zwei Zeilen; dann gehören beide zum Namen. */
export function readTillSupplier(lines: string[]): string | undefined {
  const end = lines.findIndex((l) => tillDetail.test(l) || streetOnly.test(l) || streetWithTown.test(l));
  const names = lines.slice(0, Math.max(end, 0)).filter((l) => isName(l) && !greeting.test(l));
  return names.length === 1 || names.length === 2 ? names.join(' ') : undefined;
}
