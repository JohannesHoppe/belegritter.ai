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
| **Mit Skonto** | wie oben. *Zuordnen* fragt „Differenz festgestellt“, dort Skonto wählen, noch einmal *Zuordnen*. Kennt Lexware nur eine Möglichkeit, bucht schon der erste Klick (gelesen) | wie oben | gesehen, außer dem Sonderfall |
| **Ohne Beleg** | *Manuell zuordnen*, Reiter *Kategorie wählen*, Kategorie suchen, Steuer *Keine*, *Zuordnen* | Zeile zeigt eine Zuordnung oder den richtigen Rest | gesehen |
| **Vorschlag annehmen** | Zeile öffnen, Inhalt vergleichen, *Annehmen* | wie beim Zuordnen | gesehen |
| **Zuordnung lösen** | *Mehr Details*, *Zuordnungen auflösen*, ohne Rückfrage | Zeile ist wieder offen | gesehen |
| **Aus Datei einlesen** | *Bank*, Konto, *Umsätze importieren*, Datei, *weiter*, Spalten prüfen, *Umsätze importieren* | die neuen Zeilen stehen in der Liste | gesehen |

Was dazwischenkommen kann (gelesen):

- Umsätze über 0,00 € lassen sich nur ausblenden. Sie zählen nicht mit.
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

## Was Belegritter und die Tests nie drücken

Diese Knöpfe wirken sofort oder lassen sich nicht zurücknehmen (alle gelesen). Der Code sucht nur Knöpfe, die er kennt. Zusätzlich liest Belegritter vor jedem eigenen Klick, was auf dem Knopf steht, und lässt es bei einem verbotenen sein (`src/core/neverPress.ts`):

- **Umsatzsteuer-Voranmeldung:** Ist der Schalter für die Richtigkeit gesetzt, geht *übermitteln* ohne weitere Rückfrage ans Finanzamt und schreibt fest.
- **Festschreibung:** Der Schalter *Automatische Festschreibung* und *Aktivieren* im Hinweis dazu schreiben ohne Rückfrage fest.
- **Rechnungen:** Das Aufklappmenü der Vorschau führt den gewählten Eintrag sofort aus. *Weiter zur Vorschau* speichert schon einen Entwurf. Ein Angebot mit wählbaren Positionen wird beim Weiterführen festgelegt, bevor die Rechnung zu sehen ist.
- **Belege:** *Speichern* in der Belegmaske nimmt einen angezeigten Vorschlag für die Zahlung mit an. *Löschen* führt bei fertigen Ausgangsrechnungen zum Festschreiben und Stornieren.
- **Dashboard:** *Ich stimme zu* bei der Auftragsverarbeitung ist eine Erklärung des Nutzers.
