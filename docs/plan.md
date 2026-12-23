# Plan

Stand: 2026-12-23. Jede Etappe liefert etwas, das für sich nützlich ist, und klärt die Fragen, von denen die nächste abhängt. Grundlagen: [architektur.md](architektur.md), [datenschutz.md](datenschutz.md), [harness.md](harness.md), [machbarkeit.md](machbarkeit.md).

## Reihenfolge

**Erst der Kern, dann die Oberfläche.** Der Kern ist eine TypeScript-Bibliothek mit Kommandozeile: Lexware-Zugang, Regeln, Prüfungen, [Logbuch](architektur.md#7-logbuch-jede-aktion-bleibt-nachvollziehbar). Server und Web-App setzen darauf auf. So steht die Fachlogik auf eigenen Tests, unabhängig von der Oberfläche.

| Etappe | Ergebnis | Schreibt in Lexware? | KI? |
|---|---|---|---|
| **1 Lesen** | Browser-Zugang nur zum Lesen: Belege und Kontoumsätze aus der Weboberfläche; dazu ein Bestandsbericht: wie viele Belege in welchem Status, welche Felder fehlen, welche Umsätze ohne Zuordnung | nein | nein |
| **2 Prüfen** | Regeln in Klartextdateien und Ausreißer-Erkennung gegen die Historie; Liste mit *passt*, *falsch kategorisiert*, *bitte ansehen* | nein | nein |
| **3 Text gewinnen** | E-Rechnungsdaten, PDF-Textebene und lokale Texterkennung; Vergleich mit dem, was Lexware erkannt hat | nein | nur lokal |
| **4 Vorschlagen** | Das Modell bewertet anhand bereinigter Felder, was Regeln offenlassen. Anbieterschicht mit Stufen und Protokoll; Vergleich mehrerer Modelle an erfundenen Belegen | nein | ja |
| **5 Korrigieren** | Änderungen an Belegen, jede einzeln gezeigt und freigegeben, mit Trockenlauf. Das Logbuch steht vor der ersten schreibenden Aktion | nach Freigabe | ja |
| **6 Anwendung** | Server mit Web-App für Desktop und Handy: Einrichtung, Anbieterwahl mit Stufen, offene Rückfragen, Logbuch, Sprache | nach Freigabe | ja |
| **7 Kontoumsätze zuordnen** | Umsätze Belegen und Kategorien zuordnen, Zuordnungen auflösen | nach Freigabe | ja |

## Etappe 1 im Einzelnen

1. Projektgerüst und Browser-Steuerung mit eigenem Browser-Profil. Der Nutzer meldet sich dort selbst an, die Sitzung bleibt in diesem Profil auf seinem Rechner.
2. Lesende Werkzeuge: Belegliste, einzelner Beleg, Kontoumsätze mit ihrer Zuordnung. Werkzeuge zum Schreiben gibt es in dieser Etappe nicht.
3. Gelesen wird die sichtbare Oberfläche, nicht der interne Datenverkehr. Gelesene Daten landen nur in `data/`, von Git ausgeschlossen.
4. Tests gegen nachgebaute Seiten mit erfundenen Daten. Passt eine Seite nicht zur Erwartung, bricht das Werkzeug ab, statt zu raten.
5. Bestandsbericht als lokale Datei.

**Fertig, wenn** der Bericht über ein echtes Konto läuft, stichprobenartig mit der Oberfläche übereinstimmt und nichts in Lexware verändert hat.

## Was vor welcher Etappe zu klären ist

| Vor Etappe | Frage |
|---|---|
| 3 | Wahl der lokalen Texterkennung nach Vergleich ([harness.md](harness.md#texterkennung-lokal)) |
| 4 | Prototyp mit Vercel AI SDK, AG-UI und Handy an erfundenen Belegen ([harness.md](harness.md#offene-fragen)); Zugang zu mindestens einem Anbieter der Stufe 2 |
| 5 | Welche Felder eines Belegs lässt die Oberfläche in welchem Status ändern? |
| 6 | Installation auf den drei Betriebssystemen und Verbindung vom Handy ([architektur.md](architektur.md#offene-fragen-zur-architektur)); fachkundige Prüfung der Warntexte ([datenschutz.md](datenschutz.md)) |
| 7 | Lassen sich Zuordnungen in der Oberfläche folgenlos wieder auflösen? |
