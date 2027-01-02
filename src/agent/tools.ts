import { filingDays, taxDays } from '../core/filingDay.ts';
import { z } from 'zod';
import type { Filer } from '../core/taxPlan.ts';
import { proposalNames, proposals, type Proposal } from '../core/muted.ts';
import type { ItemsWish, NamedItemsWish } from '../core/applyItems.ts';
import type { Position } from '../core/changeItems.ts';
import { calculate } from '../core/calculate.ts';
import type { ContactFacts } from '../core/contactFacts.ts';
import { german } from '../core/day.ts';
import { cents, euro, type Told } from '../core/decide.ts';
import { given, type Order, type OrderName, type Which } from '../core/orders.ts';
import { openPeriod, shiftDay } from '../core/period.ts';
import { usualDays } from '../core/reminder.ts';
import { plain } from '../core/rules.ts';
import { paymentTerms, performed, type Discount } from '../core/salesDraft.ts';
import { firstAfter } from '../core/standing.ts';
import { isTaxNumber } from '../core/transfer.ts';
import { noMeals } from '../core/mealAllowance.ts';
import { noTrip } from '../core/trip.ts';
import { guestTaxesFor, guestTaxOverview } from '../knowledge/guestTaxes.ts';
import { searchTopics } from '../knowledge/search.ts';
import { topics } from '../knowledge/topics.ts';
import type { FollowUp } from '../storage/followUpStore.ts';
import { day } from './fields.ts';
import { ruleFields, ruleFrom } from './ruleTool.ts';

/** Was bisher gesagt wurde, das Neueste zuletzt. */
/** `ritter`: die Worte des Modells. `program`: was der Code schrieb. Das Modell muss beides unterscheiden, sonst hält es fremde Meldungen für eigene unbelegte Behauptungen und nimmt sie zurück. */
export type Said = { by: 'user' | 'ritter' | 'program'; text: string }[];
/** Warum ein Auftrag so nicht geht: Nichts passt, mehreres passt, oder eine Angabe fehlt. */
export type Lacks = 'none' | 'several' | 'missing' | 'practice';
/** Was ein Auftrag im Gespräch gezeigt hat. */
export interface Shown { /** Die Nachricht im Gespräch. Fehlt, wenn der Nutzer nichts gesehen hat. */ id?: number; text: string; items?: string[]; /** Die Frage wartet auf ein Ja des Nutzers. */ waiting: boolean; /** Das hat nur der Assistent erfahren, nicht der Nutzer. */ failed?: true; /** Der Fehler steht nach einem Ja schon im Wortlaut im Gespräch. */ told?: true; /** Eine Auskunft, die er nur für sich geholt hat. */ unseen?: true; /** Auch das hat nur der Assistent erfahren. */ lacks?: Lacks; /** Das Ergebnis kommt später. */ later?: true }
/** Etwas, das läuft, ansteht oder auf ein Ja wartet. */
export interface OpenWork { id: string; text: string; state: string }
/** Ein Beleg, bei dem sich Belegritter nicht sicher ist. */
export interface OpenDoubt { id: number; supplier: string; number?: string; date?: string; grossCents?: number; foreign?: string; debit?: { date: string; cents: number }; doubts: string[]; positions?: { text: string; grossCents: number; taxPercent: number }[]; remarks?: string[]; proposal?: { category: string; grossCents: number; taxPercent: number }[]; needsMeal?: true; asUsual?: true; poor?: true; maySend?: true }
/** Ein Entwurf, den der Assistent ändern kann. */
export interface OpenDraft { id: string; kind: 'invoice' | 'quotation'; version: number; customer: string; net: boolean; /** Der Entwurf weist keine Umsatzsteuer aus. */ vatfree?: true; grossCents: number; items: Position[]; discount: Discount; service?: { from: string; to?: string }; introduction?: string; remark?: string; /** Einzelheiten je Position, in derselben Reihenfolge. */ descriptions?: (string | undefined)[]; /** Zeilen ohne Preis. */ texts?: string[]; /** Bis wann zu zahlen ist, in Lexwares Worten. */ terms?: string }

/** Womit die Werkzeuge arbeiten. */
export interface Reach {
  today: string;
  /** Führt einen Auftrag aus. Was etwas ändert, fragt vorher den Nutzer. `title` steht im Gespräch, falls er warten muss. `unheard` sind Angaben, die sich das Modell selbst dazugedacht hat. */
  run: (order: Order, title: string, unheard?: string[]) => Promise<Shown[]>;
  /** Was er auf Wunsch des Nutzers nicht mehr von sich aus vorschlägt. */
  mutes?: { list: () => Proposal[]; set: (what: Proposal, off: boolean) => void };
  /** Merkt sich, wer die Umsatzsteuer-Voranmeldung abgibt. */
  setFiler?: (filer: Filer, handoverDay?: number) => void;
  /** Der Belegritter meldet sich von selbst, der Nutzer hat nichts gesagt. */
  unasked?: boolean;
  /** Im Übungsbetrieb ist alles erfunden, und manches fehlt. */
  practice?: boolean;
  /** Was der Assistent über diesen Betrieb wissen muss, in ganzen Sätzen. */
  business?: string;
  /** Was der Nutzer selbst über seinen Betrieb geschrieben hat. */
  about?: string;
  /** Der letzte Satz des Nutzers. */
  said: () => string;
  /** Die Entwürfe an einen Kunden, ohne Namen alle. `more` sind die, die nicht dabei sind. */
  drafts: (customer: string) => Promise<{ drafts: OpenDraft[]; more: number }>;
  categories: () => Promise<string[]>;
  /** Was in den Zahlen dieses Jahres nach einem bekannten Fallstrick aussieht. */
  pitfalls: () => Promise<{ topic: string; text: string }[]>;
  /** Erfährt die Ergebnisse einer Suche im Wissen, falls die Antwort ihre Quelle vergisst. */
  found?: (topics: readonly string[]) => void;
  search: (words: string) => Said;
  /** Alle Regeln, die gelten, die neuesten zuerst. */
  rules: () => { text: string; meaning: string; autonomous?: boolean }[];
  questions: {
    list: () => OpenDoubt[] | Promise<OpenDoubt[]>;
    /** Ungebuchte Belege, die der Nutzer selbst machen will. */
    left: () => { question: number; supplier: string; number?: string; grossCents?: number; foreign?: string; reason: string }[];
    /** Zeigt, wie der Beleg gebucht würde, und fragt. Ohne Kategorie gilt der Vorschlag. */
    book: (id: number, answer: { category?: string; parts?: { position: number; category: string }[]; meal?: { occasion: string; guests: string }; separate?: true }) => Promise<Shown[]>;
    /** Legt alle zusammen vor, bei denen nur eine Regel fehlt. */
    bookUsual: () => Promise<Shown[]>;
    /** Der Nutzer kümmert sich selbst darum, oder mit `finished` ist nichts mehr zu tun. Zurück kommt, wie viele noch offen sind. */
    leave: (ids: number[], finished: boolean) => Promise<{ shown: Shown[]; /** Fehlt, solange es noch nicht dran war. */ open?: number }>;
    askAgain: (id: number) => number;
    /** Stellt den Beleg neben die nächste Antwort. */
    show: (id: number) => void;
    /** Übernimmt, was der Nutzer von einem unlesbaren Beleg abliest, und legt die Buchung vor. */
    tell: (id: number, told: Told, category?: string, /** Angaben, die sich das Modell selbst dazugedacht hat. */ unheard?: string[]) => Promise<Shown[]>;
    /** Fragt den Nutzer, ob die Datei dieses Belegs an den KI-Anbieter darf. */
    send: (id: number) => Promise<Shown[]>;
  };
  /** Was im Hintergrund fertig wurde und noch nicht abgeholt ist. */
  results: () => Shown[];
  works: { list: () => OpenWork[]; withdraw: (id: string) => string; /** Gibt ein Ja des Nutzers weiter, dem er noch etwas anfügte. Der Code prüft, ob es eines ist. */ accept: (id: string) => Promise<Shown[]>; /** Nach einem Halt: weitermachen oder alles Unterbrochene und Anstehende verwerfen. */ goOn: (discard: boolean) => string };
  /** Die Schritte eines mehrteiligen Auftrags. Zurück kommt, was davon offen ist. */
  plan: { keep: (steps: string[]) => string[]; finish: (step: number) => string[] };
  followUps: { list: () => FollowUp[]; add: (day: string, text: string) => void; remove: (id: number) => boolean };
}

/** `antwortet`: ändert nichts, der Nutzer sieht nichts. `zeigt`: der Nutzer sieht das Ergebnis. `fragt`: zeigt, was geschähe, und wartet auf ein Ja. `merkt`: hält etwas auf diesem Rechner fest. */
export type Effect = 'antwortet' | 'zeigt' | 'fragt' | 'merkt';
/** Was ein Werkzeug zurückgibt: gezeigte Nachrichten oder Daten nur für das Modell. */
export type Result = { shown: Shown[]; data?: object } | { data: object };
export interface Tool { effect: Effect; description: string; fields: z.ZodObject; /** Trifft Kunden oder fertige Rechnungen. Die KI führt an, womit der Nutzer es verlangt hat, oder begründet ihren Vorschlag. */ justified?: true; /** Was sich daraus als Vorschlag anbietet: das Werkzeug dafür und ein Satz für die KI. Er steht am Ergebnis, denn dort hält sie sich am besten daran. */ next?: { tool: string; say: string }[]; /** Ein Fehler geht als Satz an das Modell zurück. */ run: (input: unknown, reach: Reach) => Promise<Result> }

function define<F extends z.ZodObject>(effect: Effect, description: string, fields: F, run: (input: z.infer<F>, reach: Reach) => Result | Promise<Result>): Tool {
  return { effect, description, fields, run: async (input, reach) => run(fields.parse(input), reach) };
}
/** Ein Werkzeug, das genau einen Auftrag erteilt. */
type Bare = { [K in OrderName]: Omit<Extract<Order, { command: K }>, 'said'> }[OrderName];
function orders<F extends z.ZodObject>(effect: 'zeigt' | 'fragt', title: string, description: string, fields: F, toOrder: (input: z.infer<F>, reach: Reach) => Bare | Promise<Bare>): Tool {
  return define(effect, description, fields, async (input, reach) => {
    const order = { ...await toOrder(input, reach), said: reach.said(), ...('nurNachsehen' in input && input.nurNachsehen === true ? { unseen: true } : {}) } as Order, name = 'name' in order ? order.name : undefined;
    return { shown: await reach.run(order, name ? `${title}: ${name}` : title) };
  });
}

const filled = (text: string) => text.trim() || undefined;
const yes = (is: boolean) => (is ? true as const : undefined);
/** Leere Felder heißen „egal“. `null` und leerer Text statt weggelassener Felder, weil manche Anbieter jedes Feld verlangen. */
const name = z.string().describe('Name, wie er in Lexware steht. Leer: egal');
const nummer = z.string().describe('Belegnummer, etwa RE-1007. Leer: egal');
const tag = day.nullable().describe('null: egal');
/** Ohne führende Null ließe sich die Uhrzeit nicht vergleichen. */
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable();
const betrag = z.number().nullable().describe('In Euro. null: egal');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), monthOrEmpty = z.string().regex(/^(\d{4}-(0[1-9]|1[0-2]))?$/);
const zeitraum = { vonMonat: monthOrEmpty.describe('JJJJ-MM. Leer: letzter Monat'), bisMonat: monthOrEmpty.describe('JJJJ-MM, einschließlich. Leer: nur vonMonat') };
const prozent = z.number().min(0).lt(100);

function periodOf({ vonMonat, bisMonat }: { vonMonat: string; bisMonat: string }) {
  const from = vonMonat || bisMonat, to = bisMonat || vonMonat;
  if (from > to) throw new Error('Der Zeitraum endet vor seinem Anfang.');
  return given({ period: from ? { from, to } : undefined });
}
/** Abbuchungen stehen mit Minus da, gesucht wird überall ohne Vorzeichen. */
const which = (f: { name?: string; nummer?: string; tag?: string | null; betrag?: number | null }): Which => given({ name: filled(f.name ?? ''), number: filled(f.nummer ?? ''), day: f.tag ?? undefined, cents: f.betrag === null || f.betrag === undefined ? undefined : [Math.abs(cents(f.betrag))] });

const oeffnen = z.boolean().describe('Nur ja, wenn der Nutzer den Beleg oder Umsatz selbst sehen will. Nein, wenn du nur etwas nachsiehst: Sonst springt ihm mitten im Gespräch ein Fenster auf');
const nurNachsehen = z.boolean().describe('true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen');

