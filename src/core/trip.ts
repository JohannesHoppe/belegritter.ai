import { german } from './day.ts';
import { euro } from './decide.ts';
import { daysIn } from './period.ts';

/** Eine betriebliche Fahrt mit dem privaten Auto, so wie sie auf dem Eigenbeleg steht. */
export interface Trip { /** Alle gefahrenen Kilometer, hin und zurück. */ km: number; /** JJJJ-MM-TT */ date: string; route: string; /** Leer, wenn der Nutzer es nicht mehr weiß. */ hours: string; why: string; /** Zur Ausgabe gehört bei der Einnahmenüberschussrechnung eine gleich hohe Privateinlage. */ deposit: boolean }
export type TripFacts = Partial<Trip>;
export type Missing = 'km' | 'date' | 'route' | 'hours' | 'why';

/** So viel darf je gefahrenem Kilometer angesetzt werden. */
export const centsPerKm = 30;
export const tripCents = ({ km }: Pick<Trip, 'km'>) => km * centsPerKm;
export const tripCategory = 'Kosten betriebl. Nutzung Fahrzeuge im Privatvermögen';
export const depositCategory = 'Privateinlagen';
export const tripNumber = (date: string, n: number) => `FAHRT-${date}${n > 1 ? `-${n}` : ''}`;
export const depositNumber = (number: string) => `${number}-E`;
/** Die Einlage zu einer Fahrt ist ein Einnahmenbeleg, aber keine Einnahme. */
export const isTripDeposit = (number?: string): boolean => /^FAHRT-\d{4}-\d\d-\d\d(?:-\d+)?-E$/.test(number ?? '');

const distance = /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\s*(?:km|kilometern?)(?![\p{L}/])/giu;
const driving = /(?<!\p{L})(?:hin|zurück)?(?:ge)?fahr|(?<!\p{L})fuhr|fahrt|unterwegs|(?<!\p{L})(?:auto|pkw)(?!\p{L})/iu;
/** „Zeig mir die Fahrt über 80 km“ trägt nichts ein. */
const otherWish = /^\s*(?:bitte )?(?:zeig|such|find|öffne|lösch|merk|notier|regel|lade|erinner|mahn|verschick|schick|schreib|stell|stornier|ruf|prüf|exportier|bereite|vergleich|hol)|(?<!\p{L})regel(?!\p{L})|\?\s*$/iu;

/** Das entscheidet der Code: Kilometer und eine Fahrt im selben Satz meinen immer dasselbe. */
export const meansTrip = (text: string): boolean => text.match(distance) !== null && driving.test(text) && !otherWish.test(text);
/** Ob der Nutzer damit auf eine Rückfrage zur Fahrt antwortet und nicht von etwas anderem spricht. */
export const answersTrip = (text: string): boolean => text.length <= 200 && !otherWish.test(text) && !/^\s*(?:nein|vergiss|abbrechen|lass|egal|stopp?|danke|hilfe)(?!\p{L})/iu.test(text) || /^\s*(?:egal|nein)?,?\s*(?:das )?weiß ich nicht/iu.test(text);

const commute = /arbeitsweg|(?<!\p{L})(?<!zurück )(?:zur arbeit|ins büro|in (?:mein|unser)e?n? (?:büro|laden|werkstatt|geschäft|praxis|atelier)|in (?:den laden|die firma|den betrieb|die werkstatt))(?!\p{L})/iu;
const companyCar = /(?<!\p{L})(?:firmen|dienst|geschäfts)(?:wagen|auto|fahrzeug)|betriebsfahrzeug/iu;
const otherVehicle = /(?<!\p{L})(?:motorrad|motorroller|roller|moped|mofa|fahrrad|e-?bike|pedelec|taxi|mietwagen|mit (?:der|dem) (?:bahn|zug|bus))(?!\p{L})/iu;

/** Warum das keine Fahrt ist, die so gebucht werden darf. */
export const noTrip = {
  companyCar: 'Gehört das Auto zum Betrieb, gibt es dafür keine Kilometerpauschale. Seine Kosten buchst du mit den Belegen, etwa fürs Tanken und die Werkstatt.',
  otherVehicle: 'Die 0,30 € je Kilometer gelten für Fahrten mit deinem eigenen Auto. Für Bahn, Bus, Taxi und Mietwagen nimm bitte den Beleg, bei anderen Fahrzeugen frag deine Steuerberatung.',
  commute: 'Der Weg von der Wohnung zu deinem eigenen Büro, Laden oder deiner Werkstatt kommt erst einmal im Jahr in den Jahresabschluss, mit einer anderen Pauschale. Ich buche hier nur Fahrten zu Kunden, Lieferanten und anderen Terminen.',
} as const;
/** Einer dieser Gründe, wenn der Satz des Nutzers danach klingt. */
export function notThisTrip(text: string): string | undefined {
  return companyCar.test(text) ? noTrip.companyCar : otherVehicle.test(text) ? noTrip.otherVehicle : commute.test(text) ? noTrip.commute : undefined;
}

/** „40 km hin und 40 km zurück“ sind 80, „40 km je Strecke“ auch. */
function kmIn(text: string, loose: boolean): number | undefined {
  const all = [...text.matchAll(distance)], said = all.length > 0 || !loose ? all : [...text.matchAll(/(?<![\d.,])(\d+)(?:,(\d+))?(?![\d.,])/g)];
  if (said.length === 0) return undefined;
  const total = said.reduce((sum, m) => sum + Number(`${m[1]!.replaceAll('.', '')}.${m[2] ?? 0}`), 0);
  const both = said.length === 1 && /(?<!\p{L})(?:einfache?n?r?|je|pro|jede) (?:strecke|weg|richtung|fahrt)|einfach(?!\p{L})|(?<!\p{L})jeweils/iu.test(text);
  // Es zählen nur volle Kilometer.
  return Math.floor(both ? total * 2 : total) || undefined;
}

