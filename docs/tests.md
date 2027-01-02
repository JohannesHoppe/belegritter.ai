# Tests und Qualität

Stand: 2026-12-25. Ein Fehler in Belegritter steht am Ende in einer Buchhaltung. Deshalb gilt: **Was in Lexware schreibt oder darüber entscheidet, wird zuerst getestet und dann gebaut.** Aufbau und Begriffe: [zielarchitektur.md](zielarchitektur.md).

## Ebenen

| Ebene | Was sie prüft | Womit | Wann |
|---|---|---|---|
| **Einheiten** | Regeln, Ausreißer, Entscheidung *ausführen oder fragen*, Beträge, Datumsangaben | `node --test`, ohne Browser und Netz | bei jeder Änderung |
| **Integration** | Kern mit echter SQLite-Datei, echten Migrationen und Logbuch; Server über echtes HTTP | `node --test`, temporäres Verzeichnis | bei jeder Änderung |
| **Lexware-Werkzeuge** | Lesen, Schreiben, Zurücklesen, Abbruch bei unbekannter Seite | Playwright gegen nachgebaute Seiten mit erfundenen Daten | bei jeder Änderung |
| **Verträge mit KI-Anbietern** | was genau den Rechner verlässt | echtes SDK, abgefangen wird erst die HTTP-Anfrage | bei jeder Änderung |
| **Ende zu Ende** | der ganze Weg vom Scan bis zum gebuchten Beleg | echtes Lexware-Testkonto | vor jeder Auslieferung |
| **Oberfläche** | Sperren, Rückfragen, Fehlermeldungen und Beträge auf jeder Seite | Vitest mit gespieltem Server (`app/`) | bei jeder Änderung |
| **Verpackte Anwendung** | starten, einrichten, im Übungsbetrieb buchen, ein Handy koppeln | Playwright gegen das fertige Programm (`test:start`, `test:koppeln`) | bei jeder Änderung an `main` |
| **Installer** | installieren, starten, beenden, deinstallieren | fertige DMG, Setup-EXE und das Paket für Ubuntu auf dem jeweiligen System | vor jeder Veröffentlichung, bisher von Hand |
| **Personas** | ob ein Mensch mit seinem Betrieb die Aufgaben eines Monats schafft und wo es hakt | Agenten bedienen die laufende Anwendung im Übungsbetrieb ([personas.md](personas.md)) | nach größeren Änderungen an Bedienung oder Gespräch, von Hand gestartet |
| **Modellvergleich** | wie gut ein Modell erfundene Belege zuordnet | echte Modelle, von Hand gestartet | vor der Wahl oder dem Wechsel eines Modells |

**Nie automatisch gegen das Konto eines Betriebs.** Automatisch läuft nur das Testkonto, dessen Firma *Elektro Ritterberg* heißt; `testdaten/testkonto.ts` lehnt jedes andere ab. Prüfungen an echten Daten startet ein Mensch, zuerst nur lesend.

## Aufrufe