const anschrift = {
  email: z.string().describe('Sonst leer'), telefon: z.string().describe('Sonst leer'), mobil: z.boolean().describe('Ob es eine Handynummer ist'),
  strasse: z.string().describe('Mit Hausnummer. Straße, Postleitzahl und Ort nur zusammen, sonst leer'), plz: z.string(), ort: z.string(),
  webseite: z.string().describe('Nur wenn die Anschrift aus dem Impressum dieser Seite kommen soll, sonst leer'),
};
function factsOf(f: { [K in keyof typeof anschrift]: z.infer<(typeof anschrift)[K]> }): { facts: ContactFacts; site?: string } {
  const parts = [f.strasse, f.plz, f.ort].map((p) => p.trim());
  if (parts.some(Boolean) && !(parts.every(Boolean) && /^\d{5}$/.test(parts[1]!))) throw new Error('Zu einer Anschrift gehören Straße, fünfstellige Postleitzahl und Ort.');
  if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) throw new Error('Das ist keine E-Mail-Adresse.');
  return { facts: given({ email: filled(f.email), phone: f.telefon.trim() ? { number: f.telefon.trim(), mobile: f.mobil } : undefined, address: parts[0] ? { street: parts[0], zip: parts[1]!, city: parts[2]! } : undefined }), ...given({ site: filled(f.webseite) }) };
}

const einheit = z.string().describe('In der Einzahl, etwa Tag, Stunde, km, pauschal');
const neu = z.array(z.object({ bezeichnung: z.string(), menge: z.number().positive(), einheit, preisJeEinheit: z.number().positive().describe('In Euro'), steuerProzent: z.number().nullable().describe('0, 7 oder 19, auch anders als die übrigen Positionen. 0 nur, wenn der Nutzer sagt, dass keine Umsatzsteuer darauf kommt. null: wie die anderen Positionen') })).describe('Zusätzliche Positionen');
const anders = { menge: z.number().positive().nullable(), preisJeEinheit: z.number().positive().nullable().describe('In Euro'), rabattProzent: prozent.nullable() };
const ziel = {
  zahlungsziel: z.int().min(0).max(365).nullable().describe('Tage bis zur Zahlung, 0 heißt sofort fällig. null: wie in Lexware eingestellt'),
  skonto: z.object({ prozent: z.number(), tage: z.int().describe('So lange gilt der Abzug') }).nullable().describe('Nur wenn der Nutzer Skonto will. Dann braucht es auch das Zahlungsziel'),
};
const termsOf = (f: { zahlungsziel: number | null; skonto: { prozent: number; tage: number } | null }) => paymentTerms(f.zahlungsziel ?? undefined, f.skonto ? { percent: f.skonto.prozent, days: f.skonto.tage } : undefined);
const leistung = {
  leistungstag: day.nullable().describe('Nur bei Rechnungen: Tag der Lieferung oder Leistung, bei mehreren der erste. null: heute. Nennt der Nutzer mehrere Termine ohne Tage, frag erst nach dem ersten und dem letzten'),
  leistungsende: day.nullable().describe('Der letzte Tag, wenn die Leistung an mehreren Tagen oder über einen Zeitraum lief. null: ein einziger Tag'),
};
const gesamtrabatt = z.object({ art: z.enum(['bleibt', 'keiner', 'prozent', 'euro']), wert: z.number().describe('Bei prozent und euro, sonst 0') });
const anderes = z.array(z.object({ bezeichnung: z.string().describe('Ein Wort daraus genügt, etwa „Workshop“'), ...anders })).describe('Alles, was der Nutzer anders will als in der Vorlage, etwa „mit 3 Tagen Workshop“ als Menge 3. Die Vorlage musst du dafür nicht kennen. Was null ist, bleibt');
const streichen = z.array(z.string()).describe('Bezeichnungen der Positionen, die wegfallen');
const tageskasse = z.object({
  mit7Prozent: z.number().nonnegative(), mit19Prozent: z.number().nonnegative(), ohneSteuersatz: z.number().nonnegative().describe('Nur bei Betrieben, die keine Umsatzsteuer ausweisen'),
  trinkgeldMitarbeiter: z.number().nonnegative().describe('Nur Trinkgeld, das Angestellte bekommen, bei Karte nur, wenn die Kasse es einzelnen zuordnet. Trinkgeld für den Nutzer selbst gehört zu den Einnahmen. Sonst 0'),
}).describe('Brutto in Euro, sonst 0');
const bewirtung = { anlass: z.string().max(80).describe('Nur bei einem Geschäftsessen, in den Worten des Nutzers, sonst leer'), teilnehmer: z.string().max(150).describe('Nur bei einem Geschäftsessen: alle, auch der Nutzer, sonst leer') };
const mealOf = ({ anlass, teilnehmer }: { anlass: string; teilnehmer: string }) => (filled(anlass) && filled(teilnehmer) ? { meal: { occasion: anlass.trim(), guests: teilnehmer.trim() } } : {});
/** Gerundet und mit der Menge malgenommen, käme eine falsche Rechnung heraus. */
function unitPrice(amount: number): number {
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) throw new Error(`${String(amount).replace('.', ',')} € je Einheit geht nicht auf ganze Cent auf. Nimm eine größere Einheit, etwa „100 Wörter“ zu 8,50 € statt „Wort“ zu 0,085 €, und teile die Menge entsprechend.`);
  return cents(amount);
}
const nowOf = (a: { menge: number | null; preisJeEinheit: number | null; rabattProzent: number | null }) => given({ quantity: a.menge ?? undefined, unitCents: a.preisJeEinheit === null ? undefined : unitPrice(a.preisJeEinheit), discountPercent: a.rabattProzent ?? undefined });
const addedOf = (all: z.infer<typeof neu>): ItemsWish['add'] => all.map((p) => ({ name: p.bezeichnung, quantity: p.menge, unit: p.einheit, unitCents: unitPrice(p.preisJeEinheit), ...given({ taxPercent: p.steuerProzent ?? undefined }) }));
function discountOf({ art, wert }: z.infer<typeof gesamtrabatt>): { discount?: Discount } {
  if (art === 'bleibt') return {};
  if (art === 'keiner') return { discount: { cents: 0 } };
  if (!(wert > 0)) throw new Error('Beim Gesamtrabatt fehlt der Wert. Soll er weg, nimm „keiner“.');
  return { discount: art === 'prozent' ? { percent: wert } : { cents: cents(wert) } };
}
/** Was anders sein soll als in einem vorhandenen Beleg. Leer, wenn alles bleibt. */
function changesOf(f: { aendern: z.infer<typeof anderes>; streichen: string[]; neu: z.infer<typeof neu>; gesamtrabatt: z.infer<typeof gesamtrabatt> }): { changes?: NamedItemsWish } {
  const changes: NamedItemsWish = { change: f.aendern.map((a) => ({ item: a.bezeichnung, ...nowOf(a) })), remove: f.streichen, add: addedOf(f.neu), ...discountOf(f.gesamtrabatt) };
  return changes.change.length + changes.remove.length + changes.add.length > 0 || changes.discount ? { changes } : {};
}

const rhythmus = z.enum(['7 Tage', '14 Tage', 'monatlich', 'vierteljährlich', 'halbjährlich', 'jährlich']);
const salesTypes = { rechnung: 'invoice', angebot: 'quotation', auftragsbestaetigung: 'orderconfirmation', lieferschein: 'deliverynote', gutschrift: 'creditnote', abschlagsrechnung: 'downpaymentinvoice' } as const;
const taxKinds = { umsatzsteuer_vorauszahlung: 'vat', umsatzsteuer_sondervorauszahlung: 'vatDeposit', umsatzsteuer_vorjahr: 'vatLastYear', gewerbesteuer: 'trade', einkommensteuer: 'income', kfz_steuer: 'vehicle' } as const;
const jobs = {
  bank_abrufen: 'fetchFromBank', umsaetze_lesen: 'readTransactions', postfach_durchsuchen: 'searchMail', amazon_durchsuchen: 'searchAmazon', bestand_pruefen: 'checkBooks', belege_ansehen: 'previewReceipts', regeln_vorschlagen: 'suggestRules',
  belege_hochladen: 'uploadReceipts', belege_buchen: 'bookReceipts', zahlungen_zuordnen: 'linkTransactions', buchungen_vergleichen: 'reviewBookings',
} as const;
const views = { ueberblick: 'status', rueckfragen: 'openQuestions', merkzettel: 'notes', hilfe: 'help' } as const;
const names = <T extends object>(of: T) => Object.keys(of) as [keyof T & string, ...(keyof T & string)[]];

/**
 * Alles, was der Assistent tun kann. Jedes Werkzeug steht genau hier, mit Beschreibung und festen Feldern:
 * Daraus entsteht, was das Modell liest, und `docs/werkzeuge.md`.
 */
const catalog: Record<string, Tool> = {
  // Nachsehen und zeigen
  zeigen: orders('zeigt', 'Zeigen', 'Zeigt dem Nutzer den Überblick über alles Offene mit Namen und Beträgen, frisch aus Lexware, die Rückfragen, den Merkzettel oder die Hilfe.', z.object({ was: z.enum(names(views)), nurNachsehen }), ({ was }) => ({ command: views[was] })),
  beleg_zeigen: orders('zeigt', 'Belege suchen', 'Sucht Belege, Rechnungen, Angebote oder Entwürfe heraus und zeigt sie dem Nutzer.', z.object({
    name, nummer, tag, betrag, arten: z.array(z.enum(['eingangsrechnung', ...names(salesTypes)])).describe('Leer: alle'), nurEntwuerfe: z.boolean(), nurNeuester: z.boolean(), oeffnen, nurNachsehen,
    vonMonat: monthOrEmpty.describe('JJJJ-MM. Leer: egal'), bisMonat: monthOrEmpty.describe('JJJJ-MM, einschließlich. Leer: egal'),
  }), (f) => ({
    command: 'show', kind: 'document', ...which(f), ...(f.vonMonat || f.bisMonat ? periodOf({ vonMonat: f.vonMonat || openPeriod.from, bisMonat: f.bisMonat || openPeriod.to }) : {}),
    ...given({ types: f.arten.length > 0 ? f.arten.flatMap((a): string[] => (a === 'eingangsrechnung' ? ['purchaseinvoice', 'purchasecreditnote'] : a === 'rechnung' ? ['invoice', 'salesinvoice'] : a === 'gutschrift' ? ['creditnote', 'salescreditnote'] : [salesTypes[a]])) : undefined, drafts: yes(f.nurEntwuerfe), newest: yes(f.nurNeuester), quiet: yes(!f.oeffnen) }),
  })),
  umsatz_zeigen: orders('zeigt', 'Umsätze suchen', 'Sucht Umsätze auf den Konten heraus und zeigt sie dem Nutzer.', z.object({ name, tag, betrag, nurNeuester: z.boolean(), oeffnen, nurNachsehen }), (f) => ({ command: 'show', kind: 'transaction', ...which(f), ...given({ newest: yes(f.nurNeuester), quiet: yes(!f.oeffnen) }) })),
  offene_rechnungen: { ...orders('zeigt', 'Offene Rechnungen', 'Zeigt, welche Kunden noch Geld schulden. Fragt der Nutzer, welche Rechnungen offen sind oder wer ihm Geld schuldet, will er die Liste selbst sehen: nurNachsehen false.', z.object({ name, nurNachsehen }), (f) => ({ command: 'openInvoices', ...which(f) })), next: [
    { tool: 'zahlungserinnerung', say: 'Ist etwas überfällig und das Geld noch nicht da, leg jetzt als Vorschlag die Erinnerung an einen dieser Kunden vor, den dringendsten, noch vor deiner Antwort. Nicht, wenn er das heute schon abgelehnt hat oder etwas anderes vorhat.' },
    { tool: 'zahlung_zuordnen', say: 'Ist das Geld für eine Rechnung schon auf dem Konto, erinnere diesen Kunden nie. Muss niemand erinnert werden, leg stattdessen mit „zahlung_zuordnen“ jetzt die Zuordnung vor, noch vor deiner Antwort.' },
  ] },
  starten: orders('fragt', 'Auftrag', 'Startet einen festen Auftrag. bank_abrufen: Lexware holt neue Umsätze bei der Bank. umsaetze_lesen: zeigt, zu welchen Zahlungen Belege fehlen. postfach_durchsuchen und amazon_durchsuchen: fehlende Belege suchen. bestand_pruefen: doppelte Belege und Kontakte, alte Entwürfe. belege_ansehen: zeigt nur, wie neue Belege gebucht würden. regeln_vorschlagen: aus früheren Buchungen. belege_buchen: bucht die neuen Belege. Dateien im Belegordner lädt er vorher hoch. Was nicht eindeutig ist, wird zur Rückfrage. belege_hochladen: nur, wenn der Nutzer hochladen und noch nicht buchen will. zahlungen_zuordnen: Zahlungen mit Belegen verknüpfen. buchungen_vergleichen: frühere Buchungen mit den heutigen Regeln.',
    z.object({ auftrag: z.enum(names(jobs)), nurNachsehen }), ({ auftrag }) => ({ command: jobs[auftrag] })),

  // Auswertungen
  monat_auswerten: orders('zeigt', 'Monat zusammenzählen', 'Zählt Einnahmen, Ausgaben, Gewinn und Umsatzsteuer eines Monats zusammen.', z.object({ monat: zeitraum.vonMonat, nurNachsehen }), ({ monat }) => ({ command: 'readMonth', ...periodOf({ vonMonat: monat, bisMonat: '' }) })),
  zeitraum_auswerten: orders('zeigt', 'Zeitraum zusammenzählen', 'Zählt alle gebuchten Einnahmen und Ausgaben mehrerer Monate, eines Halbjahrs oder eines Jahres zusammen, mit Umsatzsteuer. Nimm es statt vieler einzelner Monate. Mit Name nur für diesen Kunden oder Lieferanten, mit Kategorie nur, was dafür ausgegeben wurde. Ohne beides nennt es auch die größten Kunden und Lieferanten.', z.object({
    vonMonat: month.describe('JJJJ-MM'), bisMonat: month.describe('JJJJ-MM, einschließlich'), name, kategorie: z.string().describe('Wofür das Geld ausgegeben wurde, etwa Miete, Kraftstoff oder Telefon, wenn der Nutzer danach und nicht nach einem Namen fragt. Leer: alles'), nurNachsehen,
  }), (f) => {
    if (f.bisMonat < f.vonMonat) throw new Error('Der letzte Monat liegt vor dem ersten.');
    return { command: 'sumPeriod', period: { from: f.vonMonat, to: f.bisMonat }, ...given({ name: filled(f.name), category: filled(f.kategorie) }) };
  }),
  steuerbuchungen_pruefen: orders('zeigt', 'Steuerbuchungen prüfen', 'Sieht nach, ob gebuchte Umsatzsteuer, Einkommensteuer, Gewerbesteuer und Kfz-Steuer in Lexware unter der Kategorie stehen, die dort dafür vorgesehen ist. Nennt Abweichungen als Liste für den Steuerberater und ändert nichts.', z.object({
    jahr: z.number().int().min(2000).max(2100).describe('JJJJ'), nurNachsehen,
  }), ({ jahr }) => ({ command: 'reviewTaxes', period: { from: `${jahr}-01`, to: `${jahr}-12` } })),
  geld_vorschau: orders('zeigt', 'Wie lange das Geld reicht', 'Rechnet aus, bis wann das Geld auf den Bankkonten reicht, wenn nichts Neues hereinkommt, und nennt die festen Kosten mit Betrag und nächstem Termin: Miete, Versicherungen, Telefon und alles, was sonst regelmäßig abgeht. Auch für Fragen nach laufenden Kosten oder Abos.', z.object({ nurNachsehen }), () => ({ command: 'showOutlook' })),
  umsatzsteuer_vorbereiten: orders('zeigt', 'Umsatzsteuer vorbereiten', 'Prüft vor der Umsatzsteuer-Voranmeldung, was noch fehlt, und schätzt den Betrag. Ein Monat oder ein ganzes Quartal. Abgegeben wird nichts.', z.object({ ...zeitraum, nurNachsehen }), (f) => ({ command: 'prepareVat', ...periodOf(f) })),
  bwa_holen: orders('zeigt', 'BWA holen', 'Holt die betriebswirtschaftliche Auswertung aus Lexware als PDF. Ein Monat oder ein ganzes Quartal.', z.object(zeitraum), (f) => ({ command: 'fetchBwa', ...periodOf(f) })),
  monat_exportieren: orders('fragt', 'Monat exportieren', 'Exportiert einen abgeschlossenen Monat für den Steuerberater als Datei. Verschickt wird sie nicht.', z.object({ monat: zeitraum.vonMonat }), ({ monat }) => ({ command: 'exportMonth', ...periodOf({ vonMonat: monat, bisMonat: '' }) })),
  mappe_zusammenstellen: orders('zeigt', 'Mappe zusammenstellen', 'Lädt gebuchte Belege eines Zeitraums herunter und legt sie mit einer Übersicht in einen Ordner auf diesem Rechner, etwa für eine Prüfung.', z.object({
    vonMonat: month.describe('JJJJ-MM'), bisMonat: zeitraum.bisMonat, art: z.enum(['ausgaben', 'einnahmen', 'beides']), name, kategorie: z.string().describe('Buchungskategorie. Leer: alle'),
  }), (f) => ({ command: 'collectBinder', ...periodOf(f), kind: ({ ausgaben: 'expenses', einnahmen: 'income', beides: 'all' } as const)[f.art], ...given({ name: filled(f.name), category: filled(f.kategorie) }) })),
  kontostand_vergleichen: orders('zeigt', 'Kontostand vergleichen', 'Vergleicht, was laut Lexware auf Konto oder in der Kasse sein müsste, mit dem Betrag, den der Nutzer nennt.', z.object({
    konto: z.string().describe('Name des Kontos, „Bank“ oder „Kasse“. Leer: alle'), monat: monthOrEmpty.describe('JJJJ-MM, Stand am Monatsende, im laufenden Monat heute. Leer: letzter Monat'), stand: z.number().nullable().describe('Der Betrag auf dem Auszug in Euro. null: nicht genannt'), nurNachsehen,
  }), (f) => ({ command: 'checkBalance', ...given({ account: filled(f.konto), month: filled(f.monat), actualCents: f.stand === null ? undefined : cents(f.stand) }) })),
  betriebsdaten_neu_lesen: orders('zeigt', 'Betriebsdaten neu lesen', 'Liest neu aus den Einstellungen von Lexware, was für ein Betrieb das ist: Unternehmenstyp, EÜR oder Bilanz, Kleinunternehmer, Ist- oder Soll-Versteuerung. Nimm es, wenn der Nutzer sagt, dass sich davon etwas geändert hat, oder wenn er dem widerspricht, was du darüber weißt. Ändern muss er es selbst in Lexware.', z.object({ nurNachsehen }), () => ({ command: 'readCompany' })),
  kassenbuch_zeigen: orders('zeigt', 'Kassenbuch zeigen', 'Zeigt, was im Kassenbuch steht und wie viel an jedem Tag in der Kasse war.', z.object({ von: day.nullable(), bis: day.nullable(), nurNachsehen }), (f, { today }) => ({ command: 'showCash', ...given({ days: f.von || f.bis ? { from: f.von ?? '2000-01-01', to: f.bis ?? today } : undefined }) })),
  logbuch_zeigen: orders('zeigt', 'Logbuch', 'Listet auf, was der Belegritter in einer Zeit gebucht oder geändert hat, und je Eintrag, woher die Entscheidung kam: aus einer Regel, von einem KI-Modell vorgeschlagen oder vom Nutzer.', z.object({ von: day, bis: day, nurAllein: z.boolean().describe('Nur, was ohne Rückfrage geschah'), nurNachsehen }), (f) => ({ command: 'recallWork', days: { from: f.von, to: f.bis }, alone: f.nurAllein })),
  buchung_erklaeren: orders('zeigt', 'Buchung erklären', 'Begründet aus dem Logbuch, warum ein Beleg oder eine Zahlung so gebucht ist.', z.object({ name, nummer, nurNachsehen }), (f) => ({ command: 'explainBooking', ...which(f) })),

  // Angebote und Rechnungen
  entwurf: orders('fragt', 'Neuer Entwurf', 'Schreibt ein neues Angebot oder eine neue Rechnung als Entwurf. Der Nutzer sieht vorher alles.', z.object({
    art: z.enum(['angebot', 'rechnung']), kunde: z.string().min(1),
    positionen: z.array(z.object({ bezeichnung: z.string(), beschreibung: z.string().describe('Einzelheiten wie eine Agenda, mit Zeilenumbrüchen, sonst leer'), menge: z.number(), einheit, preisJeEinheit: z.number().describe('In Euro'), steuersatz: z.enum(['wie üblich', '0', '7', '19']).describe('7 oder 19 nur, wenn der Nutzer es sagt. 0 nur für etwas, worauf keine Umsatzsteuer kommt, etwa Stornokosten als Schadensersatz oder Kurtaxe. Sonst „wie üblich“: der Satz aus der letzten Rechnung') })),
    ...leistung, ...ziel, preise: z.enum(['netto', 'brutto', 'wie eingestellt']).describe('An eine Firma netto, sonst entsteht keine E-Rechnung. Nennt der Nutzer für eine Firma nur einen Betrag, ist er netto: Frag nicht nach, denn in der Karte sieht er beides. Sagt er ausdrücklich Endpreis, brutto oder „inklusive Steuer“, frag nach dem Nettopreis'), rabattProzent: z.number().describe('Auf alles, sonst 0'), einleitung: z.string().describe('Leer: der Text aus Lexware'), schluss: z.string().describe('Leer: der Text aus Lexware'),
  }), ({ art, kunde, positionen, leistungstag, leistungsende, preise, rabattProzent, einleitung, schluss, ...f }) => {
    if (positionen.length === 0) throw new Error('Es fehlt eine Position.');
    if (positionen.some((p) => !(p.menge > 0 && p.preisJeEinheit > 0) || !p.bezeichnung.trim())) throw new Error('Jede Position braucht Bezeichnung, Menge und Preis über 0.');
    if (!(rabattProzent >= 0 && rabattProzent < 100)) throw new Error('Der Rabatt muss zwischen 0 und 100 liegen.');
    return { command: 'draftSales', wish: {
      kind: art === 'angebot' ? 'quotation' : 'invoice', customer: kunde, ...(preise === 'wie eingestellt' ? {} : { prices: preise === 'netto' ? 'net' as const : 'gross' as const }), ...(rabattProzent > 0 ? { discount: { percent: rabattProzent } } : {}),
      items: positionen.map((p) => ({ name: p.bezeichnung, ...given({ description: filled(p.beschreibung) && p.beschreibung }), quantity: p.menge, unit: p.einheit.trim() || 'pauschal', unitCents: unitPrice(p.preisJeEinheit), ...(p.steuersatz === 'wie üblich' ? {} : { taxPercent: Number(p.steuersatz) }) })),
      ...performed(leistungstag ?? undefined, leistungsende ?? undefined), ...termsOf(f), ...given({ introduction: filled(einleitung) && einleitung, remark: filled(schluss) && schluss }),
    } };
  }),
  entwurf_wie_letztes_mal: orders('fragt', 'Entwurf wie letztes Mal', 'Schreibt ein Angebot oder eine Rechnung nach dem letzten Beleg dieser Art, auf Wunsch mit Änderungen. Nicht, wenn es zu dem Auftrag schon ein Angebot gibt: Dafür ist „beleg_weiterfuehren“ da. Ist der Kunde neu, wird er dabei angelegt.', z.object({
    art: z.enum(['angebot', 'rechnung']), kunde: z.string().min(1), kundeIstNeu: z.boolean(), vorlageVon: z.string().describe('Kunde, dessen letzter Beleg die Vorlage ist. Leer: der letzte an diesen Kunden, sonst der letzte überhaupt'),
    aendern: anderes, streichen, neu, gesamtrabatt, ...leistung, ...anschrift,
  }), (f) => {
    return { command: 'draftLikeLast', kind: f.art === 'angebot' ? 'quotation' : 'invoice', customer: f.kunde, isNew: f.kundeIstNeu, ...factsOf(f), ...performed(f.leistungstag ?? undefined, f.leistungsende ?? undefined), ...given({ like: filled(f.vorlageVon), ...changesOf(f) }) };
  }),
  entwuerfe: define('antwortet', 'Zeigt dir Angebote und Rechnungen, die noch Entwurf sind, mit allen Positionen. Der Nutzer sieht davon nichts.', z.object({ kunde: z.string().describe('Leer: alle') }), async ({ kunde }, { drafts }) => {
    const { drafts: found, more } = await drafts(kunde.trim());
    if (found.length === 0) throw new Error(kunde ? 'An diesen Kunden gibt es keinen Entwurf. Ohne Namen siehst du alle.' : 'Es gibt gerade keinen Entwurf.');
    return { data: { ...(more > 0 ? { weitere: `${more} ältere fehlen hier. Nenn den Kunden.` } : {}), entwuerfe: found.map((d) => ({
      kennung: `${d.kind}/${d.id}/${d.version}`, art: d.kind === 'invoice' ? 'rechnung' : 'angebot', kunde: d.customer, summeBrutto: euro(d.grossCents), preise: d.vatfree ? 'ohne Umsatzsteuer, den Hinweis darauf setzt Lexware selbst ein' : d.net ? 'netto, Umsatzsteuer kommt dazu' : 'brutto, Umsatzsteuer ist darin',
      gesamtrabatt: d.discount.percent ? `${d.discount.percent} %` : d.discount.cents ? euro(d.discount.cents) : 'keiner',
      positionen: d.items.map((i, at) => ({ nummer: at + 1, bezeichnung: i.name, ...(d.descriptions?.[at] ? { beschreibung: d.descriptions[at] } : {}), menge: i.quantity, einheit: i.unit, preisJeEinheit: i.unitCents / 100, rabattProzent: i.discountPercent ?? 0, steuerProzent: i.taxPercent })),
      ...(d.service ? { leistungstag: d.service.from, ...(d.service.to ? { leistungsende: d.service.to } : {}) } : {}), ...(d.introduction ? { textOben: d.introduction } : {}), ...(d.remark ? { textUnten: d.remark } : {}), ...(d.terms ? { zahlungsbedingung: d.terms } : {}), ...(d.texts ? { textzeilen: d.texts } : {}),
      ...((lost) => (lost.length > 0 ? { fehltBeimNeuSchreiben: `${lost.join(' und ')}: Das kann „entwurf“ nicht. Sag es dem Nutzer, bevor du den alten Entwurf zum Löschen vorschlägst.` } : {}))([...(d.texts ? ['Zeilen nur mit Text'] : []), ...(d.items.some((i) => i.discountPercent) ? ['Rabatt auf einzelne Positionen'] : []), ...(d.discount.cents ? ['Rabatt in Euro'] : [])]),
    })) } };
  }),
  entwurf_aendern: orders('fragt', 'Entwurf ändern', 'Ändert Positionen, Preise oder Rabatt eines Entwurfs, alles auf einmal. Leistungstag, Kunde und Texte kann es nicht ändern. Sieh ihn dir zuerst mit „entwuerfe“ an.', z.object({
    kennung: z.string().describe('Aus „entwuerfe“'), aendern: z.array(z.object({ nummer: z.int().describe('Nummer der Position'), ...anders })).describe('Was null ist, bleibt'), streichen: z.array(z.int()).describe('Nummern der Positionen, die wegfallen'), neu, gesamtrabatt,
  }), (f) => {
    const [, kind, id, version] = /^(invoice|quotation)\/([^/]+)\/(\d+)$/.exec(f.kennung) ?? [];
    if (!id) throw new Error('Diese Kennung kenne ich nicht. Sieh mit „entwuerfe“ nach.');
    return { command: 'changeDraft', id, kind: kind as OpenDraft['kind'], version: Number(version), fields: { change: f.aendern.map((a) => ({ at: a.nummer - 1, ...nowOf(a) })), remove: f.streichen.map((n) => n - 1), add: addedOf(f.neu), ...discountOf(f.gesamtrabatt) } };
  }),
  entwurf_fertigstellen: orders('fragt', 'Entwurf fertigstellen', 'Schließt einen Entwurf ab, ohne ihn zu verschicken. Danach lässt er sich nicht mehr einfach ändern.', z.object({ art: z.enum(names(salesTypes)), kunde: name }), (f) => ({ command: 'finishDraft', types: [salesTypes[f.art]], ...which({ name: f.kunde }) })),
  entwurf_loeschen: orders('fragt', 'Entwurf löschen', 'Löscht einen Entwurf an Kunden endgültig. Fertige Belege lassen sich nicht löschen, eine fertige Rechnung wird storniert. Findet ihn selbst und zeigt ihn vor dem Ja, sieh also nicht vorher nach.', z.object({ art: z.enum(names(salesTypes)), kunde: name, nummer: z.string().describe('Nummer des Entwurfs. Leer: egal') }), (f) => ({ command: 'deleteDraft', types: [salesTypes[f.art]], ...which({ name: f.kunde, nummer: f.nummer }) })),
  beleg_verschicken: orders('fragt', 'Verschicken', 'Schickt einen Beleg oder das letzte Mahnschreiben per E-Mail an den Kunden. Der Nutzer sieht vorher Empfänger und Text. Ein Entwurf wird dabei abgeschlossen.', z.object({ art: z.enum([...names(salesTypes), 'mahnschreiben']), kunde: name, nummer: z.string().describe('Belegnummer, beim Mahnschreiben die der Rechnung. Leer: egal') }),
    (f) => ({ command: 'sendDocument', ...which({ name: f.kunde, nummer: f.nummer }), types: f.art === 'mahnschreiben' ? [] : [salesTypes[f.art]], what: { rechnung: 'keine Rechnung', angebot: 'kein Angebot', auftragsbestaetigung: 'keine Auftragsbestätigung', lieferschein: 'keinen Lieferschein', gutschrift: 'keine Gutschrift', abschlagsrechnung: 'keine Abschlagsrechnung', mahnschreiben: '' }[f.art], ...given({ letter: yes(f.art === 'mahnschreiben') }) })),
  beleg_weiterfuehren: orders('fragt', 'Beleg weiterführen', 'Macht aus einem fertigen Angebot, Auftrag oder einer Rechnung den nächsten Beleg. Die Rechnung wird ein Entwurf, Auftragsbestätigung und Lieferschein sind gleich fertig. Will der Nutzer etwas anders als im vorhandenen Beleg, etwa eine andere Menge, trag es gleich hier ein, nicht erst danach. Positionen und Einzelpreise liest es selbst aus dem vorhandenen Beleg und zeigt alles vor dem Ja: Frag nicht danach.', z.object({ zu: z.enum(['rechnung', 'auftragsbestaetigung', 'lieferschein']), aus: z.enum(['angebot', 'auftragsbestaetigung', 'rechnung', 'egal']), kunde: name, nummer: z.string().describe('Nummer des vorhandenen Belegs. Leer: egal'), aendern: anderes, streichen, neu, gesamtrabatt, ...leistung, termine: z.number().int().positive().nullable().describe('Nur bei Rechnungen: Wie viele einzelne Termine der Nutzer aufgezählt hat, bei „am 1., 8. und 15.“ also 3. null: keine aufgezählt, oder er hat die Menge schon bestätigt'), ...ziel }),
    (f) => {
      const { changes } = changesOf(f), wanted = { target: ({ rechnung: 'invoice', auftragsbestaetigung: 'orderconfirmation', lieferschein: 'deliverynote' } as const)[f.zu], ...which({ name: f.kunde, nummer: f.nummer }), ...given({ from: f.aus === 'egal' ? undefined : salesTypes[f.aus], changes }) };
      if (changes && f.zu === 'lieferschein') throw new Error('Ein Lieferschein übernimmt alle Positionen. Ändern geht nur bei Rechnung und Auftragsbestätigung.');
      if (f.zu !== 'rechnung' && (f.zahlungsziel !== null || f.skonto)) throw new Error('Ein anderes Zahlungsziel geht hier nur bei der Rechnung.');
      return f.zu === 'rechnung' ? { command: 'invoiceFromQuote', ...wanted, ...given({ sessions: f.termine ?? undefined }), ...performed(f.leistungstag ?? undefined, f.leistungsende ?? undefined), ...termsOf(f) } : { command: 'furtherDocument', ...wanted };
    }),
  abschlag_berechnen: orders('fragt', 'Abschlagsrechnung', 'Entwirft eine Abschlagsrechnung, möglichst zum offenen Angebot des Kunden. Entweder Betrag oder Prozent.', z.object({ kunde: name, angebotsnummer: nummer, betrag: z.number().positive().nullable().describe('In Euro'), prozent: prozent.nullable().describe('Vom Angebot'), preise: z.enum(['netto', 'brutto', 'wie eingestellt']), ohneAngebot: z.boolean() }), (f) => {
    if ((f.betrag === null) === (f.prozent === null)) throw new Error('Nenn entweder den Betrag oder den Prozentsatz.');
    return { command: 'downPayment', ...which({ name: f.kunde, nummer: f.angebotsnummer }), wish: { free: f.ohneAngebot, ...given({ cents: f.betrag === null ? undefined : cents(f.betrag), percent: f.prozent ?? undefined, prices: f.preise === 'netto' ? 'net' as const : f.preise === 'brutto' ? 'gross' as const : undefined }) } };
  }),
  schlussrechnung: orders('fragt', 'Schlussrechnung', 'Entwirft die Schlussrechnung zu einem Angebot, zu dem es schon Abschläge gibt.', z.object({ kunde: name, angebotsnummer: nummer }), (f) => ({ command: 'closingInvoice', ...which({ name: f.kunde, nummer: f.angebotsnummer }) })),
  serie_aendern: orders('fragt', 'Serie anhalten oder fortsetzen', 'Hält eine laufende Serie von Rechnungen an oder lässt sie ab einem Tag wieder laufen. Sucht sie selbst heraus.', z.object({ kunde: name, betrag: z.number().positive().nullable().describe('Brutto in Euro, wenn es mehrere Serien gibt. null: egal'), weiterAb: day.nullable().describe('null: anhalten. Sonst der nächste Termin, nach heute') }), (f) => ({ command: 'changeSeries', ...which({ name: f.kunde, betrag: f.betrag }), ...given({ next: f.weiterAb ?? undefined }) })),
  serienrechnung: orders('fragt', 'Serienrechnung', 'Wiederholt eine fertige Rechnung an einen Kunden regelmäßig als Entwurf.', z.object({ kunde: name, nummer, neueste: z.boolean().describe('Bei mehreren die neueste nehmen'), rhythmus, ab: day.describe('Erster Termin, nach heute'), bis: day.nullable().describe('null: ohne Ende') }), (f, { today }) => {
    const first = firstAfter(f.ab, today, f.rhythmus);
    if (f.bis && f.bis < first) throw new Error('Die Serie endet vor der ersten Rechnung.');
    return { command: 'seriesInvoice', ...which({ name: f.kunde, nummer: f.nummer }), ...given({ newest: yes(f.neueste) }), wish: { interval: f.rhythmus, first, ...given({ last: f.bis ?? undefined }) } };
  }),
  zahlungserinnerung: orders('fragt', 'Zahlungserinnerung', 'Schreibt zu einer überfälligen Rechnung eine Erinnerung oder Mahnung als Entwurf. Das Ja des Nutzers legt nur den Entwurf an. Kündige nicht an, dass du ihn danach verschickst.', z.object({ art: z.enum(['erinnerung', 'mahnung']), kunde: name, rechnungsnummer: nummer, gebuehr: z.number().min(0).describe('Mahngebühr in Euro, sonst 0'), zahlbarBis: tag.describe('null: ohne neue Frist, bei einer Mahnung zwei Wochen'), hinweis: z.string().max(400).nullable().describe('Ein bis zwei ganze Sätze an den Kunden, wenn der Nutzer ihm etwas sagen will, etwa warum ein Abzug nicht gilt. Sprich ihn mit Sie an, denn er liest den Brief. Nur die Sache selbst: Anrede, Betrag, Frist und die Bitte zu überweisen stehen schon im Schreiben. null: der übliche Text') }), (f, { today }) => {
    const note = f.hinweis?.trim().replace(/\s+/g, ' ');
    if (note && /\d\s*(?:€|Euro\b|EUR\b)/i.test(note)) throw new Error('Lass den Betrag im Hinweis weg. Er steht schon im Schreiben.');
    if (note?.split(/(?<=[.!?]) /).some((sentence) => /^bitte /i.test(sentence) && /überweis|zahl|gleich|rest|betrag/i.test(sentence))) throw new Error('Lass die Bitte um Zahlung im Hinweis weg. Sie steht schon im Schreiben.');
    if (f.gebuehr > 0 && f.art === 'erinnerung') throw new Error('Eine Gebühr gibt es nur bei einer Mahnung.');
    if (f.zahlbarBis && (f.zahlbarBis <= today || f.zahlbarBis > shiftDay(today, 100))) throw new Error('Die Frist muss in den nächsten Wochen liegen.');
    const dunning = f.art === 'mahnung', payUntil = f.zahlbarBis ?? (dunning ? shiftDay(today, usualDays) : undefined);
    return { command: 'remind', ...which({ name: f.kunde, nummer: f.rechnungsnummer }), wish: { kind: dunning ? 'dunning' : 'reminder', feeCents: cents(f.gebuehr), ...given({ payUntil, note: note ? /[.!?]$/.test(note) ? note : `${note}.` : undefined }) } };
  }),
  angebot_beantwortet: orders('fragt', 'Antwort auf ein Angebot', 'Trägt an einem Angebot ein, dass der Kunde es angenommen oder abgelehnt hat. Sucht es selbst heraus. Soll daraus gleich eine Rechnung oder ein anderer Beleg werden, braucht es das nicht.', z.object({ kunde: name, nummer, antwort: z.enum(['angenommen', 'abgelehnt']) }), (f) => ({ command: 'markQuote', ...which({ name: f.kunde, nummer: f.nummer }), as: f.antwort === 'angenommen' ? 'accepted' : 'rejected' })),
  forderung_ausbuchen: orders('fragt', 'Forderung ausbuchen', 'Bucht aus, was an einer eigenen Rechnung noch offen ist, wenn der Kunde sicher nicht mehr zahlt. Sucht sie selbst heraus. Ist an der Rechnung etwas falsch, ist es ein Storno.', z.object({ kunde: name, nummer, grund: z.string().describe('Warum das Geld nicht mehr kommt, vom Nutzer. Steht danach in Lexware. Leer: keiner genannt') }), (f) => ({ command: 'writeOff', ...which({ name: f.kunde, nummer: f.nummer }), reason: f.grund.trim() })),
  rechnung_stornieren: orders('fragt', 'Stornieren', 'Storniert eine eigene fertige Rechnung endgültig und bietet an, sie neu anzulegen. Sucht sie selbst heraus und zeigt sie vor dem Ja, vorher nachsehen ist nicht nötig.', z.object({ kunde: name, nummer, grund: z.string().describe('Steht danach in Lexware. Leer: keiner genannt') }), (f) => ({ command: 'cancelInvoice', ...which({ name: f.kunde, nummer: f.nummer }), reason: f.grund.trim() })),
  gutschrift: orders('fragt', 'Gutschrift', 'Schreibt einem Kunden eine Rechnung ganz oder zum Teil gut, als Entwurf.', z.object({ kunde: name, rechnungsnummer: nummer, betrag: z.number().positive().nullable().describe('Brutto in Euro. null: die ganze Rechnung') }), (f) => ({ command: 'creditInvoice', ...which({ name: f.kunde, nummer: f.rechnungsnummer, betrag: f.betrag }) })),

  // Belege und Buchungen
  rueckfragen: define('antwortet', 'Zeigt dir die offenen Rückfragen zu Belegen, die ältesten zuerst. Der Nutzer sieht davon nichts. Steht kein „abgebucht“ dabei, ist nur keine passende Abbuchung bekannt. Sag dann nicht, es gebe keine, sondern sieh bei den Umsätzen nach. „aufDemBeleg“ ist, was der Lieferant zu Steuer und Zahlung druckt. Frag den Nutzer nicht danach, was dort schon steht.', z.object({ beleg: z.int().describe('Nummer der Rückfrage, zu der du den Nutzer gleich etwas in eigenen Worten fragst: Dann sieht er den Beleg neben deiner Frage. Sonst 0') }), async ({ beleg }, { questions }) => {
    if (beleg !== 0) {
      questions.show(beleg);
      return { data: { beleg, sichtbar: 'Der Nutzer sieht den Beleg neben deiner Antwort.' } };
    }
    const all = await questions.list();
    const own = questions.left();
    return { data: { ...(own.length > 0 ? { machtDerNutzerSelbst: own.map((r) => ({ nummer: r.question, von: r.supplier, ...(r.number ? { belegnummer: r.number } : {}), ...(r.foreign ? { betrag: r.foreign } : r.grossCents === undefined ? {} : { betrag: euro(r.grossCents) }), warum: r.reason })) } : {}), offen: all.length, belege: all.slice(0, 20).map((q) => ({
      nummer: q.id, von: q.supplier, ...(q.number ? { belegnummer: q.number } : {}), ...(q.date ? { datum: german(q.date) } : {}), ...(q.foreign ? { betrag: q.foreign, euroBetragFehlt: true } : q.grossCents === undefined ? {} : { betrag: euro(q.grossCents) }),
      ...(q.debit ? { abgebucht: `am ${german(q.debit.date)}, ${euro(q.debit.cents)}` } : {}), zweifel: q.doubts, ...(q.positions ? { posten: q.positions.map((p, i) => `${i + 1}: ${p.text}, ${euro(p.grossCents)} mit ${p.taxPercent} %`) } : {}), ...(q.remarks ? { aufDemBeleg: q.remarks } : {}), vorschlag: q.proposal ? q.proposal.map((s) => `${s.category}, ${euro(s.grossCents)} mit ${s.taxPercent} % Umsatzsteuer`) : 'keiner', ...(q.asUsual ? { wieBisher: true } : {}), ...(q.needsMeal ? { braucht: 'Anlass und Teilnehmer' } : {}), ...(q.poor ? { schlechtGelesen: true, ...(q.maySend ? {} : { ablesen: 'nur durch den Nutzer' }) } : {}),
    })), ...(all.length > 0 ? { vorDeinerFrage: 'Fragst du den Nutzer gleich etwas zu einem dieser Belege, ruf zuerst „rueckfragen“ mit der Nummer als „beleg“ auf. Sonst sieht er ihn nicht.' } : {}) } };
  }),
  rueckfrage_buchen: define('fragt', 'Legt dem Nutzer die Buchung eines Belegs zum Ja vor, nachdem er dir gesagt hat, was er damit will.', z.object({
    nummer: z.int().describe('Die Nummer aus „rueckfragen“'), kategorie: z.string().describe('Nur wenn der Nutzer eine andere will als vorgeschlagen, sonst leer. Gilt für alles, was nicht in der Aufteilung steht'),
    aufteilung: z.array(z.object({ nummer: z.int().min(1).describe('Nummer des Postens aus „rueckfragen“'), kategorie: z.string() })).describe('Nur wenn einzelne Posten woandershin gehören, etwa auf „Privatentnahmen“. Sonst leer'),
    ...bewirtung,
    keinDoppelter: z.boolean().describe('true: Der Zweifel wegen eines doppelten Belegs ist geklärt. Entweder sagt der Nutzer, dass es zwei verschiedene Käufe sind, oder er meint denselben und das andere Stück liegt schon ungebucht beiseite. Hat er das andere schon gebucht, immer false'),
  }), async ({ nummer: id, kategorie, aufteilung, anlass, teilnehmer, keinDoppelter }, { questions }) => ({ shown: await questions.book(id, given({ category: filled(kategorie), parts: aufteilung.length > 0 ? aufteilung.map((p) => ({ position: p.nummer, category: p.kategorie })) : undefined, ...mealOf({ anlass, teilnehmer }), separate: yes(keinDoppelter) })) })),
  rueckfragen_wie_bisher_buchen: define('fragt', 'Legt alle Rückfragen, an denen „wieBisher“ steht, zusammen vor. Der Nutzer sieht jeden Beleg mit seiner Kategorie und sagt einmal Ja. Nimm es immer, bevor du einzelne vorlegst.', z.object({}), async (_, { questions }) => ({ shown: await questions.bookUsual() })),
  rueckfrage_lassen: define('merkt', 'Legt Belege beiseite, die der Belegritter nicht buchen soll. Er fragt dann nicht mehr danach und schreibt das ins Gespräch.', z.object({
    nummern: z.array(z.int()).min(1).max(30).describe('alle zusammen, die der Nutzer meint'),
    erledigt: z.boolean().describe('true: Es ist nichts mehr zu tun, etwa weil die Kanzlei ihn schon gebucht hat oder er doppelt da ist. false: Er bleibt liegen, weil noch etwas fehlt oder der Nutzer ihn selbst bucht. Sag ihm dann, dass du ihn daran erinnern kannst, außer du legst die Wiedervorlage gerade schon an'),
  }), async ({ nummern, erledigt }, { questions }) => { const { shown, open } = await questions.leave([...new Set(nummern)], erledigt); return { shown, data: open === undefined ? {} : { nochOffen: open } }; }),
  rueckfrage_zurueckholen: define('merkt', 'Holt eine Rückfrage zurück, die mit „rueckfrage_lassen“ beiseitegelegt wurde.', z.object({ nummer: z.int().describe('Dieselbe Nummer wie beim Beiseitelegen') }), async ({ nummer: id }, { questions }) => ({ data: { nochOffen: questions.askAgain(id) } })),
  beleg_ablesen: define('fragt', 'Nur bei „schlechtGelesen“: Fragt den Nutzer, ob genau dieser Beleg als Datei hinausgehen darf, damit du ihn ablesen kannst. Danach legt der Belegritter ihm das Ergebnis vor.', z.object({ nummer: z.int() }), async ({ nummer: id }, { questions }) => ({ shown: await questions.send(id) })),
  beleg_angaben: define('fragt', 'Nur bei „schlechtGelesen“ oder „euroBetragFehlt“: Übernimmt, was der Nutzer selbst von diesem Beleg abliest oder was in Euro dafür abgebucht wurde, und legt ihm die Buchung vor. Trag nur ein, was er gesagt hat.', z.object({
    nummer: z.int().describe('Die Nummer aus „rueckfragen“'), lieferant: z.string().max(120).describe('Leer, wenn er ihn nicht nennt'), belegnummer: z.string().max(60).describe('Leer, wenn er keine nennt'), datum: day.nullable(), betrag: z.number().positive().nullable().describe('Brutto in Euro'),
    steuersatz: z.enum(['19', '7', '0']).describe('0, wenn auf dem Beleg keine Umsatzsteuer steht oder der Nutzer es nicht weiß'), wofuer: z.string().min(1).max(100), kategorie: z.string().describe('Aus „kategorien“. Leer, wenn unklar'),
  }), async ({ nummer: id, lieferant, belegnummer, datum, betrag, steuersatz, wofuer, kategorie }, { questions }) => ({ shown: await questions.tell(id, { taxPercent: Number(steuersatz), what: wofuer, ...given({ supplier: filled(lieferant), number: filled(belegnummer), date: datum ?? undefined, grossCents: betrag === null ? undefined : cents(betrag) }) }, filled(kategorie)) })),
  beleg_kategorie_aendern: orders('fragt', 'Umbuchen', 'Bucht einen einzelnen, schon gebuchten und noch unbezahlten Beleg auf eine andere Kategorie um.', z.object({ lieferant: name, nummer, tag, betrag, kategorie: z.string().min(1).describe('Genau wie in Lexware, siehe „kategorien“'), ...bewirtung }), (f) => ({ command: 'rebook', ...which({ ...f, name: f.lieferant }), category: f.kategorie, ...mealOf(f) })),
  kategorien: define('antwortet', 'Nennt dir alle Buchungskategorien, die es in Lexware gibt.', z.object({}), async (_, { categories }) => ({ data: { kategorien: await categories() } })),
  regeln: define('antwortet', 'Zeigt dir, welche Regeln gelten und ob der Belegritter danach ohne Rückfrage bucht, die neuesten zuerst. Der Nutzer sieht davon nichts. Sieh hier nach, bevor du sagst, was künftig von selbst läuft oder ob es zu etwas schon eine Regel gibt. Auf dem Merkzettel stehen Regeln nicht.', z.object({ suche: z.string().describe('Ein Wort aus Lieferant, Kategorie oder Wortlaut. Leer: alle') }), ({ suche }, { rules }) => {
    const all = rules(), found = all.filter((r) => plain(`${r.text} ${r.meaning}`).includes(plain(suche)));
    return { data: { regeln: found.slice(0, 40).map((r) => ({ wortlaut: r.text, heisst: r.meaning, ...(r.autonomous === undefined ? {} : { ohneRueckfrage: r.autonomous }) })), ...(found.length > 40 ? { weitere: found.length - 40 } : {}), ...(found.length === 0 ? { insgesamt: all.length } : {}) } };
  }),
  regel_anlegen: orders('fragt', 'Neue Regel', 'Legt eine Regel an, nach der künftig gebucht, vorgelegt oder überwiesen wird. Der Nutzer sieht vorher, wie sie verstanden ist.', z.object({ regeln: z.array(ruleFields).min(1).max(8).describe('Alle, die der Nutzer nennt, in einem Aufruf. Dann genügt ihm ein Ja') }), async ({ regeln }, { categories }) => {
    const known = regeln.some((f) => f.art === 'kategorie') ? await categories() : [];
    const [first, ...more] = regeln.map((f) => ({ rule: ruleFrom(f, known), ...given({ replaces: filled(f.ersetzt) }) }));
    return { command: 'newRule', ...first!, ...(more.length > 0 ? { more } : {}) };
  }),
  regel_berichtigen: orders('fragt', 'Regel berichtigen', 'Ändert die Kategorie einer vorhandenen Regel und legt danach die Buchungen vor, die nicht mehr passen.', z.object({ lieferant: name.describe('Leer: die Regel, die eben erklärt wurde'), kategorie: z.string().min(1).describe('Die richtige, genau wie in Lexware') }), (f) => ({ command: 'fixRule', ...which({ name: f.lieferant }), category: f.kategorie })),
  privat_bezahlt: orders('fragt', 'Privat bezahlt', 'Nur wenn der Nutzer sagt, dass er selbst mit eigenem Geld bezahlt hat, nicht bei Angestellten, dafür schlag nach: Sucht die Belege selbst heraus, zeigt sie und trägt sie nach dem Ja als privat bezahlt ein. Es findet nur, was schon als betriebliche Ausgabe gebucht ist, also frag nicht erst, ob es betrieblich war. Alle, die der Nutzer nennt, in einem Aufruf, dann genügt ihm ein Ja. Sagt er dagegen, dass ein Betrag privat war, nimm „privat_aufteilen“.', z.object({ belege: z.array(z.object({ lieferant: name, nummer, betrag })).min(1).max(30) }), (f) => ({ command: 'paidPrivately', receipts: f.belege.map((b) => which({ ...b, name: b.lieferant })) })),
  privat_bezahlt_zuruecknehmen: orders('fragt', 'Private Zahlung zurücknehmen', 'Nimmt zurück, dass ein Beleg privat bezahlt ist. Er ist danach wieder offen und lässt sich mit einer Abbuchung verknüpfen.', z.object({ lieferant: name, nummer, betrag }), (f) => ({ command: 'undoPrivate', ...which({ ...f, name: f.lieferant }) })),
  tageseinnahmen: orders('fragt', 'Tageseinnahmen', 'Bucht, was an einem Tag im Laden, im Imbiss oder am Stand eingenommen wurde, nach dem Kassenbericht, oder was eine Abrechnungsstelle oder ein Portal laut Abrechnung für den Nutzer eingenommen hat. Bar kommt ins Kassenbuch, Kartenzahlungen warten auf die Auszahlung. Ist der Tag schon gebucht und stimmt nicht, berichtigt es ihn: Nenn dann die richtigen Beträge des ganzen Tages, nicht den Unterschied. Nicht für bezahlte Rechnungen.', z.object({
    tag: day, bar: tageskasse, karte: tageskasse, kartenanbieter: z.string().describe('Wer die Kartenzahlungen auszahlt, etwa SumUp. Leer, wenn es keine gab'), abrechnung: z.boolean().describe('true: „karte“ ist keine Kartenzahlung, sondern der volle Betrag aus der Abrechnung einer Stelle, die gesammelt auszahlt, etwa ein Abrechnungszentrum oder ein Portal für Unterkünfte. Ihr Name steht dann in „kartenanbieter“, der Tag ist der der Abrechnung. Sonst false'), wofuer: z.string().max(120).describe('Nur wenn der Nutzer sagt, was er verkauft hat, etwa: Zehnerkarte. In seinen Worten. Leer beim üblichen Tagesgeschäft'),
  }), ({ tag: date, bar, karte, kartenanbieter, abrechnung, wofuer }) => {
    const part = (p: z.infer<typeof tageskasse>) => ({ at19: cents(p.mit19Prozent), at7: cents(p.mit7Prozent), untaxed: cents(p.ohneSteuersatz), tips: cents(p.trinkgeldMitarbeiter) });
    return { command: 'bookTakings', takings: { date, cash: part(bar), card: part(karte), provider: kartenanbieter.trim(), ...(abrechnung && kartenanbieter.trim() ? { pooled: true as const } : {}), ...given({ note: filled(wofuer) }) } };
  }),
  kasse_stornieren: orders('fragt', 'Kasseneintrag stornieren', 'Storniert einen falschen Eintrag im Kassenbuch. War damit ein Beleg bar bezahlt, ist er danach wieder offen. Für den richtigen Eintrag danach „kasse_eintragen“.', z.object({ name: z.string().describe('Zweck, Kategorie oder Belegnummer, wie sie im Kassenbuch stehen, sonst leer'), betrag, am: day.nullable().describe('Der Tag des Eintrags. null: Der Nutzer hat keinen genannt'), grund: z.string().describe('Warum, in wenigen Worten. Leer, wenn der Nutzer nichts dazu sagt') }), (f) => ({ command: 'cancelCash', ...which({ ...f, nummer: '' }), ...given({ on: f.am ?? undefined, why: f.grund.trim() || undefined }) })),
  kasse_eintragen: orders('fragt', 'Kassenbuch', 'Trägt ins Kassenbuch ein, dass ein Beleg bar bezahlt wurde, dass privates Geld hinein- oder herausging oder dass Angestellte ihr Trinkgeld bar bekamen.', z.object({ art: z.enum(['beleg_bar_bezahlt', 'privat_eingelegt', 'privat_entnommen', 'trinkgeld_ausgezahlt']), name, nummer, betrag: z.number().positive().nullable().describe('In Euro. Pflicht bei privatem Geld und Trinkgeld'), am: day.nullable().describe('Der Tag, an dem wirklich gezahlt wurde. null: Der Nutzer hat keinen genannt') }), (f) => ({ command: 'cashEntry', move: ({ beleg_bar_bezahlt: 'paid', privat_eingelegt: 'in', privat_entnommen: 'out', trinkgeld_ausgezahlt: 'tips' } as const)[f.art], ...which(f), ...given({ on: f.am ?? undefined }) })),
  eigenbeleg: orders('fragt', 'Eigenbeleg', 'Schreibt einen Eigenbeleg für eine Ausgabe, zu der es keinen Beleg gibt, und bucht sie ohne Umsatzsteuer. Nur, wenn der Beleg fehlt und nicht mehr zu bekommen ist. Frag nach, was fehlt.', z.object({ tag: day.describe('Der Tag der Ausgabe'), betrag: z.number().positive().describe('In Euro'), wofuer: z.string().min(1).max(100).describe('Was genau gekauft wurde'), empfaenger: z.string().min(1).max(80).describe('Wer das Geld bekam, etwa Fischhändler auf dem Wochenmarkt'), grund: z.string().min(1).max(80).describe('Warum es keinen Beleg gibt, in den Worten des Nutzers'), kategorie: z.string().min(1).describe('Name aus „kategorien“') }),
    (f) => ({ command: 'ownReceipt', own: { date: f.tag, cents: cents(f.betrag), what: f.wofuer, payee: f.empfaenger, why: f.grund }, category: f.kategorie })),
  steuerbeleg: orders('fragt', 'Belege für Vorauszahlungen', 'Legt in Lexware die Belege für Vorauszahlungen zur Einkommensteuer, Körperschaftsteuer oder Gewerbesteuer an, die bald fällig, überfällig oder vom Privatkonto bezahlt sind. Der Steuerbescheid kommt daran. Es findet Termine, Beträge und Bescheid selbst und sagt, was fehlt. Nicht für die Umsatzsteuer.', z.object({}), () => ({ command: 'taxReceipt' })),
  fahrt_eintragen: orders('fragt', 'Fahrt', 'Bucht eine betriebliche Fahrt mit dem privaten Auto, 0,30 € je Kilometer. Nicht für den Weg zur eigenen Arbeitsstätte und nicht für Firmenwagen, Bahn oder Taxi. Frag nach, was fehlt.', z.object({ kilometer: z.number().positive().describe('Hin und zurück zusammen'), tag: day, fahrzeug: z.enum(['eigenes_auto', 'firmenwagen', 'anderes']).describe('eigenes_auto, wenn der Nutzer nichts anderes sagt'), zurEigenenArbeitsstaette: z.boolean(), strecke: z.string().min(1).describe('Von wo nach wo'), uhrzeit: z.string().describe('Etwa „8:00 bis 10:30 Uhr“. Leer, wenn der Nutzer es nicht mehr weiß'), anlass: z.string().min(1).max(120), einlage: z.enum(['wie üblich', 'mit', 'ohne']).describe('Ob dazu eine Privateinlage gebucht wird. Bei Bilanz ohne') }),
    (f) => ({ command: 'bookTrip', facts: { km: f.kilometer, date: f.tag, route: f.strecke, hours: f.uhrzeit, why: f.anlass, ...given({ deposit: f.einlage === 'wie üblich' ? undefined : f.einlage === 'mit' }) }, ...given({ no: f.fahrzeug === 'firmenwagen' ? noTrip.companyCar : f.fahrzeug === 'anderes' ? noTrip.otherVehicle : f.zurEigenenArbeitsstaette ? noTrip.commute : undefined }) })),
  verpflegung_eintragen: orders('fragt', 'Verpflegungspauschale', 'Bucht für den Nutzer selbst die Verpflegungspauschale, wenn er beruflich unterwegs war. Den Betrag rechnet der Belegritter aus. Essensbelege dieser Tage zählen dann nicht noch einmal. Einen Tag oder eine zusammenhängende Reise je Aufruf. Mit Übernachtung zählen nur die Tage: Frag dann nie nach Uhrzeiten. Sonst frag nach, was fehlt.', z.object({ von: day.describe('Erster Tag'), bis: day.describe('Letzter Tag, bei einem einzelnen Tag derselbe'), uebernachtet: z.boolean().describe('Auswärts übernachtet'), losUm: clock.describe('Wann er Wohnung oder Betrieb verließ. null: nicht genannt oder mit Übernachtung'), zurueckUm: clock.describe('Wann er zurück war. null: nicht genannt oder mit Übernachtung'), stundenWeg: z.number().positive().max(24).nullable().describe('Nur, wenn der Nutzer statt Uhrzeiten die Stunden nennt. Nie selbst ausgerechnet'), ort: z.string().min(1).max(80).describe('Wo er war'), anlass: z.string().min(1).max(100), imAusland: z.boolean(), fuerMitarbeiter: z.boolean().describe('true: Nicht der Nutzer selbst war unterwegs') }),
    (f) => ({ command: 'bookMeals', facts: { from: f.von, to: f.bis, nights: f.uebernachtet, place: f.ort, why: f.anlass, ...given({ left: f.losUm ?? undefined, back: f.zurueckUm ?? undefined, hours: f.stundenWeg ?? undefined }) }, ...given({ no: f.fuerMitarbeiter ? noMeals.staff : f.imAusland ? noMeals.abroad : undefined }) })),
  dauerbeleg_anlegen: orders('fragt', 'Dauerbeleg', 'Richtet eine Ausgabe, die regelmäßig in gleicher Höhe kommt, als Entwurf eines Dauerbelegs ein.', z.object({ lieferant: z.string().min(1).describe('Wie in den Kontakten'), wofuer: z.string().min(1).describe('Etwa Büromiete'), betrag: z.number().positive().describe('Brutto in Euro, jedes Mal'), rhythmus, ab: day.describe('Erster Tag, nach heute'), steuer: z.enum(['19%', '7%', 'keine', 'wie Lexware es vorgibt']) }),
    (f, { today }) => ({ command: 'draftStanding', wish: { supplier: f.lieferant, label: f.wofuer, cents: cents(f.betrag), interval: f.rhythmus, first: firstAfter(f.ab, today, f.rhythmus), ...given({ tax: f.steuer === 'keine' ? 'Keine' as const : f.steuer === 'wie Lexware es vorgibt' ? undefined : f.steuer }) } })),
  erechnung_reklamieren: orders('fragt', 'Reklamation', 'Bittet den Lieferanten per E-Mail um Korrektur, wenn Lexware seine E-Rechnung für fehlerhaft hält.', z.object({ lieferant: name, nummer, betrag }), (f) => ({ command: 'complain', ...which({ ...f, name: f.lieferant }) })),

  // Zahlungen
  privat_aufteilen: orders('fragt', 'Privater Anteil', 'Private Ausgabe, vom Geschäftskonto bezahlt: Bucht von einer Abbuchung den privaten Teil als privat, etwa ein Geschenk im Großeinkauf, der Rest bleibt betrieblich. Findet die Abbuchung selbst, der Betrag der ganzen Abbuchung ist nicht nötig.', z.object({ name, tag, privat: z.number().positive().describe('Der private Teil in Euro') }), (f) => ({ command: 'splitPrivate', ...which({ name: f.name, tag: f.tag, betrag: f.privat }) })),
  kreditrate_aufteilen: orders('fragt', 'Kreditrate', 'Bucht eine abgebuchte Kredit- oder Darlehensrate auf Zinsen und Tilgung. Die Tilgung rechnet der Belegritter aus. Findet die Abbuchung selbst.', z.object({ name, tag, zinsen: z.number().positive().describe('Der Anteil der Zinsen in Euro, aus dem Verwendungszweck, dem Tilgungsplan oder vom Nutzer. Nie geschätzt') }), (f) => ({ command: 'splitLoan', ...which({ name: f.name, tag: f.tag, betrag: f.zinsen }) })),
  zahlungen_bestaetigen: orders('fragt', 'Zahlungen bestätigen', 'Legt alle Zahlungen, zu denen es einen Vorschlag gibt, der noch ein Ja braucht, zusammen in einer Frage vor. Mit Name nur die von oder an diesen. Teilzahlungen, Skonto, Mahngebühren und Umbuchungen brauchen einzeln ein Ja und fehlen darin. Einen Vorschlag ändern kann es nicht, dafür nimm „zahlung_zuordnen“.', z.object({ name }), (f) => ({ command: 'confirmPayments', ...given({ name: filled(f.name) }) })),
  zahlung_zuordnen: orders('fragt', 'Zahlung zuordnen', 'Ordnet eine bestimmte Zahlung einem oder mehreren gebuchten Belegen zu. Bei einem Beleg darf sie auch nur einen Teil bezahlen, etwa eine Anzahlung oder eine Rate, dann bleibt der Rest offen. Ergeben die Belege weniger als die Zahlung, etwa bei einer Kreditkartenabrechnung mit einem fehlenden Zettel, bleibt der Rest an der Zahlung offen. Nur mehr dürfen mehrere Belege zusammen nicht ergeben. Hat jemand eine Gutschrift gleich abgezogen, nenn die Rechnung und die Gutschrift zusammen.', z.object({ name: z.string().describe('Von wem oder an wen die Zahlung ging'), tag, betrag, belegnummern: z.array(z.string().min(1)).min(1).describe('Alle Belege, die diese eine Zahlung bezahlt, samt verrechneter Gutschriften'), skonto: z.boolean().describe('true: Der Nutzer sagt, dass der fehlende Rest Skonto ist. Den Betrag rechnet der Belegritter aus') }), ({ belegnummern, skonto, ...f }) => ({ command: 'linkPayment', ...which(f), numbers: belegnummern, ...given({ discount: yes(skonto) }) })),
  zuordnung_loesen: orders('fragt', 'Zuordnung lösen', 'Löst, was einer Zahlung zugeordnet ist. Der Beleg bleibt.', z.object({ name, tag, betrag }), (f) => ({ command: 'release', ...which(f) })),
  beleg_doppelt_loeschen: orders('fragt', 'Doppelten Beleg löschen', 'Löscht einen Eingangsbeleg endgültig, der ein zweites Mal in Lexware liegt. Das andere Stück bleibt. Ob er wirklich doppelt ist, prüft der Belegritter selbst.', z.object({ lieferant: name, nummer, betrag }), (f) => ({ command: 'deleteReceipt', ...which({ name: f.lieferant, nummer: f.nummer, betrag: f.betrag }) })),
  umsatz_notieren: orders('zeigt', 'Notiz zur Zahlung', 'Merkt sich an einer offenen Zahlung, was der Nutzer dazu gesagt hat, oder hakt sie ab, weil jemand anders sie gebucht hat, etwa die Kanzlei. Ändert nichts in Lexware.', z.object({
    aktion: z.enum(['notieren', 'abhaken', 'wieder_oeffnen']).describe('abhaken: nur wenn sie schon woanders gebucht ist. Sie gilt dann nicht mehr als offen'), name, tag, betrag,
    alleBis: day.nullable().describe('Alle passenden bis zu diesem Tag auf einmal. null: eine einzelne'), notiz: z.string().max(200).describe('Ein kurzer Satz, den der Nutzer an der Zahlung liest, etwa: Hat die Kanzlei gebucht. Leer: keine'),
  }), (f) => ({ command: 'remarkPayment', ...which(f), text: f.notiz.trim(), ...given({ settled: yes(f.aktion === 'abhaken'), back: yes(f.aktion === 'wieder_oeffnen'), until: f.alleBis ?? undefined }) })),
  umsatz_ausblenden: orders('fragt', 'Umsatz ausblenden', 'Blendet einen doppelt eingelesenen Umsatz aus oder einen ausgeblendeten wieder ein. Nichts für private Zahlungen.', z.object({ aktion: z.enum(['doppelte_ausblenden', 'einzelnen_ausblenden', 'einblenden']), name, tag, betrag }), (f) => ({ command: 'hideTransaction', ...which(f), ...given({ back: yes(f.aktion === 'einblenden'), doubled: yes(f.aktion === 'doppelte_ausblenden') }) })),
  ohne_beleg_buchen: orders('fragt', 'Ohne Beleg buchen', 'Findet alle passenden Zahlungen ohne Beleg selbst und bucht sie auf einmal und in voller Höhe, als Kontogebühren, als Steuer oder als privat. Privat geht auch für Eingänge, etwa Lohn aus einer Anstellung oder eigenes Geld. Ist nur ein Teil privat, nimm „privat_aufteilen“.', z.object({ als: z.enum(['kontogebuehren', 'steuer', 'privat']), steuerart: z.enum(['wie im Verwendungszweck', ...names(taxKinds)]).describe('Nur bei einer Steuer. Nimm eine bestimmte nur, wenn der Nutzer sie nennt'), namen: z.array(z.string().min(1)).max(20).describe('Händler, Bank oder Absender, so wie der Nutzer sie nennt, ohne vorher nachzusehen. Mehrere zusammen in einem Aufruf. Bei privat Pflicht, sonst darf es leer sein'), von: day.nullable(), bis: day.nullable() }), (f, { today }) => ({ command: 'bookTogether', as: ({ kontogebuehren: 'fees', steuer: 'tax', privat: 'private' } as const)[f.als], ...given({ tax: f.als === 'steuer' && f.steuerart !== 'wie im Verwendungszweck' ? taxKinds[f.steuerart] : undefined }), ...given(f.namen.length > 1 ? { names: f.namen } : { name: filled(f.namen[0] ?? '') }), ...given({ days: f.von || f.bis ? { from: f.von ?? '0000-01-01', to: f.bis ?? today } : undefined }) })),
  geld_zwischen_konten: orders('fragt', 'Umbuchung', 'Bucht Geld, das zwischen eigenen Konten, Rücklage, Kreditkarte oder Kasse hin und her ging. Nicht für das private Konto.', z.object({ betrag: betrag.describe('In Euro. null: alle erkannten Umbuchungen'), tag, kasse: z.enum(['nein', 'bank_an_kasse', 'kasse_an_bank']) }), (f) => {
    if (f.kasse !== 'nein' && f.betrag === null) throw new Error('Mit der Kasse geht es nur mit einem Betrag.');
    return { command: 'bookTransit', ...which(f), ...given({ cash: f.kasse === 'nein' ? undefined : { direction: f.kasse === 'bank_an_kasse' ? 'out' as const : 'in' as const } }) };
  }),
  auszahlung_zuordnen: orders('fragt', 'Auszahlung', 'Ordnet eine Sammelauszahlung, etwa von Stripe, eBay oder Etsy, den Rechnungen darin zu. Der Rest gilt als Gebühr. Ohne Nummern zeigt es, was in Frage kommt. Tag und Betrag findet es selbst auf dem Konto: Frag nicht danach.', z.object({ anbieter: z.string(), tag: tag.describe('Tag der Auszahlung. null: egal'), betrag: betrag.describe('Ausgezahlter Betrag. null: egal'), abrechnungEingefuegt: z.boolean().describe('Der Nutzer hat die Abrechnung ins Gespräch eingefügt. Der Belegritter liest sie selbst'), belegnummern: z.array(z.string()), gebuehrSteuer: z.enum(['mit', 'ohne', 'unbekannt']).describe('Ob auf der Gebührenrechnung deutsche Umsatzsteuer steht') }),
    (f) => ({ command: 'bookPayout', numbers: f.belegnummern, ...given({ pasted: yes(f.abrechnungEingefuegt), day: f.tag ?? undefined, cents: f.betrag === null ? undefined : cents(f.betrag), provider: filled(f.anbieter), tax: f.gebuehrSteuer === 'mit' ? 'with' as const : f.gebuehrSteuer === 'ohne' ? 'without' as const : undefined }) })),
  rueckzahlung_buchen: orders('fragt', 'Rückzahlung', 'Bucht eine doppelte oder zu hohe Zahlung samt Rückzahlung oder eine Rücklastschrift.', z.object({ art: z.enum(['doppelt', 'zu_viel', 'ruecklastschrift']), name, tag, betrag }), (f) => ({ command: 'settleReturn', kind: ({ doppelt: 'twice', zu_viel: 'tooMuch', ruecklastschrift: 'chargeback' } as const)[f.art], ...which(f) })),
  noch_zu_bezahlen: orders('zeigt', 'Noch zu bezahlen', 'Zeigt, welche Rechnungen von Lieferanten noch offen sind, bis wann, und ob der Nutzer sie überweisen muss oder sie abgebucht werden. Ändert nichts.', z.object({ lieferant: name, nurNachsehen }), (f) => ({ command: 'unpaidBills', ...which({ name: f.lieferant }) })),
  ueberweisungen_vorbereiten: orders('fragt', 'Überweisungen', 'Bereitet Überweisungen für offene Belege in Lexware vor. An die Bank geht nichts.', z.object({ lieferant: name }), (f) => ({ command: 'prepareTransfers', ...which({ name: f.lieferant }) })),
  steuernummer_merken: orders('fragt', 'Steuernummer', 'Merkt sich die Steuernummer des Betriebs für Überweisungen ans Finanzamt.', z.object({ nummer: z.string() }), (f) => {
    const number = f.nummer.trim();
    if (!isTaxNumber(number)) throw new Error('Eine Steuernummer hat 10 bis 13 Ziffern.');
    return { command: 'taxNumber', number };
  }),

  // Kontakte
  kontakt_anlegen: orders('fragt', 'Neuer Kontakt', 'Legt einen neuen Kunden oder Lieferanten an.', z.object({ name: z.string().min(1).describe('Ohne Anrede'), rolle: z.enum(['kunde', 'lieferant']), art: z.enum(['firma', 'person']).describe('Wer für seinen Betrieb kauft, ist immer eine Firma, auch ein Einzelunternehmer. Nur an Firmen entsteht eine E-Rechnung. person: nur Privatleute'), anrede: z.enum(['Herr', 'Frau', 'keine']), ...anschrift }), (f) => ({ command: 'addContact', name: f.name, role: f.rolle === 'kunde' ? 'customer' : 'vendor', ...factsOf(f), ...given({ person: f.art === 'person' ? given({ salutation: f.anrede === 'keine' ? undefined : f.anrede }) : undefined }) })),
  kontakt_aendern: orders('fragt', 'Kontakt ändern', 'Ändert E-Mail-Adresse, Telefon oder Anschrift eines Kontakts. Was leer ist, bleibt.', z.object({ name, kundennummer: z.string().describe('Bei mehreren gleichen Namen, sonst leer'), ...anschrift }), (f) => ({ command: 'editContact', ...which({ name: f.name, nummer: f.kundennummer }), ...factsOf(f) })),
  kontakt_archivieren: orders('fragt', 'Kontakte archivieren', 'Legt doppelte Kontakte oder einen bestimmten ins Archiv oder holt einen zurück. Belege bleiben.', z.object({ aktion: z.enum(['doppelte_archivieren', 'einen_archivieren', 'zurueckholen']), name, kundennummer: z.string().describe('Bei mehreren gleichen Namen, sonst leer') }), (f) => ({ command: 'archiveContact', ...which({ name: f.name, nummer: f.kundennummer }), ...given({ back: yes(f.aktion === 'zurueckholen'), doubled: yes(f.aktion === 'doppelte_archivieren') }) })),

  // Merken, planen, rechnen
  vorschlaege_abstellen: define('merkt', 'Stellt ab, dass du etwas von dir aus vorschlägst, oder stellt es wieder an. Nimm es gleich, wenn der Nutzer solche Vorschläge nicht mehr will oder davon genervt ist, statt es nur zu versprechen. Mit „merken“ hielte sich das Programm nicht daran.', z.object({ was: z.array(z.enum(proposalNames)).min(1).describe('Nur, was er nennt. Will er gar keine Vorschläge mehr, nenn alle'), wieder: z.boolean().describe('true: wieder vorschlagen') }), ({ was, wieder }, { mutes }) => {
    if (!mutes) throw new Error('Das geht hier nicht.');
    const off = mutes.list(), changed = wieder ? was.filter((w) => off.includes(w)) : was;
    if (changed.length === 0) return { data: { hinweis: 'Das war gar nicht abgestellt. Sag ihm, dass du es ohnehin vorschlägst.' } };
    for (const what of changed) mutes.set(what, !wieder);
    return { data: { [wieder ? 'wiederAn' : 'abgestellt']: changed.map((w) => proposals[w].what), hinweis: wieder ? 'Bestätige es in einem Satz.' : 'Bestätige es in einem Satz. Sag dazu, dass es auf dem Merkzettel steht und er es dort löschen kann, wenn er die Vorschläge wieder will.' } };
  }),
  voranmeldung_merken: define('merkt', 'Merkt sich, wer die Umsatzsteuer-Voranmeldung abgibt. Nimm es, sobald der Nutzer das sagt, auch nebenbei, und wenn es sich ändert. „merken“ reicht dafür nicht. Rate nie: Weißt du es nicht, frag.', z.object({ wer: z.enum(['steuerberater', 'lexware', 'elster', 'niemand']).describe('steuerberater: die Kanzlei gibt sie ab. lexware oder elster: der Nutzer selbst. niemand: Das Finanzamt hat ihn von der Voranmeldung befreit'), bisTag: z.int().min(1).max(28).optional().describe('Nur beim Steuerberater und nur, wenn der Nutzer es sagt: bis zu welchem Tag im Monat die Kanzlei die Daten haben will') }), ({ wer, bisTag }, { setFiler }) => {
    if (!setFiler) throw new Error('Das geht hier nicht.');
    setFiler(wer === 'steuerberater' ? 'advisor' : wer === 'niemand' ? 'none' : wer, bisTag);
    return { data: { gemerkt: true, hinweis: wer === 'niemand' ? 'Bestätige es in einem Satz. Sag dazu, dass das nur mit einer Befreiung vom Finanzamt geht und die Umsatzsteuererklärung fürs Jahr trotzdem fällig ist. Im Zweifel fragt er seinen Steuerberater.' : wer !== 'steuerberater' ? 'Bestätige es in einem Satz.' : bisTag ? `Bestätige es in einem Satz und sag, dass du ihn kurz vor dem ${bisTag}. an die Daten erinnerst.` : 'Bestätige es in einem Satz und frag, bis zu welchem Tag im Monat die Kanzlei die Daten haben will. Dann erinnerst du ihn rechtzeitig.' } };
  }),
  merken: orders('fragt', 'Merkzettel', 'Merkt sich etwas Allgemeines, das keine Regel zum Buchen ist. Geht es um eine bestimmte Zahlung, nimm „umsatz_notieren“. Sonst auch dann, wenn der Nutzer sagt, du sollst dir etwas merken, und keinen Tag nennt. Schreib es so auf, wie du es dem Nutzer sagen würdest, mit du.', z.object({ text: z.string().min(1) }), ({ text }) => ({ command: 'remember', text })),
  wiedervorlage: define('merkt', 'Merkt sich, dass du an einem Tag von selbst auf etwas zurückkommst. Der Nutzer liest den Text mit: Sprich ihn darin mit du an und schreib nie „der Nutzer“.', z.object({ tag: day, text: z.string().min(5).max(1000) }), ({ tag: day, text }, { today, followUps }) => {
    if (day <= today) throw new Error('Der Tag muss in der Zukunft liegen.');
    followUps.add(day, text);
    return { data: { angelegt: german(day), hinweis: 'Der Nutzer sieht das im Gespräch nicht. Sag ihm, an welchem Tag du dich meldest.' } };
  }),
  wiedervorlagen: define('merkt', 'Zeigt alle Wiedervorlagen. Mit einer Nummer streicht es diese.', z.object({ streichen: z.int().describe('Nummer, sonst 0') }), ({ streichen }, { followUps }) => ({ data: { ...(streichen > 0 ? { gestrichen: followUps.remove(streichen) } : {}), liste: followUps.list().map((f) => ({ nummer: f.id, tag: f.day, text: f.text })) } })),
  nachschlagen: define('antwortet', 'Sucht in der Wissenssammlung, was bei Buchhaltung, Steuern und Lexware Office gilt und warum. Fragt der Nutzer nach einem Warum, einer Grenze, einer Frist, einem Steuersatz, ob er etwas darf oder muss, oder wie etwas erfasst wird, oder geht es um Kurtaxe oder Bettensteuer, sieh hier nach, bevor du antwortest, auch wenn du es zu wissen glaubst: Grenzen und Ausnahmen verwechselt man leicht. Antworte kurz und in eigenen Worten. Schreib ganz ans Ende [Quelle: kennung] mit den Kennungen, auf die du dich stützt, sonst nichts: Der Nutzer sieht darunter die Quellen mit Datum zum Anklicken. Schreib nie selbst eine Adresse oder einen Paragrafen als Quelle. Passt kein Ergebnis zur Frage, schreib [Quelle: keine] und sag, dass du dazu keine Quelle hast.', z.object({ frage: z.string().min(2).describe('Worum es geht, in ein paar Wörtern, auch wie der Nutzer es sagt. Bei Kurtaxe und Bettensteuer mit dem Ort oder Bundesland, falls er eins nennt, etwa „Kurtaxe Binz“') }), ({ frage }, { found, today, said }) => {
    // Übersetzt die KI die Frage in Fachworte, trifft sie manchmal das falsche. Das passendste Thema zu den Worten des Nutzers ist deshalb immer dabei.
    const names = [...new Set([...searchTopics(frage), ...searchTopics(said(), 1)])], places = guestTaxesFor(frage);
    if (places) {
      found?.(['kurtaxe_bettensteuer']);
      return { data: { wissen: (['kurtaxe_bettensteuer', 'kurtaxe'] as const).map((name) => ({ kennung: name, text: topics[name].text })), ...(places.length > 0 ? { orte: places } : { ueberblick: guestTaxOverview(frage), hinweis: 'Fragt der Nutzer, was das ist oder wo es gilt, erklär Kurtaxe und Bettensteuer zusammen in wenigen Sätzen und nenn zu beidem bekannte Orte. Der Überblick ist nicht vollständig: Fehlt ein Ort, den er nennt, sag, dass du es für ihn nicht weißt, nicht, dass dort nichts zu zahlen ist. Geht es um eine Rechnung und der Ort fehlt, frag danach.' }) } };
    }
    found?.(names);
    return { data: names.length > 0 ? { wissen: names.map((name) => ({ kennung: name, thema: topics[name].title, text: topics[name].text })), ...(names.includes('verspaetet') ? { voranmeldungFaelligAm: filingDays(today) } : {}), ...(names.includes('steuertermine') ? { termine: taxDays(today) } : {}) } : { wissen: [], hinweis: 'Dazu findest du nichts. Such einmal mit einem anderen Wort. Bleibt es dabei, sag dem Nutzer, dass du dazu keine Quelle hast.' } };
  }),
  fallstricke: define('antwortet', 'Prüft die Zahlen des Betriebs auf bekannte Fallstricke, die später teuer werden: Grenze für Kleinunternehmer, fehlende Rücklage für Steuern, zu niedriger Beitrag zur Krankenkasse, Gewerbesteuer, nur ein Auftraggeber, und was sich vor Jahresende noch lohnen kann. Nimm es, wenn der Nutzer fragt, worauf er achten soll, wie das Jahr läuft oder ob er Geld zurücklegen muss. Es sind Schätzungen: Verweise immer an die Steuerberatung und nenne nie einen Betrag, den er zahlen muss. Schreib ans Ende [Quelle: kennung].', z.object({}), async (_, { pitfalls }) => { const found = await pitfalls(); return { data: { gefunden: found.map((p) => ({ kennung: p.topic, text: p.text })), ...(found.length === 0 ? { hinweis: 'Aus den gebuchten Zahlen lässt sich zu keinem Fallstrick etwas sagen. Das heißt nicht, dass alles in Ordnung ist, denn in Lexware steht vielleicht noch nicht alles.' } : {}), ...(found.some((p) => p.topic === 'steuer_ruecklage') ? {} : { ruecklage: 'Fragt der Nutzer, ob er genug für die Steuer zurückgelegt hat, sagt das Ergebnis dazu nichts aus, erwähne es dann gar nicht. Sag nur, dass du es nicht weißt: Es hängt von seinem ganzen Einkommen ab, und du kennst seine Rücklage nicht. Schlag „steuer_ruecklage“ nach und sag ihm, wann die nächste Vorauszahlung kommt und was er seine Steuerberatung fragen soll.' }) } }; }),
  rechnen: define('antwortet', 'Rechnet genau, etwa „3 * 1.250,00 + 2 * 180 * 0,30“. Kommazahlen immer mit Komma: 1.035 ist eintausendfünfunddreißig. Die Umsatzsteuer in einem Bruttopreis: „0,80 * 7 / 107“ bei 7 %, „0,80 * 19 / 119“ bei 19 %. Welcher Satz gilt, sagt „nachschlagen“, denn die Sätze haben sich geändert.', z.object({ aufgabe: z.string() }), ({ aufgabe }) => ({ data: { ergebnis: calculate(aufgabe).toLocaleString('de-DE', { maximumFractionDigits: 6 }) } })),
  datum: define('antwortet', 'Zählt Tage zu einem Datum dazu oder zieht sie ab.', z.object({ tag: day, tage: z.int().min(-3660).max(3660) }), ({ tag: from, tage }) => { const day = shiftDay(from, tage); return { data: { tag: day, wochentag: new Date(`${day}T12:00:00Z`).toLocaleDateString('de-DE', { weekday: 'long', timeZone: 'UTC' }) } }; }),
  gespraech: define('antwortet', 'Sucht in älteren Nachrichten dieses Gesprächs nach einem Wort. Zahlen darin können überholt sein.', z.object({ wort: z.string().min(2) }), ({ wort }, { search }) => ({ data: { nachrichten: search(wort).map((m) => `${m.by === 'user' ? 'Nutzer' : 'Du'}: ${m.text}`) } })),

  // Laufendes
  plan_festhalten: define('merkt', 'Hält die Schritte eines Auftrags fest, der aus mehreren Teilen besteht, damit keiner verloren geht, auch wenn dazwischen Fragen kommen. Ersetzt den bisherigen Plan. Leer: Der Nutzer will den Rest nicht mehr.', z.object({ schritte: z.array(z.string().min(1)).max(12).describe('Je Schritt ein kurzer Satz mit allem, was du dafür wissen musst, in der richtigen Reihenfolge') }), ({ schritte }, { plan }) => ({ data: { offen: plan.keep(schritte) } })),
  schritt_erledigt: define('merkt', 'Hakt einen Schritt aus dem Plan ab, sobald er laut Ergebnis erledigt ist oder der Nutzer ihn nicht mehr will.', z.object({ nummer: z.int().positive() }), ({ nummer }, { plan }) => ({ data: { offen: plan.finish(nummer) } })),
  ergebnis_abholen: define('antwortet', 'Gibt dir, was im Hintergrund fertig geworden ist, während du arbeitest. Mit dem Bescheid kommt das Ergebnis von selbst.', z.object({}), (_, { results }) => ({ shown: results() })),
  offen: define('antwortet', 'Zeigt dir, was auf ein Ja wartet, was läuft und was ansteht.', z.object({}), (_, { works }) => ({ data: { offen: works.list().map((w) => ({ kennung: w.id, was: w.text, stand: w.state })) } })),
  frage_bejahen: define('zeigt', 'Nur wenn der Nutzer die offene Frage eben mit Ja beantwortet und noch etwas angefügt hat, etwa „ja passt, und die anderen auch“. Führt aus, wozu er Ja gesagt hat. Danach machst du mit dem Rest seines Satzes weiter.', z.object({ kennung: z.string().describe('Aus „offen“') }), async ({ kennung }, { works }) => ({ shown: await works.accept(kennung) })),
  zuruecknehmen: define('merkt', 'Nimmt eine Frage oder einen Auftrag zurück, mit der Kennung aus „offen“.', z.object({ kennung: z.string() }), ({ kennung }, { works }) => ({ data: { ergebnis: works.withdraw(kennung) } })),
  weitermachen: define('merkt', 'Nur nach einem Halt des Nutzers: macht mit dem Unterbrochenen und Anstehenden weiter. Mit „verwerfen“ räumt es stattdessen alles davon ab.', z.object({ verwerfen: z.boolean() }), ({ verwerfen }, { works }) => ({ data: { ergebnis: works.goOn(verwerfen) } })),
};

/** Damit lässt sich ein Kunde verärgern oder etwas Fertiges verlieren. Die KI darf es vorschlagen, muss dann aber sagen, warum. */
const grave = ['zahlungserinnerung', 'beleg_verschicken', 'entwurf_fertigstellen', 'entwurf_loeschen', 'beleg_weiterfuehren', 'angebot_beantwortet', 'abschlag_berechnen', 'schlussrechnung', 'serienrechnung', 'serie_aendern', 'rechnung_stornieren', 'gutschrift', 'forderung_ausbuchen', 'rueckzahlung_buchen', 'zuordnung_loesen', 'beleg_doppelt_loeschen', 'erechnung_reklamieren', 'kontakt_aendern', 'kontakt_archivieren'];
const why = {
  auftrag: z.string().describe('Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag'),
  begruendung: z.string().describe('Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat'),
};
export const tools: Record<string, Tool> = Object.fromEntries(Object.entries(catalog).map(([name, tool]) => [name, grave.includes(name) ? { ...tool, justified: true, fields: z.object({ ...why, ...tool.fields.shape }) } : tool]));
