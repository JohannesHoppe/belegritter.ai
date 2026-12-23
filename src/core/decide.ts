import type { Rule } from './rules.ts';

export interface Position { text: string; netCents: number; taxPercent: number }

/** Was von einem Beleg bekannt ist. Fehlende Angaben bleiben leer und werden nie geraten. */
export interface Receipt {
  id: string;
  kind: 'invoice' | 'creditNote';
  supplier?: string;
  number?: string;
  /** JJJJ-MM-TT */
  date?: string;
  /** Bei Gutschriften negativ, ebenso ihre Positionen. */
  grossCents?: number;
  /** Alle Bankverbindungen, die der Beleg nennt. */
  ibans: string[];
  positions: Position[];
}

/** Ein bereits richtig gebuchter Beleg. */
export interface Booked extends Receipt { categories: string[] }

export interface Share { category: string; taxPercent: number; grossCents: number; rule: string }

export type Reason =
  | 'incomplete' | 'sum' | 'date' | 'noTax' | 'duplicate' | 'iban'
  | 'noRule' | 'conflict' | 'private' | 'notAutonomous' | 'fewComparisons' | 'amount';

export interface Question { reason: Reason; message: string }

/** `shares` ist bei Rückfragen der Vorschlag, soweit sich einer machen lässt. */
export interface Decision { action: 'book' | 'ask'; shares: Share[]; questions: Question[] }

export interface Context { rules: Rule[]; booked: Booked[]; today: string }

export const privateCategory = 'Privat';
const minComparisons = 3;

