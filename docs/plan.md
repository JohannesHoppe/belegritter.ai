# Plan

Stand: 2026-12-24. Jede Etappe liefert etwas, das für sich nützlich ist, und klärt die Fragen, von denen die nächste abhängt. Grundlagen: [architektur.md](architektur.md), [datenschutz.md](datenschutz.md), [harness.md](harness.md), [machbarkeit.md](machbarkeit.md).

## Reihenfolge

**Erst der Kern, dann die Oberfläche.** Der Kern ist eine TypeScript-Bibliothek mit Kommandozeile: Lexware-Zugang, Regeln, Prüfungen, [Logbuch](architektur.md#7-logbuch-jede-aktion-bleibt-nachvollziehbar). Server und Web-App setzen darauf auf. So steht die Fachlogik auf eigenen Tests, unabhängig von der Oberfläche.

| Etappe | Ergebnis | Schreibt in Lexware? | KI? |
|---|---|---|---|
| **1 Lesen** | Browser-Zugang nur zum Lesen: Belege und Kontoumsätze aus der Weboberfläche; dazu ein Bestandsbericht: wie viele Belege in welchem Status, welche Felder fehlen, welche Umsätze ohne Zuordnung | nein | nein |
| **2 Prüfen** | Regeln, Vorschläge für neue Regeln aus dem Bestand und Ausreißer-Erkennung gegen die Historie; Liste mit *passt*, *falsch kategorisiert*, *bitte ansehen* | nein | nein |
| **3 Text gewinnen** | Lokale Texterkennung für Scans und PDF-Textebene; Vergleich mit dem, was Lexware erkannt hat. Bei E-Rechnungen (ZUGFeRD und XRechnung) gelten die eingebetteten Daten | nein | nur lokal |
| **4 Vorschlagen** | Das Modell bewertet anhand bereinigter Felder, was Regeln offenlassen. Anbieterschicht mit Stufen und Protokoll; Vergleich mehrerer Modelle an erfundenen Belegen | nein | ja |
| **5 Korrigieren** | Änderungen an Belegen, jede einzeln gezeigt und freigegeben, mit Trockenlauf. Das Logbuch steht vor der ersten schreibenden Aktion | nach Freigabe | ja |
| **6 Anwendung** | Erste öffentliche Version, signiert, mit Updates; Web-App am Desktop und wahlweise am Handy: Einrichtung, Anbieterwahl mit Stufen, offene Rückfragen, Logbuch, Sprache | nach Freigabe | ja |
| **7 Kontoumsätze zuordnen** | Umsätze Belegen und Kategorien zuordnen, Zuordnungen auflösen | nach Freigabe | ja |

**Installierbar von Anfang an.** Schon Etappe 1 liefert DMG, Setup-EXE und AppImage. Jede weitere Etappe wächst in dieser Hülle, statt am Ende hineinverpackt zu werden ([zielarchitektur.md](zielarchitektur.md#auslieferung)). Bis zur ersten öffentlichen Version sind die Installer unsigniert und nur zum Testen da.

**Erst erfundene, dann echte Daten.** Jede Etappe läuft zuerst mit den [Testszenarien](testszenarien.md) im Lexware-Testkonto. Ein echtes Konto kommt erst danach, zunächst mit *Nur ansehen*.

## Etappe 1 im Einzelnen

1. Projektgerüst und Browser-Steuerung mit eigenem Browser-Profil. Der Nutzer meldet sich dort selbst an, die Sitzung bleibt in diesem Profil auf seinem Rechner.
2. Lesende Werkzeuge: Belegliste, einzelner Beleg, Kontoumsätze mit ihrer Zuordnung. Werkzeuge zum Schreiben gibt es in dieser Etappe nicht.
3. Gelesen wird die sichtbare Oberfläche, nicht der interne Datenverkehr. Gelesene Daten landen nur in `data/`, von Git ausgeschlossen.
4. Tests gegen nachgebaute Seiten mit erfundenen Daten; ebenso arbeitet der [Übungsbetrieb](zielarchitektur.md#vertrauen-in-stufen). Passt eine Seite nicht zur Erwartung, bricht das Werkzeug ab, statt zu raten.
5. Desktop-Hülle mit Server und einfachem Fenster: anmelden, lesen, Bericht ansehen.
6. CI auf macOS, Windows und Linux: Prüfungen nach [tests.md](tests.md), Bau der Installer, Start der installierten Anwendung.
7. Bestandsbericht in der Anwendung und als lokale Datei.

**Fertig, wenn** sich die Anwendung auf einem fremden Rechner ohne weitere Programme installieren lässt, der Bericht über ein echtes Konto läuft, stichprobenartig mit der Oberfläche übereinstimmt und nichts in Lexware verändert hat.

## Was vor welcher Etappe zu klären ist

| Vor Etappe | Frage |
|---|---|
| 3 | Wahl der lokalen Texterkennung nach Vergleich ([harness.md](harness.md#texterkennung-lokal)) |
| 4 | Prototyp mit Vercel AI SDK, AG-UI und Handy an erfundenen Belegen ([harness.md](harness.md#offene-fragen)); Zugang zu mindestens einem Anbieter der Stufe 2 |
| 5 | Welche Felder eines Belegs lässt die Oberfläche in welchem Status ändern? |
| 6 | Signaturen für macOS und Windows, Verbindung vom Handy ([architektur.md](architektur.md#offene-fragen-zur-architektur)); fachkundige Prüfung der Warntexte ([datenschutz.md](datenschutz.md)) |
| 7 | Wie importiert Belegritter Umsätze und wie bedient er das Kassenbuch ([kontoumsaetze.md](kontoumsaetze.md#offen))? Lassen sich Zuordnungen in der Oberfläche folgenlos wieder auflösen? |

## Als Nächstes: Belegritter wird von selbst aktiv

In dieser Reihenfolge, nach der laufenden Durchsicht von Tests und Code:

1. **Überweisungen vorbereiten.** Muss der Nutzer einen Beleg noch selbst bezahlen, legt Belegritter in Lexware die Überweisung an, aber nur bis zum Reiter *Vorbereitet*. Dort bleibt sie, „bis du den Zahlungsauftrag aktiv an deine Bank übermittelst“ ([Lexware-Hilfe](https://help.lexware.de/de-form/articles/548880-vorbereitete-uberweisungen-ausfuhren)). Übermitteln und Freigeben bleibt immer beim Nutzer.
   - Steht auf dem Beleg, dass abgebucht wird, oder ist er schon bezahlt, entsteht keine Überweisung. Ist es unklar, fragt er.
   - Regeln legen fest, ob für einen Beleg immer oder nie eine Überweisung vorbereitet wird und wie der Verwendungszweck lautet, mit Platzhaltern wie Monat, Jahr, Belegnummer und der eigenen Steuernummer. Beispiel: *Umsatzsteuervorauszahlung November 2026, St.-Nr. …* für ein Finanzamt. Der Zweck darf 140 Zeichen lang sein ([Lexware-Hilfe](https://help.lexware.de/de-form/articles/665945-uberweisungen-ausfuhren-oder-vorbereiten)).
   - Weicht die IBAN von der bisherigen ab, wird nichts vorbereitet, sondern gefragt. Je Beleg entsteht höchstens eine Überweisung, ein unklarer Ausgang sperrt den nächsten Versuch.
2. **Postfach.** Rechnungen zu Abbuchungen ohne Beleg suchen, mit reinem Lesezugriff ([belegjagd.md](belegjagd.md#quellen-für-belege)). Zuerst Gmail: einmal im Browser bei Google anmelden und nur das Lesen erlauben (Berechtigung [`gmail.readonly`](https://developers.google.com/workspace/gmail/api/auth/scopes)), kein Passwort in Belegritter. Danach andere Postfächer über IMAP. Google stuft das Lesen von Mails als eingeschränkte Berechtigung ein: Eine Anwendung für alle muss Google prüfen. In der eigenen Google-Workspace-Organisation entfällt der Warnhinweis samt Nutzergrenze ([Google-Hilfe](https://support.google.com/cloud/answer/13464323)), dort beginnt es.
3. **Bewirtungsbelege.** Fehlen Anlass oder Teilnehmer, fragt er danach. Die Namen bleiben auf dem Rechner.
4. **Kundenportale,** jedes einzeln freigegeben, mit einem festen Rezept je Portal und eigener Anmeldung des Nutzers. Zuerst Amazon und Telekom. Vorarbeiten anderer stehen in [andere-projekte.md](andere-projekte.md#rechnungen-aus-kundenportalen).
5. **Sammelauszahlungen** von Zahlungsdiensten aufschlüsseln, zuerst PayPal. Für den deutschen Export gibt es eine [anonymisierte Beispieldatei](https://github.com/hopps-app/hopps/blob/ca3db94/backend/app.hopps.org/src/test/resources/bankimport/paypal-de-anon.csv) (MIT) mit Brutto, Entgelt, Netto und *Zugehöriger Transaktionscode*. Eigene Testdaten entstehen nach diesem Aufbau.

## Zurückgestellt: die erste signierte Version

Der [Ablauf zum Veröffentlichen](veroeffentlichen.md) steht. Bis Johannes die Zugangsdaten hinterlegt hat, ruht dieser Punkt. Danach in dieser Reihenfolge:

1. Zertifikat *Developer ID Application* und einen eigenen Apple-API-Schlüssel für Belegritter anlegen und hochladen ([Zugangsdaten](veroeffentlichen.md#zugangsdaten)), nicht vom Entwicklungsrechner aus.
2. Signierter Probelauf mit `gh workflow run release.yml -f signed=true`, einmal freigeben. Er zeigt, ob Signieren und Apples Prüfung gelingen.
3. Das DMG auf einem fremden Mac installieren und starten.
4. Erste Version veröffentlichen, danach Updates in der Anwendung bauen.

## Später, mit niedriger Priorität

- **Weitere Bildformate:** Gelesen werden PDF, JPEG, PNG und E-Rechnungen als XML. Andere Bilder, etwa HEIC vom iPhone, soll Belegritter vor dem Hochladen selbst umwandeln, auf jedem Betriebssystem gleich. Programme, die nur ein System mitbringt, kommen dafür nicht infrage.
