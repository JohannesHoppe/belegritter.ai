# Architektur: Leitplanken

Stand: 2026-12-23. Das hier sind die Entscheidungen, nach denen wir bauen.

## 0. Läuft nur beim Nutzer, kein Server von uns

Belegritter ist eine **lokale Anwendung für Windows, macOS und Linux**: ein kleiner Server auf dem Rechner der Person, die sie benutzt, bedient über eine Web-App am selben Rechner oder [vom Handy](#8-oberfläche-am-desktop-und-am-handy). Es gibt keinen Server des Projekts, über den Buchhaltungsdaten laufen: kein Backend, kein Konto bei uns, keine Synchronisation, keine Telemetrie.

Warum: Buchhaltungsdaten sind hochsensibel, und ein zentraler Server wäre ein Honigtopf. Daten, die wir nie bekommen, können bei uns weder verloren gehen noch missbraucht werden. Nutzer müssen uns nicht vertrauen, sondern nur dem Code, den sie lesen können (siehe Open Source in [CLAUDE.md](../CLAUDE.md)).

Folgen:

- **KI nach Wahl des Nutzers, Europa zuerst:** Modell, Anbieter und Standort sind austauschbar; welche Anbieter wir empfehlen und wovor wir warnen, steht in [datenschutz.md](datenschutz.md). Aufgaben gehen entweder an ein lokales Modell auf dem eigenen Rechner oder an einen Cloud-Anbieter (z. B. Anthropic, OpenAI) mit dem **eigenen Schlüssel des Nutzers**. Die Verbindung läuft direkt vom Rechner des Nutzers zum Anbieter, nie über uns. Welche Daten an einen Cloud-Anbieter gehen, entscheidet der Nutzer bewusst; die Anwendung zeigt vorher an, was gesendet wird. Texterkennung läuft immer lokal, in die Cloud gehen nur bereinigte Textfelder ([datenschutz.md](datenschutz.md#weg-eines-belegs)).
- **Zugangsdaten bleiben lokal:** Lexware-API-Schlüssel, KI-Schlüssel und die Browser-Sitzung liegen im Schlüsselbund bzw. Profil des Betriebssystems, nie in Dateien des Projekts.
- **Keine Verbindungen, die der Nutzer nicht kennt:** Die Anwendung spricht nur mit Lexware, mit dem gewählten KI-Anbieter und, falls eingerichtet, mit der Bank. Auch Update-Prüfungen und Absturzberichte dürfen keine Buchhaltungsdaten enthalten und müssen abschaltbar sein.
- **Webhooks:** Lexware stellt Webhooks nur an öffentlich erreichbare HTTPS-Adressen zu ([Kochbuch Public API](https://developers.lexware.io/cookbooks/public-api/)). Eine lokale Anwendung hat keine solche Adresse; sie fragt Änderungen deshalb bei Bedarf selbst ab (z. B. über `updatedDateFrom` der `voucherlist`), sparsam und im Rahmen des Rate Limits.

## 1. Lexware Office bleibt der Datenspeicher

Alle Belege, Kontakte, Kategorien und Zuordnungen leben in Lexware Office. Belegritter ist kein zweites Buchhaltungssystem, sondern ein Werkzeug, das **die Daten in Lexware verbessert**. Eigene Daten hält der Harness nur als Regeln, Zwischenspeicher, Protokoll der KI-Anfragen und [Logbuch](#7-logbuch-jede-aktion-bleibt-nachvollziehbar).

Folge: Jede Aktion endet als Änderung in Lexware, und der Nutzer kann jederzeit in der normalen Lexware-Oberfläche nachsehen, was passiert ist.

## 2. Der Bestand ist der erste Anwendungsfall

Viele Belege liegen längst in Lexware, oft über die Lexware-Scan-App eingespielt, von der Lexware-Erkennung vorbelegt und nur halb gut katalogisiert. Der Harness muss deshalb zuerst **vorhandene Belege lesen, bewerten und korrigieren** können, nicht nur neue Belege einspielen. Der Scan-Workflow selbst bleibt, wie er ist: Scannen in der App ist bequem, der Harness setzt danach an.

## 3. Hauptzugang ist die Weboberfläche

Public API und Lexware-MCP decken nur einen Teil der Funktionen ab (siehe [machbarkeit.md](machbarkeit.md)): kein Zugriff auf Kontoumsätze, keine Zuordnungen, kein „Privat bezahlt“, und bei Ausgabenbelegen ist offen, was sich ändern lässt. Der Harness bedient deshalb die Lexware-Weboberfläche, so wie es der Nutzer selbst täte.

| Zugang | Wofür | Eigenschaften |
|---|---|---|
| **Weboberfläche** (Browser-Automation in der eigenen, eingeloggten Sitzung des Nutzers) | Belege und Kontoumsätze lesen, zuordnen, korrigieren | kann alles, was der Nutzer kann; braucht keinen API-Schlüssel; fragil, weil sich die Oberfläche jederzeit ändern kann |
| **Public API** (wahlweise) | Ergänzung, wo sie schneller oder stabiler ist, etwa Bestandslisten | dokumentiert, Rate Limit 2/s, setzt die Version XL und einen eigenen Schlüssel voraus |

Regeln für den Browser-Zugang:

- Nur die sichtbare Oberfläche lesen und bedienen, keine internen Datenabrufe aufrufen oder mitlesen.
- Gesteuert wird das installierte Chrome über Playwright, mit eigenem Profil und wahlweise sichtbar oder unsichtbar.
- Der Nutzer meldet sich selbst an. Der Harness fragt nie nach dem Passwort und speichert es nicht.
- Eine Aktion nach der anderen, im Tempo eines Menschen. Schutzmaßnahmen werden nicht umgangen: Bei Captcha, Abmeldung oder unerwarteter Seite hält der Harness an und meldet sich.
- Nach jedem Schreiben liest der Harness den Wert aus der Oberfläche zurück und vergleicht ihn mit der Freigabe.

## 4. Fachliche Werkzeuge, fest eingebaut

Der Agent klickt nicht frei durch die Seiten. Er bekommt fest eingebaute fachliche Werkzeuge, etwa *offene Belege mit Status zu prüfen*, *Kontoumsätze ohne Zuordnung*, *Beleg korrigieren*. Welcher Zugang dahintersteckt, ist ein Implementierungsdetail. Ändert Lexware die Oberfläche, wird nur das betroffene Werkzeug angepasst. Ein eigener MCP-Server ist dafür nicht nötig.

Vorbilder aus den Community-Servern (siehe [mcp-server.md](mcp-server.md)): nur lesend als Standard, Trockenlauf vor jedem Schreiben, Protokoll jedes Aufrufs, gestufte Rechte.

## 5. Regeln in Klartext, getrennt vom Code

Das Wissen über das eigene Geschäft (*der Telefonanbieter ist immer Telekommunikation*, *Kaffee von der Tankstelle ist privat*, *sehr große Rechnung vom Steuerberater ist der Jahresabschluss*) steht in lesbaren Textdateien. Jede Regel besteht aus dem Satz des Nutzers und wenigen Angaben, nach denen der Kern sie ohne KI anwendet:

```markdown
# Jahresabschluss
Eine sehr große Rechnung vom Steuerbüro ist der Jahresabschluss.

Lieferant: Steuerbüro Federkiel
Ab: 1.000 €
Kategorie: Jahresabschluss
Selbstständig: ja
```

- `Lieferant` und `Kategorie` sind Pflicht. `Ab` und `Bis` begrenzen den Bruttobetrag des Belegs, `Wörter` die Positionen, für die die Regel gilt.
- Ohne `Selbstständig: ja` fragt der Harness bei jedem Treffer.
- Die genauere Regel geht vor. Sind zwei gleich genau und verschiedener Meinung, fragt er.
- Eine Datei, die er nicht vollständig versteht, lehnt er ab und nennt die Regel.

Dazu kommt der Vergleich mit den Rechnungen desselben Lieferanten in derselben Kategorie. Weniger als drei davon, mehr als das Doppelte der höchsten oder weniger als die Hälfte der niedrigsten: Der Harness fragt nach, statt zu buchen. Ebenso fragt er bei Dubletten, neuer IBAN, unstimmiger Summe, auffälligem Datum und fehlenden Angaben. Der Code steht in `src/core/rules.ts` und `src/core/decide.ts`, ein vollständiges Beispiel in `testdaten/regeln.md`.

Die Regeln eines echten Nutzers sind private Daten (Lieferanten, Beträge, Gewohnheiten) und gehören **nicht** ins öffentliche Repo. Das Repo liefert Format, Beispiele und Code; die eigenen Regeln liegen in einem ausgeschlossenen Verzeichnis oder außerhalb des Repos.

## 6. Eindeutiges selbstständig, bei Zweifeln fragen

**Zugriffe** richtet der Nutzer einmal ein: Anmeldung bei Lexware, Ordner für Belege, wahlweise ein Postfach nur zum Lesen, KI-Anbieter, gekoppeltes Handy. **Rückfragen** zu einzelnen Belegen gibt es nur, wo sie nötig sind:

| Fall | Verhalten |
|---|---|
| Eine als *selbstständig* markierte Regel passt eindeutig, der Betrag ist wie üblich | ausführen, erscheint in der Tagesübersicht |
| Die Regel ist neu | die ersten Treffer zeigen und bestätigen lassen; danach kann der Nutzer sie auf *selbstständig* stellen |
| Keine Regel passt, oder mehrere widersprechen sich | fragen und anbieten, aus der Antwort eine Regel zu machen |
| Ausreißer, etwa ein ungewöhnlich hoher Betrag | immer fragen |
| Festschreiben | immer fragen, auch gesammelt; festgeschriebene Buchungen sind nach GoBD nicht rücknehmbar |

Ob gefragt wird, entscheidet der Code des Werkzeugs, nicht das Modell. Offene Rückfragen liegen in der eigenen Datenbank und überstehen jeden Neustart. Überweisen, Mails verschicken und Belege löschen kann Belegritter nicht; dafür gibt es keine Werkzeuge.

## 7. Logbuch: jede Aktion bleibt nachvollziehbar

Jede Änderung, die Belegritter in Lexware vornimmt, steht dauerhaft in einem Logbuch, gleich ob der Agent sie selbstständig ausgeführt oder der Nutzer sie bestätigt hat. Wer Wochen später eine falsche Buchung entdeckt, findet dort, was wann warum geschehen ist. Das Logbuch ist eine Kernfunktion und etwas anderes als das Gedächtnis des Agenten, der Chatverlauf und das Protokoll der KI-Anfragen: Es enthält nur die tatsächlichen Aktionen in Lexware.

| Angabe | Beispiel (erfunden) |
|---|---|
| Zeitpunkt | 12.03., 14:05 Uhr |
| Beleg oder Umsatz | Telefonrechnung März, 39,90 € |
| Aktion mit Wert vorher und nachher | Kategorie: *Sonstiges* → *Telekommunikation* |
| Auslöser | selbstständig nach Regel *Telefonanbieter* im damaligen Wortlaut, oder vom Nutzer bestätigt, am Desktop oder am Handy |
| Begründung | *Lieferant erkannt, Betrag wie üblich* |
| Modell, falls beteiligt | Name und Anbieter |
| Ergebnis | gelungen und zurückgelesen, fehlgeschlagen oder unklar |

Regeln:

- **Ohne Eintrag keine Aktion.** Die Absicht wird gespeichert, bevor der Harness in Lexware schreibt, das Ergebnis danach. Lässt sich die Absicht nicht speichern, unterbleibt die Aktion. Bricht das Programm dazwischen ab, bleibt eine Absicht ohne Ergebnis stehen; der Harness prüft dann in Lexware, was gilt, statt die Aktion zu wiederholen.
- **Die Werkzeuge schreiben, nicht das Modell.** Den Eintrag erzeugt der Code, der die Aktion ausführt. Das Modell kann ihn weder auslassen noch formulieren; nur seine Begründung wird als solche gekennzeichnet übernommen.
- **Nur anhängen.** Einträge werden nie geändert oder gelöscht, auch nicht automatisch nach einer Frist. Eine Korrektur ist ein neuer Eintrag, der auf den alten verweist. Die Datenbank selbst lehnt Ändern, Löschen und Ersetzen ab. Das schützt vor Fehlern des Programms, nicht vor jemandem mit Zugriff auf die Datei.
- **Befragbar.** Der Agent darf das Logbuch lesen, damit Fragen wie *Was wurde letzte Woche automatisch gebucht?* eine Antwort aus echten Einträgen bekommen. Suche und Filter in der Oberfläche funktionieren auch ohne KI.
- **Grundlage für Korrekturen.** Weil der Wert vorher gespeichert ist, lassen sich alle Aktionen einer fehlerhaften Regel finden und Korrekturen vorschlagen, soweit Lexware die Änderung noch zulässt.
- **Lokal.** Das Logbuch liegt in einer Datenbank auf dem Rechner des Nutzers und gehört in die Datensicherung. Fragt der Nutzer den Agenten danach, gelten für die gelesenen Einträge dieselben Regeln wie für jede KI-Anfrage ([datenschutz.md](datenschutz.md)).

Grenze: Das Logbuch kennt nur, was Belegritter tut. Was der Nutzer oder die Lexware-Automatik direkt in Lexware ändert, steht nicht darin.

## 8. Oberfläche am Desktop und am Handy

Die Oberfläche ist eine **Web-App in Angular**, dieselbe für Desktop und Handy. Unterwegs zeigt sie offene Rückfragen als Karten mit Beleg, Vorschlag und Begründung. Gesprochene Fragen und Antworten erkennt ein lokales Modell auf dem Rechner des Nutzers; ausgelöst wird eine Buchung erst durch Antippen, nicht durch Sprache allein.

Zwischen Server und Oberfläche liegen zwei getrennte Schnittstellen:

| Schnittstelle | Wofür |
|---|---|
| **[AG-UI](harness.md#ag-ui-zwischen-server-und-oberfläche)** | das Gespräch mit dem Agenten: Text, Werkzeugaufrufe, Rückfragen im laufenden Gespräch |
| **eigene HTTP-Schnittstelle** | alles, was ohne Gespräch und ohne KI funktioniert: offene Rückfragen, Logbuch, Regeln, Einstellungen |

Damit sind beide Seiten austauschbar: Der Harness lässt sich wechseln, ohne die Oberfläche anzufassen, und eine andere Oberfläche braucht nur diese beiden Schnittstellen. Fachlogik gehört deshalb nie in die Oberfläche.

Der Weg vom Handy zum Rechner darf über keinen Dienst laufen, der Inhalte mitlesen kann. Vermittlungsserver, die nur verschlüsselte Daten weiterreichen, sind zulässig und werden dem Nutzer genannt.

## Offene Fragen zur Architektur


1. Wie läuft die Anmeldung für den Browser-Zugang (Zwei-Faktor, Sitzungsdauer), und wie bleibt die Sitzung lokal beim Nutzer, ohne dass Zugangsdaten im Harness landen?
2. Wie erscheinen Belege aus der Scan-App in der API (Status, Dateien, welche Felder vorbelegt)?
3. Welche Verbindung nutzt das Handy unterwegs, und wie wird es gekoppelt?
4. Wie erkennt der Harness zuverlässig, dass sich die Oberfläche geändert hat, bevor er etwas Falsches liest oder schreibt?
