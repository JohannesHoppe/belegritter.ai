# Belegritter

## Mission

**Slogan:** *Der große Held der kleinen Unternehmer. Dein Rechner, deine Burg.*

Belegritter ist ein eigener Agenten-Harness für die Buchhaltung in **Lexware Office** (viele Bibliotheken, Foren und Suchtreffer nennen es lexoffice). Er unterstützt bei der lästigen Arbeit rund um Belege und Kontoumsätze nach den **eigenen, ausdrücklich formulierten Regeln des Nutzers** und fällt nicht auf die eingebaute Lexware-Automatik herein.

Das Problem, das wir lösen:

- Die Belegerkennung in Lexware Office füllt Felder per Texterkennung vor, oft falsch.
- Die Zuordnungsvorschläge für Bankumsätze lernen nur „Muster“ aus früheren Zuordnungen. Eigene Regeln kann man dort nicht anlegen (Lexware-Hilfe: „Eigene Regeln für Zuordnungsvorschläge legst du nicht an, auch nicht anhand des Verwendungszwecks.“). Ordnet man ähnliche Umsätze unterschiedlichen Kategorien zu (Tankstelle: 100 € Tanken = Betrieb, 15 € Kaffee und Brötchen = privat), erkennt das System kein Muster oder schlägt das Falsche vor.
- Das Geschäft ist sehr gleichförmig: Die Rechnung des Telefonanbieters ist immer Telekommunikation, die Rechnung des Steuerberaters ist immer Buchführung, außer bei einer sehr großen Rechnung, dann ist es der Jahresabschluss. Solches Wissen soll als **Regeln in Klartext (Prompts)** hinterlegt sein. Regeln sind das Kernstück: Der Nutzer sagt sie in seinen Worten, oder Belegritter schlägt sie aus den schon gebuchten Belegen vor.
- Der Harness soll **Ausreißer erkennen und laut melden**: Kommt vom Telefonanbieter, dessen Rechnungen sonst klein sind, plötzlich eine Rechnung über einen vierstelligen Betrag, ist entweder der Rechnungssteller falsch erkannt oder etwas anderes schiefgelaufen. Lieber einmal zu oft nachfragen als falsch buchen.

Lexware Office bleibt der Datenspeicher. Viele Belege liegen dort längst (meist über die Lexware-Scan-App eingespielt) und sind nur halb gut katalogisiert. Der Harness verbessert die vorhandenen Daten in Lexware und baut darauf später einen Workflow, der dem Nutzer die Arbeit erleichtert. Weil Public API und Lexware-MCP nur einen Teil der Funktionen abdecken, ist die Automation der Lexware-Weboberfläche der Hauptzugang; die Public API ist eine wahlweise Ergänzung. Der Agent arbeitet mit fest eingebauten fachlichen Werkzeugen. Details: [`docs/architektur.md`](docs/architektur.md).

**Souveränität ist das Alleinstellungsmerkmal:** *Bei deinem Kerngeschäft machst du dich nicht von einem Anbieter abhängig.* Modell, Anbieter und Serverstandort sind jederzeit austauschbar, es gibt keine Telemetrie, und Datenschutz und Datensicherheit haben Vorrang. **Texterkennung läuft immer lokal**; an Cloud-Modelle gehen nur ausgewählte Textfelder ohne Namen von Personen. Die einzige Ausnahme ist ein Beleg, den Belegritter nicht sicher lesen kann: Ihn darf der KI-Anbieter als Datei ablesen, wenn der Nutzer für genau diesen Beleg Ja sagt. Wir empfehlen lokale Modelle und europäische Anbieter mit AVV; andere wie OpenAI, Anthropic und Google bleiben mit einem kurzen Hinweis wählbar. Rechtssicherheit im Einzelfall versprechen wir nicht. Details: [`docs/datenschutz.md`](docs/datenschutz.md).

Ziel ist ein Werkzeug, das Selbstständigen und kleinen Unternehmen die Buchhaltung deutlich beschleunigt und Fehler verhindert.