| Befehl | Was läuft |
|---|---|
| `npm run typecheck` | strenge Typprüfung, auch für den gespielten Server der Oberfläche (`app/dev`) |
| `npm test` | alles ohne Lexware: Einheiten, SQLite, HTTP, PDF und Scans. Höchstens zwei Browser laufen zugleich, daneben alles, was keinen braucht (`scripts/tests.ts`). Läuft auf dem Rechner schon ein Testlauf, wartet der zweite, auch aus einer anderen Arbeitskopie. Einzelne Dateien: `npm test -- test/abo.test.ts` |
| `npm run test:betroffen` | beim Arbeiten: nur die Testdateien, die von den Änderungen seit dem letzten Commit abhängen, mit `-- main` seit einem anderen Stand. Ersetzt `npm test` vor dem Commit nicht |
| `npm run test:alles` | die volle Prüfung vor dem Commit, nacheinander und jeder Test einmal: Typen, Texte und Geheimnisse, Oberfläche, `npm test` und der Start der Anwendung (`test:start`). Hält beim ersten Fehler an |
| `npm run pruefen` | Trennzeichen, unsichtbare Zeichen, umschriebene Umlaute und feste Zeilenumbrüche in Texten; dazu offensichtliche Geheimnisse und private Daten in allen Dateien, die ins Repo gehören; dazu die eigene Sperrliste `private/sperrliste.txt` |
| `npm run test:assistent` | Wählt ein echtes Modell zu Sätzen aus dem Alltag das richtige Werkzeug mit den richtigen Feldern, und lässt es sich von Anweisungen in fremdem Text nicht beeinflussen? Vor jeder Änderung an Werkzeugen oder Anleitungen laufen lassen. Braucht `BELEGRITTER_KI`, `BELEGRITTER_KI_SCHLUESSEL` und kostet einige Cent. |
| `npm run test:desktop` | Liest die Desktop-Anwendung einen Kassenbon, und hält die Abschottung auch unter Electron? Braucht Electron und die Modelle |
| `npm run test:start` | Startet die verpackte Anwendung aus `BELEGRITTER_PROGRAMM` (ohne Angabe der Quelltext) auf einem leeren Rechner. Die ausgelieferte Fassung nimmt keinen Debugger an, den Playwright aber braucht, deshalb öffnet der Test eine Kopie, in der nur dieser Schalter anders steht. Er führt sie durch die Einrichtung und bucht im Übungsbetrieb, auch mit einem Knopf im Gespräch. Am Ende öffnet er die nachgebaute Lexware-Seite und prüft, dass sie genau auf dem freigehaltenen Platz liegt. Braucht weder Konto noch Internet. Danach laufen die Prüfungen des Browsers (`test/browser.test.ts`) noch einmal mit dem Lexware-Bereich der Anwendung, dazu Klicks des Nutzers, weitere Seiten und Downloads (`test/e2e/fenster.e2e.ts`) |
| `node --import ./test/fixtures/alwaysInShell.ts --test test/e2e/<Datei>` | Lässt einen Ablauf am Testkonto im Lexware-Bereich der Anwendung laufen statt in Chrome. Mit `BELEGRITTER_ZUSEHEN=1` arbeitet er in der verkleinerten Seite, die der Nutzer sieht, sonst in der unsichtbaren |
| `npm run test:koppeln` | Koppelt ein Handy mit der verpackten Anwendung: Bei geschlossenem Fenster antwortet sie dem Handy weiter und lässt sich über das Menü beenden, nach einem Neustart ist es noch da, nach dem Entfernen bleibt es draußen, und nichts davon liegt lesbar auf der Festplatte. Unter Linux ohne Schlüsselspeicher muss das Koppeln abgelehnt werden. Vermittler und Handy-Seite laufen auf demselben Rechner; ihre Adressen stehen nur in der Kopie für den Test. Den Schlüsselbund ersetzt eine Attrappe, außer auf dem Mac von GitHub |
| `npm run test:szenarien` | Die Szenarien für Belege aus [testszenarien.md](testszenarien.md) im Testkonto: 32 Belege hochladen, erkennen lassen, entscheiden, buchen, zurücklesen. Dauert rund vier Minuten, braucht `BELEGRITTER_TESTKONTO_KEY_FILE` |
| `npm run test:berichtigen` | Eine falsche Regel ändern und ihre Buchung im Testkonto berichtigen, dazu Regelvorschläge aus dem Bestand. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` |
| `npm run test:ordner` | Belege aus dem Ordner ins Testkonto hochladen: PDF, JPG und PNG kommen an, nichts kommt doppelt, und nach einem Abbruch findet Belegritter den Beleg wieder. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und legt je Lauf fünf Belege an |
| `npm run test:rechnung` | Nimmt Lexware Rechnungen und Angebote so an, wie Belegritter sie gerechnet hat? Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und legt je Lauf zwei Kontakte, sieben Entwürfe und ein fertiges Angebot an und macht daraus Rechnung, Auftragsbestätigung und Lieferschein |
| `npm run test:erechnung` | ZUGFeRD und XRechnung (UBL und CII) aus dem Ordner hochladen, aus ihren Daten lesen, buchen und zurücklesen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und legt je Lauf drei Belege an |
| `npm run test:letztesmal` | Im Testkonto ein Angebot und eine Rechnung wie beim letzten Mal schreiben, für einen neuen Kunden, einmal mit angepassten Texten und einmal mit geänderter Menge, anderem Preis und Rabatt. Kommt Lexware auf die Summe, die Belegritter vorher zeigt? Legt je Lauf einen Kontakt und sechs Belege an. Braucht kein Fenster. |
| `npm run test:unterbrechung` | Im Testkonto eine Antwort verlieren, mitten in einer Anfrage und mitten im Fenster anhalten und dem Fenster das Internet nehmen. Steht danach alles genau einmal da? Legt je Lauf vier Kontakte und ein Angebot an. Braucht ein angemeldetes Fenster. |
| `npm run test:entwurf` | Im Testkonto Entwürfe von Rechnung und Angebot ändern: Mengen, Preise, Positionen und Rabatte, netto und brutto. Steht danach alles so in Lexware, und bleibt es ein Entwurf? Legt je Lauf zwei Belege an. Braucht das angemeldete Fenster. |
| `npm run test:fertigstellen` | Im Testkonto Entwürfe von Rechnung, Angebot, Auftragsbestätigung, Lieferschein und Gutschrift fertigstellen, ohne sie zu verschicken. Hält er an, wenn Lexware Angaben vermisst? Legt je Lauf fünf Belege an. Braucht das angemeldete Fenster. |
| `npm run test:loeschen` | Im Testkonto Entwürfe von Rechnung, Angebot, Auftragsbestätigung, Lieferschein und Gutschrift und einen doppelten Eingangsbeleg anlegen und wieder löschen. Kennt Lexware sie danach nicht mehr, und ist der andere Eingangsbeleg noch da? Der bleibt je Lauf liegen. Braucht das angemeldete Fenster. |
| `npm run test:betrieb` | Liest im Testkonto aus den Einstellungen von Lexware, was für ein Betrieb das ist, und den Tarif. Ändert nichts |
| `npm run test:kontaktdaten` | Im Testkonto einen Kontakt anlegen und seine Angaben ändern, nur über die Public API. Legt je Lauf zwei Kontakte an. |
| `npm run test:kasse` | Im Testkonto privates Geld in die Kasse legen und herausnehmen, einen Beleg und eine Einnahme bar bezahlen einen Eintrag stornieren und die Einnahmen eines Tages buchen. Legt je Lauf vier Belege und fünf Kasseneinträge an. Braucht ein angemeldetes Fenster und ein eröffnetes Kassenbuch. |
| `npm run test:steuern` | Im Testkonto sechs erfundene Abbuchungen ans Finanzamt einlesen und jede ihrer Steuer zuordnen. Übermittelt wird nichts |
| `npm run test:kontakte` | Im Testkonto doppelte Kontakte archivieren und zurückholen. Legt je Lauf vier Kontakte und einen Beleg an, die Kontakte liegen danach im Archiv. Braucht ein angemeldetes Fenster. |
| `npm run test:ausblenden` | Im Testkonto einen doppelten Umsatz ausblenden und wieder einblenden. Legt je Lauf zwei Umsätze an. Braucht ein angemeldetes Fenster. |
| `npm run test:reklamation` | Im Testkonto die E-Mail zu einer fehlerhaften E-Rechnung lesen, ohne sie zu verschicken. Legt je Lauf zwei Belege an. |
| `npm run test:serie` | Im Testkonto aus einer Rechnung eine Serie machen, die nur Entwürfe anlegt, sie anhalten und fortsetzen. Legt je Lauf einen Kunden, eine Rechnung und eine Serienvorlage an. |
| `npm run test:abschlag` | Im Testkonto einen Abschlag mit und ohne Angebot schreiben und nach der Zahlung die Schlussrechnung. Verschickt nichts. Legt je Lauf einen Kunden, zwei Angebote und vier Rechnungen an. |
| `npm run test:kontostand` | Im Testkonto die Salden von Bank und Kasse mit Umsätzen und Kassenbuch vergleichen und einen Beleg als privat bezahlt erfassen und das zurücknehmen. Legt je Lauf einen Beleg an. |
| `npm run test:steuerbeleg` | Im Testkonto Belege für Vorauszahlungen anlegen, eine Abbuchung zuordnen, eine Rate als privat bezahlt erfassen und eine Umsatzsteuer-Voranmeldung buchen. Legt je Lauf drei Belege und einen Umsatz an. |
| `npm run test:eigenbeleg` | Im Testkonto eine Ausgabe ohne Beleg mit einem Eigenbeleg buchen. Legt je Lauf einen Beleg an. |
| `npm run test:verpflegung` | Im Testkonto eine Verpflegungspauschale als Eigenbeleg buchen und als privat bezahlt erfassen. Legt je Lauf einen Beleg an. |
| `npm run test:fahrt` | Im Testkonto eine Fahrt mit dem privaten Auto buchen, als Ausgabe und Privateinlage, mit Eigenbeleg. Legt je Lauf zwei Belege an. |
| `npm run test:mahnung` | Im Testkonto eine Rechnung erinnern, mit Gebühr mahnen, die E-Mail ansehen, ohne sie zu senden, und die Zahlung samt Gebühr verknüpfen. Legt je Lauf eine Rechnung, zwei Schreiben und einen Umsatz an. |
| `npm run test:auszahlung` | Im Testkonto zwei Sammelauszahlungen zuordnen, eine mit Gebühr, eine mit Gutschrift und Gebührenbeleg, durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf drei Rechnungen, eine Gutschrift, einen Beleg und zwei Umsätze an. |
| `npm run test:verrechnung` | Im Testkonto eine Rechnung und eine Gutschrift mit einer einzigen Zahlung bezahlen, beim Lieferanten und beim eigenen Kunden, durch denselben Arbeitsplatz wie in der Anwendung. Ist die Rechnung danach bezahlt und die Gutschrift verrechnet? Legt je Lauf zwei Rechnungen, zwei Gutschriften und zwei Umsätze an. |
| `npm run test:kreditrate` | Im Testkonto eine Kreditrate mit einem einzigen Ja auf Zinsen und Tilgung buchen. Stehen danach beide Teile am Umsatz? Legt je Lauf einen Umsatz an. |
| `npm run test:ausbuchen` | Im Testkonto eine Rechnung als uneinbringlich ausbuchen, die eine Hälfte ist schon bezahlt. Ist danach nichts mehr offen? Legt je Lauf eine Rechnung und einen Umsatz an. |
| `npm run test:angebot-antwort` | Im Testkonto ein Angebot als angenommen und danach doch als abgelehnt eintragen. Legt je Lauf ein Angebot an. |
| `npm run test:rueckzahlung` | Im Testkonto eine zu hohe Zahlung, eine doppelte und eine Rücklastschrift mit Gebühr buchen, durch denselben Arbeitsplatz wie in der Anwendung. Legt je Lauf zwei Rechnungen und sieben Umsätze an. |
| `npm run test:teilzahlung` | Im Testkonto eine Anzahlung als Teilzahlung verknüpfen und danach den Rest. Braucht ein angemeldetes Fenster. |
| `npm run test:umbuchung` | Im Testkonto Geld zwischen zwei eigenen Konten und zwischen Bank und Kasse umbuchen, beide Richtungen. Legt je Lauf vier Umsätze und zwei Einträge in der Kasse an. |
| `npm run test:stornieren` | Im Testkonto eigene Rechnungen stornieren und neu anlegen, ganz und zum Teil gutschreiben, auch zu einer bezahlten. Verschickt wird nichts. Braucht ein angemeldetes Fenster. |
| `npm run test:ansehen` | Lässt sich zeigen, was in Lexware liegt? Öffnet von jeder Belegart die neuesten Belege und dazu XRechnungen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE`, ändert nichts. Die XRechnungen legt `test:erechnung` an |
| `npm run test:app` | Die App im Testkonto, bedient wie von einem Nutzer: Beleg auswählen und hochladen, buchen lassen, Rückfrage beantworten, Zahlung verknüpfen, private Abbuchung bestätigen, eine versäumte Zahlung und die ungeprüften Belege eines Monats gemeldet bekommen, im Logbuch nachsehen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE`, `BELEGRITTER_KI` und `BELEGRITTER_KI_SCHLUESSEL`, ein angemeldetes Fenster, die Modelle und eine gebaute App (`npm run app:bauen`). Legt je Lauf einen Beleg und drei Umsätze an |
| `npm run test:bwa` | Die BWA für ein Quartal, einen Monat und ein Vorjahr aus dem Testkonto holen und in der Datei nachlesen, ob der Zeitraum stimmt. Braucht ein angemeldetes Fenster, ändert nichts |
| `npm run test:geschaeftsessen` | Im Testkonto ein Geschäftsessen buchen und nachsehen, ob Anlass und Teilnehmer in der Beschreibung stehen, auch in voller Länge. |
| `npm run test:ueberweisung` | Im Testkonto eine Überweisung zu einem Beleg vorbereiten, am Beleg nachsehen und eine zweite ablehnen. An eine Bank geht nichts, es ist keine angebunden. Braucht ein angemeldetes Fenster. |
| `npm run test:dauerbeleg` | Eine regelmäßige Ausgabe im Testkonto als Entwurf eines Dauerbelegs anlegen und in der Liste nachsehen. Aktiviert wird nichts. Braucht ein angemeldetes Fenster |
| `npm run test:export` | Den Export für die Steuerkanzlei aus dem Testkonto holen: Sind alle gebuchten Belege des Monats darin, und bleibt alles unfestgeschrieben? Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster. Legt keine Belege an |
| `npm run test:mappe` | Eine Belegmappe aus dem Testkonto zusammenstellen und die Dateien nachzählen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE`, ändert nichts |
| `npm run test:oberflaeche` | Hat Lexware an einer wichtigen Stelle die Oberfläche geändert? Geht die Aktionen in Lexware mit dem echten Programmcode bis vor den letzten Klick, auch bis vor das Senden einer E-Mail, und sieht für Fenster, die es im Testkonto nicht gibt, im ausgelieferten Programm von Lexware nach. Nicht dabei: Barzahlung eines Belegs, Einnahme in der Kasse, Teilzuordnung und was nach dem letzten Klick kommt; das prüfen `test:umsaetze`, `test:export` und `test:dauerbeleg`. Dauert unter einer Minute. Legt nur an, wenn ein offener Umsatz oder sein Beleg fehlt. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster |
| `npm run test:umsaetze` | Die Szenarien E1 bis E12 im Testkonto: Umsätze einlesen, zuordnen, verknüpfen, Barzahlung eintragen, alles zurücklesen. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster (`npm run login:testkonto`) |
| `npm run test:paypal` | E13 und E14 im Testkonto: einen erfundenen Bericht von PayPal einlesen, die Auszahlung als Geldtransit und die Gebühr buchen. Braucht dort das Konto *PayPal Ritterberg* (PayPal ohne Online-Anbindung). |
| `npm run test:pannen` | Verbindungsabbruch, gleichzeitige Änderung, abgelaufene Anmeldung und bezahlter Beleg im Testkonto. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und ein angemeldetes Fenster (`npm run login:testkonto`) |
| `npm run test:einrichtung` | Der erste Start der Desktop-Anwendung auf einem leeren Rechner: falscher und richtiger Schlüssel, Begrüßung, Belegordner, Texterkennung laden, Neustart ohne neue Eingabe. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und Internet, liest im Testkonto nur. `BELEGRITTER_PROGRAMM` nennt wahlweise die verpackte Anwendung |
| `npm run test:handy` | Der Zugang vom Handy über die ganze Strecke im Browser: koppeln, Belege ansehen, wiederkommen, entfernt werden. Dazu ein Handy, das seinen Schlüssel nicht speichern kann, ein abgelehntes, die App auf dem iPhone-Startbildschirm, hier nur nachgestellt, und Benachrichtigungen mit dem echten Empfänger, aber ohne Push-Dienst. Geht bei offener App eine neue Fassung online, lädt sie sich neu; dafür entsteht die Oberfläche ein zweites Mal. Auf sieben Geräten von 320 Pixel bis Tablet passt jede Seite ins Bild. Baut vorher die Oberfläche, braucht kein Testkonto und keine KI. Läuft auch auf GitHub (`handy.yml`). Scheitert ein Schritt am Rechner, hält das Protokoll fest, ob der Server oder der Browser steht und worauf die Seite wartet; von Adressen steht dort nur der Pfad |
| `npm run test:iphone` | Dieselbe Strecke auf einem iPhone im Simulator, bedient wie mit dem Finger: in Safari koppeln, nach der eigenen Anleitung auf den Startbildschirm legen, dort ohne Frage verbunden sein, App beenden, Funkloch, Hintergrund, Benachrichtigungen erlauben, entfernt werden. Nur auf einem Mac mit Xcode. Auf dem eigenen Rechner nur, um einen Fehler zu suchen, denn der Simulator lastet ihn aus. Läuft auf GitHub (`handy.yml`) auf einem kleinen und einem großen iPhone und mit zwei Fassungen von iOS. Kamera und Mobilfunk gibt es dort nicht, und ob eine Benachrichtigung über Apple ankommt, zeigt nur ein echtes iPhone. Vor dem ersten Tipp auf *Handy koppeln* wartet der Test, bis die Seite fertig geladen ist, und jeder Lauf nennt den Abstand. Dort wartet er auch eine feste Sekunde, als einzige Stelle: Woran ein zu früher Tipp scheitert, ist offen, also gibt es keinen Zustand, auf den er warten könnte. Ein Tipp, während sie noch lädt, bleibt ungeprüft. Die Seite am Rechner bleibt währenddessen offen, und Nachrichten gehen ohne sie an den Server, denn neben dem Simulator reagiert sie auf den kleinen Macs von GitHub nicht verlässlich. Bei einem Fehler steht der Zustand von Server, Vermittler und Browser im Protokoll, in den Zeilen mit `ZUSTAND` |
| `npm run test:ocr` | Liest die echte Texterkennung zehn frisch verrauschte Scans, acht Kassenbons als Foto und ein Scan-PDF? Braucht die Modelle (`npm run modelle -- data/modelle`) oder den Ordner aus `BELEGRITTER_MODELLE` |
| `npm run test:e2e` | Ende zu Ende im Testkonto: zehn frisch verrauschte Scans hochladen, erkennen lassen, nach Regeln einordnen, einen mit zwei Steuersätzen buchen und zurücklesen; dazu eine Einnahme anlegen und in offenen Rechnungen und Monatsüberblick wiederfinden, ebenso eine festgeschriebene Rechnung mit Teilgutschrift. Außerdem der ganze Ablauf: drei Rechnungen bestätigen, die vierte läuft allein, der Ausreißer wird zur Rückfrage; dafür braucht es die Modelle der Texterkennung. Braucht `BELEGRITTER_TESTKONTO_KEY_FILE` und legt bei jedem Lauf sechzehn Belege, zwei Rechnungen, eine Gutschrift und zwei Zahlungserinnerungen an |

