# Plan

Was es gibt, was als Nächstes kommt und in welcher Reihenfolge. Grundlagen: [architektur.md](architektur.md), [datenschutz.md](datenschutz.md), [harness.md](harness.md).

## Das gibt es

- **Lesen und prüfen:** Belege und Umsätze aus Lexware Office, Bestandsbericht, Ausreißer gegen die Historie.
- **Texterkennung auf dem eigenen Rechner** für PDFs und Fotos. Bei E-Rechnungen (ZUGFeRD und XRechnung) gelten die eingebetteten Daten.
- **Regeln in eigenen Worten,** dazu Vorschläge aus den schon gebuchten Belegen.
- **Buchen und zuordnen:** Belege buchen und berichtigen, Zahlungen mit Belegen verknüpfen und wieder lösen. Jede Änderung steht im [Logbuch](architektur.md#7-logbuch-jede-aktion-bleibt-nachvollziehbar).
- **Assistent im Gespräch** mit frei wählbarer KI, auch per Sprache. Seine [Werkzeuge](werkzeuge.md) reichen von der Rechnung bis zur Vorbereitung der Umsatzsteuer.
- **Belege suchen** im Belegordner, in Gmail und bei Amazon; Berichte von PayPal einlesen.
- **Handy:** Gespräch und Rückfragen unterwegs, Ende zu Ende verschlüsselt mit dem eigenen Rechner verbunden.
- **Übungsbetrieb** mit erfundener Buchhaltung, ohne Lexware-Konto.

## Als Nächstes

1. **Postfach, Amazon und PayPal** mit echten Konten erproben, gemeinsam mit einem Menschen und beobachtet über den [Mitschnitt](mitschnitt.md). Für Gmail muss Google die Anwendung vorher prüfen ([postfach.md](postfach.md#einmal-für-die-anwendung-einrichten)).
2. **Erste signierte Version** für macOS ([veroeffentlichen.md](veroeffentlichen.md)), danach Updates in der Anwendung, dann signierte Fassungen für Windows.
3. **Weitere Kundenportale,** jedes einzeln freigegeben, mit einem festen Rezept je Portal und eigener Anmeldung des Nutzers.
4. **Andere Postfächer** über IMAP.

## Später

- **Sammelauszahlungen** weiterer Zahlungsdienste, sobald es Beispiele gibt.
- **Weitere Bildformate:** Andere Bilder als JPEG und PNG, etwa HEIC vom iPhone, soll der Belegritter vor dem Hochladen selbst umwandeln, auf jedem Betriebssystem gleich. Programme, die nur ein System mitbringt, kommen dafür nicht infrage.
- **Offen, verlorener Fingertipp:** Auf einem überlasteten Mac kam im iPhone-Simulator zweimal ein Tipp auf *Handy koppeln* ohne Wirkung an, beide Male höchstens 0,3 Sekunden vor oder nach dem Ende des Ladens. Auf sehr langsamen iPhones ist das auch bei Nutzern denkbar. Der Knopf bleibt dann stehen, und ein zweiter Tipp hilft. Die Ursache ist unbekannt.

## Was dabei immer gilt

- **Erst erfundene, dann echte Daten.** Alles läuft zuerst mit den [Testszenarien](testszenarien.md) im Lexware-Testkonto. Ein echtes Konto beginnt mit *Nur ansehen*.
- **Gelesen wird die sichtbare Oberfläche,** nicht der interne Datenverkehr. Passt eine Seite nicht zur Erwartung, bricht das Werkzeug ab, statt zu raten.
