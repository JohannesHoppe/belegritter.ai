# Abläufe in der Weboberfläche von Lexware

Stand: 2026-12-25. Für jede Aktion, die Belegritter in der Weboberfläche ausführt: was er drückt, was dann geschieht und woran er erkennt, dass es geklappt hat. `npm run test:oberflaeche` geht diese Wege im Testkonto bis vor den letzten Klick und meldet, wenn Lexware etwas geändert hat.

**Woher das stammt.** *Gesehen* heißt: im Testkonto beobachtet. *Gelesen* heißt: Es geht aus der Weboberfläche hervor, die Lexware an den Browser ausliefert, wir haben es aber noch nicht an einem Konto gesehen. Belege buchen, Rechnungen, Angebote und Mahnungen laufen über die [Public API](lexware-public-api.md) und stehen deshalb nicht hier.

**Was für alle gilt**

- Vor jedem ändernden Klick steht ein Eintrag im Logbuch. Deshalb kommt `npm run test:oberflaeche` mit einem Logbuch aus, das keinen Eintrag annimmt.
- Als Beleg für den Erfolg zählt nie eine Meldung und nie, dass sich ein Fenster schließt. Lexware kann „erfolgreich“ melden, obwohl die Buchung scheitert (gelesen). Belegritter liest immer zurück.
- Ob das Fenster zum richtigen Betrieb gehört, liest er auf dem Dashboard. In breiten Fenstern steht hinter dem Betrieb der Name des Nutzers, der zählt nicht mit.

## Umsätze

| Aktion | Weg | Bestätigung | Stand |
|---|---|---|---|
| **Liste lesen** | *Finanzen, Umsätze*, Seite für Seite | Zahl der gelesenen Zeilen gleich dem Zähler unten | gesehen |
| **Beleg zuordnen** | *Manuell zuordnen*, Reiter *Beleg wählen*, Belegnummer suchen, ankreuzen, *Zuordnen* | Beleg gilt in der Public API als bezahlt | gesehen |
| **Teilabgleich bei zu hoher Zahlung** | wie oben. *Zuordnen* fragt „Differenz festgestellt“, dort *Teilabgleich* wählen, noch einmal *Zuordnen* | Beleg in der Public API `paid`, am Umsatz „noch offen“ mit dem Rest | gesehen am 25.12.2026 |
| **Teilzahlung** | wie *Beleg zuordnen*, gezahlt wurde weniger. *Zuordnen* fragt „Differenz festgestellt“, dort *Teilabgleich* wählen, noch einmal *Zuordnen* | Beleg in der Public API weiter `open`, `openAmount` ist um die Zahlung kleiner, unter `paymentItems` steht `partPaymentFinancialTransaction`. Der Umsatz gilt als zugeordnet | gesehen am 26.12.2026. Der Hinweistext in Lexware sagt, der Beleg werde als ausgeglichen markiert, das trifft hier nicht zu |
| **Sammelauszahlung** | wie *Beleg zuordnen*, mit mehreren Rechnungen, Gutschriften und Gebührenbelegen, eine Rechnung zuerst. Bleibt eine Gebühr, fragt *Zuordnen* „Differenz festgestellt“, dort *Gebühr des Zahlungsverkehrs* mit oder ohne Steuer wählen, noch einmal *Zuordnen* | Rechnungen in der Public API `paid`, Gutschriften `paidoff`. Geht alles auf, steht im Fenster „Noch offen: 0,00 €“, wegen eines Rundungsfehlers manchmal „Zu viel erhalten: 0,00 €“ | gesehen am 25.12.2026 |
| **Mit Mahngebühr** | wie oben, der Kunde zahlte mehr. *Zuordnen* fragt „Differenz festgestellt“, dort *Mahngebühr* wählen, noch einmal *Zuordnen* | wie oben, unter `paymentItems` steht die Gebühr als `dunningCosts` | gesehen am 25.12.2026 |
| **Mit Skonto** | wie oben. *Zuordnen* fragt „Differenz festgestellt“, dort Skonto wählen, noch einmal *Zuordnen*. Kennt Lexware nur eine Möglichkeit, bucht schon der erste Klick (gelesen) | wie oben | gesehen, außer dem Sonderfall |
| **Ohne Beleg** | *Manuell zuordnen*, Reiter *Kategorie wählen*, Kategorie suchen, Steuer *Keine*, *Zuordnen* | Zeile zeigt eine Zuordnung oder den richtigen Rest | gesehen |
| **Vorschlag annehmen** | Zeile öffnen, Inhalt vergleichen, *Annehmen* | wie beim Zuordnen | gesehen |
| **Zuordnung lösen** | *Mehr Details*, *Zuordnungen auflösen*, ohne Rückfrage | Zeile ist wieder offen | gesehen |
| **Umsatz ausblenden** | Reiter *Umsätze zuordnen*, ankreuzen, Pfeil neben *Kategorisieren*, *Ausblenden*, Notiz, *Ausblenden*. Einen Vorschlag von Lexware vorher *Ablehnen* | steht unter *Alle Umsätze* mit dem Filter *Ausgeblendete Umsätze* | gesehen am 26.12.2026 |
| **Wieder einblenden** | dort den Umsatz anklicken, *Einblenden* | steht wieder in der gewöhnlichen Liste | gesehen am 26.12.2026 |
| **Aus Datei einlesen** | *Bank*, Konto, *Umsätze importieren*, Datei, *weiter*, Spalten prüfen, *Umsätze importieren* | die neuen Zeilen stehen in der Liste | gesehen |

