# Kontoumsätze und Kasse

Stand: 2026-12-24. Beobachtungen stammen aus dem Testkonto mit erfundenen Daten.

## Wie Umsätze in Lexware kommen

| Weg | Einzelne Umsätze von Hand | Ohne echte Bank |
|---|---|---|
| **Bankkonto mit Verbindung** | nein | nein |
| **Bankkonto ohne Verbindung** | nur als CSV-Datei: „Eine Funktion zum manuellen Erfassen einzelner Umsätze gibt es in Lexware Office nicht“ ([Hilfe: Konto ohne Verbindung][ohne]) | ja |
| **Kassenbuch** | ja, mit Beleg oder mit Kategorie ([Hilfe: Kassenbuch][kasse]) | ja |

**Bankumsätze per CSV**

- Pflicht sind Datum, Auftraggeber oder Empfänger, Verwendungszweck und Betrag. Angenommen werden Dateien bis 5 MB und Umsätze ab dem 01.01.2014 ([Hilfe: CSV-Import][csv]).
- „Beim CSV-Import findet keine Duplikatsprüfung (Dublettenprüfung) statt.“ Doppelte Umsätze lassen sich „nicht löschen, sondern nur ausblenden“ ([Hilfe: CSV-Import][csv]).
- Die Kopfzeile zählt Lexware als nicht importierten Umsatz. „Das ist kein Fehler.“ ([Hilfe: CSV-Import][csv])
- Beobachtet: Trennzeichen, Umlaute und Vorzeichen erkannte Lexware selbst, die Spalten nicht, obwohl sie genau so hießen wie die Auswahl. Die Umsätze standen danach unter *Finanzen → Umsätze* und ließen sich mit Belegen verknüpfen.

**Kassenbuch**

- Enthalten „ab der Version Lexware Office L“, genau eines je Konto. „Das Kassenbuch kann danach nicht mehr gelöscht oder zurückgesetzt werden.“ ([Hilfe: Kassenbuch][kasse])
- Beobachtet: Kasseneinträge stehen nur im Kassenbuch, nicht unter *Umsätze*. Bei einer Ausgabe mit Beleg entsteht der Eintrag zusammen mit der Verknüpfung, es bleibt nichts zuzuordnen.
- Beim ersten Öffnen legt sich eine Einführungstour über die Seite und fängt alle Klicks ab.

Ob ein Beleg über Bank oder Kasse bezahlt ist, zeigt die [Public API](lexware-public-api.md).

## Was Belegritter kann

| Aufruf | Wirkung |
|---|---|
| `npm run umsatz -- schreiben umsaetze.csv "05.11.2026; Turmfunk; Rechnung 0815; -39,90"` | schreibt eine Datei für den Import, überschreibt nie eine vorhandene |
| `npm run umsatz -- zuordnen umsaetze.csv` | zeigt zu jedem Umsatz den passenden offenen Beleg; ändert nichts |

Ohne Vorzeichen lehnt Belegritter einen Betrag ab: Eine Abbuchung, die als Einnahme in Lexware landet, ließe sich dort nur noch ausblenden.

## Wie zugeordnet wird

Der Reihe nach (`src/core/assignPayment.ts`):

1. **Belegnummer im Verwendungszweck.** Auch mehrere Nummern in einer Zahlung. Fehlen bis zu 3 %, ist es vermutlich Skonto, und er fragt. Steht im Verwendungszweck *Retoure*, *Gutschrift* oder Ähnliches, vermutet er kein Skonto, denn dann fehlt eine Gutschrift. Bei einem Kunden steht das auch an der offenen Rechnung, und von sich aus schlägt er keine Zahlungserinnerung vor. Nennt die Zahlung auch einen ungebuchten Beleg, sagt er, welcher zuerst zu buchen ist. Heißt der Empfänger anders als der Lieferant, zählt eine Nummer nur mit mindestens sechs Zeichen und nur, wenn sie nicht bloß Datum oder Betrag ist. Nennt die Zahlung eine andere Rechnung als die des passenden Belegs, fragt er, denn dann fehlt vermutlich ein Beleg. Einen ungebuchten Beleg ohne Namen, der zum Betrag passen könnte, zeigt er als Zweifel.
2. **Händler und Betrag, in der Reihenfolge der Zeit.** Der älteste Umsatz gehört zum ältesten Beleg, dann geht es nach vorn. Liegt ein anderer Beleg näher an der Abbuchung, höchstens 20 Tage entfernt, schlägt Belegritter den vor und fragt. Sonst rückte bei gleichen Monatsbeträgen jede Zahlung einen Monat weiter, sobald eine fehlt. Der Händler darf auch im Verwendungszweck stehen, denn bei Zahlungsdiensten wie PayPal steht am Umsatz nur deren eigener Name. Passen zwei verschiedene Kunden mit ähnlichem Namen gleich gut, nennt er beide und bietet keinen an. Welcher es ist, sagt der Nutzer im Gespräch.
3. **Mehrere Belege, die zusammen den Betrag ergeben,** oder ein Beleg, bei dem nur der Betrag passt: immer als Rückfrage.

*Eindeutig* ist die Reihenfolge nur, wenn genau ein Beleg infrage kommt oder gleich viele Umsätze wie Belege da sind. Bleibt etwas übrig, fragt Belegritter, und ebenso bei allem, was auf einer solchen Frage aufbaut. Ein Beleg darf höchstens fünf Tage nach der Zahlung liegen und, wenn keine Nummer genannt ist, höchstens 90 Tage davor. Passt ein noch nicht gebuchter Beleg desselben Lieferanten genauso gut, fragt Belegritter ebenfalls, denn die Zahlung kann auch zu ihm gehören. Eine Zuordnung, die der Nutzer gelöst hat, stellt er nie von allein wieder her.

**Fremde Währung:** Lautet ein Beleg über 20,00 USD und wurden 19,00 € abgebucht, gilt der abgebuchte Betrag. Der Referenzkurs der EZB dient nur zur Kontrolle: Liegt die Abbuchung mehr als 7 % daneben, gehört sie nicht zu diesem Beleg. Die Abfrage nennt der EZB Währung und Tag, sonst nichts. Ohne Kurs ordnet Belegritter nicht zu und sagt, dass er fehlt. Einen Beleg in fremder Währung bucht er nie selbstständig: Ist die Abbuchung da, wird aus der offenen Rückfrage ein Vorschlag mit dem Eurobetrag, und nach dem Ja lässt sich die Zahlung zuordnen. Lexware liest *45,00 USD* als 45,00 €. Beim Buchen setzt Belegritter den abgebuchten Betrag ein, das nimmt Lexware bei einem ungeprüften Beleg an (im Testkonto beobachtet am 2026-12-26).

## In Lexware verknüpfen

`npm run umsatz -- zuordnen` ohne Datei liest die Umsätze aus der Weboberfläche und zeigt, was wozu gehört. `npm run umsatz -- verknuepfen` ordnet das Eindeutige dort zu, wenn der Betrieb in der Anwendung auf *Arbeiten* steht:

- Vor dem Lesen prüft Belegritter, dass im Fenster dasselbe Konto angemeldet ist, zu dem der API-Schlüssel gehört.
- Zugeordnet wird nur, wenn Umsatz, Belegnummer und Betrag im Fenster genau stimmen und Lexware selbst „Noch offen: 0,00 €“ vorrechnet.
- Die Absicht steht vorher im Logbuch. Ob es geklappt hat, sagt die Public API: Der Beleg muss bezahlt sein. Bleibt das unklar, rührt Belegritter diese Zahlung und diesen Beleg nicht mehr an, bis es geklärt ist. Mit den anderen Zahlungen macht er weiter. Sind zwei hintereinander unklar, hört er auf.
- Hat Lexware zu einem Umsatz einen eigenen Vorschlag, nimmt Belegritter ihn nur an, wenn er genau den Beleg nennt, zu dem Belegritter selbst gekommen ist. Sonst bleibt der Umsatz unberührt. Ablehnen tut er nur, wenn der Nutzer den Umsatz [ausblenden](aktionen.md#doppelte-umsätze-ausblenden) lässt, denn „Abgelehnte Zuordnungsvorschläge kannst du nicht erneut erzeugen“ ([lexware-automatik.md](lexware-automatik.md#2-zuordnungsvorschläge-für-bankumsätze)). Beobachtet: Gerade wenn Nummer und Betrag stimmen, steht wenige Sekunden nach dem Import schon ein Vorschlag da.
- **Teilzahlungen** (Anzahlung, Rate) verknüpft er nach dem Ja des Nutzers, wenn die Zahlung die Belegnummer nennt oder der Nutzer beides nennt: *Ordne die 500 € der Schmiede Amboss der Rechnung RE-1007 zu.* Der Rest bleibt am Beleg offen. Solange die Anzahlung noch nicht zugeordnet ist, ordnet er auch die Zahlung über den Rest nicht von allein zu, sondern fragt.
- **Eine Zahlung für mehrere Belege** ordnet er auch zu, wenn der Nutzer die Nummern nennt: *Mit den 2.378 € sind RE-1007 und RE-1008 bezahlt.* Decken die Belege nur einen Teil der Zahlung, etwa bei einer Kreditkartenabrechnung, zu der noch ein Zettel fehlt, sind sie nach dem Ja bezahlt, und der Rest bleibt am Umsatz offen (am 26.12.2026 im Testkonto mit zwei Belegen nachvollzogen). Reicht die Zahlung nicht für alle, sagt er, wie viel fehlt.
- **Skonto** verknüpft er erst nach dem Ja des Nutzers, bis 3 % und nur für einen einzelnen Beleg. Fehlt an einer Zahlung so wenig, weist er im Gespräch darauf hin, und *Das ist Skonto* genügt. Fehlt mehr, fragt er nach einem Guthaben oder einer Gutschrift. Zieht der Zahler 1 bis 5 % „in ganzen Prozent“ ab, schlägt Lexware die Zuordnung meist selbst vor ([Hilfe: Zuordnungsvorschläge mit Skonto][skonto-v]); Belegritter nimmt sie an, wenn Beleg und Betrag stimmen. Sonst wählt er im Bereich „Differenz festgestellt“ die Option „Skonto“. Den Skontobetrag bucht Lexware „automatisch auf das Konto Nachlässe“ ([Hilfe: Skonto bei Lieferantenrechnungen][skonto-l]).
- **Vielleicht doppelt bezahlt:** Bekam derselbe Empfänger innerhalb von 20 Tagen zweimal denselben Betrag ab 100 €, meldet Belegritter das auf der Übersicht, in der Kurzmeldung und bei der Frage, was noch offen ist (`src/core/paidTwice.ts`). Die Meldung geht weg, sobald beide Zahlungen zugeordnet sind. Nennt der Verwendungszweck zwei verschiedene Nummern oder kommt der Betrag öfter so kurz hintereinander, meldet er nichts.
- Gutschriften verknüpft Belegritter nicht. Er nennt den passenden Beleg und sagt, dass der Nutzer ihn in Lexware selbst verknüpfen muss.
- In der App bestätigt der Nutzer mit einem Klick, was nicht eindeutig ist, sofern der Betrag ohne Rest aufgeht oder als Teilzahlung zu einem genannten Beleg passt. Alles andere entscheidet er in Lexware.

### Private Abbuchungen

Von allein bucht Belegritter eine Abbuchung ohne Beleg nur, wenn sie nach einer Regel des Nutzers privat ist, etwa *Kino ist immer privat*. Dieselbe Regel gilt für Belege und für Umsätze; am Umsatz sucht er den Namen beim Empfänger und im Verwendungszweck. Regeln mit einer betrieblichen Kategorie zählen hier nicht, denn dann fehlt ein Beleg. Widerspricht eine zweite Regel oder will der Nutzer solche Beträge sehen, bleibt der Umsatz offen. Passt zu einer offenen Abbuchung gar nichts, steht unter *Umsätze* der Knopf *Ist privat*. Bei Eingängen fehlt er, denn eine versehentlich privat gebuchte Einnahme fehlte in der Steuer, und bei Kapitalgesellschaften gibt es ihn nicht.

- Darf die Regel ohne Rückfrage buchen, geschieht es mit *Zahlungen zuordnen*. Sonst fragt er am Umsatz.
- Im Fenster ordnet er den ganzen Betrag der Kategorie *Privatentnahmen allgemein* zu. So heißt sie an Umsätzen, am Beleg dagegen *Privatentnahmen* (beobachtet am 24.12.2026). Rechnet eine Kategorie mit Umsatzsteuer, lehnt er ab. Einzige Ausnahme sind [Kontogebühren](aktionen.md#gleichartige-abbuchungen-zusammen-buchen).
- Nach einigen gleichen Zahlungen schlägt Lexware die Kategorie selbst vor. Den Vorschlag nimmt Belegritter nur an, wenn er ebenfalls *Privatentnahmen* ohne Steuer lautet.
- Ob ein Umsatz erledigt ist, liest er in der Spalte *Zuordnung*. Dort steht sonst *1 Zuordnung*, und solange die Maus darüber ist *Mehr Details* (beobachtet am 25.12.2026). Kurz nach einem Import ist die Spalte noch leer; Belegritter wartet dann bis zu zehn Sekunden.
- Einen Beleg, der eben erst gebucht wurde, fand die Suche im Fenster *Umsatz zuordnen* einmal rund 40 Sekunden lang nicht (beobachtet am 24.12.2026). Belegritter lädt die Seite dann neu und sucht noch einmal, bis zu fünf Minuten lang. Bis zum Klick auf *Zuordnen* ist nichts geändert. Bleibt der Beleg unsichtbar, sagt er, welcher es ist.
- **Privates Geld, das hereinkommt**, etwa der Lohn aus einer Anstellung oder eine Einlage, bucht Belegritter nach dem Ja als *Privateinlagen* (*Buch den Eingang von Amboss als privat*). Diese Kategorie nennt die Hilfe für Einzelunternehmen ([Hilfe: Privatentnahmen und Privateinlagen](https://help.lexware.de/de-form/articles/548152-wie-erfasse-ich-privatentnahmen-und-privateinlagen), gelesen am 26.12.2026). Von allein und nach Regeln geschieht das nie, denn ein Eingang ist sonst eine Einnahme.
- Lexware rät davon ab, Umsätze ohne Beleg zuzuordnen: „Wenn möglich, ordne immer einen Beleg zu“ (Hinweis im Fenster *Umsatz zuordnen*, gelesen am 24.12.2026).
- Stimmt eine Zuordnung nicht, löst sie der Knopf *Stimmt nicht?* am Umsatz oder ein Satz im Gespräch. Vor dem Ja zeigt Belegritter, was in Lexware an der Zahlung hängt. Der Beleg bleibt gebucht.
- Die Public API kennt Umsätze nicht. Ob es geklappt hat, liest Belegritter deshalb in der Umsatzliste nach. Dort steht nur, dass etwas zugeordnet ist, nicht was. Einmal war eine Zuordnung auch beim fünften Nachsehen noch nicht zu erkennen (beobachtet am 24.12.2026, der Grund ist offen). Lexware braucht dafür erfahrungsgemäß auch einmal länger als eine Minute. Deshalb sieht er bis zu fünf Minuten lang nach, danach gilt das Ergebnis als unklar. Die Liste kann auch auf den alten Stand zurückspringen: Eine gelöste Zuordnung stand gut vier Minuten lang wieder als „1 Zuordnung“ da, während das Fenster dahinter „0 Zuordnung“ zeigte (beobachtet am 25.12.2026). Einen Umsatz, den Belegritter in den letzten zehn Minuten mit einem Beleg verknüpft oder ohne Beleg gebucht hat, bucht er deshalb nicht noch einmal, auch wenn es offen aussieht. Als gescheitert gilt eine Änderung an Umsätzen oder Kasse, die nicht zu sehen ist, frühestens nach zehn Minuten, damit er nichts zweimal bucht.

## Importieren und Kasse führen

- `npm run umsatz -- importieren` liest eine Datei in ein Konto ohne Bankanbindung ein. Steht ein Umsatz mit gleichem Tag, Namen, Zweck und Betrag schon dort, wird nichts importiert, denn Lexware prüft nicht auf Doppelte.
- `npm run umsatz -- kasse` trägt die Barzahlung eines Belegs ein, oder mit einer Kategorie am Ende eine Bewegung ohne Beleg, etwa eine Privateinlage. Kategorien mit Umsatzsteuer lehnt Belegritter ohne Beleg ab, ebenso Ausgaben, für die nicht genug in der Kasse ist. Steht genau derselbe Eintrag schon da, lehnt er ab, bis der Zweck ein anderer ist.
- Beides steht vorher im Logbuch und wird danach auf der Lexware-Seite nachgelesen. Bleibt ein Ergebnis in der Kasse unklar, trägt er dort nichts Weiteres ein, bis es geklärt ist, denn sonst stimmt der Bestand nicht. Ein unklarer Import hält ebenso den nächsten Import auf.

## PayPal

Auf dem Bankkonto steht bei PayPal oft nur eine Summe: Mehrere Kunden haben bezahlt, PayPal hat seine Gebühren abgezogen und den Rest überwiesen. Belegritter macht daraus wieder einzelne Zahlungen.

**PayPal ist in Lexware verbunden:** Dann trennt Lexware selbst „die Gebühr also vom eigentlichen Zahlungseingang“ ([Hilfe: PayPal-Umsätze][paypal]). Die Auszahlung bleibt liegen: „Umbuchungen zwischen PayPal und deinem Bankkonto verbucht Lexware Office nicht automatisch.“ ([Hilfe: Geldtransit automatisch][transit-auto]) Das übernimmt Belegritter, siehe unten.

**PayPal ist nicht verbunden:** Der Nutzer lädt bei PayPal den Bericht als CSV herunter und wählt ihn in der App unter *Umsätze* aus (`src/core/paypalFile.ts`). Belegritter zeigt Zeitraum und Summen, fragt nach dem Konto und liest ihn nach dem Ja ein.

- Jede Zahlung wird ein Umsatz über den ganzen Betrag, jede Gebühr ein eigener. So passt die Zahlung zur Rechnung.
- Das Guthaben muss von Zeile zu Zeile aufgehen. Tut es das nicht, liest er nichts ein: Dann fehlt eine Zahlung, oder eine vorgemerkte steht mit darin. Vorgemerktes erkennt er an *Memo* in der Spalte *Auswirkung auf Guthaben*.
- In fremder Währung zählt, was in Euro abging, mit dem Namen des Händlers. Was nie in Euro umgerechnet wurde, lässt er weg und nennt die Anzahl.
- Was im Konto schon steht, liest er nicht noch einmal ein. Jede Zeile trägt dafür den Transaktionscode von PayPal.
- Gelesen wird der deutsche Bericht. Der Aufbau stammt aus einer [anonymisierten Beispieldatei](https://github.com/hopps-app/hopps/blob/ca3db94/backend/app.hopps.org/src/test/resources/bankimport/paypal-de-anon.csv), an einem frischen Bericht ist er noch nicht erprobt.

Im Testkonto beobachtet (25.12.2026): Das passende Konto entsteht unter *Finanzen → Konten → Konto hinzufügen → Zahlungsanbieter → PayPal → PayPal ohne Online-Anbindung*. Beim Import verlangt Lexware dort zusätzlich die Spalte *Absender E-Mail-Adresse* oder *Empfänger E-Mail-Adresse*, nimmt sie aber auch leer. Belegritter lässt sie leer, die Adressen der Kunden bleiben also auf diesem Rechner.

Auszahlungen auf das Bankkonto und Einzüge von dort sind [Geldtransit](#geldtransit).

**Gebühren** bucht er mit den Kontogebühren: *Buch alle Kontogebühren auf einmal* ([aktionen.md](aktionen.md#gleichartige-abbuchungen-zusammen-buchen)).

## Geldtransit

Geld zwischen eigenen Konten steht zweimal da, als Abgang auf dem einen und als Eingang auf dem anderen (`src/core/transit.ts`). „Erst wenn beide Bankumsätze der Kategorie Geldtransit zugeordnet sind, ist der Geldtransit ausgeglichen.“ ([Hilfe: Geldtransit][transit]) Zwischen Girokonten kann Lexware das selbst verbuchen, zwischen Bank, PayPal und Kasse nicht ([Hilfe: Automatisierte Verbuchung][transit-auto]).

Belegritter sucht beide Seiten: derselbe Betrag, zwei verschiedene Konten in Lexware, höchstens fünf Tage auseinander und nur ein mögliches Gegenstück. Zusätzlich muss auf einer Seite etwas für eigenes Geld sprechen:

- der Name des Betriebs als Absender oder Empfänger,
- der Name des anderen Kontos,
- ein Wort wie *Umbuchung*, *Übertrag*, *Rücklage*, *Tagesgeld* oder *Kreditkartenabrechnung*,
- PayPal, wenn die andere Seite auf dem PayPal-Konto steht. Das erkennt er am Namen.

Von allein bucht er nur bei PayPal, und nur, wenn PayPal selbst von einer Bankbewegung spricht (*Bankgutschrift auf PayPal-Konto*, *eingeleitete Abbuchung*, *Allgemeine Abbuchung*). Sonst fragt er, denn ein Konto auf den eigenen Namen kann auch privat sein. Ein Ja gilt für beide Seiten. Im Gespräch geht es auch ohne diese Hinweise und mit der Kasse ([aktionen.md](aktionen.md#geld-zwischen-eigenen-konten-umbuchen)).

Ohne Gegenstück hält er es nicht für eine Umbuchung. Dann sucht er wie immer den Beleg.

## Offen

- CSV-Dateien der Banken haben andere Spalten. Gelesen werden das eigene Format und der Bericht von PayPal.
- Wie die Umsätze eines verbundenen PayPal-Kontos genau heißen, haben wir noch nicht gesehen. Bis dahin fragt Belegritter dort vermutlich öfter nach.

[paypal]: https://help.lexware.de/de-form/articles/547961-lexware-office-paypal-umsatze-zuordnen
[transit]: https://help.lexware.de/de-form/articles/548145-geldtransit-umbuchungen-zwischen-bankkonto-kreditkarte-paypal-und-kasse-buchen
[transit-auto]: https://help.lexware.de/de-form/articles/909611-automatisierte-verbuchung-geldtransit
[ohne]: https://help.lexware.de/de-form/articles/548877-bankkonto-ohne-verbindung-anlegen
[csv]: https://help.lexware.de/de-form/articles/548881-umsatze-per-csv-datei-importieren
[kasse]: https://help.lexware.de/de-form/articles/667580-das-kassenbuch-in-lexware-office
[skonto-v]: https://help.lexware.de/de-form/articles/548007-zuordnungsvorschlage-fur-einnahmen-und-ausgaben-mit-skonto
[skonto-l]: https://help.lexware.de/de-form/articles/548932-skonto-bei-lieferantenrechnungen-buchen