## Öffentlich entwickelt

Belegritter ist **Open Source (AGPL-3.0-or-later) und wird von Anfang an öffentlich entwickelt**. Wer einem Werkzeug seine Buchhaltung anvertraut, muss jede Zeile lesen können. Daraus folgt:

- **Keine Secrets im Repo, niemals.** Keine API-Schlüssel, Tokens, Passwörter, Cookies, Sitzungsdaten, Client-Secrets, auch nicht „nur kurz zum Testen“, nicht in Beispielen, nicht in Logs, nicht in Testdaten. Schlüssel kommen aus der Umgebung (`.env`, ausgeschlossen per `.gitignore`) oder dem Schlüsselbund des Betriebssystems. Vor jedem Commit den Diff auf Secrets prüfen.
- **Keine echten Buchhaltungsdaten im Repo:** keine Belege, Kontoauszüge, Umsätze, Kontakte, Rechnungsnummern, IBANs, Organisations- oder Kontakt-IDs. Testdaten sind erfunden. Echte Daten und Antworten der API bleiben in ausgeschlossenen Verzeichnissen (`data/`, `private/`).
- **Die persönlichen Buchungsregeln eines Nutzers sind private Daten.** Das Repo enthält Regelformat, Beispiele und Code, die echten Regeln liegen außerhalb des Repos bzw. in einem ausgeschlossenen Verzeichnis. Die Beispiele in dieser Datei (Telefonanbieter, Steuerberater, Tankstelle) sind bewusst allgemein gehalten.
- **Das Repo ist allgemeingültig.** Belegritter ist ein Produkt für alle, die mit Lexware Office arbeiten, kein Werkzeug für eine einzelne Person. Code, Regeln, Beispiele und Doku setzen kein bestimmtes Konto, keinen Ort und kein bestimmtes Geschäft voraus; Beispiele sind erfunden oder verallgemeinert (*der Steuerberater*, *ein Finanzamt*). Johannes darf als Autor genannt werden.
- **Dritte werden nie genannt:** keine Namen von Steuerberatern, Kunden, Lieferanten, Geschäftspartnern oder Ansprechpartnern, auch nicht in Commits, Issues oder PRs. Große, allgemein bekannte Anbieter (ein großer Telefonanbieter, eine Tankstellenkette) sind unkritisch. Taucht ein solcher Name auf, auch in der Git-Historie, sagt die Session es Johannes, **bevor** etwas gepusht wird.
- **Alles muss dem öffentlichen Blick genügen:** Code, Doku, Commit-Messages, Issues und PRs so schreiben, dass sie jeder lesen darf, auch Lexware selbst. Keine Interna Dritter, keine abfälligen Bemerkungen, keine Anleitungen zum Umgehen von Schutzmaßnahmen.
- **Gesammeltes Wissen bleibt draußen,** auch aus öffentlichen Quellen: Zusammenfassungen der Hilfe, der API oder von Schulungen, Recherche, Mitschriften. Das steht in einem getrennten privaten Repo. Hierher kommt nur Code, die Beschreibung unserer eigenen Software und was sie zur Laufzeit braucht, etwa `src/knowledge/`, in eigenen Worten und mit einer öffentlichen Quelle.
- **Das Repo beschreibt Technik und Produkt.** Rechtliche und geschäftliche Einschätzungen gehören nicht hinein, auch nicht in Commits, Issues oder PRs.
- Browser-Automation arbeitet nur in der eigenen Sitzung des Nutzers mit seinem eigenen Konto. Zugangsdaten verlassen nie seinen Rechner.

## Wissensstand

Was wir über Lexware gesammelt haben (Public API, Abläufe in der Weboberfläche, Hilfe, Aktionen, verwandte Projekte), liegt in einem getrennten privaten Repo. Vor Arbeit an der Anbindung dort lesen, neue Erkenntnisse dort nachtragen (mit Quelle und Datum). Wie der Belegritter gebaut ist, steht in [`docs/`](docs/README.md). Wichtigste Dokumente:

