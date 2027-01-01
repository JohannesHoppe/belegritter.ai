# Zielarchitektur

Stand: 2026-12-23. Dieses Dokument beschreibt, wie das fertige Belegritter aufgebaut ist. Die Leitplanken und ihre Gründe stehen in [architektur.md](architektur.md), die Wahl der Technik in [entscheidung-technik.md](entscheidung-technik.md), die Prüfungen in [tests.md](tests.md), die Reihenfolge in [plan.md](plan.md).

## Für wen

Für die kleinsten Unternehmen: der Handwerksbetrieb mit ein paar Angestellten, die Freiberuflerin, die nur sich selbst verwaltet. Eine Person kümmert sich um die Buchhaltung, meist abends, an einem Rechner, mit einem Lexware-Konto.

Daraus folgt, was es **nicht** gibt: Benutzerverwaltung, Rollen, Mandanten, Mehrplatzbetrieb.

## Oberster Grundsatz: installieren, anmelden, läuft

1. Installer von der Webseite laden: DMG für macOS, Setup-EXE für Windows, ein Paket für Ubuntu, Debian und Linux Mint.
2. Installieren und öffnen. Nichts anderes ist nötig: kein Node.js, kein Docker, keine Datenbank, kein Terminal, keine Administratorrechte unter Windows.
3. *Ausprobieren* im [Übungsbetrieb](#vertrauen-in-stufen) oder *Mit Lexware loslegen*: Das ist die erste Frage. Wer ausprobiert, sagt, was er macht, nimmt die vorausgewählte kostenlose KI oder eine andere und ist ohne Lexware-Konto im Übungsbetrieb. Sonst wählt er seine KI und meldet sich bei Lexware an. Der Weg zum KI-Schlüssel steht in drei Schritten daneben, das Modell ist vorausgewählt.
4. Der Belegritter liest den Bestand und sagt in der Begrüßung, wie viele Belege warten.

Regeln dafür:

- **Technik bleibt unsichtbar.** Wörter wie Server, Port oder Datenbank kommen im normalen Ablauf nicht vor. *API-Schlüssel* steht nur bei der Einrichtung, weil der Knopf in Lexware so heißt.
- **Gesprochen wird mit der KI, gebucht nach Regeln.** Was der Nutzer schreibt, versteht der Assistent. Regeln, Ausreißer, Bestandsbericht, Logbuch und Knöpfe arbeiten ohne Modell, damit ein Ausfall des Anbieters die Buchhaltung nicht anhält.
- **Das Handy ist ein Zusatz,** ab Werk aus. Solange es aus ist, nimmt die Anwendung nur Verbindungen vom eigenen Rechner an.
- **Fehler sagen, was zu tun ist,** in einem Satz ohne Fachsprache.

## Vertrauen in Stufen

Niemand lässt ein fremdes Programm sofort an die eigene Buchhaltung. Der Nutzer entscheidet selbst, wann er die nächste Stufe betritt:

| Stufe | Womit | Was der Nutzer braucht |
|---|---|---|
| **1 Übungsbetrieb** | erfundener Betrieb mit erfundenen Belegen, in der Anwendung enthalten; alles lässt sich ausprobieren, auch Buchen und Rückgängigmachen | eine KI, kein Lexware-Konto |
| **2 Nur ansehen** | Vorschläge und Berichte zum verbundenen Lexware-Konto; geschrieben wird nichts | ein Lexware-Konto |
| **3 Arbeiten** | Hochladen, Buchen und Verknüpfen nach den Regeln aus [architektur.md](architektur.md#6-eindeutiges-selbstständig-bei-zweifeln-fragen) | bewusstes Einschalten |

**Jedes Konto beginnt mit *Nur ansehen*.** Umgeschaltet wird oben in der Anwendung, und Belegritter fragt dabei einmal nach und nennt den Betrieb. Die Freigabe hängt an der Kennung, die Lexware dem Betrieb gibt, denn ein Firmenname kann doppelt vorkommen. Zurück geht es jederzeit ohne Nachfrage, nur nicht mitten in einem Auftrag. Der Server prüft die Freigabe vor jeder Änderung selbst; die Kommandozeile hält sich an dieselbe.

**Ein Testkonto ist für Belegritter ein Konto wie jedes andere.** Woran sollte er es auch erkennen. Wer erst mit Übungsbelegen in echtem Lexware Office probieren will, legt eines an: „The signup only requires email and password“, „free within 30 days“ ([Lexware-Referenz][lx-trial]).

Der Übungsbetrieb ist derselbe Belegritter, nur steht dahinter ein nachgebautes Lexware (`src/practice/`). Regeln, Rückfragen, Logbuch und Übungsbuchhaltung liegen im Arbeitsspeicher: Jede Übung fängt von vorn an, und echte Daten berührt sie nie. Das Fenster beantwortet jede Anfrage selbst, keine geht ins Netz. Zum Verknüpfen braucht es auch hier Chrome oder Edge, für das Gespräch den Assistenten. Geöffnet wird er beim ersten Start neben der Eingabe des Schlüssels. Die Oberfläche zeigt unübersehbar, in welcher Stufe man ist.

## Aufbau

```
Rechner des Nutzers
┌───────────────────────────────────────────────────────────────┐
│ Desktop-Hülle (Electron)                                      │
│   Fenster, Symbol in der Leiste, Autostart, Schlüsselbund     │
│                                                               │
│   Oberfläche (Angular) ── AG-UI + HTTP ──▶ Server (Node.js)   │
│                                             │                 │
│              ┌──────────────┬───────────────┼──────────────┐  │
│              ▼              ▼               ▼              ▼  │
│           Agent          Kern           Lexware        Speicher│
│       Vercel AI SDK   Regeln, Aus-     Playwright,      SQLite │
│                       reißer, Rück-    eigenes Profil          │
│                       fragen, Logbuch                          │
└──────────────┬──────────────────────────────┬─────────────────┘
               ▼                              ▼
      gewählter KI-Anbieter            Lexware Office
      (oder lokales Modell)
```

| Teil | Verzeichnis | Aufgabe | Darf nicht |
|---|---|---|---|
| **Kern** | `src/core/` | Regeln, Ausreißer, Rückfragen, Logbuch, Entscheidung *ausführen oder fragen* | Browser, Netz, Electron oder ein Modell kennen |
| **Lexware** | `src/lexware/` | fachliche Werkzeuge zum Lesen und Schreiben, je Seite ein Modul | selbst entscheiden, ob geschrieben wird |
| **Portale** | `src/portals/` | Rechnungen aus Kundenportalen holen, je Portal ein Modul | etwas kaufen, ändern oder Zugangsdaten eingeben |
| **Sprache** | `src/speech/` | Gesprochenes auf diesem Rechner in Text verwandeln | Ton oder Text behalten, den Text deuten |
| **Dokumente** | `src/documents/` | Text aus PDFs holen, in einem eigenen Prozess ohne Rechte | Inhalte deuten |
| **Ablauf** | `src/flow/` | verbindet die Teile: holen, lesen, entscheiden, buchen oder fragen | eigene Buchungsregeln enthalten |
| **Kurse** | `src/rates/` | Referenzkurse der EZB zum Vergleich fremder Währungen | über Buchungen entscheiden |
| **Handy** | `src/remote/` | der verschlüsselte Kanal zwischen Handy und Rechner, beide Seiten | Inhalte deuten, mehr erlauben als seine Liste |
| **Agent** | `src/agent/` | Modelle, Schleife, Übersetzung nach AG-UI | an Kern und Logbuch vorbei schreiben |
| **Speicher** | `src/storage/` | SQLite, Migrationen, Sicherung | |
| **Server** | `src/server/` | HTTP, AG-UI, Kopplung des Handys, liefert die Oberfläche aus | Fachlogik enthalten |
| **Oberfläche** | `app/` | Angular-Web-App | Fachlogik enthalten, Lexware oder KI direkt ansprechen |
| **Vermittler** | `vermittler/` | eigenes Programm im Netz: reicht verschlüsselte Pakete zwischen Handy und Rechner weiter | Code ausliefern, Inhalte kennen, etwas speichern oder protokollieren |
| **Hülle** | `desktop/` | Fenster, Autostart, Schlüsselbund, Updates | Fachlogik enthalten |

Abhängigkeiten zeigen nur nach innen, der Kern kennt keinen der anderen Teile. Ein Test prüft das anhand der Importe.

### Der Server läuft im Installer mit

Electron 45 enthält Node.js 24 ([Versionsliste][el-rel]). Der Server läuft darin als eigener Prozess über [`utilityProcess`][el-util]. Derselbe Code startet in der Entwicklung und im Test direkt mit Node.js, ohne Electron. Stürzt der Server ab, startet die Hülle ihn neu; die Oberfläche verbindet sich wieder.

Die Hülle lädt nur die eigene Oberfläche. Ihre Einstellungen folgen der [Sicherheitsliste von Electron][el-sec], unter anderem: kein Node.js in der Oberfläche, getrennter Kontext, Sandbox, strenge Content-Security-Policy, keine fremden Seiten.

### Browser für Lexware

Lexware läuft mit eigenem Profil, getrennt vom Alltagsbrowser. Die Desktop-Anwendung bringt dafür alles mit: Lexware steht rechts im selben Fenster, angezeigt vom Chromium, das in Electron ohnehin steckt (`desktop/lexwareArea.ts`). Die Oberfläche hält den Platz frei, die Hülle legt Lexware darauf. Beide wissen nichts voneinander, und die Lexware-Seite erreicht weder die Oberfläche noch den Server. Niemand muss dafür einen bestimmten Browser installiert haben, und jeder arbeitet mit genau der Fassung, mit der getestet wurde. Aus dem Quelltext ohne Hülle gestartet, öffnet der Belegritter das installierte Chrome, sonst Edge, in einem eigenen Fenster.

## Der Weg einer Aktion

1. **Lesen:** Ein Lexware-Werkzeug liest den Beleg.
2. **Bewerten:** Der Kern sucht passende Regeln und prüft auf Ausreißer. Nur was offenbleibt, geht an das Modell, mit bereinigten Feldern ([datenschutz.md](datenschutz.md#weg-eines-belegs)).
3. **Entscheiden:** Der Kern entscheidet nach [festen Regeln](architektur.md#6-eindeutiges-selbstständig-bei-zweifeln-fragen), ob er ausführt oder fragt. Rückfragen landen in der Datenbank.
4. **Vormerken:** Die Absicht steht im Logbuch, bevor geschrieben wird.
5. **Schreiben und zurücklesen:** Ein Werkzeug ändert den Beleg und vergleicht das Ergebnis.
6. **Abschließen:** Das Ergebnis steht im Logbuch.

Was in Lexware schreibt, liegt in `src/lexware/`, je Vorgang an einer Stelle: Belege, Umsätze und Kasse, Entwürfe, Dauerbelege, Bankabruf und Export. Das Hochladen aus dem Ordner steht in `src/flow/inbox.ts`. Jede dieser Stellen verlangt vorher den Logbucheintrag, Agent und Oberfläche kommen daran nicht vorbei. Dort wirkt auch *Stopp*: Hat der Nutzer angehalten, nimmt das Logbuch nichts Neues an, und die Änderung unterbleibt.

**So läuft es auf der Kommandozeile** (`src/flow/processReceipts.ts`), ohne KI:

| Aufruf | Wirkung |
|---|---|
| `npm run belege -- vorschau` | zeigt für jeden ungeprüften Beleg, was geschähe; ändert nichts |
| `npm run belege -- buchen` | bucht Eindeutiges, merkt sich Rückfragen |
| `npm run belege -- fragen` | geht offene Rückfragen durch: *ja* bucht den Vorschlag, *selbst* überlässt den Beleg dem Nutzer, auch wenn später eine Regel passt, *später* lässt ihn offen |
| `npm run belege -- logbuch` | zeigt alle Änderungen in Lexware |

- *buchen* und *fragen* arbeiten nur in einem Betrieb, der in der Anwendung auf *Arbeiten* steht, `vorschau` arbeitet mit jedem Konto. Mit `--testkonto` gelten auch auf der Kommandozeile eigene Regeln, Rückfragen und ein eigenes Logbuch.
- Nimmt Lexware einen Beleg so nicht an, wird daraus eine Rückfrage, und der nächste Beleg kommt an die Reihe.
- Neben der eigenen Texterkennung zählt, was Lexware auf dem Beleg erkannt hat. Weichen Betrag, Datum, Lieferant oder Art voneinander ab, wird gefragt.
- Den gelesenen Text jedes Belegs speichert Belegritter lokal, damit keiner zweimal durch die Texterkennung muss.
- Bleibt unklar, ob eine Kategorie am Beleg ankam, sieht er beim nächsten Mal selbst nach: Was dann am Beleg steht, gilt. Dieselbe Kategorie zweimal zu setzen schadet nicht. Deshalb hält das auch nichts auf, und was der Nutzer inzwischen selbst gebucht hat, bleibt stehen.
- Anders bei allem, was beim zweiten Mal doppelt da wäre: Zahlungen, Kasseneinträge, eingelesene Umsätze. Solange dort ein Ergebnis unklar ist, ändert er nichts, was dieselbe Zahlung, denselben Beleg, die Kasse oder denselben Import betrifft, und nennt den Eintrag, der im Weg steht (`refuseIfUnclear` in `src/lexware/transactions.ts`). Alles andere geht weiter. Klärt es sich beim nächsten Nachsehen nicht, sagt der Nutzer im Logbuch, ob die Änderung angekommen ist.
- Je Datenverzeichnis arbeitet nur ein Belegritter. Läuft die Anwendung, ändern `buchen`, `fragen` und die schreibenden Befehle zu Umsätzen nichts, bis sie beendet ist.

## Takt und Kurzmeldung

Solange die Anwendung läuft, sieht Belegritter jede Stunde von sich aus nach neuen Belegen und Umsätzen (`src/server/rhythm.ts`). Er darf dabei nie mehr als sonst:

- Bei *Nur ansehen* liest er nur. Bei *Arbeiten* lädt er hoch, was im Ordner liegt, und bucht, was eine Regel ohne Rückfrage erlaubt. Alles andere wird eine Rückfrage.
- Umsätze gibt es nur in der Weboberfläche. Ist Lexware offen, liest er sie dort in einer Seite im Hintergrund, sonst in einem unsichtbaren Browser mit derselben Anmeldung. Was der Nutzer vor sich hat, bleibt, wie es ist. Bei *Arbeiten* verknüpft er dabei, was eindeutig ist. Neue Umsätze von der Bank ruft er nicht ab, denn das kann eine TAN verlangen.
- Ist der Nutzer bei Lexware nicht angemeldet, sagt er das einmal und lässt die Umsätze bis zur nächsten Anmeldung aus.
- Läuft schon etwas, wartet die Runde. Sie selbst sieht sich höchstens zehn Belege an, damit der Nutzer nicht lange warten muss; der Rest folgt in den nächsten Runden. *Stopp* gilt auch hier.
- War der Rechner im Ruhezustand oder die Anwendung zu, holt er danach eine Runde nach, nicht jede versäumte.
- Im Übungsbetrieb ruht der Takt.

Mit der ersten Runde des Tages ab 6 Uhr kommt die Kurzmeldung ins Gespräch: was er allein gebucht hat, wie viele Rückfragen und ungebuchte Belege warten, welche Zahlungen nur noch ein Ja brauchen, zu wie vielen Abbuchungen ein Beleg fehlt, was überfällig ist und welche Zahlung nach einer Regel fehlt. Ist nichts offen oder steht noch dasselbe da wie beim letzten Mal, schweigt er. Neue Rückfragen meldet er gleich, dasselbe Problem nur einmal.

Bei *Arbeiten* fragt er danach auch von sich aus nach einem einzelnen Vorgang (`src/core/nudges.ts`), höchstens einmal am Tag und nach jedem nur einmal. Das Dringendste kommt zuerst:

1. Eine Rechnung ist seit mindestens 7 Tagen überfällig: Er legt die Zahlungserinnerung zum Ja vor. Steht unter den Umsätzen schon Geld, das dazu passen könnte, fragt er nicht.
2. Ein Angebot ist angenommen, und es gibt keine Rechnung dazu: Er legt den Rechnungsentwurf zum Ja vor.
3. Ein Angebot ist seit mindestens 14 Tagen offen: Er fragt, ob der Kunde zugesagt hat, und bietet dieselbe Rechnung an.

Daneben kommt höchstens ein Hinweis am Tag, ein Fallstrick oder ein Tipp zu etwas, das zum ersten Mal vorkam. Er wartet, solange eine Frage offen ist, denn ein geschriebenes Ja gilt immer der letzten. Passt er genau zu dem, was der Nutzer gerade tut, kommt er auch als zweiter am Tag, etwa der zur A1-Bescheinigung beim Angebot an einen Kunden im Ausland.

Angebote, die älter als 90 Tage sind, lässt er ruhen. Wartet im Gespräch schon eine Frage, stellt er keine zweite. Liegt das Angebot auf Wiedervorlage, wartet er auf diesen Tag. Auch hier entstehen nur Entwürfe, verschickt wird erst nach einem eigenen Ja.

## Daten auf dem Rechner

Alles liegt im Datenverzeichnis des Betriebssystems für Anwendungen, nie im Programmordner. Ein Update oder eine Neuinstallation rührt es nicht an.

| Was | Wo |
|---|---|
| Regeln, Rückfragen, Zwischenspeicher, Gespräche, Einstellungen | SQLite-Datenbank |
| Logbuch | eigene SQLite-Datenbank, nur anhängbar, getrennt gesichert |
| Browser-Sitzung | eigenes Profil, nur für den Nutzer lesbar. Die Anmeldung bei Lexware, die einen Neustart überdauert, liegt darin verschlüsselt über [`safeStorage`][el-safe], wo das Betriebssystem einen Schlüsselspeicher hat |
| Lexware-Schlüssel, KI-Schlüssel, Handy-Kopplung | verschlüsselt über [`safeStorage`][el-safe], also mit den Mitteln des Betriebssystems. Gibt das Betriebssystem keinen Schlüsselspeicher frei, sagt die Anwendung das und behält den Schlüssel nur bis zum Beenden, statt ihn ungeschützt zu speichern |

**Migrationen** laufen beim Start. Vorher entsteht neben der Datenbank eine Kopie des alten Stands mit der Endung `.stand-` und seiner Nummer. Schlägt eine Migration fehl, bleibt die alte Datenbank unverändert, und die Anwendung nennt den nächsten Schritt.

## Schnittstellen

- **AG-UI** für das Gespräch, sobald ein Modell Antworten im Fluss schreibt ([harness.md](harness.md#das-gespräch-ein-chat-ohne-ende)), **HTTP mit JSON** für Rückfragen, Logbuch, Regeln und Einstellungen. Eingaben werden gegen ein Schema geprüft, Fehler haben immer dieselbe Form mit festem Fehlercode und einem verständlichen Satz.
- Der Server lauscht auf `127.0.0.1` an einem freien Port. Jede Anfrage braucht ein zufälliges Geheimnis, das Hülle und Oberfläche beim Start teilen, und wird auf ihre Herkunft geprüft. So kann keine fremde Webseite im Browser des Nutzers die Anwendung bedienen.
- Das Handy bekommt bei der Kopplung einen eigenen, widerrufbaren Zugang.

**So läuft es heute:** `npm run app` startet den Server (`src/server/`) und nennt die Adresse der Oberfläche. Was beide austauschen, steht in `src/server/protocol.ts`. In Lexware läuft immer nur eine Aufgabe (`src/server/live.ts`), was der Nutzer im Gespräch freigibt, stellt sich dahinter an. Daneben kann ein KI-Agent nachdenken. Jede Aufgabe sagt, ob ein fester Ablauf oder ein Agent arbeitet, und jeder Schritt nennt seine Aufgabe, ob in Lexware oder über die Schnittstelle. Schritte, Aufgaben und laufend Bilder aus Lexware gehen als Ereignisse an die Oberfläche.

**Anhalten und weitermachen:** *Stopp*, neben Lexware *Anhalten*, bricht sofort ab, auch mitten in einem Klick oder einer Anfrage, und hält alles an, was ansteht. Dasselbe geschieht, wenn der Nutzer währenddessen in Lexware klickt. Belegritter lässt Lexware dabei los. Es bleibt stehen, wie es ist, und der Nutzer kann darin selbst etwas ändern. Im Gespräch fragt Belegritter nach dem Grund. *Weiter* sieht zuerst nach, was in Lexware noch angekommen ist, und beginnt den Auftrag dann mit dem neuen Stand; Fertiges bleibt fertig. *Alles verwerfen* räumt ab, was läuft und ansteht. Geht Lexware zu, endet nur die laufende Aufgabe.

**Unterbrechungen von außen:** Fällt das Internet oder Lexware aus, wartet Belegritter und sagt es im Gespräch. Verlangt Lexware eine neue Anmeldung, bittet er darum. Danach macht er von selbst weiter (`src/server/recovery.ts`):

- Lesen wiederholt er einfach. Was diesen Rechner nie verlassen hat, schickt er noch einmal.
- Bei jeder anderen Änderung sieht er erst nach. Ist sie angekommen, wiederholt er nichts. Fehlt sie sicher, wiederholt er sie. Lässt es sich nicht klären, sagt er das, und der Nutzer entscheidet.
- Manches zeigt Lexware erst nach Minuten. Wo ein zweites Mal etwas doppelt anlegen könnte, wartet er deshalb bis zu zehn Minuten. Beim Archivieren, Fertigstellen und Löschen und beim Ändern eines Entwurfs oder Kontakts genügt eine halbe.
- Verschicken und Stornieren wiederholt er nie von selbst.
- War Belegritter oder der Rechner aus, klärt er beim nächsten Start, was offen blieb.

Die Bilder werden nicht gespeichert. `npm run desktop` öffnet dasselbe als Desktop-Anwendung (`desktop/`): Der Server läuft dort als eigener Prozess, startet nach einem Absturz neu und bringt beim Beenden den angefangenen Schritt zu Ende.

**Der erste Start** hat vier Schritte, alles andere richtet sich von selbst ein oder fragt erst, wenn es gebraucht wird:

1. **Dein Geschäft.** Eine oder mehrere Betriebsarten antippen, oder in eigenen Worten schreiben, was man macht. Damit kennt der Assistent von Anfang an Alltag und typische Fallen ([harness.md](harness.md)). Danach richtet sich auch, welche KI der Belegritter empfiehlt.
2. **KI wählen.** Anbieter antippen, Schlüssel einfügen oder ein Modell auf dem eigenen Rechner nehmen. Dieser Schritt lässt sich nicht überspringen, denn ohne KI versteht der Belegritter keinen Satz. Erst danach gibt es den Übungsbetrieb.
3. **Bei Lexware anmelden.** Der Belegritter öffnet Lexware, wartet auf die Anmeldung und fragt nach dem Ja zu Lexwares Nutzungsbedingungen. Danach erstellt er den Schlüssel für die Public API selbst. Einen eigenen Schlüssel einzufügen geht auch.
4. **Los geht's.** Im Gespräch steht, was der Belegritter schon gesehen hat und wo der Belegordner liegt. Der Ordner ist schon angelegt, in den Dokumenten des Nutzers, und lässt sich auf der Seite *Belege* ändern. Liegt im ausgesuchten Ordner schon etwas, entsteht darin ein eigener, denn alles im Belegordner geht zu Lexware. Die Texterkennung lädt der Belegritter im Hintergrund.

Nach dem Postfach fragt er erst, wenn darin zum ersten Mal etwas gesucht werden soll.

Den Schlüssel prüft die Anwendung bei Lexware, bevor sie ihn annimmt. Er gehört zu genau einem Betrieb; welcher das ist, steht bei den Daten selbst. Einen Schlüssel eines anderen lehnt sie ab, damit sich Regeln und Logbuch nicht vermischen. Was danach noch fehlt, steht in der Übersicht. Mit `--testkonto` hat die Anwendung einen eigenen Schlüssel, eine eigene Sitzung und eigene Datenbanken. Das trennt bei der Entwicklung erfundene Daten von echten und ändert nichts daran, was Belegritter darf.

## KI

- **Anmelden statt Schlüssel, wo ein Anbieter das erlaubt.** Für ChatGPT gibt es ein Verfahren für Open-Source- und lokale Anwendungen: Der Nutzer meldet sich im Browser an und nutzt sein Plus- oder Pro-Abo, „without creating or configuring an API key“ ([OpenAI][siwc]). Das ist der bequeme Einstieg zum Kennenlernen, dauerhaft empfehlen wir lokale Modelle und europäische Anbieter ([datenschutz.md](datenschutz.md#anmelden-statt-schlüssel)).
- Anbieter werden immer als Objekt eingebunden, nie als Text ([Grund](harness.md#voreinstellungen-die-wir-abschalten-müssen)).
- Ob ein Modell als *lokal* gilt, prüft der Code bei jedem Aufruf: Die Adresse muss auf den eigenen Rechner zeigen, und Modelle, die ein lokaler Dienst nur an eine Cloud weiterreicht, zählen nicht dazu.
- Jede Anfrage hat eine Zeitgrenze. Eine Notbremse hält den Assistenten an, wenn er an einem Tag 100 Dollar verbraucht hat, und fragt, ob er weiterarbeiten soll.
- Fällt das Modell aus, arbeitet der Rest weiter; offene Fälle werden zu Rückfragen.

## Auslieferung

| System | Format | Voraussetzung für einen Start ohne Hürden |
|---|---|---|
| macOS | DMG für Apple-Chip und Intel | Signatur und Notarisierung durch Apple ([Electron-Doku][el-sign]) |
| Windows | Setup-EXE, Installation für den einzelnen Nutzer | Signatur. Auch signierte Programme meldet Windows anfangs als unbekannt: „app flagged as unrecognized until reputation accumulates“ ([Microsoft][ms-smart]). Im Microsoft Store entfällt die Warnung (ebd.) |
| Linux | Paket (`.deb`) für Ubuntu, Debian und Linux Mint, sonst AppImage | |

- Gebaut wird mit `electron-builder`, das DMG, NSIS-Setup, `.deb` und AppImage aus einer Konfiguration erzeugt ([Doku][eb]).
- Gebaut wird ausschließlich in der CI aus dem öffentlichen Quellcode, jedes System auf seinem eigenen Betriebssystem. Zu jeder veröffentlichten Datei gehört ein von GitHub unterschriebener Herkunftsnachweis über Commit und Baulauf ([herkunft.md](herkunft.md)). Bitgleiche Bauten sind ein Ziel, keine Zusage. Ablauf: [veroeffentlichen.md](veroeffentlichen.md).
- Die Anwendung liegt unverpackt im Installer, ohne asar-Archiv: Der abgeschottete Leseprozess darf nur einzelne Ordner lesen, und jeder kann nachsehen, was läuft.
- **Updates** bietet die Anwendung an und installiert sie nach Zustimmung. Die Prüfung überträgt keine Buchhaltungsdaten und lässt sich abschalten. Während einer laufenden Aktion gibt es kein Update.
- Deinstallieren entfernt das Programm. Ob auch die Daten gelöscht werden, entscheidet der Nutzer; das Logbuch lässt sich vorher exportieren.

Unter Ubuntu 24.04 startet das AppImage nicht ohne Eingriff: Es verlangt `libfuse.so.2`, und die ist dort nicht dabei (01.01.2027, eigener Versuch auf GitHub). Deshalb führt die Webseite zum Paket.

## Offene Fragen

1. Signaturen: Wer steht als Herausgeber darin? Microsofts Signaturdienst steht in der EU nur Organisationen offen ([Voraussetzungen][ms-sign]).
2. Funktioniert die Anmeldung mit ChatGPT über das Vercel AI SDK? OpenAI verlangt dort unter anderem `store: false`, Streaming und gruppierte Werkzeuge ([Grenzen][siwc-lim]).
3. Lokales Modell: mitliefern, nachladen oder ein vorhandenes ansprechen?
4. Liest die Texterkennung unter Windows und Linux auch in der verpackten Anwendung? Ausprobiert ist das nur auf dem Mac.

[lx-trial]: https://developers.lexware.io/docs/
[siwc]: https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt
[siwc-lim]: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
[el-rel]: https://releases.electronjs.org/
[el-util]: https://github.com/electron/electron/blob/main/docs/api/utility-process.md
[el-sec]: https://github.com/electron/electron/blob/main/docs/tutorial/security.md
[el-safe]: https://github.com/electron/electron/blob/main/docs/api/safe-storage.md
[el-sign]: https://github.com/electron/electron/blob/main/docs/tutorial/code-signing.md
[eb]: https://github.com/electron-userland/electron-builder/blob/master/website/docs/targets.md
[ms-smart]: https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation
[ms-sign]: https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart
