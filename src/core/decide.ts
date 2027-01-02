import { count } from './words.ts';
import { bareIban, companyKey, containsName, fold, isPrivate, plain, similarCompany, type AskRule, type BookRule, type Condition, type Rule } from './rules.ts';
import { german } from './day.ts';
import { taxes } from './withoutReceipt.ts';
import { filingDay } from './filingDay.ts';

/** `netCents` hat bei Kassenbons Bruchteile, weil dort nur der Bruttobetrag gedruckt ist. */
export interface Position { text: string; netCents: number; taxPercent: number }

/** Betrag in fremder Währung, `currency` als Kürzel wie USD. */
export interface Foreign { currency: string; cents: number }
export const foreignAmount = ({ currency, cents }: Foreign) => `${new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2 }).format(cents / 100)} ${currency}`;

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
  /** Statt `grossCents`, wenn der Beleg nicht in Euro rechnet. */
  foreign?: Foreign;
  /** Tag der Abbuchung, die einen Beleg in fremder Währung bezahlt. Ihr Betrag steht dann in `grossCents`. */
  debitedOn?: string;
  /** Alle Bankverbindungen, die der Beleg nennt. */
  ibans: string[];
  /** Namen mit Anschrift, wenn der eigene Firmenname auf dem Beleg fehlt. */
  foreignNames?: string[];
  positions: Position[];
  /** Auf dem Beleg steht, dass der Empfänger die Umsatzsteuer schuldet, wie bei § 13b oder aus dem EU-Ausland. */
  taxOnMe?: true;
  /** Er kam als E-Rechnung, mit lesbarem Datenteil oder einem beschädigten. */
  electronic?: true;
  /** Fertige Sätze für die Rückfrage, etwa wenn die Daten einer E-Rechnung dem gedruckten Text widersprechen. */
  doubts?: string[];
  /** Die Umsatzsteuer-Voranmeldung selbst, etwa als PDF von der Kanzlei. Sie ist der Beleg für die Zahlung ans Finanzamt. */
  vatReturn?: true;
  /** Das Modell, das ihn mit dem Ja des Nutzers abgelesen hat. Fehlt, wenn ihn Belegritter auf diesem Rechner gelesen hat. */
  readBy?: string;
  /** Der Nutzer hat die Angaben selbst genannt, weil der Beleg nicht zu lesen war. */
  told?: true;
}

/** Was der Nutzer von einem unlesbaren Beleg abliest. Fehlendes bleibt, wie es gelesen wurde. Bei einer Gutschrift nennt auch er den Betrag ohne Vorzeichen. */
export interface Told { supplier?: string; number?: string; date?: string; grossCents?: number; taxPercent: number; what: string }
export function toldReceipt({ id: _, positions: _positions, foreignNames: _names, doubts: _doubts, readBy: _by, ...read }: Receipt, { taxPercent, what, ...told }: Told): Omit<Receipt, 'id'> {
  const known = { ...read, ...told }, gross = known.grossCents === undefined ? undefined : known.kind === 'creditNote' ? -Math.abs(known.grossCents) : known.grossCents;
  return { ...known, ...(gross === undefined ? {} : { grossCents: gross }), told: true, positions: gross === undefined ? [] : [{ text: what, taxPercent, netCents: gross * 100 / (100 + taxPercent) }] };
}

/** Der Beleg in fremder Währung mit dem Betrag, der dafür wirklich vom Konto ging. Umsatzsteuer weist er nicht aus, jedenfalls keine deutsche. */
export const debitedReceipt = ({ id: _, positions: _positions, ...read }: Receipt & { foreign: Foreign }, { cents, date }: { cents: number; date: string }): Omit<Receipt, 'id'> =>
  ({ ...read, grossCents: cents, debitedOn: date, positions: [{ text: foreignAmount(read.foreign), netCents: cents, taxPercent: 0 }] });

/** Dasselbe mit dem Betrag, den der Nutzer nennt. Wann er abgebucht wurde, weiß er selten. */
export const toldDebit = ({ id: _, positions: _positions, debitedOn: _on, ...read }: Receipt & { foreign: Foreign }, cents: number): Omit<Receipt, 'id'> => {
  const signed = read.kind === 'creditNote' ? -Math.abs(cents) : cents;
  return { ...read, grossCents: signed, told: true, positions: [{ text: foreignAmount(read.foreign), netCents: signed, taxPercent: 0 }] };
};

/** Ein früherer Beleg. Mit seinen Kategorien und IBANs zählt er als Vergleich, ohne sie nur als mögliche Dublette. */
export interface Booked extends Receipt { categories: string[] }

export interface Share { category: string; taxPercent: number; grossCents: number; /** Nur wenn er nicht aus Betrag und Satz folgt. */ taxCents?: number; rule: string; /** Weitere Regeln, nach denen derselbe Anteil so gebucht wird. */ also?: string[] }

export type Reason =
  | 'incomplete' | 'recipient' | 'sum' | 'date' | 'noTax' | 'duplicate' | 'iban'
  | 'askRule' | 'noRule' | 'conflict' | 'private' | 'contact' | 'notAutonomous' | 'fewComparisons' | 'amount' | 'mismatch' | 'currency' | 'correction' | 'refused' | 'meal' | 'readBy';

export interface Question { reason: Reason; message: string }

/** `shares` ist bei Rückfragen der Vorschlag, soweit sich einer machen lässt. Ohne `contact` wird unter dem Lieferanten des Belegs gebucht. */
export interface Decision { action: 'book' | 'ask'; shares: Share[]; contact?: string; questions: Question[]; /** Wann eine Voranmeldung zu zahlen ist. */ due?: string; /** Der Eintrag im Logbuch, den der Vorschlag berichtigen würde. */ corrects?: number }

export interface Context { rules: Rule[]; booked: Booked[]; today: string; /** Wer selbst keine Umsatzsteuer ausweist, zieht keine Vorsteuer ab. */ taxFree?: boolean }

export const minComparisons = 3;

export const euro = (cents: number) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(cents / 100).replaceAll('\u00a0', ' ');

/** Lexware und Modelle nennen Euro mit Nachkommastellen. */
export const cents = (euros: number): number => Math.round(euros * 100);

/** Nur die Zahl, solange die Währung nicht feststeht. */
export const bareAmount = (cents: number): string => euro(cents).replace(' €', '');
/** Der Betrag eines Belegs, wie Lexware ihn kennt. Bei einem ungeprüften steht die Währung noch nicht fest, denn Lexware hält auch Dollar für Euro. */
export const storedAmount = ({ status, grossCents }: { status: string; grossCents: number }): string => (status === 'unchecked' ? `${bareAmount(grossCents)} ungeprüft` : euro(grossCents));

/** Nur Buchstaben und Ziffern, denn Striche und Leerzeichen schreibt jeder anders. */
export const numberKey = (number: string) => number.toUpperCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** Buchstaben, die eine Texterkennung mit Ziffern verwechselt. */
const lookalikes: Record<string, string> = { O: '0', Q: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6' };

/** Ob zwei Nummern dieselbe sein können, nur anders gelesen: ein Zeichen anders oder verschluckt, oder die eine steht ohne Vorsatz da. */
function misread(a: string, b: string): boolean {
  const [short, long] = [a, b].map((n) => numberKey(n).replace(/[OQILSBZG]/g, (c) => lookalikes[c]!)).sort((x, y) => x.length - y.length) as [string, string];
  if (short.length >= 3 && long.includes(short)) return true;
  if (long.length === short.length) return differing(short, long) <= 1;
  return long.length === short.length + 1 && [...long].some((_, i) => long.slice(0, i) + long.slice(i + 1) === short);
}

/** An so vielen Stellen unterscheiden sich zwei Nummern. Verschieden lange sind nie dieselbe. */
const differing = (a: string, b: string) => (a.length !== b.length ? Infinity : [...a].filter((c, i) => c !== b[i]).length);

/** 16 und 5 % galten in der zweiten Hälfte 2020. */
const germanTaxes = [0, 5, 7, 16, 19];
/** Durchschnittssätze für Land- und Forstwirte (https://www.gesetze-im-internet.de/ustg_1980/__24.html). Den höheren kann eine Verordnung zum Jahreswechsel ändern. */
const farmTaxes = [5.5, 7.8];

const alsoHere = ' Gilt das auch hier?';

/** Bucht er wie gewohnt, ist die Gewohnheit der Grund dafür. Weicht er davon ab, soll der Nutzer es wissen. Die Frage dazu stellt schon der Knopf. */
export function remindOfUsual(doubt: string, categories: readonly string[]): string {
  if (!doubt.endsWith(alsoHere)) return `Bedenke: ${doubt}`;
  const usual = doubt.slice(0, -alsoHere.length);
  return categories.every((c) => usual.includes(`„${c}“`)) ? usual : `Bedenke: ${usual}`;
}

/** Bucht nur, wenn nichts dagegen spricht; jeder Zweifel wird zur Rückfrage. Der Belegtext kann das nicht beeinflussen, außer über Wörter in den Positionen. */
export function decide(receipt: Receipt, { rules, booked, today, taxFree }: Context): Decision {
  const questions: Question[] = [];
  const ask = (reason: Reason, message: string) => { questions.push({ reason, message }); };

  const { supplier, date, grossCents, positions } = receipt;
  // Ein Modell kann sich verlesen, ohne es zu merken. Deshalb bucht Belegritter danach nie von selbst.
  if (receipt.told) ask('readBy', 'Diese Angaben stammen von dir, nicht vom Beleg.');
  else if (receipt.readBy) ask('readBy', `Diese Angaben hat ${receipt.readBy} abgelesen. Vergleich sie bitte mit dem Beleg.`);

  const missing = [
    !supplier && 'Lieferant', !receipt.number && 'Belegnummer', !date && 'Datum',
    grossCents === undefined && !receipt.foreign && 'Betrag', positions.length === 0 && 'Positionen',
  ].filter(Boolean);
  if (missing.length > 0) ask('incomplete', `Nicht gelesen: ${missing.join(', ')}.`);

  for (const doubt of receipt.doubts ?? []) ask('mismatch', doubt);

  if (receipt.foreignNames) ask('recipient', `Dein Firmenname steht nicht auf dem Beleg, dafür ${receipt.foreignNames.map((n) => `„${n}“`).join(' und ')}. Ist er wirklich für deinen Betrieb?`);

  if (receipt.foreign) ask('currency', receipt.debitedOn && grossCents !== undefined
    ? `Der Beleg lautet über ${foreignAmount(receipt.foreign)}. Abgebucht wurden dafür am ${german(receipt.debitedOn)} ${euro(grossCents)}, dieser Betrag gilt.`
    : grossCents !== undefined && receipt.told ? `Der Beleg lautet über ${foreignAmount(receipt.foreign)}. Du hast mir dafür ${euro(grossCents)} genannt, dieser Betrag gilt.`
    : `Der Beleg lautet über ${foreignAmount(receipt.foreign)}, gebucht wird in Euro. Es gilt der Betrag, der wirklich abgebucht wurde.`);

  const others = booked.filter((b) => b.id !== receipt.id);
  const similar = supplier ? others.filter((b) => b.supplier && similarCompany(b.supplier, supplier)) : [];
  const sameSupplier = similar.filter((b) => companyKey(b.supplier!) === companyKey(supplier!));

  if (date) {
    const oneYearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
    if (date > today) ask('date', `Das Belegdatum ${german(date)} liegt in der Zukunft.`);
    else if (date < oneYearAgo) ask('date', `Das Belegdatum ${german(date)} liegt mehr als ein Jahr zurück.`);
  }

  const twin = similar.find((b) => {
    const alike = b.date !== undefined && b.date === date && b.grossCents === grossCents;
    return b.number && receipt.number ? numberKey(b.number) === numberKey(receipt.number) || (alike && misread(b.number, receipt.number)) : alike;
  });
  const twinDate = twin?.date ? `vom ${german(twin.date)}` : 'ohne Datum';
  if (twin?.number && receipt.number && numberKey(twin.number) !== numberKey(receipt.number)) ask('duplicate', `${twin.number} ${twinDate} hat denselben Betrag und fast dieselbe Nummer. Ist das ein zweiter Kauf oder derselbe Beleg?`);
  else if (twin) ask('duplicate', `Diesen Beleg gibt es offenbar schon: ${twin.number ?? 'ohne Nummer'} ${twinDate}.`);

  const ibansOf = (list: Booked[]) => new Set(list.flatMap((b) => b.ibans.map(bareIban)));
  const knownIbans = ibansOf(sameSupplier).size > 0 ? ibansOf(sameSupplier) : ibansOf(similar);
  if (knownIbans.size > 0 && receipt.ibans.some((iban) => !knownIbans.has(bareIban(iban)))) {
    ask('iban', `Vorsicht, möglicher Betrug: ${supplier} nennt eine andere Bankverbindung als bisher. Bitte unter einer bekannten Telefonnummer nachfragen, bevor du überweist.`);
  }

  const strange = positions.find((p) => !germanTaxes.includes(p.taxPercent));
  if (strange) ask('mismatch', `Der Beleg nennt ${String(strange.taxPercent).replace('.', ',')} % Umsatzsteuer. ${farmTaxes.includes(strange.taxPercent) ? 'Mit diesem Satz rechnen Land- und Forstwirte ab. Kommt der Beleg von so einem Betrieb?' : 'Diesen Satz gibt es in Deutschland nicht, der Beleg kommt wohl aus dem Ausland.'}`);

  const taxedTwice = chargesDespite(receipt), owedAmount = grossCents === undefined ? '' : ` Mit 19 % sind das ${euro(owedCents(grossCents, 19))}.`;
  const owed = taxFree ? `${owedAmount} ${owedByTaxFree}` : ` ${owedByMost(grossCents)}`;
  if (taxedTwice) ask('noTax', `Auf dem Beleg steht, dass du die Umsatzsteuer schuldest, berechnet sind trotzdem ${taxedTwice.taxPercent} %. Beides zusammen geht nicht. Lass dir eine berichtigte Rechnung schicken und zahl die Steuer bis dahin nicht mit.`);
  else if (receipt.taxOnMe) ask('noTax', `${taxFree ? 'Auf dem Beleg steht, dass du die Umsatzsteuer schuldest und nicht der Lieferant.' : 'Diese Rechnung kommt ohne Umsatzsteuer, denn die meldest du selbst.'}${owed}`);
  else if (receipt.debitedOn || (receipt.foreign && receipt.told)) ask('noTax', `Deutsche Umsatzsteuer steht nicht darauf. Kommt die Rechnung aus dem Ausland, ${taxFree ? 'schuldest' : 'meldest'} du sie meist selbst.${owed}`);
  // Ob ein deutscher Lieferant Umsatzsteuer berechnet, ändert für einen Kleinunternehmer nichts. Bei einem ausländischen schuldet auch er sie selbst.
  else if (!receipt.vatReturn && !(taxFree && receipt.ibans.length > 0 && receipt.ibans.every((iban) => iban.startsWith('DE'))) && positions.some((p) => p.taxPercent === 0)) ask('noTax', positions.some((p) => /versicherungsteuer/i.test(p.text)) ? 'Auf dem Beleg steht Versicherungsteuer. Die ist keine Vorsteuer, es zählt der volle Betrag ohne Umsatzsteuer.' : 'Der Beleg enthält Positionen ohne Umsatzsteuer.');

  // Jede Zeile darf um einen Cent gerundet sein, mehr ist ein Lesefehler.
  const computed = positions.reduce((sum, p) => sum + p.netCents * (100 + p.taxPercent), 0) / 100;
  if (grossCents !== undefined && positions.length > 0 && Math.abs(computed - grossCents) > positions.length) {
    ask('sum', `Der Beleg nennt ${euro(grossCents)}, seine Positionen ergeben ${euro(Math.round(computed))}.`);
  }

  const askRules = rules.filter((r): r is AskRule => r.type === 'ask');
  for (const rule of askRules) {
    // Fehlt eine Angabe, zählt die Bedingung hier als erfüllt: lieber einmal zu oft vorlegen.
    if (mayFit(rule.when, receipt)) ask('askRule', `Du wolltest das selbst sehen: „${rule.text}“`);
  }

  const bookRules = rules.filter((r): r is BookRule => r.type === 'book');
  const chosen: { position: Position; rule: BookRule }[] = [], unruled: Position[] = [];
  if (supplier && grossCents !== undefined) {
    for (const position of positions) {
      const matching = mostSpecific(bookRules.filter(({ when: { words, ...rest } }) => fits(rest, supplier, grossCents, '') && fitsPosition({ words }, position.text)));
      const categories = new Set(matching.map((r) => plain(r.category)));
      if (categories.size === 0) unruled.push(position);
      else if (categories.size > 1) {
        ask('conflict', `Für „${position.text}“ widersprechen sich die Regeln ${matching.map((r) => `„${r.name}“ (${r.category})`).join(' und ')}.`);
      } else {
        if (new Set(matching.flatMap((r) => r.contact ?? [])).size > 1) ask('contact', `Für „${position.text}“ nennen die Regeln ${matching.map((r) => `„${r.name}“`).join(' und ')} verschiedene Kontakte.`);
        // Sagen mehrere Regeln dasselbe, zählt die vorsichtigere.
        chosen.push({ position, rule: matching.find((r) => !r.autonomous) ?? matching[0]! });
      }
    }
  }

  // Kommt sie erst nach dem üblichen Termin, hat das Finanzamt die Frist wohl um einen Monat verlängert (§ 46 UStDV).
  const due = receipt.vatReturn && date ? [filingDay(date.slice(0, 7)), filingDay(date.slice(0, 7), true)].find((d, i) => i === 1 || d >= today) : undefined;
  const refund = receipt.vatReturn && (grossCents ?? 0) < 0;
  const usual = refund ? undefined : receipt.vatReturn && unruled.length > 0 ? taxes.vat.category : supplier && unruled.length > 0 && unruled.length === positions.length ? usualCategory(receipt, sameSupplier, ask) : undefined, asUsual = usual === undefined ? undefined : sharesAs(receipt, usual);
  // Der Kaffee auf der Tankquittung: Was für den Lieferanten sonst gilt, gilt für so einen Posten kaum. Hat der Nutzer ihn in einer Regel genannt, ist es entschieden.
  const treats = positions.filter((p) => isTreat(p.text)), odd = treats.length === positions.length ? [] : treats.flatMap((p) => {
    const rule = chosen.find((c) => c.position === p)?.rule, category = rule ? rule.when.words ? undefined : rule.category : asUsual && usual;
    return category && !isPrivate(category) && !treatsBelong.test(fold(category)) ? [{ ...p, category }] : [];
  });
  for (const p of odd) ask('private', `„${p.text}“ (${euro(grossOf(p))}) gehört wohl nicht zu „${p.category}“. War das privat?`);
  // Ist die Frage nach dem einzelnen Posten offen, fragt er nicht auch noch nach dem Ganzen.
  if (refund) ask('refused', `Laut Voranmeldung erstattet dir das Finanzamt ${euro(-grossCents!)}. Das ist eine Einnahme, und als Ausgabe kann ich sie nicht buchen. Leg den Beleg bitte in Lexware als Einnahme an, Kategorie „${taxes.vat.category}“.`);
  else if (receipt.vatReturn && asUsual) ask('noRule', `Das ist deine ${positions[0]!.text}. Sie ist der Beleg für die Zahlung ans Finanzamt und gehört zu „${taxes.vat.category}“.${due ? ` Fällig ist sie am ${german(due)}.` : ''}`);
  else if (asUsual && odd.length === 0) ask('noRule', `Bisher steht ${supplier} immer unter „${usual}“.${alsoHere}`);
  // Bei manchen Belegen steht an der Position nur ein Betrag. Als Bezeichnung taugt er nicht.
  else if (!asUsual) for (const { text } of unruled) ask('noRule', /^\d[\d.,\s]*(?:€|[A-Z]{3})?$/.test(text) ? `Für diesen Beleg von ${supplier} gibt es noch keine Regel.` : `Für „${text}“ von ${supplier} gibt es noch keine Regel.`);

  const complete = grossCents !== undefined && positions.length > 0 && chosen.length === positions.length;
  const unfit = complete ? unfitForOwed(positions, chosen.map((c) => c.rule.category), taxFree) : undefined;
  if (unfit) ask('noTax', unfit);
  const shares = refund || taxedTwice || unfit || odd.length > 0 ? [] : complete ? split(chosen, grossCents) : asUsual ?? [];
  const contacts = new Set(chosen.map((c) => c.rule.contact));
  const contact = complete && contacts.size === 1 ? [...contacts][0] : undefined;
  if (complete) {
    const used = [...new Set(chosen.map((c) => c.rule))];
    const own = used.filter((r) => isPrivate(r.category)).length;
    if (own > 0 && own < used.length) ask('private', 'Der Beleg mischt private und betriebliche Posten.');
    if (contacts.size > 1) ask('contact', 'Die Regeln nennen für diesen Beleg verschiedene Kontakte.');
    // Den Vergleich mit dem, was Lexware erkannt hat, gibt es hier nicht. Deshalb bucht er eine Voranmeldung nie von selbst.
    if (receipt.vatReturn && !refund) ask('noRule', `Das ist deine ${positions[0]!.text}. Nach deiner Regel gehört sie zu „${used[0]!.category}“.${due ? ` Fällig ist sie am ${german(due)}.` : ''}`);
    for (const rule of used) {
      if (!rule.autonomous) ask('notAutonomous', `Die Regel „${rule.name}“ darf noch nicht selbstständig buchen.`);
    }
    // Je Kategorie verglichen: Der Jahresabschluss misst sich nicht an der monatlichen Buchführung.
    // Hat der Nutzer selbst eine Obergrenze gesetzt, hat er das Übliche schon festgelegt.
    for (const category of new Set(used.filter((r) => r.when.toCents === undefined).map((r) => r.category))) {
      // Eine Voranmeldung legt er immer vor, auch nach vielen Vergleichen. Nur ein ungewöhnlicher Betrag ist dann noch eine eigene Frage.
      checkAmount(category, grossCents, receipt.kind, sameSupplier, (reason, message) => { if (!receipt.vatReturn || reason !== 'fewComparisons') ask(reason, message); });
    }
  }

  return { action: questions.length === 0 && complete ? 'book' : 'ask', shares, ...(contact !== undefined ? { contact } : {}), ...(due ? { due } : {}), questions };
}

/** Essen, Getränke, Tabak, Süßes, Lesestoff und Lose, auch unter bekannten Namen. Wörter wie „Kaffeemaschine“, „Brötchentüten“ oder „Türriegel“ zählen nicht. */
const treatWords = [
  // Nur als eigenes Wort, denn am Ende anderer Wörter heißt es oft etwas anderes: „Kreis“, „Platine“.
  /cappuccino|espresso|latte|tee|eistee|cola|limo|eis|sekt|wein|energy[ -]?drinks?|red bull|snacks?|suessigkeiten|suesswaren|(?<!(?:rfid|nfc|speicher|transponder|schluessel)[ -])chips|erdnuesse|lakritz|pommes|lotto|rubbellose?|zeitschrift(?:en)?|zeitung(?:en)?|illustrierte/,
  /haribo|milka|snickers|twix|bounty(?![ -]+\p{L}*(?:papier|rollen?|tuecher))|kitkat|nutella|pringles|ritter sport|kinder riegel|marlboro|fanta|sprite(?![ -]?(?:grafik|sheet|animation|paket))|capri[ -]?sun/u,
  // Nicht an jedem Wortende, sonst gälten auch „Hamburger Straße“, „Freiburger“ und „Barbier“ als Essen und Trinken.
  /(?:(?:cheese|chicken|veggie|fisch|doppel|bacon)[ -]?)?burger|hamburger(?!\s+\p{L})|(?:(?:weiss|weizen|hefe|dunkel|export|stark|frei|flaschen|dosen|fass|malz|alt|lager|craft|radler)[ -]?)?bier/u,
  // Auch am Ende zusammengesetzter Wörter: „Vollmilchschokolade“, „Apfelschorle“, „Drehtabak“.
  /\p{L}*(?:schokolade|kaffee|limonade|schorle|tabak|zigaretten|kaugummis?|fruchtgummis?|gummibaerchen|bonbons?|pralinen?|kekse?|broetchen|croissants?|sandwich(?:es)?|breze[ln]?|pizza|bockwurst|currywurst)/u,
  /(?:schoko|muesli|protein|nuss)riegel/,
];
const treat = new RegExp(`(?<!\\p{L})(?:${treatWords.map((w) => w.source).join('|')})(?!\\p{L})`, 'u');
const isTreat = (text: string): boolean => treat.test(fold(text));
/** Hier sind solche Posten Ware, Bewirtung oder Lesestoff für den Betrieb. */
const treatsBelong = /waren|materialeinkauf|materialaufwand|bewirtung|verpflegung|fruehstueck|lebensmittel|zeitschrift|geschenk|personal|durchlaufend/;

/** Was ein Posten brutto kostet. */
export const grossOf = ({ netCents, taxPercent }: Position): number => Math.round((netCents * (100 + taxPercent)) / 100);

/** Ob Belegritter diesen Beleg nicht sicher lesen konnte. Dann hilft es, wenn ihn ein starkes Modell noch einmal abliest. */
export const poorlyRead = (receipt: Receipt, { questions, corrects }: Decision): boolean => !receipt.readBy && !receipt.told && corrects === undefined && questions.some((q) => ['incomplete', 'sum', 'mismatch'].includes(q.reason));

/** Was Lexware selbst auf dem Beleg erkannt hat. Der Betrag ist auch bei Gutschriften positiv. */
export interface Recognition { kind: Receipt['kind']; supplier?: string; date?: string; grossCents?: number }

/** Zwei unabhängige Texterkennungen haben denselben Beleg gelesen. Widersprechen sie sich, irrt sich eine. */
export function crossCheck(receipt: Receipt, other: Recognition): Question[] {
  // Auf einer Voranmeldung stehen viele Beträge, und sie ist keine Rechnung. Was Lexware darauf erkennt, sagt nichts.
  if (receipt.vatReturn) return [];
  const differences = [
    receipt.kind !== other.kind && 'ob es eine Rechnung oder eine Gutschrift ist',
    // Einen Beleg in Dollar liest Lexware, als wären es Euro.
    !receipt.foreign && receipt.grossCents !== undefined && other.grossCents !== undefined && Math.abs(receipt.grossCents) !== other.grossCents && `den Betrag (${euro(Math.abs(receipt.grossCents))} oder ${euro(other.grossCents)})`,
    receipt.date && other.date && receipt.date !== other.date && `das Datum (${german(receipt.date)} oder ${german(other.date)})`,
    receipt.supplier && other.supplier && !containsName(receipt.supplier, other.supplier) && !containsName(other.supplier, receipt.supplier) && `den Lieferanten („${receipt.supplier}“ oder „${other.supplier}“)`,
  ].filter(Boolean);
  return differences.length === 0 ? [] : [{ reason: 'mismatch', message: `Lexware und ich lesen verschieden: ${differences.join(', ')}.` }];
}

/** Einen Tag kennt sie nicht: Eine Bedingung mit `before` passt hier nie, denn sie gilt nur für Belege. */
export function fits(when: Condition, supplier: string, grossCents: number, positionText: string): boolean {
  const amount = Math.abs(grossCents);
  return when.before === undefined && (when.suppliers === undefined || when.suppliers.some((name) => containsName(supplier, name)))
    && amount >= (when.fromCents ?? 0)
    && amount <= (when.toCents ?? Infinity)
    && (when.words === undefined || when.words.some((w) => fold(positionText).includes(fold(w))));
}

/** Was nach dem Wort noch folgen darf: Beugung, und was den Posten nur als Betrag benennt wie bei „Telefongebühren“. */
const endings = /^(?:e|er|ern|en|n|s|es|(?:e?s|n|en)?(?:kosten|gebuehr|gebuehren|pauschale|entgelt|rechnung))$/;
/** Ob ein Posten gemeint ist, wenn der Nutzer das Wort sagt. Im Deutschen steht das Grundwort hinten: „Weizenmehl“ ist Mehl, ein „Mehlsilo“ nicht. */
export function fitsPosition({ words }: { words?: string[] | undefined }, text: string): boolean {
  const all = fold(text);
  return words === undefined || words.some((word) => {
    const wanted = fold(word);
    for (let at = all.indexOf(wanted); at >= 0; at = all.indexOf(wanted, at + 1)) {
      const rest = /^\p{L}*/u.exec(all.slice(at + wanted.length))![0];
      if (rest === '' || endings.test(rest)) return true;
    }
    return false;
  });
}

function mayFit(when: Condition, { supplier, date, grossCents, positions }: Receipt): boolean {
  const { suppliers, words, before, ...amount } = when;
  return (!before || !date || date < before) && (!suppliers || !supplier || fits({ suppliers }, supplier, 0, ''))
    && (grossCents === undefined || fits(amount, '', grossCents, ''))
    && (!words || positions.length === 0 || positions.some((p) => fits({ words }, '', 0, p.text)));
}

/** Die genauere Regel geht vor: „Steuerbüro ab 1.000 €“ schlägt „Steuerbüro“. */
export const weight = ({ when }: Pick<BookRule, 'when'>): number =>
  Number(when.suppliers !== undefined) + Number(when.words !== undefined) + Number(when.fromCents !== undefined || when.toCents !== undefined);
function mostSpecific(rules: BookRule[]): BookRule[] {
  const highest = Math.max(...rules.map(weight));
  return rules.filter((r) => weight(r) === highest);
}

/** Ohne eigene Umsatzsteuer auf dem Beleg: Der Empfänger führt sie ab. */
const taxOnRecipient = /§\s?13b|innergemeinschaftlich/i;
/** Die Steuer auf einen Beleg ohne Umsatzsteuer, die der Empfänger selbst schuldet. */
export const owedCents = (netCents: number, taxPercent: number): number => Math.round(netCents * taxPercent / 100);
/** Kategorien für Rechnungen ohne Umsatzsteuer, bei denen der Empfänger sie selbst ans Finanzamt meldet. Lexware rechnet sie aus dem Satz und will am Beleg den Steuerbetrag 0. */
export const owesTax = (category: string): boolean => /§\s?13b/i.test(category);
/** § 15 Abs. 1 Nr. 4 UStG. Dass es meist nichts kostet, steht vorn: Sonst liest sich der Betrag wie eine Nachzahlung. */
const owedByMost = (netCents?: number): string => `Meist kostet dich das nichts: In der Voranmeldung gibst du ${netCents === undefined ? 'sie' : `${euro(owedCents(netCents, owedPercent))} (${owedPercent} %)`} an und ziehst denselben Betrag gleich wieder ab. Das rechnet Lexware für dich, sobald der Beleg in einer Kategorie mit „§ 13b“ im Namen steht.`;
const owedByTaxFree = 'Das gilt auch, wenn du selbst keine Umsatzsteuer berechnest, etwa als Kleinunternehmer: Du meldest sie dem Finanzamt direkt bei ELSTER und bekommst sie nicht zurück. Eine Kategorie mit „§13b“ hilft dir dabei in Lexware nicht.';
/** Der Satz, den Lexware bei diesen Kategorien vorbelegt. */
const owedPercent = 19;
const onlyUntaxed = (category: string, { taxPercent }: Position) => `Auf dem Beleg sind ${taxPercent} % Umsatzsteuer berechnet. „${category}“ gilt nur für Rechnungen ohne Umsatzsteuer.`;
/** Warum ein Beleg so nicht auf eine Kategorie passt, bei der der Empfänger die Umsatzsteuer schuldet. Lexware teilt ihn dafür auch nicht auf. */
export function unfitForOwed(positions: Position[], categories: string[], taxFree = false): string | undefined {
  const owed = categories.find(owesTax), untaxed = owed ?? categories.find((c) => taxOnRecipient.test(c)), taxed = positions.find((p) => p.taxPercent !== 0);
  if (untaxed === undefined) return undefined;
  if (owed === undefined) return taxed && onlyUntaxed(untaxed, taxed);
  if (taxFree) return `„${owed}“ passt nicht zu deinem Betrieb: Du berechnest keine Umsatzsteuer, und dann erstellt Lexware keine Voranmeldung. Die Umsatzsteuer meldest du direkt bei ELSTER.`;
  if (taxed) return onlyUntaxed(owed, taxed);
  return new Set(categories.map(plain)).size > 1 ? `„${owed}“ gilt in Lexware nur für den ganzen Beleg.` : undefined;
}

/** Die Position, die Umsatzsteuer berechnet, obwohl der Empfänger sie schuldet. So darf der Beleg nicht gebucht werden, sonst zöge der Nutzer Vorsteuer ab, die ihm nicht zusteht. */
export const chargesDespite = ({ taxOnMe, positions }: Pick<Receipt, 'taxOnMe' | 'positions'>): Position | undefined => (taxOnMe ? positions.find((p) => p.taxPercent !== 0) : undefined);

/** Worunter dieser Lieferant bisher ausnahmslos stand. Weicht der Betrag weit ab, ist es wohl etwas anderes: Dann lieber kein Vorschlag, der sich mit einem Klick falsch buchen lässt. */
function usualCategory({ grossCents, kind, positions }: Receipt, sameSupplier: Booked[], ask: (reason: Reason, message: string) => void): string | undefined {
  const earlier = sameSupplier.filter((b) => b.kind === 'invoice' && b.categories.length > 0), category = earlier[0]?.categories[0];
  if (grossCents === undefined || category === undefined || isPrivate(category) || earlier.some((b) => b.categories.length > 1 || plain(b.categories[0]!) !== plain(category))) return undefined;
  if (taxOnRecipient.test(category) && positions.some((p) => p.taxPercent !== 0)) return undefined;
  let unusual = false;
  checkAmount(category, grossCents, kind, earlier, (reason, message) => {
    if (reason !== 'amount') return;
    unusual = true;
    ask(reason, `${message} Bisher ging es dabei um „${category}“.`);
  });
  return unusual ? undefined : category;
}

/** Steht auch in der Frage, die viele Belege zusammenfasst: Bestätigt wird nur, was der Nutzer gelesen hat. */
export const onlyCompanyCar = 'Tanken zählt nur beim Auto des Betriebs als Ausgabe. Mit 0,30 € je Kilometer ist es schon abgegolten.';

function checkAmount(category: string, grossCents: number, kind: Receipt['kind'], sameSupplier: Booked[], ask: (reason: Reason, message: string) => void): void {
  const amounts = sameSupplier
    .filter((b) => b.kind === 'invoice' && b.grossCents !== undefined && b.categories.some((c) => plain(c) === plain(category)))
    .map((b) => b.grossCents!);
  if (amounts.length < minComparisons) {
    ask('fewComparisons', `Zu wenig Vergleich: Beim Lesen dieses Belegs kannte ich ${amounts.length === 0 ? 'noch keine Rechnung' : `erst ${count(amounts.length, 'Rechnung', 'Rechnungen')}`} dieses Lieferanten als ${category}. Ab ${minComparisons} vergleiche ich selbst.${amounts.length === 0 && category.startsWith('Kraftstoff') ? ` ${onlyCompanyCar}` : ''}`);
    return;
  }
  const lowest = Math.min(...amounts);
  const highest = Math.max(...amounts);
  const usual = lowest === highest ? euro(lowest) : `${euro(lowest)} bis ${euro(highest)}`;
  if (kind === 'creditNote') {
    if (-grossCents > highest) ask('amount', `Die Gutschrift über ${euro(-grossCents)} ist höher als jede Rechnung bisher (${usual}).`);
  } else if (grossCents > highest * 2 || grossCents < lowest / 2) {
    ask('amount', `${euro(grossCents)} ist ungewöhnlich${grossCents < lowest ? ' wenig' : ''}, üblich sind ${usual}.`);
  }
}

/** Der ganze Beleg unter den Kategorien, die der Nutzer nennt, eine für alles oder je Posten eine. Die Steuer steht auf dem Beleg. Fehlt dort etwas oder passt die Summe nicht, lässt sich das nicht sagen. */
export function sharesAs({ grossCents, positions }: Receipt, category: string | ((index: number) => string)): Share[] | undefined {
  if (grossCents === undefined || positions.length === 0 || positions.some((p) => !germanTaxes.includes(p.taxPercent))) return undefined;
  const shares = split(positions.map((position, i) => ({ position, rule: { name: 'Von dir genannt', category: typeof category === 'string' ? category : category(i) } })), grossCents);
  return shares.reduce((sum, s) => sum + s.grossCents, 0) === grossCents ? shares : undefined;
}

/** Die Anteile ergeben zusammen genau den Betrag des Belegs; Rundungscents trägt der größte Anteil. Für Privates gibt es keine Vorsteuer, dort zählt der volle Betrag ohne Steuersatz. Nach § 13b steht der Satz da, aber keine Steuer. */
function split(chosen: { position: Position; rule: Pick<BookRule, 'name' | 'category'> }[], grossCents: number): Share[] {
  const groups = new Map<string, { share: Share; exact: number }>();
  for (const { position, rule } of chosen) {
    const owed = owesTax(rule.category), taxPercent = isPrivate(rule.category) ? 0 : owed ? owedPercent : position.taxPercent, key = `${taxPercent}|${plain(rule.category)}`;
    const group = groups.get(key) ?? { share: { category: rule.category, taxPercent, grossCents: 0, ...(owed ? { taxCents: 0 } : {}), rule: rule.name }, exact: 0 };
    if (rule.name !== group.share.rule && !group.share.also?.includes(rule.name)) group.share.also = [...group.share.also ?? [], rule.name];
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
