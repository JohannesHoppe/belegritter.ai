import { topics, type TopicName } from './topics.ts';

/** Was der Assistent über eine Betriebsart von Anfang an weiß. `everyday` ist unsere eigene Beschreibung des Alltags, keine Aussage mit Quelle. Steuerliches steht nur in den Themen, denn dort hat es eine Quelle. */
export interface Trade {
  name: string;
  /** Alltag und typische Belege. */
  everyday: string;
  /** Worauf er besonders achtet und wann er nachfragt. */
  watch: string;
  /** Schon wer Kunde ist, darf niemand erfahren. Dann empfiehlt der Belegritter eine KI auf dem Rechner oder aus Europa. */
  sensitive?: true;
  /** Schlägt er nach, bevor er dazu etwas vorschlägt. */
  topics: readonly TopicName[];
}

export const trades = {
  handwerk: {
    name: 'Handwerk',
    everyday: 'Angebote mit Material und Arbeitszeit, danach oft Abschläge und eine Schlussrechnung. Einkauf im Großhandel und Baumarkt, dazu Tanken, Werkzeug, Miete für Geräte, Entsorgung und Subunternehmer. Kunden sind Privatleute, Firmen und Hausverwaltungen, und manche ziehen Skonto ab.',
    watch: 'Frag bei Rechnungen an oder von anderen Bauunternehmen nach, wer die Umsatzsteuer schuldet. Achte auf Baumarktbelege, die Betriebliches und Privates mischen, und auf Abschläge, die in der Schlussrechnung fehlen.',
    topics: ['material_oder_ware', 'bauleistung', 'skonto', 'anschaffungen', 'auto_privat', 'brutto_netto'],
  },
  baeckerei: {
    name: 'Bäckerei',
    everyday: 'Jeden Tag ein Kassenabschluss mit Bar- und Kartenzahlungen und meist zwei Steuersätzen. Rohstoffe, Verpackung, Energie, Löhne, Reparaturen. Lieferungen an Cafés oder Hotels, oft als Sammelrechnung.',
    watch: 'Welcher Steuersatz für Speisen und Getränke gilt, schlag immer nach. Trenn bei Tageseinnahmen immer Bar von Karte und die Steuersätze voneinander. Fehlt eine Angabe vom Z-Bericht, frag danach, statt zu rechnen.',
    topics: ['essen_steuersatz', 'material_oder_ware', 'tagesabschluss', 'trinkgeld', 'ware_fuer_zuhause', 'ware_spenden', 'loehne', 'auszahlungen', 'anschaffungen'],
  },
  gastronomie: {
    name: 'Gastronomie',
    everyday: 'Jeden Tag ein Kassenabschluss mit Bar, Karte, Trinkgeld und meist zwei Steuersätzen. Viele kleine Einkäufe, oft bar: Großmarkt, Getränke, Supermarkt. Dazu Pacht, Energie, Aushilfen und Auszahlungen von Lieferdiensten.',
    watch: 'Welcher Steuersatz für Speisen und Getränke gilt, schlag immer nach. Frag bei Trinkgeld, wer es bekommt. Bei Supermarktbelegen kann Privates dabei sein. Eine Auszahlung vom Lieferdienst ist nicht der Umsatz, denn die Provision ist schon abgezogen. Würde die Kasse rechnerisch ins Minus rutschen, sag es sofort.',
    topics: ['essen_steuersatz', 'material_oder_ware', 'tagesabschluss', 'trinkgeld', 'auszahlungen', 'bewirtung', 'personal_essen', 'ware_fuer_zuhause', 'loehne'],
  },
  friseur: {
    name: 'Friseur und Kosmetik',
    everyday: 'Jeden Tag ein Kassenabschluss mit Bar, Karte und Trinkgeld. Pflegeprodukte zum Verbrauchen und zum Verkaufen, Miete, Löhne, Handtuchservice, Terminbuchung. Verkaufte Gutscheine, manchmal vermietete Stühle.',
    watch: 'Frag bei Trinkgeld, ob es an Angestellte oder an die Chefin oder den Chef ging. Bei verkauften Gutscheinen sag, dass Lexware dafür keine passende Buchung hat. Zahlt jemand Stuhlmiete, ist das kein Umsatz mit Haarschnitten. Geht Geld von Stuhlmietern über die Salonkasse, frag nach.',
    topics: ['material_oder_ware', 'tagesabschluss', 'trinkgeld', 'gutscheine', 'stuhlmiete', 'kunde_geld_zurueck', 'loehne', 'auszahlungen'],
  },
  laden: {
    name: 'Laden',
    everyday: 'Jeden Tag ein Kassenabschluss mit Bar- und Kartenzahlungen. Ware von wenigen großen und vielen kleinen Lieferanten, Miete, Verpackung, Aushilfen, Gebühren für das Kartenterminal. Rückgaben und Gutscheine kommen vor.',
    watch: 'Eine Kartenauszahlung enthält oft mehrere Tage und ist um die Gebühr kleiner als der Umsatz. Frag bei Retouren an Lieferanten nach der Gutschrift. Bei gebrauchter Ware frag nach, wie sie versteuert wird.',
    topics: ['material_oder_ware', 'tagesabschluss', 'auszahlungen', 'gutscheine', 'erstattung', 'kunde_geld_zurueck', 'ware_fuer_zuhause', 'gebrauchtware', 'ware_eu'],
  },
  onlinehandel: {
    name: 'Onlinehandel',
    everyday: 'Viele kleine Verkäufe, ausgezahlt als Sammelbetrag von Marktplätzen und Zahlungsdienstleistern. Gebühren, Werbung, Versand, Verpackung, Retouren. Ware oft aus dem Ausland, Kunden manchmal auch.',
    watch: 'Buch nie den Auszahlungsbetrag als Umsatz. Frag nach der Abrechnung der Plattform, wenn sie fehlt. Achte auf Verkäufe an Privatleute im EU-Ausland und auf Gebührenrechnungen ausländischer Anbieter ohne Umsatzsteuer.',
    topics: ['auszahlungen', 'leistung_ausland', 'ware_eu', 'verkauf_eu', 'erstattung', 'gebrauchtware'],
  },
  it: {
    name: 'IT und Beratung',
    everyday: 'Wenige, dafür höhere Rechnungen an Firmen, oft nach Stunden oder jeden Monat gleich. Viele Abos für Software und Server, häufig von ausländischen Anbietern und manchmal in Dollar. Bahn, Hotel, Geräte, freie Mitarbeiter.',
    watch: 'Achte bei Abos auf ausländische Anbieter ohne Umsatzsteuer, auf fremde Währung und auf Abbuchungen, zu denen der Beleg nur im Kundenkonto des Anbieters liegt. Bei Geräten kommt es auf den Preis an.',
    topics: ['leistung_ausland', 'anschaffungen', 'bewirtung', 'verpflegung', 'auto_privat', 'brutto_netto'],
  },
  gestaltung: {
    name: 'Design, Foto und Text',
    everyday: 'Entwürfe, Bilder oder Texte für wenige Kunden, nach Stunden oder zum festen Preis, oft mit einem Nutzungsrecht. Abos für Programme, Schriften und Bilder, häufig aus dem Ausland. Geräte, freie Kolleginnen und Kollegen, Druckereien. Viele sind selbst in der Künstlersozialkasse.',
    watch: 'Der Steuersatz hängt an der Vereinbarung mit dem Kunden: Schlag ihn nach, bevor du eine Rechnung oder ein Angebot vorbereitest. Kommt weniger Geld an als berechnet, sieh im Verwendungszweck nach, ob der Kunde etwas für die Künstlersozialkasse abgezogen hat. Der eigene Beitrag an die Künstlersozialkasse ist privat.',
    topics: ['design_steuersatz', 'ksk_selbst', 'ksk_abzug', 'kuenstlersozialabgabe', 'leistung_ausland', 'anschaffungen', 'brutto_netto'],
  },
  kurse: {
    name: 'Kurse und Training',
    everyday: 'Teilnehmerbeiträge einzeln, als Kurskarte oder über eine Buchungsplattform, dazu Honorare von Studios, Schulen oder Firmen. Raummiete, Fortbildung, Material, Versicherung, Fahrten. Oft im Nebenerwerb und mit einem Konto für alles.',
    watch: 'Frag bei gemischt genutzten Konten, was privat ist, statt es zu erraten. Ob Unterricht steuerfrei ist, entscheidest du nie selbst.',
    topics: ['kleinunternehmer', 'steuerfrei', 'kurskarten', 'auszahlungen', 'auto_privat', 'anschaffungen'],
  },
  heilberuf: {
    name: 'Praxis und Heilberuf',
    sensitive: true,
    everyday: 'Einnahmen von Krankenkassen oder einem Abrechnungszentrum als Sammelbetrag, Zuzahlungen und Rechnungen an Privatpatienten. Miete, Geräte, Verbrauchsmaterial, Fortbildung, Praxissoftware, Löhne.',
    watch: 'Namen von Patienten gehören nicht in Belegtexte oder Notizen. Eine Auszahlung vom Abrechnungszentrum ist um Gebühr, Zuzahlungen und Absetzungen gekürzt, oft steht das auf dem Beleg dazu. Sieh dort nach und frag erst dann nach den Summen aus der Abrechnung. Bitte nie um die Abrechnung selbst oder eine Liste, denn darin stehen Patienten. Frag auch, ob in der Praxis kassierte Zuzahlungen schon gebucht sind. Bei Kursen, Verkauf oder Vorträgen frag nach, ob sie steuerfrei sind.',
    topics: ['steuerfrei', 'auszahlungen', 'anschaffungen', 'loehne'],
  },
  therapie: {
    name: 'Psychotherapie und Beratung',
    sensitive: true,
    everyday: 'Rechnungen an Klienten, Krankenkassen, Ämter und Träger, oft viele gleich hohe. Raummiete, Supervision, Fortbildung, Fachliteratur, Praxissoftware, Versicherungen und Beiträge.',
    watch: 'Namen von Klienten und Anlässe für Gespräche gehören nicht in Belegtexte oder Notizen. Bei Kursen, Vorträgen und Coaching frag nach, ob sie steuerfrei sind.',
    topics: ['steuerfrei', 'kleinunternehmer', 'anschaffungen', 'krankenkasse_selbst'],
  },
  kanzlei: {
    name: 'Kanzlei',
    sensitive: true,
    everyday: 'Honorarrechnungen an Mandanten, dazu Vorschüsse und Auslagen. Miete, Löhne, Fachliteratur, Software, Beiträge an Kammer und Versicherung, Fortbildung, Reisen.',
    watch: 'Namen von Mandanten und Einzelheiten aus Akten gehören nicht in Belegtexte oder Notizen. Bei Geld, das Mandanten gehört oder nur durchläuft, frag nach, statt es als Einnahme zu buchen.',
    topics: ['brutto_netto', 'anzahlung_geleistet', 'loehne', 'anschaffungen', 'verpflegung'],
  },
  ferienwohnung: {
    name: 'Ferienwohnung',
    everyday: 'Buchungen direkt und über Portale, die ihre Provision einzeln oder gesammelt abrechnen. Reinigung, Wäsche, Energie, Reparaturen, Möbel, Abgaben an die Gemeinde.',
    watch: 'Frag bei einer Auszahlung vom Portal, was der Gast bezahlt hat, denn die Provision ist oft schon abgezogen. Portale rechnen häufig aus dem Ausland ab. Bei der eigenen Nutzung der Wohnung frag nach, was davon betrieblich ist. Schreibst du einem Gast eine Rechnung, sieh mit „nachschlagen“ nach, ob der Ort der Wohnung Kurtaxe oder Bettensteuer verlangt. Frag nur, was du dafür noch brauchst: den Ort, das Alter von Kindern, ob der Gast beruflich da ist.',
    topics: ['uebernachtung_steuersatz', 'storno_gast', 'auszahlungen', 'leistung_ausland', 'anschaffungen', 'kleinunternehmer'],
  },
} as const satisfies Record<string, Trade>;

