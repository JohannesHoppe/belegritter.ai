# Wissenssammlung Belegritter

| Dokument | Inhalt |
|---|---|
| [lexware-public-api.md](lexware-public-api.md) | Public API: Zugang, Limits, Endpunkte, Webhooks, Beleg-Lebenszyklus, was fehlt |
| [lexware-automatik.md](lexware-automatik.md) | Belegerkennung, Zuordnungsvorschläge, Lernen und automatisierte Verbuchung in Lexware Office, mit Zitaten aus der Hilfe |
| [mcp-server.md](mcp-server.md) | offizieller Lexware-MCP und Community-Server |
| [machbarkeit.md](machbarkeit.md) | Bewertung, Lücken, Wege darum herum, offene Fragen |
| [architektur.md](architektur.md) | Leitplanken: Lexware als Datenspeicher, Weboberfläche als Hauptzugang, Public API als Ergänzung, Regeln getrennt vom Code |
| [zielarchitektur.md](zielarchitektur.md) | Zielgruppe, Aufbau, Weg einer Aktion, Daten, Installer für macOS, Windows und Linux |
| [tests.md](tests.md) | Testebenen, Pflichtfälle, Regeln, CI |
| [personas.md](personas.md) | Erfundene Menschen mit ihrem Betrieb, ihren Aufgaben und Fallen: Agenten bedienen als sie die laufende Anwendung |
| [testszenarien.md](testszenarien.md) | Erfundener Betrieb, alle Szenarien, Ablauf im Lexware-Testkonto, Freigabe für echte Daten |
| [entscheidung-technik.md](entscheidung-technik.md) | Technik-Grundlage: Wahl, betrachtete Alternativen, Gründe und wann neu abzuwägen ist |
| [belegjagd.md](belegjagd.md) | Belege jagen, buchen, Zahlungen zuordnen; Quellen und mitgelieferte Regeln |
| [postfach.md](postfach.md) | Gmail verbinden, wie Belegritter dort sucht und was er in den Belegordner legt |
| [kontoumsaetze.md](kontoumsaetze.md) | Bankumsätze per CSV, Kassenbuch, Zuordnung von Zahlungen zu Belegen, PayPal und fremde Währung |
| [wissen.md](wissen.md) | Was der Assistent über Betriebsarten und Themen wie Trinkgeld weiß, mit Quellen, erzeugt aus dem Code |
| [werkzeuge.md](werkzeuge.md) | Alle Werkzeuge des Assistenten mit Feldern und Wirkung, erzeugt aus dem Code |
| [harness.md](harness.md) | Harness-Entscheidung: dünner eigener Harness, Bibliotheken im Vergleich, Voreinstellungen zum Abschalten, lokale Modelle |
| [datenschutz.md](datenschutz.md) | Souveränität, Stufen für KI-Anbieter mit deren Zusagen, Weg eines Belegs (Texterkennung lokal, nur bereinigte Felder in die Cloud), rechtlicher Rahmen und Grenzen |
| [plan.md](plan.md) | Etappen vom lesenden Zugang bis zur Anwendung für Desktop und Handy, was vorher zu klären ist |
| [andere-projekte.md](andere-projekte.md) | Verwandte Projekte (Buchhaltungs-Autopilot): was sie abdecken und warum sie Belegritter ergänzen |
| [veroeffentlichen.md](veroeffentlichen.md) | Neue Version: bauen, signieren, von Apple prüfen lassen, veröffentlichen |
| [mitschnitt.md](mitschnitt.md) | Werkzeug nur für die Entwicklung, kein Teil der Anwendung: festhalten, was Belegritter sieht, entscheidet und tut |
| [figuren.md](figuren.md) | Ritter und Zetteldrache: Prompts und wie die Bilder entstehen |
| [ablaeufe.md](ablaeufe.md) | Welche Knöpfe Belegritter in Lexware drückt, was dann geschieht, woran er den Erfolg erkennt und was er nie drückt |
| [aktionen.md](aktionen.md) | Aktionen über Belege hinaus, nach dem Vorbild anderer Projekte: Mahnungen, Überblick, Umsatzsteuer-Voranmeldung |

## Wichtigste Quellen

- API-Referenz: https://developers.lexware.io/docs/
- Kochbücher (deutsch): https://developers.lexware.io/cookbooks/
- Hilfe-Center: https://help.lexware.de/
- Public API, Partnerseite: https://www.lexware.de/partner/public-api/
- Public API, Hilfe: https://help.lexware.de/de-form/articles/548863-alles-rund-um-public-api
- Offizieller MCP: https://www.lexware.de/funktionen/lexware-mcp/
- Systemstatus: https://status.lexware.de

## Regeln für Einträge

- Jede Aussage über Lexware trägt einen Link auf die Stelle, an der sie steht, und wurde dort im Originaltext gefunden (nicht aus Suchtreffern, Agenten-Berichten oder dem Gedächtnis übernommen).
- Anführungszeichen nur für wörtliche Zitate; eigene Beispiele kursiv; eigene Schlüsse als solche kennzeichnen.
- Unbekanntes als offene Frage, mit Datum des Stands.

Letzte vollständige Prüfung aller Aussagen: 2026-12-08 (119 wörtliche Zitate gegen die Quelltexte abgeglichen, alle Links und Sprungmarken erreichbar).
