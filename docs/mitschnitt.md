# Mitschnitt: Werkzeug für die Entwicklung

> **Kein Teil der Anwendung.** Der Mitschnitt ist eine reine Schnittstelle zur Fehlersuche und wird nur bei der Entwicklung gebraucht. Wer mit Belegritter seine Buchhaltung macht, begegnet ihm nie: Er ist ausgeschaltet, hat in der Oberfläche keinen Schalter und fehlt in den fertigen Installern. Er lässt sich nur aus dem Quellcode mit einer Option starten.

Er zeigt, was Belegritter gesehen, entschieden und getan hat. Ein Mensch oder ein Agent kann damit neben der Anwendung mitlesen und beurteilen, was gut lief und was nicht. Er schaut nur zu: Über den Mitschnitt lässt sich nichts klicken, buchen oder ändern.

## Benutzen

```bash
npm run app -- --mitschnitt               # oder: npm run desktop -- --mitschnitt
npm run mitschnitt -- zeigen              # eine Zeile je Ereignis
npm run mitschnitt -- zeigen --ab 120     # erst ab Ereignis 120
npm run mitschnitt -- loeschen            # alle Mitschnitte löschen
```

Mit `--testkonto` gilt alles fürs Testkonto. Solange aufgezeichnet wird, steht oben in der Oberfläche ein rotes Band mit einem Feld für Anmerkungen. Eine Anmerkung landet mit Uhrzeit und Seite an der passenden Stelle im Mitschnitt.

## Was darin steht

Jeder Start legt neben den eigenen Daten von Belegritter einen Ordner `mitschnitt/<Zeit>` an, fürs Testkonto `mitschnitt-testkonto/<Zeit>`. `BELEGRITTER_MITSCHNITT` nennt einen anderen. Ist sie gesetzt, schneidet auch `npm run test:app` mit. `ereignisse.jsonl` enthält je Zeile ein Ereignis mit `nr`, `at` und `kind`:

| `kind` | Inhalt |
|---|---|
| `job`, `step` | Aufgaben und Schritte, wie sie der Nutzer in der Spalte *Live* sieht |
| `begin`, `call` | jeder Aufruf an Public API, Regeln, Rückfragen, Logbuch, Texterkennung und Modell sowie alles, was die Oberfläche fragt oder auslöst: Eingabe, Ergebnis, Dauer, Fehler mit Codestelle. Kommt von Lexware noch einmal dieselbe Antwort, verweist `sameAs` auf die erste; aus eigenen Speichern steht sie nur einmal da. |
| `decision` | ein Beleg mit gelesenem Text, erkannten Angaben, Entscheidung und Gründen |
| `match` | alle offenen Umsätze mit Zuordnung und Grund, dazu die Belege, die zur Wahl standen |
| `window` | Seite im Lexware-Fenster. Unter derselben Nummer liegen Text und Felder samt eingebetteter Rahmen (`.txt`), das Bild (`.jpg`), auch von Seiten im Hintergrund, und nach einem Fehler der Aufbau der Seite (`.html`). |
| `action` | Klicks und Eingaben im Lexware-Fenster, gleich ob von Belegritter oder vom Nutzer |
| `model` | was an das Modell ging und was es antwortete, beides im Wortlaut |
| `ui` | Belegritters eigene Oberfläche: der sichtbare Text (`.txt`), Klicks, Eingaben und Fehler, mit der Seite, auf der es geschah. In der Desktop-Anwendung liegt ein Bild daneben (`.jpg`), im Browser geht das nicht. |
| `remark` | Anmerkung aus der Oberfläche |

## Was nie darin steht

Kennwörter, der API-Schlüssel, Cookies und die Parameter von Adressen. Auch Felder, die nach Kennwort, PIN oder TAN heißen, bleiben draußen. Eine Seite mit einem solchen Feld wird weder gelesen noch abgebildet; es steht nur da, dass eine Anmeldung zu sehen war. Playwrights eigener Mitschnitt kommt nicht infrage, weil er den Netzverkehr samt Sitzung speichert.

## Umgang mit den Daten

**Ein Mitschnitt enthält die Buchhaltung im Klartext:** Umsätze, Namen, IBANs, Belege und Bilder. Nichts wird geschwärzt, denn sonst ließe sich nicht beurteilen, was Belegritter gesehen hat.

- Er bleibt auf dem Rechner. Belegritter schickt ihn nirgendwohin.
- Liest ihn ein Agent mit einem Cloud-Modell, gehen die gelesenen Teile an dessen Anbieter. Das entscheidet, wem die Daten gehören, und zwar vorher.
- Er gehört nie ins Repo, in ein Issue oder in einen Pull Request. Aus einem gefundenen Fehler wird ein Test mit erfundenen Daten.
- Nach der Fehlersuche wird er gelöscht.

## Aufbau

Der Code liegt in `src/debug/` und wird nur mit `--mitschnitt` geladen. Er legt sich um die Bausteine, die `src/server/main.ts` zusammensetzt, statt in ihnen zu stecken. Zwei Entscheidungen meldet der Arbeitsplatz selbst (`note` in `src/server/workbench.ts`), weil sie von außen nicht zu sehen sind. Was die Oberfläche zeigt, schickt sie selbst (`app/src/app/shell/recording-watch.ts`), aber nur, solange der Server einen Mitschnitt meldet. Das Bild dazu macht die Desktop-Hülle auf Nachfrage des Servers. Im Übungsbetrieb steht nur, was die Spalte *Live* und die Oberfläche zeigen.