export const euro = (cents: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(cents / 100).replaceAll('\u00a0', ' ');

const plain = (text: string) => text.normalize('NFC').toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();
const compact = (text: string) => text.replace(/\s+/g, '').toUpperCase();

/** Bucht nur, wenn nichts dagegen spricht; jeder Zweifel wird zur Rückfrage. Der Belegtext kann das nicht beeinflussen, außer über Wörter in den Positionen. */
export function decide(receipt: Receipt, { rules, booked, today }: Context): Decision {
  const questions: Question[] = [];
  const ask = (reason: Reason, message: string) => { questions.push({ reason, message }); };

  const { supplier, date, grossCents, positions } = receipt;
  const missing = [
    !supplier && 'Lieferant', !receipt.number && 'Belegnummer', !date && 'Datum',
    grossCents === undefined && 'Betrag', positions.length === 0 && 'Positionen',
  ].filter(Boolean);
  if (missing.length > 0) ask('incomplete', `Nicht gelesen: ${missing.join(', ')}.`);

  const others = booked.filter((b) => b.id !== receipt.id);
  const sameSupplier = supplier ? others.filter((b) => b.supplier && plain(b.supplier) === plain(supplier)) : [];

  if (date) {
    const oneYearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
    if (date > today) ask('date', `Das Belegdatum ${date} liegt in der Zukunft.`);
    else if (date < oneYearAgo) ask('date', `Das Belegdatum ${date} liegt mehr als ein Jahr zurück.`);
  }

  const twin = sameSupplier.find((b) =>
    b.number && receipt.number
      ? compact(b.number) === compact(receipt.number)
      : b.date !== undefined && b.date === date && b.grossCents === grossCents);
  if (twin) ask('duplicate', `Dieser Beleg ist offenbar schon gebucht: ${twin.number ?? 'ohne Nummer'} vom ${twin.date ?? 'unbekannten Datum'}.`);

  const knownIbans = new Set(sameSupplier.flatMap((b) => b.ibans.map(compact)));
  if (knownIbans.size > 0 && receipt.ibans.some((iban) => !knownIbans.has(compact(iban)))) {
    ask('iban', `Vorsicht, möglicher Betrug: ${supplier} nennt eine andere Bankverbindung als bisher. Bitte unter einer bekannten Telefonnummer nachfragen, bevor du überweist.`);
  }

  if (positions.some((p) => p.taxPercent === 0)) ask('noTax', 'Der Beleg enthält Positionen ohne Umsatzsteuer.');

  // Jede Zeile darf um einen Cent gerundet sein, mehr ist ein Lesefehler.
  const computed = positions.reduce((sum, p) => sum + p.netCents * (100 + p.taxPercent), 0) / 100;
  if (grossCents !== undefined && positions.length > 0 && Math.abs(computed - grossCents) > positions.length) {
    ask('sum', `Der Beleg nennt ${euro(grossCents)}, seine Positionen ergeben ${euro(Math.round(computed))}.`);
  }

  const chosen: { position: Position; rule: Rule }[] = [];
  if (supplier && grossCents !== undefined) {
    for (const position of positions) {
      const matching = mostSpecific(rules.filter((r) => fits(r, supplier, Math.abs(grossCents), position)));
      const categories = new Set(matching.map((r) => plain(r.category)));
      if (categories.size === 0) ask('noRule', `Für „${position.text}“ von ${supplier} gibt es noch keine Regel.`);
      else if (categories.size > 1) {
        ask('conflict', `Für „${position.text}“ widersprechen sich die Regeln ${matching.map((r) => `„${r.name}“ (${r.category})`).join(' und ')}.`);
      } else {
        // Sagen mehrere Regeln dasselbe, zählt die vorsichtigere.
        chosen.push({ position, rule: matching.find((r) => !r.autonomous) ?? matching[0]! });
      }
    }
  }

  const complete = grossCents !== undefined && positions.length > 0 && chosen.length === positions.length;
  const shares = complete ? split(chosen, grossCents) : [];
  if (complete) {
    const used = [...new Set(chosen.map((c) => c.rule))];
    const isPrivate = (r: Rule) => plain(r.category) === plain(privateCategory);
    if (used.some(isPrivate) && !used.every(isPrivate)) ask('private', 'Der Beleg mischt private und betriebliche Posten.');
    for (const rule of used) {
      if (!rule.autonomous) ask('notAutonomous', `Die Regel „${rule.name}“ darf noch nicht selbstständig buchen.`);
    }
    // Je Kategorie verglichen: Der Jahresabschluss misst sich nicht an der monatlichen Buchführung.
    for (const category of new Set(used.map((r) => r.category))) {
      checkAmount(category, grossCents, receipt.kind, sameSupplier, ask);
    }
  }

  return { action: questions.length === 0 && complete ? 'book' : 'ask', shares, questions };
}

function fits(rule: Rule, supplier: string, absoluteCents: number, position: Position): boolean {
  return plain(rule.supplier) === plain(supplier)
    && absoluteCents >= (rule.fromCents ?? 0)
    && absoluteCents <= (rule.toCents ?? Infinity)
    && (rule.words === undefined || rule.words.some((w) => plain(position.text).includes(plain(w))));
}

/** Die genauere Regel geht vor: „Steuerbüro ab 1.000 €“ schlägt „Steuerbüro“. */
function mostSpecific(rules: Rule[]): Rule[] {
  const weight = (r: Rule) => Number(r.words !== undefined) + Number(r.fromCents !== undefined || r.toCents !== undefined);
  const highest = Math.max(...rules.map(weight));
  return rules.filter((r) => weight(r) === highest);
}

function checkAmount(category: string, grossCents: number, kind: Receipt['kind'], sameSupplier: Booked[], ask: (reason: Reason, message: string) => void): void {
  const amounts = sameSupplier
    .filter((b) => b.kind === 'invoice' && b.grossCents !== undefined && b.categories.some((c) => plain(c) === plain(category)))
    .map((b) => b.grossCents!);
  if (amounts.length < minComparisons) {
    ask('fewComparisons', `Zu wenig Vergleich: ${amounts.length} frühere Rechnungen dieses Lieferanten als ${category}.`);
    return;
  }
  const lowest = Math.min(...amounts);
  const highest = Math.max(...amounts);
  const usual = lowest === highest ? euro(lowest) : `${euro(lowest)} bis ${euro(highest)}`;
  if (kind === 'creditNote') {
    if (-grossCents > highest) ask('amount', `Die Gutschrift über ${euro(-grossCents)} ist höher als jede Rechnung bisher (${usual}).`);
  } else if (grossCents > highest * 2 || grossCents < lowest / 2) {
    ask('amount', `${euro(grossCents)} ist ungewöhnlich, üblich sind ${usual}.`);
  }
}

/** Die Anteile ergeben zusammen genau den Betrag des Belegs; Rundungscents trägt der größte Anteil. */
function split(chosen: { position: Position; rule: Rule }[], grossCents: number): Share[] {
  const groups = new Map<string, { share: Share; exact: number }>();
  for (const { position, rule } of chosen) {
    const key = `${position.taxPercent}|${plain(rule.category)}`;
    const group = groups.get(key) ?? { share: { category: rule.category, taxPercent: position.taxPercent, grossCents: 0, rule: rule.name }, exact: 0 };
    group.exact += position.netCents * (100 + position.taxPercent);
    groups.set(key, group);
  }
  const shares = [...groups.values()].map(({ share, exact }) => ({ ...share, grossCents: Math.round(exact / 100) }));
  const difference = grossCents - shares.reduce((sum, s) => sum + s.grossCents, 0);
  // Ein größerer Unterschied ist kein Runden, sondern Anlass der Rückfrage „sum“; dann bleibt er sichtbar.
  if (Math.abs(difference) <= chosen.length) {
    shares.reduce((a, b) => (Math.abs(b.grossCents) > Math.abs(a.grossCents) ? b : a)).grossCents += difference;
  }
  return shares;
}