- [`docs/architektur.md`](docs/architektur.md): Leitplanken (Lexware als Datenspeicher, Weboberfläche als Hauptzugang, API als Ergänzung, Regeln getrennt vom Code).
- [`docs/zielarchitektur.md`](docs/zielarchitektur.md): Zielbild. Oberster Grundsatz: installieren, anmelden, läuft, auf fremden Rechnern ohne IT-Kenntnisse.
- [`docs/tests.md`](docs/tests.md): Testebenen und Pflichtfälle, verbindlich vor jeder schreibenden Funktion.
- [`docs/personas.md`](docs/personas.md): Agenten bedienen als Malermeisterin, Bäcker oder IT-Techniker die laufende Anwendung und lösen deren Alltagsaufgaben.
- [`docs/testszenarien.md`](docs/testszenarien.md): was Belegritter im Testkonto beherrschen muss, bevor er an echte Daten darf.
- [`docs/entscheidung-technik.md`](docs/entscheidung-technik.md): warum Vercel AI SDK, AG-UI, Angular, Electron, Playwright und SQLite, und was dagegen verworfen ist.
- [`docs/belegjagd.md`](docs/belegjagd.md): die drei Schritte des Alltags (Belege jagen, buchen, Zahlungen zuordnen), Quellen für Belege und mitgelieferte Regeln.
- [`docs/postfach.md`](docs/postfach.md): Gmail verbinden und dort nach fehlenden Belegen suchen.
- [`docs/werkzeuge.md`](docs/werkzeuge.md): alle Werkzeuge des Assistenten. Entsteht aus `src/agent/tools.ts`, nie von Hand ändern.
- [`docs/harness.md`](docs/harness.md): dünner eigener Harness auf dem Vercel AI SDK mit AG-UI zur Oberfläche, Voreinstellungen fertiger Bausteine, lokale Modelle.
- [`docs/datenschutz.md`](docs/datenschutz.md): Souveränität, Stufen für KI-Anbieter, Datensparsamkeit, rechtliche Grenzen.
- [`docs/plan.md`](docs/plan.md): was es gibt und was als Nächstes kommt.
- [`docs/mitschnitt.md`](docs/mitschnitt.md): Werkzeug nur für die Entwicklung, das festhält, was Belegritter sieht und tut. Kein Teil der Anwendung.
- [`docs/figuren.md`](docs/figuren.md): Ritter und Bürokratiemonster, wo ihre Bilder liegen und wem sie gehören.
- [`landing/design-system/`](landing/design-system/index.html): das Design-Handbuch mit Farben, Schrift, Bausteinen, Figuren und Prompts, veröffentlicht unter `belegritter.ai/design-system/`.

## Arbeitsregeln für dieses Repo

