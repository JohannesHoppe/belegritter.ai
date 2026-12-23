# Architektur: Leitplanken

Stand: 2026-12-23. Noch kein Code, das hier sind die Entscheidungen, nach denen wir bauen.

## 0. Läuft nur beim Nutzer, kein Server von uns

lex-harness ist eine **lokale Desktop-Anwendung für Windows, macOS und Linux**. Sie läuft ausschließlich auf dem Rechner der Person, die sie benutzt. Es gibt keinen Server des Projekts, über den Buchhaltungsdaten laufen: kein Backend, kein Konto bei uns, keine Synchronisation, keine Telemetrie.

Warum: Buchhaltungsdaten sind hochsensibel, und ein zentraler Server wäre ein Honigtopf. Daten, die wir nie bekommen, können bei uns weder verloren gehen noch missbraucht werden. Nutzer müssen uns nicht vertrauen, sondern nur dem Code, den sie lesen können (siehe Open Source in [CLAUDE.md](../CLAUDE.md)).

Folgen:

- **KI nach Wahl des Nutzers, Europa zuerst:** Modell, Anbieter und Standort sind austauschbar; welche Anbieter wir empfehlen und wovor wir warnen, steht in [datenschutz.md](datenschutz.md). Aufgaben gehen entweder an ein lokales Modell auf dem eigenen Rechner oder an einen Cloud-Anbieter (z. B. Anthropic, OpenAI) mit dem **eigenen Schlüssel des Nutzers**. Die Verbindung läuft direkt vom Rechner des Nutzers zum Anbieter, nie über uns. Welche Daten an einen Cloud-Anbieter gehen, entscheidet der Nutzer bewusst; die Anwendung zeigt vorher an, was gesendet wird. Texterkennung läuft immer lokal, in die Cloud gehen nur bereinigte Textfelder ([datenschutz.md](datenschutz.md#weg-eines-belegs)).
- **Zugangsdaten bleiben lokal:** Lexware-API-Schlüssel, KI-Schlüssel und die Browser-Sitzung liegen im Schlüsselbund bzw. Profil des Betriebssystems, nie in Dateien des Projekts.
- **Keine Verbindungen, die der Nutzer nicht kennt:** Die Anwendung spricht nur mit Lexware, mit dem gewählten KI-Anbieter und, falls eingerichtet, mit der Bank. Auch Update-Prüfungen und Absturzberichte dürfen keine Buchhaltungsdaten enthalten und müssen abschaltbar sein.
- **Webhooks:** Lexware stellt Webhooks nur an öffentlich erreichbare HTTPS-Adressen zu ([Kochbuch Public API](https://developers.lexware.io/cookbooks/public-api/)). Eine lokale Anwendung hat keine solche Adresse; sie fragt Änderungen deshalb bei Bedarf selbst ab (z. B. über `updatedDateFrom` der `voucherlist`), sparsam und im Rahmen des Rate Limits.

## 1. Lexware Office bleibt der Datenspeicher

Alle Belege, Kontakte, Kategorien und Zuordnungen leben in Lexware Office. lex-harness ist kein zweites Buchhaltungssystem, sondern ein Werkzeug, das **die Daten in Lexware verbessert**. Eigene Daten hält der Harness nur als Regeln, Zwischenspeicher und Protokoll.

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
- Der Nutzer meldet sich selbst an. Der Harness fragt nie nach dem Passwort und speichert es nicht.
- Eine Aktion nach der anderen, im Tempo eines Menschen. Schutzmaßnahmen werden nicht umgangen: Bei Captcha, Abmeldung oder unerwarteter Seite hält der Harness an und meldet sich.
- Nach jedem Schreiben liest der Harness den Wert aus der Oberfläche zurück und vergleicht ihn mit der Freigabe.

## 4. Fachliche Werkzeuge, fest eingebaut

Der Agent klickt nicht frei durch die Seiten. Er bekommt fest eingebaute fachliche Werkzeuge, etwa *offene Belege mit Status zu prüfen*, *Kontoumsätze ohne Zuordnung*, *Beleg korrigieren*. Welcher Zugang dahintersteckt, ist ein Implementierungsdetail. Ändert Lexware die Oberfläche, wird nur das betroffene Werkzeug angepasst. Ein eigener MCP-Server ist dafür nicht nötig.

Vorbilder aus den Community-Servern (siehe [mcp-server.md](mcp-server.md)): nur lesend als Standard, Trockenlauf vor jedem Schreiben, Protokoll jedes Aufrufs, gestufte Rechte.

## 5. Regeln in Klartext, getrennt vom Code

Das Wissen über das eigene Geschäft (*der Telefonanbieter ist immer Telekommunikation*, *Tankstelle unter X € ist privat*, *sehr große Rechnung vom Steuerberater ist der Jahresabschluss*) steht als lesbare Regeln in Dateien, die der Agent als Prompt bekommt. Dazu kommt eine Plausibilitätsprüfung gegen die eigene Buchungshistorie in Lexware: Weicht ein Beleg stark vom Üblichen ab, fragt der Harness nach, statt zu buchen.

Die Regeln eines echten Nutzers sind private Daten (Lieferanten, Beträge, Gewohnheiten) und gehören **nicht** ins öffentliche Repo. Das Repo liefert Format, Beispiele und Code; die eigenen Regeln liegen in einem ausgeschlossenen Verzeichnis oder außerhalb des Repos.

## 6. Mensch gibt frei

Schreiben in Lexware geschieht nur nach Freigabe, bis eine Regel ausdrücklich als *darf automatisch* markiert ist. Festgeschriebene Buchungen sind nach GoBD nicht rücknehmbar, deshalb nie automatisch festschreiben.

## Offene Fragen zur Architektur

0. Technik für die Desktop-Anwendung: Desktop-Hülle (z. B. Electron oder Tauri, beide können eine Angular-Oberfläche tragen), Browser-Automation (mitgeliefertes Chromium oder der vorhandene Browser des Nutzers), Anbindung lokaler Modelle, Verteilung und Updates. Entscheidung steht aus; vorher Optionen gegeneinander prüfen.

1. Wie läuft die Anmeldung für den Browser-Zugang (Zwei-Faktor, Sitzungsdauer), und wie bleibt die Sitzung lokal beim Nutzer, ohne dass Zugangsdaten im Harness landen?
2. Wie erscheinen Belege aus der Scan-App in der API (Status, Dateien, welche Felder vorbelegt)?
3. Wie erkennt der Harness zuverlässig, dass sich die Oberfläche geändert hat, bevor er etwas Falsches liest oder schreibt?
