import { isDeposit } from './cash.ts';
import { countedInMonth, isCredit, isExpense, isIncome, unpaid, type Entry } from './books.ts';
import { euro, type Receipt } from './decide.ts';
import { hasNoPrivate } from './legalForm.ts';
import { german } from './day.ts';
import { filingDay } from './filingDay.ts';
import { monthLabel, shiftDay, shiftMonth } from './period.ts';
import { companyKey } from './rules.ts';

/** Etwas, das später teuer wird, wenn es niemand rechtzeitig sagt. `key` merkt sich Belegritter, damit er es nur einmal von sich aus sagt. `topic` ist das Thema zum Nachlesen. */
export interface Pitfall { key: string; topic: string; text: string }
export interface PitfallFacts {
  today: string;
  entries: Entry[];
  transactions: { date: string; name: string; purpose: string; cents: number }[];
  /** Für Kleinunternehmer gelten Umsatzgrenzen. */
  smallBusiness: boolean;
  /** Der Betrieb weist keine Umsatzsteuer aus, als Kleinunternehmer oder weil seine Leistungen steuerfrei sind. */
  taxFree: boolean;
  /** GmbH und Ähnliche zahlen eigene Steuern, und ihre Geschäftsführung ist anders versichert. */
  company: boolean;
  /** Freie Berufe zahlen keine Gewerbesteuer und müssen nie bilanzieren. */
  freelance?: boolean;
  /** Er macht schon eine Bilanz. */
  balance?: boolean;
  /** Im letzten Jahr ist etwas als Werbung gebucht. */
  advertised?: boolean;
  /** Dieses Jahr ist etwas als freie Mitarbeit gebucht. */
  freelancers?: boolean;
  /** Er bucht Tageseinnahmen aus der Kasse. */
  till?: boolean;
}

const thousand = 100_000;
/** Mehr Gewinn verpflichtet ein Gewerbe zur Buchführung, sobald das Finanzamt es mitteilt, § 141 AO. */
const profitLimit = 80 * thousand;
/** Bis zu diesem Gewinn gibt es den Investitionsabzugsbetrag, § 7g EStG. */
const deductionLimit = 200 * thousand;
/** Darunter lohnt sich der Hinweis auf offene Rechnungen nicht. */
const worthPaying = 50_000;
/** Darunter fällt kaum Einkommensteuer an, denn der Grundfreibetrag liegt seit 2026 bei 12.348 € (§ 32a EStG). */
const worthTaxing = 15 * thousand;
/** Freibetrag der Gewerbesteuer, § 11 GewStG. */
const tradeTaxFree = 2_450_000;
/** So viel vom Einkommen verlangt eine gesetzliche Kasse mindestens, mit Abstand nach unten. Mehr als die Bemessungsgrenze zählt nicht, 2027 sind das 6.375 € im Monat (§ 3 SVBezGrV 2027). */
const healthShare = 0.1, healthCapCents = 630_000;
/** „Im Wesentlichen nur für einen Auftraggeber“ heißt in der Praxis fünf Sechstel der Einnahmen. */
const oneCustomer = 5 / 6;

/** So nennt der Verwendungszweck ein Elftel der Umsatzsteuer, das für die Dauerfristverlängerung im Voraus fällig ist. */
const isVatDeposit = ({ name, purpose }: { name: string; purpose: string }) => /sondervorausz/i.test(purpose)
  // „1/11“ allein ist auch die erste von elf Raten bei irgendwem.
  || /(?<!\d)1\s?\/\s?11(?!\d)/.test(purpose) && (/finanzamt|finanzkasse/i.test(name) || /umsatzst|\bu(?:ms?\.?)?[\s-]?st\b/i.test(purpose));
const healthFund = /\b(aok|barmer|techniker krankenkasse|tk|dak|ikk|bkk|kkh|hkk|hek|knappschaft|sbk|krankenkasse)\b/i;
const advice = 'Sprich das bitte bald mit deinem Steuerberater an.';
const about = (cents: number) => `rund ${(Math.round(cents / 10_000) * 100).toLocaleString('de-DE')} €`;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/** Ab so viel weniger lohnt sich der Antrag beim Finanzamt, und ab da senkt auch eine gesetzliche Kasse den Beitrag. */
const muchLess = 3 / 4;

