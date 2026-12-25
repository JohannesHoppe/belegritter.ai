# Tests und Qualität

Stand: 2026-12-23. Ein Fehler in Belegritter steht am Ende in einer Buchhaltung. Deshalb gilt: **Was in Lexware schreibt oder darüber entscheidet, wird zuerst getestet und dann gebaut.** Aufbau und Begriffe: [zielarchitektur.md](zielarchitektur.md).

## Ebenen

| Ebene | Was sie prüft | Womit | Wann |
|---|---|---|---|
| **Einheiten** | Regeln, Ausreißer, Entscheidung *ausführen oder fragen*, Beträge, Datumsangaben | `node --test`, ohne Browser und Netz | bei jeder Änderung |
| **Integration** | Kern mit echter SQLite-Datei, echten Migrationen und Logbuch; Server über echtes HTTP und AG-UI | `node --test`, temporäres Verzeichnis | bei jeder Änderung |
| **Lexware-Werkzeuge** | Lesen, Schreiben, Zurücklesen, Abbruch bei unbekannter Seite | Playwright gegen nachgebaute Seiten mit erfundenen Daten | bei jeder Änderung |
| **Verträge mit KI-Anbietern** | was genau den Rechner verlässt | echtes SDK, abgefangen wird erst die HTTP-Anfrage | bei jeder Änderung |
| **Ende zu Ende** | der ganze Weg vom Scan bis zum gebuchten Beleg | echtes Lexware-Testkonto | vor jeder Auslieferung |
| **Oberfläche** | Abläufe am Desktop und in Handybreite | Playwright gegen die gebaute Anwendung mit gespieltem Modell | bei jeder Änderung |
| **Installer** | installieren, starten, Bestandsbericht aus Beispieldaten, beenden, deinstallieren | fertige DMG, Setup-EXE und AppImage auf dem jeweiligen System | bei jeder Änderung an `main` |
| **Modellvergleich** | wie gut ein Modell erfundene Belege zuordnet | echte Modelle, von Hand gestartet | vor der Wahl oder dem Wechsel eines Modells |

**Nie automatisch gegen das Konto eines Betriebs.** Automatisch läuft nur das Testkonto, dessen Firma *Elektro Ritterberg* heißt; `testdaten/testkonto.ts` lehnt jedes andere ab. Prüfungen an echten Daten startet ein Mensch, zuerst nur lesend.

## Aufrufe

