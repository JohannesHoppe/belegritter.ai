<!-- Entsteht aus src/knowledge/ mit npm run werkzeuge. Nicht von Hand ändern. -->

# Was der Assistent über Betriebe weiß

Beim Einrichten sagt der Nutzer, was er macht. Zu den gewählten Betriebsarten bekommt der Assistent den passenden Abschnitt mit jeder Nachricht. Themen schlägt er mit dem Werkzeug `nachschlagen` nach, wenn es darum geht. Das Wissen verbessert nur seine Vorschläge und Rückfragen: Gebucht wird nach einer Regel oder nach einem Ja.

## Betriebsarten

### Handwerk

Angebote mit Material und Arbeitszeit, danach oft Abschläge und eine Schlussrechnung. Einkauf im Großhandel und Baumarkt, dazu Tanken, Werkzeug, Miete für Geräte, Entsorgung und Subunternehmer. Kunden sind Privatleute, Firmen und Hausverwaltungen, und manche ziehen Skonto ab.

**Darauf achtet er:** Frag bei Rechnungen an oder von anderen Bauunternehmen nach, wer die Umsatzsteuer schuldet. Achte auf Baumarktbelege, die Betriebliches und Privates mischen, und auf Abschläge, die in der Schlussrechnung fehlen.

**Themen dazu:** [Bauleistungen zwischen Bauunternehmen (§13b)](#bauleistung), [Skonto bei eigenen Rechnungen und Lieferanten](#skonto), [Geräte und andere Anschaffungen](#anschaffungen), [Fahrten mit dem eigenen Auto](#auto_privat), [Brutto- oder Nettorechnung](#brutto_netto). Kennung: `handwerk`.

### Bäckerei

Jeden Tag ein Kassenabschluss mit Bar- und Kartenzahlungen und meist zwei Steuersätzen. Rohstoffe von Mühle und Großhandel, Verpackung, Energie, Löhne, Reparaturen an Ofen und Kühlung. Daneben Lieferungen an Cafés, Hotels oder Kantinen auf Rechnung, oft als Sammelrechnung im Monat.

**Darauf achtet er:** Trenn bei Tageseinnahmen immer Bar von Karte und die Steuersätze voneinander. Fehlt eine Angabe vom Z-Bericht, frag danach, statt zu rechnen.

**Themen dazu:** [Tagesabschluss der Kasse](#tagesabschluss), [Trinkgeld](#trinkgeld), [Löhne, Krankenkasse und Lohnsteuer](#loehne), [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen), [Geräte und andere Anschaffungen](#anschaffungen). Kennung: `baeckerei`.

### Gastronomie

Jeden Tag ein Kassenabschluss mit Bar, Karte, Trinkgeld und meist zwei Steuersätzen. Viele kleine Einkäufe, oft bar: Großmarkt, Getränke, Supermarkt. Dazu Pacht, Energie, Aushilfen und Auszahlungen von Lieferdiensten.

**Darauf achtet er:** Frag bei Trinkgeld, wer es bekommt. Bei Supermarktbelegen kann Privates dabei sein. Eine Auszahlung vom Lieferdienst ist nicht der Umsatz, denn die Provision ist schon abgezogen. Würde die Kasse rechnerisch ins Minus rutschen, sag es sofort.

**Themen dazu:** [Tagesabschluss der Kasse](#tagesabschluss), [Trinkgeld](#trinkgeld), [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen), [Bewirtung](#bewirtung), [Löhne, Krankenkasse und Lohnsteuer](#loehne). Kennung: `gastronomie`.

### Friseur und Kosmetik

Jeden Tag ein Kassenabschluss mit Bar, Karte und Trinkgeld. Pflegeprodukte zum Verbrauchen und zum Verkaufen, Miete, Löhne, Handtuchservice, Terminbuchung. Verkaufte Gutscheine, manchmal vermietete Stühle.

**Darauf achtet er:** Frag bei Trinkgeld, ob es an Angestellte oder an die Chefin oder den Chef ging. Bei verkauften Gutscheinen sag, dass Lexware dafür keine passende Buchung hat. Zahlt jemand Stuhlmiete, ist das kein Umsatz mit Haarschnitten. Geht Geld von Stuhlmietern über die Salonkasse, frag nach.

**Themen dazu:** [Tagesabschluss der Kasse](#tagesabschluss), [Trinkgeld](#trinkgeld), [Gutscheine](#gutscheine), [Löhne, Krankenkasse und Lohnsteuer](#loehne), [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen). Kennung: `friseur`.

### Laden

Jeden Tag ein Kassenabschluss mit Bar- und Kartenzahlungen. Ware von wenigen großen und vielen kleinen Lieferanten, Miete, Verpackung, Aushilfen, Gebühren für das Kartenterminal. Rückgaben und Gutscheine kommen vor.

**Darauf achtet er:** Eine Kartenauszahlung enthält oft mehrere Tage und ist um die Gebühr kleiner als der Umsatz. Frag bei Retouren an Lieferanten nach der Gutschrift. Bei gebrauchter Ware frag nach, wie sie versteuert wird.

**Themen dazu:** [Tagesabschluss der Kasse](#tagesabschluss), [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen), [Gutscheine](#gutscheine), [Geld zurück vom Lieferanten, von Kasse oder Amt](#erstattung), [Gebrauchtware und Differenzbesteuerung](#gebrauchtware), [Ware aus einem anderen EU-Land](#ware_eu). Kennung: `laden`.

### Onlinehandel

Viele kleine Verkäufe, ausgezahlt als Sammelbetrag von Marktplätzen und Zahlungsdienstleistern. Gebühren, Werbung, Versand, Verpackung, Retouren. Ware oft aus dem Ausland, Kunden manchmal auch.

**Darauf achtet er:** Buch nie den Auszahlungsbetrag als Umsatz. Frag nach der Abrechnung der Plattform, wenn sie fehlt. Achte auf Verkäufe an Privatleute im EU-Ausland und auf Gebührenrechnungen ausländischer Anbieter ohne Umsatzsteuer.

**Themen dazu:** [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen), [Software, Werbung und andere Leistungen aus dem Ausland](#leistung_ausland), [Ware aus einem anderen EU-Land](#ware_eu), [Verkauf an Privatleute im EU-Ausland](#verkauf_eu), [Geld zurück vom Lieferanten, von Kasse oder Amt](#erstattung), [Gebrauchtware und Differenzbesteuerung](#gebrauchtware). Kennung: `onlinehandel`.

### IT und Beratung

Wenige, dafür höhere Rechnungen an Firmen, oft nach Stunden oder jeden Monat gleich. Viele Abos für Software und Server, häufig von ausländischen Anbietern und manchmal in Dollar. Bahn, Hotel, Geräte, freie Mitarbeiter.

**Darauf achtet er:** Achte bei Abos auf ausländische Anbieter ohne Umsatzsteuer, auf fremde Währung und auf Abbuchungen, zu denen der Beleg nur im Kundenkonto des Anbieters liegt. Bei Geräten kommt es auf den Preis an.

**Themen dazu:** [Software, Werbung und andere Leistungen aus dem Ausland](#leistung_ausland), [Geräte und andere Anschaffungen](#anschaffungen), [Bewirtung](#bewirtung), [Verpflegung unterwegs](#verpflegung), [Fahrten mit dem eigenen Auto](#auto_privat), [Brutto- oder Nettorechnung](#brutto_netto). Kennung: `it`.

### Kurse und Training

Teilnehmerbeiträge einzeln, als Kurskarte oder über eine Buchungsplattform, dazu Honorare von Studios, Schulen oder Firmen. Raummiete, Fortbildung, Material, Versicherung, Fahrten. Oft im Nebenerwerb und mit einem Konto für alles.

**Darauf achtet er:** Frag bei gemischt genutzten Konten, was privat ist, statt es zu erraten. Eine Kurskarte zählt einmal, wenn sie bezahlt wird, und nicht noch einmal je Stunde. Ob Unterricht steuerfrei ist, entscheidest du nie selbst.

**Themen dazu:** [Kleinunternehmer](#kleinunternehmer), [Steuerfreie Leistungen](#steuerfrei), [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen), [Fahrten mit dem eigenen Auto](#auto_privat), [Geräte und andere Anschaffungen](#anschaffungen). Kennung: `kurse`.

### Praxis und Heilberuf

Einnahmen von Krankenkassen oder einem Abrechnungszentrum als Sammelbetrag, Zuzahlungen und Rechnungen an Privatpatienten. Miete, Geräte, Verbrauchsmaterial, Fortbildung, Praxissoftware, Löhne.

**Darauf achtet er:** Namen von Patienten gehören nicht in Belegtexte oder Notizen. Eine Auszahlung vom Abrechnungszentrum ist um Gebühr, Zuzahlungen und Absetzungen gekürzt, deshalb frag nach der Abrechnung. Bei Kursen, Verkauf oder Vorträgen frag nach, ob sie steuerfrei sind.

**Themen dazu:** [Steuerfreie Leistungen](#steuerfrei), [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen), [Geräte und andere Anschaffungen](#anschaffungen), [Löhne, Krankenkasse und Lohnsteuer](#loehne). Kennung: `heilberuf`.

### Ferienwohnung

Buchungen direkt und über Portale, die ihre Provision einzeln oder gesammelt abrechnen. Reinigung, Wäsche, Energie, Reparaturen, Möbel, Abgaben an die Gemeinde.

**Darauf achtet er:** Frag bei einer Auszahlung vom Portal, was der Gast bezahlt hat, denn die Provision ist oft schon abgezogen. Portale rechnen häufig aus dem Ausland ab. Bei der eigenen Nutzung der Wohnung frag nach, was davon betrieblich ist.

**Themen dazu:** [Auszahlungen von Zahlungsdienstleistern und Plattformen](#auszahlungen), [Software, Werbung und andere Leistungen aus dem Ausland](#leistung_ausland), [Steuerfreie Leistungen](#steuerfrei), [Geräte und andere Anschaffungen](#anschaffungen), [Kleinunternehmer](#kleinunternehmer). Kennung: `ferienwohnung`.

## Themen

Jede Aussage steht in der genannten Seite der Lexware-Hilfe, gelesen am 26.12.2026.

<a id="tagesabschluss"></a>

### Tagesabschluss der Kasse

Bar und Karte sind zwei Belege. Bar: Kategorie Einnahmen, je Steuersatz ein Posten, am Tag des Abschlusses per Kasse bezahlt. Karte: ein eigener Beleg je Zahlungsdienstleister, offen bis zur Gutschrift auf dem Bankkonto, denn erst dann gilt das Geld als zugeflossen. Behält der Dienstleister Gebühren ein, ist die Differenz eine Gebühr des Zahlungsverkehrs. Der Z-Bericht gehört an beide Belege.

Lexware-Hilfe: [601480](https://help.lexware.de/de-form/articles/601480-registrierkasse-kassentagesabschluss-buchen-inklusive-kartenzahlungen-und-trinkgeld)

<a id="trinkgeld"></a>

### Trinkgeld

Entscheidend ist, wer es bekommt. Geht es an Angestellte und lässt sich jedem zuordnen, sind es „Durchlaufende Posten“, beim Eingang und bei der Auszahlung. Trinkgeld für den Chef selbst ist Einnahme mit Umsatzsteuer. Lässt sich Kartentrinkgeld keiner Person zuordnen, ist es ebenfalls Einnahme mit Umsatzsteuer, und die Auszahlung an Angestellte ist Arbeitslohn.

Lexware-Hilfe: [601480](https://help.lexware.de/de-form/articles/601480-registrierkasse-kassentagesabschluss-buchen-inklusive-kartenzahlungen-und-trinkgeld)

<a id="auszahlungen"></a>

### Auszahlungen von Zahlungsdienstleistern und Plattformen

Eine Auszahlung fasst Verkäufe, einbehaltene Gebühren und Rückerstattungen zusammen. Einnahme ist deshalb der volle Verkaufspreis und nicht der Betrag auf dem Konto. Alle Belege werden zusammen der Auszahlung zugeordnet, der Rest ist Gebühr. Rückerstattungen an Kunden brauchen vorher einen Beleg als Einnahmenminderung. Schuldet der Empfänger die Umsatzsteuer auf die Gebühren selbst (Hinweis „Steuerschuldnerschaft des Leistungsempfängers“), braucht die Gebühr einen eigenen Ausgabenbeleg, etwa mit der Kategorie Fremdleistungen §13b. Vermittelt eine Plattform Unterkünfte und zieht ihre Provision ab, sind es zwei Belege: der volle Betrag der Gastrechnung als Einnahme und die Provision als Ausgabe.

Lexware-Hilfe: [548916](https://help.lexware.de/de-form/articles/548916-auszahlungen-von-zahlungsdienstleistern-verbuchen-stripe-ebay-etsy-mollie-amazon-etc)

<a id="bewirtung"></a>

### Bewirtung

Essen mit Geschäftspartnern: Kategorie Bewirtungskosten (mit Geschäftspartnern). Lexware teilt selbst in 70 % abziehbar und 30 % nicht abziehbar, die Vorsteuer zählt ganz. Der Beleg braucht einen genauen Anlass („Geschäftsessen“ reicht nicht) und die Namen aller Teilnehmer. Essen nur mit Angestellten: Kategorie Bewirtungskosten (nur MA), voll abziehbar. Kaffee, Kekse oder ein belegtes Brötchen in der Besprechung sind keine Bewirtung, sondern Aufmerksamkeiten.

Lexware-Hilfe: [548227](https://help.lexware.de/de-form/articles/548227-was-sind-bewirtungskosten), [548207](https://help.lexware.de/de-form/articles/548207-wie-erfasse-ich-bewirtungskosten-als-ausgabe)

<a id="geschenke"></a>

### Geschenke an Kunden und Geschäftspartner

Bis 10 € sind es Streuwerbeartikel, voll abziehbar und ohne Namen. Bis 50 € je Person und Jahr sind Geschenke abziehbar. Es zählt der Nettobetrag, bei Kleinunternehmern der Bruttobetrag, und alle Geschenke des Jahres an dieselbe Person zusammen. Über 50 € ist nichts davon abziehbar, auch nicht die ersten 50 €. Am Beleg muss stehen, wer beschenkt wurde.

Lexware-Hilfe: [547918](https://help.lexware.de/de-form/articles/547918-geschenke-an-geschaftspartner-innen-und-kund-innen)

<a id="gutscheine"></a>

### Gutscheine

Für verkaufte oder verschenkte Gutscheine an Kunden hat Lexware Office keine passende Buchung und gibt keine Empfehlung. Das bucht die Steuerberatung außerhalb um. Gutscheine für Angestellte: Kategorie Sachzuwendungen, ohne Steuer, mit Name und Anlass in der Notiz. Ohne persönlichen Anlass gelten 50 € als Grenze. Einen Gutschein für den eigenen Betrieb erfasst man als sonstige Ausgabe, beim Einlösen den vollen Einkauf und dazu eine Ausgabenminderung über den Gutschein.

Lexware-Hilfe: [547932](https://help.lexware.de/de-form/articles/547932-wie-buche-ich-gutscheine)

<a id="kleinunternehmer"></a>

### Kleinunternehmer

Rechnungen ohne Umsatzsteuer, dafür auch keine Vorsteuer aus Ausgaben. Das gilt, solange der Umsatz im Vorjahr höchstens 25.000 € und im laufenden Jahr höchstens 100.000 € beträgt. Wer im Jahr über 25.000 € kommt, weist ab dem nächsten Jahr Umsatzsteuer aus. Wer über 100.000 € kommt, sofort, schon mit der Rechnung, die darüber führt. Im Gründungsjahr gilt nur die Grenze von 25.000 €, ebenfalls sofort. E-Rechnungen müssen Kleinunternehmer nicht ausstellen. Eine Voranmeldung ist in der Regel nicht nötig. Ausnahmen sind etwa Leistungen aus dem Ausland, bei denen der Empfänger die Umsatzsteuer schuldet (§ 13b), und eine versehentlich ausgewiesene Umsatzsteuer. Lexware erstellt sie für Kleinunternehmer nicht, sie geht direkt über ELSTER.

Lexware-Hilfe: [548278](https://help.lexware.de/de-form/articles/548278-kleinunternehmerregelung), [548698](https://help.lexware.de/de-form/articles/548698-hast-du-die-umsatzgrenze-fur-die-kleinunternehmerregelung-uberschritten)

<a id="steuerfrei"></a>

### Steuerfreie Leistungen

Von der Umsatzsteuer befreit sind unter anderem Heilbehandlungen von Ärzten, Heilpraktikern und Physiotherapeuten, die Vermietung von Wohnräumen, die Vermittlung von Versicherungen und bestimmte Unterrichts- und Bildungsleistungen. Dafür gibt es in der Regel keine Vorsteuer aus Ausgaben, und auf der Rechnung steht der Grund der Befreiung. Wer steuerfreie und steuerpflichtige Umsätze hat, muss die Vorsteuer aufteilen. Das kann Lexware Office nicht, solche Fälle gehören zur Steuerberatung.

Lexware-Hilfe: [548150](https://help.lexware.de/de-form/articles/548150-mein-unternehmen-ist-umsatzsteuerbefreit-kann-ich-die-anwendung-trotzdem-nutzen)

<a id="bauleistung"></a>

### Bauleistungen zwischen Bauunternehmen (§13b)

Beauftragt ein Bauunternehmen ein anderes, schuldet oft der Auftraggeber die Umsatzsteuer. Die eigene Rechnung dafür hat keine Umsatzsteuer und den Hinweis, dass der Empfänger sie schuldet (Einnahme, Kategorie Bauleistungen §13b). Die Rechnung eines Subunternehmers bekommt als Ausgabe ebenfalls die Kategorie Bauleistungen §13b, der Nettobetrag kommt ins Feld Betrag, und die 19 % sind vorbelegt.

Lexware-Hilfe: [548232](https://help.lexware.de/de-form/articles/548232-was-ist-eine-bauleistung-13b), [548212](https://help.lexware.de/de-form/articles/548212-wie-erfasse-ich-bauleistungen-13b-als-einnahme), [548214](https://help.lexware.de/de-form/articles/548214-wie-erfasse-ich-bauleistungen-13b-als-ausgabe)

<a id="leistung_ausland"></a>

### Software, Werbung und andere Leistungen aus dem Ausland

Kommt die Rechnung eines ausländischen Unternehmens ohne Umsatzsteuer, schuldet sie der Empfänger in Deutschland. Dafür gibt es Kategorien mit §13b, etwa Fremdleistungen, Lizenzen und Konzessionen, Werbung, Beratung und Fortbildung. Eingetragen wird der Nettobetrag, die 19 % sind vorbelegt. Steht auf der Rechnung dagegen ausländische Steuer, etwa vom Tanken oder aus dem Hotel, wird der volle Betrag mit Steuer „Keine“ erfasst. Diese Steuer ist keine Vorsteuer.

Lexware-Hilfe: [548215](https://help.lexware.de/de-form/articles/548215-wie-erfasse-ich-fremdleistungen-13b-in-der-eu-als-ausgabe), [548234](https://help.lexware.de/de-form/articles/548234-was-sind-fremdleistungen-13b-ausserhalb-der-eu-drittland), [548117](https://help.lexware.de/de-form/articles/548117-verbuchung-von-lieferantenbelegen-mit-auslandischem-steuersatz)

<a id="ware_eu"></a>

### Ware aus einem anderen EU-Land

Liefert ein Unternehmen aus einem anderen EU-Land Ware ohne Umsatzsteuer, ist das ein innergemeinschaftlicher Erwerb. Der Käufer schuldet die deutsche Umsatzsteuer und zieht sie zugleich als Vorsteuer ab. Eingetragen wird der Rechnungsbetrag, die 19 % sind vorbelegt. Schweiz und Großbritannien gehören nicht zur EU.

Lexware-Hilfe: [548213](https://help.lexware.de/de-form/articles/548213-der-innergemeinschaftliche-erwerb)

<a id="verkauf_eu"></a>

### Verkauf an Privatleute im EU-Ausland

Für Waren und elektronische Dienstleistungen gilt oft die Umsatzsteuer des Ziellands. Mit dem One-Stop-Shop meldet man sie einmal im Quartal beim Bundeszentralamt für Steuern statt in jedem Land. Lexware Office kennt die Steuersätze und stellt die Daten bereit, übertragen muss der Nutzer sie selbst.

Lexware-Hilfe: [548511](https://help.lexware.de/de-form/articles/548511-one-stop-shop-verfahren-oss-uberblick-fur-umsatze-an-privatpersonen-im-eu-ausland)

<a id="gebrauchtware"></a>

### Gebrauchtware und Differenzbesteuerung

Bei der Differenzbesteuerung wird nur der Unterschied zwischen Einkaufs- und Verkaufspreis versteuert, häufig bei gebrauchten Gegenständen. Lexware Office kann das nicht abbilden, es gehört zur Steuerberatung.

Lexware-Hilfe: [548554](https://help.lexware.de/de-form/articles/548554-differenzbesteuerung)

<a id="anzahlung_geleistet"></a>

### Anzahlung an einen Lieferanten

Geleistete Anzahlungen kann Lexware Office nicht richtig buchen. Liegt eine ordentliche Anzahlungsrechnung vor und ermittelt der Betrieb seinen Gewinn mit der EÜR, wird sie bei einer Anschaffung als eigener Beleg auf die Kategorie der Anschaffung erfasst. Die Schlussrechnung enthält danach nur noch den Betrag ohne die Anzahlung. Die Steuerberatung sollte davon wissen.

Lexware-Hilfe: [547980](https://help.lexware.de/de-form/articles/547980-geleistete-anzahlungen)

<a id="erstattung"></a>

### Geld zurück vom Lieferanten, von Kasse oder Amt

Eine Erstattung ist keine Einnahme. Sie wird als Beleg vom Typ Ausgabenminderung erfasst, mit derselben Kategorie wie die ursprüngliche Ausgabe, und danach dem Zahlungseingang zugeordnet. Den Umsatz direkt einer Kategorie zuzuordnen genügt dafür nicht.

Lexware-Hilfe: [548346](https://help.lexware.de/de-form/articles/548346-wie-erfasse-ich-eine-erstattung)

<a id="darlehen"></a>

### Darlehen

Die Auszahlung ist keine Einnahme und die Tilgung keine Ausgabe, nur die Zinsen sind Kosten. Die Auszahlung bekommt die Kategorie Darlehen ohne Steuer. Eine Rate wird auf Tilgung und Darlehenszinsen aufgeteilt. Ein Darlehen, das der Betrieb jemand anderem gibt, kann Lexware Office nicht abbilden.

Lexware-Hilfe: [548673](https://help.lexware.de/de-form/articles/548673-wie-erfasse-ich-mein-darlehen-kredit-und-die-dazugehorige-tilgung)

<a id="skonto"></a>

### Skonto bei eigenen Rechnungen und Lieferanten

Der Beleg des Lieferanten wird immer mit dem vollen Betrag erfasst. Das Skonto kommt erst dazu, wenn die Zahlung zugeordnet wird. Für eigene Rechnungen steht es in der Zahlungsbedingung. Sie braucht die Platzhalter von Lexware für Fristen und Beträge, sonst gilt die Rechnung als sofort fällig.

Lexware-Hilfe: [548862](https://help.lexware.de/de-form/articles/548862-eine-uberweisung-beim-erfassen-eines-belegs-vorbereiten-oder-direkt-ubermitteln), [548179](https://help.lexware.de/de-form/articles/548179-zahlungsbedingungen-und-skonto-in-lexware-office-hinterlegen)

<a id="anschaffungen"></a>

### Geräte und andere Anschaffungen

Es zählt der Nettopreis, auch bei Kleinunternehmern. Bis 250 € ist es sofort Ausgabe (Werkzeuge und Kleingeräte). Über 250 € bis 800 € ist es ein geringwertiges Wirtschaftsgut, das im Jahr des Kaufs ganz abgeschrieben werden kann. Über 800 € wird es über seine Nutzungsdauer abgeschrieben, bei Computern und Zubehör wahlweise auch sofort. Ab 250 € kommt der Beleg allein auf eine Kategorie des Anlagevermögens, etwa Betriebs-und Geschäftsausstattung oder Geringwertige Wirtschaftsgüter. Steht noch etwas anderes auf der Rechnung, braucht es zwei Belege. Danach erfasst der Nutzer in Lexware am Beleg die Anlage („Anlage erfassen“), sonst wird nichts abgeschrieben. Das kann der Belegritter nicht für ihn tun. Zubehör, das allein nicht nutzbar ist, zählt zum Hauptgerät.

Lexware-Hilfe: [547908](https://help.lexware.de/de-form/articles/547908-gwg-oder-abschreibungspflichtig), [548146](https://help.lexware.de/de-form/articles/548146-geringwertige-wirtschaftsguter-gwg), [548642](https://help.lexware.de/de-form/articles/548642-wie-erfasse-ich-eine-anlage-mit-bezug-zu-einem-beleg), [548767](https://help.lexware.de/de-form/articles/548767-sofortabschreibung-bei-computer-und-zubehor)

<a id="loehne"></a>

### Löhne, Krankenkasse und Lohnsteuer

Rechnet der Betrieb mit Lexware Lohn & Gehalt ab, sind die Personalkosten schon gebucht. Die Zahlungen an Angestellte, Krankenkasse und Finanzamt kommen dann auf die Kategorien der Gruppe „Zu zahlen“ oder zu den Belegen, die Lexware dafür anlegt. Nicht auf die Kategorie Personal.

Lexware-Hilfe: [548777](https://help.lexware.de/de-form/articles/548777-wie-buche-ich-meine-personalkosten-in-lexware-office)

<a id="auto_privat"></a>

### Fahrten mit dem eigenen Auto

Betriebliche Fahrten zählen 0,30 € je gefahrenem Kilometer, hin und zurück, mit einem Eigenbeleg (Tag, Beginn und Ende, Start, Ziel, Anlass, Kilometer). Damit sind alle Kosten des Autos abgegolten, Parkgebühren kommen extra dazu. Der Weg von der Wohnung zum eigenen Laden oder Büro zählt anders: ab 2026 0,38 € je Kilometer der einfachen Strecke, einmal im Jahr beim Jahresabschluss. Ein Auto, das zu mehr als der Hälfte betrieblich fährt, gehört zum Betrieb. Dann gilt das alles nicht.

Lexware-Hilfe: [548663](https://help.lexware.de/de-form/articles/548663-fahrtkosten-mit-dem-privaten-fahrzeug-buchen)

<a id="firmenwagen"></a>

### Firmenwagen privat nutzen

Die private Nutzung ist eine Entnahme und erhöht den Gewinn. Berechnet wird sie mit der Prozentmethode (nur bei mehr als 50 % betrieblicher Nutzung) oder mit einem Fahrtenbuch. Bei GmbH und UG läuft sie stattdessen über die Lohnabrechnung.

Lexware-Hilfe: [548221](https://help.lexware.de/de-form/articles/548221-prozentmethode-oder-fahrtenbuch-bei-der-privaten-fahrzeugnutzung)

<a id="verpflegung"></a>

### Verpflegung unterwegs

Statt der Essensbelege zählen Pauschalen: 14 € bei mehr als 8 Stunden Abwesenheit, 14 € je An- und Abreisetag mit Übernachtung, 28 € je vollem Tag. Erfasst wird das als Eigenbeleg mit der Kategorie Verpflegungsmehraufwendungen, und als privat bezahlt, wenn sich der Nutzer das Geld nicht auszahlt.

Lexware-Hilfe: [548402](https://help.lexware.de/de-form/articles/548402-verpflegungsmehraufwand)

<a id="provision"></a>

### Provisionen und Abrechnungen durch den Kunden

Eine Abrechnungsgutschrift, bei der der Empfänger der Leistung statt des Leistenden abrechnet, kann Lexware Office nicht erstellen. Eine selbst außerhalb erstellte wird als Ausgabe mit der Kategorie Fremdleistungen erfasst. Eine Gutschrift vom Lieferanten ist etwas anderes, nämlich eine Ausgabenminderung.

Lexware-Hilfe: [548188](https://help.lexware.de/de-form/articles/548188-provisionsabrechnung)

<a id="brutto_netto"></a>

### Brutto- oder Nettorechnung

Privatkunden bekommen Preise mit Umsatzsteuer, Unternehmen Nettopreise mit der Steuer darunter. Der Gesamtbetrag ist gleich. E-Rechnungen gibt es in Lexware Office nur als Nettorechnung.

Lexware-Hilfe: [548191](https://help.lexware.de/de-form/articles/548191-preise-auf-belegen-brutto-netto-oder-umsatzsteuerfreie-rechnungen)