function yearOf({ entries, transactions, taxFree }: PitfallFacts, year: string) {
  const counted = countedInMonth(entries, year), signed = (e: Entry) => (isCredit(e.type) ? -1 : 1) * e.grossCents;
  const income = counted.filter((e) => isIncome(e.type)), paid = transactions.filter((t) => t.date.startsWith(year) && t.cents < 0);
  // Ohne die Steuer je Beleg bleibt es eine Schätzung. Sie liegt eher zu niedrig als zu hoch.
  const surplusCents = Math.round((sum(income.map(signed)) - sum(counted.filter((e) => isExpense(e.type)).map(signed))) / (taxFree ? 1 : 1.19));
  return {
    income, surplusCents, paid, months: new Set(counted.flatMap((e) => (e.date ? [e.date.slice(0, 7)] : []))).size,
    // Für die Grenze zählt, was angekommen ist.
    receivedCents: sum(income.map((e) => (isCredit(e.type) ? -1 : 1) * (e.grossCents - (e.openCents ?? 0)))),
    prepaid: paid.some((t) => /finanzamt|finanzkasse/i.test(t.name) && /eink|\best\b/i.test(t.purpose)),
  };
}

/**
 * Führt diese Rechnung einen Kleinunternehmer über eine Grenze? Dann ist es zu spät, wenn sie erst bezahlt ist (§ 19 Abs. 1 UStG, Abschnitt 19.1 Abs. 2 und 3 UStAE).
 * Offene Rechnungen zählen mit, denn sie können noch dieses Jahr bezahlt werden.
 */
export function crossesLimit(entries: Entry[], today: string, cents: number): string | undefined {
  const received = (year: string) => sum(countedInMonth(entries, year).filter((e) => isIncome(e.type)).map((e) => (isCredit(e.type) ? -1 : 1) * e.grossCents));
  const year = today.slice(0, 4), before = received(year), after = before + cents, passes = (limit: number) => before <= limit && after > limit;
  const started = !entries.some((e) => e.date && e.date < year), reach = `Mit dieser Rechnung kommst du dieses Jahr auf ${about(after)}, wenn alle bezahlt werden.`, ask = 'Frag vorher bitte deinen Steuerberater.';
  if (passes(100 * thousand)) return `${reach} Über 100.000 € endet die Kleinunternehmerregelung sofort: Schon diese Rechnung braucht dann Umsatzsteuer. ${ask}`;
  if (!passes(25 * thousand)) return undefined;
  return `${reach} Über 25.000 € brauchst du ab Januar Umsatzsteuer auf deinen Rechnungen.${started ? ' Hast du erst dieses Jahr gegründet, schon auf dieser.' : ''} ${ask}`;
}

/** Was an Silvester verfällt oder im Februar fällig ist, kommt vor allem anderen, denn von selbst sagt er höchstens einen Hinweis am Tag. */
const withDeadline = ['bezahlen', 'kasse-voraus', 'jahresende', 'zuschlaege', 'feier', 'geschenke', 'mindestlohn', 'elftel'];
const urgentFirst = (found: Pitfall[]) => {
  const rank = (p: Pitfall) => { const at = withDeadline.indexOf(p.key.split(':')[0]!); return at < 0 ? withDeadline.length : at; };
  return found.sort((a, b) => rank(a) - rank(b));
};

/**
 * Ab 2027 müssen Lieferanten mit mehr als 800.000 € Umsatz im Vorjahr E-Rechnungen schicken, § 27 Abs. 38 UStG. Bis 250 € reicht jede Rechnung, § 33 UStDV.
 * Für Leistungen aus 2026 dürfen alle bis zum 30.6.2027 noch PDF oder Papier schicken, laut Bundesfinanzministerium. Wann geleistet wurde, steht nicht verlässlich fest, deshalb nennt der Hinweis die Ausnahme.
 * Den Umsatz sieht Belegritter nicht. Er fragt deshalb nur bei Firmen wie GmbH oder KG nach, sonst käme der Hinweis bei jedem Handwerker.
 */
export function onlyPdf({ kind, supplier, date, grossCents, positions, taxOnMe, electronic, readBy, told }: Receipt): Pitfall | undefined {
  if (kind !== 'invoice' || !supplier || !date || date < '2027-01-01' || (grossCents ?? 0) <= 25_000 || electronic || taxOnMe || readBy || told) return undefined;
  if (!hasNoPrivate(supplier) || !positions.some((p) => p.taxPercent > 0)) return undefined;
  return { key: `nur-pdf:${supplier.toLowerCase()}`, topic: 'erechnung_fehlt', text: `Die Rechnung von ${supplier.replace(/\.$/, '')} über ${euro(grossCents!)} ist keine E-Rechnung. Seit Januar müssen größere Lieferanten eine schicken, sobald es mehr als 250 € sind. Kleinere haben dafür noch ein Jahr länger Zeit. ${date <= '2027-06-30' ? 'Geht es um Ware oder Arbeit aus 2026, ist die Rechnung so noch in Ordnung. Sonst gilt: ' : ''}Ist das eine große Firma, bitte sie am besten schriftlich um eine E-Rechnung. Ob es sonst um deine Vorsteuer geht, besprich mit deinem Steuerberater.` };
}

