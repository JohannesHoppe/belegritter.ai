# Dokumentation

| Dokument | Inhalt |
|---|---|
| [architektur.md](architektur.md) | Leitplanken: Lexware als Datenspeicher, Weboberfläche als Hauptzugang, Public API als Ergänzung, Regeln getrennt vom Code |
| [zielarchitektur.md](zielarchitektur.md) | Zielgruppe, Aufbau, Weg einer Aktion, Daten, Installer für macOS, Windows und Linux |
| [tests.md](tests.md) | Testebenen, Pflichtfälle, Regeln, CI |
| [personas.md](personas.md) | Erfundene Menschen mit ihrem Betrieb, ihren Aufgaben und Fallen: Agenten bedienen als sie die laufende Anwendung |
| [testszenarien.md](testszenarien.md) | Erfundener Betrieb, alle Szenarien, Ablauf im Lexware-Testkonto, Freigabe für echte Daten |
| [entscheidung-technik.md](entscheidung-technik.md) | Technik-Grundlage: Wahl, betrachtete Alternativen, Gründe und wann neu abzuwägen ist |
| [belegjagd.md](belegjagd.md) | Belege jagen, buchen, Zahlungen zuordnen; Quellen und mitgelieferte Regeln |
| [postfach.md](postfach.md) | Gmail verbinden, wie Belegritter dort sucht und was er in den Belegordner legt |
| [werkzeuge.md](werkzeuge.md) | Alle Werkzeuge des Assistenten mit Feldern und Wirkung, erzeugt aus dem Code |
| [harness.md](harness.md) | Harness-Entscheidung: dünner eigener Harness, Bibliotheken im Vergleich, Voreinstellungen zum Abschalten, lokale Modelle |
| [datenschutz.md](datenschutz.md) | Souveränität, Stufen für KI-Anbieter mit deren Zusagen, Weg eines Belegs (Texterkennung lokal, nur bereinigte Felder in die Cloud), rechtlicher Rahmen und Grenzen |
| [plan.md](plan.md) | Was es gibt, was als Nächstes kommt und in welcher Reihenfolge |
| [veroeffentlichen.md](veroeffentlichen.md) | Neue Version: bauen, signieren, von Apple prüfen lassen, veröffentlichen |
| [herkunft.md](herkunft.md) | Prüfen, aus welchem Commit eine Datei stammt, und die Anwendung selbst nachbauen |
| [mitschnitt.md](mitschnitt.md) | Werkzeug nur für die Entwicklung, kein Teil der Anwendung: festhalten, was Belegritter sieht, entscheidet und tut |
| [figuren.md](figuren.md) | Ritter und Bürokratiemonster: Prompts und wie die Bilder entstehen |

## Regeln für Einträge

- Hier steht, wie der Belegritter gebaut ist und warum. Gesammeltes Wissen über Lexware Office oder andere Programme gehört nicht hierher, auch nicht aus öffentlichen Quellen. Was die Software davon braucht, steht im Code, steuerliche Aussagen mit ihrer Quelle in `src/knowledge/`.
- Anführungszeichen nur für wörtliche Zitate, eigene Beispiele kursiv, eigene Schlüsse als solche kennzeichnen.
- Unbekanntes steht als offene Frage da, mit dem Datum des Stands.