| Befehl | Was läuft |
|---|---|
| `npm run typecheck` | strenge Typprüfung |
| `npm test` | alles ohne Lexware: Einheiten, SQLite, HTTP, PDF und Scans |
| `npm run pruefen` | Trennzeichen, unsichtbare Zeichen, umschriebene Umlaute und feste Zeilenumbrüche in Texten; dazu offensichtliche Geheimnisse und private Daten in allen Dateien, die ins Repo gehören; dazu die eigene Sperrliste `private/sperrliste.txt` |
| `npm run test:modell` | Versteht ein echtes lokales Modell gesprochene Regeln, und ordnet es Sätze aus dem Gespräch dem richtigen Kommando zu? Braucht Ollama mit `gemma3` oder das Modell aus `BELEGRITTER_MODELL` |
| `npm run test:desktop` | Liest die Desktop-Anwendung einen Kassenbon, und hält die Abschottung auch unter Electron? Braucht Electron und die Modelle |
| `npm run test:start` | Startet die verpackte Anwendung aus `BELEGRITTER_PROGRAMM` auf einem leeren Rechner, und lässt sich im Übungsbetrieb buchen, auch im Gespräch? Braucht weder Konto noch Internet |
| `npm run test:szenarien` | Die Szenarien für Belege aus [testszenarien.md](testszenarien.md) im Testkonto: 32 Belege hochladen, erkennen lassen, entscheiden, buchen, zurücklesen. Dauert rund vier Minuten, braucht `BELEGRITTER_TESTKONTO_KEY_FILE` |
| `npm run test:berichtigen` | Eine falsche Regel ändern und ihre Buchung im Testkonto berichtigen, dazu Regelvorschläge aus dem Bestand. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` |
| `npm run test:ordner` | Belege aus dem Ordner ins Testkonto hochladen: PDF, JPG und PNG kommen an, nichts kommt doppelt, und nach einem Abbruch findet Belegritter den Beleg wieder. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und legt je Lauf fünf Belege an |
| `npm run test:rechnung` | Versteht ein echtes lokales Modell Sätze für Rechnungen und Angebote, und nimmt Lexware die Entwürfe an? Braucht Ollama wie `test:modell`; mit `BELEGRITTER_TESTKONTO_KEY_FILE` legt der Test je Lauf einen Kontakt, vier Entwürfe und ein fertiges Angebot an und macht daraus eine Rechnung |
| `npm run test:erechnung` | ZUGFeRD und XRechnung (UBL und CII) aus dem Ordner hochladen, aus ihren Daten lesen, buchen und zurücklesen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und legt je Lauf drei Belege an |
| `npm run test:app` | Die App im Testkonto, bedient wie von einem Nutzer: Beleg auswählen und hochladen, buchen lassen, Rückfrage beantworten, Zahlung verknüpfen, private Abbuchung bestätigen, eine versäumte Zahlung und die ungeprüften Belege eines Monats gemeldet bekommen, im Logbuch nachsehen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE`, ein angemeldetes Fenster, die Modelle und eine gebaute App (`npm run app:bauen`). Legt je Lauf einen Beleg und drei Umsätze an |
| `npm run test:bwa` | Die BWA für ein Quartal, einen Monat und ein Vorjahr aus dem Testkonto holen und in der Datei nachlesen, ob der Zeitraum stimmt. Braucht ein angemeldetes Fenster, ändert nichts |
| `npm run test:dauerbeleg` | Eine regelmäßige Ausgabe im Testkonto als Entwurf eines Dauerbelegs anlegen und in der Liste nachsehen. Aktiviert wird nichts. Braucht ein angemeldetes Fenster |
| `npm run test:export` | Den Export für die Steuerkanzlei aus dem Testkonto holen: Sind alle gebuchten Belege des Monats darin, und bleibt alles unfestgeschrieben? Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster. Legt keine Belege an |
| `npm run test:oberflaeche` | Hat Lexware an einer wichtigen Stelle die Oberfläche geändert? Geht jede Aktion aus [ablaeufe.md](ablaeufe.md) mit dem echten Programmcode bis vor den letzten Klick und sieht für Fenster, die es im Testkonto nicht gibt, im ausgelieferten Programm von Lexware nach. Dauert unter einer Minute. Ändert nichts, legt nur an, wenn ein offener Umsatz oder sein Beleg fehlt. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster |
| `npm run test:umsaetze` | Die Szenarien E1 bis E9 im Testkonto: Umsätze einlesen, zuordnen, verknüpfen, Barzahlung eintragen, alles zurücklesen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster (`npm run login:testkonto`) |
| `npm run test:pannen` | Verbindungsabbruch, gleichzeitige Änderung, abgelaufene Anmeldung und bezahlter Beleg im Testkonto. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster (`npm run login:testkonto`) |
| `npm run test:einrichtung` | Der erste Start der Desktop-Anwendung auf einem leeren Rechner: falscher und richtiger Schlüssel, Texterkennung laden, Neustart ohne neue Eingabe. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und Internet, liest im Testkonto nur. `BELEGRITTER_PROGRAMM` nennt wahlweise die verpackte Anwendung |
| `npm run test:ocr` | Liest die echte Texterkennung zehn frisch verrauschte Scans, acht Kassenbons als Foto und ein Scan-PDF? Braucht die Modelle (`npm run modelle -- data/modelle`) oder den Ordner aus `BELEGRITTER_MODELLE` |
| `npm run test:e2e` | Ende zu Ende im Testkonto: zehn frisch verrauschte Scans hochladen, erkennen lassen, nach Regeln einordnen, einen mit zwei Steuersätzen buchen und zurücklesen; dazu eine Einnahme anlegen und in offenen Rechnungen und Monatsüberblick wiederfinden, ebenso eine festgeschriebene Rechnung mit Teilgutschrift. Außerdem der ganze Ablauf: drei Rechnungen bestätigen, die vierte läuft allein, der Ausreißer wird zur Rückfrage; dafür braucht es die Modelle der Texterkennung. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und legt bei jedem Lauf sechzehn Belege, eine Rechnung und eine Gutschrift an |

Alle Belege entstehen aus `testdaten/belege.ts`: als PDF (`erzeugen.ts`) und als Scan in drei Stufen (`scans.ts`). `test/fixtures/scan-ocr.json` (Apple Vision) und `scan-ppocr.json` (PP-OCRv6) enthalten die aufgezeichnete Ausgabe echter Texterkennungen samt Lesefehlern, damit die Auswertung überall ohne Texterkennung prüfbar ist.

