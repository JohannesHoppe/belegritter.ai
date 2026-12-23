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

Folge: Jede Aktion endet als Änderung in Lexware, und Johannes kann jederzeit in der normalen Lexware-Oberfläche nachsehen, was passiert ist.

## 2. Der Bestand ist der erste Anwendungsfall

Viele Belege liegen längst in Lexware, laut Johannes vor allem über die Lexware-Scan-App eingespielt, von der Lexware-Erkennung vorbelegt und nur halb gut katalogisiert. Der Harness muss deshalb zuerst **vorhandene Belege lesen, bewerten und korrigieren** können, nicht nur neue Belege einspielen. Der Scan-Workflow selbst bleibt, wie er ist: Scannen in der App ist bequem, der Harness setzt danach an.

## 3. Zwei Zugänge: Public API und Browser

Die Public API deckt nur einen Teil der Funktionen ab (siehe [machbarkeit.md](machbarkeit.md)): kein Zugriff auf Kontoumsätze, keine Zuordnungen, kein „Privat bezahlt“, und bei Ausgabenbelegen ist offen, was sich ändern lässt. Wir planen deshalb von Anfang an mit zwei Zugängen:

| Zugang | Wofür | Eigenschaften |
|---|---|---|
| **Public API** | alles, was sie kann: Belege lesen und anlegen, Dateien, Kontakte, Kategorien, Zahlstatus, Webhooks | stabil, dokumentiert, Rate Limit 2/s |
| **Browser** (Automation der Lexware-Weboberfläche in Johannes' eigener, eingeloggter Sitzung) | alles andere: Kontoumsätze lesen, Zuordnungen vornehmen und auflösen, Belege korrigieren, die die API nicht ändern lässt | mächtiger, aber fragil: Oberfläche kann sich jederzeit ändern |

Regel: **API zuerst, Browser nur für die Lücken.** Jede Browser-Funktion bekommt eine klare Schnittstelle, damit sie durch die API ersetzt werden kann, sobald Lexware sie dort anbietet.

## 4. Eigener MCP-Server als Schnittstelle zum Agenten

Der Agent spricht nicht direkt mit API oder Browser, sondern mit einem eigenen MCP-Server von lex-harness, der lokal beim Nutzer läuft (ein Nutzer, ein Lexware-Konto). Er bündelt beide Zugänge hinter fachlichen Werkzeugen, etwa *offene Belege mit Status zu prüfen*, *Kontoumsätze ohne Zuordnung*, *Beleg korrigieren*. Ob API oder Browser dahintersteckt, ist ein Implementierungsdetail.

Vorbilder aus den Community-Servern (siehe [mcp-server.md](mcp-server.md)): nur lesend als Standard, Trockenlauf vor jedem Schreiben, Protokoll jedes Aufrufs, gestufte Rechte.

## 5. Regeln in Klartext, getrennt vom Code

Das Wissen über das eigene Geschäft (*der Telefonanbieter ist immer Telekommunikation*, *Tankstelle unter X € ist privat*, *sehr große Rechnung vom Steuerberater ist der Jahresabschluss*) steht als lesbare Regeln in Dateien, die der Agent als Prompt bekommt. Dazu kommt eine Plausibilitätsprüfung gegen die eigene Buchungshistorie in Lexware: Weicht ein Beleg stark vom Üblichen ab, fragt der Harness nach, statt zu buchen.

Die Regeln eines echten Nutzers sind private Daten (Lieferanten, Beträge, Gewohnheiten) und gehören **nicht** ins öffentliche Repo. Das Repo liefert Format, Beispiele und Code; die eigenen Regeln liegen in einem ausgeschlossenen Verzeichnis oder außerhalb des Repos.

## 6. Mensch gibt frei

Schreiben in Lexware geschieht nur nach Freigabe, bis eine Regel ausdrücklich als *darf automatisch* markiert ist. Festgeschriebene Buchungen sind nach GoBD nicht rücknehmbar, deshalb nie automatisch festschreiben.

## Offene Fragen zur Architektur

0. Technik für die Desktop-Anwendung: Desktop-Hülle (z. B. Electron oder Tauri, beide können eine Angular-Oberfläche tragen), Browser-Automation (mitgeliefertes Chromium oder der vorhandene Browser des Nutzers), Anbindung lokaler Modelle, Verteilung und Updates. Entscheidung steht aus; vorher Optionen gegeneinander prüfen.

1. Was sagen die Nutzungsbedingungen von Lexware Office zur Automation der Weboberfläche? Vor dem ersten Browser-Baustein lesen und hier festhalten.
2. Wie läuft die Anmeldung für den Browser-Zugang (Zwei-Faktor, Sitzungsdauer), und wie bleibt die Sitzung lokal beim Nutzer, ohne dass Zugangsdaten im Harness landen?
3. Wie erscheinen Belege aus der Scan-App in der API (Status, Dateien, welche Felder vorbelegt)?
4. Lässt sich die Weboberfläche über ihre eigenen internen Datenabrufe lesen statt über das Klicken durch Seiten? Robuster, aber ebenso undokumentiert.
