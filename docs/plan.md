# Plan

Stand: 2026-12-23. Jede Etappe liefert etwas, das für sich nützlich ist, und klärt die Fragen, von denen die nächste abhängt. Grundlagen: [architektur.md](architektur.md), [datenschutz.md](datenschutz.md), [harness.md](harness.md), [machbarkeit.md](machbarkeit.md).

## Reihenfolge

**Erst der Kern, dann die Oberfläche.** Der Kern ist eine TypeScript-Bibliothek mit Kommandozeile: Lexware-Zugang, Regeln, Prüfungen, Protokoll. Die Desktop-Anwendung setzt später darauf auf. So steht die Fachlogik auf eigenen Tests, bevor eine Desktop-Hülle gewählt ist.

| Etappe | Ergebnis | Schreibt in Lexware? | KI? |
|---|---|---|---|
| **1 Lesen** | Lexware-Client nur zum Lesen (2 Anfragen/s, Wiederholung bei 429) und ein Bestandsbericht: wie viele Belege in welchem Status, welche Felder fehlen, welche Lieferanten und Kategorien | nein | nein |
| **2 Prüfen** | Regeln in Klartextdateien und Ausreißer-Erkennung gegen die Historie; Liste mit *passt*, *falsch kategorisiert*, *bitte ansehen* | nein | nein |
| **3 Vorschlagen** | Das Modell bewertet, was Regeln offenlassen. Anbieterschicht mit Stufen, Datensparsamkeit und Protokoll; Vergleich mehrerer Modelle an erfundenen Belegen | nein | ja |
| **4 Korrigieren** | Änderungen an Belegen, jede einzeln gezeigt und freigegeben, mit Trockenlauf | nach Freigabe | ja |
| **5 Anwendung** | Desktop-Anwendung mit Einrichtung: Lexware-Schlüssel, Anbieterwahl mit Stufen, Freigabeliste | nach Freigabe | ja |
| **6 Kontoumsätze** | Browser-Zugang für das, was die API nicht kann | nach Freigabe | ja |

## Etappe 1 im Einzelnen

1. Projektgerüst ohne Laufzeit-Abhängigkeiten: `fetch` und Testlauf bringt Node.js mit.
2. Client für `voucherlist`, `vouchers`, `contacts`, `posting-categories` und `payments`. Er kennt nur `GET`; Schreiben ist nicht eingebaut, nicht bloß abgeschaltet.
3. Schlüssel aus der Umgebung (`.env`), Antworten nur nach `data/`; beides ist von Git ausgeschlossen.
4. Tests gegen einen nachgebauten Server mit erfundenen Daten.
5. Bestandsbericht als lokale Datei. Er beantwortet die offenen Fragen 2, 3, 5 und 7 aus [machbarkeit.md](machbarkeit.md).

**Fertig, wenn** der Bericht über ein echtes Konto läuft, das Rate Limit hält und nachweislich nur Lexware anspricht.

## Was vor welcher Etappe zu klären ist

| Vor Etappe | Frage |
|---|---|
| 1 | Lexware-API-Schlüssel, möglichst nur lesend |
| 3 | Vercel AI SDK oder pi ([harness.md](harness.md)); Zugang zu mindestens einem Anbieter der Stufe 2 |
| 4 | Lassen sich Ausgabenbelege über die API ändern? (Frage 1 in [machbarkeit.md](machbarkeit.md)) Falls nicht, rückt der Browser-Zugang vor |
| 5 | Desktop-Hülle ([architektur.md](architektur.md)); fachkundige Prüfung der Warntexte ([datenschutz.md](datenschutz.md)) |
| 6 | Nutzungsbedingungen von Lexware Office zur Automation der Weboberfläche |
