/** Ein Thema zum Nachschlagen. `sources` nennt die Quellen, in denen jede Aussage des Textes steht (`sources.ts`). Ohne Quelle kommt nichts hierher. `words` sind Wörter, mit denen Nutzer danach fragen und die im Text nicht vorkommen. */
/** Eine Quelle, wie sie unter der Antwort steht. Ohne `address` ist es unsere eigene Recherche. `form`: keine Quelle, sondern die Seite, auf der der Nutzer etwas beantragt oder meldet. */
export interface Reference { label: string; address?: string; read: string; form?: true }
/** `form`: die amtliche Seite, auf der der Nutzer es gleich selbst erledigt. */
export interface Topic { title: string; text: string; sources: readonly string[]; words?: string; form?: Reference }

const invoicesAbroad = '548215-wie-erfasse-ich-fremdleistungen-13b-in-der-eu-als-ausgabe';
const payout = '548916-auszahlungen-von-zahlungsdienstleistern-verbuchen-stripe-ebay-etsy-mollie-amazon-etc';
const ihkFlyer = 'https://www.ihk.de/blueprint/servlet/resource/blob/2640440/819a7c283585352d92a3cc818e2a4fef/flyer-beitrag-im-ueberblick-data.pdf';
const register = '601480-registrierkasse-kassentagesabschluss-buchen-inklusive-kartenzahlungen-und-trinkgeld';

/** Was für viele Betriebe gilt. Der Assistent schlägt es nach, wenn es darum geht, damit nicht alles mit jeder Nachricht mitgeht. */
export const topics = {
  kasse_sicherheit: {
    title: 'Registrierkasse: Sicherheitseinrichtung und Meldung ans Finanzamt',
    words: 'TSE technische Sicherheitseinrichtung Kassensystem offene Ladenkasse Kassennachschau Schätzung Bon Tablet Kasse anmelden',
    text: 'Wer mit einer elektronischen Kasse arbeitet, auch auf dem Tablet, braucht eine zertifizierte technische Sicherheitseinrichtung (TSE). Sie sichert jede Buchung gegen nachträgliche Änderungen. Die Kasse muss dem Finanzamt innerhalb eines Monats nach der Anschaffung elektronisch gemeldet werden, ebenso, wenn man sie nicht mehr benutzt. Ohne elektronische Kasse muss beim Verkauf von Waren gegen Bargeld an viele unbekannte Kunden nicht jeder Verkauf einzeln aufgeschrieben werden. Festhalten muss man Einnahmen und Ausgaben der Kasse trotzdem jeden Tag. Fragen dazu klärt die Steuerberatung.',
    sources: ['ao_1977/__146a', 'ao_1977/__146'],
  },
  tagesabschluss: {
    title: 'Tagesabschluss der Kasse',
    text: 'Bar und Karte sind zwei Belege. Bar: Kategorie Einnahmen, je Steuersatz ein Posten, am Tag des Abschlusses per Kasse bezahlt. Karte: ein eigener Beleg je Zahlungsdienstleister, offen bis zur Gutschrift auf dem Bankkonto, denn erst dann gilt das Geld als zugeflossen. Behält der Dienstleister Gebühren ein, ist die Differenz eine Gebühr des Zahlungsverkehrs. Der Z-Bericht gehört an beide Belege.',
    sources: [register],
  },
  material_oder_ware: {
    title: 'Material oder Ware',
    words: 'Unterschied Materialeinkauf Wareneinkauf Einkauf Rohstoffe Handelsware',
    text: 'Es gibt zwei getrennte Konten. „Materialeinkauf“ ist, was der Betrieb verarbeitet oder verbraucht, etwa Holz in einer Schreinerei. „Wareneinkauf“ ist, was er unverändert weiterverkauft, etwa Ware für den Onlineshop. Stehen beide auf einer Rechnung, bekommt jeder Posten seine eigene Kategorie. Im Zweifel entscheidet die Steuerkanzlei.',
    sources: ['873365-das-richtige-buchungskonto-finden-per-kategorie-oder-stichwort'],
  },
  auslagen_mitarbeiter: {
    title: 'Mitarbeiter hat etwas ausgelegt',
    words: 'Auslage Auslagen Azubi Geselle Mitarbeiter Angestellter eigenes Geld bezahlt vorgestreckt ausgelegt erstatten zurückzahlen Auslagenersatz',
    text: 'Hat ein Angestellter etwas für den Betrieb gekauft, bekommt er das Geld zurück. Der Beleg wird ganz normal gebucht, auf die Kategorie des Einkaufs, und bleibt offen, bis das Geld erstattet ist. Kommt die Erstattung vom Konto, wird die Überweisung an den Angestellten diesem Beleg zugeordnet. Kommt sie aus der Kasse, ist der Beleg bar bezahlt. „Privat bezahlt“ passt hier nicht, denn das heißt, dass der Inhaber sein eigenes Geld genommen hat. Die Erstattung ist für den Angestellten steuerfrei. Wichtig ist der Beleg vom Händler. Über 250 € muss der Betrieb als Käufer auf der Rechnung stehen, sonst gibt es keine Vorsteuer.',
    sources: ['estg/__3', 'bgb/__670', 'ustg_1980/__15', 'ustdv_1980/__33'],
  },
  trinkgeld: {
    title: 'Trinkgeld',
    text: 'Entscheidend ist, wer es bekommt. Geben Gäste oder Kunden den Angestellten freiwillig etwas dazu, ist das für die Angestellten steuerfrei, ohne Höchstbetrag im Gesetz. Der Betrieb zahlt darauf auch nichts: Es sind „Durchlaufende Posten“, beim Eingang und bei der Auszahlung. Kartentrinkgeld nur, wenn es sich jedem zuordnen lässt. Sonst ist es Einnahme mit Umsatzsteuer, und die Auszahlung an Angestellte ist Arbeitslohn. Trinkgeld für den Chef selbst ist immer Einnahme mit Umsatzsteuer.',
    sources: [register, 'estg/__3'],
  },
  auszahlungen: {
    title: 'Auszahlungen von Zahlungsdienstleistern und Plattformen',
    text: 'Eine Auszahlung fasst Verkäufe, einbehaltene Gebühren und Rückerstattungen zusammen. Einnahme ist deshalb der volle Verkaufspreis und nicht der Betrag auf dem Konto. Alle Belege werden zusammen der Auszahlung zugeordnet, der Rest ist Gebühr. Rückerstattungen an Kunden brauchen vorher einen Beleg als Einnahmenminderung. Schuldet der Empfänger die Umsatzsteuer auf die Gebühren selbst (Hinweis „Steuerschuldnerschaft des Leistungsempfängers“), braucht die Gebühr einen eigenen Ausgabenbeleg, etwa mit der Kategorie Fremdleistungen §13b. Vermittelt eine Plattform Unterkünfte und zieht ihre Provision ab, sind es zwei Belege: der volle Betrag der Gastrechnung als Einnahme und die Provision als Ausgabe.',
    sources: [payout],
  },
  bewirtung: {
    title: 'Bewirtung',
    words: 'Bewirtungsbeleg Restaurant Essen Kunde Geschäftsessen Trinkgeld einladen zu viele',
    text: 'Zählen darf nur ein Essen mit echtem geschäftlichem Anlass und angemessenem Preis. Essen mit Geschäftspartnern: Kategorie Bewirtungskosten (mit Geschäftspartnern). Lexware teilt selbst in 70 % abziehbar und 30 % nicht abziehbar, die Vorsteuer zählt ganz. Der Beleg braucht einen genauen Anlass („Geschäftsessen“ reicht nicht) und die Namen aller Teilnehmer. Essen nur mit Angestellten: Kategorie Bewirtungskosten (nur MA), voll abziehbar. Kaffee, Kekse oder ein belegtes Brötchen in der Besprechung sind keine Bewirtung, sondern Aufmerksamkeiten.',
    sources: ['548227-was-sind-bewirtungskosten', '548207-wie-erfasse-ich-bewirtungskosten-als-ausgabe', 'estg/__4'],
  },
  personal_essen: {
    title: 'Essen für Angestellte im Betrieb',
    words: 'Personalessen Personalverpflegung Mitarbeiteressen Aushilfe Minijobber Koch isst mit Mahlzeit gratis absetzen Sachbezug',
    text: 'Was das Essen kostet, ist in voller Höhe eine Betriebsausgabe. Die Zutaten sind mit dem Einkauf schon gebucht, dafür ist nichts extra zu erfassen. Ein kostenloses Essen gehört beim Angestellten aber zum Lohn, auch bei Aushilfen. Für den Lohn zählt nicht der Preis auf der Karte, sondern ein amtlicher Wert: 2026 sind es 2,37 € für ein Frühstück und je 4,57 € für Mittag- oder Abendessen. Zahlt der Angestellte etwas dazu, gehört nur der Rest zum Lohn. Gibt es das Essen an jedem Arbeitstag und ist es nicht als Teil des Lohns vereinbart, kann der Betrieb die Lohnsteuer pauschal mit 25 % übernehmen, dann fallen auch keine Sozialabgaben an. Wer den Lohn abrechnet, muss deshalb wissen, wie viele Mahlzeiten es waren. Die Werte ändern sich oft zum Jahreswechsel.',
    sources: ['estg/__4', 'estg/__8', 'estg/__40', 'svev/__1', 'svev/__2'],
  },
  geschenke: {
    title: 'Geschenke an Kunden und Geschäftspartner',
    words: 'Blumen Wein Präsent Weihnachtsgeschenk Kundin',
    text: 'Bis 10 € sind es Streuwerbeartikel, voll abziehbar und ohne Namen. Bis 50 € je Person und Jahr sind Geschenke abziehbar. Es zählt der Nettobetrag, bei Kleinunternehmern der Bruttobetrag, und alle Geschenke des Jahres an dieselbe Person zusammen. Über 50 € ist nichts davon abziehbar, auch nicht die ersten 50 €. Am Beleg muss stehen, wer beschenkt wurde.',
    sources: ['547918-geschenke-an-geschaftspartner-innen-und-kund-innen', 'estg/__4'],
  },
  gutscheine: {
    title: 'Gutscheine',
    text: 'Für verkaufte oder verschenkte Gutscheine an Kunden hat Lexware Office keine passende Buchung, das bucht die Steuerberatung außerhalb um. Steht beim Verkauf schon fest, wofür und mit welchem Steuersatz der Gutschein gilt, etwa für Haarschnitte mit 19 %, wird die Umsatzsteuer gleich beim Verkauf fällig, und das Einlösen ist kein neuer Umsatz. Ist das offen, erst beim Einlösen. Gutscheine für Angestellte: Kategorie Sachzuwendungen, ohne Steuer, mit Name und Anlass in der Notiz. Steuerfrei sind 50 € im Monat für alle Sachbezüge zusammen, zu einem persönlichen Anlass wie einem Geburtstag zusätzlich 60 €. Ein Euro mehr, und der ganze Betrag ist steuerpflichtig. Einen Gutschein für den eigenen Betrieb erfasst man als sonstige Ausgabe, beim Einlösen den vollen Einkauf und dazu eine Ausgabenminderung über den Gutschein.',
    sources: ['547932-wie-buche-ich-gutscheine', 'ustg_1980/__3', 'estg/__8'],
  },
  kleinunternehmer: {
    title: 'Kleinunternehmer',
    text: 'Rechnungen ohne Umsatzsteuer, dafür auch keine Vorsteuer aus Ausgaben. Das gilt, solange der Umsatz im Vorjahr höchstens 25.000 € und im laufenden Jahr höchstens 100.000 € beträgt. Wer im Jahr über 25.000 € kommt, weist ab dem nächsten Jahr Umsatzsteuer aus. Wer über 100.000 € kommt, sofort, schon mit der Rechnung, die darüber führt. Im Gründungsjahr gilt nur die Grenze von 25.000 €, ebenfalls sofort. E-Rechnungen müssen Kleinunternehmer nicht ausstellen. Eine Voranmeldung ist meist nicht nötig, außer etwa bei Leistungen aus dem Ausland, für die der Empfänger die Umsatzsteuer schuldet (§ 13b), oder bei versehentlich ausgewiesener Umsatzsteuer. Sie geht direkt über ELSTER, nicht über Lexware. Auch die Kategorie „Fremdleistungen §13b“ ist dort nicht auswählbar.',
    sources: ['548278-kleinunternehmerregelung', '548698-hast-du-die-umsatzgrenze-fur-die-kleinunternehmerregelung-uberschritten', '930554-stripe-verrechnungskonto-online-zahlungen-in-lexware-office-zuordnen', 'ustg_1980/__19', 'ustg_1980/__13b'],
  },
  kurskarten: {
    title: 'Kurskarten und Vorauszahlungen',
    words: 'Zehnerkarte Abo Mehrfachkarte Vorkasse',
    text: 'Zahlt jemand einen bestimmten Kurs oder eine Karte dafür im Voraus, zählt das Geld einmal, nämlich wenn es ankommt, und nicht noch einmal je Stunde. Das gilt für die Einnahme in der Einnahmenüberschussrechnung und für die Umsatzsteuer. Gilt eine Karte für ganz verschiedene Leistungen, klärt das die Steuerberatung.',
    sources: ['estg/__11', 'ustg_1980/__13'],
  },
  steuerfrei: {
    title: 'Steuerfreie Leistungen',
    text: 'Von der Umsatzsteuer befreit sind unter anderem Heilbehandlungen von Ärzten, Heilpraktikern und Physiotherapeuten, die dauerhafte Vermietung von Wohnräumen, die Vermittlung von Versicherungen und bestimmte Unterrichts- und Bildungsleistungen. Nicht befreit ist die kurzfristige Vermietung an Gäste, etwa eine Ferienwohnung: Sie hat 7 %, und was nicht unmittelbar dazugehört, hat seinen eigenen Satz. Für Befreites gibt es in der Regel keine Vorsteuer aus Ausgaben, und auf der Rechnung steht der Grund der Befreiung. Wer steuerfreie und steuerpflichtige Umsätze hat, muss die Vorsteuer aufteilen. Das kann Lexware Office nicht, solche Fälle gehören zur Steuerberatung.',
    sources: ['548150-mein-unternehmen-ist-umsatzsteuerbefreit-kann-ich-die-anwendung-trotzdem-nutzen', 'ustg_1980/__4', 'ustg_1980/__12'],
  },
  essen_steuersatz: {
    title: 'Essen und Trinken: 7 oder 19 % Umsatzsteuer',
    text: 'Speisen haben 7 %, egal ob der Gast sie mitnimmt oder am Tisch isst. Das gilt für Brötchen und Gebäck ebenso wie für den Imbiss, das Restaurant und das Catering. Getränke haben in der Regel 19 %, auch Kaffee im Becher und Mineralwasser. 7 % gelten nur für Milchgetränke zum Mitnehmen, wenn sie zu mindestens 75 % aus Milch bestehen. Ein Cappuccino oder Milchkaffee kann darunter liegen. Hafer-, Soja- und Reisdrinks gelten nicht als Milch und haben 19 %, auch als Latte zum Mitnehmen. Gemahlener Kaffee und Tee im Päckchen haben auch 7 %. Kleinunternehmer weisen keine Umsatzsteuer aus.',
    sources: ['ustg_1980/__12', 'ustg_1980/anlage_2', 'https://lexetius.com/2006,743'],
    words: 'Steuersatz Mehrwertsteuer Prozent Brötchen Brot Gebäck Speisen Restaurant Imbiss vor Ort mitnehmen Getränke Kaffee Catering Lebensmittel Hafermilch Haferdrink Sojamilch Pflanzenmilch Latte Macchiato',
  },
  ihk_beitrag: {
    title: 'IHK-Beitrag',
    text: 'Der Beitrag zur Industrie- und Handelskammer ist eine Betriebsausgabe. Umsatzsteuer steckt nicht darin, es gibt also keine Vorsteuer. In Lexware Office passt die Kategorie Beiträge, ohne Steuer. Wer nicht im Handelsregister steht, zahlt in der Regel nichts, solange der Gewinn aus dem Gewerbe höchstens 5.200 € im Jahr beträgt. Einzelne Gründer zahlen im Jahr der Eröffnung und im Jahr danach nichts, wenn der Gewinn höchstens 25.000 € beträgt und sie in den fünf Jahren davor nicht selbständig waren. Kam trotzdem ein Bescheid, frag bei der Kammer nach und achte auf die Frist im Bescheid.',
    sources: [ihkFlyer, 'ihkg/__3'],
    words: 'IHK Handelskammer Industrie- und Handelskammer Kammerbeitrag Grundbeitrag Umlage Beitragsbescheid Pflichtmitglied Mitgliedschaft',
  },
  rechnung_vorjahr: {
    title: 'Eine Rechnung aus dem letzten Jahr noch buchen',
    text: 'Ja, das geht, auch wenn der Zeitraum in Lexware schon festgeschrieben ist. Bei Einnahmenüberschussrechnung zählt die Ausgabe in dem Jahr, in dem du sie bezahlt hast. Die Vorsteuer gehört in den Zeitraum, in dem die Leistung da war und dir auch die Rechnung vorlag. Kam sie erst dieses Jahr an, ist das dieses Jahr. Lag sie schon letztes Jahr vor, gehört die Vorsteuer dorthin. Ist die Voranmeldung dafür schon abgegeben, weist Lexware auf die Änderung hin, und sie muss berichtigt werden. Ist auch die Steuererklärung für das alte Jahr schon abgegeben, frag vorher die Steuerberatung.',
    sources: ['estg/__11', 'ustg_1980/__15', 'https://datenbank.nwb.de/Dokument/378652_15___2/', '548165-festschreibung-richtig-gemacht'],
    words: 'letztes Jahr Vorjahr alte Rechnung vergessen gefunden nachträglich verspätet noch buchen Vorsteuer nachholen',
  },
  kasse_diebstahl: {
    title: 'Geld aus der Kasse gestohlen',
    text: 'Gestohlenes Bargeld kann Betriebsausgabe sein, wenn feststeht, dass es dem Betrieb gehörte und dort wegkam. Dafür brauchst du ein laufend geführtes Kassenbuch. Zähl die Kasse sofort, schreib Tag, Betrag und Hergang auf und erstatte Anzeige: Beides ist später dein Nachweis. Melde es auch der Versicherung, denn was sie zahlt, ist wieder eine Einnahme. Die Einnahmen des Tages bleiben in voller Höhe gebucht, zieh den Diebstahl nie davon ab. Erfasst wird der Verlust als eigener Beleg ohne Umsatzsteuer, bezahlt aus der Kasse. Welche Kategorie passt, sagt dir die Steuerberatung.',
    sources: ['estg/__4', 'https://lexetius.com/1991,214'],
    words: 'geklaut gestohlen Diebstahl Einbruch Kasse fehlt Bargeld weg Raub Verlust',
  },
  uebernachtung_steuersatz: {
    title: 'Übernachtung: 7 oder 19 % Umsatzsteuer',
    text: 'Für kurze Aufenthalte in Ferienwohnung, Pension oder Hotel gelten 7 %. Dazu gehören auch Reinigung der Räume, Bettwäsche, Handtücher, Strom und ein mitgebrachtes Haustier, selbst wenn sie einzeln berechnet werden. Nicht dazu gehören Frühstück, Minibar, Wellness, Tagungsräume und ein extra vereinbarter Parkplatz, auch nicht im Pauschalpreis. Sie haben ihren eigenen Satz: Speisen 7 %, Getränke meist 19 %, der Parkplatz 19 %. Kleinunternehmer weisen gar keine Umsatzsteuer aus. Die dauerhafte Vermietung einer Wohnung ist steuerfrei.',
    sources: ['ustg_1980/__12', 'ustg_1980/__4', 'https://datenbank.nwb.de/Dokument/378652_12___16/'],
    words: 'Steuersatz Prozent Ferienwohnung Hotel Pension Zimmer Gast Beherbergung Endreinigung Bettwäsche Frühstück Parkplatz Hund',
  },
  stuhlmiete: {
    title: 'Stuhlmiete und vermietete Arbeitsplätze',
    words: 'Stuhlmieter Stuhl Platz Behandlungsraum Kabine Raum Untermiete vermieten vermietet Friseur Salon Studio Kosmetik',
    text: 'Es kommt darauf an, was der Mieter bekommt. Ein eigener Raum oder fest abgegrenzter Platz, den nur er nutzen darf, ist Vermietung und in der Regel ohne Umsatzsteuer, auch mit Möbeln darin. Bekommt er vor allem anderes, etwa Empfang, Terminbuchung, Kasse oder Handtücher, oder nutzt jeder gerade den freien Stuhl, spricht das für eine Leistung mit 19 % Umsatzsteuer. Aufteilen lässt sich eine solche Gesamtleistung nicht. Was im Vertrag „Miete“ heißt, entscheidet nicht, es zählt, wie es wirklich läuft. Kleinunternehmer berechnen ohnehin keine Umsatzsteuer. Den Vertrag sollte eine Steuerberatung ansehen, bevor die erste Rechnung hinausgeht.',
    sources: ['ustg_1980/__4', 'ustg_1980/__19', 'https://datenbank.nwb.de/Dokument/378652_4___12___1/', 'https://datenbank.nwb.de/Dokument/378652_4___12___5/', 'https://datenbank.nwb.de/Dokument/378652_4___12___6/'],
  },
  kunde_geld_zurueck: {
    title: 'Ein Kunde bekommt Geld zurück',
    words: 'Kundin Erstattung bar auszahlen zurückgeben Reklamation unzufrieden Umtausch Retoure Kasse Rückgabe',
    text: 'Das Geld mindert die Einnahme, mit demselben Steuersatz wie beim Verkauf. Es zählt an dem Tag, an dem es zurückgeht, der alte Tag bleibt, wie er ist. Gab es eine Rechnung aus Lexware, gehört eine Gutschrift dazu. Gab es keine, wie meist an der Ladenkasse, gibst du es dort als Rückgabe ein. Dann steckt es schon im Tagesabschluss, und zu buchen ist nichts weiter. Kann die Kasse das nicht, erfasst du in Lexware einen Beleg vom Typ Einnahmenminderung mit derselben Kategorie wie die Einnahme und der Zahlart Kasse. Lass dir die Auszahlung mit Datum, Betrag und Grund unterschreiben.',
    sources: ['ustg_1980/__17', '547891-negative-betrage-in-lexware-office', '548407-wie-erfasse-ich-entnahmen-und-einlagen-bei-kapitalgesellschaften'],
  },
  ware_fuer_zuhause: {
    title: 'Ware für zuhause: eigene Waren privat mitnehmen',
    words: 'Sachentnahme Warenentnahme Eigenverbrauch Privatentnahme Wertabgabe selbst essen mitnehmen Familie Regal Laden',
    text: 'Das ist erlaubt, muss aber erfasst werden: Es erhöht den Gewinn, und wenn der Einkauf Vorsteuer brachte, kommt Umsatzsteuer dazu. Es zählt der Einkaufspreis. Bei Essen und Getränken geht es statt mit einzelnen Aufzeichnungen auch mit einem festen Jahresbetrag, monatlich gebucht. Je Person sind es 2026 ohne Umsatzsteuer: Bäckerei 1.885 €, Café und Konditorei 2.208 €, Metzgerei 2.054 €, Gaststätte 2.453 € mit kalten und 4.001 € mit warmen Speisen, Lebensmittelladen 1.763 €. Für Kinder bis 12 gilt die Hälfte, bis 2 nichts. Andere Ware wie Kleidung oder Tabak wird immer einzeln aufgeschrieben. Eine GmbH hat keine Privatentnahmen, dort ist es anders. Wie es gebucht wird, klärt am besten eine Steuerberatung.',
    sources: ['ustg_1980/__3', 'ustg_1980/__10', 'estg/__6', 'https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Weitere_Steuerthemen/Betriebspruefung/Richtsatzsammlung/2025-12-23-pauschbetraege-2026.html'],
  },
  ware_spenden: {
    title: 'Ware spenden, etwa an die Tafel',
    words: 'Spende gespendet Sachspende Tafel Verein verschenken verschenkt Lebensmittel Brot Reste übrig',
    text: 'Auch gespendete Ware zählt für die Umsatzsteuer grundsätzlich wie verkauft, wenn der Einkauf Vorsteuer brachte. Maßgeblich ist aber, was sie bei der Abgabe noch wert ist. Lebensmittel kurz vor dem Mindesthaltbarkeitsdatum und Frisches wie Brot oder Obst, das so nicht mehr verkäuflich ist, dürfen mit 0 € angesetzt werden, dann fällt keine Umsatzsteuer an. Einwandfreie Neuware zählt mit dem Einkaufspreis. Beim Gewinn darf Ware, die direkt an eine gemeinnützige Organisation geht, mit dem Buchwert angesetzt werden. Schreib auf, was wann an wen ging und in welchem Zustand es war. Ob etwas zu buchen ist und ob sich eine Spendenbescheinigung lohnt, klärt eine Steuerberatung.',
    sources: ['ustg_1980/__3', 'ustg_1980/__10', 'https://datenbank.nwb.de/Dokument/378652_10___6/', 'estg/__6'],
  },
  storno_gast: {
    title: 'Ein Gast storniert: Anzahlung und Stornokosten',
    text: 'Ob du die Anzahlung behalten darfst, richtet sich nach dem, was du mit dem Gast vereinbart hast, bei Buchungen über ein Portal nach dessen Bedingungen. Zahlst du sie zurück, bekommt der Gast zu seiner Rechnung eine Stornorechnung oder Gutschrift. Behältst du sie als Stornokosten, ist sie grundsätzlich Schadensersatz: Darauf kommt keine Umsatzsteuer, und eine Rechnung, die schon Umsatzsteuer ausweist, muss berichtigt werden. Einnahme bleibt das Geld trotzdem. Kommt der Gast ohne Absage einfach nicht, kann es anders sein. Das klärt die Steuerberatung.',
    sources: ['https://datenbank.nwb.de/Dokument/378652_12___16/', 'ustg_1980/__17', 'ustg_1980/__14c'],
    words: 'Stornierung storniert abgesagt Absage Buchung Ferienwohnung Hotel Stornogebühr Stornokosten behalten zurückzahlen Rücktritt',
  },
  doppelt_bezahlt: {
    title: 'Rechnung zweimal bezahlt',
    text: 'Sieh zuerst im Online-Banking nach, ob das Geld wirklich zweimal da ist. Manchmal zeigt Lexware einen Umsatz nur doppelt an. Hat ein Kunde zweimal gezahlt, gehört die erste Zahlung zur Rechnung, und die zweite überweist du ihm selbst zurück. Hast du selbst doppelt gezahlt, bitte den Empfänger um das Geld. Zweite Zahlung und Rückzahlung kommen beide auf „Durchlaufende Posten“, dort heben sie sich auf. Liegt ein Jahreswechsel oder längere Zeit dazwischen, gehört sie stattdessen auf einen Beleg vom Typ Einnahmenminderung, bei einer eigenen Doppelzahlung Ausgabenminderung.',
    sources: ['548924-doppelzahlung-von-belegen'],
    words: 'zweimal doppelt überwiesen bezahlt gezahlt Doppelzahlung Rückzahlung zurücküberweisen Kunde Patient zu viel',
  },
  leasing: {
    title: 'Leasing: Rate absetzen oder abschreiben',
    text: 'Meist gehört das geleaste Gerät oder Auto auch steuerlich dem Leasinggeber. Dann ist jede Rate sofort Betriebsausgabe, und abzuschreiben gibt es nichts. Anders ist es zum Beispiel, wenn der Vertrag etwa so lange läuft, wie das Gerät üblicherweise hält, oder wenn du es am Ende sehr billig kaufen kannst. Dann behandelt das Finanzamt es wie einen Kauf auf Raten: Du schreibst es ab, und nur der Zinsanteil der Rate ist sofort Ausgabe. Eine Sonderzahlung für mehr als 5 Jahre im Voraus wird bei Einnahmenüberschussrechnung auf die Zeit verteilt. Im Zweifel sieht die Steuerberatung in den Vertrag.',
    sources: ['831839-leasing-in-der-buchhaltung-wem-gehort-dein-leasinggegenstand-steuerlich'],
    words: 'Leasingrate Leasingvertrag geleast Auto Fahrzeug Maschine Gerät Liege Sonderzahlung Finanzierung mieten absetzen',
  },
  mitarbeiter_geht: {
    title: 'Jemand aus dem Team hört auf',
    text: 'Eine Kündigung gilt nur auf Papier mit Unterschrift, eine E-Mail reicht nicht. Ohne andere Abmachung beträgt die Frist vier Wochen zum 15. oder zum Monatsende, in der Probezeit zwei Wochen, und wenn der Betrieb kündigt, wird sie ab zwei Jahren Beschäftigung länger. Danach stehen an: die letzte Lohnabrechnung, die Abmeldung bei der Sozialversicherung mit dieser Abrechnung, spätestens sechs Wochen nach dem Ende der Beschäftigung, und auf jeden Fall ein schriftliches Zeugnis. Urlaub, der nicht mehr genommen werden kann, wird ausgezahlt. Das gilt auch für Aushilfen. Die Abmeldung macht, wer die Löhne abrechnet. Für einen Streit ist eine Rechtsberatung da.',
    sources: ['bgb/__622', 'bgb/__623', 'de_v/__8', 'burlg/__7', 'gewo/__109'],
    words: 'Aushilfe Minijob Angestellte Mitarbeiter kündigt gekündigt Kündigung hört auf aufhören Abmeldung Zeugnis Resturlaub',
  },
  bauleistung: {
    title: 'Bauleistungen zwischen Bauunternehmen (§13b)',
    text: 'Beauftragt ein Bauunternehmen ein anderes, schuldet oft der Auftraggeber die Umsatzsteuer. Die eigene Rechnung dafür hat keine Umsatzsteuer und den Hinweis, dass der Empfänger sie schuldet (Einnahme, Kategorie Bauleistungen §13b). Reparatur und Wartung bis 500 € zählen nicht dazu. Die Rechnung eines Subunternehmers bekommt als Ausgabe ebenfalls die Kategorie Bauleistungen §13b, der Nettobetrag kommt ins Feld Betrag, und die 19 % sind vorbelegt. Zahlen muss der Auftraggeber die Steuer meist nicht: In derselben Voranmeldung steht sie einmal als Umsatzsteuer und einmal als Vorsteuer. Kleinunternehmer ziehen keine Vorsteuer ab, sie zahlen sie wirklich.',
    sources: ['548232-was-ist-eine-bauleistung-13b', '548212-wie-erfasse-ich-bauleistungen-13b-als-einnahme', '548214-wie-erfasse-ich-bauleistungen-13b-als-ausgabe', 'ustg_1980/__15', 'ustg_1980/__19', 'intern/U24'],
  },
  leistung_ausland: {
    title: 'Software, Werbung und andere Leistungen aus dem Ausland',
    words: 'Google Meta Facebook Adobe Microsoft Irland Abo Reverse Charge Cloud Hosting',
    text: 'Kommt die Rechnung eines ausländischen Unternehmens ohne Umsatzsteuer, schuldet sie meist der Empfänger in Deutschland. Das gilt nur für Leistungen, die hier steuerpflichtig sind, also nicht für ein Hotel im Ausland. Auch ein Kleinunternehmer schuldet sie dann, meldet sie selbst beim Finanzamt und bekommt sie nicht zurück; die Kategorien mit §13b bietet Lexware ihm nicht an. Für alle anderen gibt es Kategorien mit §13b, etwa Fremdleistungen, Lizenzen und Konzessionen, Werbung, Beratung und Fortbildung. Eingetragen wird der Nettobetrag, die 19 % sind vorbelegt. Steht auf der Rechnung dagegen ausländische Steuer, etwa vom Tanken oder aus dem Hotel, wird der volle Betrag mit Steuer „Keine“ erfasst. Diese Steuer ist keine Vorsteuer.',
    sources: [invoicesAbroad, '548234-was-sind-fremdleistungen-13b-ausserhalb-der-eu-drittland', '548117-verbuchung-von-lieferantenbelegen-mit-auslandischem-steuersatz', '930554-stripe-verrechnungskonto-online-zahlungen-in-lexware-office-zuordnen', 'ustg_1980/__13b', 'ustg_1980/__3a'],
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
  rechnung_ausland: {
    title: 'Rechnung an einen Kunden im Ausland: Dienstleistung',
    text: 'Ist der Kunde ein Unternehmen, etwa in Österreich oder der Schweiz, ist eine Dienstleistung in der Regel dort zu versteuern. Auf die Rechnung kommt dann keine deutsche Umsatzsteuer. Bei Kunden in der EU gehören „Steuerschuldnerschaft des Leistungsempfängers“ und die USt-IdNr. von euch beiden darauf, und die Leistung kommt in die Zusammenfassende Meldung, fällig am 25. nach dem Quartal. Ausnahmen gibt es unter anderem bei Arbeiten an Gebäuden und Grundstücken. Privatleute im Ausland bekommen meist eine normale Rechnung mit deutscher Umsatzsteuer. In Lexware: im Kontakt Land, USt-IdNr. und „Steuerfreie Rechnungen erlauben“ eintragen, dann oben rechts in der Rechnung „Innergemeinschaftliche Leistung“ oder „Dienstleistung Drittländer“ wählen.',
    sources: ['ustg_1980/__3a', 'ustg_1980/__14a', 'ustg_1980/__18a', '547981-wie-erstelle-ich-steuerlich-besondere-rechnungen'],
    words: 'Österreich Schweiz EU Kunde Firma ausländisch Reverse Charge Umsatzsteuer-ID netto Drittland USA schreiben',
  },
  ware_ins_ausland: {
    title: 'Ware an einen Kunden im Ausland liefern',
    text: 'Geht Ware an ein Unternehmen in einem anderen EU-Land, ist die Lieferung steuerfrei, wenn der Kunde seine gültige USt-IdNr. nennt, du nachweisen kannst, dass die Ware dort ankam, und du sie rechtzeitig in der Zusammenfassenden Meldung angibst. Auf die Rechnung gehören beide USt-IdNrn. und der Grund der Steuerbefreiung. Fehlt etwas davon, kann die Umsatzsteuer an dir hängen bleiben. Ware in ein Land außerhalb der EU, etwa die Schweiz, ist als Ausfuhr steuerfrei, auch an Privatleute, wenn du den Nachweis der Ausfuhr hast. In Lexware wählst du oben rechts in der Rechnung „Innergemeinschaftliche Lieferung“ oder „Ausfuhrlieferung an Drittländer“.',
    sources: ['ustg_1980/__4', 'ustg_1980/__6a', 'ustg_1980/__6', 'ustg_1980/__14a', '547981-wie-erstelle-ich-steuerlich-besondere-rechnungen', '548262-zusammenfassende-meldung-zm'],
    words: 'Österreich Schweiz EU Export Ausfuhr versenden verschicken innergemeinschaftliche Lieferung Zoll Kunde Firma Rechnung',
  },
  verkauf_eu: {
    title: 'Verkauf an Privatleute im EU-Ausland',
    text: 'Für Waren und elektronische Dienstleistungen gilt oft die Umsatzsteuer des Ziellands. Mit dem One-Stop-Shop meldet man sie einmal im Quartal beim Bundeszentralamt für Steuern statt in jedem Land. Lexware Office kennt die Steuersätze und stellt die Daten bereit, übertragen muss der Nutzer sie selbst.',
    sources: ['548511-one-stop-shop-verfahren-oss-uberblick-fur-umsatze-an-privatpersonen-im-eu-ausland', 'ustg_1980/__18j'],
  },
  gebrauchtware: {
    title: 'Gebrauchtware und Differenzbesteuerung',
    text: 'Bei der Differenzbesteuerung wird nur der Unterschied zwischen Einkaufs- und Verkaufspreis versteuert, häufig bei gebrauchten Gegenständen. Lexware Office kann das nicht abbilden, es gehört zur Steuerberatung.',
    sources: ['548554-differenzbesteuerung', 'ustg_1980/__25a'],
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
  kunde_insolvent: {
    title: 'Ein Kunde ist insolvent',
    text: 'Mahnen bringt nichts mehr, offene Forderungen laufen nur noch über das Insolvenzverfahren. Melde sie schriftlich beim Insolvenzverwalter an und leg die Rechnung bei. Die Frist steht im Eröffnungsbeschluss, zwei Wochen bis drei Monate. Am Ende gibt es oft nur einen kleinen Teil, die Quote. Für die Umsatzsteuer gilt die Rechnung spätestens mit der Eröffnung ganz als verloren, auch wenn noch eine Quote kommen kann: Mit Soll-Versteuerung buchst du sie dann aus und holst dir die gemeldete Steuer zurück. Mit Ist-Versteuerung ist nichts zu berichtigen, das Ausbuchen hat Zeit. Eine Quote ist später eine Einnahme mit Umsatzsteuer. Hat der Kunde kurz vor dem Antrag noch gezahlt, kann der Verwalter das Geld unter Umständen zurückfordern. Dann hilft ein Anwalt.',
    words: 'insolvent insolvenz insolvenzverwalter pleite konkurs quote insolvenztabelle',
    sources: ['inso/__87', 'inso/__174', 'inso/__28', 'https://datenbank.nwb.de/Dokument/378652_17___1/', 'ustg_1980/__17', 'inso/__130', '548869-uneinbringliche-forderungen-ausbuchen'],
  },
  lieferant_insolvent: {
    title: 'Ein Lieferant ist insolvent',
    text: 'Offene Rechnungen bezahlst du nach der Eröffnung nicht mehr an den Lieferanten, dazu fordert der Eröffnungsbeschluss ausdrücklich auf. Das Geld geht an den Insolvenzverwalter. Prüf eine neue Bankverbindung, bevor du überweist, am besten mit einem Anruf unter einer Nummer, die du selbst herausgesucht hast. Die Vorsteuer aus einer Leistung, die du schon bekommen hast, bleibt dir. Hast du etwas angezahlt und nicht bekommen, meldest du das Geld beim Verwalter an, sofern er den Vertrag nicht doch noch erfüllt.',
    words: 'lieferant insolvent lieferant pleite anzahlung verloren insolvenz',
    sources: ['inso/__28', 'inso/__103', 'inso/__174', 'https://datenbank.nwb.de/Dokument/378652_17___1/'],
  },
  selbst_zahlungsunfaehig: {
    title: 'Der eigene Betrieb kann nicht mehr zahlen',
    text: 'Zahlungsunfähig ist, wer seine fälligen Rechnungen nicht mehr bezahlen kann. Bei einer GmbH oder UG muss die Geschäftsführung dann ohne Zögern Insolvenz beantragen, spätestens nach drei Wochen, bei Überschuldung nach sechs. Wer das versäumt, macht sich strafbar. Für Einzelunternehmer gilt diese Pflicht nicht. In beiden Fällen gilt: Sprich sofort mit einem Anwalt für Insolvenzrecht und deiner Steuerberatung, nicht erst, wenn das Konto leer ist. Ich kann dir zusammenstellen, was offen ist, was noch hereinkommt und was fällig wird.',
    words: 'zahlungsunfähig überschuldet insolvenz anmelden selbst insolvent kann rechnungen nicht mehr bezahlen',
    sources: ['inso/__17', 'inso/__15a'],
  },
  forderungsausfall: {
    title: 'Rechnungen, die nie bezahlt werden',
    text: 'Zahlt ein Kunde sicher nicht mehr, etwa nach erfolgloser Pfändung oder Verjährung, oder ist er insolvent, wird die Forderung ausgebucht, immer der ganze offene Rest. Lexware führt die Rechnung danach als bezahlt. In der EÜR ändert sich nichts, weil nie Geld kam. Bei der Umsatzsteuer kommt es darauf an: Mit Ist-Versteuerung ist nichts zu korrigieren. Mit Soll-Versteuerung wird die gemeldete Steuer in dem Zeitraum berichtigt, in dem ausgebucht wird. Ist der schon gemeldet, braucht es eine berichtigte Voranmeldung. Kommt später doch Geld, wird es als Einnahme gebucht. Wer bilanziert, lässt das am besten die Steuerberatung bewerten.',
    sources: ['548869-uneinbringliche-forderungen-ausbuchen', 'ustg_1980/__17'],
  },
  skonto: {
    title: 'Skonto bei eigenen Rechnungen und Lieferanten',
    text: 'Der Beleg des Lieferanten wird immer mit dem vollen Betrag erfasst. Das Skonto kommt erst dazu, wenn die Zahlung zugeordnet wird. Für eigene Rechnungen steht es in der Zahlungsbedingung. Sie braucht die Platzhalter von Lexware für Fristen und Beträge, sonst gilt die Rechnung als sofort fällig.',
    sources: ['548862-eine-uberweisung-beim-erfassen-eines-belegs-vorbereiten-oder-direkt-ubermitteln', '548179-zahlungsbedingungen-und-skonto-in-lexware-office-hinterlegen'],
  },
  anschaffungen: {
    title: 'Geräte und andere Anschaffungen',
    words: 'Waschmaschine Kühlschrank Möbel Maschine Werkzeug neu kaufen gekauft kaputt ersetzen absetzen',
    text: 'Bis 952 € auf der Rechnung (800 € plus 19 %) darf ein Gerät im Kaufjahr ganz abgeschrieben werden, auch bei Kleinunternehmern. Denn die Umsatzsteuer rechnet man für die Grenze immer heraus. Kleinunternehmer schreiben dann den vollen Preis ab. Ohne Umsatzsteuer gilt: Bis 250 € ist es sofort Ausgabe (Werkzeuge und Kleingeräte), bis 800 € ein geringwertiges Wirtschaftsgut, das auch im Kaufjahr ganz zählt. Über 800 € wird es über seine Nutzungsdauer abgeschrieben, bei Computern und Zubehör wahlweise auch sofort. Über 250 € kommt der Beleg allein auf eine Kategorie des Anlagevermögens, etwa Betriebs-und Geschäftsausstattung oder Geringwertige Wirtschaftsgüter. Steht noch anderes auf der Rechnung, braucht es zwei Belege. Danach erfasst der Nutzer am Beleg selbst die Anlage („Anlage erfassen“), sonst wird nichts abgeschrieben. Zubehör, das allein nicht nutzbar ist, zählt zum Hauptgerät.',
    sources: ['547908-gwg-oder-abschreibungspflichtig', '548146-geringwertige-wirtschaftsguter-gwg', '548642-wie-erfasse-ich-eine-anlage-mit-bezug-zu-einem-beleg', '548767-sofortabschreibung-bei-computer-und-zubehor', 'estg/__6'],
  },
  loehne: {
    title: 'Löhne, Krankenkasse und Lohnsteuer',
    text: 'Rechnet der Betrieb mit Lexware Lohn & Gehalt ab, sind die Personalkosten schon gebucht. Die Zahlungen an Angestellte, Krankenkasse und Finanzamt kommen dann auf die Kategorien der Gruppe „Zu zahlen“ oder zu den Belegen, die Lexware für Krankenkassen und Finanzamt anlegt. Für die ausgezahlten Löhne gibt es keinen Beleg, sie kommen auf „Nettogehälter“. Nichts davon auf die Kategorie Personal. Rechnet jemand anders die Löhne ab, kommt es auf die Methode an: Bei der Nettolohnmethode ist die Zahlung selbst die Ausgabe, mit einer Kategorie aus dem Bereich „Personal“. Welche Methode gilt, weiß die Steuerberatung.',
    sources: ['548777-wie-buche-ich-meine-personalkosten-in-lexware-office'],
  },
  auto_privat: {
    title: 'Fahrten mit dem eigenen Auto',
    words: 'Kilometer Kilometergeld Kilometerpauschale Privatwagen Tanken',
    text: 'Betriebliche Fahrten zählen 0,30 € je gefahrenem Kilometer, hin und zurück, mit einem Eigenbeleg (Tag, Beginn und Ende, Start, Ziel, Anlass, Kilometer). Damit sind alle Kosten des Autos abgegolten, auch das Tanken. Tankbelege dieses Autos zählen dann nicht noch einmal als Ausgabe. Parkgebühren kommen extra dazu. Der Weg von der Wohnung zum eigenen Laden oder Büro zählt anders: ab 2026 0,38 € je Kilometer der einfachen Strecke, einmal im Jahr beim Jahresabschluss. Ein Auto, das zu mehr als der Hälfte betrieblich fährt, gehört zum Betrieb. Dann gilt das alles nicht.',
    sources: ['548663-fahrtkosten-mit-dem-privaten-fahrzeug-buchen', 'estg/__9'],
  },
  firmenwagen: {
    title: 'Firmenwagen privat nutzen',
    words: 'Fahrtenbuch 1 %-Regelung ein Prozent Dienstwagen',
    text: 'Die private Nutzung ist eine Entnahme und erhöht den Gewinn. Berechnet wird sie mit der Prozentmethode (nur bei mehr als 50 % betrieblicher Nutzung) oder mit einem Fahrtenbuch. Die Prozentmethode nimmt im Monat 1 % vom Listenpreis, den der Wagen neu hatte, mit Umsatzsteuer und Ausstattung, auch wenn du ihn gebraucht gekauft hast. Bei reinen Elektroautos bis 100.000 € Listenpreis zählt davon nur ein Viertel, bei teureren und bei vielen Plug-in-Hybriden die Hälfte. Bei einem günstigen Gebrauchten mit wenig Privatfahrten ist deshalb oft das Fahrtenbuch besser. Es muss lückenlos sein. Besprich das am besten vor dem Kauf mit einer Steuerberatung. Bei GmbH und UG läuft sie stattdessen über die Lohnabrechnung.',
    sources: ['548221-prozentmethode-oder-fahrtenbuch-bei-der-privaten-fahrzeugnutzung', 'estg/__6'],
  },
  reise_ausland: {
    title: 'Arbeiten im EU-Ausland: die A1-Bescheinigung',
    form: { label: 'Zum SV-Meldeportal', address: 'https://app.sv-meldeportal.de/', read: '2026-12-28', form: true },
    words: 'A1 Entsendung Geschäftsreise Dienstreise Messe Montage Kundentermin Österreich Schweiz Frankreich Sozialversicherung Krankenkasse',
    text: 'Wer beruflich in ein anderes EU-Land, in die Schweiz, nach Liechtenstein, Norwegen oder Island fährt, weist mit der A1-Bescheinigung nach, dass für ihn die deutschen Regeln zur Sozialversicherung gelten. Das betrifft auch Selbstständige, selbst wenn sie nichts in die Rentenversicherung einzahlen. Man beantragt sie grundsätzlich vor der Reise, Selbstständige online im SV-Meldeportal. Für Angestellte macht es der Betrieb. Bei einzelnen Reisen bis zu einer Woche geht es auch nachträglich, wenn jemand danach fragt: Sie gilt dann rückwirkend. So steht es in einem Vermerk des Bundesarbeitsministeriums von 2019. Für Frankreich und Österreich rät es, sie immer vorher zu beantragen. Ohne sie kann es bei einer Kontrolle Ärger und Bußgelder geben. Eine EU-Reform soll den Antrag vor der Reise zur Pflicht machen und Ausnahmen für kurze Reisen bringen.',
    sources: ['https://www.deutsche-rentenversicherung.de/SharedDocs/Downloads/DE/Fachliteratur_Kommentare_Gesetzestexte/A1-Bescheinigung-kurzfristig.pdf?__blob=publicationFile&v=1', 'https://www.deutsche-rentenversicherung.de/DRV/DE/Rente/Ausland/Arbeiten-im-Ausland/arbeiten-im-ausland_node.html', 'https://www.gtai.de/de/trade/eu/recht/reform-a1-2030642', 'https://www.deutsche-rentenversicherung.de/SharedDocs/FAQ/a1_bescheinigung/a1_bescheinigung_faq_dienstreise', 'https://www.ihk-muenchen.de/magazin/solo-selbststaendige/international/', 'sgb_4/__106'],
  },
  kleidung: {
    title: 'Kleidung: was als Berufskleidung zählt',
    words: 'Anzug Kostüm Hemd Schuhe schwarz Arbeitskleidung Berufskleidung Schutzkleidung Uniform Outfit Boutique absetzen',
    text: 'Kleidung, die man auch privat tragen kann, ist keine Betriebsausgabe. Das gilt selbst dann, wenn man sie nur bei der Arbeit trägt oder die Kunden sie erwarten. Der Bundesfinanzhof hat das 2022 für die schwarzen Anzüge von Trauerrednern entschieden. Abziehbar ist nur typische Berufskleidung. Im Zweifel hilft die Steuerberatung.',
    sources: ['https://www.bundesfinanzhof.de/de/presse/pressemeldungen/detail/kein-betriebsausgabenabzug-fuer-buergerliche-kleidung/', 'estg/__12', 'estg/__9'],
  },
  verpflegung: {
    title: 'Verpflegung unterwegs',
    text: 'Statt der Essensbelege zählen Pauschalen: 14 € bei mehr als 8 Stunden Abwesenheit, 14 € je An- und Abreisetag mit Übernachtung, 28 € je vollem Tag. Erfasst wird das als Eigenbeleg mit der Kategorie Verpflegungsmehraufwendungen, und als privat bezahlt, wenn sich der Nutzer das Geld nicht auszahlt.',
    sources: ['548402-verpflegungsmehraufwand', 'estg/__9'],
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
    words: 'zehn Tage Dezember Januar Miete',
    text: 'Nur bei Einnahmenüberschussrechnung. Sonst zählt das Jahr, in dem das Geld fließt. Ausnahme: Eine regelmäßig wiederkehrende Zahlung wie Miete, Telefon oder Umsatzsteuer, die zwischen 22.12. und 10.1. fällig ist und auch gezahlt wird, zählt zu dem Jahr, zu dem sie gehört. Die Telefonrechnung für Dezember, abgebucht am 5.1., gehört ins alte Jahr. Eine einmalige Rechnung nie. Die Umsatzsteuer für Dezember, bis 10.1. gezahlt, gehört ins alte Jahr, mit Dauerfristverlängerung immer ins neue. Lexware macht das nicht von selbst. Weg laut Hilfe: den Beleg mit Zahlart Privat zum 31.12. als bezahlt eintragen, die Bankzahlung ausblenden und den Saldenvortrag des Kontos anpassen. Oder erst in der Steuererklärung korrigieren, dann in beiden Jahren. Welcher Weg passt, klärt die Steuerkanzlei.',
    sources: ['548279-10-tage-regelung-bei-eur', 'estg/__11'],
  },
  vor_silvester_zahlen: {
    title: 'Ausgaben vorziehen: noch vor Silvester kaufen und bezahlen',
    words: 'Jahresende Gewinn senken Steuern sparen Ausgaben vorziehen Lieferantenrechnung Dezember Abfluss Zufluss',
    text: 'Nur bei Einnahmenüberschussrechnung: Eine Ausgabe zählt in dem Jahr, in dem du sie bezahlst. Bezahl also offene Rechnungen von Lieferanten bis 31.12. und zieh vor, was du nächstes Jahr ohnehin brauchst: Material, Werbung, Büromaterial, Software, Dienstleistungen. Die Steuer darauf sparst du ein Jahr früher. Am meisten bringt es, wenn dieses Jahr besser läuft als das nächste, denn mit dem Gewinn steigt auch der Steuersatz. Größere Anschaffungen wirken erst über die Abschreibung. Regelmäßige Zahlungen rund um den Jahreswechsel, etwa Miete, zählen zu dem Jahr, zu dem sie gehören. Beim Gewerbe hilft es auch, unter 80.000 € Gewinn zu bleiben: Darüber kann das Finanzamt ab dem Jahr nach seiner Mitteilung eine Bilanz verlangen. Ob und wie viel sich lohnt, besprich mit deinem Steuerberater.',
    sources: ['estg/__11', 'estg/__32a', 'ao_1977/__141', 'estg/__7'],
  },
  erechnung_pflicht: {
    title: 'E-Rechnung: ab wann Pflicht',
    text: 'Empfangen können muss sie jedes Unternehmen. Ausstellen ab 1.1.2027, wer 2026 mehr als 800.000 € Umsatz hatte, alle anderen ab 1.1.2028. Bis dahin gehen Papier und, wenn der Kunde einverstanden ist, PDF. Die Pflicht gilt nur zwischen Unternehmen in Deutschland. Keine E-Rechnung brauchen Rechnungen an Privatleute, bis 250 € brutto, Fahrausweise, Rechnungen ins Ausland und von dort. Auch Kleinunternehmer müssen keine ausstellen, also wer im Vorjahr höchstens 25.000 € Umsatz hatte und die Regelung nutzt. Behörden wollen eine XRechnung, dafür gehört ihre Leitweg-ID in den Kontakt. Lexware macht aus Rechnungen an Kunden, die als Firma angelegt sind, von selbst eine E-Rechnung, ab Version M und mit vollständiger Adresse. Eine PDF aus Word oder Excel ist keine.',
    sources: ['884601-e-rechnung-2027-was-du-jetzt-tun-musst', '886545-wann-brauchst-du-keine-e-rechnung-ausnahmen-von-der-e-rechnungspflicht', 'ustg_1980/__14', 'ustg_1980/__19', 'ustg_1980/__27'],
  },
  erechnung_aufheben: {
    title: 'E-Rechnung bekommen: prüfen und aufheben',
    words: 'XML ZUGFeRD XRechnung ausdrucken archivieren Archiv Aufbewahrung acht Jahre speichern PDF drucken',
    text: 'Bei einer E-Rechnung zählt der Datenteil (XML), nicht das, was man sieht. Eine ZUGFeRD-Rechnung ist eine PDF mit diesem Datenteil darin, eine XRechnung besteht nur daraus. Heb deshalb die Datei auf, wie sie gekommen ist, acht Jahre ab dem Ende des Jahres, in dem sie ausgestellt wurde. Ein Ausdruck darf dazu, ersetzt sie aber nicht. Über „Drucken als PDF“ geht der Datenteil verloren. Prüf die Angaben vor dem Bezahlen: Betrag, Steuer, Leistungstag, Name und Adresse. Weichen Bild und Datenteil voneinander ab, frag beim Lieferanten nach.',
    sources: ['ustg_1980/__14', 'ustg_1980/__14b'],
  },
  erechnung_fehlt: {
    title: 'Lieferant schickt ab 2027 nur eine PDF statt einer E-Rechnung',
    words: 'falsches Format Papier Vorsteuer verlieren nachfordern Tankstelle Baumarkt Kassenbon 250 Euro Restaurant',
    text: 'Ab 1.1.2027 müssen Lieferanten mit mehr als 800.000 € Umsatz im Vorjahr anderen Unternehmen in Deutschland E-Rechnungen schicken, ab 2028 auch die kleineren. Für Leistungen aus 2027 sind PDF und Papier von kleineren Lieferanten also noch in Ordnung. Auch bei Tankstelle, Baumarkt oder Restaurant gilt die Pflicht, sobald mehr als 250 € auf der Rechnung stehen. Bis 250 € reicht der Kassenbon. Wie viel Umsatz ein Lieferant macht, siehst du nicht. Bei einem großen bittest du am besten schriftlich um eine E-Rechnung, denn für die Vorsteuer brauchst du eine ordentliche Rechnung. Ob sie sonst in Gefahr ist, klärt im Einzelfall die Steuerberatung. Rechnungen aus dem Ausland betrifft das meist nicht.',
    sources: ['ustg_1980/__14', 'ustg_1980/__15', 'ustg_1980/__27', 'ustdv_1980/__33'],
  },
  betriebsfeier: {
    title: 'Weihnachtsfeier und andere Betriebsfeiern',
    words: 'Sommerfest Weihnachtsessen Mitarbeiter Team Ausflug 110 Euro Freibetrag Teilnehmerliste',
    text: 'Für bis zu zwei Feiern im Jahr bleiben je Mitarbeiter und Feier 110 € steuerfrei, wenn alle aus dem Betrieb oder der Abteilung kommen dürfen. Zusammengezählt wird alles mit Umsatzsteuer: Essen, Raum, Musik, auch der Anteil einer Begleitung. Geteilt wird durch alle, die da waren, also führ eine Teilnehmerliste. Was über 110 € liegt, ist Arbeitslohn. Der Betrieb kann ihn pauschal mit 25 % Lohnsteuer übernehmen. Das betrifft Angestellte. Wer allein arbeitet, feiert privat. Wie es in die Lohnabrechnung kommt, besprich mit einer Steuerberatung.',
    sources: ['estg/__19', 'estg/__40'],
  },
  geraet_im_voraus: {
    title: 'Gerät erst nächstes Jahr, Steuer schon dieses Jahr sparen',
    words: 'Investitionsabzugsbetrag IAB Vorauszahlung Vorkasse Lieferung Vorsteuer Maschine Anschaffung geplant',
    text: 'Steht die Anschaffung fest, wird aber erst nächstes Jahr geliefert, gibt es zwei Wege. Erstens die Vorsteuer: Sie zählt schon vor der Lieferung, wenn du eine Rechnung über die Vorauszahlung hast und sie bezahlt ist. Zweitens der Investitionsabzugsbetrag: Bis zu 50 % der geplanten Kosten mindern den Gewinn schon dieses Jahr, auch ohne Bestellung. Dafür darf der Gewinn höchstens 200.000 € sein, und das Gerät muss danach fast nur betrieblich genutzt werden, bis zum Ende des Jahres nach dem Kauf. Er kommt erst in die Steuererklärung, zu buchen ist nichts. Besprich mit einer Steuerberatung, ob es sich lohnt: Wird doch nichts gekauft, rechnet das Finanzamt den Abzug zurück.',
    sources: ['ustg_1980/__15', 'estg/__7g'],
  },
  krankenkasse_voraus: {
    title: 'Krankenversicherung im Voraus zahlen',
    words: 'Beiträge vorauszahlen Sonderausgaben Jahresende Steuern sparen PKV GKV Pflegeversicherung drei Jahre',
    text: 'Beiträge zur eigenen Kranken- und Pflegeversicherung sind keine Betriebsausgabe, mindern aber als Sonderausgaben die Einkommensteuer, soweit sie die Grundversorgung betreffen. Wer in einem guten Jahr Beiträge für die nächsten Jahre vorauszahlt, setzt sie sofort ab, zusammen bis zum Dreifachen der Beiträge dieses Jahres. Was darüber liegt, zählt erst in dem Jahr, für das es gezahlt ist. In den Jahren danach ist dann oft Platz für andere Versicherungen. Das Geld ist erst einmal weg, und die Versicherung muss mitmachen: Frag sie vorher. Besprich mit einer Steuerberatung, ob es sich lohnt, am besten noch vor den Feiertagen.',
    sources: ['estg/__10'],
  },
  diensthandy: {
    title: 'Handy und Laptop für Mitarbeiter',
    words: 'Diensthandy Smartphone Tablet privat nutzen steuerfrei Gehaltserhöhung Extra Benefit',
    text: 'Gibt der Betrieb Angestellten ein Handy, ein Tablet oder einen Laptop, dürfen sie es auch privat nutzen, ohne dass Lohnsteuer anfällt. Das Gerät muss dem Betrieb gehören. Verschenkt er es, gilt das nicht. Kauf und Vertrag laufen auf den Betrieb und sind Betriebsausgaben. Nutzt du als Inhaber dein Handy selbst auch privat, zählt nur der betriebliche Teil. Wie hoch der ist, besprich mit einer Steuerberatung.',
    sources: ['estg/__3', 'estg/__4'],
  },
  kuenstlersozialabgabe: {
    title: 'Künstlersozialabgabe für Grafik, Fotos und Texte',
    words: 'KSK Künstlersozialkasse Grafiker Fotograf Webdesigner Texter Influencer Logo Flyer Website Werbung selbstständig melden',
    text: 'Wer für die eigene Werbung Selbstständige mit Grafik, Fotos oder Texten beauftragt, zahlt darauf eine Abgabe an die Künstlersozialkasse, sobald es im Kalenderjahr zusammen mehr als 1.000 € ohne Umsatzsteuer sind. Das gilt auch, wenn die beauftragte Person selbst nicht dort versichert ist. Bei einer Website kommt es darauf an, was gemacht wird: Laut Künstlersozialkasse zählt sie, sobald Gestaltung dabei ist. Reines Programmieren, Einrichten und Pflegen zählt nicht. Auch Rechnungen von GmbH, UG, KG und OHG und reine Druckkosten zählen nicht. Gemeldet wird die Summe eines Jahres bis zum 31. März des nächsten Jahres. Ob ein Auftrag dazugehört, klärt am besten die Steuerberatung.',
    sources: ['ksvg/__24', 'ksvg/__25', 'ksvg/__27', 'https://www.kuenstlersozialkasse.de/unternehmen-und-verwerter/faq-unternehmen-und-verwerter'],
  },
  krank_erstattung: {
    title: 'Geld zurück, wenn Angestellte krank sind',
    words: 'Umlage U1 Lohnfortzahlung Entgeltfortzahlung Krankheit Krankmeldung Mutterschutz Minijob Knappschaft Erstattung',
    text: 'Betriebe mit in der Regel höchstens 30 Angestellten bekommen einen Teil des Lohns zurück, den sie bei Krankheit weiterzahlen. Das Gesetz nennt 80 %, die Krankenkasse kann in ihrer Satzung weniger festlegen, aber nicht unter 40 %. Auszubildende zählen bei den 30 nicht mit, ihr Lohn wird aber auch erstattet. Der Zuschuss zum Mutterschaftsgeld kommt ganz zurück, unabhängig von der Größe des Betriebs. Das Geld gibt es nur auf Antrag, bei der Krankenkasse der erkrankten Person, bei Minijobs bei der Knappschaft-Bahn-See. Wer die Löhne abrechnet, weiß, ob der Antrag gestellt ist.',
    sources: ['aufag/__1', 'aufag/__2', 'aufag/__9'],
  },
  extras_angestellte: {
    title: 'Extras für Angestellte: Urlaub und Kindergarten',
    words: 'Erholungsbeihilfe Urlaubsgeld Urlaubszuschuss Kita Kindergartenzuschuss Gehaltserhöhung Benefit steuerfrei',
    text: 'Zum Urlaub kann der Betrieb eine Erholungsbeihilfe zahlen, im Jahr bis zu 156 € für die angestellte Person, 104 € für den Ehepartner und 52 € für jedes Kind. Er übernimmt dafür pauschal 25 % Lohnsteuer und achtet darauf, dass das Geld wirklich für die Erholung ausgegeben wird. Kosten für den Kindergarten oder eine ähnliche Einrichtung darf er steuerfrei übernehmen, solange das Kind noch nicht schulpflichtig ist. Das muss zusätzlich zum vereinbarten Lohn kommen. Eine Umwandlung von Lohn zählt nicht. Wie beides in die Lohnabrechnung kommt, weiß die Steuerberatung.',
    sources: ['estg/__40', 'estg/__3'],
  },
  zuschlaege: {
    title: 'Zuschläge für Nacht, Sonntag und Feiertag',
    words: 'Nachtarbeit Sonntagsarbeit Weihnachten Silvester Feiertagszuschlag Lohn steuerfrei Angestellte',
    text: 'Zuschläge für wirklich geleistete Arbeit zu diesen Zeiten sind für Angestellte steuerfrei, zusätzlich zum normalen Lohn: nachts von 20 bis 6 Uhr bis 25 %, sonntags bis 50 %, an Feiertagen und an Silvester ab 14 Uhr bis 125 %, an Heiligabend ab 14 Uhr, an den Weihnachtstagen und am 1. Mai bis 150 %. Gerechnet wird mit höchstens 50 € Stundenlohn. Die Stunden müssen aufgeschrieben sein. Für die Sozialversicherung gelten engere Grenzen, das klärt die Lohnabrechnung oder eine Steuerberatung.',
    sources: ['estg/__3b'],
  },
  auskunft_finanzamt: {
    title: 'Auskunft vom Finanzamt: worauf Verlass ist',
    words: 'Finanzamt anrufen Telefon verbindliche Auskunft Antrag Gebühr sicher',
    text: 'Vor einem großen Schritt lässt sich beim Finanzamt eine verbindliche Auskunft beantragen, etwa vor einem Verkauf oder einer Umwandlung. Das geht nur, solange noch nichts geschehen ist, nur für einen genau beschriebenen Fall, und es kostet meist eine Gebühr. Ein Anruf ersetzt das nicht. Notier dir trotzdem Tag, Namen und Antwort. Den Antrag stellt am besten eine Steuerberatung.',
    sources: ['ao_1977/__89'],
  },
  beleg_berichtigen: {
    title: 'Einen gebuchten Beleg zurücknehmen, berichtigen oder stornieren',
    text: 'Ein gebuchter Beleg, der noch nicht festgeschrieben und nicht exportiert ist, lässt sich löschen: erst die Zahlung lösen, dann den Beleg in Lexware mit dem Stift öffnen und speichern, er ist danach Entwurf, und den Entwurf mit dem Papierkorb löschen. Ist er festgeschrieben, geht das nicht mehr. Stimmt nur eine Angabe nicht, öffnet der Stift „Berichtigen“: Lexware storniert den alten Beleg und legt eine Kopie zum Ändern an. Ist er ganz hinfällig, storniert ihn der Papierkorb mit einem Grund. In beiden Fällen bleibt der alte Beleg als storniert sichtbar, zugeordnete Zahlungen werden frei und sind neu zuzuordnen.',
    sources: ['548200-rechnungen-und-entwurfe-in-lexware-office-loschen', '548776-wie-berichtige-ich-einen-beleg'],
  },
  steuer_ruecklage: {
    title: 'Geld für die Einkommensteuer zurücklegen, Nachzahlung und Vorauszahlung',
    text: 'Wie gut ein Jahr lief, erfährt das Finanzamt erst aus der Steuererklärung. Dann verlangt es die Steuer dafür nach und richtet auch die Vorauszahlungen danach aus, bis zu 15 Monate nach Ende eines Jahres sogar noch für dieses. So können zwei Jahre auf einmal fällig werden. Daran sind schon gesunde Betriebe gescheitert. Vorauszahlungen sind am 10. März, 10. Juni, 10. September und 10. Dezember fällig, ab 400 € im Jahr. Wer früh merkt, dass es gut läuft, bittet das Finanzamt selbst um eine Anpassung. Dann kommt die Steuer in vier Teilen statt auf einmal. Bis dahin hilft ein eigenes Konto, auf das von jedem Eingang ein Teil geht. Wie viel, weiß die Steuerberatung, denn es hängt vom ganzen Einkommen ab.',
    sources: ['estg/__37', 'estg/__32a', 'https://finanzen.hessen.de/sites/finanzen.hessen.de/files/2026-04/steuerwegweiser_fuer_existenzgruender-stand_april_2026.pdf', 'https://www.lexware.de/wissen/buchhaltung-finanzen/nachtraegliche-steuervorauszahlung/', 'https://www.lexware.de/wissen/gruendung/steuerfehler-diese-fehler-kommen-dich-teuer-zu-stehen/'],
    words: 'Rücklage sparen Steuerbescheid Finanzamt vierteljährlich Quartal Steuernachzahlung Gründer erste drei Jahre viel verdient Gewinn',
  },
  steuerbescheid_postfach: {
    title: 'Steuerbescheid im ELSTER-Postfach und Einspruch',
    text: 'Bescheide ab dem 1. Januar 2027 kommen in der Regel nicht mehr mit der Post, wenn du deine Steuererklärung selbst elektronisch abgegeben hast. Das Finanzamt legt sie dann in dein Postfach bei ELSTER und schickt dir am selben Tag eine Nachricht. Am vierten Tag danach gilt der Bescheid als bekannt gegeben, auch wenn du ihn nie öffnest. Ab dann hast du einen Monat Zeit für einen Einspruch. Sieh deshalb gleich nach, wenn eine Nachricht kommt, und prüfe, ob bei ELSTER deine aktuelle E-Mail-Adresse steht. Möchtest du Bescheide weiter mit der Post, kannst du das beim Finanzamt beantragen, auch dauerhaft. Hat deine Steuerberatung die Erklärung abgegeben und eine Vollmacht dafür, bekommt meist sie den Bescheid. Ob sich ein Einspruch lohnt, besprich mit ihr.',
    sources: ['ao_1977/__122a', 'aoeg_1977/art_97__28', 'ao_1977/__355', 'ao_1977/__122'],
    words: 'Elster digital elektronisch online Brief Post Papier Frist verpasst widersprechen Widerspruch falsch Bescheid erhalten bekommen Benachrichtigung Finanzamt',
  },
  steuer_stunden: {
    title: 'Steuern nicht zahlen können: Stundung',
    text: 'Melde dich beim Finanzamt, bevor die Zahlung fällig ist. Auf Antrag kann es dir Zeit geben, das heißt Stundung. Dafür musst du erklären, warum dich die Zahlung jetzt hart trifft und wie du später zahlst. Oft will das Amt eine Sicherheit, und in der Regel kommen Zinsen dazu. Ein Anspruch darauf besteht nicht. Einbehaltene Lohnsteuer lässt sich nicht stunden. Wer einfach nicht zahlt, bekommt für jeden angefangenen Monat 1 % Säumniszuschlag dazu. Sind nur die Vorauszahlungen zu hoch, weil du weniger verdienst, ist der Antrag auf Anpassung der bessere Weg. Sprich mit deiner Steuerberatung, bevor du den Antrag stellst.',
    sources: ['ao_1977/__222', 'ao_1977/__234', 'ao_1977/__240', 'estg/__37'],
    words: 'kein Geld pleite Raten Ratenzahlung abstottern später zahlen Aufschub Nachzahlung zu hoch Finanzamt mahnt Mahnung Vollstreckung Pfändung klamm knapp bei Kasse leisten',
  },
  vorauszahlung_senken: {
    title: 'Weniger verdient: Vorauszahlungen und Kassenbeitrag senken lassen',
    text: 'Vorauszahlungen zur Einkommensteuer richten sich nach dem letzten Steuerbescheid. Verdienst du deutlich weniger, kann das Finanzamt sie auf Antrag senken, bis 15 Monate nach Ende des Jahres. Bei ELSTER heißt das Formular Antrag auf Anpassung von Vorauszahlungen. Dafür brauchst du eine Schätzung, was dieses Jahr übrig bleibt. Zahlst du Gewerbesteuer voraus, frag auch danach. Ob es klappt, entscheidet das Amt. War die Schätzung zu niedrig, zahlst du später nach. Bist du freiwillig gesetzlich versichert, kann danach auch dein Kassenbeitrag sinken: wenn dein Gewinn um mehr als ein Viertel unter dem letzten Steuerbescheid liegt. Die Kasse will dafür einen Antrag und den neuen Vorauszahlungsbescheid und senkt erst ab dem Monat danach. Besprich die Schätzung mit deiner Steuerberatung.',
    sources: ['estg/__37', 'gewstg/__19', 'https://informationsportal.de/wp-content/uploads/2024-03-20_Beitragsverfahrensgrundsaetze_Selbstzahler_11.Aenderung_final_Stand_01.04.2024_barrierefrei.pdf', 'https://www.tk.de/techniker/versicherung/gut-versichert-in-jeder-lebenslage/versichert-als-selbststaendige/gewinneinbruch/krankenkassen-beitrag-nach-gewinneinbruch-2006908'],
    form: { label: 'Zum Antrag bei ELSTER', address: 'https://www.elster.de/eportal/formulare-leistungen/alleformulare/eingvorauszlg', read: '2026-12-29', form: true },
    words: 'Anpassung herabsetzen reduzieren schlechtes Jahr läuft schlecht mies weniger Steuern zahlen Finanzamt knapp Umsatz eingebrochen Gewinneinbruch weniger Aufträge Flaute Krankenkasse Beitrag senken zu hoch Luft',
  },
  ksk_selbst: {
    title: 'Selbst in der Künstlersozialkasse: eigener Beitrag',
    words: 'KSK Künstlersozialkasse Beitrag Abbuchung Lastschrift absetzen Einkommen melden Grafikerin Fotografin Illustratorin Texterin Musiker',
    text: 'Bist du dort versichert, ist dein eigener Beitrag keine Betriebsausgabe, sondern privat. Absetzen kannst du ihn trotzdem: Beiträge zu Rente, Krankenkasse und Pflege gehören als Sonderausgaben in deine private Steuererklärung. Bis zum 1. Dezember meldest du, was du im nächsten Jahr voraussichtlich verdienst. Ändert sich das deutlich, kannst du es auch im laufenden Jahr melden.',
    sources: ['estg/__10', 'ksvg/__12'],
  },
  ksk_abzug: {
    title: 'Kunde zieht die Künstlersozialabgabe vom Honorar ab',
    words: 'KSK Künstlersozialabgabe Künstlersozialkasse abgezogen abzgl. Abzug Kunde zieht ab weniger überwiesen Honorar Grafikerin Fotografin Illustratorin Texterin Musiker',
    text: 'Die Abgabe, die deine Kunden an die Künstlersozialkasse zahlen, tragen sie selbst. Laut Künstlersozialkasse dürfen sie sie dir nicht vom Honorar abziehen, und eine Vereinbarung darüber ist nichtig. Zieht ein Kunde sie trotzdem ab, ist das kein Skonto: Der Rest der Rechnung bleibt offen, und du kannst ihn nachfordern.',
    sources: ['https://www.kuenstlersozialkasse.de/unternehmen-und-verwerter/faq-unternehmen-und-verwerter', 'ksvg/__36a', 'sgb_1/__32'],
  },
  design_steuersatz: {
    title: '7 oder 19 % für Grafik, Fotos, Illustrationen und Texte',
    words: 'Steuersatz Mehrwertsteuer Umsatzsteuer ermäßigt Nutzungsrecht Urheberrecht Logo Entwurf Flyer Design Grafikdesign Webdesign Fotograf Passbild Druck',
    text: 'Es kommt darauf an, was du mit dem Kunden vereinbart hast. Räumst du ihm ein Nutzungsrecht an einem geschützten Entwurf, Bild oder Text ein und ist das der Kern der Leistung, gelten 7 %. Das Finanzamt richtet sich bei Grafik nach der Vereinbarung, wenn sie nicht offensichtlich danebenliegt. Nur das Wort „Nutzungsrecht“ auf der Rechnung reicht nicht. Ohne Nutzungsrecht gelten 19 %, etwa für Beratung. Auch Passbilder und Familienfotos, von denen der Kunde nur Abzüge oder Dateien bekommt, haben 19 %. Software, die der Kunde einfach benutzt, ebenso. Schreib das Nutzungsrecht deshalb schon ins Angebot. Bist du unsicher, frag deine Steuerberatung: Wer 19 % ausweist, schuldet sie auch.',
    sources: ['ustg_1980/__12', 'https://datenbank.nwb.de/Dokument/378652_12___7/', 'ustg_1980/__14c'],
  },
  krankenkasse_selbst: {
    title: 'Eigene Krankenkasse: Nachzahlung für Selbstständige',
    text: 'Freiwillig gesetzlich Versicherte zahlen erst einmal einen vorläufigen Beitrag, nach dem letzten Steuerbescheid oder am Anfang nach der eigenen Schätzung. Mit dem Steuerbescheid für das Jahr wird endgültig gerechnet. War der Gewinn höher, fordert die Kasse den Unterschied nach. Wer mehr verdient als geschätzt, legt also Geld zurück und spricht mit der Kasse. Den Bescheid will sie binnen drei Jahren nach Ende des Jahres sehen, sonst setzt sie den Höchstbeitrag fest. 2026 sind das im Schnitt rund 1.000 € im Monat, der Mindestbeitrag liegt bei rund 225 €, jeweils ohne Pflege. Auch im Nebenberuf aufpassen: Wird die Selbstständigkeit zum Hauptberuf, endet die Versicherung über die Anstellung oder die Familie. Die eigenen Beiträge sind keine Betriebsausgabe, sondern privat. Sie gehören als Sonderausgaben in die private Steuererklärung.',
    sources: ['sgb_5/__240', 'sgb_5/__5', 'sgb_5/__10', 'estg/__10', 'https://www.bundesgesundheitsministerium.de/beitraege', 'https://www.verbraucherzentrale.de/wissen/gesundheit-pflege/krankenversicherung/freiwillig-versichert-in-der-gesetzlichen-krankenkasse-das-muessen-sie-wissen-83661', '548344-die-grossten-buchhaltungs-irrtumer'],
    words: 'Krankenversicherung GKV AOK TK Barmer Beitrag nebenberuflich Nebengewerbe Familienversicherung Rückzahlung',
  },
  rente_selbst: {
    title: 'Rentenversicherung: wann Selbstständige einzahlen müssen',
    text: 'Manche Selbstständige sind in der Rentenversicherung pflichtig und wissen es nicht: wer auf Dauer und im Wesentlichen für einen einzigen Auftraggeber arbeitet und niemanden fest anstellt, selbstständige Lehrer und Dozenten ohne Angestellte und viele Handwerker, die in der Handwerksrolle stehen. „Im Wesentlichen“ heißt etwa fünf Sechstel der Einnahmen. Melden muss man sich selbst, binnen drei Monaten nach dem Start, sonst können Beiträge für frühere Zeiten nachgefordert werden. Wer neu anfängt und nur einen Auftraggeber hat, kann sich auf Antrag bis zu drei Jahre befreien lassen. Ob es dich trifft, klären die Rentenversicherung oder die Steuerberatung.',
    sources: ['sgb_6/__2', 'sgb_6/__6', 'sgb_6/__190a', 'https://www.ihk.de/chemnitz/recht-und-steuern/rechtsinformationen/arbeits-und-sozialrecht/rentenversicherungspflicht-arbeitnehmeraehnlicher-selbstaendiger-5369162'],
    words: 'Rente Scheinselbstständigkeit nur ein Kunde Hauptkunde Trainer Yogalehrer Kursleiter Nachforderung DRV',
  },
  gewerbesteuer: {
    title: 'Gewerbesteuer: ab wann sie anfällt',
    text: 'Einzelunternehmen und Personengesellschaften haben einen Freibetrag von 24.500 € Gewinn im Jahr, erst darüber fällt Gewerbesteuer an. Freie Berufe zahlen keine, eine GmbH oder UG hat keinen Freibetrag. Einzelunternehmer bekommen einen großen Teil auf die Einkommensteuer angerechnet. Trotzdem kommt sie als eigener Bescheid von der Gemeinde, mit eigenen Vorauszahlungen am 15. Februar, 15. Mai, 15. August und 15. November. Auch dafür Geld zurücklegen.',
    sources: ['gewstg/__11', 'gewstg/__2', 'gewstg/__19', 'estg/__35', 'estg/__18'],
    words: 'Gemeinde Stadt Hebesatz Freibetrag Gewerbe Freiberufler',
  },
  abschreibung: {
    title: 'Schneller abschreiben: Computer in einem Jahr, Maschinen, Elektroauto',
    text: 'Computer, Zubehör und Software darf man in einem Jahr ganz abschreiben statt über drei. Das ist eine Wahl, keine Pflicht. In Lexware heißt sie „Sofortabschreibung“ und lässt sich an der Anlage einstellen, auch nachträglich. Das ändert dann auch schon gerechnete Gewinne. Kameras gehören nicht dazu. Andere bewegliche Anschaffungen von Juli 2025 bis Ende 2027 darf man fallend abschreiben, mit bis zu 30 % im Jahr, Elektroautos im ersten Jahr zu 75 %. Kleinere Betriebe bis 200.000 € Gewinn können zusätzlich 40 % der Kosten vorziehen oder schon vor dem Kauf bis zu 50 % abziehen. Insgesamt wird es dadurch nicht mehr, nur früher. In einem guten Jahr lohnt sich das meist, in einem schwachen kann es verpuffen. Welche Art passt, klärt die Steuerberatung.',
    sources: ['548767-sofortabschreibung-bei-computer-und-zubehor', '548823-wie-wechsele-ich-die-abschreibungsmethode', 'estg/__7', 'estg/__7g'],
    words: 'AfA Laptop Notebook PC Handy Drucker Nutzungsdauer degressiv linear Investitionsabzugsbetrag Sonderabschreibung neues Gesetz Steuern sparen',
  },
  kleinunternehmer_wechsel: {
    title: 'Über der Grenze: vom Kleinunternehmer zur Umsatzsteuer',
    text: 'Das Finanzamt informierst du selbst, sobald die Grenze überschritten ist. Ab dem Wechsel steht auf jeder Rechnung Umsatzsteuer, und du gibst Voranmeldungen ab. Wer weiter an Privatleute zum selben Preis verkauft, zahlt die Steuer aus der eigenen Tasche, also rechtzeitig neue Preise machen. Dafür bekommst du die Vorsteuer aus deinen Einkäufen zurück. Für größere Anschaffungen aus der Zeit davor kann ein Teil der Vorsteuer noch nachträglich drin sein, innerhalb von fünf Jahren. Man kann auch freiwillig wechseln, etwa vor einer großen Anschaffung oder wenn fast alle Kunden Firmen sind. Das bindet in der Regel fünf Jahre. Besprich den Zeitpunkt vorher mit der Steuerberatung.',
    sources: ['548698-hast-du-die-umsatzgrenze-fur-die-kleinunternehmerregelung-uberschritten', '548278-kleinunternehmerregelung', 'ustg_1980/__15a', 'ustg_1980/__19'],
    words: 'Kleingewerbe Regelbesteuerung zu viel Umsatz 25000 100000 Umstieg Option Vorsteuerabzug verzichten',
  },
  umsatzsteuer_falsch: {
    title: 'Umsatzsteuer versehentlich auf der Rechnung',
    text: 'Wer Umsatzsteuer auf eine Rechnung schreibt, schuldet sie dem Finanzamt, auch wenn er sie gar nicht hätte ausweisen dürfen, etwa als Kleinunternehmer. Dasselbe gilt für den zu viel ausgewiesenen Teil, wenn 19 % statt 7 % darauf stehen. Heraus kommt man nur, indem man die Rechnung gegenüber dem Kunden berichtigt. Deshalb nie von Hand eine Steuer dazuschreiben, weil der Kunde es so möchte.',
    sources: ['ustg_1980/__14c'],
    words: 'falsch ausgewiesen Kleinunternehmer Mehrwertsteuer Fehler berichtigen falscher Steuersatz',
  },
  versicherungen: {
    title: 'Versicherungen: warum keine Mehrwertsteuer darauf ist',
    text: 'Auf Versicherungen gibt es keine Umsatzsteuer, denn sie sind davon befreit. Was mit 19 % auf der Rechnung steht, ist meist die Versicherungssteuer. Das ist eine andere Steuer, die nur zufällig gleich hoch ist. Zurück bekommst du sie nicht, als Vorsteuer darf sie nie gebucht werden. Dafür zählt bei einer betrieblichen Versicherung der ganze Betrag samt Versicherungssteuer als Ausgabe. Private Versicherungen wie die eigene Krankenkasse sind keine Betriebsausgabe.',
    sources: ['548344-die-grossten-buchhaltungs-irrtumer', 'ustg_1980/__4', 'versstg/__6'],
    words: 'Versicherungsteuer Vorsteuer Mehrwertsteuer 19 Prozent Haftpflicht Kfz-Versicherung Allianz warum',
  },
  keine_ausgabe: {
    title: 'Was keine Betriebsausgabe ist: Bußgeld, Spende, Tilgung',
    text: 'Bußgelder und Verwarnungsgelder zahlt man aus der privaten Tasche, auch wenn sie bei einer Fahrt für den Betrieb anfielen. Spenden sind bei Einzelunternehmen ebenfalls privat. Beim Kredit sind nur die Zinsen eine Ausgabe, die Tilgung nicht, und die Auszahlung ist keine Einnahme. Ein neuer Firmenwagen zählt nicht auf einmal als Ausgabe, sondern über die Abschreibung.',
    sources: ['548344-die-grossten-buchhaltungs-irrtumer', 'estg/__4', 'estg/__12'],
    words: 'Strafzettel Knöllchen Blitzer Parken falsch geparkt Strafe absetzen Darlehen Irrtum',
  },
  steuertermine: {
    title: 'Steuertermine der nächsten Wochen',
    text: 'Vier Termine kehren wieder. Die Umsatzsteuer-Voranmeldung ist am 10. Tag nach dem Monat oder Quartal fällig, mit Dauerfristverlängerung einen Monat später. Wer damit monatlich abgibt, zahlt dafür bis 10. Februar eine Sondervorauszahlung. Die Einkommensteuer wird am 10. März, Juni, September und Dezember vorausgezahlt, die Gewerbesteuer am 15. Februar, Mai, August und November. Ob und wie viel, steht im Bescheid. Fällt ein Termin auf ein Wochenende oder einen Feiertag, gilt der nächste Werktag. Kleinunternehmer geben in der Regel keine Voranmeldung ab. Wer Angestellte hat, meldet dazu die Lohnsteuer.',
    sources: ['ustg_1980/__18', 'ustdv_1980/__48', 'estg/__37', 'gewstg/__19', 'ao_1977/__108'],
    words: 'Termine Kalender Fristen was kommt auf mich zu nächster Monat Januar Februar Vorauszahlung Sondervorauszahlung anstehen Urlaub',
  },
  verspaetet: {
    title: 'Zu spät beim Finanzamt: was es kostet',
    text: 'Wer eine Steuer zu spät zahlt, zahlt je angefangenem Monat 1 % dazu. Bis zu drei Tage Verspätung bleiben bei einer Überweisung ohne Folgen. Kommt eine Steuererklärung zu spät, kann das Finanzamt einen Verspätungszuschlag verlangen, bei Jahreserklärungen muss es das ab einem gewissen Verzug sogar. Die Umsatzsteuer-Voranmeldung ist am 10. Tag nach dem Monat oder Quartal fällig, am Wochenende oder Feiertag erst am nächsten Werktag. Mit einer Dauerfristverlängerung hast du einen Monat länger Zeit. Wird es eng, vorher beim Finanzamt melden statt abwarten.',
    sources: ['ustg_1980/__18', 'ao_1977/__108', 'ustdv_1980/__46', 'ao_1977/__240', 'ao_1977/__152'],
    words: 'Säumniszuschlag Mahnung Finanzamt Voranmeldung abgeben wann fällig Termin Dauerfristverlängerung Frist verpasst vergessen Strafe Zinsen',
  },
  bilanzpflicht: {
    title: 'Ab wann eine Bilanz nötig wird',
    text: 'Gewerbetreibende mit mehr als 800.000 € Umsatz oder mehr als 80.000 € Gewinn im Jahr müssen Bücher führen und eine Bilanz machen statt der einfachen Gewinnermittlung. Es beginnt erst mit dem Jahr, nachdem das Finanzamt darauf hingewiesen hat. Freie Berufe betrifft das nicht. Kommst du in die Nähe, sprich früh mit der Steuerberatung, denn die Umstellung macht Arbeit.',
    sources: ['ao_1977/__141'],
    words: 'Buchführungspflicht EÜR doppelte Buchführung Einnahmenüberschussrechnung GuV',
  },
  steuer_ausland_falsch: {
    title: 'Falsche Umsatzsteuer auf einer Rechnung aus dem Ausland',
    words: 'ausländische Mehrwertsteuer VAT italienische österreichische korrigierte Rechnung verlangen Hinweis fehlt',
    text: 'Berechnet ein Dienstleister aus dem EU-Ausland seine eigene Umsatzsteuer, obwohl die Leistung in Deutschland zu versteuern ist, stimmt die Rechnung nicht. Die deutsche Umsatzsteuer schuldest du trotzdem (§ 13b), auch wenn der Hinweis darauf fehlt. Die fremde Steuer bekommst du nicht als Vorsteuer zurück. Am besten zahlst du erst, wenn eine korrigierte Rechnung ohne diese Steuer da ist. Anders ist es bei Hotel, Restaurant oder Tanken vor Ort: Dort gehört die fremde Steuer dazu.',
    sources: ['ustg_1980/__13b', 'ustg_1980/__3a', 'ustg_1980/__15', 'intern/A36', 'intern/A49', 'intern/U3', 'intern/U23'],
  },
  voranmeldung_gewinn: {
    title: 'Warum Voranmeldung und Gewinnermittlung nicht gleich sind',
    words: 'EÜR Unterschied Umsatzsteuer Vorsteuer Dezember weicht ab Zahlen passen nicht zusammen',
    text: 'Bei der Einnahmenüberschussrechnung zählt eine Ausgabe, wenn sie bezahlt ist. Die Vorsteuer daraus zählt schon, sobald die Leistung da ist und die Rechnung vorliegt. Eine Rechnung vom Dezember, die du im Januar bezahlst, bringt ihre Vorsteuer also noch im alten Jahr, der Gewinn sinkt erst im neuen. Am Jahresende weichen beide Zahlen deshalb voneinander ab, ohne dass etwas falsch ist.',
    sources: ['estg/__11', 'ustg_1980/__15', 'intern/A15'],
  },
  anlage_buchung: {
    title: 'Anlagen in Lexware: wann abgeschrieben wird und was bei Änderungen geschieht',
    words: 'Abschreibung fehlt noch nicht gebucht Anlagenverwaltung verkauft kaputt Buchverlust',
    text: 'Lexware bucht die Abschreibung immer erst am Monatsende. Vorher ist im Gewinn nichts davon zu sehen. Berichtigst du einen Beleg, zu dem eine Anlage gehört, wird auch die Anlage gelöscht oder storniert, und du erfasst sie danach neu. Ist ein Gerät verkauft oder kaputt, beendet „Abschreibung beenden“ nur die Abschreibung. Was es noch wert war, bucht Lexware dabei nicht aus. Das klärt die Steuerberatung.',
    sources: ['548642-wie-erfasse-ich-eine-anlage-mit-bezug-zu-einem-beleg', '548776-wie-berichtige-ich-einen-beleg', 'intern/A58'],
  },
  schlussrechnung: {
    title: 'Abschläge und Schlussrechnung',
    words: 'Abschlagsrechnung Teilrechnung Anzahlung Kunde Baustelle abziehen',
    text: 'In der Schlussrechnung zieht Lexware nur Abschlagsrechnungen ab, die vollständig bezahlt sind. Eine offene oder nur teilweise bezahlte geht nicht. Hat der Kunde einen Abschlag gar nicht bezahlt, wird diese Abschlagsrechnung vorher storniert. Jeder Abschlag hat einen festen Betrag, und in der nächsten Abschlagsrechnung lässt sich ein früherer nicht abziehen, nur in der Schlussrechnung.',
    sources: ['661465-eine-schlussrechnung-in-lexware-office-erstellen-und-abschlage-verrechnen', '548245-was-ist-eine-abschlagsrechnung'],
  },
  festschreiben: {
    title: 'Festschreiben: was sich danach nicht mehr ändern lässt',
    words: 'festgeschrieben GoBD unveränderbar gesperrt Betriebsprüfung löschen geht nicht',
    text: 'Festgeschriebene Buchungen lassen sich nicht mehr ändern oder löschen, nur noch stornieren und neu erfassen. Verlangt wird das von jedem Betrieb, auch von kleinen, üblicherweise bis zum Ende des Folgemonats. Lexware schreibt von selbst fest, wenn du die Umsatzsteuer-Voranmeldung oder die Zusammenfassende Meldung übermittelst, und beim Saldenvortrag. Auf Wunsch geschieht es auch einmal im Monat automatisch. Fehlt die Festschreibung, kann das Finanzamt bei einer Prüfung die Buchführung verwerfen und schätzen.',
    sources: ['548165-festschreibung-richtig-gemacht', 'ao_1977/__146'],
  },
  xrechnung_fehler: {
    title: 'Fehlermeldungen bei der XRechnung, etwa R010',
    words: 'E-Rechnung abgelehnt Prüfbericht Laufzettel Fehlercode Behörde R020 R012',
    text: 'Lehnt der Empfänger eine XRechnung ab, steht im Prüfbericht ein Fehlercode. „Error“ heißt, die Rechnung ist ungültig und muss korrigiert werden. „Warning“ ist nur ein Hinweis. R010 bedeutet: Im Kontakt des Kunden fehlt die E-Mail-Adresse. Trag sie dort ein, mit dem Typ „Alternativ“. Bei R020 fehlt deine eigene E-Mail-Adresse in den Einstellungen.',
    sources: ['548006-umgang-mit-fehlermeldungen-bei-der-ubertragung-von-xrechnungen'],
  },
  zahlung_vorschlag: {
    title: 'Warum Lexware zu einer Zahlung keinen Beleg vorschlägt',
    words: 'Zuordnungsvorschlag Umsatz zuordnen findet nicht Bankumsatz passt nicht',
    text: 'Lexware schlägt einen Beleg vor, wenn er als noch nicht bezahlt oder als Abbuchung erfasst ist, der offene Betrag genau stimmt und das Belegdatum höchstens 90 Tage vor und 30 Tage nach der Zahlung liegt. Passt nur der Betrag, sucht es weiter, aber nicht, wenn derselbe Betrag mehrmals vorkommt. Am besten klappt es, wenn die Rechnungsnummer im Verwendungszweck steht. Für private Bankkonten macht Lexware keine Vorschläge.',
    sources: ['548900-zuordnungsvorschlage-fur-deine-bankumsatze'],
  },
  steuerberater_zugang: {
    title: 'Dem Steuerberater Zugang zu Lexware geben',
    words: 'Steuerkanzlei einladen Kanzlei Zugriff Kosten was sieht',
    text: 'Unter Einstellungen, Benutzer, „+ Steuerberater anlegen“ lädst du die Kanzlei ein. Du brauchst dafür die Berechtigung Administration und die E-Mail-Adresse, mit der die Kanzlei bei Lexware angemeldet ist. Der Zugang ist für beide kostenlos. Die Kanzlei sieht fast alles, auch alle angebundenen Bankkonten. Einschränken lässt sich das nicht. Überweisungen ausführen oder Rechnungen verschicken kann sie nicht. Was sie getan hat, steht in der Protokollierung.',
    sources: ['548601-steuerberater-zugang-fur-deinen-account-einrichten', '880193-haufige-fragen-zum-steuerberater-zugang'],
  },
  kurtaxe: {
    title: 'Kurtaxe und Bettensteuer auf der Rechnung',
    text: 'Es kommt darauf an, wer die Abgabe schuldet. Schuldet sie der Gast und zieht der Vermieter sie nur für die Gemeinde ein, ist sie ein durchlaufender Posten: Sie gehört nicht zum Entgelt, es kommt keine Umsatzsteuer darauf, und sie steht als eigene Position mit 0 % auf der Rechnung. Schuldet sie der Vermieter selbst, gehört sie zum Preis der Übernachtung und wird mit ihr versteuert, auch wenn er sie einzeln nennt. Das ist oft bei der Bettensteuer so.',
    sources: ['ustg_1980/__10', 'ustg_1980/__12'], words: 'Gästebeitrag Kurabgabe Kurbeitrag City Tax Übernachtungssteuer Beherbergungssteuer Ferienwohnung Hotel',
  },
  kurtaxe_bettensteuer: {
    title: 'Kurtaxe oder Bettensteuer: was ist was und wo gilt es',
    text: 'Beides kostet den Gast Geld für die Übernachtung. Die Kurtaxe (auch Kurabgabe, Kurbeitrag, Gästebeitrag, Tourismusbeitrag) ist ein Beitrag zu dem, was der Ort Gästen bietet, etwa Kurpark, Strand und Veranstaltungen. Es gibt sie vor allem in Kur- und Ferienorten, fast immer als festen Betrag je Person und Tag. Die Bettensteuer (auch Übernachtungssteuer, Beherbergungssteuer, City Tax) ist eine Steuer der Stadt auf die Übernachtung, meist ein Anteil vom Preis. Bayern verbietet sie. Geschäftsreisende: Von der Kurtaxe nehmen viele Satzungen sie aus, aber nicht alle. Bei der Bettensteuer dürfen Städte sie ausnehmen, müssen es aber nicht. Was genau gilt, steht in der Satzung des Orts.',
    sources: ['https://keyset.cloud/kurtaxe/', 'https://www.steuerzahler.de/fileadmin/user_upload/Kommunaldatenbank/2026/Bettensteuer/Anhang_-_Bettensteuer.pdf', 'https://www.bundesverfassungsgericht.de/SharedDocs/Pressemitteilungen/DE/2022/bvg22-040.html', 'https://www.gesetze-bayern.de/Content/Document/BayKAG-3', 'https://www.rv.hessenrecht.hessen.de/perma?j=KAG_HE_!_13'], words: 'Unterschied geschäftlich beruflich Dienstreise Citytax Kulturförderabgabe',
  },
} as const satisfies Record<string, Topic>;

export type TopicName = keyof typeof topics;
export const topicNames = Object.keys(topics) as [TopicName, ...TopicName[]];