/** Der eigene Beitrag fürs Fitnessstudio ist privat, § 12 Nr. 1 EStG. Für Angestellte bleibt er steuerfrei, wenn der Betrieb selbst den Vertrag hat und es höchstens 50 € im Monat sind, § 8 Abs. 2 Satz 11 EStG. Nur der Name des Lieferanten zählt, denn Hotels und Bauherren schreiben auch von Fitnessräumen. */
export function gym({ kind, supplier }: Pick<Receipt, 'kind' | 'supplier'>): Pitfall | undefined {
  if (kind !== 'invoice' || !/(?<!\p{L})(?:fitness|gym(?!\p{L}))/iu.test(supplier ?? '') || /geräte|equipment|shop|handel/i.test(supplier!)) return undefined;
  return { key: `fitness:${supplier!.toLowerCase()}`, topic: 'fitnessstudio', text: `Die Rechnung von ${supplier!.replace(/\.$/, '')} klingt nach einem Fitnessstudio. Dein eigener Beitrag ist in aller Regel privat und keine Ausgabe deines Betriebs. Ist er für deine Angestellten und der Vertrag läuft auf den Betrieb, kann er bis 50 € im Monat steuerfrei sein, zusammen mit anderen Extras. Frag im Zweifel deinen Steuerberater.` };
}

const inCash = /(?<!\p{L})(?:barzahlung|in bar|bar (?:bezahlt|erhalten|zahlbar|zu zahlen)|zahlbar bar)(?!\p{L})/iu;
/** „Keine Barzahlung“ meint das Gegenteil. */
const noCash = /(?<!\p{L})(?:kein|ohne|nicht)\p{L}* (?:\p{L}+ )?(?:barzahlung|in bar)(?!\p{L})|barzahlung[^.\n]{0,25} (?:nicht|ausgeschlossen)(?!\p{L})/iu;
/** Barzahlungen über 10.000 € sind Betrieben ab dem 10.7.2027 verboten, Art. 80 der Verordnung (EU) 2024/1624, und nicht mehr absetzbar, § 4 Abs. 5 Satz 1 Nr. 14 EStG. Er sagt es schon einen Monat vorher, denn oft liegt die Rechnung da, bevor bezahlt wird. */
export function bigCash({ kind, supplier, date, grossCents = 0 }: Pick<Receipt, 'kind' | 'supplier' | 'date' | 'grossCents'>, text: string): Pitfall | undefined {
  if (kind !== 'invoice' || !supplier || !date || date < '2027-06-10' || grossCents <= 1_000_000 || !inCash.test(text) || noCash.test(text)) return undefined;
  return { key: `bargeld:${supplier.toLowerCase()}:${date}`, topic: 'bargeldgrenze', text: `Auf der Rechnung von ${supplier.replace(/\.$/, '')} über ${euro(grossCents)} steht etwas von Barzahlung. ${date < '2027-07-10' ? 'Ab dem 10. Juli dürfen' : 'Seit dem 10. Juli 2027 dürfen'} Betriebe höchstens 10.000 € in bar bezahlen, auch nicht mehr in mehreren Teilen. Zahlst du mehr in bar, kannst du die Ausgabe nicht absetzen. Überweise den Betrag bitte lieber. Hast du schon bar bezahlt, sprich mit deinem Steuerberater.` };
}

/** Arbeiten an Gebäuden, so eng gefasst, dass Material und eine Autolackierung nicht dazuzählen. */
const buildingWork = /(?<!\p{L})(?:bauleistung(?:en)?|(?:maler|dachdecker|dach|fliesen|estrich|putz|trockenbau|maurer|beton|zimmer|abbruch|elektro|installations|dämm|fassaden|pflaster|erd|bau|umbau|ausbau|renovierungs|sanierungs)arbeiten|(?:dach|bad|fassaden|altbau|gebäude)sanierung|(?:elektro|heizungs|sanitär)installation)(?!\p{L})/iu;
/**
 * Wer Bauleistungen über 5.000 € im Jahr von einem Betrieb bezieht, muss 15 % für dessen Finanzamt einbehalten und haftet dafür, wenn keine Freistellungsbescheinigung vorliegt, §§ 48 und 48a EStG.
 * Nennt die Rechnung die Bescheinigung, bleibt er still, denn dann liegt sie meist bei. Zur Grenze zählt alles, was der Betrieb im selben Jahr berechnet hat.
 */
