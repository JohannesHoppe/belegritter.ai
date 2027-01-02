# Design-System

Verbindlich für jede neue oder geänderte Fläche. Grundlage ist Angular Material (Material 3) mit dem CDK, darüber liegen die eigenen Bausteine in `src/app/ui/` und das Theme in `src/styles/theme.scss`. Regeln für den Code: [`CLAUDE.md`](CLAUDE.md).

Drei Gedanken tragen alles:

- **Der Nutzer behält die Kontrolle.** Was der Belegritter gerade tut, ist immer zu sehen und lässt sich immer anhalten.
- **Jede Seite folgt einem Seitentyp.** Wer eine Seite kennt, findet sich auf allen zurecht.
- **Das Bedienelement verrät, was geschieht.** Ein unterstrichener Link führt ins Netz auf eine andere Webseite. Innerhalb der Anwendung führen Knöpfe, Kacheln und das Menü. Ob ein Knopf etwas tut oder woandershin führt, zeigt sein Icon ([Knöpfe und Wege](#knöpfe-und-wege)). Ein Schalter wechselt einen Zustand.

## Rahmen

Der Rahmen (`src/app/shell/`) steht um jede Seite. Eine Seite baut nichts davon nach.

| Teil                                     | Aufgabe                                                                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Band oben** (`app-stage-bar`)          | steht nur im Übungsbetrieb und bei _Nur ansehen_, denn dort geschieht weniger, als man erwartet. _Arbeiten_ ist der Alltag und braucht kein Band, der Schalter zurück steht dann in der Kopfzeile |
| **Navigation links**                     | Gespräch, Übersicht, Rückfragen, Belege, Umsätze, Berichte, Regeln, Logbuch, mit der Zahl des Offenen; einklappbar auf eine Leiste mit Icons                                                      |
| **Mitte**                                | die Seite                                                                                                                                                                                         |
| **Lexware rechts** (`app-lexware-panel`) | in der Desktop-Anwendung, sobald Lexware offen ist: das echte Lexware zum Zusehen und Selbermachen, darüber, wer gerade dran ist, darunter die Schritte                                           |
| **Live rechts** (`app-live-panel`)       | sonst, auch am Handy: Stopp-Knopf, was läuft und ansteht, Bild aus Lexware, was auf den Nutzer wartet, Schritte                                                                                   |

| Fensterbreite | Verhalten                                                                   |
| ------------- | --------------------------------------------------------------------------- |
| unter 768 px  | Sheets füllen den Bildschirm, Navigation und Live sind Schubladen           |
| ab 768 px     | Sheets liegen als Seitenblatt rechts                                        |
| ab 1024 px    | die Navigation steht fest                                                   |
| ab 1280 px    | Live steht neben dem Inhalt; ob offen oder zu, merkt sich die App           |
| ab 1096 px    | Lexware steht neben dem Inhalt, darunter wechselt ein Knopf zwischen beiden |

### Live

- **Jeder Schritt steht da,** der neueste oben, mit Zustand (läuft, erledigt, fehlgeschlagen), Uhrzeit und Ort: in Lexware, Lexware-Schnittstelle oder dieser Rechner. So ist auch Arbeit ohne Fenster zu sehen.
- **Über jedem Bild und jeder Gruppe von Schritten steht die Aufgabe,** für die Arbeit in Lexware genauso wie für die Schnittstelle. Darunter steht, was als Nächstes kommt. So weiß der Nutzer immer, warum gerade etwas geschieht.
- **Zwei Zeichen unterscheiden, wer arbeitet:** Klammern für einen festen Ablauf, ein Stern für einen KI-Agenten, dazu der Name des Modells.
- **Der große Stopp-Knopf ist erreichbar, solange irgendetwas läuft.** Ist die Spalte zu, steht er in der Kopfzeile. Er fragt vorher nicht nach und bricht sofort ab. Den Grund erfragt Belegritter danach im Gespräch. Danach wird aus ihm _Weiter_, daneben steht _Alles verwerfen_. Das Kreuz an einer Aufgabe betrifft nur diese.
- **_Wartet auf dich_ sammelt jede offene Frage** (`app-waiting`), denn im Gespräch rutscht sie nach oben weg. Die Knöpfe sind dieselben wie dort (`app-answer-buttons`). Steht die Frage im Gespräch gerade daneben, genügen ihre ersten zwei Zeilen und der Knopf _Zur Frage_. Ein Ja geht auch, während etwas läuft: Es stellt sich an.
- **Kein altes Bild als aktuelles.** Ist Lexware zu, heißt das Bild _Letztes Bild_; eine neue Aufgabe beginnt ohne das Bild der vorigen.
- **Das Bild ist nur zum Ansehen.** Eingreifen kann der Nutzer in Lexware selbst.
- **Eine getrennte Verbindung wird gezeigt.** Stille darf nicht aussehen wie _alles erledigt_.

### Lexware

- **Ein Fenster.** In der Desktop-Anwendung steht Lexware rechts neben dem Belegritter. Es ist das echte: Der Nutzer kann jederzeit selbst darin klicken.
- **Der Balken darüber sagt, wer dran ist.** Petrol: Der Belegritter arbeitet, daneben steht _Anhalten_. Orange: Er hat angehalten oder wartet auf den Nutzer. Läuft nichts, gibt es keinen Balken.
- **Ein Klick in Lexware hält ihn an.** Während er arbeitet, käme der Klick sonst mitten in seine Eingabe. _Weiter_ lässt ihn die Seite neu ansehen und weiterarbeiten.
- **Der Griff dazwischen verschiebt die Grenze,** mit der Maus oder den Pfeiltasten. Die App merkt sich die Aufteilung, ein Doppelklick teilt wieder gleichmäßig. Wird es links eng, klappt die Navigation von selbst auf die Symbolleiste.
- **_Groß machen_ gibt Lexware das ganze Fenster** bis auf die Symbolleiste. Derselbe Knopf holt den Belegritter zurück.
- **Lexware zeigt immer seine volle Ansicht** und erscheint im schmalen Bereich verkleinert. Für schmale Fenster lässt es selbst Knöpfe weg, die der Nutzer und der Belegritter brauchen.
- **Nichts aus der Oberfläche liegt über Lexware.** Das Betriebssystem zeichnet es immer obenauf. Solange ein Dialog offen ist, steht deshalb ein Bild davon an der Stelle (`data/lexware-view.ts`). Kurze Meldungen erscheinen links.

### Der Belegritter erklärt einen Bereich

Öffnet der Nutzer einen Bereich zum ersten Mal, erscheint der Belegritter unten in der Ecke und erklärt ihn in wenigen Sekunden (`shell/knight-talk.ts`, Filme unter `public/clips/`).

- **Von selbst nur einmal je Bereich,** und stumm: Was er sagt, steht daneben. Das Symbol zeigt den Zustand wie auf der Webseite: durchgestrichener Lautsprecher heißt stumm. Wer den Ton einschaltet, hört ihn von vorn.
- **Nie, während etwas läuft, und nie neben einem Fehler.** Beginnt eine Aufgabe, verschwindet er.
- **Das Kreuz schließt ihn, _Nicht mehr zeigen_ stellt alle ab.** Über den kleinen Ritter in der Kopfzeile kommt jede Erklärung wieder, dann mit Ton.
- **Nicht am Handy** und nicht von selbst, wenn das Gerät Bewegung reduzieren soll.

## Seitentypen

| Die Seite zeigt                            | Typ             | Vorbild                                                        |
| ------------------------------------------ | --------------- | -------------------------------------------------------------- |
| was offen ist und was man als Nächstes tut | **Überblick**   | `features/overview`                                            |
| eine Sammlung zum Durchsehen               | **Liste**       | `features/receipts`, `transactions`, `rules`, `log`, `reports` |
| Entscheidungen, eine nach der anderen      | **Einzelfrage** | `features/questions`                                           |
| eine fortlaufende Unterhaltung             | **Gespräch**    | `features/chat`                                                |
| was vor dem ersten Einsatz nötig ist       | **Einrichtung** | `features/setup`                                               |

Ein neuer Typ wird hier begründet, bevor er gebaut wird.

### Überblick

Figuren und Stand oben, darunter Kacheln, die zur passenden Seite führen, dann die Aufgaben zum Starten. Jede Aufgabe sagt in einem Satz, ob sie etwas in Lexware ändert. Das Bürokratiemonster (`app-monster`) wächst mit der Zahl des Unerledigten und bekommt dabei mehr Köpfe; dieselbe Aussage steht immer als Satz daneben. Eine Zahl trägt den orangen Marker, wenn der Nutzer dran ist. Bilder: [`docs/figuren.md`](../docs/figuren.md).

### Liste

`ui-page` mit den Aktionen im Kopf, `app-load-error` im Slot `[page-banner]`, darunter `ui-data-list`. Einzelheiten öffnen sich im Sheet, damit die Liste stehen bleibt.

Jede Liste kennt vier Zustände:

| Zustand             | Was zu sehen ist                                                                |
| ------------------- | ------------------------------------------------------------------------------- |
| lädt zum ersten Mal | `[loading]`: Ladebalken                                                         |
| Fehler              | `[failed]` und das Banner mit _Erneut versuchen_; schon Geladenes bleibt stehen |
| leer                | `emptyTitle` und `emptyHint`: was fehlt und welcher Knopf weiterhilft           |
| gefüllt             | Zeilen, mit Suche und Anzahl                                                    |

- **Der Stand einer Zeile ist ein Chip mit einem Wort.** Die Wörter stehen an einer Stelle (`receipt-states.ts`), damit derselbe Stand überall gleich heißt.
- **Eine Zeile ist nur bedienbar, wenn sie etwas tut.** Sonst hat sie weder Knopf noch Pfeil.
- **Einträge im Logbuch lassen sich nicht ändern oder löschen,** also gibt es dafür auch keine Knöpfe. Eine geltende Buchung führt über _Falsch gebucht?_ ins Gespräch, die Umbuchung wird ein neuer Eintrag. Nur bei einem unklaren Ausgang sagt der Nutzer dort, ob es in Lexware angekommen ist.
- **Ein unklares Ergebnis ist kein Erfolg** und sieht nicht so aus.

### Bericht

`features/reports` ist eine Liste mit umschaltbarer Ansicht. Der Monat ist keine Sammlung, sondern eine Rechnung: Name links, Betrag rechts, das Ergebnis hervorgehoben. Geschätztes heißt _geschätzt_, und was nicht mitzählt, steht darunter. Was viele Abfragen braucht, startet der Nutzer selbst.

### Einzelfrage

Eine Rückfrage zur Zeit, in schmaler Spalte: Lieferant und Betrag, _Warum ich frage_, _Mein Vorschlag_, Antworten. Ohne Vorschlag gibt es keinen Knopf zum Buchen. _Später_ legt die Frage zurück, ohne etwas zu entscheiden. Solange gebucht wird, bleibt die Frage stehen und sagt das; die nächste kommt erst, wenn die Antwort wirklich erledigt ist.

### Gespräch

Die Startseite. Alles in einer schmalen Spalte, das Neueste unten, das Eingabefeld immer erreichbar. Eigene Sätze stehen rechts und getönt, Belegritter links und gerahmt. Was in Lexware etwas ändert, steht als Frage da, mit _Nein_ und einem Knopf, der die Wirkung nennt. Das Ergebnis tritt an die Stelle der Ankündigung, damit nie zwei Nachrichten über dieselbe Aufgabe Verschiedenes sagen. Einzelheiten stehen auf den Seiten, dorthin führt ein Link.

### Einrichtung

Steht ohne Rahmen da, weil es ohne Verbindung zu Lexware noch nichts zu zeigen gibt. Drei Schritte, oben immer zu sehen: _KI wählen_, _Bei Lexware anmelden_, _Los geht’s_. Je Schritt eine Frage und ein gefüllter Knopf. Sie verlangt nur, ohne was gar nichts geht; alles Weitere richtet sich von selbst ein oder fragt im Gespräch, sobald es gebraucht wird. Meldet sich der Nutzer gerade bei Lexware an, steht Lexware rechts daneben und hier, was er dort als Nächstes tut. Nach einer Ablehnung bleibt die Eingabe stehen. Ist nur das Internet weg, genügt _Erneut versuchen_.

## Bausteine

Jeder Baustein wird aus seiner Datei eingebunden, eine Sammeldatei gibt es nicht. Die vollständigen Eingaben stehen im Quelltext.

| Baustein                    | Aufgabe                                                       | Zu beachten                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ui-page`                   | Titel, Untertitel, Aktionen, Inhalt                           | `width="narrow"` (720 px) zum Lesen und Entscheiden, sonst 1200 px. Slots `[page-actions]`, `[page-banner]`. Die Primäraktion rückt von selbst an ihren Platz                                                                                                                                                                                                                                                      |
| `ui-data-list`              | Tabelle, bei weniger als 720 px eigener Breite eine Liste     | Spalten als `ng-template[uiCol]` mit `role` `primary`, `secondary`, `meta` oder `default`; `default` steht nur in der Tabelle. Bild am Zeilenanfang als `ng-template[uiRowLead]`, Aktionen als `ng-template[uiRowActions]`. `rowClickable` gehört zu `(rowClick)`. Ab 51 Einträgen blättert die Liste, Suche und Anzahl gelten immer für alle. Links und rechts blättern, hoch und runter gehen von Zeile zu Zeile |
| `ui-filter-bar`             | Suchfeld, Auswahlfelder, Anzahl                               | steckt in `ui-data-list`; allein nur über einer anderen Darstellung                                                                                                                                                                                                                                                                                                                                                |
| `UiSheet`, `ui-sheet-frame` | Anlegen und Einzelheiten                                      | Daten über `UI_SHEET_DATA`, Schließen über `UiSheetRef`. Das `<form>` steht um den Rahmen, damit die Eingabetaste absendet. Knöpfe im Slot `[sheet-actions]`                                                                                                                                                                                                                                                       |
| `UiConfirm`                 | Rückfrage der App, liefert `Promise<boolean>`                 | `type`: `primary`, `warning` für Folgenreiches, `danger` für Unumkehrbares                                                                                                                                                                                                                                                                                                                                         |
| `UiToast`                   | kurze Rückmeldung                                             | `success`, `info`, `warning`, `error`. Fehler stehen am längsten                                                                                                                                                                                                                                                                                                                                                   |
| `ui-empty-state`            | Leerzustand                                                   | Bild nur, wo wirklich nichts da ist, nie bei Fehlern oder einer Suche ohne Treffer                                                                                                                                                                                                                                                                                                                                 |
| `UiBreakpoints`             | `phone()` und `desktop()`                                     | keine eigenen Schwellen daneben                                                                                                                                                                                                                                                                                                                                                                                    |
| `app-job-button`            | startet eine Aufgabe                                          | sperrt sich selbst und nennt den Grund                                                                                                                                                                                                                                                                                                                                                                             |
| `app-load-error`            | Banner mit _Erneut versuchen_                                 | bekommt die Quelle aus `Books`                                                                                                                                                                                                                                                                                                                                                                                     |
| `app-chat-input`            | Eingabefeld für jede Aufgabe, mit Büroklammer und Vorschlägen | steht in der Übersicht und im Gespräch                                                                                                                                                                                                                                                                                                                                                                             |
| `app-sales-preview`         | Positionen, Steuer und Summe eines Entwurfs                   |                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `app-show-button`           | öffnet Beleg oder Umsatz im Großen                            | ein Beleg zeigt sich als kleines Bild, mit `large` als großes. Wo schon ein beschrifteter Knopf steht, nur das Bild: `app-document-thumb`                                                                                                                                                                                                                                                                          |
| `app-shares`                | Aufteilung eines Belegs auf Kategorien                        |                                                                                                                                                                                                                                                                                                                                                                                                                    |

Icons: `<mat-icon svgIcon="name" />` aus `src/app/ui/icons.ts`. Fehlt eines, kommt es dort hinzu; Schriftzeichen und Emojis ersetzen kein Icon, weil sie auf jedem Gerät anders aussehen.

## Festlegungen

### Farbe und Schrift

- **Aussehen steht im [Design-Handbuch](../landing/design-system/index.html):** Farben, Schrift, Marker und Etiketten. Dieses Dokument regelt Aufbau und Bedienung.
- **Farben nur über `var(--mat-sys-*)`,** Schriftgrade ebenso. Hat eine Farbe eine Aufgabe, für die Material keine Rolle kennt, dann `var(--farbe-*)`. Die Werte stehen in `landing/ds/marke.css`.
- **Neutrale Fläche, Farbe mit Bedeutung.** Orange heißt _hier bist du dran_, Limette _erledigt_, Petrol _läuft_ oder _Hinweis_, Violett _KI_, Rot _Fehler_ oder _unumkehrbar_. Knöpfe sind schwarz.
- **Marker sparsam:** am aktiven Menüpunkt, an der wichtigsten Aktion der Übersicht und an dem, was gerade läuft.
- **Überschriften und Text in Inter.** Die Schrift kommt als Paket mit. Neue Schriften nur mit freier Lizenz.
- **Beträge rechtsbündig mit gleich breiten Ziffern** (`tabular-nums`), damit sie sich untereinander vergleichen lassen.

### Form und Abstand

- **Rundungen aus der Skala** `--mat-sys-corner-*`: `small` für Felder und Zeilen, `medium` für Banner und gerahmte Listen, `large` für Karten und Sheets, `full` für Chips und Knöpfe.
- **Abstände:** 4 px innerhalb eines Bausteins, 8 zwischen Geschwistern, 16 zwischen zusammengehörigen Blöcken, 24 zwischen Abschnitten.
- **Fließtext höchstens 68 Zeichen breit** (`.intro`, `p.muted`), auch auf einer breiten Seite.
- **Der eigene Platz entscheidet, nicht das Fenster.** Navigation und Live nehmen der Mitte Breite weg. Ob etwas nebeneinander passt, misst der Baustein selbst oder eine Container-Abfrage.

### Knöpfe

| Stufe                  | Wofür                                        |
| ---------------------- | -------------------------------------------- |
| `matButton="filled"`   | die eine Primäraktion der Fläche             |
| `matButton="tonal"`    | weitere Aktionen im Seitenkopf               |
| `matButton="outlined"` | Nebenweg neben der Primäraktion              |
| `matButton`            | Rückzug: Abbrechen, Später, Erneut versuchen |
| `ui-danger` dazu       | Stopp und Unumkehrbares                      |

- **Der Rückzug steht links, die Primäraktion rechts.**
- **Ein gesperrter Knopf nennt seinen Grund.** Unvollständige Eingaben sperren nicht: Der Knopf bleibt frei, und nach dem Absenden steht der Fehler am Feld.
- **Eine Auswahl löst nie eine Aktion aus,** sie setzt nur einen Wert oder eine Ansicht.

### Knöpfe und Wege

Im Code bleibt jeder Weg ein Link (`<a routerLink>`), damit „In neuem Tab öffnen“ und Vorleseprogramme funktionieren. Zu sehen ist ein Knopf (`matButton`). Einen unterstrichenen Link erwartet man nur zu einer Webseite, etwa bei den Quellen unter einer Antwort.

| Der Knopf …                                 | Icon                                         | Beispiel                 |
| ------------------------------------------- | -------------------------------------------- | ------------------------ |
| führt weiter                                | `arrow_forward` hinter dem Text              | _Zu den Umsätzen_        |
| führt zurück                                | `arrow_back` vor dem Text                    | _Zurück_                 |
| führt zu einer Tätigkeit und heißt nach ihr | das der Tätigkeit, vor dem Text              | _Rückfragen beantworten_ |
| führt ins Netz                              | `open_in_new` hinter dem Text                | _Version wechseln_       |
| tut etwas auf der Stelle                    | keines oder das der Tätigkeit, nie ein Pfeil | _Zahlungen zuordnen_     |

- **Höchstens ein Icon je Knopf.** Der Text nennt das Ziel, nie nur _Öffnen_. _Weiter_ steht allein nur zwischen den Schritten der Einrichtung und auf dem Knopf, der Angehaltenes fortsetzt.
- **Freie Namen stehen im Satz, nicht im Knopf.** Ein Knopf ist eine Zeile hoch, ein langer Name liefe am Handy hinaus. Ausnahme ist `app-show-buttons`: Dort nennt jeder Knopf seinen Beleg und bricht dafür um.
- **Kein Link im Satz.** Der Satz nennt das Ziel in Worten, der Knopf steht darunter.
- **Jedes Ziel einmal je Fläche,** auch wenn mehrere Hinweise dorthin führen.
- **Ohne Knopfform** bleiben Menü, Kacheln, Zeilen einer Liste und die Marke im Kopf. _Abbrechen_ bleibt ohne Icon.

`test/architektur.test.ts` prüft Form und Icon jedes Weges.

### Rückmeldung

- **Rückfragen vor dem, was sich nicht zurücknehmen lässt oder vieles auf einmal ändert.** Sonst nicht, denn wer ständig bestätigt, liest nicht mehr.
- **Ein Sheet schließt nur nach Erfolg.** Bei einem Fehler bleibt es offen, mit der Eingabe darin.
- **Eine neue Regel zeigt immer beides:** im Gespräch den Satz des Nutzers und wie der Belegritter ihn versteht. Gespeichert wird erst nach dem Ja.
- **Genau eine Meldung je Vorgang.** Nie `alert()` oder `confirm()` des Browsers.

### Nichts zweimal bauen

Vor jeder eigenen CSS-Zeile in dieser Reihenfolge nachsehen: Variable des Themes, Klasse des Themes, Baustein, Angular Material. Erst dann eine eigene Regel, und nur für das, was an dieser Fläche anders ist. Beim zweiten Mal wandert sie ins Theme.

| Klasse                                                                  | Rolle                                                                                         |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `.intro`, `.muted`, `.small`                                            | Erklärabsatz, gedämpfter Nebentext, kleiner Nebentext                                         |
| `.overline`, `.box-title`                                               | kleine Überschrift einer Gruppe, Titel eines Kastens                                          |
| `.card`, `.item-list`, `.plain-list`, `.fact-list`                      | Kasten, gerahmte Liste, Liste ohne Punkte, Name und Wert                                      |
| `.section-actions`, `.cluster`, `.tight-row`, `.grow`, `.ellipsis`      | Aktionszeile, umbrechende Reihe, enge Reihe, füllt den Platz, kürzt am Ende                   |
| `.chip`, dazu `-done`, `-accent`, `-agent`, `-warn`, `-error`, `-muted` | Zustand in einem Wort: erledigt, läuft oder Hinweis, KI, bitte ansehen, Fehler, nebensächlich |
| `.banner-warn`, `.banner-error`                                         | Band über dem Inhalt                                                                          |
| `.notice-bar`, dazu `-info` und `-error`                                | Band der Hülle über jeder Seite, etwa für ein Sicherheitsupdate                               |
| `.ui-seg`, `.ui-seg-btn`                                                | Umschalter der Ansicht, mit `aria-pressed`                                                    |
| `.sheet-field`, `.sheet-actions`                                        | Feld und Knopfzeile im Sheet                                                                  |
| `.icon-16`, `.icon-18`, `.icon-text`                                    | Icon neben Text                                                                               |
| `.ui-sr-only`                                                           | nur für Vorleseprogramme                                                                      |

## Prüfen

`npm run lint` weist feste Farbwerte, Rundungen in Pixeln, `style="…"` im Template, Browser-Dialoge, `any`, `!` und den direkten Zugriff auf den Gerätespeicher ab. Ob eine Fläche verständlich ist, sieht nur, wer sie ansieht.

**Ansehen:** `npm start` öffnet die App mit erfundenen Daten unter `http://127.0.0.1:4310`. `STUFE` (`practice`, `test`, `read`, `work`) und `LAGE` (`normal`, `leer`, `berg`) stellen die Fälle nach, `ZUGANG` (`missing`, `failed`) die Einrichtung, etwa `STUFE=read LAGE=berg npm start`.

- [ ] Bilder bei 2560, 1440, 834 und 390 px angesehen, mit offener und geschlossener Live-Spalte
- [ ] lädt, Fehler, leer und gefüllt angesehen, dazu die Stufe _Nur ansehen_
- [ ] während eine Aufgabe läuft: Gesperrtes nennt den Grund, Stopp ist erreichbar
- [ ] kein waagerechter Überlauf, kein Fehler in der Konsole
- [ ] mit der Tastatur bedienbar, Fokus sichtbar, Kontrast mindestens 4,5:1
- [ ] eine Primäraktion, Texte nach [`CLAUDE.md`](CLAUDE.md#sprache), Zahlen über `plural()`
- [ ] fehlte ein Baustein oder eine Klasse, stehen sie jetzt im Kit und in diesem Dokument
