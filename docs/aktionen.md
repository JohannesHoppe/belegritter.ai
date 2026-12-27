# Aktionen: was Nutzer erledigen wollen

Stand: 2026-12-23. Grundlage sind öffentliche Projekte rund um Lexware Office. Ihren Code haben wir gelesen, nicht ausgeführt. Die Liste zeigt, was andere gebaut haben; wie oft Nutzer es brauchen, wissen wir nicht.

Im [Gespräch](harness.md#das-gespräch-ein-chat-ohne-ende) löst ein Satz in eigenen Worten diese Aktionen aus. Welche Werkzeuge der Assistent dafür hat, steht in [werkzeuge.md](werkzeuge.md).

## Was wir übernehmen wollen

Reihenfolge nach unserer Einschätzung: zuerst, was nur liest und sofort hilft.

| Aktion | So sagt es der Nutzer | Zugang | Freigabe | Vorbild |
|---|---|---|---|---|
| **Bestand prüfen:** doppelte Kontakte, alte Entwürfe, sehr alte offene Rechnungen | *Ist mein Lexware in Ordnung?* | API, nur lesen | keine | [lexware-check][check] |
| **Offene Rechnungen** mit Tagen über der Fälligkeit | *Wer schuldet mir Geld?* | API, nur lesen | keine | [buchhaltungs-skill][bs] |
| **Monatsüberblick und Rücklage** für Steuern, als Schätzung gekennzeichnet | *Wie lief der November? Was muss ich zurücklegen?* | API, nur lesen | keine | [Monatsüberblick][monat], [Rücklage][ruecklage] |
| **Buchungen ohne Beleg finden:** Umsätze, die direkt einer Kategorie zugeordnet sind | *Wo fehlt mir noch ein Beleg?* | Weboberfläche | keine | [Haben][ohne-beleg] |
| **Zahlungserinnerung** als Entwurf | *Erinnere den Kunden an die Rechnung.* | API | vor dem Versand | [buchhaltungs-skill][bs] |
| **Rechnung oder Angebot** aus einem Satz, als Entwurf | *Schreib eine Rechnung über drei Stunden Beratung.* | API | vor dem Festschreiben | [buchhaltungs-skill][bs] |
| **Umsatzsteuer-Voranmeldung** prüfen, dann übermitteln | *Mach die Umsatzsteuer für November fertig.* | Weboberfläche | immer | [Haben][haben] |
| **Belegmappe fürs Finanzamt** zu einer Rückfrage | *Das Finanzamt will alle Bewirtungsbelege sehen.* | API, nur lesen | keine | [Belegmappe][mappe] |

### Was schon geht

Die ersten drei Aktionen stehen in der App unter *Berichte* und laufen auch auf der Kommandozeile. Sie ändern in Lexware nichts. Zahlungserinnerung, Belegmappe sowie Rechnungen und Angebote gibt es nur in der App. Für die Kommandozeile steht der API-Schlüssel in der Datei, die `BELEGRITTER_KEY_FILE` nennt.

| Aufruf | Antwort |
|---|---|
| `npm run auskunft -- bestand` | vermutlich doppelte Kontakte, mehrfach erfasste Eingangsbelege, Entwürfe älter als 30 Tage, ungeprüfte Belege, Offenes mehr als 90 Tage nach Fälligkeit |
| `npm run auskunft -- offen` | offene Rechnungen je Kunde, am längsten überfällige zuerst; laufende Lastschriften zählen nicht |
| `npm run auskunft -- monat 2026-11 30` | Einnahmen, Ausgaben und geschätzte Umsatzsteuer nach Belegdatum; mit dem eigenen Einkommensteuersatz (hier 30 %) auch die geschätzte Rücklage |

- *Wie viel habe ich dieses Jahr eingenommen?* beantwortet er in einem Satz: alle gebuchten Einnahmen und Ausgaben des Zeitraums nach Belegdatum und mit Umsatzsteuer, auf Wunsch nur für einen Kunden oder Lieferanten. Was noch nicht gebucht ist, nennt er dazu.
- Der Überblick ist eine Schätzung: Umsätze ohne Beleg fehlen, jede gezahlte Umsatzsteuer gilt als abziehbar, und ungeprüfte Belege zählen nicht mit, werden aber genannt.
- Der Schlüssel braucht Leserechte für Belege, Kontakte und Rechnungen. Fehlt eines, antwortet Lexware mit 403: „insufficient scope or insufficient access rights“ ([Referenz: HTTP Status Codes](https://developers.lexware.io/docs/#http-status-codes)).
- Am Testkonto erprobt sind Eingangsbelege, eingetragene Einnahmen, Kontakte sowie festgeschriebene Rechnungen mit ganzer und teilweiser Gutschrift (2026-12-23 und 2026-12-24). Eine voll gutgeschriebene Rechnung stand danach als `paid` in der Belegliste und die Gutschrift als `paidoff`; beide zählen und heben sich auf. **Noch nicht erprobt:** Abschlagsrechnungen, weil die API sie nur lesen kann, und wie stornierte Rechnungen in den Monatsüberblick eingehen.

**Belege und Umsätze ansehen.** Auf *Zeig mir die Rechnung RE-1007*, *Zeig mir die letzte Rechnung von Turmfunk* oder *Zeig mir den Umsatz über 39,90 €* sucht Belegritter das Gemeinte heraus (`src/flow/viewDocument.ts`).

- Passt genau eines oder fragt der Nutzer nach dem letzten, öffnet es sich gleich, ein Beleg über den ganzen Bildschirm. Sonst bietet Belegritter bis zu zehn Treffer als Knöpfe an, die neuesten zuerst.
- Er findet über Name, Nummer, Betrag, Tag und Zeitraum, auch Entwürfe, Angebote und noch nicht gebuchte Belege. Steht ein Beleg in Lexware unter einem Sammelkontakt, zählt auch der Name aus dem Logbuch.
- **Blättern:** Alle Blätter stehen untereinander. Darüber steht, welches gerade zu sehen ist, etwa *Blatt 2 von 4*. Links und rechts auf der Tastatur oder die Pfeile daneben blättern, am Ende einer Datei in die nächste.
- **Vorschaubilder:** An Belegen, offenen Rechnungen, Rückfragen und im Gespräch steht das erste Blatt als kleines Bild, ein Klick zeigt es groß. Die Bilder kommen nacheinander, nur für das, was gerade zu sehen ist, und nie, während eine Aufgabe läuft, denn Lexware erlaubt nur zwei Abrufe je Sekunde. Sie bleiben im Arbeitsspeicher, bis die Oberfläche neu geladen wird. Ein Umsatz hat kein Blatt und behält das Auge.
- Er bietet den Beleg auch von sich aus an: an jeder Rückfrage, an Hinweisen zum Bestand, an Umsätzen, zu denen ein Beleg passt, und wenn beim Nachsehen im Takt Rückfragen dazukommen. Ungefragt geht nichts auf.
- Neben dem Beleg stehen Art, Stand, Betrag, Fälligkeit und Aufteilung aus Lexware. Von einem Entwurf gibt es noch kein Blatt. Bei Rechnung und Angebot zeigt er stattdessen Kunde, Positionen, Umsatzsteuer und Summe, so wie sie in Lexware stehen. Gelten dort besondere Steuerregeln, sagt er nur, dass es ein Entwurf ist.
- Gezeigt werden nur PDF, JPEG und PNG. Welche Art eine Datei hat, entscheidet ihr Inhalt. Zu einer XRechnung holt Belegritter die Ansicht, die Lexware als PDF daraus macht. PDFs zeichnet die Oberfläche selbst, Programme und Links darin bleiben wirkungslos.
- Am 2026-12-25 im Testkonto geöffnet: Eingangsbelege, Gutschriften von Lieferanten, eigene Rechnungen, Gutschriften und Angebote sowie XRechnungen (`npm run test:ansehen`).

**Belege anhängen.** Mit der Büroklammer am Eingabefeld wählt der Nutzer Dateien aus, am Handy auch ein Foto. Sie kommen in den Belegordner, und Belegritter fragt gleich, ob er sie zu Lexware hochladen soll. An ein Modell gehen sie dabei nicht.

**Nächste Schritte.** Unter dem Eingabefeld stehen bis zu vier Sätze zum Antippen, passend zu dem, was gerade ansteht (`src/core/nextSteps.ts`): offene Rückfragen, Belege im Ordner, ungebuchte Belege, passende Zahlungen, fehlende Belege, überfällige Rechnungen, am Monatsanfang die Umsatzsteuer. Drängt nichts, folgt, was nach dem letzten Kommando meist gebraucht wird. Bei *Nur ansehen* schlägt er nichts vor, was in Lexware etwas ändert. Auf *Wie kannst du mir helfen?* nennt er zuerst die drei nächsten Schritte mit Grund und dann alles, was er kann, nach Themen. Beides steht fest im Code und braucht kein Modell.

**Fragen zum Logbuch.** Im Gespräch antwortet Belegritter auf *Was hast du letzte Woche allein gebucht?* mit allen Einträgen dieser Tage, auch mit denen, die nicht geklappt haben. Ohne Zeitangabe gelten die letzten sieben Tage. Auf *Warum ist die Rechnung von Turmfunk Telekommunikation?* nennt er die neueste Buchung dazu und die Regel, wie sie damals galt, oder dass der Nutzer sie bestätigt hat. Das Modell erkennt nur die Frage, die Einträge bekommt es dafür nicht.

**Vor der Umsatzsteuer-Meldung.** Unter *Berichte → Monat* steht zu jedem zusammengezählten Monat, was noch zu klären ist. Belegritter liest dafür nur. Gibt es Tageseinnahmen, Bareinzahlungen oder Kartenabrechnungen, aber im gewählten Monat keine gebuchte Tageseinnahme, nennt er weder Gewinn noch Umsatzsteuer, denn beide wären falsch. Sind nur wenige Tage gebucht, weniger als die Hälfte des im Vormonat Üblichen, nennt er die gebuchten Tage und weist auf mögliche Lücken hin. Ohne Vormonat gilt Montag bis Samstag als üblich.

- Er nennt ungeprüfte Belege, Belege ohne Datum, eigene Rechnungen im Entwurf und Umsätze ohne Beleg oder Kategorie.
- Kam von einem Lieferanten drei Monate in Folge eine Rechnung und dann keine, nennt er ihn ebenfalls. Nach einem Sammelkontakt sucht er nicht, denn darunter stehen verschiedene Firmen.
- Hat er die Umsätze des Monats nicht oder nicht vollständig gelesen, sagt er das, statt den Monat für erledigt zu halten.
- Ob ein Monat steuerlich vollständig ist, kann er nicht wissen. Er meldet, was er gefunden hat.

**Geschäftsessen.** Für ein Essen mit Geschäftspartnern hat Lexware die Kategorie *Bewirtungskosten (mit Geschäftspartnern)* und teilt den Betrag selbst auf: „in den abziehbaren (70%) und nicht abziehbaren (30%) Anteil erfolgt automatisch“ ([Lexware-Hilfe](https://help.lexware.de/de-form/articles/548207-wie-erfasse-ich-bewirtungskosten-als-ausgabe)). Bucht Belegritter einen Beleg dorthin, braucht er Anlass und Teilnehmer (`src/core/businessMeal.ts`).

- Steht beides ausgefüllt auf dem Beleg oder schon etwas in der Beschreibung, fragt er nicht danach. Handschrift liest er oft nicht, dann fragt er lieber einmal zu viel.
- Sonst stehen in der Rückfrage zwei Felder. Die Antwort kommt mit der Buchung in das Feld *Beschreibung* am Beleg. In der Public API heißt es `remark` und fasst 255 Zeichen, mehr lehnt Lexware ab (im Testkonto beobachtet am 2026-12-25).
- Beim Speichern legt Lexware die 30 % als eigene Position *Bewirtungskosten (nicht abziehbar)* an, je Steuersatz und manchmal mit einem Cent weniger Steuer. Steht auf dem Beleg noch eine andere Kategorie, teilt es nicht auf (alles im Testkonto beobachtet am 2026-12-25). Belegritter liest beide Teile als eine Buchung.
- Ob ein Restaurantbesuch geschäftlich war, weiß nur der Nutzer. Die mitgelieferte Regel dazu ist ausgeschaltet und fragt auch eingeschaltet jedes Mal.

**Viele Belege, ein Ja.** Fehlt nur noch die Zustimmung, legt Belegritter alle solchen Belege in einer Frage vor, jeden mit Betrag und Kategorie: weil eine Regel des Nutzers passt, aber noch zu wenige Rechnungen zum Vergleich da sind oder die Regel jeden Treffer zeigen soll, oder weil der Absender immer unter derselben Kategorie stand und nur eine Regel fehlt. Ein Ja bucht sie zusammen. Was einen weiteren Zweifel hat, etwa eine fremde Bankverbindung, einen ungewöhnlichen Betrag oder eine Dublette, bleibt eine eigene Frage.

**Mehrere Kategorien auf einem Beleg.** *Der Diesel ist Kraftstoff, Kaffee und Brötchen sind privat.* Steht mehr als ein Posten auf dem Beleg, zeigt die Rückfrage sie einzeln, und im Gespräch gibt der Nutzer jedem seine Kategorie (`answeredAs` in `src/flow/processReceipts.ts`).

- Nennt er nur einen Posten, bleibt der Rest beim Vorschlag. Gibt es keinen, fragt Belegritter nach.
- Privates bucht er mit dem vollen Betrag und ohne Vorsteuer. Mit 19 % lehnt Lexware *Privatentnahmen* ab (406, `invalid_taxrate_19`), mit 0 % nimmt es sie an, allein und neben einer betrieblichen Kategorie (im Testkonto beobachtet am 2026-12-26).
- Kategorien nach § 13b bekommen den Rechnungsbetrag, den Satz 19 % und den Steuerbetrag 0. Mit 0 % oder mit einem Steuerbetrag lehnt Lexware sie ab (406, `invalid_taxrate_0` und `invalid_taxamount`, im Testkonto beobachtet am 2026-12-26). Aufteilen lassen sie sich nicht (`splitAllowed` ist bei ihnen `false`). Für Leistungen aus Ländern außerhalb der EU gibt es eigene Kategorien mit *Drittland* im Namen.
- Ein Geschäftsessen neben einer anderen Kategorie bucht der Nutzer selbst, weil Lexware es dann nicht aufteilt. Dasselbe gilt für Kategorien, mit denen sich die Umsatzsteuer ändert.
- Ein einzelner Posten lässt sich nicht noch einmal teilen.

**Überweisungen vorbereiten.** Auf *Bereite die Überweisungen vor* geht Belegritter die offenen Belege durch (`src/flow/transfers.ts`) und zeigt Empfänger, IBAN, Betrag und Verwendungszweck. Nach dem Ja legt er sie in Lexware als Vorlage an. An die Bank gibt sie nur der Nutzer.

- Steht auf dem Beleg, dass abgebucht wird, oder ist er schon bezahlt, entsteht keine. Sagt er nichts Eindeutiges, fragt Belegritter, und zwar für jeden Beleg einzeln.
- Eine andere IBAN als auf früheren, bezahlten Belegen kann Betrug sein. Dann bereitet er nichts vor.
- Regeln sagen *immer* oder *niemals* und legen den Verwendungszweck fest, höchstens 140 Zeichen ([Lexware-Hilfe](https://help.lexware.de/de-form/articles/665945-uberweisungen-ausfuhren-oder-vorbereiten)). Platzhalter sind {Monat}, {Jahr}, {Vormonat}, {Jahr des Vormonats}, {Belegnummer}, {Belegdatum}, {Lieferant} und {Steuernummer}. Beispiel: *Für die Umsatzsteuer ans Finanzamt bereite immer eine Überweisung vor. Verwendungszweck: Umsatzsteuer {Vormonat} {Jahr des Vormonats}, St.-Nr. {Steuernummer}*. Fehlt die IBAN auf dem Beleg, darf sie in der Regel stehen.
- Ohne Frage handelt er nur im Takt und nur nach einer Regel mit *immer*.
- Die eigene Steuernummer sagt der Nutzer einmal: *Meine Steuernummer ist …*

**Zahlungserinnerung und Mahnung.** *Erinnere die Schmiede Amboss an ihre Rechnung.* Oder: *Mahn die Schmiede Amboss mit 5 € Gebühr, Frist bis zum 15.1.* Belegritter zeigt Text, Summe und was dem Kunden schon geschrieben wurde. Nach dem Ja legt er das Schreiben an (`src/core/reminder.ts`). Für eine schlichte Erinnerung gibt es unter *Berichte → Offene Rechnungen* auch den Knopf *Erinnerung entwerfen*. Nennt eine noch nicht zugeordnete Zahlung auf dem Konto diese Rechnung, etwa eine Anzahlung, schreibt er nichts und sagt, was danach noch offen wäre. Sonst stünde im Schreiben ein zu hoher Betrag. Ist ein Teil schon bezahlt, nennt das Schreiben den Rest und den Rechnungsbetrag und fordert nur den Rest.

| | Erinnerung | Mahnung |
|---|---|---|
| **Frist** | nur, wenn der Nutzer eine nennt | immer, ohne Angabe 14 Tage |
| **Gebühr** | keine | nur, wenn der Nutzer sie mit Betrag nennt |
| **Schon etwas geschrieben** | keine zweite Erinnerung | erlaubt, sie nennt das letzte Schreiben und heißt danach *2. Mahnung* und so weiter |

- Beides ist in Lexware zuerst ein Entwurf: „Dunnings are always created in draft mode and do not need to be finalized.“ ([Referenz: Dunnings](https://developers.lexware.io/docs/#dunnings-endpoint-purpose)) Ändern lässt er sich dort.
- **Verschicken** ist ein eigener Schritt: *Verschick die Mahnung an die Schmiede Amboss.* Belegritter zeigt die E-Mail zum jüngsten Schreiben und wartet auf ein Ja. Den Betreff gibt Lexware fest vor ([Hilfe](https://help.lexware.de/de-form/articles/547985-zahlungserinnerungen-und-mahnungen-erstellen)).
- **Der Kunde zahlt die Gebühr mit:** Belegritter erkennt den Mehrbetrag, fragt und verknüpft die Zahlung mit dem Grund *Mahngebühr*. Das geht nur bei Gebühren aus Mahnungen, die er selbst angelegt hat.
- Die Rechnungssumme steht ohne Umsatzsteuer im Schreiben, denn die steht schon auf der Rechnung. Auch auf die Gebühr rechnet er keine.
- Welche Schreiben es zu einer Rechnung gibt, liest er in Lexware nach, auch solche, die der Nutzer selbst geschrieben hat. Beobachtet am 2026-12-24: Die Rechnung führt sie unter `relatedVouchers` mit dem Typ `dun`. Ohne `totalPrice` lehnte Lexware die Anlage mit 406 ab, obwohl die Referenz das Feld nicht als Pflicht nennt.
- Rechnungen in fremder Währung oder Sprache und Abschlagsrechnungen lässt er aus.
- Am 2026-12-25 im Testkonto erprobt (`npm run test:mahnung`), das Verschicken nur bis vor den letzten Klick.

**Rechnung oder Angebot.** Unter *Berichte → Offene Rechnungen* schreibt der Nutzer einen Satz, der ins Gespräch geht, etwa *Rechnung an die Schmiede Amboss über drei Stunden Beratung zu je 90 €*.

- Der Assistent füllt Kunde, Positionen, Preise und Rabatte in feste Felder. Preise denkt er sich nicht aus, und was fehlt, fragt er. Summen und Umsatzsteuer rechnet der Code.
- Der Kunde muss in Lexware eindeutig zu finden sein. Kunden mit Rechnungsadresse im Ausland und fremde Währungen lässt er aus.
- **Zahlungsziel und Skonto:** *zahlbar in 14 Tagen* oder *2 % Skonto bei Zahlung in 10 Tagen, sonst 30 Tage* gilt für diese eine Rechnung oder dieses Angebot. Sagt der Nutzer nichts, setzt Lexware ein, was für den Betrieb oder den Kunden eingestellt ist: „The payment conditions are optional and the organization's or contact-specific defaults will be used if ommitted.“ ([Referenz: Invoices](https://developers.lexware.io/docs/#invoices-endpoint-invoices-properties)) Den Satz auf dem Beleg schreibt Belegritter, denn ohne Text lehnt Lexware die Bedingungen ab (am 2026-12-27 im Testkonto beobachtet).
- **Rabatt:** *mit 10 % Rabatt* oder *abzüglich 50 € Nachlass* gilt für die ganze Rechnung, *10 % Rabatt auf die Lampen* für eine Position. Auf eine Position geht nur ein Anteil in Prozent, wie in Lexware selbst ([Hilfe](https://help.lexware.de/de-form/articles/547984-rabatte-in-ausgangsbelegen-hinterlegen)). Hat der Kunde in Lexware einen eigenen Standardrabatt, setzt Lexware ihn ein, wenn keiner genannt ist ([Referenz: Total Price](https://developers.lexware.io/docs/#invoices-endpoint-invoices-properties)). Dann weicht die Summe von der Vorschau ab, und Belegritter meldet das.
- Netto oder brutto und die Einstellung *Kleinunternehmer* übernimmt er aus Lexware, wenn der Satz nichts anderes sagt. Warum keine Umsatzsteuer auf dem Beleg steht, trägt Lexware selbst ein: „When omitted Lexware sets the organization's default.“ ([Referenz: Invoices](https://developers.lexware.io/docs/#invoices-endpoint-invoices-properties)) So sagt es auch die Vorschau.
- **Umsatzsteuer** gilt je Position, 7 und 19 % gehen in derselben Rechnung. Nennt der Nutzer keinen Satz, übernimmt Belegritter den aus der letzten fertigen Rechnung an diesen Kunden, sonst aus der letzten überhaupt, und sagt dazu, aus welcher. Stehen dort mehrere Sätze, fragt er. Ohne frühere Rechnung gelten 19 %. In der Vorschau steht die Steuer je Satz.
- Nach dem Ja zur Vorschau legt er den Entwurf an: „Invoices transmitted via the API are created in draft mode per default.“ ([Referenz: Create an Invoice](https://developers.lexware.io/docs/#invoices-endpoint-create-an-invoice)) Danach liest er ihn zurück und vergleicht die Summe. Das Datum ist der heutige Tag. Das Leistungsdatum nennt der Nutzer, sonst ist es auch heute, und Belegritter sagt das vor dem Ja dazu. Lief die Leistung über mehrere Tage, steht der Zeitraum auf der Rechnung: „serviceperiod (a service is supplied within the period [shippingDate,shippingEndDate] )“ ([Referenz: Invoices](https://developers.lexware.io/docs/#invoices-endpoint-invoices-properties)). Am 2026-12-27 im Testkonto erprobt. Ein Angebot gilt 30 Tage. Verschicken ist ein eigener Schritt.
- Am 2026-12-24 im Testkonto erprobt: Rechnung netto mit 19 % und brutto mit 7 %, Angebot netto. Für die Adresse genügte die Kennung des Kontakts.
- Am 2026-12-26 im Testkonto erprobt: Rechnung mit 7 und 19 % nebeneinander, netto und brutto, je mit und ohne Rabatt. Die Summen und die Steuer je Satz stimmten auf den Cent mit denen aus Lexware überein.

**Rechnung, Angebot, Auftragsbestätigung, Lieferschein oder Gutschrift verschicken.** Im Gespräch genügt *Schick die Rechnung an die Schmiede Amboss*. Belegritter sucht den Beleg heraus, zuerst unter den Entwürfen, und zeigt Empfänger, Betrag, Betreff, Text und Anhang so, wie Lexware sie verschicken würde. Erst nach dem Ja geht genau diese E-Mail hinaus.

- Das Ja gilt für diese eine E-Mail. Eine Regel dafür gibt es nicht, und von allein verschickt er nie etwas.
- Ein Entwurf wird mit dem Verschicken abgeschlossen. Das steht in der Frage.
- Lieferscheine und Auftragsbestätigungen verschickt er noch nicht.
- An Finanzamt, Steuerberater und DATEV verschickt er nichts.
- Der Weg in Lexware steht in [ablaeufe.md](ablaeufe.md#rechnung-angebot-oder-gutschrift-verschicken).

**Rechnung stornieren und neu ausstellen.** *Storniere die Rechnung RE-1007, weil die Adresse falsch ist.* Belegritter zeigt die Rechnung mit Positionen und Grund und sagt dazu, dass es endgültig ist. Nach dem Ja storniert er sie in der Weboberfläche ([Ablauf](ablaeufe.md#rechnung-stornieren)) und fragt dann, ob er sie neu anlegen soll. Die neue Rechnung ist ein Entwurf mit denselben Positionen, Bedingungen und demselben Leistungsdatum. In der Einleitung steht, welche Rechnung sie ersetzt. Was falsch war, ändert der Nutzer dort.

**Gutschreiben.** *Schreib der Schmiede Amboss 50 € von ihrer Rechnung gut.* Ohne Betrag ist die ganze Rechnung gemeint. Es entsteht ein Entwurf, den Belegritter danach verschicken kann.

- Ein Teilbetrag gilt brutto. Er wird zu einer Position mit dem Steuersatz der Rechnung. Stehen dort mehrere Steuersätze, legt Belegritter nichts an, denn welcher Teil gemeint ist, weiß nur der Nutzer.
- Zu einer offenen Rechnung verknüpft Lexware die Gutschrift. Zu einer bezahlten nimmt die API sie nur ohne Verknüpfung an, dann steht die Rechnung in der Einleitung. Das passt zum Weg, den die [Hilfe](https://help.lexware.de/de-form/articles/640615-rechnung-korrigieren-oder-rechnungsbetrag-korrigieren-so-gehst-du-vor) für bezahlte Rechnungen nennt.
- Mehr als den offenen Betrag schreibt er nicht gut. Auch die API lehnt das ab (406).
- Am 2026-12-25 im Testkonto erprobt, netto und brutto (`npm run test:stornieren`).

**Belegmappe.** Unter *Berichte → Mappe* wählt der Nutzer einen Zeitraum, dazu Ausgaben, Einnahmen oder beides, und auf Wunsch eine Kategorie und einen Namen. Im Gespräch genügt *Lade alle Belege von 2026 herunter*. In Lexware liest Belegritter dafür nur.

- Er legt im Belegordner unter `mappen` einen neuen Ordner an, mit den Dateien aller passenden gebuchten Belege und einer Übersicht als CSV-Tabelle. Beim Hochladen lässt er diesen Ordner aus.
- Steht auf einem Beleg mehr als eine Kategorie, nennt die Übersicht den ganzen Betrag und den Anteil der gesuchten Kategorie. Zusammengezählt wird nur dieser Anteil.
- Rechnungen, Abschlagsrechnungen und Gutschriften, die der Nutzer in Lexware schreibt, holt er über die Datei der Rechnung ([Referenz](https://developers.lexware.io/docs/#invoices-endpoint-download-an-invoice-file)), eine XRechnung also als XML. Eine Kategorie haben sie in der Belegliste nicht, deshalb sucht er danach nur bei Ausgaben.
- Fehlt zu einem Beleg eine Datei oder ist einer aus der Zeit noch nicht gebucht, steht das in der App.
- Die Mappe erscheint erst, wenn sie vollständig angelegt ist. Verschickt wird sie nie.
- Jeder gebuchte Beleg des Zeitraums kostet eine Anfrage und jede Datei eine weitere. Im Testkonto dauerte eine Mappe mit 51 Belegen knapp drei Minuten (2026-12-24).
- Belegritter sucht nach der Kategorie, unter der gebucht wurde. Falsch gebuchte Belege fehlen deshalb, und der Nutzer sieht die Mappe vor der Weitergabe durch.

## Die nächsten Kommandos

Stand: 2026-12-24. Ziel ist, Lexware Office ganz mit eigenen Worten zu bedienen. Die Reihenfolge ist unsere Einschätzung: zuerst, was oft anfällt, viele Handgriffe spart und sich im Testkonto erproben lässt. Menüwege und Beschriftungen stammen aus der Lexware-Hilfe und werden vor dem Bau im Testkonto nachgesehen.

| # | Kommando | So sagt es der Nutzer | Was Lexware dazu sagt | Freigabe |
|---|---|---|---|---|
| 1 | **Monat an die Steuerkanzlei übergeben** (DATEV) | *Mach den November für den Steuerberater fertig.* | Belege mit Buchungsvorschlag als Datei: gebaut, siehe [unten](#monat-an-die-steuerkanzlei-übergeben) | immer |
| 2 | **Umsatz aufteilen, umbuchen, Zuordnung lösen** | *Von der Tankstelle sind 15 € privat.* | Belege teilt „+Betrag aufteilen“ ([Hilfe][teilen]). Privaten Teil eines Umsatzes buchen und Zuordnungen lösen: gebaut, siehe [unten](#einen-umsatz-aufteilen). Einen Beleg umbuchen: gebaut, siehe [unten](#einen-beleg-umbuchen) | ja |
| 3 | **Gleichartige Umsätze gesammelt buchen** | *Buch alle Kontogebühren auf einmal.* | „funktioniert nur mit Bankumsätzen, die alle das gleiche Vorzeichen haben“ ([Hilfe][sammel]). Kontogebühren und Privates: gebaut, siehe [unten](#gleichartige-abbuchungen-zusammen-buchen) | ja |
| 4 | **Neue Umsätze von der Bank abrufen,** siehe [unten](#neue-umsätze-von-der-bank-abrufen) | *Hol die neuesten Umsätze von der Bank.* | „rufst du in Lexware Office über AKTUALISIEREN ab“ ([Hilfe][abruf]). Verlangt die Bank eine TAN, gibt der Nutzer sie selbst ein | keine |
| 5 | **Aus dem Angebot eine Rechnung machen** | *Der Kunde nimmt das Angebot an, schreib die Rechnung.* | „direkt in eine Rechnung, Abschlagsrechnung oder Auftragsbestätigung umwandeln“ ([Hilfe][angebot]). Rechnung als Entwurf, dazu Auftragsbestätigung und Lieferschein: gebaut, siehe [unten](#aus-dem-angebot-eine-rechnung-machen) | ja, als Entwurf |
| 6 | **Belege und Listen herunterladen** | *Lade alle Belege von 2026 herunter.* | „lädst du alle Belege eines Zeitraums aus Lexware Office herunter“ ([Hilfe][exporte]). Belege als [Belegmappe](#was-wir-übernehmen-wollen): gebaut | keine |
| 7 | **Auswertungen holen,** etwa die BWA | *Gib mir die BWA für das dritte Quartal.* | unter *Buchhaltung → Betriebswirtschaftliche Auswertung* ([Hilfe][bwa]). BWA als PDF: gebaut, siehe [unten](#die-bwa-holen) | keine |
| 8 | **Regelmäßige Ausgabe einrichten** | *Die Büromiete kommt jeden Monat, leg das fest an.* | „Wenn du diese Ausgaben einmalig als Dauerbeleg einrichtest, erstellt Lexware Office künftige Buchungen automatisch.“ ([Hilfe][dauer]). Als Entwurf: gebaut, siehe [unten](#regelmäßige-ausgabe-einrichten) | ja |
| 9 | **Sammelauszahlung aufschlüsseln** (Zahlungsdienst, Marktplatz) | *Welche Rechnungen stecken in dieser Auszahlung?* | PayPal: gebaut, siehe [kontoumsaetze.md](kontoumsaetze.md#paypal). Andere Dienste: gebaut, siehe [unten](#auszahlungen-von-stripe-ebay-und-anderen-aufschlüsseln) | ja |
| 10 | **Umsatzsteuer-Voranmeldung** | *Mach die Umsatzsteuer für November fertig.* | Vorbereiten: gebaut. Übermitteln nicht, siehe [unten](#umsatzsteuer-voranmeldung) | immer |

**Ziel:** Für den Alltag muss niemand mehr Lexware Office öffnen. Belegritter soll jede Funktion abbilden, die nicht gefährlich ist, vor allem die mit langen Anleitungen in der Hilfe. Jede gehört in eine von vier Gruppen:

| Gruppe | Was Belegritter tut | Beispiele |
|---|---|---|
| **Ohne Frage** | Er liest oder lädt herunter. | Auswertungen, Listen, Kontostände vergleichen |
| **Nach einem Ja** | Er zeigt, was er in Lexware ändert. Wo es vorgesehen ist, genügt eine Regel. | buchen, zuordnen, Entwürfe anlegen |
| **Nach einem Ja für jeden einzelnen Fall** | Er zeigt Empfänger, Betrag und Text. Eine Regel kann das nie erlauben, und im Takt geschieht es nie. | Rechnungen, Angebote und Mahnungen verschicken, Entwürfe fertigstellen oder löschen, doppelte Eingangsbelege löschen, Rechnungen stornieren |
| **Nur vorbereiten** | Den letzten Schritt macht der Nutzer. | ans Finanzamt übermitteln, Überweisungen übermitteln und freigeben, von Hand festschreiben |

Gebaut sind das Verschicken von Rechnungen, Angeboten, Gutschriften und Mahnungen und das Stornieren. Die Knöpfe dafür sperrt außerhalb dieser Fälle `src/core/neverPress.ts`. Aus dem Testkonto verschickt kein Testlauf etwas.

### Was die Lexware-Hilfe Schritt für Schritt erklärt

Stand: 2026-12-25. Wo die Hilfe eine lange Anleitung braucht, muss sich heute jemand durchklicken. Wir haben die 551 fachlichen Artikel nach der Zahl ihrer Schritte geordnet und die folgenden gelesen. Wie oft jemand eine Funktion benutzt, verrät die Hilfe nicht. Die Reihenfolge ist deshalb unsere Einschätzung: zuerst, was viele Betriebe betrifft. Gebaut sind alle, von Nummer 4 alles bis auf das Verteilen auf mehrere Kategorien ([Grund](#zahlungen-die-zurückgingen)).

| # | Was | So sagt es der Nutzer | Schritte in der Hilfe | Freigabe |
|---|---|---|---|---|
| 1 | **Rechnungen und Angebote verschicken** | *Schick die Rechnung an die Schmiede Amboss.* | [6](https://help.lexware.de/de-form/articles/547942-e-rechnungen-versenden-per-e-mail-als-download-und-mit-anhangen) | einzeln |
| 2 | **Rechnung berichtigen: stornieren und neu ausstellen, ganz oder teilweise gutschreiben** | *Auf der letzten Rechnung an die Mühle stimmt die Adresse nicht.* | [32](https://help.lexware.de/de-form/articles/640615-rechnung-korrigieren-oder-rechnungsbetrag-korrigieren-so-gehst-du-vor), [8](https://help.lexware.de/de-form/articles/548199-abgeschlossene-rechnungen-stornieren-und-neu-ausstellen), [7](https://help.lexware.de/de-form/articles/548776-wie-berichtige-ich-einen-beleg) | einzeln |
| 3 | **Geld zwischen eigenen Konten: Rücklage, Kreditkarte, Kasse** | *Die 500 € sind aufs Rücklagenkonto gegangen.* | [13](https://help.lexware.de/de-form/articles/548145-geldtransit-umbuchungen-zwischen-bankkonto-kreditkarte-paypal-und-kasse-buchen) | ein Ja |
| 4 | **Umsatz auf mehrere Kategorien verteilen, Überzahlung, Doppelzahlung, Rücklastschrift** | *Der Kunde hat doppelt bezahlt, ich habe es zurücküberwiesen.* | [18](https://help.lexware.de/de-form/articles/548917-teilabgleich-von-bankumsatzen-aufteilen-und-uberzahlungen-verbuchen), [11](https://help.lexware.de/de-form/articles/548924-doppelzahlung-von-belegen), [5](https://help.lexware.de/de-form/articles/548566-rucklastschrift) | ein Ja |
| 5 | **Auszahlungen von Stripe, eBay, Etsy, Mollie, Amazon aufschlüsseln** | *Welche Rechnungen stecken in der Auszahlung von Stripe?* | [11](https://help.lexware.de/de-form/articles/548916-auszahlungen-von-zahlungsdienstleistern-verbuchen-stripe-ebay-etsy-mollie-amazon-etc) | ein Ja |
| 6 | **Mahnung mit Frist und Gebühr** | *Mahn die Schmiede Amboss mit 5 € Gebühr.* | [19](https://help.lexware.de/de-form/articles/547985-zahlungserinnerungen-und-mahnungen-erstellen) | Entwurf: ein Ja, Versand: einzeln |
| 7 | **Fahrten mit dem privaten Auto** | *Ich bin gestern 80 km zu einem Kunden gefahren.* | [13](https://help.lexware.de/de-form/articles/548663-fahrtkosten-mit-dem-privaten-fahrzeug-buchen) | ein Ja |
| 8 | **Kontostand und Kasse am Monatsende vergleichen** | *Stimmt mein Kontostand im November?* | [9](https://help.lexware.de/de-form/articles/548658-bank-und-kassensaldo-monatlich-mit-kontoauszug-und-kassenbuch-abgleichen) | ohne Frage |
| 9 | **Abschlagsrechnung und Schlussrechnung** | *Stell der Burg Zinne einen Abschlag über 2.000 €.* | [10](https://help.lexware.de/de-form/articles/661413-abschlagsrechnungen-in-lexware-office-erstellen), [19](https://help.lexware.de/de-form/articles/661465-eine-schlussrechnung-in-lexware-office-erstellen-und-abschlage-verrechnen) | Entwurf: ein Ja |
| 10 | **Serienrechnung einrichten** | *Die Wartung rechne ich jeden Monat ab.* | [8](https://help.lexware.de/de-form/articles/548128-erklarvideo-eine-serienrechnung-erstellen-und-versenden) | Entwurf: ein Ja |
| 11 | **Fehlerhafte E-Rechnung beim Absender reklamieren** | *Die E-Rechnung ist falsch, fordere eine neue an.* | [20](https://help.lexware.de/de-form/articles/547974-eingehende-e-rechnung-fehlerhaft-so-forderst-du-eine-korrektur-beim-rechnungsersteller-an) | einzeln |
| 12 | **Rabatte auf Rechnungen und Angebote** | *Schreib die Rechnung mit 10 % Rabatt.* | [9](https://help.lexware.de/de-form/articles/547984-rabatte-in-ausgangsbelegen-hinterlegen) | Entwurf: ein Ja |
| 13 | **Doppelte Umsätze ausblenden** | *Der Umsatz ist doppelt, blende ihn aus.* | [14](https://help.lexware.de/de-form/articles/548885-bankumsatze-ausblenden-und-einblenden) | ein Ja |
| 14 | **Kontakte archivieren** | *Räum die doppelten Kontakte weg.* | [19](https://help.lexware.de/de-form/articles/765577-wie-archiviere-reaktiviere-oder-losche-ich-kontakte-im-kontaktmanager) | ein Ja |

- *Schritte* zählt alle nummerierten Schritte eines Artikels, auch wenn er mehrere Wege beschreibt.
- **Stornieren** ist endgültig: „Ein Storno kann nicht rückgängig gemacht werden.“ ([Hilfe](https://help.lexware.de/de-form/articles/548199-abgeschlossene-rechnungen-stornieren-und-neu-ausstellen)) Welcher Weg der richtige ist, hängt laut Hilfe davon ab, ob die Rechnung verschickt und bezahlt ist ([Hilfe](https://help.lexware.de/de-form/articles/640615-rechnung-korrigieren-oder-rechnungsbetrag-korrigieren-so-gehst-du-vor)). Belegritter sieht vorher nach, ob sie bezahlt ist oder schon eine Gutschrift hat.
- **Abschlagsrechnungen** gibt es „nur im Tarif Lexware Office XL“ ([Hilfe](https://help.lexware.de/de-form/articles/661413-abschlagsrechnungen-in-lexware-office-erstellen)).
- **Umsätze** lassen sich nicht löschen, nur ausblenden, und Lexware fragt dafür nach einer Begründung ([Hilfe](https://help.lexware.de/de-form/articles/548885-bankumsatze-ausblenden-und-einblenden)).
- Was nur einmal eingestellt wird, etwa Drucklayout, Nummernkreise oder die Anbindung der Bank, bleibt in Lexware.

### Monat an die Steuerkanzlei übergeben

Es gibt mehrere Wege, und welcher gilt, legt die Kanzlei fest:

| Weg | In Lexware | Was hinübergeht |
|---|---|---|
| **Datei zum Herunterladen** | *Einstellungen → Export*, Zeitraum, *Export starten* ([Hilfe][datev-datei]) | Belege mit Buchungsvorschlag, Buchungen oder beides, als ZIP. Die Dateien „landen nicht automatisch bei deiner Steuerkanzlei“ ([Hilfe][datev-alt]) |
| **DATEV-Datenservice** | *Einstellungen → Export*, Monat, „Daten an DATEV übertragen“ ([Hilfe][datev-dienst]) | geht direkt an DATEV |

**Die Übergabe kann Buchungen festschreiben,** und das lässt sich nicht zurücknehmen: „Nein, eine Festschreibung kannst du nicht rückgängig machen.“ ([Hilfe][fest]) Dort steht der Buchungsdatenservice bei den Wegen, die immer festschreiben, und der manuelle Export bei denen, die es wahlweise tun. Hat die Kanzlei den Export voreingestellt, wird er „nach dem Start automatisch an deine Steuerkanzlei übertragen und festgeschrieben“ ([Hilfe][datev-vor]). Daraus folgt:

1. **Erst prüfen.** Belegritter sieht nach, was fehlen würde: „Nicht zugeordnete Bankumsätze fließen nicht in den Export ein“ ([Hilfe][datev-wahl]), und „Nur vollständig erfasste Belege werden exportiert bzw. übertragen.“ ([Hilfe][datev-fehlt])
2. **Dann fragen,** jedes Mal neu, mit Monat, Weg und dem Satz, dass die Übergabe endgültig sein kann.
3. **Immer derselbe Weg.** „Schickst du mehrere Exporte für denselben Zeitraum, entstehen in der Kanzleisoftware doppelte Buchungen.“ ([Hilfe][datev-wahl]) Den Weg merkt sich Belegritter nach der ersten Übergabe, und einen schon übergebenen Monat überträgt er nicht still ein zweites Mal.
4. **Danach nachsehen,** ob die Datei da ist oder Lexware die Übertragung bestätigt.

**So läuft es heute** (`src/flow/exportMonth.ts`, `src/lexware/advisorExport.ts`): Belegritter nimmt den abgelaufenen Monat, nennt vor dem Ja alles Offene und einen früheren Export, lässt Lexware die Datei zusammenstellen und legt sie in den Ordner `steuerberater`. Danach zählt er nach, ob so viele Belege darin sind, wie Lexware gebucht führt. Weitergeben muss der Nutzer die Datei selbst. Ist in Lexware eine Kanzlei angebunden oder fragt Lexware etwas nach, hält er an, bevor etwas übertragen wird. Bisher holt er nur *Belege/Belegbilder mit Buchungsvorschlag*. Die beiden anderen Dateien verlangen Berater- und Mandantennummer und den Beginn des Wirtschaftsjahrs.

Im Testkonto ohne Steuerkanzlei (beobachtet am 24.12.2026): Die Seite hat keine Reiter. Der Export eines Monats mit 40 Belegen begann ohne Rückfrage. Nach einer halben Minute lief er noch, beim nächsten Nachsehen war er fertig. Die ZIP-Datei enthielt zu jedem Beleg ein Bild und eine XML-Datei, dazu `document.xml`. Unter *Festschreibung* stand danach weiter „Es wurden noch keine Daten festgeschrieben.“ Zum Herunterladen steht die Datei dort bis zum 04.01.2027.

Für den Datenservice braucht es eine Kanzlei mit DATEV. Aus dem Testkonto wird nie etwas an DATEV oder eine Kanzlei übertragen.

### Aus dem Angebot eine Rechnung machen

*Der Kunde nimmt das Angebot an, schreib die Rechnung.* *Bestätige der Schmiede Amboss den Auftrag.* *Schreib einen Lieferschein zur Rechnung RE-1007.*

Belegritter (`src/lexware/carryForward.ts`) sucht den Beleg davor nach Kunde oder Nummer, zeigt die Positionen und legt nach dem Ja den neuen mit denselben Positionen an.

| Daraus wird | aus | Zustand danach |
|---|---|---|
| Rechnung | Angebot, Auftragsbestätigung | Entwurf, mit Rabatten und Zahlungsbedingungen |
| Auftragsbestätigung | Angebot | fertig, nicht verschickt |
| Lieferschein | Angebot, Auftragsbestätigung, Rechnung | fertig, nicht verschickt, ohne Preise |

Dafür gibt es in der Public API `precedingSalesVoucherId` ([Rechnung](https://developers.lexware.io/docs/#invoices-endpoint-pursue-to-an-invoice), [Auftragsbestätigung](https://developers.lexware.io/docs/#order-confirmations-endpoint-pursue-to-an-order-confirmation), [Lieferschein](https://developers.lexware.io/docs/#delivery-notes-endpoint-pursue-to-a-delivery-note)).

- **Warum zwei davon gleich fertig sind:** Als Entwurf lassen sich Auftragsbestätigung und Lieferschein weder verschicken („Im Entwurf nicht möglich“) noch herunterladen (im Testkonto gesehen, 26.12.2026).
- **Jeden Beleg nur einmal:** Lexware legt auch einen zweiten an (gesehen, 26.12.2026). Belegritter sieht deshalb vorher nach, auch einen Beleg weiter: Hängt die Rechnung am Angebot, schreibt er aus der Auftragsbestätigung keine zweite.
- **Das Angebot** steht danach auf `accepted`, auch wenn die Rechnung noch ein Entwurf ist (gesehen, 24.12.2026).
- **Leistungs- und Lieferdatum** ist der heutige Tag. In der Rechnung prüft der Nutzer es vor dem Verschicken. In der Auftragsbestätigung steht keins.
- **Nicht dabei:** Angebote mit Positionen zur Wahl, Teillieferungen und Belege ohne Vorgänger. Aus einem Lieferschein allein macht er keine Rechnung, denn dort stehen keine Preise.

**Will der Kunde es anders,** steht das gleich in der neuen Rechnung oder Auftragsbestätigung: *Mach die Rechnung zum Angebot, aber für 50 statt 45 Personen, geliefert am 24.12.* Die Frage nennt die neue Summe, was anders ist als im Angebot und den Tag der Leistung. Ohne Angabe ist das heute.

### Wie beim letzten Mal

*Mach ein Angebot wie letztes Mal für den neuen Kunden Burg Zinne, Anschrift wie im Impressum auf www.burg-zinne.example.* Belegritter nimmt den letzten Beleg als Vorlage, liest die Anschrift, zeigt beides und fragt einmal. Nach dem Ja legt er den Kunden an und schreibt den Entwurf.

- **Vorlage** ist der letzte Beleg derselben Art an diesen Kunden, sonst der letzte überhaupt. Oder der genannte: *Schreib Burg Zinne ein Angebot wie bei der Mühle Grünwald.* Welcher es ist, steht in der Frage, und er lässt sich dort öffnen.
- **Übernommen** werden Positionen, Preise, Rabatt und Zahlungsbedingungen. Datum und Gültigkeit sind neu. Bleibt der Kunde derselbe, ändern sich die Positionen nicht.
- **An den Kunden angepasst** werden Einleitung, Schlusstext, Bezeichnungen und Beschreibungen (`src/agent/adaptTexts.ts`). Aus *Montage vor Ort, in Hamburg* wird für einen Kunden in Berlin *Montage vor Ort, in Berlin*. Name und Ort des früheren Kunden tauscht fester Code. Ansprechpartner, Stadtteile, alte Termine und frühere Gespräche findet das Modell auf dem Rechner. Der Code prüft jeden Vorschlag: In einer Position darf nur wechseln, was den Kunden nennt, und in keinem Text eine neue Zahl stehen. Mengen und Preise bekommt das Modell nie zum Ändern.
- **Vor dem Ja** stehen Einleitung, Schlusstext und jede angepasste Stelle mit dem alten Wortlaut in der Frage. Ist von einem Text nichts brauchbar, gilt die Vorgabe aus Lexware. Bleibt in einer Position etwas vom früheren Kunden stehen, warnt Belegritter. Ohne Modell tauscht er nur Name und Ort und sagt das dazu.
- **Änderungen** gehen im selben Satz: *aber mit fünf Stunden*, *20 Lampen zu je 19,90 €*, *ohne die Anfahrt*, *plus 2 Stunden Schulung zu je 80 €*, *mit 10 % Rabatt auf alles*. Die Frage nennt jede Änderung mit altem und neuem Wert und die neue Summe. Der Assistent nennt jede Position beim Namen, der Code sucht sie heraus (`src/core/changeItems.ts`). Was er keiner Position sicher zuordnen kann, übergeht er nicht, sondern fragt nach. Eine neue Position bekommt den Steuersatz der Vorlage. Stehen dort mehrere, lehnt er sie ab.
- **Die Anschrift** kommt aus dem Satz oder aus dem Impressum. Dort sucht der Code nach Straße, Postleitzahl und Ort und nimmt die Firma so, wie sie darüber steht. Stehen dort mehrere Anschriften oder ein anderer Name, sagt er es in der Frage. Er kennt nur deutsche Anschriften. Manche Webseite zeigt ihr Impressum erst durch ein Skript oder sperrt solche Abrufe, dann fragt er nach.
- Das Impressum hilft auch bei *Leg Burg Zinne als neuen Kunden an* und bei einer neuen Anschrift.

### Einen Entwurf ändern

*Mach im Angebot an die Schmiede Amboss aus zwei Tagen drei und gib 5 % Rabatt auf alles.* Belegritter zeigt, was sich ändert, alle Positionen danach und die alte und neue Summe. Nach dem Ja ändert er den Entwurf in Lexware und sieht nach. Texte und Datum ändert er noch nicht. Der Weg steht in [ablaeufe.md](ablaeufe.md#einen-entwurf-ändern).

### Einen Entwurf fertigstellen

*Stell die Rechnung an die Schmiede Amboss fertig.* Belegritter sucht den Entwurf, zeigt Kunde, Positionen und Summe und schließt ihn nach dem Ja ab, ohne ihn zu verschicken. Vermisst Lexware Angaben, etwa die eigene Firmenanschrift, hält er an und fragt noch einmal. Denn eine fertige Rechnung lässt sich nicht mehr einfach ändern. Der Weg steht in [ablaeufe.md](ablaeufe.md#einen-entwurf-fertigstellen).

### Einen Entwurf löschen

*Lösch den Entwurf an die Schmiede Amboss, der ist doppelt.* Belegritter zeigt Kunde, Nummer, Positionen und Summe und löscht den Entwurf nach dem Druck auf den Knopf. Gibt es mehrere, fragt er nach der Nummer. Was darin stand, bleibt im Logbuch nachlesbar, denn Lexware löscht „unwiderruflich“ ([Hilfe](https://help.lexware.de/de-form/articles/548200-rechnungen-und-entwurfe-in-lexware-office-loschen), 27.12.2026). Fertige Belege löscht er nicht, eine fertige Rechnung wird storniert. Der Weg steht in [ablaeufe.md](ablaeufe.md#einen-entwurf-löschen).

### Einen doppelten Eingangsbeleg löschen

*Die Rechnung vom Turmfunk ist doppelt, lösch eine davon.* Belegritter löscht einen Eingangsbeleg nur, wenn derselbe noch einmal in Lexware liegt: gleicher Lieferant, gleiche Nummer, gleicher Betrag (`src/core/doubledReceipts.ts`). Denn ein Beleg ist ein Nachweis, und gelöscht ist er endgültig weg.

- **Was bleibt:** der bezahlte vor dem gebuchten vor dem ungebuchten, sonst der ältere. Vor dem Druck auf den Knopf sieht der Nutzer beide nebeneinander.
- **Was er nicht löscht:** Belege, an denen eine Zahlung hängt, und solche, bei denen am anderen Stück weniger Dateien hängen. Dann fehlt dort vielleicht das Belegbild.
- **Im Logbuch** steht, welcher Beleg geblieben ist. Offene Rückfragen zum gelöschten sind damit erledigt.

Der Weg ist derselbe wie beim [Löschen eines Entwurfs](ablaeufe.md#einen-entwurf-löschen).

### Einen Umsatz aufteilen

*Von der Tankstelle sind 15 € privat.* Passen mehrere Zahlungen, fragt Belegritter nach dem Tag. Nach dem Ja bucht er den Teil auf *Privatentnahmen allgemein*, der Rest bleibt offen und kann danach mit einem Beleg verknüpft werden. Eine Regel, die für die ganze Zahlung gälte, wendet er auf den Rest nicht an.

Er teilt nicht auf, wenn zur ganzen Zahlung schon ein Beleg passt, denn dann gehört der private Teil auf den Beleg. Auch wenn Lexware selbst etwas vorschlägt, hält er an: Das Fenster kennt dann nur *Annehmen* und *Ablehnen*.

Im Testkonto beobachtet (24.12.2026): Unter *Kategorie wählen* lässt sich der Betrag ändern. Danach steht am Umsatz „1 Zuordnung“ und „noch offen“ mit dem Rest. Ein Klick darauf zeigt *Weitere Zuordnung* und *Zuordnungen auflösen*. Auflösen wirkt sofort und ohne Rückfrage, der Umsatz steht danach wieder auf *Manuell zuordnen*.

### Eine Zuordnung lösen

*Lös die Zuordnung der Zahlung an die Tankstelle vom 14.12.* Belegritter sucht die Zahlung nach Name, Tag und Betrag und fragt nach, wenn mehrere passen. Er sieht in Lexware nach, was daran hängt, zeigt es und löst erst nach dem Ja, denn Lexware selbst fragt nicht. Hängt inzwischen etwas anderes daran, hält er an. Lexware löst immer alle Zuordnungen eines Umsatzes auf einmal.

Danach ordnet er diese Zahlung nicht mehr von allein zu, auch wenn Beleg oder Regel genau passen. Er schlägt es nur noch vor.

Im Testkonto beobachtet (25.12.2026): Unter der Maus wird aus „1 Zuordnung“ der Verweis „Mehr Details“. Das Fenster dahinter nennt jede Zuordnung mit Beleg oder Kategorie und Betrag. Nach dem Klick auf *Zuordnungen auflösen* schloss es sich nach ein bis zwei Sekunden, der Umsatz war wieder offen, und der Beleg stand in der Public API sofort wieder auf `open`. Das galt auch für zwei Belege und für eine Zahlung mit Skonto. Ist die Zuordnung festgeschrieben, fragt Lexware nach einem Storno. Das bricht Belegritter ab und sagt es dem Nutzer.

### Doppelte Umsätze ausblenden

*Der Umsatz ist doppelt, blende ihn aus.* Belegritter liest die Umsätze neu und sucht, was auf demselben Konto mit gleichem Tag, Betrag, Namen und Zweck mehrfach steht (`src/core/doubled.ts`). Nennt der Nutzer Name oder Betrag, darf der Zweck abweichen. Vor dem Ja zeigt er, welcher Umsatz bleibt und welcher verschwindet, bei mehreren alle auf einmal.

- **Es bleibt immer einer stehen,** am liebsten der, an dem schon etwas hängt. Ist der inzwischen weg, blendet er auch den anderen nicht aus.
- **Ob es eine Zahlung war oder zwei,** weiß nur der Nutzer. Zwei gleiche Zahlungen am selben Tag kommen vor, deshalb verweist die Frage auf den Kontoauszug.
- **Sind beide zugeordnet,** muss erst eine [Zuordnung gelöst](#eine-zuordnung-lösen) werden.
- **Private Zahlungen** blendet er nicht aus, sondern bucht sie als privat. Lexware rät dazu, „private Umsätze nicht einfach auszublenden, sondern klar als privat zu kategorisieren“ ([Hilfe](https://help.lexware.de/de-form/articles/548885-bankumsatze-ausblenden-und-einblenden)).
- **Was nur einmal dasteht,** blendet er aus, wenn der Nutzer es nennt und nach einer Warnung zustimmt.

*Blende den Umsatz vom Kistenwerk wieder ein* holt ihn zurück. Beim Lexware Geschäftskonto geht das Ausblenden nicht: „Bankumsätze deines Lexware Geschäftskontos kannst du nicht ausblenden.“ (ebenda)

### Bargeld ins Kassenbuch eintragen

*Den Beleg vom Baumarkt habe ich bar bezahlt.* Ebenso geht es, wenn ein Kunde seine Rechnung bar bezahlt. Belegritter sucht den offenen Beleg und trägt ihn nach dem Ja als Barzahlung ein, danach gilt er als bezahlt. *Ich habe 50 € privat in die Kasse gelegt* und *Ich habe 50 € privat aus der Kasse genommen* gehen ohne Beleg (`src/core/cash.ts`).

- **Vor dem Ja** nennt er den Tag und was danach in der Kasse ist. Steht am selben Tag schon derselbe Betrag im Kassenbuch, zeigt er den Eintrag, denn er könnte doppelt sein.
- **Der Tag:** Ohne Angabe gilt bei einem Einkauf das Datum des Belegs, sonst heute.
- **Reicht das Geld an einem Tag nicht,** trägt er nichts ein, auch wenn heute wieder genug da ist (`src/core/cash.ts`). Er sagt, an welchem Tag wie viel in der Kasse war, und fragt nach dem richtigen Tag oder der fehlenden Einnahme. Das gilt auch für Geld, das aus der Kasse auf die Bank ging.
- **Der Tag** ist ohne Angabe das Datum auf dem Beleg. Das steht dann dabei.
- **Nachlesen:** Auf *Was steht im Kassenbuch?* zeigt er die Einträge mit dem Stand nach jedem Tag.
- **Alles andere braucht einen Beleg,** denn an ihm hängen Kategorie und Steuer. Eine Barzahlung über einen Teil des Belegs trägt der Nutzer selbst ein.
- **Ein Kassenbuch eröffnen** tut er nie: „Das Kassenbuch kann danach nicht mehr gelöscht oder zurückgesetzt werden.“ ([Hilfe](https://help.lexware.de/de-form/articles/667580-das-kassenbuch-in-lexware-office)) Gibt es keines, sagt er das.

Im Testkonto beobachtet (26.12.2026): Einlage, Entnahme, ein bar bezahlter Einkauf und eine bar bezahlte Einnahme standen danach im Kassenbuch, und der Bestand stimmte (`npm run test:kasse`). Ein Konto ohne Kassenbuch haben wir nicht gesehen, der Knopf zum Eröffnen stammt aus der Hilfe.

### Tageseinnahmen buchen

*Heute hatte ich 231 € bar mit 7 % in der Kasse und 86 € mit Karte über SumUp.* Belegritter folgt der Anleitung von Lexware ([Hilfe: Kassentagesabschluss][tageskasse], `src/lexware/takings.ts`):

- **Bar:** ein Einnahmenbeleg `KASSE-JJJJ-MM-TT`, je Steuersatz eine Position. Danach trägt er ihn ins Kassenbuch ein, der Beleg ist damit bezahlt.
- **Karte:** ein eigener Beleg `KASSE-JJJJ-MM-TT-KARTE` auf den Namen des Kartenanbieters. Er bleibt offen, bis das Geld auf dem Konto ist: „Entscheidend ist also nicht der Zeitpunkt, an dem der Gast mit Karte zahlt, sondern der Tag des Geldeingangs auf deinem Konto.“ (ebenda) Die Auszahlung samt Gebühr ordnet der Nutzer mit *Ordne die Auszahlung zu* zu.
- **Trinkgeld für Mitarbeitende** steht ohne Steuer unter *Durchlaufende Posten*, bei Karte nur, wenn die Kasse es einzelnen Mitarbeitenden zuordnet. Trinkgeld für den Nutzer selbst gehört zu den Einnahmen. Gleich nach dem Tagesabschluss fragt Belegritter, ob es bar ausgezahlt ist, und trägt es nach dem Ja in einer Summe ins Kassenbuch ein, ebenfalls unter *Durchlaufende Posten* ([Hilfe](https://help.lexware.de/de-form/articles/601480-registrierkasse-kassentagesabschluss-buchen-inklusive-kartenzahlungen-und-trinkgeld)). Sonst stimmt der Kassenbestand nicht.
- **Der Steuersatz** muss genannt sein, er rät ihn nie. Kleinunternehmer nennen nur den Betrag, die Kategorie heißt dann *Einnahmen als Kleinunternehmer*.
- **Eine Rechnung, die jemand an der Kasse bezahlt hat,** gehört nicht dazu, sonst zählt sie doppelt. Ist eine offene Rechnung klein genug, nennt er sie vor dem Ja.
- **Je Tag gibt es einen Kassenbericht.** An der Nummer erkennt er, dass der Tag schon gebucht ist. Mehrere Kassen am selben Tag kann er noch nicht trennen.
- **Den Kassenbericht** hängt der Nutzer in Lexware an den Beleg.
- **Bleibt es auf halbem Weg stehen,** etwa weil Lexware das Kassenbuch gerade nicht öffnet, holt derselbe Satz nur den Rest nach.

Im Testkonto beobachtet (26.12.2026): Der bare Beleg mit 7 %, 19 % und Trinkgeld war danach bezahlt und stand im Kassenbuch, der Kartenbeleg blieb offen. Die Auszahlung des Trinkgelds nahm Lexware als Ausgabe unter *Durchlaufende Posten* ohne Umsatzsteuer an, der Bestand stimmte danach (`npm run test:kasse`).

[tageskasse]: https://help.lexware.de/de-form/articles/601480-registrierkasse-kassentagesabschluss-buchen-inklusive-kartenzahlungen-und-trinkgeld

### Kontakte anlegen und ändern

*Leg die Mühle Grünwald, Mühlweg 7, 54321 Turmau als neuen Kunden an.* *Die neue E-Mail-Adresse der Schmiede Amboss ist post@amboss.example.* Der Assistent füllt Name, E-Mail, Telefon und Anschrift in feste Felder, der Code prüft ihre Form (`src/core/contactFacts.ts`). Vor dem Ja steht da, was neu ist und was bisher dort stand.

- **Neu angelegt** wird nur, wenn es den Namen noch nicht gibt, auch nicht im Archiv. Mit *Herr*, *Frau* oder *Privatperson* entsteht eine Person, sonst eine Firma.
- **Was sich nicht ändert,** zeigt er dazu, etwa eine eigene Lieferadresse oder die E-Mail-Adresse der Ansprechperson.
- **Mehrere Angaben derselben Art,** zum Beispiel zwei geschäftliche Rufnummern, sperren die Änderung: „A contact cannot be updated via the API in case an item of the following list has more than one entry.“ ([Referenz](https://developers.lexware.io/docs/#contacts-endpoint-update-a-contact)) Dann sagt Belegritter, dass es nur in Lexware selbst geht.
- **Ohne Anschrift keine Rechnung:** Lexware lehnt Rechnungen und Angebote an einen Kontakt ohne Rechnungsadresse ab (gesehen, 26.12.2026). Belegritter merkt das vorher und fragt danach.
- **Umsatzsteuer-ID, Bankverbindung und Konditionen** trägt der Nutzer weiter in Lexware ein.

Im Testkonto beobachtet (26.12.2026): Bankkonto, GLN und Standardrabatt eines Kontakts kennt die Public API nicht. Nach einer Änderung über `PUT /v1/contacts/{id}` standen sie unverändert da. Eine alte `version` lehnt Lexware mit 406 ab, deshalb überschreibt Belegritter nie, was jemand gleichzeitig geändert hat.

### Doppelte Kontakte archivieren

*Räum die doppelten Kontakte weg.* Belegritter sucht Kontakte mit gleicher Umsatzsteuer-ID oder gleichem Namen, wobei Rechtsformen wie GmbH nicht zählen (`src/core/doubledContacts.ts`). Vor dem Ja zeigt er zu jedem Nummer, Ort und Zahl der Belege, höchstens zehn Gruppen auf einmal. *Archiviere den Kontakt Rabenpost* legt einen bestimmten ins Archiv, *Hol den Kontakt 70010 aus dem Archiv* bringt ihn zurück.

- **Es bleibt der Kontakt mit den meisten Belegen,** bei Gleichstand der mit der kleineren Nummer.
- **Einmal Kunde, einmal Lieferant** ist keine Dublette. Beide bleiben, denn sonst fehlte eine Rolle.
- **Personen** gelten nur als doppelt, wenn auch die Postleitzahl gleich ist oder bei beiden fehlt.
- **Sammelkontakte** bleiben immer.
- **Die Belege** bleiben an dem archivierten Kontakt. Zusammenführen kann Lexware Kontakte nicht: „Eine automatische Funktion zum Zusammenführen solcher doppelten Kontakte bietet Lexware Office aktuell nicht.“ ([Hilfe](https://help.lexware.de/de-form/articles/548285-doppelte-kunden-bzw-lieferanten-zusammenfuhren))
- **Löschen** bietet Belegritter nicht an, denn „Gelöschte Kontakte lassen sich nicht wiederherstellen“ ([Hilfe](https://help.lexware.de/de-form/articles/765577-wie-archiviere-reaktiviere-oder-losche-ich-kontakte-im-kontaktmanager)).

### Einen Beleg umbuchen

*Buch den Beleg von der Rabenpost auf Porto um.* Im Logbuch geht es auch über *Falsch gebucht?* am Eintrag. Belegritter findet den Beleg über Lieferant, Belegnummer, Betrag oder Tag und fragt nach, wenn mehrere passen. Vor dem Ja zeigt er alte und neue Kategorie; Beträge und Steuersätze bleiben gleich (`src/flow/rebook.ts`). Das Logbuch hält fest, welche eigene Buchung damit berichtigt ist. Hat sich der Beleg seit der Vorschau geändert, bucht er nichts.

Nicht umgebucht wird hier:

- **was schon bezahlt oder verknüpft ist.** Erst muss die [Zuordnung gelöst](#eine-zuordnung-lösen) werden.
- **was auf mehrere Kategorien aufgeteilt ist.** Welcher Teil gemeint ist, sagt ein Satz selten eindeutig.
- **was die Umsatzsteuer ändert,** etwa Privates oder Kategorien nach § 13b.
- **Umsätze ohne Beleg.** Dort die Zuordnung lösen und neu buchen.

### Gleichartige Abbuchungen zusammen buchen

*Buch alle Kontogebühren auf einmal.* Belegritter holt den heutigen Stand, sucht die offenen Abbuchungen, zu denen kein Beleg passt, und zeigt jede einzelne, höchstens 25 auf einmal. Ein Zeitraum im Satz zählt mit. Nach dem Ja bucht er eine nach der anderen, jede mit eigenem Eintrag im Logbuch und eigener Kontrolle in Lexware. Beim ersten Problem hört er auf und sagt, wie weit er kam. Die Sammelfunktion von Lexware benutzt er dafür nicht, denn so ist bei jeder Zahlung klar, ob es geklappt hat.

Das geht für dreierlei: Kontogebühren kommen auf *Nebenkosten des Geldverkehrs*, und was der Nutzer mit Namen als privat nennt, auf *Privatentnahmen allgemein*. Dazu kommen Steuern, siehe unten. Alles andere braucht einen Beleg. Wo Lexware selbst etwas vorschlägt, entscheidet der Nutzer dort.

Im Testkonto beobachtet (25.12.2026): Bei *Nebenkosten des Geldverkehrs* stellt das Fenster von sich aus 19 % Steuer ein, zur Wahl stehen 19 %, 7 % und *Keine*. Belegritter stellt *Keine* ein, weil kein Beleg mit Umsatzsteuer vorliegt.

**Steuern** (`src/core/withoutReceipt.ts`): *Die 412 € ans Finanzamt waren die Umsatzsteuer für November.* Belegritter kennt Umsatzsteuer-Vorauszahlung, Sondervorauszahlung, Umsatzsteuer vom Vorjahr, Gewerbesteuer, Kfz-Steuer und Einkommensteuer. Welche es ist, liest er im Verwendungszweck. Steht es dort nicht eindeutig, fragt er. Wer die Voranmeldung über Lexware abgibt, hat dort schon einen Beleg: „Sobald das Finanzamt den Betrag einzieht, ordne den Bankumsatz einfach wie gewohnt dem passenden USt-VA-Beleg zu.“ ([Hilfe](https://help.lexware.de/de-form/articles/548028-wie-mache-ich-meine-umsatzsteuer-voranmeldung-ust-va)) Daran erinnert er vor dem Ja. Erstattungen bucht er so nicht. Im Testkonto beobachtet am 26.12.2026 (`npm run test:steuern`): Alle sechs Kategorien stehen zur Wahl, keine rechnet mit Umsatzsteuer. Vier heißen im Fenster anders als in der Public API: *Umsatzsteuer-Vorauszahlungen 1/11* für die Sondervorauszahlung, *Umsatzsteuer Vorjahr*, *Kfz-Steuer* und für die Einkommensteuer *Privatsteuern*. Schlägt Lexware selbst eine Kategorie vor, steht dort der Name aus der Public API.

### Geld zwischen eigenen Konten umbuchen

*Buch die Umbuchungen zwischen meinen Konten.* Oder für eine einzelne: *Die 500 € sind aufs Rücklagenkonto gegangen.* Eine Umbuchung steht in Lexware zweimal, als Abgang und als Eingang. „Erst wenn beide Bankumsätze der Kategorie Geldtransit zugeordnet sind, ist der Geldtransit ausgeglichen.“ ([Hilfe](https://help.lexware.de/de-form/articles/548145-geldtransit-umbuchungen-zwischen-bankkonto-kreditkarte-paypal-und-kasse-buchen)) Belegritter bucht deshalb beide Seiten mit einem Ja, im Gespräch und bei den Umsätzen. Wie er sie erkennt, steht in [kontoumsaetze.md](kontoumsaetze.md#geldtransit).

- **Nennt der Nutzer den Betrag,** muss am Umsatz nichts von einer Umbuchung stehen. Passen mehrere, fragt Belegritter nach dem Tag.
- **Fehlt das andere Konto in Lexware,** bucht er nach dem Ja nur die eine Seite und sagt vorher, dass der Betrag dann auf dem Konto *Geldtransit* stehen bleibt.
- **Kasse:** *Ich habe 200 € abgehoben und in die Kasse gelegt.* Belegritter sieht im Kassenbuch nach. Steht der Betrag dort innerhalb von fünf Tagen schon als Geldtransit, bucht er nur den Umsatz auf der Bank. Sonst trägt er ihn mit dem Tag des Umsatzes ein. Die Kasse kommt zuerst: Reicht ihr Bestand für eine Einzahlung bei der Bank nicht, bleibt auch die Bank offen. Kommt bei der Bank bis zu 20 % weniger an, als aus der Kasse ging, gehört beides trotzdem zusammen: Er bucht den Umsatz und nennt den Fehlbetrag, damit der Nutzer ihn klärt.
- **Ohne Kasse im Satz** fragt er bei einer Abhebung nach, denn Geld für den Nutzer selbst ist eine Privatentnahme.
- Das Geld selbst überweist er nicht.
- Am 2026-12-25 im Testkonto erprobt, zwischen zwei Konten und mit der Kasse in beide Richtungen (`npm run test:umbuchung`). Eine echte Kreditkarte war nicht dabei.

### Zahlungen, die zurückgingen

*Die Schmiede Amboss hat doppelt bezahlt, ich habe es zurücküberwiesen.* Oder: *Die Lastschrift vom Gasthof ist geplatzt.* Belegritter sucht die Zahlung und ihre Rückzahlung, zeigt beide mit jedem Schritt und bucht nach einem Ja (`src/core/returned.ts`). Beide kommen auf *Durchlaufende Posten*, dort gleichen sie sich aus.

| Fall | Was er bucht | Quelle |
|---|---|---|
| **Doppelt bezahlt** | Die Zahlung, zu der kein Beleg gehört, und die Rückzahlung auf *Durchlaufende Posten*. Die richtige Zahlung bleibt unberührt. | [Hilfe](https://help.lexware.de/de-form/articles/548924-doppelzahlung-von-belegen) |
| **Zu viel bezahlt** | Den Beleg per *Teilabgleich*, er gilt damit als bezahlt. Mehrbetrag und Rückzahlung auf *Durchlaufende Posten*. | [Hilfe](https://help.lexware.de/de-form/articles/548917-teilabgleich-von-bankumsatzen-aufteilen-und-uberzahlungen-verbuchen) |
| **Rücklastschrift** | Die Zuordnung zum Beleg lösen, danach gilt er wieder als offen. Zahlung und Rücklastschrift auf *Durchlaufende Posten*, eine enthaltene Gebühr bis 25 € auf *Nebenkosten des Geldverkehrs*. | [Hilfe](https://help.lexware.de/de-form/articles/548566-rucklastschrift) |

- **So gehören zwei Umsätze zusammen:** dasselbe Konto, die Rückzahlung höchstens 90 Tage nach der Zahlung, und Name oder Belegnummer stehen an beiden. Steht an einer Rücklastschrift nur die Bank, muss der Betrag genau stimmen. Passen mehrere, fragt er nach Betrag oder Tag.
- **Die Rückzahlung fehlt noch:** Bei einer doppelten Zahlung bucht er schon die zweite. Bei einer zu hohen verknüpft er den Beleg und lässt den Mehrbetrag offen. Sagt der Nutzer denselben Satz später noch einmal, kommt der Rest dazu.
- **Der Nutzer behält den Mehrbetrag:** Das bucht er selbst in Lexware. *Sonstige Einnahmen* rechnet dort mit Umsatzsteuer, und welcher Satz gilt, weiß Belegritter nicht.
- **Eine Zahlung, an der schon ein Beleg hängt,** löst er nur bei einer Rücklastschrift. Sonst sagt er, was daran hängt, denn zu einer Rückzahlung kann auch eine Gutschrift gehören.
- **Mehrere Kategorien ohne Beleg** bucht er nicht, etwa *50 € Porto und 150 € Bürobedarf*. Dafür braucht es einen Beleg, und der trägt die Kategorien dann selbst. Nur ein privater Teil geht ohne ([Einen Umsatz aufteilen](#einen-umsatz-aufteilen)).
- Zurück überweist er nichts.
- Am 2026-12-25 im Testkonto erprobt, alle drei Fälle mit Rückzahlung (`npm run test:rueckzahlung`).

### Auszahlungen von Stripe, eBay und anderen aufschlüsseln

*Welche Rechnungen stecken in der Auszahlung von Stripe?* Anbieter zahlen viele Verkäufe auf einmal aus und behalten Gebühren und Erstattungen gleich ein. Auf dem Konto steht nur die Summe. Belegritter ordnet sie nach einem Ja allen Belegen zugleich zu (`src/core/payout.ts`), so wie es die [Hilfe](https://help.lexware.de/de-form/articles/548916-auszahlungen-von-zahlungsdienstleistern-verbuchen-stripe-ebay-etsy-mollie-amazon-etc) beschreibt.

1. Der Nutzer fügt die Abrechnung des Anbieters ins Gespräch ein oder nennt die Rechnungsnummern. Fehlt beides, zeigt Belegritter die offenen Rechnungen und fragt danach. Er rät nie, welche darin steckt.
2. In dem Text sucht er die Nummern der offenen Belege. Steht dort keine Nummer, genügen Kunde und Betrag, wenn es davon nur einen offenen Beleg gibt. Ein bestimmtes Dateiformat braucht er nicht.
3. Was zwischen Belegen und Auszahlung fehlt, ist die Gebühr. Ob darin Umsatzsteuer steckt, sagt der Nutzer mit *mit Steuer* oder *ohne Steuer*, denn das steht nur auf der Gebührenrechnung. Vor dem Ja zeigt er alle Belege und die Gebühr.

| Fall | Was der Nutzer tut |
|---|---|
| **Erstattung** | Sie steht in Lexware als Gutschrift oder Einnahmenminderung. Der Nutzer nennt ihre Nummer mit, Belegritter zieht sie ab. |
| **Gebührenrechnung mit *Reverse Charge*** | Die Hilfe verlangt dafür einen eigenen Ausgabenbeleg. Der Nutzer erfasst ihn und nennt seine Nummer mit. |
| **Die Belege ergeben zu wenig** | Belegritter bucht nichts und fragt nach den fehlenden Nummern. |
| **Es fehlen mehr als 30 %** | Belegritter bucht nichts. Die Grenze ist unsere Annahme: Dann fehlt eher eine Erstattung, oder eine Rechnung gehört nicht dazu. |

- **Hat der Anbieter in Lexware ein eigenes Konto,** etwa PayPal, stehen die Verkäufe dort schon einzeln. Die Auszahlung ist dann eine [Umbuchung](#geld-zwischen-eigenen-konten-umbuchen), und Belegritter sagt das.
- **Mehrere Auszahlungen desselben Anbieters:** Es entscheidet der genannte Betrag oder Tag, sonst die Summe der Belege. Passen dann noch mehrere, fragt er nach.
- **Datenschutz:** Für die Abrechnung braucht er kein Modell. Im Gespräch bleibt von einem langen Text nur der Anfang.
- **Schlägt Lexware für den Umsatz selbst etwas vor,** lehnt der Nutzer das dort zuerst ab.
- **Noch nicht erprobt:** die echte Abrechnung eines Anbieters und mehr als vier Belege auf einmal.
- Am 2026-12-25 im Testkonto erprobt: zwei Rechnungen mit Gebühr, und Rechnung, Gutschrift und Gebührenbeleg zusammen (`npm run test:auszahlung`).

### Unlesbare Belege selbst ansagen

*Der Zettel ist vom Fischhändler, 38,50 €, 18. Dezember.* Kann Belegritter einen Beleg nicht sicher lesen, darf der Nutzer Lieferant, Betrag, Tag und Steuersatz selbst nennen (`toldReceipt` in `src/core/decide.ts`). Die Datei bleibt auf dem Rechner. Vor dem Buchen steht dabei, dass die Angaben vom Nutzer stammen. Was Belegritter sicher gelesen hat, lässt sich so nicht überschreiben, und eine fremde Bankverbindung auf dem Beleg fällt weiter auf.

### Noch zu bezahlen

*Was muss ich noch bezahlen?* Belegritter liest zuerst die Umsätze und zeigt dann die offenen Belege mit Betrag und Frist: was zu überweisen ist, wo er unsicher ist und was abgebucht wird. Passt zu einem Beleg schon eine Abbuchung, nennt er sie, damit niemand zweimal zahlt. Belege, die noch nicht gebucht sind, fehlen in der Summe, und das sagt er dazu. Es ändert sich nichts, deshalb geht es auch bei *Nur ansehen*.

### Eigenbeleg schreiben

*Ich habe auf dem Markt für 18 € Eier gekauft, der Hof gibt keine Belege.* Belegritter fragt nach dem, was fehlt (Tag, Betrag, Empfänger, wofür, Grund), zeigt alles und bucht nach einem Ja (`src/core/ownReceipt.ts`, `src/lexware/ownReceipt.ts`).

- **Der Beleg** ist eine Ausgabe ohne Umsatzsteuer mit einer Nummer wie `EIGEN-2026-12-24`. Der Eigenbeleg hängt als PDF daran.
- **Bezahlt** ist er danach noch nicht. Belegritter fragt, woher das Geld kam, und trägt die Zahlung mit den üblichen Kommandos ein.
- **Doppelt** bucht er ihn nicht. Gibt es vom selben Tag schon einen Beleg über denselben Betrag, sagt er es vor dem Ja.
- **Nicht für** Privates und nicht für Geschäftsessen, dafür nimmt er nur die Rechnung.

### Fahrten mit dem privaten Auto

*Ich bin gestern 80 km zu einem Kunden gefahren.* Belegritter fragt nach dem, was für den Eigenbeleg noch fehlt (Strecke, Uhrzeit, Anlass), zeigt alles und bucht nach einem Ja (`src/core/trip.ts`, `src/lexware/trip.ts`).

- **Betrag:** „Dafür setzt du 0,30 € für jeden vollen gefahrenen Kilometer an.“ ([Hilfe][fahrt]) *40 km je Strecke* zählt er doppelt, sonst gilt die genannte Zahl für die ganze Fahrt.
- **Eigenbeleg:** Er schreibt ihn als PDF und hängt ihn an. Weiß der Nutzer die Uhrzeit nicht mehr, steht dort *nicht notiert*.
- **Zwei Belege:** eine Ausgabe in der Kategorie *Kosten betriebl. Nutzung Fahrzeuge im Privatvermögen* und eine Einnahme als *Privateinlagen*, beide ohne Steuer und privat bezahlt am Tag der Fahrt. So beschreibt es die Hilfe für die Einnahmenüberschussrechnung. „Als Bilanzierer reicht der Ausgabenbeleg.“ ([Hilfe][fahrt])
- **Wer eine Bilanz macht,** sagt *ohne Einlage*. Die Public API verrät die Art der Gewinnermittlung nicht. Steht GmbH, UG, AG, SE oder eG im Namen des Betriebs, lässt Belegritter die Einlage von sich aus weg.
- **Im Monatsüberblick** zählt die Einlage nicht als Einnahme. Belegritter erkennt sie an der Nummer, etwa `FAHRT-2026-12-24-E`.
- **Bleibt etwas auf halbem Weg stehen,** bietet er an, den Rest nachzuholen. Dieselbe Fahrt bucht er kein zweites Mal, andere Fahrten am selben Tag nennt er.
- **Das macht er nicht:** den täglichen Weg ins eigene Büro (kommt einmal im Jahr in den Jahresabschluss), Firmenwagen, andere Fahrzeuge und eigene Kilometersätze mit Fahrtenbuch.
- Am 2026-12-25 im Testkonto erprobt (`npm run test:fahrt`).

[fahrt]: https://help.lexware.de/de-form/articles/548663-fahrtkosten-mit-dem-privaten-fahrzeug-buchen

### Kontostand und Kasse vergleichen

*Stimmt mein Kontostand im November?* Belegritter liest je Bankkonto und für die Kasse, was am Monatsende in den Büchern steht, und rechnet dazu, was noch keinem Beleg zugeordnet ist (`src/core/balance.ts`, `src/lexware/balances.ts`). Heraus kommt der Betrag, der auf dem Kontoauszug stehen müsste. Er liest dabei nur und fragt deshalb nicht vorher.

- **Den echten Stand kennt nur der Nutzer.** Nennt er ihn, etwa *Da stehen 3.412,50 €*, sagt Belegritter, ob es passt, und sucht sonst den Grund.
- **Gründe, die er findet:** ein Umsatz, der zweimal dasteht, ein Umsatz kurz vor oder nach dem Stichtag und ein fehlender Anfangsbestand. Diese Ursachen nennt auch die [Hilfe][saldo].
- **Ohne Monat** gilt der letzte, bei *heute* der laufende bis heute.
- Die Salden stehen auf der Seite *Summen- und Saldenliste*. Die Hilfe schreibt: „Die neue Version ist bereits für einige Kund:innen verfügbar und wird schrittweise für alle freigeschaltet.“ ([Hilfe][saldo]) Hat ein Konto noch die frühere Kontenübersicht, sagt Belegritter das und hält an.
- Beobachtet am 2026-12-25 im Testkonto (`npm run test:kontostand`): Der Saldo eines Bankkontos ist auf den Cent die Summe der zugeordneten Umsätze, der Saldo der Kasse die Summe des Kassenbuchs.

[saldo]: https://help.lexware.de/de-form/articles/548658-bank-und-kassensaldo-monatlich-mit-kontoauszug-und-kassenbuch-abgleichen

### Abschlagsrechnung und Schlussrechnung

*Stell der Burg Zinne einen Abschlag über 2.000 €* und am Ende *Schreib die Schlussrechnung für die Burg Zinne* (`src/core/downPayment.ts`, `src/lexware/downPayment.ts`). Beides wird nach einem Ja ein Entwurf ([Ablauf](ablaeufe.md#abschlag-und-schlussrechnung)). Verschickt wird er auf ein eigenes Kommando.

- **Am Angebot:** Gibt es für den Kunden ein offenes Angebot oder einen Auftrag, hängt Belegritter den Abschlag daran, denn dann „verknüpft Lexware Office die Belege automatisch miteinander“ ([Hilfe][abschlag]). Bei mehreren fragt er nach der Nummer. Mit *ohne Angebot* oder ohne passendes Angebot schreibt er ihn frei.
- **Betrag:** in Euro oder als Prozentsatz vom Angebot, netto oder brutto. Ohne Angabe gilt, womit das Angebot rechnet. Vor dem Ja stehen Netto, Umsatzsteuer und Brutto da.
- **Schlussrechnung:** Belegritter rechnet vor, was nach Abzug bleibt, und vergleicht das im Formular. Kommt Lexware auf einen anderen Betrag, speichert er nichts.
- **Unbezahlte Abschläge** nennt er und hält an, denn: „Du musst die Abschlagsrechnung im System zuvor als Vollständig Bezahlt markiert haben.“ ([Hilfe][schluss])
- **Aus einem Angebot mit Abschlag** macht er keine gewöhnliche Rechnung. Darin fehlte der Abzug.
- **Nicht dabei:** mehrere Steuersätze in einem Angebot, Kunden im Ausland, Währungen außer Euro und die Schlussrechnung ohne Angebot.

[abschlag]: https://help.lexware.de/de-form/articles/661413-abschlagsrechnungen-in-lexware-office-erstellen
[schluss]: https://help.lexware.de/de-form/articles/661465-eine-schlussrechnung-in-lexware-office-erstellen-und-abschlage-verrechnen

### Eine fehlerhafte E-Rechnung reklamieren

*Reklamiere die E-Rechnung von Turmfunk.* Belegritter zeigt nach einem Blick in die Belegprüfung von Lexware die E-Mail an den Lieferanten und verschickt sie nach einem Ja ([Ablauf](ablaeufe.md#fehlerhafte-e-rechnung-reklamieren), `src/core/complaint.ts`, `src/lexware/complaint.ts`).

- **Ob die Rechnung fehlerhaft ist,** entscheidet Lexware. Ohne den Hinweis *Fehlerhafte E-Rechnung* gibt es dort nichts zu reklamieren, und Belegritter sagt das. Falsche Preise oder Leistungen prüft Lexware nicht ([Hilfe](https://help.lexware.de/de-form/articles/547974-eingehende-e-rechnung-fehlerhaft-so-forderst-du-eine-korrektur-beim-rechnungsersteller-an)).
- **Text und Anhang** kommen von Lexware: eine Bitte um Korrektur, dazu der Prüfbericht und der Beleg.
- **Ohne E-Mail-Adresse** am Lieferanten verschickt er nichts und gibt dem Nutzer den Text zum Selbstverschicken.
- **Von sich aus:** Fehlt in den Daten einer E-Rechnung der Name des Empfängers, fragt Belegritter vor dem Buchen nach. Andere Fehler erkennt er nicht selbst, die Public API meldet sie nicht.
- **Nicht dabei:** die korrigierte Rechnung annehmen. Lexware fragt dafür in der Belegerfassung, ob sie die alte ersetzt, deshalb lädt der Nutzer sie dort hoch.

### Serienrechnung einrichten

*Rechne die Wartung bei der Burg Zinne jeden Monat ab.* Belegritter macht aus einer fertigen Rechnung an diesen Kunden nach einem Ja eine Serienvorlage ([Ablauf](ablaeufe.md#serienrechnung), `src/core/series.ts`, `src/lexware/series.ts`). Gibt es noch keine Rechnung, schreibt der Nutzer zuerst eine.

- **Nur Entwürfe:** Lexware kann jede Rechnung der Serie von allein abschließen und verschicken, und das ist im Formular voreingestellt. Belegritter stellt immer auf Entwürfe um und liest es nach dem Speichern nach.
- **Rhythmus:** wöchentlich, alle zwei Wochen, monatlich, vierteljährlich, halbjährlich oder jährlich. Ohne Tag gilt der nächste Monatserste. Ein Ende mit ganzem Datum ist möglich, etwa *bis zum 31.12.2027*.
- **E-Rechnung:** Fehlen Lexware dafür Angaben, nennt Belegritter sie. Ohne E-Rechnung speichert er nur nach einem zweiten Ja.
- **Doppelt:** Läuft für den Kunden schon eine Serie über denselben Betrag, legt er keine zweite an.
- **Nicht dabei:** eine laufende Serie ändern oder beenden. Das geht in Lexware bei den Belegen unter *Serienvorlagen*.
- Serienrechnungen gibt es „ab der Version Lexware Office XL“ ([Hilfe](https://help.lexware.de/de-form/articles/548128-erklarvideo-eine-serienrechnung-erstellen-und-versenden)).

### Bestellnummer des Kunden

Nennt der Nutzer eine Bestellnummer, kommt sie in die Einleitung der Rechnung. Die Public API hat kein Feld dafür. Für E-Rechnungen führt Lexware ein eigenes, das „oberhalb der Layoutauswahl“ in der Vorschau steht und nach BT-13 übertragen wird ([Hilfe](https://help.lexware.de/de-form/articles/547920)). Im Testkonto erscheint es am 2026-12-27 nicht, solange Angaben für eine E-Rechnung fehlen und der Weg über *Weiter ohne E-Rechnung* führt. Offen ist, wie es bei einer vollständigen E-Rechnung aussieht; bis dahin füllt es der Nutzer selbst aus.

### Einen Beleg als privat bezahlt erfassen

*Den Beleg vom Baumarkt habe ich privat bezahlt.* Belegritter sucht den gebuchten, noch offenen Beleg, zeigt ihn und erfasst nach einem Ja die Zahlung am Tag des Belegs ([Ablauf](ablaeufe.md#beleg-als-privat-bezahlt-erfassen)). Passt ein Umsatz auf dem Geschäftskonto dazu, weist er darauf hin, denn dann war es vielleicht doch keine private Zahlung. Das geht bisher nur mit Ausgaben.

*Den Beleg vom Baumarkt habe ich doch nicht privat bezahlt.* Belegritter sucht die private Zahlung, zeigt sie und nimmt sie nach einem Ja zurück ([Ablauf](ablaeufe.md#private-zahlung-zurücknehmen)). Der Beleg ist dann wieder offen und lässt sich mit der richtigen Abbuchung verknüpfen.

Umgekehrt genauso: Soll er eine Abbuchung ohne Beleg buchen und gilt ein Beleg über denselben Betrag schon als privat bezahlt, warnt er vor dem Ja. Sonst stünde die Ausgabe zweimal in den Büchern ([Hilfe: Doppelte Buchungen](https://help.lexware.de/de-form/articles/548827-doppelte-buchungen)). In der Public API steht eine private Zahlung als `manualPayment` unter `paymentItems` (im Testkonto gesehen am 26.12.2026).

**GmbH, UG, AG und KG:** Bei einer Kapitalgesellschaft ist „die Kategorie „Privat" nicht verfügbar“ ([Hilfe](https://help.lexware.de/de-form/articles/548942-wie-kategorisiere-ich-einen-bankumsatz-als-privat)), Entnahmen und Einlagen laufen dort über ein Verrechnungskonto der Gesellschafter ([Hilfe](https://help.lexware.de/de-form/articles/548407-wie-erfasse-ich-entnahmen-und-einlagen-bei-kapitalgesellschaften)). Belegritter erkennt die Rechtsform am Namen des Betriebs (`src/core/legalForm.ts`), schlägt dann nichts Privates vor und sagt, warum. Einen Beleg als privat bezahlt erfassen geht weiterhin.

### Die BWA holen

*Gib mir die BWA für das dritte Quartal.* Belegritter (`src/lexware/bwa.ts`, `src/flow/saveBwa.ts`) wählt in Lexware den Zeitraum, legt das PDF in den Ordner `auswertungen` und nennt Einnahmen, Ausgaben und Ergebnis daraus. Er liest in der Datei nach, ob sie den gewünschten Zeitraum zeigt. Warten noch Belege aufs Buchen, sagt er dazu, dass sie fehlen können. Das geht auch bei *Nur ansehen*, denn es ändert nichts.

Im Testkonto beobachtet (25.12.2026): Zur Wahl stehen einzelne Monate und Quartale. Daneben zeigt die BWA immer das Jahr bis dahin. Ein ganzes Jahr holt Belegritter deshalb über den Dezember. Der Knopf *Download* öffnet das PDF in einem neuen Tab; Belegritter lässt den Browser dieselbe Datei stattdessen speichern.

### Regelmäßige Ausgabe einrichten

*Die Büromiete an die Hausverwaltung Zinne über 850 € kommt jeden Monat am 1., leg das fest an.* Belegritter füllt die Maske in Lexware probeweise aus, ohne zu speichern (`src/lexware/standingDraft.ts`), und zeigt, welchen Kontakt, welche Kategorie und welche Steuer Lexware daraus macht. Passen mehrere Kontakte oder Kategorien, fragt er nach. Gibt es schon einen Dauerbeleg mit gleichem Namen für denselben Lieferanten, legt er keinen an.

Nach dem Ja speichert er einen **Entwurf** und sieht in der Liste nach. Aktivieren muss ihn der Nutzer selbst, denn erst dann bucht Lexware regelmäßig. Der erste Tag liegt immer in der Zukunft: „Wenn du ein Startdatum wählst, das in der Vergangenheit liegt, erstellt Lexware Office alle vergangenen Buchungen automatisch, sobald du den Dauerbeleg aktivierst.“ ([Hilfe][dauer]) Liegt der erste Tag beim Ja nicht mehr in der Zukunft, legt Belegritter nichts an. Das Vertragsdokument hängt der Nutzer in Lexware an.

Im Testkonto beobachtet (25.12.2026): Zur Wahl stehen 7 Tage, 14 Tage, monatlich, vierteljährlich, halbjährlich und jährlich. Die Kategorie sucht Lexware auch in Stichwörtern, „Büromiete“ führt zu *Miete (unbewegliche Wirtschaftsgüter)*. Im Feld *Lieferant* steht zuoberst das Angebot, den Namen als neuen Lieferanten zu speichern; Belegritter nimmt nur vorhandene Kontakte.

### Neue Umsätze von der Bank abrufen

*Hol die neuesten Umsätze von der Bank* oder der Knopf *Neue von der Bank holen* unter *Umsätze*. Nach dem Ja drückt Belegritter in Lexware *Aktualisieren*, für die Konten, die dort ausgewählt sind (`src/lexware/bankSync.ts`, Schritt für Schritt in [ablaeufe.md](ablaeufe.md#umsätze-bei-der-bank-abrufen)). Danach zeigt Lexware „wie viele neue Bankumsätze pro Konto abgerufen wurden“ ([Hilfe][abruf]), und Belegritter liest die Umsätze neu. Zugangsdaten und TAN gibt der Nutzer selbst im Lexware-Fenster ein ([Hilfe][tan]). „PayPal-Konten aktualisieren sich automatisch.“ Auch einige Banken senden von selbst, dort ist der Klick „weder erforderlich noch möglich“ ([Hilfe][abruf]).

Im Testkonto ist keine Bank verbunden. Getestet ist der Abruf deshalb an einer nachgebauten Seite (`test/bankSync.test.ts`). An einer echten Bank ist er noch nicht gelaufen.

### Umsatzsteuer-Voranmeldung

Lexware Office übermittelt sie selbst: „Für die Umsatzsteuervoranmeldung brauchst du die Buchhaltung, und die gibt es ab Version L.“ ([Funktionsseite][ustva])

**Das Übermitteln lässt sich nicht einfach zurücknehmen:** „damit werden auch alle Buchungen für den ausgewählten Meldezeitraum festgeschrieben“ ([Hilfe][ustva-korrektur]). Eine Korrektur ist möglich, indem man „den betroffenen Zeitraum einfach nochmal übermitteln“ lässt ([Hilfe][ustva-korrektur]). Daraus folgt für Belegritter:

1. Der Nutzen liegt im Prüfen davor: ungeprüfte Belege, Umsätze ohne Beleg, Ausreißer und fehlende Belege des Zeitraums.
2. Danach zeigt er die Zahlen und wartet auf ein ausdrückliches Ja. Diese Freigabe gilt für genau einen Zeitraum und lässt sich nicht als Regel dauerhaft erteilen.
3. Wer die Meldung dem Steuerberater überlässt, sieht die Aktion gar nicht erst.

**So läuft es heute:** Für einen abgelaufenen Monat oder ein Quartal nennt Belegritter alles Offene und schätzt die Umsatzsteuer aus Einnahmen und Ausgaben nach Belegdatum. Er sagt dazu, dass Lexware auf andere Zahlen kommt, wenn der Tag der Zahlung zählt oder Belege aus dem Ausland dabei sind. Das liest nur und geht auch bei *Nur ansehen*. Übermitteln kann er nicht, das macht der Nutzer in Lexware.

Im Testkonto wird nie etwas an ein Finanzamt übermittelt.

## Hinweise zur API aus diesen Projekten

Von uns noch nicht nachgestellt:

- „Ein Beleg ohne Statusangabe wird von Lexware **sofort gebucht**“ ([lexware-office-axi][axi]). Belegritter setzt den Status deshalb immer ausdrücklich.
- „Ein bestehender Entwurf lässt sich per API **nicht festschreiben**“ ([lexware-office-axi][axi-entwurf]). Das Festschreiben einer entworfenen Rechnung liefe also über die Weboberfläche.
- Beim Ändern eines Belegs „immer das `files`-Feld mitschicken“, sonst gehen Dateien verloren ([lexware-belege][belege]).

## Für unsere Tests

- **Fremde Testdaten** mit Herkunft und Lizenz: [`testdaten/fremd/QUELLEN.md`](../testdaten/fremd/QUELLEN.md).
- **[XRechnung-Testsuite][xrechnung]** der Koordinierungsstelle für IT-Standards und **[ZUGFeRD-Corpus][corpus]** (beide Apache-2.0): Beispielrechnungen in beiden Formaten. Eine Auswahl liegt in `testdaten/fremd/e-rechnung` und ist die Testgrundlage für E-Rechnungen.
- **[lexware-office-api-mock][mock]** (MIT): ein nachgebauter Lexware-Server, der Daten behält. Damit liefen Tests in CI ohne Konto. Braucht `express`; noch nicht installiert.

[check]: https://github.com/corvek-solutions/lexware-office-skills/blob/d11eb4e8ff3bbf80b94fa7ae059862fcf4e3125a/skills/lexware-check/SKILL.md?plain=1#L21
[belege]: https://github.com/corvek-solutions/lexware-office-skills/blob/d11eb4e8ff3bbf80b94fa7ae059862fcf4e3125a/skills/lexware-belege/SKILL.md
[bs]: https://github.com/neubauerwilli/buchhaltungs-skill/blob/49fe901af51933ffd42a62a951b5ca382b241c6b/README.md?plain=1#L22
[monat]: https://github.com/neubauerwilli/buchhaltungs-skill/blob/49fe901af51933ffd42a62a951b5ca382b241c6b/skills/monats-ueberblick/SKILL.md
[ruecklage]: https://github.com/neubauerwilli/buchhaltungs-skill/blob/49fe901af51933ffd42a62a951b5ca382b241c6b/skills/ruecklagen-skill/SKILL.md
[haben]: https://github.com/Speicherstadt/haben/blob/7bf7a38614a2f1c1286c76e84059a322254d1039/README.md?plain=1#L69
[ohne-beleg]: https://github.com/Speicherstadt/haben/blob/7bf7a38614a2f1c1286c76e84059a322254d1039/docs/lexoffice.md?plain=1#L63
[mappe]: https://github.com/heburger/lexware-scrape-to-euer-tax-report/blob/c72f02ac33209e5ceb2eaf1047d14cd26905f38b/README.md?plain=1#L11
[axi]: https://github.com/jan-nikolov/lexware-office-axi/blob/86bff9e6745701f3ee7f2afbf204bd8c846be4a2/README.md?plain=1#L118
[axi-entwurf]: https://github.com/jan-nikolov/lexware-office-axi/blob/86bff9e6745701f3ee7f2afbf204bd8c846be4a2/README.md?plain=1#L117
[mock]: https://github.com/alexander-zierhut/lexware-office-api-mock/tree/04a4136e6fed6f0c3919791fb010fb6e509cfe02
[xrechnung]: https://github.com/itplr-kosit/xrechnung-testsuite
[corpus]: https://github.com/ZUGFeRD/corpus
[ustva]: https://www.lexware.de/funktionen/umsatzsteuervoranmeldung/
[ustva-korrektur]: https://help.lexware.de/de-form/articles/548020-wie-berichtige-ich-meine-umsatzsteuervoranmeldung
[teilen]: https://help.lexware.de/de-form/articles/548209-wie-teile-ich-eine-buchung-auf-wie-erfasse-ich-eine-splittbuchung
[sammel]: https://help.lexware.de/de-form/articles/547924-mehrfachauswahl-zur-sammelbearbeitung-von-bankumsatzen
[tan]: https://help.lexware.de/de-form/articles/548921-tan-abfragen-und-tan-verfahren-in-lexware-office
[abruf]: https://help.lexware.de/de-form/articles/548894-bankkonto-aktualisieren-neue-umsatze-und-kontostande-abrufen
[angebot]: https://help.lexware.de/de-form/articles/616609-ein-neues-angebot-fur-kunden-in-lexware-office-erstellen
[exporte]: https://help.lexware.de/de-form/articles/548298-weitere-exporte-listen-belege-und-konten-aus-lexware-office-exportieren
[bwa]: https://help.lexware.de/de-form/articles/548110-das-optimierte-planungstool-plane-deine-ausgaben-und-einnahmen
[dauer]: https://help.lexware.de/de-form/articles/640727-regelmassige-buchungen-so-legst-du-dauerbelege-an
[datev-datei]: https://help.lexware.de/de-form/articles/548755-manuelle-exporte-fur-den-datentransfer-an-die-steuerkanzlei
[datev-alt]: https://help.lexware.de/de-form/articles/929806-belege-und-buchungen-aus-alteren-jahren-an-deine-steuerkanzlei-ubergeben
[datev-dienst]: https://help.lexware.de/de-form/articles/601347-wie-nutze-ich-den-datev-buchungsdatenservice
[fest]: https://help.lexware.de/de-form/articles/548165-festschreibung-richtig-gemacht
[datev-vor]: https://help.lexware.de/de-form/articles/548841-bankkontenzuordnung-falsche-sachkontonummer-im-export-beheben
[datev-wahl]: https://help.lexware.de/de-form/articles/548435-welchen-export-brauche-ich-den-richtigen-export-fur-deine-steuerkanzlei-finden
[datev-fehlt]: https://help.lexware.de/de-form/articles/548692-belege-fehlen-im-export-oder-wurden-nicht-ubertragen-ursachen-und-losungen