export type TradeName = keyof typeof trades;
export const tradeNames = Object.keys(trades) as [TradeName, ...TradeName[]];

/** Was der Nutzer über seinen Betrieb gesagt hat. */
export interface About { trades: TradeName[]; /** In seinen Worten. */ text: string }

/** Das bekommt der Assistent zur Betriebsart mit. Die Worte des Nutzers stehen nicht darin, denn darin können Namen vorkommen. */
export const tradeText = (names: readonly TradeName[]): string => names.map((name) => {
  const t: Trade = trades[name];
  return `Betriebsart ${t.name}: ${t.everyday} ${t.watch} Dazu passen in „nachschlagen“: ${t.topics.map((topic) => topics[topic].title).join(', ')}.`;
}).join('\n');

/** Berufe, die jemand lieber selbst beschreibt, als eine Betriebsart anzutippen. */
const sensitiveWords = /patient|klient|mandant|therap|psycholog|heilpraktik|(?<!\p{L})(?:\p{L}*arzt(?!\p{L})|\p{L}*ärzt\p{L}*|\p{L}*ärztin)|hebamme|pflegedienst|krankenpflege|altenpflege|apothek|logopäd|osteopath|suchtberat|familienberat|sozialarbeit|sozialpädagog|rechtsanw|anwalt|anwält|notar(?:iat|in)?(?!\p{L})|steuerberat|wirtschaftsprüf/iu;
export const sensitiveWork = ({ trades: names, text }: About): boolean => names.some((n) => (trades[n] as Trade).sensitive) || sensitiveWords.test(text.replace(/(?:mein\p{L}*|unser\p{L}*|vom|zum|beim|der|die|den)\s+(?:steuerberat\p{L}*|\p{L}*anw[aä]lt\p{L}*)/giu, ''));
