/** Ein Thema zum Nachschlagen. `sources` sind Artikel der Lexware-Hilfe und Gesetze, in denen jede Aussage des Textes steht. */
export interface Topic { title: string; text: string; sources: readonly string[] }

export const addressOf = (source: string): string => /^\d/.test(source) ? `https://help.lexware.de/de-form/articles/${source}` : `https://www.gesetze-im-internet.de/${source}.html`;

const invoicesAbroad = '548215-wie-erfasse-ich-fremdleistungen-13b-in-der-eu-als-ausgabe';
const payout = '548916-auszahlungen-von-zahlungsdienstleistern-verbuchen-stripe-ebay-etsy-mollie-amazon-etc';
const register = '601480-registrierkasse-kassentagesabschluss-buchen-inklusive-kartenzahlungen-und-trinkgeld';

/** Was für viele Betriebe gilt. Der Assistent schlägt es nach, wenn es darum geht, damit nicht alles mit jeder Nachricht mitgeht. */
export const topics = {
  tagesabschluss: {
    title: 'Tagesabschluss der Kasse',
    text: 'Bar und Karte sind zwei Belege. Bar: Kategorie Einnahmen, je Steuersatz ein Posten, am Tag des Abschlusses per Kasse bezahlt. Karte: ein eigener Beleg je Zahlungsdienstleister, offen bis zur Gutschrift auf dem Bankkonto, denn erst dann gilt das Geld als zugeflossen. Behält der Dienstleister Gebühren ein, ist die Differenz eine Gebühr des Zahlungsverkehrs. Der Z-Bericht gehört an beide Belege.',
    sources: [register],
  },
  material_oder_ware: {
    title: 'Material oder Ware',
    text: 'Es gibt zwei getrennte Konten. „Materialeinkauf“ ist, was der Betrieb verarbeitet oder verbraucht, etwa Holz in einer Schreinerei. „Wareneinkauf“ ist, was er unverändert weiterverkauft, etwa Ware für den Onlineshop. Stehen beide auf einer Rechnung, bekommt jeder Posten seine eigene Kategorie. Im Zweifel entscheidet die Steuerkanzlei.',
    sources: ['873365-das-richtige-buchungskonto-finden-per-kategorie-oder-stichwort'],
  },
  trinkgeld: {
    title: 'Trinkgeld',
    text: 'Entscheidend ist, wer es bekommt. Geht es an Angestellte, sind es „Durchlaufende Posten“, beim Eingang und bei der Auszahlung. Kartentrinkgeld nur, wenn es sich jedem zuordnen lässt. Sonst ist es Einnahme mit Umsatzsteuer, und die Auszahlung an Angestellte ist Arbeitslohn. Trinkgeld für den Chef selbst ist immer Einnahme mit Umsatzsteuer.',
    sources: [register],
  },
  auszahlungen: {
    title: 'Auszahlungen von Zahlungsdienstleistern und Plattformen',
    text: 'Eine Auszahlung fasst Verkäufe, einbehaltene Gebühren und Rückerstattungen zusammen. Einnahme ist deshalb der volle Verkaufspreis und nicht der Betrag auf dem Konto. Alle Belege werden zusammen der Auszahlung zugeordnet, der Rest ist Gebühr. Rückerstattungen an Kunden brauchen vorher einen Beleg als Einnahmenminderung. Schuldet der Empfänger die Umsatzsteuer auf die Gebühren selbst (Hinweis „Steuerschuldnerschaft des Leistungsempfängers“), braucht die Gebühr einen eigenen Ausgabenbeleg, etwa mit der Kategorie Fremdleistungen §13b. Vermittelt eine Plattform Unterkünfte und zieht ihre Provision ab, sind es zwei Belege: der volle Betrag der Gastrechnung als Einnahme und die Provision als Ausgabe.',
    sources: [payout],
  },
  bewirtung: {
    title: 'Bewirtung',
    text: 'Essen mit Geschäftspartnern: Kategorie Bewirtungskosten (mit Geschäftspartnern). Lexware teilt selbst in 70 % abziehbar und 30 % nicht abziehbar, die Vorsteuer zählt ganz. Der Beleg braucht einen genauen Anlass („Geschäftsessen“ reicht nicht) und die Namen aller Teilnehmer. Essen nur mit Angestellten: Kategorie Bewirtungskosten (nur MA), voll abziehbar. Kaffee, Kekse oder ein belegtes Brötchen in der Besprechung sind keine Bewirtung, sondern Aufmerksamkeiten.',
    sources: ['548227-was-sind-bewirtungskosten', '548207-wie-erfasse-ich-bewirtungskosten-als-ausgabe'],
  },
  geschenke: {
    title: 'Geschenke an Kunden und Geschäftspartner',
    text: 'Bis 10 € sind es Streuwerbeartikel, voll abziehbar und ohne Namen. Bis 50 € je Person und Jahr sind Geschenke abziehbar. Es zählt der Nettobetrag, bei Kleinunternehmern der Bruttobetrag, und alle Geschenke des Jahres an dieselbe Person zusammen. Über 50 € ist nichts davon abziehbar, auch nicht die ersten 50 €. Am Beleg muss stehen, wer beschenkt wurde.',
    sources: ['547918-geschenke-an-geschaftspartner-innen-und-kund-innen'],
  },
  gutscheine: {
    title: 'Gutscheine',
    text: 'Für verkaufte oder verschenkte Gutscheine an Kunden hat Lexware Office keine passende Buchung und gibt keine Empfehlung. Das bucht die Steuerberatung außerhalb um. Gutscheine für Angestellte: Kategorie Sachzuwendungen, ohne Steuer, mit Name und Anlass in der Notiz. Steuerfrei sind 50 € im Monat für alle Sachbezüge zusammen, zu einem persönlichen Anlass wie einem Geburtstag zusätzlich 60 €. Ein Euro mehr, und der ganze Betrag ist steuerpflichtig. Einen Gutschein für den eigenen Betrieb erfasst man als sonstige Ausgabe, beim Einlösen den vollen Einkauf und dazu eine Ausgabenminderung über den Gutschein.',
    sources: ['547932-wie-buche-ich-gutscheine'],
  },
  kleinunternehmer: {
    title: 'Kleinunternehmer',
    text: 'Rechnungen ohne Umsatzsteuer, dafür auch keine Vorsteuer aus Ausgaben. Das gilt, solange der Umsatz im Vorjahr höchstens 25.000 € und im laufenden Jahr höchstens 100.000 € beträgt. Wer im Jahr über 25.000 € kommt, weist ab dem nächsten Jahr Umsatzsteuer aus. Wer über 100.000 € kommt, sofort, schon mit der Rechnung, die darüber führt. Im Gründungsjahr gilt nur die Grenze von 25.000 €, ebenfalls sofort. E-Rechnungen müssen Kleinunternehmer nicht ausstellen. Eine Voranmeldung ist meist nicht nötig, außer etwa bei Leistungen aus dem Ausland, für die der Empfänger die Umsatzsteuer schuldet (§ 13b), oder bei versehentlich ausgewiesener Umsatzsteuer. Sie geht direkt über ELSTER, nicht über Lexware. Auch die Kategorie „Fremdleistungen §13b“ ist dort nicht auswählbar.',
    sources: ['548278-kleinunternehmerregelung', '548698-hast-du-die-umsatzgrenze-fur-die-kleinunternehmerregelung-uberschritten', '930554-stripe-verrechnungskonto-online-zahlungen-in-lexware-office-zuordnen'],
  },
  steuerfrei: {
    title: 'Steuerfreie Leistungen',
    text: 'Von der Umsatzsteuer befreit sind unter anderem Heilbehandlungen von Ärzten, Heilpraktikern und Physiotherapeuten, die dauerhafte Vermietung von Wohnräumen, die Vermittlung von Versicherungen und bestimmte Unterrichts- und Bildungsleistungen. Nicht befreit ist die kurzfristige Vermietung an Gäste, etwa eine Ferienwohnung: Sie hat 7 %, und was nicht unmittelbar dazugehört, hat seinen eigenen Satz. Für Befreites gibt es in der Regel keine Vorsteuer aus Ausgaben, und auf der Rechnung steht der Grund der Befreiung. Wer steuerfreie und steuerpflichtige Umsätze hat, muss die Vorsteuer aufteilen. Das kann Lexware Office nicht, solche Fälle gehören zur Steuerberatung.',
    sources: ['548150-mein-unternehmen-ist-umsatzsteuerbefreit-kann-ich-die-anwendung-trotzdem-nutzen', 'ustg_1980/__4', 'ustg_1980/__12'],
  },
  bauleistung: {
    title: 'Bauleistungen zwischen Bauunternehmen (§13b)',
    text: 'Beauftragt ein Bauunternehmen ein anderes, schuldet oft der Auftraggeber die Umsatzsteuer. Die eigene Rechnung dafür hat keine Umsatzsteuer und den Hinweis, dass der Empfänger sie schuldet (Einnahme, Kategorie Bauleistungen §13b). Die Rechnung eines Subunternehmers bekommt als Ausgabe ebenfalls die Kategorie Bauleistungen §13b, der Nettobetrag kommt ins Feld Betrag, und die 19 % sind vorbelegt. Zahlen muss der Auftraggeber die Steuer meist nicht: In derselben Voranmeldung steht sie einmal als Umsatzsteuer und einmal als Vorsteuer. Kleinunternehmer ziehen keine Vorsteuer ab, sie zahlen sie wirklich.',
    sources: ['548232-was-ist-eine-bauleistung-13b', '548212-wie-erfasse-ich-bauleistungen-13b-als-einnahme', '548214-wie-erfasse-ich-bauleistungen-13b-als-ausgabe', 'ustg_1980/__15', 'ustg_1980/__19'],
  },
  leistung_ausland: {
    title: 'Software, Werbung und andere Leistungen aus dem Ausland',
    text: 'Kommt die Rechnung eines ausländischen Unternehmens ohne Umsatzsteuer, schuldet sie meist der Empfänger in Deutschland. Das gilt nur für Leistungen, die hier steuerpflichtig sind, also nicht für ein Hotel im Ausland. Dafür gibt es Kategorien mit §13b, etwa Fremdleistungen, Lizenzen und Konzessionen, Werbung, Beratung und Fortbildung. Eingetragen wird der Nettobetrag, die 19 % sind vorbelegt. Steht auf der Rechnung dagegen ausländische Steuer, etwa vom Tanken oder aus dem Hotel, wird der volle Betrag mit Steuer „Keine“ erfasst. Diese Steuer ist keine Vorsteuer.',
    sources: [invoicesAbroad, '548234-was-sind-fremdleistungen-13b-ausserhalb-der-eu-drittland', '548117-verbuchung-von-lieferantenbelegen-mit-auslandischem-steuersatz', 'ustg_1980/__13b', 'ustg_1980/__3a'],
  },
  fremdwaehrung: {
    title: 'Belege in Dollar oder einer anderen fremden Währung',
    text: 'Lexware Office unterstützt keine Fremdwährungen, der Beleg wird in Euro erfasst. Weicht die Abbuchung vom erfassten Betrag ab, wählt man beim Zuordnen den Grund Währungsumrechnung. Für die Umsatzsteuer gilt eigentlich der Durchschnittskurs, den das Bundesfinanzministerium für den Monat bekannt gibt. Den Kurs der Bank kann das Finanzamt gestatten. Darauf kommt es an, wenn der Nutzer die Umsatzsteuer selbst schuldet (§ 13b) und sie nicht als Vorsteuer zurückbekommt, etwa als Kleinunternehmer.',
    sources: ['547961-lexware-office-paypal-umsatze-zuordnen', 'ustg_1980/__16'],
  },
  ware_eu: {
    title: 'Ware aus einem anderen EU-Land',
    text: 'Liefert ein Unternehmen aus einem anderen EU-Land Ware ohne Umsatzsteuer, ist das ein innergemeinschaftlicher Erwerb. Der Käufer schuldet die deutsche Umsatzsteuer und zieht sie zugleich als Vorsteuer ab. Kleinunternehmer und Betriebe mit nur steuerfreien Umsätzen bekommen sie nicht zurück. Für sie beginnt das erst bei mehr als 12.500 € solcher Einkäufe im Jahr, außer sie haben dem Lieferanten ihre USt-IdNr. genannt. Eingetragen wird der Rechnungsbetrag, die 19 % sind vorbelegt. Schweiz und Großbritannien gehören nicht zur EU.',
    sources: ['548213-der-innergemeinschaftliche-erwerb', 'ustg_1980/__1a', 'ustg_1980/__19'],
  },
  verkauf_eu: {
    title: 'Verkauf an Privatleute im EU-Ausland',
    text: 'Für Waren und elektronische Dienstleistungen gilt oft die Umsatzsteuer des Ziellands. Mit dem One-Stop-Shop meldet man sie einmal im Quartal beim Bundeszentralamt für Steuern statt in jedem Land. Lexware Office kennt die Steuersätze und stellt die Daten bereit, übertragen muss der Nutzer sie selbst.',
    sources: ['548511-one-stop-shop-verfahren-oss-uberblick-fur-umsatze-an-privatpersonen-im-eu-ausland'],
  },
  gebrauchtware: {
    title: 'Gebrauchtware und Differenzbesteuerung',
    text: 'Bei der Differenzbesteuerung wird nur der Unterschied zwischen Einkaufs- und Verkaufspreis versteuert, häufig bei gebrauchten Gegenständen. Lexware Office kann das nicht abbilden, es gehört zur Steuerberatung.',
    sources: ['548554-differenzbesteuerung'],
  },
  anzahlung_geleistet: {
    title: 'Anzahlung an einen Lieferanten',
    text: 'Geleistete Anzahlungen kann Lexware Office nicht richtig buchen. Liegt eine ordentliche Anzahlungsrechnung vor und ermittelt der Betrieb seinen Gewinn mit der EÜR, wird sie als eigener Beleg erfasst, bei einer Anschaffung auf deren Kategorie, sonst auf die passende Ausgabenkategorie. Von der Schlussrechnung erfasst man danach nur noch den Rest nach Abzug der Anzahlung. Die Steuerberatung sollte davon wissen.',
    sources: ['547980-geleistete-anzahlungen'],
  },
  erstattung: {
    title: 'Geld zurück vom Lieferanten, von Kasse oder Amt',
    text: 'Eine Erstattung ist keine Einnahme. Sie wird als Beleg vom Typ Ausgabenminderung erfasst, mit derselben Kategorie wie die ursprüngliche Ausgabe, und danach dem Zahlungseingang zugeordnet. Den Umsatz direkt einer Kategorie zuzuordnen genügt dafür nicht.',
    sources: ['548346-wie-erfasse-ich-eine-erstattung'],
  },
  darlehen: {
    title: 'Darlehen',
    text: 'Die Auszahlung ist keine Einnahme und die Tilgung keine Ausgabe, nur die Zinsen sind Kosten. Die Auszahlung bekommt die Kategorie Darlehen ohne Steuer. Eine Rate wird auf Tilgung und Darlehenszinsen aufgeteilt. Ein Darlehen, das der Betrieb jemand anderem gibt, kann Lexware Office nicht abbilden.',
    sources: ['548673-wie-erfasse-ich-mein-darlehen-kredit-und-die-dazugehorige-tilgung'],
  },
  forderungsausfall: {
    title: 'Rechnungen, die nie bezahlt werden',
    text: 'Zahlt ein Kunde sicher nicht mehr, etwa wegen Insolvenz, erfolgloser Pfändung oder Verjährung, wird die Forderung ausgebucht, immer der ganze offene Rest. Lexware führt die Rechnung danach als bezahlt. In der EÜR ändert sich nichts, weil nie Geld kam. Bei der Umsatzsteuer kommt es darauf an: Mit Ist-Versteuerung ist nichts zu korrigieren. Mit Soll-Versteuerung wird die gemeldete Steuer in dem Zeitraum berichtigt, in dem ausgebucht wird. Ist der schon gemeldet, braucht es eine berichtigte Voranmeldung. Kommt später doch Geld, wird es als Einnahme gebucht. Wer bilanziert, lässt das am besten die Steuerberatung bewerten.',
    sources: ['548869-uneinbringliche-forderungen-ausbuchen'],
  },
  skonto: {
    title: 'Skonto bei eigenen Rechnungen und Lieferanten',
    text: 'Der Beleg des Lieferanten wird immer mit dem vollen Betrag erfasst. Das Skonto kommt erst dazu, wenn die Zahlung zugeordnet wird. Für eigene Rechnungen steht es in der Zahlungsbedingung. Sie braucht die Platzhalter von Lexware für Fristen und Beträge, sonst gilt die Rechnung als sofort fällig.',
    sources: ['548862-eine-uberweisung-beim-erfassen-eines-belegs-vorbereiten-oder-direkt-ubermitteln', '548179-zahlungsbedingungen-und-skonto-in-lexware-office-hinterlegen'],
  },
  anschaffungen: {
    title: 'Geräte und andere Anschaffungen',
    text: 'Für die Grenzen zählt immer der Preis ohne Umsatzsteuer, auch bei Kleinunternehmern, die sie nicht zurückbekommen: 900 € mit 19 % sind 756,30 €, also unter 800 €. Ihre Grenze auf der Rechnung ist 952 €. Bis dahin schreiben sie den vollen gezahlten Preis sofort ab. Bis 250 € ist es sofort Ausgabe (Werkzeuge und Kleingeräte). Bis 800 € ist es ein geringwertiges Wirtschaftsgut, im Kaufjahr ganz abschreibbar. Über 800 € wird es über seine Nutzungsdauer abgeschrieben, bei Computern und Zubehör wahlweise auch sofort. Über 250 € kommt der Beleg allein auf eine Kategorie des Anlagevermögens, etwa Betriebs-und Geschäftsausstattung oder Geringwertige Wirtschaftsgüter. Steht noch anderes auf der Rechnung, braucht es zwei Belege. Danach erfasst der Nutzer selbst am Beleg die Anlage („Anlage erfassen“), sonst wird nichts abgeschrieben. Zubehör, das allein nicht nutzbar ist, zählt zum Hauptgerät.',
    sources: ['547908-gwg-oder-abschreibungspflichtig', '548146-geringwertige-wirtschaftsguter-gwg', '548642-wie-erfasse-ich-eine-anlage-mit-bezug-zu-einem-beleg', '548767-sofortabschreibung-bei-computer-und-zubehor'],
  },
  loehne: {
    title: 'Löhne, Krankenkasse und Lohnsteuer',
    text: 'Rechnet der Betrieb mit Lexware Lohn & Gehalt ab, sind die Personalkosten schon gebucht. Die Zahlungen an Angestellte, Krankenkasse und Finanzamt kommen dann auf die Kategorien der Gruppe „Zu zahlen“ oder zu den Belegen, die Lexware für Krankenkassen und Finanzamt anlegt. Für die ausgezahlten Löhne gibt es keinen Beleg, sie kommen auf „Nettogehälter“. Nichts davon auf die Kategorie Personal. Rechnet jemand anders die Löhne ab, kommt es auf die Methode an: Bei der Nettolohnmethode ist die Zahlung selbst die Ausgabe, mit einer Kategorie aus dem Bereich „Personal“. Welche Methode gilt, weiß die Steuerberatung.',
    sources: ['548777-wie-buche-ich-meine-personalkosten-in-lexware-office'],
  },
  auto_privat: {
    title: 'Fahrten mit dem eigenen Auto',
    text: 'Betriebliche Fahrten zählen 0,30 € je gefahrenem Kilometer, hin und zurück, mit einem Eigenbeleg (Tag, Beginn und Ende, Start, Ziel, Anlass, Kilometer). Damit sind alle Kosten des Autos abgegolten, auch das Tanken. Tankbelege dieses Autos zählen dann nicht noch einmal als Ausgabe. Parkgebühren kommen extra dazu. Der Weg von der Wohnung zum eigenen Laden oder Büro zählt anders: ab 2026 0,38 € je Kilometer der einfachen Strecke, einmal im Jahr beim Jahresabschluss. Ein Auto, das zu mehr als der Hälfte betrieblich fährt, gehört zum Betrieb. Dann gilt das alles nicht.',
    sources: ['548663-fahrtkosten-mit-dem-privaten-fahrzeug-buchen'],
  },
  firmenwagen: {
    title: 'Firmenwagen privat nutzen',
    text: 'Die private Nutzung ist eine Entnahme und erhöht den Gewinn. Berechnet wird sie mit der Prozentmethode (nur bei mehr als 50 % betrieblicher Nutzung) oder mit einem Fahrtenbuch. Bei GmbH und UG läuft sie stattdessen über die Lohnabrechnung.',
    sources: ['548221-prozentmethode-oder-fahrtenbuch-bei-der-privaten-fahrzeugnutzung'],
  },
  verpflegung: {
    title: 'Verpflegung unterwegs',
    text: 'Statt der Essensbelege zählen Pauschalen: 14 € bei mehr als 8 Stunden Abwesenheit, 14 € je An- und Abreisetag mit Übernachtung, 28 € je vollem Tag. Erfasst wird das als Eigenbeleg mit der Kategorie Verpflegungsmehraufwendungen, und als privat bezahlt, wenn sich der Nutzer das Geld nicht auszahlt.',
    sources: ['548402-verpflegungsmehraufwand'],
  },
  provision: {
    title: 'Provisionen und Abrechnungen durch den Kunden',
    text: 'Eine Abrechnungsgutschrift, bei der der Empfänger der Leistung statt des Leistenden abrechnet, kann Lexware Office nicht erstellen. Eine selbst außerhalb erstellte wird als Ausgabe mit der Kategorie Fremdleistungen erfasst. Eine Gutschrift vom Lieferanten ist etwas anderes, nämlich eine Ausgabenminderung.',
    sources: ['548188-provisionsabrechnung'],
  },
  brutto_netto: {
    title: 'Brutto- oder Nettorechnung',
    text: 'Privatkunden bekommen Preise mit Umsatzsteuer, Unternehmen Nettopreise mit der Steuer darunter. Der Gesamtbetrag ist gleich. E-Rechnungen gibt es in Lexware Office nur als Nettorechnung.',
    sources: ['548191-preise-auf-belegen-brutto-netto-oder-umsatzsteuerfreie-rechnungen'],
  },
  jahreswechsel: {
    title: 'Jahreswechsel in der Buchhaltung',
    text: 'Bis 31.12.: Konten mit Kontoauszug und Kassenbuch abgleichen, alle Belege erfassen, alle Umsätze zuordnen. Ab 1.1., vor der ersten Rechnung: Nummernkreis prüfen (Zahnrad, Nummernkreise). Lexware zählt weiter und beginnt nicht von selbst bei 1. Neu bei 1 nur mit Jahreszahl in der Nummer, etwa über den Platzhalter {JJJJ}. Auch ein Entwurf bekommt sofort eine Nummer. Ist das alte Jahr gebucht: Saldenvortrag je Bankkonto von Hand zum 1.1. eintragen, die übrigen mit „Saldenvorträge aktualisieren“, beides geht auch später und noch einmal. Danach das alte Jahr festschreiben, das lässt sich nicht zurücknehmen. Außerdem prüfen: Voranmeldung monatlich bei mehr als 9.000 € Umsatzsteuer im Vorjahr, Kleinunternehmer nur bis 25.000 € Umsatz im Vorjahr. Einen Knopf zum Abschließen gibt es nicht, das neue Jahr läuft einfach weiter.',
    sources: ['547923-checkliste-zum-jahreswechsel-2026-27-fur-deine-buchhaltung', '548680-jahreswechsel-so-gehst-du-mit-rechnungsnummern-richtig-um', '548684-jahreswechsel-vs-jahresabschluss', '548933-saldenvortrag-fur-bankkonten-erfassen', '548241-saldenvortrag-fur-bestandskonten'],
  },
  zehn_tage: {
    title: 'Regelmäßige Zahlungen um den Jahreswechsel (10-Tage-Regel)',
    text: 'Nur bei Einnahmenüberschussrechnung. Sonst zählt das Jahr, in dem das Geld fließt. Ausnahme: Eine regelmäßig wiederkehrende Zahlung wie Miete, Telefon oder Umsatzsteuer, die zwischen 22.12. und 10.1. fällig ist und auch gezahlt wird, zählt zu dem Jahr, zu dem sie gehört. Die Telefonrechnung für Dezember, abgebucht am 5.1., gehört ins alte Jahr. Eine einmalige Rechnung nie. Die Umsatzsteuer für Dezember, bis 10.1. gezahlt, gehört ins alte Jahr, mit Dauerfristverlängerung immer ins neue. Lexware macht das nicht von selbst. Weg laut Hilfe: den Beleg mit Zahlart Privat zum 31.12. als bezahlt eintragen, die Bankzahlung ausblenden und den Saldenvortrag des Kontos anpassen. Oder erst in der Steuererklärung korrigieren, dann in beiden Jahren. Welcher Weg passt, klärt die Steuerkanzlei.',
    sources: ['548279-10-tage-regelung-bei-eur'],
  },
  erechnung_pflicht: {
    title: 'E-Rechnung: ab wann Pflicht',
    text: 'Empfangen können muss sie jedes Unternehmen. Ausstellen ab 1.1.2027, wer 2026 mehr als 800.000 € Umsatz hatte, alle anderen ab 1.1.2028. Bis dahin gehen Papier und, wenn der Kunde einverstanden ist, PDF. Die Pflicht gilt nur zwischen Unternehmen in Deutschland. Keine E-Rechnung brauchen Rechnungen an Privatleute, bis 250 € brutto, Fahrausweise, Rechnungen ins Ausland und von dort. Kleinunternehmer müssen keine ausstellen. Behörden wollen eine XRechnung, dafür gehört ihre Leitweg-ID in den Kontakt. Lexware macht aus Rechnungen an Kunden, die als Firma angelegt sind, von selbst eine E-Rechnung, ab Version M und mit vollständiger Adresse. Eine PDF aus Word oder Excel ist keine.',
    sources: ['884601-e-rechnung-2027-was-du-jetzt-tun-musst', '886545-wann-brauchst-du-keine-e-rechnung-ausnahmen-von-der-e-rechnungspflicht'],
  },
  beleg_berichtigen: {
    title: 'Einen gebuchten Beleg zurücknehmen, berichtigen oder stornieren',
    text: 'Ein gebuchter Beleg, der noch nicht festgeschrieben und nicht exportiert ist, lässt sich löschen: erst die Zahlung lösen, dann den Beleg in Lexware mit dem Stift öffnen und speichern, er ist danach Entwurf, und den Entwurf mit dem Papierkorb löschen. Ist er festgeschrieben, geht das nicht mehr. Stimmt nur eine Angabe nicht, öffnet der Stift „Berichtigen“: Lexware storniert den alten Beleg und legt eine Kopie zum Ändern an. Ist er ganz hinfällig, storniert ihn der Papierkorb mit einem Grund. In beiden Fällen bleibt der alte Beleg als storniert sichtbar, zugeordnete Zahlungen werden frei und sind neu zuzuordnen.',
    sources: ['548200-rechnungen-und-entwurfe-in-lexware-office-loschen', '548776-wie-berichtige-ich-einen-beleg'],
  },
} as const satisfies Record<string, Topic>;

export type TopicName = keyof typeof topics;
export const topicNames = Object.keys(topics) as [TopicName, ...TopicName[]];