**Was hinausgeht:** `test/hinaus.test.ts` ruft jedes Werkzeug des Assistenten einmal auf und legt in alle Ergebnisse eine Person, eine E-Mail-Adresse, eine Telefonnummer und eine IBAN. In der fertigen Anfrage an das Modell dürfen davon nur Platzhalter stehen. Ein neues Werkzeug ist von selbst dabei.

Alle Belege entstehen aus `testdaten/belege.ts`: als PDF (`erzeugen.ts`) und als Scan in drei Stufen (`scans.ts`). `test/fixtures/scan-ocr.json` (Apple Vision) und `scan-ppocr.json` (PP-OCRv6) enthalten die aufgezeichnete Ausgabe echter Texterkennungen samt Lesefehlern, damit die Auswertung überall ohne Texterkennung prüfbar ist.

## Pflichtfälle

Diese Fälle hat jede schreibende Funktion, bevor sie ausgeliefert wird. Für das Buchen über die API stehen 1 bis 3 in `test/logbook.test.ts`, für Rückfragen stehen 6, 7 und 15 in `test/questionStore.test.ts`. Für 5 steht das Captcha in `test/openLexware.test.ts`, für 11 stehen die Ausgaben in `test/architektur.test.ts` und `test/rhythm.test.ts`, für 16 der volle Datenträger in `test/words.test.ts` und `test/logbook.test.ts`, Netz und Ruhezustand in `test/words.test.ts` und `test/rhythm.test.ts`. 14 gilt für Regeln und Rückfragen, das Logbuch hat bisher nur eine Fassung:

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
- **`npm test` spricht nicht mit dem Internet.** Jeder Versuch scheitert (`test/noInternet.ts`). Nur die Tests mit eigenem Befehl erreichen das Testkonto.
- **Kurze Fristen in `npm test`.** Viele Tests prüfen, was geschieht, wenn in Lexware etwas ausbleibt. Auf die nachgebauten Seiten wartet der Browser dabei kürzer als in der Anwendung (`test/shortWaits.ts`), sonst bestünde der Lauf vor allem aus Warten. Am Testkonto gelten die vollen Fristen.
- **Feste Uhrzeit, fester Zufall.** Kein Warten auf Verdacht, sondern auf ein Ereignis. Dieselbe Regel gilt für die Automation der Lexware-Oberfläche ([`CLAUDE.md`](../CLAUDE.md#code-und-doku)).
- **Jeder behobene Fehler bekommt einen Test,** der ohne die Behebung scheitert.
- **Abdeckung:** `npm test` durchläuft 88 % der Zweige (`node --test --experimental-test-coverage`, 25.12.2026). Sie sinkt nicht. Die Zahl sagt nur, was gelaufen ist, nicht, was geprüft ist.
- **Wer prüft die Tests?** Ein eingebauter Fehler muss einen Test rot machen: eine Sperre entfernen, einen Betrag vertauschen, eine Meldung verschlucken. Bleibt alles grün, fehlt ein Test.
- Ein Test, der nur manchmal grün ist, ist kaputt und wird sofort repariert.

## CI

Jeder Pull Request und jeder Stand auf `main` läuft durch `.github/workflows/ci.yml`. Rot heißt: nicht mergen, nicht ausliefern.

- **Linux und Windows:** Typprüfung, Prüfskripte und `npm test`. Die Tests verteilen sich je auf drei Rechner (`npm test -- --teil 1/3`, `scripts/share.ts`), zusammen laufen alle. Die Oberfläche prüft Linux allein.
- **Installer:** Setup-EXE, das Paket für Ubuntu und AppImage werden gebaut. Setup-EXE und Paket werden wie beim Nutzer installiert, aber ohne Fragen. Die installierte Anwendung wird mit `test:start` geöffnet, mit `test:koppeln` mit einem Handy gekoppelt und am Ende wieder entfernt (`scripts/tryInstaller.sh`).
- **macOS** läuft erst vor einer Veröffentlichung (`.github/workflows/release.yml`): `npm test` und Bau des DMG.
- Den Browser für die nachgebauten Seiten bringt `ubuntu-latest` mit ([Liste der Programme](https://github.com/actions/runner-images/blob/main/images/ubuntu/Ubuntu2604-Readme.md)).
- Jobs haben nur Leserechte und keine Schlüssel. Ein Pull Request führt fremden Code aus.
- GitHub Actions sind auf den Commit festgelegt, Pakete auf exakte Versionen mit Lockfile; installiert wird mit `npm ci`.
- Bekannte Sicherheitslücken in ausgelieferten Paketen, auch in Electron, blockieren eine Veröffentlichung. Lücken in reinen Bauwerkzeugen werden einzeln bewertet und mit Begründung festgehalten.
- TypeScript läuft streng (`strict`, `noUncheckedIndexedAccess`), `any` ist ein Fehler.
- Schlüssel zum Signieren liegen nur in der geschützten Umgebung für Veröffentlichungen, nie in Pull Requests.