Was dazwischenkommen kann (gelesen):

- Umsätze über 0,00 € lassen sich nur ausblenden. Sie zählen nicht mit.
- Nach dem Einlesen macht Lexware seine Vorschläge nach und nach, und nach dem Einblenden manchmal noch einmal. Der Umsatz wechselt dann in den Reiter *Vorschläge prüfen*, und dort gibt es kein *Ausblenden* (gesehen am 26.12.2026).
- Beim Wechsel des Reiters oder Filters stehen kurz noch die Zeilen von vorher da. Belegritter liest erst, wenn nur noch passende zu sehen sind.
- Mit einem Lexware Geschäftskonto steht über den Umsätzen eine zweite Tabelle mit vorgemerkten. Belegritter liest nur die untere.
- Nach dem Annehmen eines Vorschlags für eine Kategorie fragt Lexware manchmal, ob es solche Umsätze künftig von selbst verbuchen soll. Jeder Weg aus diesem Fenster nimmt den einen Vorschlag an, auch das Schließen. Belegritter schließt es und schaltet die Automatik nicht ein.
- Das Feld für die Kategorie heißt je nach Konto *Konto* oder *Kategorie*. Unter *Konto* zeigt Lexware höchstens drei Treffer.

## Umsätze bei der Bank abrufen

Diesen Weg kennen wir bis auf den ersten und letzten Fall unten nur gelesen, denn im Testkonto ist keine Bank angebunden (`src/lexware/bankSync.ts`).

1. *Finanzen, Umsätze*, *Aktualisieren*. Es öffnet sich „Konten-Aktualisierung“ mit den Konten und ihren Häkchen. Belegritter ändert daran nichts.
2. *Aktualisieren* im Fenster beginnt den Abruf, ein Konto nach dem anderen.
3. Je nach Bank fragt Lexware nach Zugangsdaten, Sicherheitsmedium, TAN oder Bestätigung, oder es führt auf die Seite der Bank. **Das erledigt immer der Nutzer.** Belegritter wartet und liest nichts davon. Gibt er in der App seiner Bank frei, muss er danach in Lexware noch *Bestätigung erfolgt* drücken, denn von selbst merkt die Seite die Freigabe nicht. Darauf weist Belegritter hin.
4. „Neue Umsätze werden abgerufen.“ Hier lässt sich das Fenster nicht schließen, und Lexware setzt keine Höchstdauer. Belegritter wartet höchstens 15 Minuten.
5. „Die Konten-Aktualisierung ist abgeschlossen.“ Darunter steht je Konto eine Zeile mit der Zahl neuer Umsätze oder einem Fehler. Nur diese Zeilen zählen: Scheitert ein einziges Konto, steht darüber „Es wurden keine Konten synchronisiert.“, auch wenn andere geklappt haben. Übersprungene Konten fehlen.

Danach liest Belegritter die Umsätze neu. Er beginnt nicht, wenn kein Konto angebunden ist (gesehen: „Alles auf den neuesten Stand bringen?“ statt der Auswahl), wenn keines ausgewählt ist oder schon ein Abruf läuft. Springt Lexware mittendrin zur Auswahl zurück oder zeigt es kein Ergebnis, ist der Ausgang *unklar*.