export function buildingTax({ id, kind, supplier, number, date, grossCents = 0 }: Pick<Receipt, 'id' | 'kind' | 'supplier' | 'number' | 'date' | 'grossCents'>, text: string, today: string, expenses: Entry[] = []): Pitfall | undefined {
  if (kind !== 'invoice' || !supplier || !date || date < shiftDay(today, -90) || grossCents <= 0) return undefined;
  // Dieselbe Rechnung liegt manchmal zweimal da und zählt trotzdem nur einmal.
  const others = expenses.filter((e) => e.id !== id && !(number && e.number === number) && isExpense(e.type) && e.status !== 'voided' && e.date?.startsWith(date.slice(0, 4)) && companyKey(e.name) === companyKey(supplier));
  const yearCents = grossCents + sum(others.map((e) => (isCredit(e.type) ? -1 : 1) * e.grossCents));
  if (Math.max(grossCents, yearCents) <= 500_000) return undefined;
  if (!buildingWork.test(text) || /freistellungsbescheinigung|§ ?48 ?b/i.test(text)) return undefined;
  return { key: `bauabzug:${supplier.toLowerCase()}:${date.slice(0, 4)}`, topic: 'bauabzugsteuer', text: `Die Rechnung von ${supplier.replace(/\.$/, '')} über ${euro(grossCents)} klingt nach Arbeiten an einem Gebäude.${grossCents > 500_000 ? '' : ` Mit seinen anderen Rechnungen sind es im Jahr ${date.slice(0, 4)} schon ${euro(yearCents)}, und ab mehr als 5.000 € gilt eine besondere Regel.`} Ist das für deinen Betrieb, lass dir vor dem Bezahlen die Freistellungsbescheinigung des Handwerkers geben. Ohne sie musst du 15 % der Rechnung einbehalten und an sein Finanzamt zahlen, sonst kann das Finanzamt das Geld von dir verlangen. Hast du schon bezahlt oder bekommst du keine Bescheinigung, sprich gleich mit deinem Steuerberater.` };
}

