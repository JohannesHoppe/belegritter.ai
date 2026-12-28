# Oberfläche

Regeln für die Angular-App in `app/`. Projektweite Regeln: [`../CLAUDE.md`](../CLAUDE.md). Seitentypen, Bausteine und Aussehen: [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md), vor jeder sichtbaren Änderung lesen.

## Grenzen

- **Keine Fachlogik.** Ob gebucht oder gefragt wird und warum, entscheidet der Kern. Die Oberfläche zeigt `reason`, `doubts` und `message` des Servers, statt sie nachzubauen. Sonst gäbe es zwei Meinungen über denselben Beleg.
- **Vom übrigen Repo nur die Typen aus `src/server/protocol.ts`,** über `@protocol` und mit `import type`. Fehlt ein Feld, ändert sich zuerst das Protokoll.
- **Der Server ist die einzige Gegenstelle.** Die App spricht weder mit Lexware noch mit einem KI-Anbieter und lädt nichts aus dem Netz.
- **Belegdaten bleiben im Arbeitsspeicher.** Im Gerätespeicher stehen nur Vorlieben der Ansicht, ausschließlich über `readStored` und `writeStored`; ein gesperrter Speicher wirft sonst schon beim Zugriff.

## Angular

- **Zoneless und standalone.** Was sich in der Ansicht ändern soll, steht in einem Signal; nichts verlässt sich auf Änderungserkennung als Nebenwirkung.
- **Kurzform:** kein `standalone: true`, kein ausdrückliches `OnPush`, keine `NgModule`. `input()`, `output()`, `viewChild()`, `inject()` und das `host`-Objekt statt der Dekoratoren.
- **Signals:** `computed()` leitet ab und schreibt nie. `effect()` ist für Wirkungen nach außen; was ihn nicht erneut auslösen soll, liest er mit `untracked()`. `linkedSignal()` nur, wenn eine Auswahl mit ihrer Quelle zurückgesetzt werden soll, dann mit `source` und `computation`.
- **Templates:** `@if`, `@for`, `@switch`; `track` auf eine Kennung; `$index` nur bei Listen ohne Kennung, die immer als Ganzes ersetzt werden. Keine `AsyncPipe`, kein `ngClass` oder `ngStyle`. Rechnen gehört in ein `computed()`.
- **Weder `any` noch `!`.** Im Template `@if (wert(); as w)`, im Code früh aussteigen.
- **Seiten laden über `loadComponent`,** jede Route hat einen `title`. Zum Wechseln der Seite dient ein `routerLink`, kein Klick-Handler.

## Daten

- **Gelesen wird über `Books`, gestartet, angehalten und beantwortet über `Live`** (`src/app/data/`). Adressen des Servers stehen nur in `Api`, der Satz zu einem Fehler kommt aus `errorMessage()`.
- **Neu geladen wird auf Zuruf des Servers** (`changed`) und nach jedem Verbinden. Die App fragt nicht in Abständen nach. Ausgenommen sind die Einrichtung, denn vor dem Verbinden gibt es keinen Ereignisstrom, und der Fortschritt beim Laden der Spracherkennung.
- **Was da ist, bleibt beim Nachladen und nach einem Fehler stehen.** Eine Liste, die während einer Aufgabe verschwindet, nimmt die Übersicht.
- **Kein vorweggenommener Erfolg.** _Gebucht_ steht erst da, wenn der Server es zurückgelesen hat.
- **Es läuft höchstens eine Aufgabe.** Jeder Knopf, der etwas startet oder beantwortet, fragt `live.blocked(…)` oder `live.blockedFor(…)` und nennt den Grund, wenn er gesperrt ist.

## Bedienbarkeit

- Genau ein `<main>` und ein `<h1>` je Seite, keine Überschriften-Ebene auslassen.
- `<button type="button">` handelt, `<a routerLink>` führt woandershin, ein `div` ist nie anklickbar.
- Ein Knopf nur mit Icon trägt `aria-label` und `title`. Schmückende Icons und Bilder sind für Vorleseprogramme verborgen.
- Laufendes trägt `role="status"`, Fehler `role="alert"`, ein Schalter `aria-pressed`. Farbe steht nie allein, das Wort steht daneben.
- Der Fokusrahmen bleibt sichtbar. Auf Geräten mit Touch sind Bedienelemente mindestens 44 px groß, und keine Seite läuft waagerecht über.

## Sprache

Gilt für alles, was der Nutzer liest, auch für Sätze aus dem Server.

- **Du,** in ganzen, kurzen Sätzen. Wörter wie Server, Port, Datenbank oder JSON kommen nicht vor.
- **Ein Fehler sagt, was zu tun ist,** nicht nur, was schiefging.
- **Knöpfe nennen ihre Wirkung:** _Belege buchen_, nicht _OK_. Eine Rückfrage nennt die Sache beim Namen und sagt, ob es sich zurücknehmen lässt.
- **Gezähltes über `plural()`,** nie _Beleg(e)_. Beträge, Tage und Zeiten über `shared/format.ts`.
- **Kein Beipackzettel:** höchstens zwei Sätze Hinweis, keine Listen von Ausnahmen, keine Häkchen zum Absichern ([`CLAUDE.md`](../CLAUDE.md#code-und-doku)).
- **Immer mit Artikel:** _der Belegritter_, denn er ist eine Figur. Steht _er_ zu weit weg vom Namen oder am Anfang einer Überschrift, dort lieber noch einmal _der Belegritter_. Ohne Artikel bleiben nur Dateinamen und die Marke.
- **Die Marke heißt _belegritter.ai_,** immer mit kleinem b und mit Endung: im Logo, im Fenster- und Seitentitel und in der Fußzeile. Im Satz ist die Figur gemeint, dort steht _der Belegritter_.
- **Sagen, was der Belegritter tut,** ohne andere Programme oder die bisherige Arbeit des Nutzers abzuwerten.
- **Ein Wort je Sache:**

| Sache                                | Wort            | nicht                |
| ------------------------------------ | --------------- | -------------------- |
| Rechnung, Quittung, Gutschrift       | Beleg           | Dokument, Voucher    |
| Zeile auf dem Konto                  | Umsatz          | Transaktion, Buchung |
| Satz, nach dem gebucht wird          | Regel           | Prompt, Filter       |
| offene Entscheidung                  | Rückfrage       | Freigabe, Aufgabe    |
| Umsatz und Beleg zusammenbringen     | verknüpfen      | matchen              |
| was in Lexware geändert wurde        | Logbuch         | Protokoll, Historie  |
| Spalte rechts                        | Live            | Monitor, Konsole     |
| Browser, in dem Belegritter arbeitet | Lexware-Fenster | Browser, Chrome      |

## Tests

- **Vitest über `npm test`,** die Spec liegt neben der Datei. Reine Logik ohne TestBed; Dienste und Komponenten mit Verhalten mit TestBed und Attrappen für `Api` und `EVENT_SOURCE`.
- **Geprüft wird, was der Nutzer sieht,** nicht der Name eines Signals. Auf Asynchrones mit `await fixture.whenStable()` warten, nie eine feste Zeit.
- **`data-testid` nach dem Muster `bereich-sache`** an allem, was ein Test anfasst. Klassen und Texte ändern sich, daran hängt kein Test.
- **Im Browser wie ein Nutzer:** eine Startadresse, danach nur klicken. Ein direkter Sprung verbirgt kaputte Links. Ein Fehler in der Konsole lässt den Test scheitern.