## Überweisung vorbereiten

Gesehen am 2026-12-25 im Testkonto, an dem keine Bank angebunden ist (`src/lexware/prepareTransfer.ts`).

1. Beleg öffnen, im Kasten *Belegstatus* auf *Überweisung vorbereiten*. Es öffnet sich eine Maske mit Empfänger, IBAN, Verwendungszweck und Betrag. Lexware füllt einen Teil selbst vor, auch noch nach dem Öffnen.
2. Belegritter trägt ein, was der Nutzer bestätigt hat oder seine Regel verlangt, und liest alle vier Felder zurück. Zeigt Lexware eine Gefahrenabwehr-Warnung zur IBAN, hält er an (gelesen).
3. *Überweisung speichern*. Danach erklärt Lexware den Ablauf, oder die Maske schließt sich.
4. Belegritter öffnet den Beleg neu. Im Kasten *Überweisungen* müssen „vorbereitet“, der Verwendungszweck und der Betrag stehen. Die IBAN zeigt Lexware dort nicht.

- *Jetzt übermitteln* steht direkt daneben und geht an die Bank. Belegritter drückt es nie.
- Hat Lexware zu dem Beleg schon eine passende Abbuchung gefunden, steht dort *Zuordnungsvorschlag*, und der Knopf fehlt. Das kann auch erst kurz nach dem Öffnen geschehen. Belegritter bereitet dann nichts vor, denn der Beleg ist wahrscheinlich bezahlt.
- Der Beleg gilt weiter als offen. Bezahlt ist er erst, wenn der Umsatz auf dem Konto dazu passt.
- Je Beleg entsteht höchstens eine Überweisung. Hängt am Beleg schon eine, oder blieb der letzte Versuch unklar, bereitet er keine zweite vor.
- Vorbereitete Überweisungen liegen unter *Finanzen, Überweisungen, Vorbereitet*, „bis du den Zahlungsauftrag aktiv an deine Bank übermittelst“ ([Lexware-Hilfe](https://help.lexware.de/de-form/articles/548880-vorbereitete-uberweisungen-ausfuhren)). Ohne angebundene Bank lassen sie sich dort nicht ansehen (gelesen).

## Rechnung, Angebot oder Gutschrift verschicken

Am 2026-12-25 im Testkonto gesehen (`src/lexware/sendSales.ts`), mit einer einzigen Rechnung an die eigene Adresse des Testkontos. Danach stand am Beleg „versendet am 25.12.2026“. Bei Entwürfen, Angeboten und Gutschriften ist der Weg bis vor den letzten Klick gesehen, „erneut versendet am“ nur im Quelltext der Seite gelesen.

1. Beleg öffnen und auf das Briefsymbol klicken. Bei einem Entwurf fragt Lexware nach. *Abschließen & senden* öffnet dort nur das nächste Fenster, der Beleg bleibt bis zum Senden ein Entwurf. Das Häkchen *Als Entwurf senden* bleibt leer.
2. Das Fenster *E-Mail Versand* ist mit Empfänger, Betreff, Nachricht, Grußformel, Signatur und Anhang ausgefüllt. Belegritter liest alles, schließt es mit *Abbrechen* und zeigt es dem Nutzer.
3. Nach dem Ja öffnet er es neu. Weicht etwas vom Gezeigten ab, hat sich der Beleg geändert oder ging er inzwischen schon hinaus, hält er an.
4. *Senden*, bei einem Entwurf *Abschließen & senden*.
5. Belegritter öffnet den Beleg neu. Lexware führt dort jede E-Mail in einer eigenen Zeile auf: „versendet am“, danach „erneut versendet am“. Steht keine Zeile mehr da als vorher, ist der Ausgang *unklar*.

- **Mahnung:** Das Fenster öffnet sich ohne Nachfrage, der Knopf darin heißt trotzdem *Abschließen & senden*. Gesehen am 25.12.2026 bis vor diesen Klick. Ob am Schreiben danach ebenfalls „versendet am“ steht, wissen wir nicht. Fehlt es, meldet Belegritter *unklar*.
- **Auftragsbestätigung und Lieferschein:** Derselbe Weg, gesehen am 26.12.2026 bis vor den letzten Klick. Bei einem Entwurf ist das Briefsymbol gesperrt („Im Entwurf nicht möglich“), dann sagt Belegritter das.
- Am Text ändert Belegritter nichts. Es gilt die Vorlage, die in Lexware eingestellt ist.
- Fehlt am Kontakt die E-Mail-Adresse, fragt er nicht nach dem Verschicken, sondern nennt den Kontakt.
- Ging derselbe Beleg schon einmal hinaus, sagt er es dazu. Verboten ist es nicht, denn E-Mails gehen auch verloren.
- In der Testphase lässt Lexware nur einen Empfänger zu: „Im Testzeitraum ist es nur möglich, E-Mails an die eigene E-Mail-Adresse zu senden.“ (gesehen)

## Einen Entwurf ändern

Die Public API kann vorhandene Belege nicht ändern. Mengen, Preise, Positionen und Rabatte ändert Belegritter deshalb im Formular (`src/lexware/changeDraft.ts`), gesehen am 26.12.2026 im Testkonto bei Rechnung und Angebot.

1. Er liest den Entwurf über die Public API, rechnet die Summe nach und zeigt, was anders wird. Stimmt schon seine Rechnung für den alten Stand nicht, ändert er nichts.
2. Nach dem Ja öffnet er `/permalink/invoices/edit/<id>` oder `/permalink/quotations/edit/<id>` und wartet, bis das Formular dieselben Positionen zeigt wie die Public API. Lexware füllt die Felder nach und nach.
3. Er trägt die Änderungen ein. Neue Positionen kommen ans Ende. Die Art des Gesamtrabatts (*Prozent* oder *Betrag*) übernimmt Lexware erst, wenn im Feld ein Wert steht. Eine 0 speichert Lexware dort nicht, zum Entfernen gibt es den Papierkorb daneben.
4. Vor dem Speichern liest er das ganze Formular zurück und wartet, bis Lexware als *Gesamtbetrag* die gezeigte Summe nennt. Lexware übernimmt Eingaben verzögert: Wer zu früh speichert, speichert den vorigen Wert, obwohl im Feld schon der neue steht. Weicht etwas ab, speichert er nicht.
5. Er drückt *Zwischenspeichern*. Der Beleg bleibt ein Entwurf, verschickt wird nichts.
6. Über die Public API sieht er nach: neue Version, erwartete Summe und Positionen, und Texte, Datum, Anschrift und Zahlungsbedingungen wie vorher.

Schlussrechnungen, Belege mit Positionen zur Wahl, in fremder Währung oder mit besonderen Steuerregeln ändert er nicht.

## Einen Entwurf fertigstellen

Die Public API kann einen Beleg nur beim Anlegen abschließen. Bei einem vorhandenen Entwurf geht es über das Formular (`src/lexware/finishDraft.ts`), gesehen am 26.12.2026 im Testkonto bei Rechnung, Angebot, Auftragsbestätigung, Lieferschein, Gutschrift und Abschlagsrechnung.

1. `/permalink/{art}/edit/{id}` öffnen und *Weiter zur Vorschau* drücken. Lexware speichert den Entwurf dabei noch einmal, die `version` steigt, Positionen und Summe bleiben gleich.
2. Nachsehen, was Lexware bemängelt. Dann bleibt der Entwurf einer, und der Nutzer entscheidet.
3. *Abschließen + speichern* drücken. Der große Knopf merkt sich die letzte Wahl, dort kann auch *Per E-Mail senden* oder *Abschließen + drucken* stehen. Dann steht *Abschließen + speichern* im Menü daneben und wirkt sofort.
4. Erfolg: In der Public API ist der Beleg kein `draft` mehr und nennt dieselben Positionen und dieselbe Summe.

- **Angaben zum Betrieb fehlen:** Ein Kasten sagt „Für ein ordnungsgemäßes Geschäftsdokument fehlen noch wenige wichtige Angaben.“ Im Testkonto fehlt die Firmenanschrift. Manchmal fragt zusätzlich ein Fenster, das sich mit *Mache ich später* schließt.
- **Angaben für die E-Rechnung fehlen:** Bei Firmenkunden kann vor der Vorschau eine Liste kommen, mit dem Knopf *Weiter ohne E-Rechnung*. Belegritter drückt ihn nur nach einem eigenen Ja.

## Rechnung stornieren

Gesehen am 2026-12-25 im Testkonto (`src/lexware/correctInvoice.ts`). `npm run test:stornieren` geht den ganzen Weg.

1. Rechnung öffnen, *Weitere Aktionen* (drei Punkte), *Stornieren*. Der Eintrag öffnet nur ein Fenster.
2. Den *Stornierungsgrund* eintragen, den der Nutzer genannt hat. Lexware storniert auch ohne Grund.
3. *Stornieren* im Fenster. Es folgt keine weitere Rückfrage, und es lässt sich nicht zurücknehmen. Lexware weist darauf hin, dass die Buchungen dabei festgeschrieben werden.
4. Belegritter fragt die Public API, ob die Rechnung als `voided` geführt wird. Im Testkonto war das nach zwei Sekunden so.

- Hängt an der Rechnung eine Gutschrift, auch nur als Entwurf, lehnt Lexware ab: „Der weitergeführte Beleg … muss zuerst gelöscht oder storniert werden.“ Belegritter sieht vorher nach und nennt die Gutschrift.
- Bei bezahlten Rechnungen fehlt der Eintrag *Stornieren* im Menü. Vorher muss die Zuordnung der Zahlung gelöst werden.

Die neue Rechnung und Gutschriften legt Belegritter über die Public API an, siehe [aktionen.md](aktionen.md#was-schon-geht).

## Beleg als privat bezahlt erfassen

Am 2026-12-25 im Testkonto gesehen (`src/lexware/payPrivately.ts`), an Ausgaben und Einnahmen. Die Public API kann es nicht.

1. Beleg öffnen (`/permalink/vouchers/view/{id}`) und *Zahlung erfassen* drücken.
2. Das Fenster heißt „Zahlung für … erfassen“ mit der Belegnummer. *Privat* ist vorgewählt, daneben steht *Kasse*. Der offene Betrag ist eingetragen, das Zahldatum steht auf heute.
3. *Privat* wählen und das Zahldatum setzen. Stimmen Nummer, Datum oder Betrag nicht, hält Belegritter an.
4. *Zahlung erfassen* im Fenster.
5. Erfolg: `GET /payments/{id}` nennt `openAmount: 0` und unter `paymentItems` eine `manualPayment`.

## Private Zahlung zurücknehmen

Am 2026-12-27 im Testkonto gesehen (`undoPrivatePayment` in `src/lexware/payPrivately.ts`), an Ausgaben. Den Weg beschreibt auch die [Hilfe](https://help.lexware.de/de-form/articles/548057). Zahlungen aus der Bank löst Belegritter beim Umsatz.

1. Er liest `GET /payments/{id}`. Dort muss genau eine `manualPayment` stehen, mit dem Tag und dem Betrag, die der Nutzer gesehen hat. Sonst hält er an.
2. Beleg öffnen (`/permalink/vouchers/view/{id}`). Rechts steht die Zahlung mit Tag und Betrag, daneben ein Papierkorb. Ein zweiter Papierkorb oben löscht den ganzen Beleg, den drückt er hier nie.
3. Die Frage heißt „Zahlung löschen“, bestätigt wird mit *Löschen*.
4. Erfolg: Der Beleg ist in der Public API wieder `open`.

## Abschlag und Schlussrechnung

Am 2026-12-25 im Testkonto gesehen (`src/lexware/downPayment.ts`, `npm run test:abschlag`). Die Public API liest Abschlagsrechnungen nur ([Referenz](https://developers.lexware.io/docs/#down-payment-invoices-endpoint-purpose)), deshalb führt der Weg über das Formular.

1. `/voucher/#/?precedingSalesVoucherId={angebot}&voucherType=DownPaymentInvoice` öffnen. Kunde, Titel und Steuersatz stehen schon da. Ohne Angebot fehlt der erste Teil der Adresse, dann den Namen eintippen und den Vorschlag mit der richtigen Kundennummer wählen.
2. Den Betrag eintragen, netto oder brutto wie im Angebot, und warten, bis *Gesamtbetrag* stimmt.
3. *Zwischenspeichern* drücken. Lexware legt einen Entwurf an und führt das Angebot als angenommen.
4. Erfolg: Am Angebot steht eine neue `downpaymentinvoice`, ein Entwurf mit dem richtigen Betrag.

Für die Schlussrechnung heißt es in der Adresse `voucherType=Invoice`. Lexware zieht die bezahlten Abschläge selbst ab, unter *Forderungsbetrag* steht der Rest. Erfolg: Die Rechnung am Angebot trägt `closingInvoice` und in `claimedGrossAmount` genau diesen Rest.

*Weiter zur Vorschau* und *Abschließen + speichern* drückt Belegritter hier nicht, nur beim [Fertigstellen](#einen-entwurf-fertigstellen). Der große Knopf in der Vorschau merkt sich die letzte Wahl des Nutzers: Dort kann *Per E-Mail senden* stehen oder *Abschließen + speichern*.

## Kontakte archivieren

Am 2026-12-26 im Testkonto gesehen (`src/lexware/contacts.ts`, `npm run test:kontakte`).

1. Kontaktliste mit der Nummer als Suche öffnen (`/contacts/list?…&query={Nummer}&showArchived=false`). Die Zeilen tragen keine Kennung, deshalb müssen Nummer und Name stimmen. Personen stehen dort mit dem Nachnamen zuerst.
2. Genau diese Zeile ankreuzen und *Archivieren* drücken. Lexware fragt nicht nach. Daneben steht *Löschen*, und das ist gesperrt.
3. Erfolg: Der Kontakt hat in der Public API `archived: true`.

Zurück geht es mit `showArchived=true`, das nur das Archiv zeigt, und *Wiederherstellen*.

## Fehlerhafte E-Rechnung reklamieren

Am 2026-12-26 im Testkonto bis vor den letzten Klick gesehen (`src/lexware/complaint.ts`, `npm run test:reklamation`). Was nach dem Senden dasteht, kennen wir nur aus dem Quelltext der Seite.

1. Beleg zum Bearbeiten öffnen (`/permalink/vouchers/edit/{id}`). Bei einer fehlerhaften E-Rechnung erscheint nach der Prüfung der Hinweis *Fehlerhafte E-Rechnung* mit *Belegkorrektur öffnen*.
2. In der *Belegprüfung* auf *Korrektur anfordern* drücken. Das öffnet nur die E-Mail.
3. Empfänger, Betreff, Text und Anhänge lesen, mit *Abbrechen* schließen und dem Nutzer zeigen.
4. Nach dem Ja neu öffnen. Weicht etwas vom Gezeigten ab, hält Belegritter an. Sonst drückt er *Senden*.
5. Erfolg: In der Belegprüfung steht *Eine Korrekturanfrage wurde zuletzt am … per E-Mail versendet* mit einem neuen Zeitpunkt. Sonst ist der Ausgang *unklar*.

Im Testzeitraum steht als Empfänger fest die eigene Adresse des Kontos. Woher Lexware sie sonst nimmt, haben wir nicht gesehen.

## Serienrechnung

Am 2026-12-26 im Testkonto gesehen (`src/lexware/series.ts`, `npm run test:serie`). Die Public API liest Serienvorlagen nur ([Referenz](https://developers.lexware.io/docs/#recurring-templates-endpoint-purpose)).

1. `/voucher/#/?precedingSalesVoucherId={rechnung}&voucherType=RecurringTemplate` öffnen. Kunde, Positionen und Steuer stehen schon da.
2. *Datum (erste Ausführung)* und *Rechnungs-Intervall* setzen, auf Wunsch *Aktiv bis einschließlich*.
3. Von *Automatisch abschließen und versenden* auf *Erzeugte Rechnungen als Entwurf anlegen* umstellen und alles noch einmal lesen.
4. *Vorlage speichern* drücken. Fehlen Angaben für die E-Rechnung, fährt ein Fenster aus und gespeichert ist noch nichts. *Ohne E-Rechnung speichern* drückt Belegritter nur nach einem zweiten Ja.
5. Erfolg: Unter `GET /recurring-templates` steht eine neue Vorlage für den Kunden mit `finalize: false`, dem Rhythmus, dem ersten Tag und dem Betrag.

Die Vorlage ist sofort aktiv, einen Entwurf davon gibt es nicht.

## Salden lesen

Am 2026-12-25 im Testkonto gesehen (`src/lexware/balances.ts`). Hier drückt Belegritter keinen Knopf.

1. `/accounting/trial-balance?period=11.2026` öffnen. Die Liste zeigt je Konto Nummer, Name und Saldenvortrag, *S* für Soll und *H* für Haben. Sie zeichnet nur die Zeilen, die man gerade sieht.
2. Je Konto `/accounting/trial-balance/item/{nummer}?period=11.2026` öffnen. In der Zeile *Saldo* steht der Betrag links im Soll oder rechts im Haben.

## Kasse, Dauerbelege, BWA, Export

| Aktion | Weg | Bestätigung | Stand |
|---|---|---|---|
| **In die Kasse eintragen** | *Kasse*, *Buchung erfassen*, *Mit Beleg* oder *Mit Kategorien*, *Einnahme* oder *Ausgabe*, Felder, *Ausgabe erfassen* | neue Zeile im Kassenbuch, beim Beleg der Stand in der Public API | gesehen |
| **Dauerbeleg entwerfen** | *Belege, Dauerbelege*, neu, *Kein Bilddokument verwenden*, Felder, *Entwurf speichern* | genau ein passender Entwurf in der Liste | gesehen |
| **BWA holen** | *Auswertungen, BWA*, Zeitraum, *PDF herunterladen* | Zeitraum steht in der Datei | gesehen |
| **Monat exportieren** | *Einstellungen, Export*, vordefinierter Zeitraum, Monat, *Belegbilder mit Buchungsvorschlag*, *Export starten* | neue Datei bei den Exporten, Zahl der Belege darin | gesehen |

- Die Liste der Dauerbelege zeigt zehn je Seite und blendet beendete aus. Belegritter blättert durch alle Seiten; ein beendeter darf neu angelegt werden.
- Ein aktivierter Dauerbeleg erzeugt Belege, die als offen gebucht sind (Feld *Status Einzelbeleg*).
- Die BWA gibt es ab 2022. Vor der ersten verlangt Lexware Angaben zum Betrieb, die trägt der Nutzer selbst ein (gelesen).
- Viele Belege verteilt der Export auf mehrere Dateien. Belegritter holt alle und zählt zusammen (gelesen).
- Ist eine Kanzlei angebunden, überträgt derselbe Knopf und kann festschreiben (gelesen). Dann drückt Belegritter ihn nicht.

## Schlüssel für die Public API

Nur beim ersten Start oder wenn der alte Schlüssel nicht mehr gilt (`src/lexware/createKey.ts`).

1. Der Nutzer meldet sich im Lexware-Fenster an. Belegritter wartet und öffnet danach *Public API* (`/addons/public-api`).
2. *API-Schlüssel erstellen*, *Schlüssel mit allen Berechtigungen (empfohlen)*, *Weiter*. Als Bezeichnung trägt er *Belegritter* ein. *Gesehen* am 26.12.2026.
3. Lexware verlangt ein Häkchen: *Hiermit stimme ich den Nutzungsbedingungen zur Verwendung von API-Schlüsseln zu.* Belegritter zeigt dem Nutzer diesen Satz mit dem Link aus dem Dialog (*gesehen* am 26.12.2026) und wartet auf *Ja, ich stimme zu*. Erst dann setzt er das Häkchen und klickt auf *API-Schlüssel erstellen*. Das Ja gilt nur für diesen Anlauf. Führt der Link nicht zu Lexware, hört er auf.
4. Belegritter liest den Schlüssel aus dem Dialog, geht zur Startseite, damit er nicht im Fenster stehen bleibt, und prüft ihn bei Lexware.

Der fertige Schlüssel steht im selben Dialog unter *Neuer API-Schlüssel* in einem Textfeld (`apiKey`), 48 Zeichen lang und nur dieses eine Mal. Am 26.12.2026 im Testkonto ganz durchgespielt: Belegritter las ihn aus, und die Public API nahm ihn an. Frühere Schlüssel gelten daneben weiter. Einen vorhandenen Schlüssel zeigt Lexware nicht noch einmal: *Kopieren oder verlängern* erstellt einen neuen oder setzt nur das Ablaufdatum weiter (*gesehen* am 26.12.2026).

## Einen Entwurf löschen

Die Public API kann keinen Beleg löschen, deshalb geht es über die Seite des Belegs (`src/lexware/bin.ts`), gesehen am 27.12.2026 im Testkonto bei Rechnung, Angebot, Auftragsbestätigung, Lieferschein und Gutschrift. Bei doppelten Eingangsbelegen, gebucht oder nicht, ist es derselbe Weg.

1. Über die Public API nachsehen, dass der Beleg noch Entwurf ist und genau so aussieht wie vor dem Ja des Nutzers.
2. `/permalink/{art}/view/{id}` öffnen. In der Überschrift muss die Belegnummer stehen.
3. Den Papierkorb (*Löschen*) drücken. Lexware fragt: „Möchtest du den Beleg wirklich löschen?“
4. Noch einmal nachsehen wie in Schritt 1, dann *OK* drücken.
5. Erfolg: Die Public API kennt den Beleg nicht mehr (404). Jede andere Störung gilt als unklar.

Die Nummer ist danach nicht automatisch wieder frei: „Wenn du einen Beleg löschst, wird die verwendete Belegnummer nicht automatisch wieder frei.“ ([Hilfe](https://help.lexware.de/de-form/articles/548200-rechnungen-und-entwurfe-in-lexware-office-loschen), 27.12.2026)

## Was Belegritter und die Tests nie drücken

Diese Knöpfe wirken sofort oder lassen sich nicht zurücknehmen (alle gelesen). Der Code sucht nur Knöpfe, die er kennt. Zusätzlich liest Belegritter vor jedem eigenen Klick, was auf dem Knopf steht, und lässt es bei einem verbotenen sein (`src/core/neverPress.ts`):

- **Umsatzsteuer-Voranmeldung:** Ist der Schalter für die Richtigkeit gesetzt, geht *übermitteln* ohne weitere Rückfrage ans Finanzamt und schreibt fest. Schon *Daten bestätigen* davor löst laut der [Schulung zum Jahreswechsel](https://www.youtube.com/watch?v=WbCXWfYVDLY&t=1232s) die Festschreibung aus (angesehen am 26.12.2026).
- **Festschreibung:** Der Schalter *Automatische Festschreibung* und *Aktivieren* im Hinweis dazu schreiben ohne Rückfrage fest. Auch *Für smartsteuer bereitstellen* ist gesperrt: „Achtung: Dabei werden die Buchungen des betroffenen Zeitraums festgeschrieben.“ ([Hilfe](https://help.lexware.de/de-form/articles/548760-wie-ubertrage-ich-meine-daten-aus-lexware-office-an-smartsteuer), 26.12.2026)
- **Automatik von Lexware:** *Verstanden* im Hinweis zu Belegen aus Partner-Schnittstellen ist eine Zustimmung: „Stimmst du der automatisierten Verbuchung einmal zu, verbucht Lexware Office nicht nur künftige, sondern auch alle zu diesem Zeitpunkt bereits wartenden passenden Vorschläge direkt.“ ([Hilfe](https://help.lexware.de/de-form/articles/832216-automatisierte-verbuchung-belege-aus-partner-schnittstellen), 26.12.2026) Belegritter schließt solche Fenster, ohne etwas zu wählen, denn über Buchungen entscheiden die Regeln des Nutzers.
- **Rechnungen:** Das Aufklappmenü der Vorschau führt den gewählten Eintrag sofort aus. *Weiter zur Vorschau* speichert schon einen Entwurf. Beide sind gesperrt, frei nur beim [Fertigstellen](#einen-entwurf-fertigstellen) nach dem Ja des Nutzers. Ein Angebot mit wählbaren Positionen wird beim Weiterführen festgelegt, bevor die Rechnung zu sehen ist.
- **Verschicken und Stornieren:** Knöpfe wie *Senden* und *Stornieren* sind gesperrt. Freigegeben wird genau einer, und nur für die E-Mail oder die Rechnung, zu der der Nutzer gerade Ja gesagt hat (`permitting` in `src/core/neverPress.ts`).
- **Vorschläge:** *Ablehnen* ist gesperrt, denn einen abgelehnten Vorschlag gibt es meist nicht wieder. Frei ist es nur für den Umsatz, den der Nutzer gerade ausblenden lässt.
- **Belege:** *Speichern* in der Belegmaske nimmt einen angezeigten Vorschlag für die Zahlung mit an. *Löschen* führt bei fertigen Ausgangsrechnungen zum Festschreiben und Stornieren. Frei ist es nur beim [Löschen eines Entwurfs oder doppelten Eingangsbelegs](#einen-entwurf-löschen), zu dem der Nutzer gerade Ja gesagt hat.
- **Überweisungen:** *Jetzt übermitteln* gibt den Auftrag an die Bank. Nach dem Speichern eines Belegs kann Lexware anbieten, vorbereitete Überweisungen sofort zu übermitteln; die Eingabetaste löst das aus. *Überweisung vorbereiten* und *Überweisung speichern* sind erlaubt, denn damit entsteht nur die Vorlage.
- **Dashboard:** *Ich stimme zu* bei der Auftragsverarbeitung ist eine Erklärung des Nutzers.