- **Schreibende API-Aufrufe nur mit Johannes' Freigabe.** Lesen ist frei. Alles, was in Lexware etwas anlegt, ändert, verbucht oder festschreibt, wird vorher gezeigt und bestätigt, bis wir gemeinsam etwas anderes festlegen. Festgeschriebene Buchungen lassen sich nicht zurücknehmen (GoBD). Ausgenommen ist das Lexware-Testkonto: Dort darf eine Sitzung ohne Rückfrage anlegen, ändern, löschen und festschreiben. Die Grenzen in [`docs/testszenarien.md`](docs/testszenarien.md#ablauf-im-lexware-testkonto) gelten weiter, vor allem geht nichts nach außen.
- **Jede Aussage über Lexware hat eine selbst geprüfte Quelle,** hier wie im privaten Repo. Sie trägt einen Link auf die Stelle, an der sie steht (Referenz mit Sprungmarke, Kochbuch, Hilfe-Artikel, README). Bevor eine Aussage festgehalten wird, liest die Session die Quelle selbst und findet die Stelle im Originaltext. Aussagen von Recherche-Agenten, aus Suchtreffern oder aus dem Gedächtnis gelten als ungeprüft, bis das geschehen ist; Agenten schmuggeln erfahrungsgemäß Behauptungen ein, die nirgends stehen.
- **Was der Belegritter erklärt, hat eine Quelle mit Lesedatum.** Themen, Tipps und Fallstricke (`src/knowledge/`, `src/core/pitfalls.ts`) stützen sich auf selbst gelesene Stellen, zuerst auf das Gesetz, dann auf die Lexware-Hilfe, dann auf andere öffentliche Stellen. Jede steht mit Tag in `src/knowledge/sources.ts` und erscheint unter der Antwort. Gibt es nichts Öffentliches, verweist eine Nummer auf unsere interne Recherche. Das Datum ändert nur, wer die Quelle neu gelesen hat. `npm run quellen` meldet, was alt oder verschwunden ist.
- **Anführungszeichen nur für wörtliche Zitate.** Eigene Beispiele und Regeln stehen kursiv. Was wir aus Zitaten schließen, ist als Schluss gekennzeichnet. Was wir nicht wissen, steht als offene Frage da, nicht als Vermutung. Echtes API-Verhalten, das wir selbst beobachten, ist ebenfalls eine Quelle; dann mit Datum und ohne echte Daten beschreiben.
- **Committen und Pushen in dieses Repo ohne Rückfrage**, sobald die Tests laufen und der Diff auf Secrets, echte Daten und Namen Dritter geprüft ist. Taucht so etwas auf, gilt: erst Johannes fragen.
- **Rate Limit beachten:** höchstens 2 Anfragen pro Sekunde über alle Endpunkte zusammen, 429 mit Backoff behandeln.
- Texte auf Deutsch mit echten Umlauten, keine festen Zeilenumbrüche im Fließtext.
- Keine neuen Pakete, Tools oder MCP-Server installieren ohne Johannes' Zustimmung (siehe globale Regeln).

## Code und Doku