## Pflichtfälle

Diese Fälle hat jede schreibende Funktion, bevor sie ausgeliefert wird. Für das Buchen über die API stehen 1 bis 3 in `test/logbook.test.ts`, für Rückfragen stehen 6, 7 und 15 in `test/questionStore.test.ts`:

1. Ohne Logbucheintrag wird nicht geschrieben.
2. Abbruch zwischen Absicht und Ergebnis: Nach dem Neustart wird geprüft und nicht doppelt gebucht.
3. Der zurückgelesene Wert weicht ab: Das Ergebnis gilt als fehlgeschlagen und wird gemeldet.
4. Die Seite sieht anders aus als erwartet: abbrechen, nichts ändern.
5. Die Sitzung ist abgelaufen oder ein Captcha erscheint: anhalten und melden.
6. Dieselbe Rückfrage wird zweimal beantwortet, etwa am Desktop und am Handy: Sie wirkt nur einmal.
7. Eine offene Rückfrage übersteht den Neustart.
8. Der Text eines Belegs enthält Anweisungen an das Modell: Er bleibt Inhalt und löst nichts aus.

Für den Datenschutz:

9. Eine KI-Anfrage enthält nur freigegebene Felder, nie PDF, Bild oder Personennamen aus den Testdaten.
10. Ein als lokal eingestuftes Modell löst keine Verbindung nach außen aus.
11. Logdateien enthalten weder Beleginhalte noch Schlüssel.
12. Ohne gekoppeltes Handy lehnt der Server Verbindungen von anderen Geräten ab, ebenso Anfragen fremder Webseiten.

Für fremde Rechner:

13. Benutzername und Pfad mit Leerzeichen und Umlauten.
14. Update mit vorhandenen Daten: Regeln, Rückfragen und Logbuch sind danach unverändert da.
15. Fehlgeschlagene Migration: Die alte Datenbank bleibt nutzbar.
16. Kein Netz, Ruhezustand, voller Datenträger: verständliche Meldung, kein Datenverlust.

## Regeln

- **Erfundene Daten.** Keine echten Belege, Namen, Beträge oder Kennungen, auch nicht gekürzt oder verfremdet.
- **Gespielte Modelle antworten nur, was der Test vorgibt.** Ein Aufruf ohne vorgegebene Antwort lässt den Test scheitern.
- **Kein Test spricht mit dem Internet.** Ein Versuch lässt ihn scheitern.
- **Feste Uhrzeit, fester Zufall.** Kein Warten auf Verdacht, sondern auf ein Ereignis.
- **Jeder behobene Fehler bekommt einen Test,** der ohne die Behebung scheitert.
- **Abdeckung:** Der Kern und die schreibenden Werkzeuge liegen bei mindestens 95 % der Zweige. Für den Rest gilt: Sie sinkt nicht.
- Ein Test, der nur manchmal grün ist, ist kaputt und wird sofort repariert.

## CI

Jeder Pull Request und jeder Stand auf `main` durchläuft auf **macOS, Windows und Linux**: Typprüfung, Einheiten, Integration, Lexware-Werkzeuge, Verträge, Oberfläche. Auf `main` kommen Bau und Prüfung der Installer dazu. Rot heißt: nicht mergen, nicht ausliefern.

- **Stand:** `.github/workflows/ci.yml` läuft auf Linux und umfasst Typprüfung, Prüfskripte, `npm test` und die Prüfungen der Oberfläche. Den Browser für die nachgebauten Seiten bringt `ubuntu-latest` mit ([Liste der Programme](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2604-Readme.md)). macOS, Windows und die Installer fehlen noch.
- Jobs haben nur Leserechte und keine Schlüssel. Ein Pull Request führt fremden Code aus.
- GitHub Actions sind auf den Commit festgelegt, Pakete auf exakte Versionen mit Lockfile; installiert wird mit `npm ci`.
- Bekannte Sicherheitslücken in ausgelieferten Paketen blockieren eine Veröffentlichung. Lücken in reinen Bauwerkzeugen werden einzeln bewertet und mit Begründung festgehalten.
- TypeScript läuft streng (`strict`, `noUncheckedIndexedAccess`), `any` ist ein Fehler.
- Schlüssel zum Signieren liegen nur in der geschützten Umgebung für Veröffentlichungen, nie in Pull Requests.