function hoursIn(text: string, loose: boolean): string | undefined {
  const m = /(?<![\d.,])(\d{1,2})(?:[:.](\d{2}))?(?:\s*uhr)?\s*(?:bis|-|–|und)\s*(?:um |gegen |ca\. )?(\d{1,2})(?:[:.](\d{2}))?(\s*uhr)?(?![\d.,]*\d|\s*(?:km|kilo))/iu.exec(text);
  if (!m || !(loose || m[5]) || Number(m[1]) > 23 || Number(m[3]) > 24 || Number(m[2] ?? 0) > 59 || Number(m[4] ?? 0) > 59) return undefined;
  return `${Number(m[1])}:${m[2] ?? '00'} bis ${Number(m[3])}:${m[4] ?? '00'} Uhr`;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').replace(/^[\s,;:.]+|[\s,;:.!]+$/g, '');
const placeEnd = String.raw`(?=\s*(?:[,;!]|\.(?:\s|$)|$)|\s+(?:gefahren|gewesen|unterwegs|und zurück|hin und zurück|wegen|weil|gestern|vorgestern|heute|am \d|(?:von )?\d+(?:[:.]\d\d)?\s*(?:uhr|bis|km|kilo)))`;
function routeIn(text: string, loose: boolean): string | undefined {
  const to = String.raw`(?:nach|zu|zum|zur|bis|in|ins)`, place = String.raw`(?!\d)\S.{0,60}?`;
  const m = new RegExp(String.raw`(?<!\p{L})vo[nm]\s+${place}\s+${to}\s+${place}${placeEnd}`, 'iu').exec(text) ?? (loose ? new RegExp(String.raw`^\s*${place}\s+(?:nach|zu|zum|zur|bis|-|–)\s+${place}${placeEnd}`, 'iu').exec(text) : null);
  if (!m) return undefined;
  return `${tidy(m[0])}${/(?<!\p{L})zurück(?!\p{L})/iu.test(text) ? ' und zurück' : ''}`;
}
const whyIn = (text: string): string | undefined => tidy(/(?<!\p{L})(?:wegen|anlass(?: war)?:?|grund(?: war)?:?|zweck:?)\s+(.{3,})$/isu.exec(text)?.[1] ?? '') || undefined;

/** Ergänzt, was im Satz steht. `asked` sagt, wonach zuletzt gefragt war: Dann genügt die knappe Antwort. */
export function addFacts(known: TripFacts, text: string, today: string, asked?: Missing): TripFacts {
  const days = daysIn(text, today), one = days && days.from === days.to ? days.from : undefined;
  const unknown = /weiß|keine ahnung|nicht mehr|egal/iu.test(text);
  const found: { [K in keyof Trip]: Trip[K] | undefined } = {
    km: known.km ?? kmIn(text, asked === 'km'),
    // Ohne Angabe ist heute gemeint, das Datum steht in der Frage. Bei „letzte Woche“ fragt er nach.
    date: known.date ?? one ?? (days || asked === 'date' ? undefined : today),
    route: known.route ?? routeIn(text, asked === 'route'),
    hours: known.hours ?? hoursIn(text, asked === 'hours') ?? (asked === 'hours' && unknown ? '' : undefined),
    why: known.why ?? whyIn(text) ?? (asked === 'why' ? tidy(text).slice(0, 120) || undefined : undefined),
    deposit: /ohne (?:privat)?einlage/iu.test(text) ? false : known.deposit,
  };
  return Object.fromEntries(Object.entries(found).filter(([, value]) => value !== undefined)) as TripFacts;
}

export const missingIn = (facts: TripFacts): Missing | undefined => (['km', 'date', 'route', 'hours', 'why'] as const).find((k) => facts[k] === undefined);
export const askFor: Record<Missing, string> = {
  km: 'Wie viele Kilometer bist du gefahren, hin und zurück zusammen?',
  date: 'An welchem Tag war die Fahrt? Trag bitte jede Fahrt einzeln ein.',
  route: 'Von wo nach wo bist du gefahren? Etwa: vom Büro zur Schmiede Amboss in Grabenstadt.',
  hours: 'Von wann bis wann warst du unterwegs? Etwa: 8 bis 10:30 Uhr. Weißt du es nicht mehr, sag es einfach.',
  why: 'Was war der Anlass? Etwa: Aufmaß beim Kunden.',
};

/** Steht in Lexware als Beschreibung am Beleg, höchstens 255 Zeichen. Daran erkennt Belegritter dieselbe Fahrt wieder. */
export const describeTrip = ({ km, route, hours, why }: Trip): string => `Fahrt ${route}, ${km} km${hours ? `, ${hours}` : ''}. Anlass: ${why}`.slice(0, 255).trim();

/** Der Eigenbeleg, Zeile für Zeile. */
export const tripPaper = (trip: Trip, number: string, company: string, today: string): string[] => [
  company, '', 'Eigenbeleg: Fahrt mit dem privaten Auto', '', `Belegnummer: ${number}`, `Datum der Fahrt: ${german(trip.date)}`, `Uhrzeit: ${trip.hours || 'nicht notiert'}`, `Strecke: ${trip.route}`, `Anlass: ${trip.why}`, '',
  `Gefahrene Kilometer: ${trip.km}`, `Kilometerpauschale: ${euro(centsPerKm)} je Kilometer`, `Betrag: ${trip.km} × ${euro(centsPerKm)} = ${euro(tripCents(trip))}`, '', `Ausgestellt am ${german(today)}`,
];