- **Getroffene Entscheidungen gelten.** Was in `docs/` oder hier festgelegt ist, stellt keine Sitzung erneut zur Wahl. Spricht ein Beleg dagegen, einmal nachfragen, nicht selbst umbauen. Sonst kippt ein pauschales Ja zu einer Vorlage unbemerkt eine frühere Entscheidung.
- **Befunde selbst am Code belegen.** Was ein Agent oder eine Durchsicht meldet, gilt erst, wenn die Stelle gelesen ist.
- **Nur den Ist-Zustand und sein Warum beschreiben,** in Code, Kommentaren und Doku. Was vorher war, steht in der Commit-Message.
- **Woher wir es haben, steht im Code.** Haben wir uns eine Anbindung bei einem anderen Projekt abgeschaut, steht direkt an der Stelle ein Kommentar `VORBILD, BITTE NICHT ENTFERNEN` mit Link auf Datei und Commit und dem Tag. KI-Anbieter ändern ihre Schnittstellen oft. Geht etwas nicht mehr, sieht die Sitzung zuerst dort nach, was sich geändert hat, und zieht Link und Tag nach. Diese Kommentare löscht oder kürzt niemand. Als Vorbild gilt nur, was nachweislich mit echten Konten läuft: Fehlerberichte von Nutzern mit echten Antworten, aufgezeichnete Antworten oder Tests mit echtem Schlüssel. Code allein genügt nicht, er kann ungeprüft von einer KI stammen.
- **Mindestens einmal die Woche nachsehen, ob die KI-Anbieter noch so antworten,** öfter nach eigenem Ermessen und immer vor einer neuen Version: `npm run vorbilder`. Haystack testet jede Nacht mit echten Schlüsseln, RubyLLM zeichnet echte Antworten auf, und zu jedem `VORBILD` zeigt der Befehl, was dort neu ist. Ist ein Lauf rot oder ein Vorbild geändert, liest die Sitzung den Grund und zieht unsere Anbindung nach, wenn er uns betrifft. Danach trägt sie den Tag in `vertrieb/ki-anbieter-eigenheiten.md` im privaten Wissens-Repo ein. Liegt der letzte Eintrag über eine Woche zurück, sieht sie gleich nach.
- **Mindestens einmal die Woche nach neuen Tipps für die Nutzer suchen.** Wo, steht mit dem Tag des letzten Durchgangs in `fundgrube/README.md` im privaten Wissens-Repo. Ein Fund dort ist nur ein Hinweis: In den Belegritter kommt er erst, wenn die Sitzung die Stelle im Gesetz selbst gelesen hat, neu geschrieben und ohne den Namen des Urhebers.
- **Verhalten und Doku ändern sich zusammen.** Ändert sich, welche Daten an ein Modell gehen, wird [`docs/datenschutz.md`](docs/datenschutz.md) in derselben Änderung angepasst, denn darauf verlassen sich Nutzer.
- **Abhängigkeiten zeigen nach innen** ([`docs/zielarchitektur.md`](docs/zielarchitektur.md#aufbau)). `test/architektur.test.ts` prüft es; ein neuer Teil unter `src/` kommt dort in die Reihenfolge. Gemeinsam Benutztes gehört nie in eine Startdatei.
- **Kein `any`.** `unknown` annehmen und prüfen. `!` nur, wo der Wert erkennbar gesichert ist, sonst fällt der Fehler erst beim Nutzer auf.
- **Beträge sind ganze Cent,** Tage `JJJJ-MM-TT`. Mit Kommazahlen stimmen Summen nicht.
- **Zwischen KI und Code gehen nur feste, geprüfte Felder,** nie ein Satz, den der Code deuten müsste. Was der Assistent neu können soll, kommt als Werkzeug in `src/agent/tools.ts`. Einen zweiten Weg, bei dem der Code Sätze liest, gibt es nicht ([`docs/harness.md`](docs/harness.md#das-gespräch-ein-chat-ohne-ende)).
- **Ein Ablauf in Lexware ist genau ein Werkzeug.** Die KI klickt nie selbst; Knöpfe, Seiten und Reihenfolge kennt nur der Code. So geht jeder Ablauf bei jedem Modell gleich.
- **Nichts zweimal schreiben.** Beim zweiten Mal wird daraus eine gemeinsame Funktion, ein Baustein oder ein Test-Helfer, denn Kopien laufen auseinander.
- **Fehler nie verschlucken.** Wer einen abfängt, behandelt ihn oder reicht ihn weiter. Ein stiller Fehler sieht in der Buchhaltung wie ein Erfolg aus.
- **Nie auf Zeit warten, immer auf einen Zustand.** Das gilt für End-to-End-Tests genauso wie für die Automation der Lexware-Oberfläche. Die ist eine AngularJS-Anwendung: Überschrift, Knöpfe und Platzhalter stehen da, lange bevor die Nutzdaten kommen. Gewartet wird auf ein Element, das es nur im fertigen Zustand gibt, etwa die erwartete Nummer oder Summe, nie auf eines, das auch der Zwischenzustand zeigt. Kann eine Liste leer sein, wartet er auf die erste Zeile oder darauf, dass Lexwares Platzhalter verschwinden (`hasRows`). Zählt das Fehlen selbst, etwa bei einer Warnung, wartet er auf genau die eine Auskunft, die darüber entscheidet (`answered`, beide in `src/lexware/loading.ts`). Nie darauf warten, dass gar nichts mehr lädt: Eine Abfrage, die sich ständig wiederholt, hielte ihn für immer auf. `isVisible()` und `count()` warten nicht. Eine Pause ist nur als Takt einer Schleife erlaubt, die einen Zustand prüft und eine Frist hat.
- **Fehler mit einem Test nachstellen,** nicht mit einem Wegwerf-Skript. Ein roter Test wird nie gelöscht oder aufgeweicht, um grün zu werden; weicht der Code von der Doku ab, wird der Code repariert.
- **Nichts aus dem Netz nachladen,** weder in der Oberfläche noch auf der Landingpage: Schriften, Skripte und Bilder liegen im Repo oder kommen als Paket mit. Jeder fremde Abruf verriete die Adresse des Besuchers.
- **Handbuch, Webseite und Anwendung ändern sich zusammen.** Farben, Schrift, Rundungen und Marker stehen nur in `landing/ds/marke.css`, alle drei laden diese Datei. Wer am Design etwas ändert, zieht in derselben Änderung das Design-Handbuch nach, und umgekehrt. Neues kommt dort als *Vorschlag* hinein, nach Johannes' Ja fällt das Etikett weg. Es gilt immer die letzte Fassung, darum steht nirgends, wann etwas abgesprochen wurde. `test/design.test.ts` prüft Werte, Kontraste, Bausteine und Kennzeichnung.
- **Die Landingpage überzeugt Leser, Belegritter einzusetzen.** Ihre Geschichte: Du versinkst im Zettelchaos und hast keine Lust mehr, Knöpfe zu drücken; Belegritter, der AI-Harness speziell für Lexware Office, hilft dir dabei. Jeder Abschnitt beginnt mit der Lage des Lesers, nennt den Gewinn und dann die Funktion dahinter. Was bei der Entscheidung nicht hilft, fliegt raus: Spielereien, technische Abläufe, Kleingedrucktes. Sie zeigt das fertige Produkt, der Stand der Arbeit steht in [`docs/plan.md`](docs/plan.md). Der Belegritter *unterstützt bei* der Buchhaltung, er nimmt sie niemandem ab: Das wäre anmaßend, denn entscheiden muss der Nutzer. Das gilt für alle Texte, auch in der Anwendung. Kein Satz erweckt einen falschen Eindruck, besonders beim Datenschutz.
- **Wir leisten keine Steuerberatung, und das sagt der Belegritter immer dazu.** Steuerliche Hinweise sind Anstöße für das Gespräch: *Besprich mit deinem Steuerberater, ob es sich lohnt …*, nie ein Rat, etwas zu tun. Unter jeder Antwort mit Quellen steht fest *Allgemeine Auskunft, keine Steuerberatung.*, in der Fußzeile der Webseite *Der Belegritter ersetzt keine Steuerberatung.* Diese Sätze bleiben, auch wenn sonst gekürzt wird.
- **Kein Beipackzettel.** Belegritter ist ein Helfer. Das gilt für Landingpage, Anwendung, Impressum und Datenschutzerklärung, und besonders für Sitzungen: Sprachmodelle neigen dazu, bei Datenschutz und Recht jede Ausnahme aufzuzählen und die Sache schlimmer klingen zu lassen, als sie ist.
  - Kein Kleingedrucktes, wo es nicht nötig ist: keine Listen von Ausnahmen, Irrtümern, Grenzen und Sonderfällen, keine Warnkästen und Häkchen zum Absichern. Eine Stärke wird nicht im selben Atemzug relativiert.
  - Technik erscheint als Vorteil: lokale Texterkennung spart Token und schützt die Daten, eine lokale KI ist wählbar. Aufklärung darüber gibt es nicht.
  - Nichts versprechen, was wir nicht versprechen müssen: keine Garantien, keine Fristen und Grenzwerte aus dem Code.
  - Datenschutzerklärung und Impressum enthalten die Pflichtangaben, kurz und sachlich, sonst nichts.
  - Positiv und trotzdem wahr. Geht etwas an einen KI-Anbieter, sagt die Anwendung an dieser Stelle in einem Satz, was und wohin, und der Knopf ist das Ja. Einzelheiten für Entwickler stehen in [`docs/datenschutz.md`](docs/datenschutz.md).
- **Texte für Leser klingen nach einem Menschen.** Kurze Sätze, ein Gedanke pro Satz. Keine Modewörter („nahtlos“, „ganzheitlich“), keine leeren Verstärker („wirklich“, „einfach“), kein „nicht X, sondern Y“ als Effekt, kein Eigenlob („geprüft“, „transparent“), keine Gedankenstriche, nichts Abfälliges über andere Programme.
- **Die Webseite verkauft ein fertiges Produkt.** Nirgends steht dort, dass der Belegritter noch nicht fertig, noch nicht erprobt oder noch nicht zu haben ist, auch nicht als Nebensatz oder Fußnote. Dasselbe gilt für die README und die Texte der Anwendung. Ob es einen Download gibt, zeigt allein der Knopf dafür. Sonst muss vor dem Verkauf jemand solche Reste wieder heraussuchen. Was noch fehlt, steht in [`docs/plan.md`](docs/plan.md).
- **Ritter und Bürokratiemonster weichen nie von ihren Vorlagen ab,** denn ihr Aussehen ist die Marke. Wer ein neues Bild erzeugt, legt es vor dem Einbau groß neben die Vorlage und vergleicht Gesicht, Größenverhältnisse, Rüstung, Köpfe und die Farbe jedes Teils. Bei jeder Abweichung nachsteuern, bis es stimmt ([`docs/figuren.md`](docs/figuren.md#immer-dieselben-zwei)). Der Ritter muss überall derselbe sein; bei anderen Personen genügt Ähnlichkeit.
- **Texte für Nutzer,** auch Fehlermeldungen des Servers, folgen [`app/CLAUDE.md`](app/CLAUDE.md#sprache).

## Vor jedem Commit

1. `npm run typecheck` und `npm test`; bei Änderungen in `app/` dort `npm run format:check`, `npm run lint`, `npm test` und `npm run build`.
2. `npm run pruefen` sucht verbotene Zeichen, Geheimnisse und private Daten. Eine bewusste Ausnahme trägt in derselben Zeile `prüfung-ausnahme: Grund`. Namen, die nie im Repo stehen dürfen, gehören in `private/sperrliste.txt`.
3. Den Diff selbst lesen. Namen, Beträge und Rechnungsnummern erkennt kein Skript.
4. Bei sichtbaren Änderungen die Fläche rendern und die Bilder ansehen ([`app/DESIGN_SYSTEM.md`](app/DESIGN_SYSTEM.md#prüfen)).

## Repository

- GitHub: `JohannesHoppe/belegritter.ai`, öffentlich.
- **Lizenz:** AGPL-3.0-or-later ([`LICENSE`](LICENSE)). Name, Logo und Figuren sind nicht mitlizenziert ([`docs/figuren.md`](docs/figuren.md)). Johannes behält das Recht, den Code auch unter anderen Bedingungen zu lizenzieren, auch kommerziell. Damit das für Beiträge anderer ebenso gilt, unterschreibt jeder andere Beitragende einmal die Vereinbarung in [`CONTRIBUTING.md`](CONTRIBUTING.md) mit einer Datei `contributors/<login>.txt`. Der Workflow `.github/workflows/cla.yml` prüft jeden Pull Request (Labels `cla: missing` und `cla: signed`) und führt dabei nie Code aus dem Pull Request aus. **Pull Requests nur mit `cla: signed` mergen.**
- **Neue Paketversionen** sind möglichst mindestens zwei Wochen alt, damit eine frisch untergeschobene Schadversion vorher auffällt. Das ist keine starre Grenze: Eine jüngere Version braucht eine gründlichere Prüfung samt Suche nach Meldungen dazu. Was erst seit Stunden oder wenigen Tagen da ist, kommt nur auf Johannes' ausdrückliches Wort hinein, etwa für eine schwere Sicherheitslücke.
- **Fremder Code und Abhängigkeiten** kommen nur mit einer Lizenz hinein, die zur AGPL passt und eine andere Lizenzierung des Gesamtwerks erlaubt, etwa MIT, BSD oder Apache-2.0. GPL- und AGPL-Bibliotheken anderer gehören nicht dazu.
- Stand ([`docs/plan.md`](docs/plan.md)): Die Desktop-Anwendung liest, fragt, bucht und verknüpft. Jedes Konto beginnt mit *Nur ansehen*; auf *Arbeiten* schaltet nur der Nutzer selbst um, im echten Konto nie eine Sitzung.
