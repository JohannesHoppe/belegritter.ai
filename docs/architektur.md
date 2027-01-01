# Architektur: Leitplanken

Stand: 2026-12-23. Das hier sind die Entscheidungen, nach denen wir bauen.

## 0. Läuft beim Nutzer, ohne Server von uns

Belegritter ist eine **lokale Anwendung für Windows, macOS und Linux**: ein kleiner Server auf dem Rechner der Person, die sie benutzt, bedient über eine Web-App am selben Rechner oder [vom Handy](#8-oberfläche-am-desktop-und-am-handy). Am Rechner läuft nichts über einen Server des Projekts: kein Backend, kein Konto bei uns, keine Synchronisation, keine Telemetrie.

**Eine Ausnahme wählt der Nutzer selbst:** Wer ein Handy koppelt, braucht unseren Server als [Vermittler](#8-oberfläche-am-desktop-und-am-handy). Er reicht verschlüsselte Daten weiter und speichert nichts. Wer nur am Rechner arbeitet, hat mit ihm nichts zu tun.

Warum: Buchhaltungsdaten sind hochsensibel, und ein zentraler Server wäre ein Honigtopf. Daten, die wir nie bekommen, können bei uns weder verloren gehen noch missbraucht werden. Nutzer müssen uns nicht vertrauen, sondern nur dem Code, den sie lesen können (siehe Open Source in [CLAUDE.md](../CLAUDE.md)).

Folgen:

- **KI nach Wahl des Nutzers, Europa zuerst:** Modell, Anbieter und Standort sind austauschbar; welche Anbieter wir empfehlen und wovor wir warnen, steht in [datenschutz.md](datenschutz.md). Aufgaben gehen entweder an ein lokales Modell auf dem eigenen Rechner oder an einen Cloud-Anbieter (etwa OpenAI, Anthropic, Google, Mistral, Hetzner, STACKIT oder Scaleway) mit dem **eigenen Schlüssel des Nutzers**. Die Verbindung läuft direkt vom Rechner des Nutzers zum Anbieter, nie über uns. Welche Daten an einen Cloud-Anbieter gehen, entscheidet der Nutzer bewusst; die Anwendung zeigt vorher an, was gesendet wird. Texterkennung läuft immer lokal, in die Cloud gehen nur bereinigte Textfelder und, mit einem eigenen Ja für jeden einzelnen, Belege, die Belegritter nicht sicher lesen kann ([datenschutz.md](datenschutz.md#weg-eines-belegs)).
- **Zugangsdaten bleiben lokal:** Lexware-API-Schlüssel, KI-Schlüssel und die Browser-Sitzung liegen im Schlüsselbund bzw. Profil des Betriebssystems, nie in Dateien des Projekts.
- **Keine Verbindungen, die der Nutzer nicht kennt:** Die Anwendung spricht nur mit Lexware, mit dem gewählten KI-Anbieter und mit den wenigen Stellen, die in [datenschutz.md](datenschutz.md#grundsätze) stehen. Auch Update-Prüfungen und Absturzberichte dürfen keine Buchhaltungsdaten enthalten und müssen abschaltbar sein.
- **Webhooks:** Lexware stellt Webhooks nur an öffentlich erreichbare HTTPS-Adressen zu ([Kochbuch Public API](https://developers.lexware.io/cookbooks/public-api/)). Eine lokale Anwendung hat keine solche Adresse; sie fragt Änderungen deshalb bei Bedarf selbst ab (z. B. über `updatedDateFrom` der `voucherlist`), sparsam und im Rahmen des Rate Limits.

## 1. Lexware Office bleibt der Datenspeicher

Alle Belege, Kontakte, Kategorien und Zuordnungen leben in Lexware Office. Belegritter ist kein zweites Buchhaltungssystem, sondern ein Werkzeug, das **die Daten in Lexware verbessert**. Eigene Daten hält der Harness nur als Regeln, Zwischenspeicher, Protokoll der KI-Anfragen und [Logbuch](#7-logbuch-jede-aktion-bleibt-nachvollziehbar).

Folge: Jede Aktion endet als Änderung in Lexware, und der Nutzer kann jederzeit in der normalen Lexware-Oberfläche nachsehen, was passiert ist.

## 2. Der Bestand ist der erste Anwendungsfall

Viele Belege liegen längst in Lexware, oft über die Lexware-Scan-App eingespielt, von der Lexware-Erkennung vorbelegt und nur halb gut katalogisiert. Der Harness muss deshalb zuerst **vorhandene Belege lesen, bewerten und korrigieren** können, nicht nur neue Belege einspielen. Der Scan-Workflow selbst bleibt, wie er ist: Scannen in der App ist bequem, der Harness setzt danach an.

## 3. Hauptzugang ist die Weboberfläche

Public API und Lexware-MCP decken nur einen Teil der Funktionen ab: kein Zugriff auf Kontoumsätze, keine Zuordnungen, kein „Privat bezahlt“, und bei Ausgabenbelegen ist offen, was sich ändern lässt. Der Harness bedient deshalb die Lexware-Weboberfläche, so wie es der Nutzer selbst täte.

| Zugang | Wofür | Eigenschaften |
|---|---|---|
| **Weboberfläche** (Browser-Automation in der eigenen, eingeloggten Sitzung des Nutzers) | Belege und Kontoumsätze lesen, zuordnen, korrigieren | kann alles, was der Nutzer kann; braucht keinen API-Schlüssel; fragil, weil sich die Oberfläche jederzeit ändern kann |
| **Public API** | Profil des Betriebs, Belegliste, Belege lesen und hochladen, überall, wo sie schneller oder stabiler ist. Ohne ihren Schlüssel lässt sich kein Konto verbinden | dokumentiert, Rate Limit 2/s, setzt die Version XL und einen eigenen Schlüssel voraus |

Regeln für den Browser-Zugang:

- Nur die sichtbare Oberfläche lesen und bedienen, keine internen Datenabrufe aufrufen oder mitlesen.
- Lexware läuft mit eigenem Profil, wahlweise sichtbar oder unsichtbar. In der Desktop-Anwendung steht es im Fenster des Belegritters und ist das Chromium, das in Electron ohnehin steckt (`desktop/lexwareArea.ts`), aus dem Quelltext gestartet das installierte Chrome oder Edge in einem eigenen Fenster. Bedient wird es über das mitgelieferte Playwright. In der Desktop-Anwendung gehen dessen Befehle über die Leitung zwischen Hülle und Server (`desktop/lexwareBridge.ts`): Einen offenen Anschluss gibt es nicht, andere Programme kommen so nicht an Lexware heran. Chrome und Edge brauchen einen, er ist nur auf diesem Rechner erreichbar. Lexware hält sich nie für schmaler als 1024 Punkte, in einem engeren Bereich erscheint es verkleinert. Darunter blendet es Knöpfe aus, in der Belegliste etwa *Export* und *Serienrechnungen*. Sie stehen dann noch in der Seite, sind aber weder zu sehen noch mit der Maus zu erreichen (beobachtet am 01.01.2027 im Testkonto bei 960). Der Nutzer meldet sich selbst an, sieht zu und kann jederzeit eingreifen: Klickt er in Lexware, während Belegritter arbeitet, hält dieser an. Der Alltagsbrowser bleibt unberührt.
- Der Nutzer meldet sich selbst an. Der Harness fragt nie nach dem Passwort und speichert es nicht.
- Eine Aktion nach der anderen, im Tempo eines Menschen. Schutzmaßnahmen werden nicht umgangen: Bei Captcha, Abmeldung oder unerwarteter Seite hält der Harness an und meldet sich.
- Nach jedem Schreiben liest der Harness den Wert aus der Oberfläche zurück und vergleicht ihn mit der Freigabe.

## 4. Fachliche Werkzeuge, fest eingebaut

Der Agent klickt nicht durch die Seiten. Ein Ablauf in Lexware ist für ihn immer genau ein Werkzeug, auch wenn dahinter viele Klicks stehen ([harness.md](harness.md#das-gespräch-ein-chat-ohne-ende)). Er bekommt fest eingebaute fachliche Werkzeuge, etwa *offene Belege mit Status zu prüfen*, *Kontoumsätze ohne Zuordnung*, *Beleg korrigieren*. Welcher Zugang dahintersteckt, ist ein Implementierungsdetail. Ändert Lexware die Oberfläche, wird nur das betroffene Werkzeug angepasst. Ein eigener MCP-Server ist dafür nicht nötig.

Vorbilder aus den Community-Servern: nur lesend als Standard, Trockenlauf vor jedem Schreiben, Protokoll jedes Aufrufs, gestufte Rechte.

## 5. Regeln sind das Kernstück

Die meiste Zeit kostet das Kategorisieren von Belegen, und ein kleiner Betrieb hat fast immer dieselben Lieferanten. Deshalb dreht sich Belegritter um Regeln, die der Nutzer in seinen eigenen Worten festlegt und die danach immer wieder angewendet werden.

| Der Nutzer sagt | Art | Wirkung |
|---|---|---|
| *Rechnungen von der Telekom sind immer Telekommunikation* | `book` | Kategorie setzen |
| *Tankquittung unter 10 € immer als privat buchen* | `book` mit Betragsgrenze | Kategorie setzen |
| *Amazon über 100 € nicht automatisch buchen, sondern mir vorlegen* | `ask` | immer fragen, gleich was andere Regeln sagen |
| *Alles vor dem 1. Juli hat noch die Kanzlei gebucht* | `ask` mit Tag | Belege von davor immer vorlegen, damit nichts doppelt gebucht wird |
| *Das Finanzamt muss spätestens am 10. überwiesen sein* | `expect` | ab drei Tage vorher auf der Übersicht melden, wenn die Zahlung fehlt, und über den Monatswechsel stehen lassen. Sind keine Kontoumsätze gelesen, sagt die Meldung, dass sie erst geholt werden müssen |

**Vom Satz zur Regel.** Der Nutzer sagt die Regel im Gespräch oder schreibt sie unter *Regeln → Neue Regel* auf, das geht denselben Weg. Der Assistent füllt mit dem Werkzeug `regel_anlegen` feste Felder aus, und der Code prüft sie (`src/agent/ruleTool.ts`): Die Kategorie muss es in Lexware geben, und die Regel muss eine Bedingung haben. Dann sieht der Nutzer, was die Regel tut. Diese Bedeutung schreibt der Code aus der fertigen Regel (`src/core/describeRule.ts`), nicht das Modell; ein Missverständnis ist so sichtbar. Gespeichert wird erst nach dem Ja. Danach arbeitet die Regel ohne KI: jedes Mal gleich, ohne Kosten, ohne dass Belegdaten den Rechner verlassen.

**Regeln aus dem Bestand.** Belegritter liest die schon gebuchten Belege und bietet Muster als Regeln an, etwa *18-mal Webhosting, nie etwas anderes*. Er liest dafür rund 300 Belege, denn jeder kostet eine Anfrage: erst von jedem Lieferanten die jüngsten 10, dann bis zu 30. Wer die meisten Belege hat, kommt zuerst dran, und wer schon eine Regel oder einen abgelehnten Vorschlag hat, zuletzt. Dafür braucht es keine KI. Vorgeschlagen wird ab drei Belegen, wenn mindestens 80 % gleich gebucht sind. Abweichende Belege nennt er einzeln, denn sie sind entweder eine Ausnahme oder ein alter Fehler. Sind zwei Kategorien sauber nach Betrag getrennt, schlägt er zwei Regeln vor; Beträge dazwischen bleiben eine Rückfrage. Abgelehnte Vorschläge kommen nicht wieder. Gelesen werden Eingangsrechnungen der letzten zwei Jahre mit eigenem Lieferanten; Belege unter dem Sammelkontakt zählen nicht (`src/flow/readBooked.ts`). In der Anwendung stehen die Vorschläge auf der Seite *Regeln*, zusammen mit den mitgelieferten aus `src/core/catalog.ts`. Übernommen gilt ein Vorschlag wie jede neue Regel: Belegritter zeigt erst jeden Treffer.

**Vorschlag ohne Regel.** Gibt es zu einem Lieferanten noch keine Regel und stand er bisher ausnahmslos unter einer Kategorie, schlägt Belegritter sie vor und fragt. Weicht der Betrag weit vom Üblichen ab, nennt er das und macht keinen Vorschlag, denn der ließe sich mit einem Klick falsch buchen. Kategorien nach § 13b schlägt er nur für Belege ohne Umsatzsteuer vor (`usualCategory` in `src/core/decide.ts`).

**Steuer, die der Empfänger schuldet.** Steht auf dem Beleg *Steuerschuldnerschaft des Leistungsempfängers*, *Reverse Charge* oder § 13b und ist trotzdem Umsatzsteuer berechnet, gibt es keinen Vorschlag, und auch mit einer genannten Kategorie bucht er nicht. Sonst zöge der Nutzer Vorsteuer ab, die ihm nicht zusteht. Ist keine Umsatzsteuer berechnet, bucht er nach dem Ja auf die Kategorie mit § 13b, die der Nutzer nennt oder unter der dieser Lieferant immer stand, aber immer den ganzen Beleg.

**Anwendung:**

- Lieferanten passen als ganzes Wort: *Telekom* gilt für *Telekom Deutschland GmbH*, *Aral* nicht für *Aralien Gärtnerei*.
- Wörter passen auf das Grundwort eines Postens: *Mehl* gilt für *Weizenmehl*, nicht für *Mehlsilo*. Eine Regel, die nur vorlegt, passt schon, wenn das Wort irgendwo darin steht, denn einmal zu viel fragen schadet nicht.
- Vor dem Speichern sagt er, welcher vorhandenen Regel die neue widerspricht und auf welche Posten der offenen Belege sie passt und auf welche nicht (`src/core/ruleNotes.ts`).
- Die genauere Regel geht vor. Sind zwei gleich genau und verschiedener Meinung, fragt der Harness.
- Selbstständig bucht nur eine Regel mit eingeschaltetem Schalter. Bei den wenigen mitgelieferten, die so gut wie immer stimmen, ist er an ([belegjagd.md](belegjagd.md)), bei eigenen schaltet ihn der Nutzer ein, auf der Seite *Regeln* oder im Gespräch, wenn er ausdrücklich nicht mehr gefragt werden will. Dann steht es in der Frage und auf dem Knopf. Abschalten geht jederzeit, und eine geänderte Regel fragt zunächst wieder.
- Hat der Nutzer eine Obergrenze genannt, gilt sie. Sonst vergleicht der Harness mit den Rechnungen desselben Lieferanten in derselben Kategorie: Weniger als drei davon, mehr als das Doppelte der höchsten oder weniger als die Hälfte der niedrigsten, und er fragt nach.
- Ebenso fragt er bei Dubletten, neuer IBAN, unstimmiger Summe, auffälligem Datum und fehlenden Angaben.

**Speicherung.** Regeln liegen in einer SQLite-Datenbank auf dem Rechner des Nutzers. Jede Änderung ist eine neue Fassung, alte bleiben lesbar, damit das Logbuch den damaligen Wortlaut zeigen kann. Eine Sicherung ist eine einzige Datei.

Der Code steht in `src/core/rules.ts`, `decide.ts`, `learn.ts`, `expected.ts` und `src/storage/ruleStore.ts`, Beispiele in `testdaten/regeln.ts`. Die Regeln eines echten Nutzers sind private Daten und gehören nicht ins öffentliche Repo.

## 6. Eindeutiges selbstständig, bei Zweifeln fragen

**Zugriffe** richtet der Nutzer einmal ein: Anmeldung bei Lexware, Ordner für Belege, wahlweise ein Postfach nur zum Lesen, KI-Anbieter, gekoppeltes Handy. **Rückfragen** zu einzelnen Belegen gibt es nur, wo sie nötig sind:

| Fall | Verhalten |
|---|---|
| Eine als *selbstständig* markierte Regel passt eindeutig, der Betrag ist wie üblich | ausführen, erscheint in der Tagesübersicht |
| Die Regel ist neu | die ersten Treffer zeigen und bestätigen lassen; danach kann der Nutzer sie auf *selbstständig* stellen |
| Keine Regel passt, oder mehrere widersprechen sich | fragen und anbieten, aus der Antwort eine Regel zu machen |
| Ausreißer, etwa ein ungewöhnlich hoher Betrag | immer fragen |
| Festschreiben | immer fragen, auch gesammelt; festgeschriebene Buchungen sind nach GoBD nicht rücknehmbar |

Ob gefragt wird, entscheidet der Code des Werkzeugs, nicht das Modell. Offene Rückfragen liegen in der eigenen Datenbank und überstehen jeden Neustart (`src/storage/questionStore.ts`). Je Beleg gibt es höchstens eine, und nur die erste Antwort wirkt, gleich von welchem Gerät. Ändert sich der Beleg oder der Vorschlag, ist die alte Frage überholt: Eine späte Antwort darauf löst nichts aus. Verschicken, Stornieren und Löschen geht nur einzeln und nach einem Ja für genau diesen Fall. Für das Überweisen und das Übermitteln an Behörden gibt es keine Werkzeuge.

## 7. Logbuch: jede Aktion bleibt nachvollziehbar

Jede Änderung, die Belegritter in Lexware vornimmt, steht dauerhaft in einem Logbuch, gleich ob der Agent sie selbstständig ausgeführt oder der Nutzer sie bestätigt hat. Wer Wochen später eine falsche Buchung entdeckt, findet dort, was wann warum geschehen ist. Das Logbuch ist eine Kernfunktion und etwas anderes als das Gedächtnis des Agenten, der Chatverlauf und das Protokoll der KI-Anfragen: Es enthält nur die tatsächlichen Aktionen in Lexware.

| Angabe | Beispiel (erfunden) |
|---|---|
| Zeitpunkt | 12.03., 14:05 Uhr |
| Beleg oder Umsatz | Telefonrechnung März, 39,90 € |
| Aktion mit Wert vorher und nachher | Kategorie: *Sonstiges* → *Telekommunikation* |
| Auslöser | selbstständig nach Regel *Telefonanbieter* im damaligen Wortlaut, oder vom Nutzer bestätigt, am Desktop oder am Handy |
| Begründung | *Lieferant erkannt, Betrag wie üblich* |
| Modell, falls beteiligt | Name und Anbieter |
| Ergebnis | gelungen und zurückgelesen, fehlgeschlagen oder unklar |

Regeln:

- **Ohne Eintrag keine Aktion.** Die Absicht wird gespeichert, bevor der Harness in Lexware schreibt, das Ergebnis danach. Lässt sich die Absicht nicht speichern, unterbleibt die Aktion. Bricht das Programm dazwischen ab, bleibt eine Absicht ohne Ergebnis stehen; der Harness prüft dann in Lexware, was gilt, statt die Aktion zu wiederholen.
- **Die Werkzeuge schreiben, nicht das Modell.** Den Eintrag erzeugt der Code, der die Aktion ausführt. Das Modell kann ihn weder auslassen noch formulieren; nur seine Begründung wird als solche gekennzeichnet übernommen.
- **Nur anhängen.** Einträge werden nie geändert oder gelöscht, auch nicht automatisch nach einer Frist. Eine Korrektur ist ein neuer Eintrag, der auf den alten verweist. Die Datenbank selbst lehnt Ändern, Löschen und Ersetzen ab. Das schützt vor Fehlern des Programms, nicht vor jemandem mit Zugriff auf die Datei.
- **Mit Herkunft.** Bei einem bestätigten Beleg steht dabei, woher die Kategorie kam: aus Regeln und früheren Buchungen, vom Nutzer selbst oder als Vorschlag eines Modells, dann mit dessen Namen.
- **Befragbar.** Der Agent darf das Logbuch lesen, damit Fragen wie *Was wurde letzte Woche automatisch gebucht?* eine Antwort aus echten Einträgen bekommen. Suche und Filter in der Oberfläche funktionieren auch ohne KI.
- **Grundlage für Korrekturen.** Weil der Wert vorher gespeichert ist, lassen sich alle Aktionen einer fehlerhaften Regel finden und Korrekturen vorschlagen, soweit Lexware die Änderung noch zulässt. *Buchungen abgleichen* (`src/flow/reviewBookings.ts`) entscheidet jeden gebuchten Beleg nach den heutigen Regeln neu. Kommt etwas anderes heraus, entsteht eine Rückfrage; berichtigt wird erst nach dem Ja. Was der Nutzer inzwischen selbst umgebucht hat, bleibt stehen. Bezahlte Belege sperrt Lexware, sie werden nur gemeldet.
- **Lokal.** Das Logbuch liegt in einer Datenbank auf dem Rechner des Nutzers und gehört in die Datensicherung. Fragt der Nutzer den Agenten danach, gelten für die gelesenen Einträge dieselben Regeln wie für jede KI-Anfrage ([datenschutz.md](datenschutz.md)).

**Stand:** Das Logbuch steht in `src/storage/logbook.ts`, Belege aus dem Eingang bucht `src/lexware/bookVoucher.ts`. Es bucht Eingangsbelege und Gutschriften von Lieferanten auf Kategorien, liest das Ergebnis zurück und wiederholt nie. Den ganzen Weg eines Belegs beschreibt [zielarchitektur.md](zielarchitektur.md#der-weg-einer-aktion).

Grenze: Das Logbuch kennt nur, was Belegritter tut. Was der Nutzer oder die Lexware-Automatik direkt in Lexware ändert, steht nicht darin.

## 8. Oberfläche am Desktop und am Handy

Die Oberfläche ist eine **Web-App in Angular**, dieselbe für Desktop und Handy. Unterwegs zeigt sie offene Rückfragen als Karten mit Beleg, Vorschlag und Begründung. Gesprochene Fragen und Antworten erkennt ein lokales Modell auf dem Rechner des Nutzers; ausgelöst wird eine Buchung erst durch Antippen, nicht durch Sprache allein.

Zwischen Server und Oberfläche liegen zwei getrennte Schnittstellen:

| Schnittstelle | Wofür |
|---|---|
| **[AG-UI](harness.md#ag-ui-zwischen-server-und-oberfläche)** | das Gespräch mit dem Agenten: Text, Werkzeugaufrufe, Rückfragen im laufenden Gespräch |
| **eigene HTTP-Schnittstelle** | alles, was ohne Gespräch und ohne KI funktioniert: offene Rückfragen, Logbuch, Regeln, Einstellungen |

Damit sind beide Seiten austauschbar: Der Harness lässt sich wechseln, ohne die Oberfläche anzufassen, und eine andere Oberfläche braucht nur diese beiden Schnittstellen. Fachlogik gehört deshalb nie in die Oberfläche.

Der Weg vom Handy zum Rechner darf über keinen Dienst laufen, der Inhalte mitlesen kann. Vermittlungsserver, die nur verschlüsselte Daten weiterreichen, sind zulässig und werden dem Nutzer genannt.

**So verbinden sich Handy und Rechner:**

- **Koppeln.** Der Rechner zeigt einen QR-Code mit der Adresse der Handy-App, seinem Raum beim Vermittler, seinem öffentlichen Schlüssel und einem Geheimnis, das nur einmal und nur wenige Minuten gilt. Er steht hinter dem `#` der Adresse, den kein Browser an einen Server schickt. Das Handy erzeugt sein eigenes Schlüsselpaar, dessen geheimer Teil den Browser nicht verlassen kann.
- **iPhone-Startbildschirm.** Das iPhone trennt den Speicher der App auf dem Startbildschirm von dem des Browsers, und den QR-Code öffnet die Kamera im Browser. Dort koppelt sich das Handy zuerst und ist sofort benutzbar. Danach zeigt der Belegritter, wie er auf den Startbildschirm kommt (`install-steps.ts`), passend zur Fassung von iOS, denn Safari versteckt das Teilen jedes Mal woanders. Dafür holt sich der Browser über seine verschlüsselte Leitung einen einmaligen Code, der eine halbe Stunde gilt, und lädt die Seite mit ihm hinter dem `#` neu, denn das Symbol merkt sich die Adresse, mit der die Seite geladen wurde. Mit ihr startet die App, erzeugt ihr eigenes Schlüsselpaar und tritt an die Stelle des Browsers. Es kommt also kein Handy dazu, und der Rechner fragt nicht noch einmal. `iphone.webmanifest` nennt keine Startadresse, sonst ließe das iPhone den Teil hinter dem `#` weg. Die Zwischenablage scheidet aus: Das iPhone fragt dabei „Safari möchte von Safari einsetzen“, und das versteht niemand. Im Browser gilt so ein Code nie, denn den Link könnte ein Fremder schicken. Bei schlechtem Empfang versucht die App die Übernahme weiter, in wachsenden Abständen und höchstens eine halbe Stunde. Ihr Schlüssel liegt vor dem ersten Versuch im Speicher und bleibt für alle Versuche derselbe, denn der Rechner kann ihn schon angenommen haben, obwohl seine Antwort verloren ging. Ab dem zweiten Versuch verbindet sie sich deshalb zuerst ohne den Code. Die erste Kopplung mit QR-Code und Zahl wiederholt sie nie von selbst.
- **Erreichbar, solange der Rechner an ist** (`desktop/reachable.ts`). Mit einem gekoppelten Handy schließt der Nutzer nur das Fenster, nicht die Anwendung. Unter Windows und Linux steht sie dann mit einem Symbol neben der Uhr, dort und im Menü lässt sie sich öffnen und beenden (`desktop/menu.ts`). Sie startet mit dem Rechner und lässt ihn am Strom nicht einschlafen; im Akkubetrieb darf er schlafen. Eine Einstellung dafür gibt es nicht, denn mehr als *Rechner an, Belegritter antwortet* soll niemand wissen müssen. Nach dem Ruhezustand verbindet er sich sofort neu. Er nimmt denselben Weg ins Netz wie der Browser: Er vertraut den Zertifikaten des Betriebssystems, denn Virenscanner und Firmennetze tragen dort eigene ein, und er nutzt den dort eingestellten Proxy (`desktop/proxy.ts`), auch wenn der sich unterwegs ändert. Beide Seiten bauen ihre Verbindung nach außen auf, im Router ist nichts freizugeben.
- **Benachrichtigungen** (`src/server/knock.ts`, `src/remote/push.ts`). Bleibt eine Frage zwei Minuten offen, meldet sich der Rechner auf den Handys, die es wollen und ihn gerade nicht zeigen, mehrere Fragen in einer Nachricht. Der Service Worker (`scripts/phonePush.js`) zeigt sie nur an und speichert keine Seiten, sonst liefe auf dem Handy eine alte Fassung. Das iPhone erlaubt Benachrichtigungen nur der App auf dem Startbildschirm.
- **Bestätigen.** Auf dem Handy tippt der Nutzer auf *Handy koppeln*, nie genügt der Link allein. Danach zeigen beide Geräte dieselbe sechsstellige Zahl, und er bestätigt sie am Rechner. Erst dann speichert der Rechner das Handy und beantwortet Anfragen. Beide Seiten errechnen die Zahl aus den Schlüsseln der Verbindung, übertragen wird sie nie. Wer den QR-Code nur abfotografiert hat, zeigt deshalb eine andere. Das erste Handy verbraucht den Code; nach Ablehnen, Verlassen der Seite oder zwei Minuten braucht es einen neuen. Vom Handy aus lässt sich kein weiteres koppeln, nur dasselbe auf seinen Startbildschirm umziehen.
- **Verschlüsseln.** Alles zwischen beiden läuft durch einen Kanal, den nur sie öffnen können (`src/remote/channel.ts`): ECDH über P-256, HKDF und AES-256-GCM aus WebCrypto, ohne fremdes Paket. Jede Verbindung hat frische Schlüssel. Ein verändertes, doppeltes oder fehlendes Paket beendet sie.
- **Vermitteln.** Rechner und Handy verbinden sich beide nach außen zu einem Vermittler, denn der Rechner nimmt weiter nur Verbindungen von sich selbst an. So braucht niemand etwas am Router einzustellen. Der Vermittler sieht, wann welche Adresse wie viele Daten schickt, aber keinen Inhalt, und er speichert nichts.
- **Ausliefern.** Die Oberfläche für das Handy ist dieselbe wie am Rechner, als App installierbar, und liegt neben der Landingpage unter belegritter.ai/app/ bei GitHub Pages (`npm run handy`, vorher `npm --prefix app run build`). Welche Fassung dort liegt, steht als Commit in `.github/handy-app.txt`; ohne Eintrag gibt es keine. So ändert eine Änderung an der Landingpage nie nebenbei die App (`.github/workflows/website.yml`). Der Vermittler (`npm run vermittler`) liefert keinen Code aus. Der Rechner kennt beide Adressen (`src/server/phones.ts`). Wer einen eigenen Vermittler betreibt, nennt ihn mit `BELEGRITTER_VERMITTLER` und seine App mit `BELEGRITTER_HANDY`. Ist nur eine davon gesetzt, gibt es den Zugang nicht, und die Übersicht zeigt nichts davon.
- **Neue Fassung bei offener App.** Ist die App am Handy offen, während eine neue Fassung online geht, fehlen auf dem Server die Dateien ihrer übrigen Seiten. Sie lädt sich dann beim nächsten Tippen mit der gewünschten Seite neu (`app/src/app/phone/newer-version.ts`), aber nur, wenn wirklich eine andere Fassung bereitliegt, je Fassung einmal, und erst, wenn nichts mehr zum Rechner unterwegs ist. Was im Gespräch angefangen im Feld steht, bleibt. Lässt sich ein Beleg nicht öffnen, fragt sie vorher, denn auf der Seite darunter kann etwas Angefangenes stehen.
- **Neu verbinden** (`src/remote/phone.ts`, `phone-link.ts`). Ein iPhone hält Verbindungen an, während die App im Hintergrund liegt, und meldet danach nicht verlässlich, dass sie tot sind. Deshalb prüft das Handy selbst: Kehrt der Nutzer zurück, muss sich der Rechner innerhalb weniger Sekunden rühren, und auch sonst darf der Vermittler nicht lange schweigen. Große Pakete bekommen mehr Zeit, damit ein Beleg auch im schlechten Netz ankommt. Ist die Leitung tot, baut das Handy mit seinem gespeicherten Schlüssel eine neue auf und lädt den Stand nach. Die Abstände zwischen den Versuchen wachsen, und im Hintergrund versucht es nichts, damit eine Störung den Vermittler nicht mit Anfragen überhäuft. Eine Anfrage, deren Antwort ausblieb, schickt es nie von selbst noch einmal, denn der Rechner kann sie schon ausgeführt haben.
- **Zusammenpassen.** Handy und Rechner bekommen neue Fassungen zu verschiedenen Zeiten. Deshalb nennt der Rechner bei jeder Verbindung die Nummer der Sprache, die er spricht (`version` in `src/remote/wire.ts`). Weicht sie ab, sagt das Handy, welches der beiden Geräte älter ist, statt halb zu funktionieren. Die Nummer steigt nur, wenn sich beide nicht mehr verstehen.
- **Trennen.** Verschlüsselung schützt nicht vor dem, der dem Handy die Oberfläche schickt, denn er könnte sie verändern. Deshalb liegen beide an getrennten Orten: Der Vermittler hat die Daten, aber keinen Einfluss auf den Code. Der Code liegt öffentlich, und jeder Wechsel der Fassung ist dort ein Commit. Ausgeschlossen ist eine veränderte Fassung damit nicht: Wer das Repo in der Hand hat, könnte eine veröffentlichen. Landingpage und App teilen sich eine Adresse, deshalb gilt für beide: keine fremden Skripte.
- **Betreiben.** Der Vermittler bekommt keine Rechte außer dem Weiterreichen (`vermittler/server.ts`): Das Betriebssystem öffnet seinen Port und reicht ihn herein. Er selbst braucht weder Schreibrecht noch andere Programme noch ein eigenes Netz.
- **Entziehen.** Der Rechner kennt jedes gekoppelte Handy einzeln. Wird eines entfernt, öffnet sein Schlüssel nichts mehr. Das gelingt immer, der Nutzer muss nichts wiederholen: Die gekoppelten Handys liegen in einer eigenen verschlüsselten Datei. Lässt sie sich ohne das entfernte Handy nicht speichern, wird sie gelöscht, und Belegritter schreibt die übrigen still wieder hinein, sobald es geht (`src/server/phoneStore.ts`). Gelingt das bis zum Beenden nicht, koppelt der Nutzer die übrigen neu. Nur wenn sich die Datei auch nicht löschen lässt, etwa auf einem schreibgeschützten Datenträger, käme das Handy nach einem Neustart wieder herein; das steht dann im technischen Protokoll. Umgekehrt kommt ein neues Handy erst herein, wenn die Kopplung gespeichert ist.
- **Begrenzen.** Vom Handy geht, was man unterwegs braucht: Gespräch, Rückfragen, Belege, Übersicht, Regeln. Zum Fotografieren von Belegen gibt es die Scan-App von Lexware, das baut Belegritter nicht nach. Schlüssel, Anbieterwahl und das Umschalten auf *Arbeiten* bleiben am Rechner. Ebenso die Bilder aus Lexware, denn darin stehen auch Zugangsdaten: Am Handy steht in Worten, was gerade geschieht. Die Liste der erlaubten Wege steht in `src/remote/host.ts`, und ein Test ordnet jeden davon ein: Was in Lexware etwas ändert, wird bei *Nur ansehen* auch vom Handy aus abgelehnt.

## Offene Fragen zur Architektur


1. Wie läuft die Anmeldung für den Browser-Zugang (Zwei-Faktor, Sitzungsdauer), und wie bleibt die Sitzung lokal beim Nutzer, ohne dass Zugangsdaten im Harness landen?
2. Wie erscheinen Belege aus der Scan-App in der API (Status, Dateien, welche Felder vorbelegt)?
3. Wie erkennt der Harness zuverlässig, dass sich die Oberfläche geändert hat, bevor er etwas Falsches liest oder schreibt?