/** Sucht in den Zahlen des Jahres nach den bekannten Fallstricken, das Dringendste zuerst, und danach, was sich in dieser Jahreszeit lohnen kann. Er schätzt nur und verweist immer an die Steuerberatung. */
export function pitfallsFor(facts: PitfallFacts): Pitfall[] {
  const { today, entries, smallBusiness, taxFree, company, freelance = false, balance = false } = facts, year = today.slice(0, 4), before = String(Number(year) - 1);
  const now = yearOf(facts, year), last = yearOf(facts, before), found: Pitfall[] = [], month = today.slice(5, 7);
  const add = (key: string, topic: string, text: string) => { found.push({ key: `${key}:${year}`, topic, text }); };

  if (smallBusiness) {
    const got = now.receivedCents, started = !entries.some((e) => e.date && e.date < year);
    if (last.receivedCents > 25 * thousand) add('klein-vorjahr', 'kleinunternehmer_wechsel', `Letztes Jahr hast du ${about(last.receivedCents)} eingenommen. Über 25.000 € bist du seit Januar kein Kleinunternehmer mehr und musst Umsatzsteuer auf deine Rechnungen schreiben. In Lexware bist du noch als Kleinunternehmer eingestellt. ${advice}`);
    else if (got > 100 * thousand) add('klein-100', 'kleinunternehmer_wechsel', `Du hast dieses Jahr ${about(got)} eingenommen. Über 100.000 € gilt die Kleinunternehmerregelung sofort nicht mehr, schon ab der Rechnung, die darüber führte. Schreib keine weitere Rechnung ohne Umsatzsteuer, bevor du mit deinem Steuerberater gesprochen hast.`);
    else if (got > 80 * thousand) add('klein-80', 'kleinunternehmer_wechsel', `Du hast dieses Jahr ${about(got)} eingenommen. Bei 100.000 € endet die Kleinunternehmerregelung sofort, mitten im Jahr. ${advice}`);
    else if (got > 25 * thousand) add('klein-25', 'kleinunternehmer_wechsel', `Du hast dieses Jahr ${about(got)} eingenommen. Damit bist du ab Januar kein Kleinunternehmer mehr und brauchst dann Umsatzsteuer auf deinen Rechnungen.${started ? ' Hast du erst dieses Jahr gegründet, gilt das sogar schon jetzt.' : ''} Sprich bitte bald mit deinem Steuerberater darüber, auch über neue Preise und den Vorsteuerabzug.`);
    else if (got > 20 * thousand) add('klein-20', 'kleinunternehmer_wechsel', `Du hast dieses Jahr ${about(got)} eingenommen und näherst dich der Grenze von 25.000 € für Kleinunternehmer.${started ? ' Hast du erst dieses Jahr gegründet, endet die Regelung dort sofort.' : ' Darüber brauchst du ab dem nächsten Jahr Umsatzsteuer auf deinen Rechnungen.'} ${advice}`);
  }

  const funds = now.paid.filter((t) => healthFund.test(t.name)), fundMonths = new Set(funds.map((t) => t.date.slice(0, 7))).size;
  // Zahlt der Betrieb Löhne, gehen die Beiträge für Angestellte an dieselben Kassen.
  const paysWages = ({ paid }: { paid: PitfallFacts['transactions'] }) => paid.some((t) => /\b(gehalt|lohn|löhne|minijob)/i.test(`${t.name} ${t.purpose}`));
  const wages = paysWages(now) || new Set(funds.map((t) => t.name.toLowerCase())).size > 1;
  if (year === '2027' && !taxFree && month <= '03' && entries.some((e) => isExpense(e.type) && !isCredit(e.type) && e.date?.startsWith(year))) add('erechnung', 'erechnung_fehlt', 'Seit dem 1. Januar müssen größere Lieferanten anderen Unternehmen in Deutschland E-Rechnungen schicken, auch Tankstelle oder Baumarkt, sobald es mehr als 250 € sind. Bitte sie darum, wenn nur eine PDF kommt, denn für die Vorsteuer brauchst du eine ordentliche Rechnung. Heb die Datei so auf, wie sie kommt. Ein Ausdruck reicht nicht. Bist du bei einer Rechnung unsicher, frag deinen Steuerberater.');
  if (wages && today.slice(5) >= '11-01' && today.slice(5) < '12-24') add('feier', 'betriebsfeier', 'Feierst du mit deinen Leuten Weihnachten? Für bis zu zwei Feiern im Jahr bleiben je Mitarbeiter und Feier 110 € steuerfrei, wenn alle kommen dürfen. Schreib auf, wer da war, denn die Kosten werden durch alle geteilt, die gekommen sind. Wie der Rest versteuert wird, besprich mit deinem Steuerberater.');
  if (wages && month === '12') add('zuschlaege', 'zuschlaege', 'Arbeitet bei dir jemand an den Feiertagen? Zuschläge für Angestellte sind dann bis zu bestimmten Grenzen steuerfrei, an Weihnachten und an Heiligabend ab 14 Uhr bis 150 % des Stundenlohns, an Silvester ab 14 Uhr und an Neujahr bis 125 %. Schreib die Stunden auf und besprich mit deinem Steuerberater, wie sie in die Lohnabrechnung kommen.');
  // Verrechnet Lexware sie im Dezember nicht, bleibt das Geld beim Finanzamt liegen, § 48 Abs. 4 UStDV.
  const deposit = sum(last.paid.filter(isVatDeposit).map((t) => -t.cents)), dueDay = filingDay(`${before}-12`, true);
  if (deposit > 0 && !taxFree && today <= dueDay) add('elftel', 'sondervorauszahlung', `Letztes Jahr hast du dem Finanzamt ${euro(deposit)} als Sondervorauszahlung zur Umsatzsteuer gezahlt. Achte darauf, dass sie in deiner Voranmeldung für Dezember abgezogen ist, sonst zahlst du zu viel. Bis zum ${german(dueDay)} ist auch die neue Sondervorauszahlung für ${year} fällig. Sie meldest du bei ELSTER an. Fehlt der Abzug oder bist du unsicher, frag deinen Steuerberater.`);
  // Anfang Januar ist noch kein Lohn abgebucht, das Vorjahr zeigt trotzdem, dass jemand angestellt ist.
  const staff = wages || paysWages(last);
  if (staff && today >= '2026-12-15' && today < '2027-03-01') add('mindestlohn', 'mindestlohn', 'Ab dem 1. Januar 2027 beträgt der Mindestlohn 14,60 € je Stunde, und im Minijob sind bis zu 633 € im Monat erlaubt. Bekommt jemand bei dir einen festen Betrag im Monat, rechne nach, ob er für die Stunden noch reicht. Sonst muss der Lohn hoch oder die Stundenzahl runter. Besprich die Änderung mit deinem Steuerberater oder wer deine Löhne abrechnet.');
  if (staff && month <= '03') add('krank', 'krank_erstattung', 'War in deinem Team jemand krank? Mit höchstens 30 Angestellten bekommst du einen großen Teil des weitergezahlten Lohns von der Krankenkasse zurück, auch bei Minijobs. Das gibt es nur auf Antrag. Frag deinen Steuerberater oder wer deine Löhne abrechnet, ob die Anträge gestellt sind.');
  if (wages && month >= '05' && month <= '07') add('urlaub', 'extras_angestellte', 'Bald ist Urlaubszeit. Du kannst deinen Angestellten einen Zuschuss zum Urlaub zahlen, bis zu 156 € im Jahr und etwas mehr für Ehepartner und Kinder. Dafür übernimmst du pauschal 25 % Lohnsteuer. Den Kindergarten darfst du sogar steuerfrei bezahlen, zusätzlich zum Lohn. Besprich mit deinem Steuerberater, was sich für euch lohnt.');
  if (now.income.length > 0 && today.slice(5) >= '11-15' && today.slice(5) < '12-24') add('geschenke', 'geschenke', 'Schenkst du deinen Kunden etwas zu Weihnachten? Achte auf die Grenze: Bekommt eine Person im Jahr mehr als 50 €, zählt nichts davon als Ausgabe, auch nicht die ersten 50 €. Schreib auf, wer was bekommt. Wie Geschenke versteuert werden, besprich mit deinem Steuerberater.');
  // § 146b AO: Wer 2026 darüber lag, braucht die Kasse ab 2028, danach gilt der 1. Juli des Folgejahres. Steuerfreie Umsätze zählen meist nicht mit.
  const turnover = sum(last.income.map((e) => (isCredit(e.type) ? -1 : 1) * e.grossCents)) / 1.19;
  if (['2027', '2028'].includes(year) && !taxFree && turnover > 100 * thousand && (facts.till || facts.transactions.some(isDeposit))) add('kassenpflicht', 'kassenpflicht', `Kassierst du noch ohne elektronische Kasse? Letztes Jahr hattest du mehr als 100.000 € Umsatz. Waren davon mindestens 12.000 € in bar, brauchst du ${year === '2027' ? 'ab dem 1. Januar 2028' : 'spätestens ab dem 1. Juli 2028'} eine mit Sicherheitseinrichtung (TSE). Schau dich in Ruhe um, bevor alle eine wollen. Ob es dich trifft, besprich mit deinem Steuerberater.`);
  if (facts.freelancers) add('frei', 'scheinselbststaendig', 'Bei dir arbeiten freie Mitarbeiter mit. Arbeitet jemand davon nach deinen Anweisungen und fest eingebunden wie ein Angestellter, kann die Rentenversicherung ihn als angestellt einstufen. Dann zahlst du Sozialbeiträge nach, auch für frühere Jahre. Ein Vertrag allein schützt davor nicht, es zählt, wie ihr wirklich zusammenarbeitet. Bist du unsicher, besprich das am besten mit deinem Steuerberater.');
  if (facts.advertised && month <= '03') add('ksk', 'kuenstlersozialabgabe', 'Du hast letztes Jahr Geld für Werbung ausgegeben. Waren darunter mehr als 1.000 € für Selbstständige, die Grafik, Fotos, Texte oder deine Website gestaltet haben, will die Künstlersozialkasse das bis zum 31. März wissen. Rechnungen einer GmbH zählen nicht. Ob es dich betrifft, besprich bitte mit deinem Steuerberater.');
  // § 122a AO: Der Normalfall gilt für Bescheide ab 2027. Neu ist er nur im ersten Jahr, und die Bescheide kommen meist erst nach dem Winter.
  if (year === '2027' && month <= '06' && entries.length > 0) add('bescheid', 'steuerbescheid_postfach', 'Gibst du deine Steuererklärung selbst bei ELSTER ab? Dann kommt der Steuerbescheid ab diesem Jahr meist nicht mehr mit der Post, sondern in dein Postfach dort. Die Frist für einen Einspruch läuft auch, wenn du ihn nicht liest. Prüf bitte, ob bei ELSTER deine aktuelle E-Mail-Adresse steht, damit dich die Nachricht erreicht. Macht das deine Steuerberatung, frag sie, ob der Bescheid zu ihr geht.');
  if (company) return urgentFirst(found);

  const good = now.surplusCents >= worthTaxing;
  // Bei einer Bilanz zählt eine Rechnung auch unbezahlt.
  const owed = entries.filter((e) => isExpense(e.type) && !isCredit(e.type) && unpaid.includes(e.status) && (e.openCents ?? 0) > 0), owedCents = sum(owed.map((e) => e.openCents!));
  if (month === '12' && good && !balance && owedCents >= worthPaying) {
    // Der Überschuss oben zählt die offenen Rechnungen schon als Ausgabe. Bleiben sie offen, ist der Gewinn höher.
    const over = !freelance && now.surplusCents <= profitLimit && now.surplusCents + owedCents / (taxFree ? 1 : 1.19) > profitLimit;
    add('bezahlen', 'vor_silvester_zahlen', `In Lexware ${owed.length === 1 ? 'steht noch eine Rechnung eines Lieferanten' : `stehen noch ${owed.length} Rechnungen von Lieferanten`} über ${about(owedCents)} als offen. Bezahlst du ${owed.length === 1 ? 'sie' : 'sie alle'} bis zum 31. Dezember, ${owed.length === 1 ? 'senkt sie' : 'senken sie'} deinen Gewinn noch dieses Jahr, sonst erst im nächsten.${over ? ' Bleiben sie offen, liegt dein Gewinn vielleicht über 80.000 €, und ab da kann das Finanzamt bei einem Gewerbe eine Bilanz verlangen.' : ''} Besprich mit deinem Steuerberater, ob es sich lohnt, auch noch etwas vorzuziehen, das du nächstes Jahr ohnehin brauchst, zum Beispiel für 1.000 €. Bei größeren Anschaffungen zählt nur die Abschreibung.`);
  }
  const yearEnd = month >= '11' && now.surplusCents >= 2 * worthTaxing;
  if (yearEnd) {
    // Die Versicherung braucht Zeit zum Antworten, und bezahlt sein muss es bis Silvester.
    add('kasse-voraus', 'krankenkasse_voraus', 'Dein Jahr läuft gut. Beiträge zu deiner eigenen Kranken- und Pflegeversicherung kannst du für die nächsten Jahre vorauszahlen. Bis zum Dreifachen eines Jahresbeitrags mindern sie deine Einkommensteuer schon dieses Jahr, wenn du bis Silvester zahlst. Das Geld ist dann erst einmal weg. Besprich mit deinem Steuerberater, ob es sich lohnt, und frag deine Versicherung, ob sie es annimmt.');
    add('jahresende', 'abschreibung', `Das Jahr ist bald vorbei, und es bleiben ${about(now.surplusCents)}. ${balance ? 'Besprich mit deinem Steuerberater, ob du eine Anschaffung, die ohnehin ansteht, noch dieses Jahr machst.' : 'Besprich mit deinem Steuerberater, ob es sich lohnt, jetzt noch zum Beispiel 1.000 € auszugeben: für Material, Werbung oder Software, die du nächstes Jahr ohnehin brauchst. Noch dieses Jahr bezahlt, senkt das deinen Gewinn schon jetzt.'} Frag auch nach deinen Computern, falls du sie noch über drei Jahre abschreibst: Das geht auch in einem Jahr.`);
    if (now.surplusCents <= deductionLimit) add('geraet', 'geraet_im_voraus', 'Planst du für die nächsten drei Jahre eine größere Anschaffung, etwa eine Maschine oder ein Fahrzeug für den Betrieb? Dann kann bis zur Hälfte der geplanten Kosten schon den Gewinn dieses Jahres mindern, auch wenn du noch nichts bestellt hast. Das nennt sich Investitionsabzugsbetrag. Fährst du ein Fahrzeug auch privat, klär vor dem Kauf, was das an Steuern kostet. Besprich mit deinem Steuerberater, ob es sich lohnt.');
  }
  if (good && !now.prepaid) add('steuer', 'steuer_ruecklage', `Das Jahr läuft gut: Bisher bleiben dir nach deinen Belegen ${about(now.surplusCents)} übrig. ${now.paid.length > 0 ? 'Eine Vorauszahlung für die Einkommensteuer sehe ich auf deinem Konto nicht.' : 'Zahlst du schon Einkommensteuer voraus? Dein Konto habe ich dafür noch nicht gelesen.'} Leg jetzt Geld dafür zurück, sonst kommen Nachzahlung und Vorauszahlung später auf einmal. Frag deinen Steuerberater, ob du freiwillig vierteljährlich vorauszahlen solltest.`);
  else if (good && last.months >= 6 && last.surplusCents > 0 && now.surplusCents > 1.25 * last.surplusCents) add('mehr', 'steuer_ruecklage', `Dieses Jahr bleiben dir bisher ${about(now.surplusCents)}, letztes Jahr waren es ${about(last.surplusCents)}. Deine Vorauszahlungen richten sich vermutlich noch nach dem alten Gewinn. Leg den Unterschied zurück und frag deinen Steuerberater, ob du sie anpassen lassen solltest.`);

  // Viele Betriebe buchen ein bis zwei Monate später. Verglichen wird deshalb nur, was schon vollständig sein dürfte.
  const until = shiftMonth(today.slice(0, 7), -2).slice(5), early = (y: string) => yearOf({ ...facts, entries: entries.filter((e) => e.date && e.date.slice(5, 7) <= until) }, y);
  if (month >= '05' && now.prepaid && last.months >= 6 && last.surplusCents >= worthTaxing) {
    const [less, more] = [early(year), early(before)];
    if (new Set(less.income.map((e) => e.date!.slice(0, 7))).size >= Number(until) - 1 && more.surplusCents >= worthTaxing / 3 && less.surplusCents < muchLess * more.surplusCents) add('weniger', 'vorauszahlung_senken', `Dieses Jahr läuft es wohl schwächer: Von Januar bis ${monthLabel(`${year}-${until}`)} ${less.surplusCents > 0 ? `bleiben dir nach deinen gebuchten Belegen ${about(less.surplusCents)}` : 'bleibt dir nach deinen gebuchten Belegen nichts übrig'}, im gleichen Zeitraum davor waren es ${about(more.surplusCents)}. Trotzdem zahlst du Einkommensteuer voraus. Du kannst das Finanzamt bitten, die Vorauszahlungen zu senken. Dann hast du wieder etwas Luft. Bist du freiwillig gesetzlich versichert, kann mit dem neuen Bescheid auch dein Kassenbeitrag sinken. Besprich mit deinem Steuerberater, ob es sich lohnt.`);
  }

  if (good && !wages && fundMonths >= 3) {
    const paidCents = -sum(funds.map((t) => t.cents)) / fundMonths, earned = now.surplusCents / Number(today.slice(5, 7));
    if (paidCents < healthShare * Math.min(earned, healthCapCents)) add('kasse', 'krankenkasse_selbst', `Deine Krankenkasse bekommt im Monat ${about(paidCents)}. Für das, was dir dieses Jahr bleibt, wirkt das wenig. Bist du gesetzlich versichert, rechnet sie mit dem Steuerbescheid nach und fordert den Rest auf einmal. Leg Geld zurück und sprich mit deiner Krankenkasse und deinem Steuerberater.`);
  } else if (good && !wages && funds.length === 0) add('kasse-privat', 'krankenkasse_selbst', 'Zahlst du deine Krankenkasse vom privaten Konto und bist gesetzlich versichert? Dann denk daran: Verdienst du mehr, als du ihr gemeldet hast, fordert sie nach dem Steuerbescheid den Unterschied nach. Das gilt auch, wenn aus dem Nebenberuf mehr geworden ist. Frag lieber jetzt bei der Kasse und deinem Steuerberater nach.');

  if (!freelance && now.surplusCents > tradeTaxFree) add('gewerbe', 'gewerbesteuer', `Bisher bleiben dir dieses Jahr ${about(now.surplusCents)}. Über 24.500 € Gewinn fällt für Gewerbe auch Gewerbesteuer an, für freie Berufe nicht. Sie kommt mit eigenem Bescheid von deiner Gemeinde. Frag deinen Steuerberater, was du dafür zurücklegen solltest.`);

  const customers = Map.groupBy(now.income.filter((e) => e.type === 'invoice' && e.name && !/sammel|laufkund/i.test(e.name)), (e) => e.name), all = sum(now.income.map((e) => e.grossCents));
  const [name, main = []] = [...customers].sort((a, b) => sum(b[1].map((e) => e.grossCents)) - sum(a[1].map((e) => e.grossCents)))[0] ?? [];
  if (name && !wages && all >= 5 * thousand && sum(main.map((e) => e.grossCents)) >= oneCustomer * all && new Set(main.map((e) => e.date?.slice(0, 7))).size >= 4) add('ein-kunde', 'rente_selbst', `Fast alle deine Einnahmen kommen dieses Jahr von ${name}. Wer auf Dauer nur einen Auftraggeber hat und niemanden angestellt, muss oft in die Rentenversicherung einzahlen, und die fordert auch rückwirkend. ${advice}`);

  if (!freelance && !balance && now.surplusCents > 70 * thousand) add('bilanz', 'bilanzpflicht', `Bisher bleiben dir dieses Jahr ${about(now.surplusCents)}. Ab mehr als 80.000 € Gewinn kann das Finanzamt bei einem Gewerbe eine Bilanz verlangen. ${advice}`);
  return urgentFirst(found);
}
