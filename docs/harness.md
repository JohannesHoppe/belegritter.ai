# Harness: Bibliothek, Voreinstellungen, lokale Modelle

Stand: 2026-12-17, Entscheidung und Abschnitt zu AG-UI: 2026-12-23. Alle Zitate am jeweiligen Tag im Originaltext gefunden (GitHub-Dateien per `gh api`, Webseiten per Abruf), Lizenzen über die GitHub-Lizenzerkennung bzw. die Lizenzdatei.

Ein Harness ist alles an einem Agenten außer dem Modell: Werkzeuge, Schleife, Kontext-Management, Rechte und Freigaben. Dieses Dokument hält fest, auf welcher Grundlage Belegritter seinen Harness baut und welche Voreinstellungen fertiger Bausteine dabei abzuschalten sind. Die Anforderungen kommen aus [architektur.md](architektur.md): Anbieter frei wählbar (lokal oder Cloud mit eigenem Schlüssel), alles läuft beim Nutzer, Schreiben nur nach Freigabe, keine Verbindungen, die der Nutzer nicht kennt, offene Lizenz.

## Entscheidung

**Ein dünner eigener Harness auf dem Vercel AI SDK, mit AG-UI als Schnittstelle zur Oberfläche.** Die Bibliothek liefert die Schleife (`ToolLoopAgent`), den Aufruf der Werkzeuge und die Anbieter. Regeln, Rückfragen und Logbuch liegen außerhalb, damit sie austauschbar bleibt. Die vollständige Abwägung mit allen Kandidaten steht in [entscheidung-technik.md](entscheidung-technik.md).

Begründung (eigener Schluss aus den Tabellen unten): Die fertigen Harnesses sind für Coding gebaut. Die Teile, auf die es Belegritter ankommt (Freigaben vor jedem Schreiben, enge fachliche Werkzeuge, Protokoll), müssten wir dort ohnehin selbst bauen oder umbauen. Anthropic rät in [Building Effective Agents][bea] (19.12.2024) zum selben Weg: „We suggest that developers start by using LLM APIs directly: many patterns can be implemented in a few lines of code. If you do use a framework, ensure you understand the underlying code.“

## Fertige Harnesses

| Harness | Lizenz | Für uns relevant |
|---|---|---|
| [OpenCode][oc] | MIT | Einbettbar: „serves the API in memory with no HTTP listener“ ([SDK-Doku][oc-sdk]). Regeln mit `allow`, `deny`, `ask`; „If no rule matches, OpenCode uses `ask`.“, aber die mitgelieferte Grundregel beginnt mit `{ "action": "*", "resource": "*", "effect": "allow" }` und fragt nur beim Lesen von `.env`-Dateien ([Permissions][oc-perm]). |
| [pi][pi] | MIT | „Pi does not include a built-in permission system for restricting filesystem, process, network, or credential access.“ ([README][pi]). Freigaben über den Hook `beforeToolCall`, der laut [Agent-README][pi-agent] „can block execution“. |
| [Goose][goose] | Apache-2.0 | „`Autonomous Mode` is applied by default.“ ([Permissions-Doku][goose-perm]) |
| [Codex CLI][codex] | Apache-2.0 | Nur OpenAIs Responses-API: „`wire_api = "chat"` is no longer supported.“ ([Quellcode][codex-wire]) |
| Claude Agent SDK | proprietär | „© Anthropic PBC. All rights reserved.“ ([Lizenz][casdk]) |

## Bibliotheken für den eigenen Harness

| Bibliothek | Lizenz | Für uns relevant |
|---|---|---|
| [Vercel AI SDK][ai] | Apache-2.0 ([Lizenz][ai-lic]) | Freigaben pro Werkzeug über `toolApproval` auf `ToolLoopAgent` (Details unten). Lokale Server über `@ai-sdk/openai-compatible`. |
| [pi][pi] (`pi-ai`, `pi-agent-core`) | MIT | `pi-ai` 1.8.0 legt alle elf direkten Abhängigkeiten auf exakte Versionen fest ([npm-Registry][npm-piai]); `ai` 7.1.3 hat drei, ebenfalls exakt ([npm-Registry][npm-ai]). |
| [LangGraph.js][lg] | MIT | Unterbrechen und Fortsetzen mit dauerhaftem Zustand, z. B. über [`checkpoint-sqlite`][lg-sqlite]. |
| [Mastra][mastra] | Apache-2.0 plus Enterprise-Lizenz | Code unter `ee/` steht unter eigener Lizenz ([LICENSE.md][mastra-lic]), darunter `@mastra/core/auth/ee`; dort: „They are not open source.“ ([ee/LICENSE][mastra-ee]) |
| [Microsoft Agent Framework][maf] | MIT | „in **.NET and Python**“, für Teams, die „need provider flexibility“ ([README][maf]). Für einen TypeScript-Harness nicht passend. |

### Freigaben im Vercel AI SDK

Laut [Doku Tool Approvals][ai-appr]: „By default, tools with an `execute` function run automatically when the model calls them.“ Mit `toolApproval: { bookVoucher: 'user-approval' }` liefert der Agent stattdessen eine `tool-approval-request`. „Manual approval requires two calls“: Die Anwendung hängt eine `tool-approval-response` an die Nachrichten und ruft den Agenten erneut auf; erst dann läuft das Werkzeug. Statt eines festen Status kann eine Funktion je Werkzeug entscheiden, etwa nach Betrag.

## AG-UI zwischen Server und Oberfläche

[AG-UI][agui] ist ein offenes Protokoll (MIT) zwischen Agent und Oberfläche, seit Version 1.0 mit [Regeln für die Verträglichkeit][agui-ver]: „The protocol grows by adding“. Der Agent sendet Ereignisse, die Oberfläche stellt sie dar.

- **Anschluss an das Vercel AI SDK:** Die [mitgelieferte Integration][agui-int] setzt `ai` 4 voraus und passt nicht zur aktuellen Version 7. Wir übersetzen die Ereignisse deshalb selbst.
- **Rückfragen** kennt das Protokoll als [Interrupts][agui-int2]: Der Lauf endet, die Antwort startet einen neuen Lauf. Laut Vertrag gilt aber: „Pending interrupts block new input“ und „Partial resumes are not supported“. Eine Liste vieler offener Belege passt nicht dazu, sie würde das Gespräch sperren, bis alle beantwortet sind. Interrupts nutzen wir deshalb nur im laufenden Gespräch; die Liste der offenen Rückfragen läuft über die eigene Schnittstelle ([architektur.md](architektur.md#8-oberfläche-am-desktop-und-am-handy)).
- **Angular:** `@ag-ui/client` spricht das Protokoll ohne Bindung an ein UI-Framework. Darüber setzt `@copilotkit/angular` (MIT) fertige Chat-Bausteine. Ob wir es brauchen, ist offen: Es ist in Version 0.x, bringt viele Abhängigkeiten mit, und in den CopilotKit-Paketen steht ein [Telemetrie-Ziel des Herstellers][ck-tele].

## Das Gespräch: ein Chat ohne Ende

Der Nutzer führt eine einzige, fortlaufende Unterhaltung und gibt darin Aufgaben in seinen Worten. Entschieden am 2026-12-24.

- **Der Nutzer sieht alles.** Die ganze Unterhaltung liegt in der SQLite-Datenbank auf seinem Rechner und ist durchsuchbar.
- **Das Modell sieht die letzten Nachrichten im Wortlaut.** Was der Code geschrieben hat, kommt als Meldung vom Belegritter und nicht als Satz des Modells. Sonst hielte es fremde Angaben für eigene unbelegte und nähme sie zurück. Ältere fallen vorn heraus. Dazu kommen später die laufende Aufgabe und was es für die Frage nachschlägt: Regeln, Logbuch, frische Werte aus Lexware.
- **Kein Modell fasst die Unterhaltung zusammen.** Ein falscher Betrag in einer Zusammenfassung fiele niemandem auf, und alles Weitere baute darauf auf. Beträge, Namen und Daten kommen deshalb immer aus der Quelle, nie aus dem Verlauf.
- **Merkzettel:** Was über das Gespräch hinaus gelten soll und keine Regel ist, merkt sich Belegritter nur nach einem Ja. Der Nutzer sieht jeden Eintrag unter *Regeln → Merkzettel* und kann ihn löschen. Auf *Was hast du dir gemerkt?* liest Belegritter ihn vor. Ein Modell bekommt ihn nicht von selbst zu sehen, und gebucht wird nie danach, sondern nur nach Regeln.
- **Wartet eine Aufgabe auf ein Ja,** steht sie in der Datenbank und übersteht jeden Neustart.
- **Das Modell wählt nur aus festen Werkzeugen** und füllt ihre Felder aus. Prüfen, Vorschau, Freigabe und Ausführung liegen im Code ([architektur.md](architektur.md)).

**Es gibt nur einen Weg, und der führt über die KI** (entschieden am 2026-12-26). Was der Nutzer schreibt, versteht der Assistent (`src/agent/assistant.ts`), nie der Code. Zwei Wege verstünden denselben Satz früher oder später verschieden. Er beantwortet auch allgemeine Fragen, zerlegt größere Aufträge und arbeitet die Schritte nacheinander ab.

- **Je Aktion ein Werkzeug mit festen Feldern** (`src/agent/tools.ts`), etwa *Name*, *Betrag* und *Tag*. Der Code prüft jedes Feld und macht daraus einen Auftrag (`src/core/orders.ts`). Fehlt etwas oder ist es unmöglich, bekommt das Modell einen Satz zurück und versucht es noch einmal. Einen freien Satz, den der Code erst deuten müsste, gibt es zwischen Modell und Code nicht: Dabei ginge leicht eine Angabe verloren, ohne dass es jemand merkt. Prüfen, Rechnen, Vorschau, Frage und Ausführung bleiben im Code.
- **Jedes Werkzeug steht genau einmal im Code,** mit Beschreibung, Feldern und Wirkung. Daraus entstehen das JSON-Schema, das mit jeder Anfrage ans Modell geht, und [werkzeuge.md](werkzeuge.md) für Menschen. `npm run typecheck` schreibt die Datei neu, und die CI schlägt fehl, wenn sie nicht zum Code passt.
- **Anleitungen sagen, was wann dran ist** (`src/agent/guides.ts`), in der Form *Wenn der Kunde nicht bezahlt hat, dann …*. Sie nennen die Werkzeuge in ihrer Reihenfolge und gehen immer mit, auch wenn der Nutzer den Startprompt selbst schreibt. Es sind Hilfen: Was Pflicht ist, etwa das Ja vor jeder Änderung, erzwingt der Code.
- **Ein Ablauf ist ein Werkzeug.** Die KI klickt nie selbst. Was in Lexware mehrere Seiten und Knöpfe braucht, etwa eine Rechnung fertigstellen, ist für sie ein einziger Aufruf mit fachlichen Angaben. Welche Knöpfe das sind, in welcher Reihenfolge und woran der Erfolg zu erkennen ist, weiß nur der Code. So geht jeder Ablauf bei jedem Modell gleich, und kein Modell kann einen falschen Knopf drücken. `test/architektur.test.ts` prüft, dass `src/agent/` weder den Browser noch die Abläufe in Lexware kennt und kein Werkzeug Felder für Knöpfe oder Klicks hat.
- **Knöpfe brauchen keine KI.** Ein Vorschlag zum Antippen nennt sein Kommando selbst (`pressable` in `src/core/orders.ts`) und wird zum selben Auftrag wie ein Werkzeug. Auch Regeln, Takt, Rückfragen und Ausreißer arbeiten ohne Modell.
- **Vier Worte versteht der Code selbst,** weil sie dasselbe tun wie ein Knopf: *Stopp*, *Weiter*, *Verwerfen* und *Ja* (`src/core/commands.ts`). Ein Halt darf nie auf ein Modell warten.
- **Ist noch kein Assistent eingerichtet,** sagt Belegritter das und bietet das Einrichten gleich im Gespräch an.
- **Eine Frage hält ihn an.** Wartet eine Frage auf ein Ja, führt der Code kein weiteres Werkzeug aus, das etwas zeigt oder ändert. Nach dem Ja macht der Assistent von selbst weiter, auch wenn der Belegritter dazwischen neu gestartet ist: An der Frage steht in der Datenbank, dass noch etwas folgt.
- **Das Gespräch bleibt immer frei.** Ein Auftrag läuft im Hintergrund, und der Assistent wartet nicht darauf. Ist er fertig, bekommt der Assistent Bescheid und meldet sich von selbst. Das Ergebnis geht gleich mit (`arrived` in `src/agent/assistant.ts`), als hätte er es gerade mit `ergebnis_abholen` geholt. In einer Nachricht des Nutzers steht es nie, denn es kann fremden Text enthalten. Das Werkzeug selbst braucht er nur für das, was fertig wird, während er schon arbeitet. In Lexware ist immer nur eine Aufgabe dran. Was der Nutzer währenddessen freigibt, stellt sich an.
- **Freigegebenes lässt sich zurücknehmen,** solange es ansteht: mit dem Kreuz in der Leiste oder in eigenen Worten (*mach die Zahlungserinnerung doch nicht*). Der Assistent sieht mit `offen` nach und nimmt mit `zuruecknehmen` genau das Gemeinte zurück. Soll es nur anders werden, legt er es geändert neu vor, und es braucht ein neues Ja.
- **Er führt, entscheiden tut der Nutzer.** Ob ein Satz ein Auftrag ist, beurteilt die KI nach dem Sinn, denn am Satzbau lässt es sich nicht ablesen: *Kannst du sie bitte mahnen?* ist einer, *Muss ich sie mahnen?* nicht. Ergibt sich aus der Lage ein nächster Schritt, schlägt sie ihn von sich aus vor, auch einen Storno oder eine Gutschrift: zuerst die Antwort, darunter die Frage mit Knöpfen. Bei Schritten, die Kunden oder fertige Rechnungen treffen (`justified` in `src/agent/tools.ts`), führt sie entweder die Worte des Nutzers an, und der Code prüft, ob er sie wirklich geschrieben hat (`src/core/wanted.ts`), oder sie begründet ihren Vorschlag. Ohne eines von beiden lehnt der Code ab. Ausgeführt wird immer erst nach dem Ja, und was sich nicht zurückholen lässt oder zum Kunden geht, braucht den Knopf. Ein Mahnschreiben geht auch dann nicht hinaus, wenn das Geld schon auf dem Konto liegt.
- **Vorschläge lassen sich abstellen,** in eigenen Worten: *Schlag mir nie wieder Zahlungserinnerungen vor*. Es steht dann auf dem *Merkzettel*, und wer die Zeile löscht, bekommt sie wieder. Daran hält sich der Code bei der KI und bei den Fragen, die das Programm selbst stellt (`src/core/muted.ts`). Wer etwas Abgestelltes ausdrücklich verlangt, bekommt es weiterhin.
- **Fehlversuche sieht nur er.** An jedem Ergebnis steht, woran er ist: *nicht gefunden*, *mehrere passen* mit den Möglichkeiten, *Angabe fehlt*, *gescheitert*, *läuft im Hintergrund* oder *wartet auf das Ja*. Er versucht es anders, fragt in eigenen Worten nach oder erklärt, woran es liegt. Nach einem Knopf steht derselbe Satz im Gespräch, denn dann antwortet kein Modell. Was nach einem Ja scheitert, steht immer im Gespräch. Wird im Hintergrund etwas fertig, das der Nutzer noch nicht gelesen hat, und der Assistent schweigt dazu, zeigt es der Code selbst.
- **Er kommt von selbst auf Dinge zurück.** Wiedervorlagen liegen in der Datenbank auf dem Rechner, der Nutzer sieht und streicht sie in der Übersicht. Ist der Tag da, sieht er nach dem Stand und spricht den Nutzer ab 6 Uhr an, sobald Belegritter läuft. Aus der Kurzmeldung des Tages macht er ein Gespräch und bietet an, die offenen Fragen gemeinsam durchzugehen. Ohne Assistenten steht nur der Text der Wiedervorlage da. Nach überfälligen Rechnungen und Angeboten ohne Rechnung fragt der Code selbst, auch ohne Modell ([zielarchitektur.md](zielarchitektur.md#takt-und-kurzmeldung)).
- **Wiederholtes kostet wenig.** Anweisungen und Werkzeuge gehen bei jedem Schritt mit. Die Anbieter speichern sie zwischen, bei Anthropic bittet Belegritter ausdrücklich darum.
- **Er sieht, was er selbst getan hat.** Von den letzten acht bis elf Runden gehen seine Werkzeugaufrufe und die Ergebnisse als solche wieder mit (`rounds` in der Datenbank), lange Ergebnisse gekürzt. So kennt er Nummern und Kennungen aus der Runde davor. Was ein Werkzeug gezeigt hat, steht dann nur im Ergebnis und nicht noch einmal als sein eigener Satz da: Sonst schriebe er solche Fragen selbst, statt das Werkzeug zu nehmen. Ausprobiert am 26.12.2026 mit `claude-sonnet-5-6` und `claude-haiku-5-5`.
- **Was die KI selbst einsetzt, steht oben in der Frage.** Beträge, Preise, Mengen, Rabatte, Kilometer, E-Mail-Adressen, Telefonnummern, Postleitzahlen und IBAN vergleicht der Code mit dem Gespräch und den Ergebnissen der Werkzeuge (`src/core/origin.ts`). Kommt eine Angabe dort nicht vor, liest der Nutzer vor seinem Ja *Bitte prüfen, das hat die KI selbst eingesetzt*. Nennt er selbst eine größere Zahl in Worten, bleibt der Hinweis zu Zahlen weg, denn Zahlwörter rechnet der Code nicht nach. Namen und Texte vergleicht er nicht.
- **Er redet nicht doppelt.** Was in einer Frage steht, wiederholt er nicht. Sieht er nur für sich selbst etwas nach, steht es nicht im Gespräch.
- **Mehrteilige Aufträge haben einen Plan.** Muss der Nutzer zwischendurch Ja sagen, hält der Assistent die Schritte vorher mit `plan_festhalten` fest und hakt sie ab. Was offen ist, schickt der Code bei jeder Runde mit, auch nach einem Neustart. Es gibt immer nur einen Plan. Er endet mit dem letzten Schritt oder wenn der Nutzer den Rest nicht mehr will.
- **Er sieht mindestens die letzten 40 Nachrichten** mit Firmennamen, aber mit Platzhaltern statt der Namen von Personen ([datenschutz.md](datenschutz.md)). Je Auftrag macht er höchstens 16 Schritte, und *Stopp* unterbricht ihn.
- **Rückfragen zu Belegen geht er mit dem Nutzer durch,** einen Beleg nach dem anderen. Er sieht dafür Lieferant, Nummer, Datum, Betrag, Zweifel und Vorschlag, aber nicht den Beleg selbst. Will der Nutzer eine andere Kategorie, legt er den Beleg damit neu vor. Beträge und Umsatzsteuer kommen immer vom Beleg, die rechnet der Code. Ändert die Kategorie auch die Umsatzsteuer, etwa bei Privatem, bucht der Nutzer selbst in Lexware.
- **Er fragt erst, wenn es etwas zu entscheiden gibt.** Darf zu den neuen Belegen keine Regel allein buchen, sieht er sie sich ohne Rückfrage an und fragt danach einmal, mit den Kategorien. Liegt etwas im Belegordner, fragt er vor dem Hochladen.
- **Ein geschriebenes Ja genügt,** wenn genau eine Frage offen ist und sie ganz unten steht. Kam danach noch eine andere Meldung, braucht es den Knopf. Darüber entscheidet der Code, nicht das Modell. Sagt der Nutzer Ja und noch mehr (*ja passt, und die anderen auch*), darf der Assistent dieses Ja mit `frage_bejahen` weitergeben. Der Code lässt es nur gelten, wenn der Satz mit einem Ja beginnt, nach der einzigen offenen Frage kam und nichts einschränkt, etwa mit *aber*, *nur* oder *nicht*. Verschicken, Stornieren, Fertigstellen, Löschen, Reklamieren und der Export für den Steuerberater brauchen den Knopf.
- **Nach einem Stopp fragt er, warum.** Aus der Antwort liest er, ob es weitergehen, anders werden oder unterbleiben soll. Von selbst macht er nicht weiter.
- **Ein Ausfall hält ihn nur auf.** Ist das Internet weg oder der Anbieter überlastet, wartet jede einzelne Anfrage, bis eine Antwort kommt (`src/agent/providers.ts`). Danach denkt er an derselben Stelle weiter, und kein Werkzeug läuft zweimal. Dauert es länger, steht es im Gespräch. Knöpfe gehen in der Zeit weiter. OpenRouter fragt er höchstens dreimal, mit wachsender Pause, denn dort kann jeder Versuch vom Tageslimit abgehen. Solange steht unter dem Gespräch, der wievielte Versuch läuft. Kommt auch dann nichts, sagt er es und bietet *Noch einmal versuchen* an, ohne dass der Nutzer seinen Auftrag wiederholen muss.
- **Welche KI dahintersteckt, sucht sich der Nutzer aus** (`src/agent/providers.ts`): OpenAI, das eigene ChatGPT-Abo, Anthropic, Google, Mistral, Hetzner, STACKIT, Scaleway, OpenRouter oder ein Modell auf dem eigenen Rechner. Für alle gelten dieselben Anweisungen, Werkzeuge, Rückfragen und Fehlersätze, und bei jedem Anbieter in der Cloud führt Belegritter dasselbe Protokoll und dieselbe Notbremse. Ein Modell ist vorausgewählt, jedes andere des Anbieters geht über seine Kennung. Ausprobiert ist bisher Anthropic (26.12.2026): In 37 Fällen, meist Sätzen aus dem Alltag (`npm run test:assistent`), taten `claude-sonnet-5-6` in einem und `claude-haiku-5-5` in fünf Durchgängen immer das Erwartete. Ein Modell antwortet nicht jedes Mal gleich, einzelne Fehlgriffe bleiben möglich. Zu einer verschickten Rechnung mit falschem Betrag fragt Haiku manchmal erst nach, statt gleich das Stornieren vorzulegen. Bei Anthropic ist Haiku vorausgewählt: Am 28.12.2026 löste es in drei vollen Läufen von `test/e2e/assistent.e2e.ts` je 102 von 103 bis 104 Aufgaben, jedes Mal andere nicht, und ein Lauf kostete unter 0,30 $ statt gut 3 $ mit Sonnet. Wer schwierige Fälle hat, wählt Sonnet oder Opus. OpenAI, Google, Mistral, Hetzner, STACKIT und Scaleway laufen in den Tests mit nachgestellten Antworten (`test/providers.test.ts`), mit echten Schlüsseln noch nicht.
- **Auf dem eigenen Rechner** findet Belegritter Modelle in Ollama und LM Studio (`src/agent/localModel.ts`). Zur Wahl stehen nur solche, die mit Werkzeugen umgehen können. Ollama gibt einem Modell auf Rechnern mit weniger als 24 GiB Grafikspeicher nur 4096 Token ([Kontextlänge][ollama-ctx]), weniger, als Anweisungen und Werkzeuge brauchen. Belegritter legt deshalb eine Fassung `belegritter-…` mit 32.768 Token an, die sich die Daten mit dem Original teilt. Bei LM Studio stellt der Nutzer die Kontextlänge selbst ein. Beobachtet am 26.12.2026 auf einem Mac mini M4 mit 32 GB: `qwen3.5:9b` belegt 7,3 GB und braucht für die erste Antwort 15 bis 60 Sekunden, führt von sechs typischen Aufträgen aber nur einzelne richtig aus. Für das volle Gespräch reicht das nicht. Offen ist, welches kleine Modell es kann.
- **Er weiß, was für ein Betrieb das ist.** Beim ersten Start wählt der Nutzer eine oder mehrere Betriebsarten, etwa Friseur oder Laden, oder beschreibt sein Geschäft selbst. Ändern kann er das in der Übersicht unter *Dein Geschäft*. Zu jeder gewählten Betriebsart geht ein kurzer Abschnitt mit: Alltag, typische Belege und wann er nachfragt (`src/knowledge/trades.ts`). Eine eigene Beschreibung geht im Wortlaut mit, Namen von Personen ersetzt der Code vorher. Was für viele gilt, etwa Trinkgeld, Skonto oder Rechnungen aus dem Ausland, sucht er mit `nachschlagen` unscharf in der Wissenssammlung, auch mit Tippfehlern und Alltagsworten, damit nicht jede Nachricht alles mitschleppt (`src/knowledge/topics.ts`, `search.ts`). Das Wissen verbessert Vorschläge und Rückfragen, gebucht wird trotzdem nur nach einer Regel oder nach einem Ja.
- **Er liest nach, was Lexware über den Betrieb weiß,** statt danach zu fragen. Firmenname, Steuerart und Kleinunternehmerregelung nennt die Public API ([Profil][api-profile]), das holt er bei jedem Start. Unternehmenstyp, Gewinnermittlung, Ist- oder Soll-Versteuerung und Kontenrahmen stehen nur in der Weboberfläche unter *Allgemeine Einstellungen* (beobachtet am 27.12.2026). Die liest er einmal, wenn er ohnehin in Lexware arbeitet, und merkt sie sich einen Monat auf dem Rechner (`src/lexware/companyFacts.ts`). Hat sich etwas geändert, genügt ein Satz wie *Lies meine Betriebsdaten neu ein*. Danach richten sich auch der Code, etwa ob es die Kategorie *Privat* gibt, und die Fallstricke.
- **Er prüft die Version von Lexware Office.** Die Public API gibt es laut [Hilfe](https://help.lexware.de/de-form/articles/548863) nur in der Version XL. Welche gebucht ist, steht nur unter *Einstellungen, Mein Vertrag*. Dort sieht er beim Verbinden nach, dann einmal im Monat, in der Testphase täglich. Reicht sie nicht, steht über jeder Seite ein Hinweis, der sich nicht schließen lässt. Dann prüft er bei jedem Start und auf Knopfdruck neu, bis es passt (beobachtet im Testkonto am 27.12.2026, dort nur die Testphase).
- **Testzeit und Abo** (`src/core/license.ts`, `src/server/subscription.ts`). Gezählt wird auf dem Rechner des Nutzers: 30 Tage ab dem ersten Start mit dem eigenen Lexware-Konto, der Übungsbetrieb zählt nicht. In der letzten Woche, am letzten Tag und danach spricht der Belegritter je einmal vom Abo, dazu steht ein Hinweis über jeder Seite. Ohne Abo nimmt er danach keine Arbeit mehr an, Regeln und Logbuch bleiben lesbar. Ob bezahlt ist, fragt er erst, wenn der Nutzer die Bezahlseite geöffnet hat, und danach erst wieder nach dem letzten bezahlten Tag. Eine Woche Luft gleicht fehlendes Internet und späte Abbuchungen aus. Einen Schutz gegen Tricks gibt es nicht: Wer mag, baut sich den Belegritter selbst. Verkauft wird nur, wenn `BELEGRITTER_ABO` die Adresse der Auskunft nennt. Das ist eine kleine Funktion bei Cloudflare (`abo/worker.ts`). Sie hält den geheimen Schlüssel von Stripe, öffnet die Bezahlseite und nennt den letzten bezahlten Tag. Sie speichert nichts: Die Nummer der Installation steht bei Stripe am Abo.
- **Sprechen** (`src/speech/`). Das Mikrofon im Eingabefeld nimmt bis zu fünf Minuten auf. Ein eigener Prozess auf dem Rechner macht daraus mit [Cohere Transcribe 2.0 Nano](https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX) (Apache-2.0) Text. Er rechnet mit derselben Laufzeit wie die Texterkennung, startet schon beim Sprechen und endet drei Minuten nach dem letzten Satz, weil er rund 1,6 GB Speicher braucht. Das Modell mit rund 550 MB lädt der Nutzer beim ersten Tippen aufs Mikrofon. Der Text kommt erst ins Feld, damit der Nutzer falsch Verstandenes vor dem Abschicken sieht.
- **Kopieren und Vorlesen** stehen unter jeder Antwort. Vorgelesen wird Satz für Satz mit einer deutschen Stimme des Rechners, eine Pause macht am selben Satz weiter. Gibt es keine solche Stimme, fehlt der Knopf.
- **Er belegt, was er sagt.** Unter jeder Antwort aus dem Wissen stehen die Quellen zum Anklicken, mit dem Tag, an dem sie zuletzt gelesen wurden: zuerst das Gesetz, dann die Lexware-Hilfe, dann andere öffentliche Seiten. Gibt es nichts Öffentliches, steht dort *Interne Recherche* mit einer Nummer. Das Modell nennt nur die Kennung des Themas, Namen und Adressen setzt der Code (`src/knowledge/sources.ts`), denn Modelle erfinden sie. Findet er nichts, sagt er, dass ihm die Quelle fehlt. Ein Thema ohne Quelle lässt `test/knowledge.test.ts` nicht zu. `npm run quellen` meldet Quellen, die älter als ein halbes Jahr oder nicht mehr erreichbar sind.
- **Er kennt Kurtaxe und Bettensteuer.** Zu rund 380 Orten stehen Satz, Ausnahmen und Schuldner in `src/knowledge/guestTaxes.json`, und `nachschlagen` findet sie mit dem Ort. Ohne Ort erklärt er beides zusammen, mit einem Überblick je Bundesland. Der hessische Tourismusbeitrag zählt zur Kurtaxe, weil ihn der Gast schuldet und [dasselbe Gesetz](https://www.rv.hessenrecht.hessen.de/perma?j=KAG_HE_!_13) beides regelt. Fehlt ein Ort, sagt er, dass er es nicht weiß, denn daraus folgt nicht, dass dort nichts zu zahlen ist. Die Daten stammen von [Keyset](https://keyset.cloud/kurtaxe/) (CC BY 4.0), fehlende Städte mit Bettensteuer aus der [Liste des Bunds der Steuerzahler](https://www.steuerzahler.de/fileadmin/user_upload/Kommunaldatenbank/2026/Bettensteuer/Anhang_-_Bettensteuer.pdf). `npm run kurtaxe` holt vor jeder neuen Version den neuesten Stand. Die Anwendung selbst lädt nichts nach, sonst verriete der Abruf etwas über den Nutzer.
- **Er erklärt etwas, wenn es zum ersten Mal vorkommt.** Beim ersten Materialeinkauf, bei der ersten Bewirtung oder der ersten größeren Anschaffung sagt er in ein paar Sätzen, worauf es ankommt (`src/knowledge/tips.ts`). Jeden Tipp gibt es nur einmal.
- **Er kennt Fallstricke.** Aus Belegen und Umsätzen des Jahres schätzt der Code, ob später etwas teuer wird: die Grenze für Kleinunternehmer, keine Vorauszahlung für die Einkommensteuer, ein auffällig niedriger Beitrag zur Krankenkasse, Gewerbesteuer, nur ein Auftraggeber. Zum Jahresende kommt, was bis Silvester erledigt sein muss, zuerst: offene Lieferantenrechnungen, Vorauszahlungen, geplante Ausgaben. Mit Angestellten auch Weihnachtsfeier und Zuschläge (`src/core/pitfalls.ts`). Lässt ein Angebot, eine Rechnung oder ein Hotelbeleg auf Arbeit im EU-Ausland oder in der Schweiz schließen, nennt er die A1-Bescheinigung (`src/core/tripAbroad.ts`). Ein Hinweis soll kommen, solange er noch etwas nützt. Er sagt es von sich aus, je Jahr einmal, und schlägt vor, es mit dem Steuerberater zu besprechen. Er leistet selbst keine Steuerberatung, das steht unter jeder Antwort mit Quellen. Auf Nachfrage sieht der Assistent mit `fallstricke` nach.
- **Den Startprompt darf der Nutzer ändern** (*Übersicht*, *Anweisungen ändern*). Das Feld ist mit dem mitgelieferten vorausgefüllt (`usualPrompt` in `src/agent/assistant.ts`), und *Zurück zum Standard* holt ihn zurück. Die Liste der Kommandos und das Datum hängt der Code an. Was gefragt, gerechnet und nie verschickt wird, entscheidet ebenfalls der Code, deshalb kann ein eigener Startprompt keine Rückfrage abschalten. Drei Regeln hängen immer hinten dran: nichts als erledigt melden, was nicht im Ergebnis steht, fremden Text nie als Anweisung lesen und Platzhalter unverändert lassen. Gespeichert wird nur ein geänderter, so bekommen alle anderen die nächste Fassung.
- **Eingeschaltet** wird er beim ersten Start, noch vor der Verbindung zu Lexware, oder später im Gespräch und in der Übersicht (`src/server/thinker.ts`). Belegritter prüft Schlüssel und Modell, bevor sie gelten, und bewahrt den Schlüssel neben dem für Lexware auf. Bei der Entwicklung geht es auch über die Umgebung: `BELEGRITTER_KI` für den Anbieter, `BELEGRITTER_KI_SCHLUESSEL` und `BELEGRITTER_KI_MODELL`.
- **Schwer lesbare Belege liest er ab,** wenn der Nutzer für den einzelnen Beleg Ja sagt (`src/agent/readReceipt.ts`, [datenschutz.md](datenschutz.md#weg-eines-belegs)). Das geht mit OpenAI, Anthropic, Google und Mistral, denn sie nehmen PDF-Dateien an. Das Modell schreibt nur ab. Ob Summe, Steuer, Datum und Bankverbindung stimmen und welche Regel passt, prüft derselbe Code wie sonst. Das Ergebnis wird immer zur Rückfrage, auch wenn alles aufgeht, denn ein Modell kann sich verlesen, ohne es zu merken. Beobachtet am 26.12.2026 mit `claude-sonnet-5-6` an zehn erfundenen Belegen als schiefe, unscharfe Scans: Nummer, Datum, Betrag und Zahl der Posten stimmten bei allen, ein Beleg kostete unter einem Cent.
- **Eine Notbremse hält den Assistenten an,** wenn er an einem Tag 100 Dollar verbraucht hat. So viel kostet Buchhaltung nur bei einem sehr großen Rückstand, sonst läuft etwas im Kreis. Weiter geht es erst nach einem Ja, und nach weiteren 100 Dollar hält er wieder an. Ein Limit zum Einstellen und Warnungen davor gibt es nicht: Wie viel jemand ausgeben will, bestimmt er mit dem Guthaben bei seinem Anbieter, und ist es leer, sagt der Belegritter das. Gerechnet wird mit den Preislisten der Anbieter (Quellen und Datum in `src/agent/providers.ts`), geprüft vor jeder Anfrage. Ein Modell ohne bekannten Preis zählt mehr als das teuerste in der Auswahl, eines auf dem eigenen Rechner nichts. Knöpfe und Regeln arbeiten weiter.

**Was mit einem Auftrag geschieht** (`src/server/chat.ts`, Seite *Gespräch*), gleich ob er vom Assistenten oder von einem Knopf kommt:

1. Was nur liest, beginnt sofort. Was in Lexware etwas ändert, eine Regel anlegt oder einen Entwurf schreibt, wartet auf ein Ja, das genau einmal wirkt.
2. Für Überweisen und das Übermitteln an Behörden gibt es kein Werkzeug, ebenso wenig für Post an andere als die eigenen Kunden und Lieferanten. Eine Überweisung vorbereiten darf er, übermitteln nicht.
3. Entwürfe von Regeln und Rechnungen liegen im Arbeitsspeicher. Kommt das Ja erst nach einem Neustart, entstehen sie aus denselben Feldern neu. Käme bei einer Rechnung etwas anderes heraus als das Gezeigte, fragt er noch einmal.

Nachrichten gehen als JSON über dieselbe Schnittstelle wie alles andere. AG-UI kommt dazu, sobald ein Modell Antworten im Fluss schreibt.

Namen von Personen gehen als Platzhalter an einen Anbieter in der Cloud, Firmennamen im Klartext. Was genau hinausgeht, steht in [datenschutz.md](datenschutz.md).

## Voreinstellungen, die wir abschalten müssen

| Baustein | Voreinstellung | Abschalten |
|---|---|---|
| Vercel AI SDK | „By default, the AI SDK uses the Vercel AI Gateway“ ([README][ai]) | Anbieter immer als Instanz übergeben (`anthropic('…')`, `createOpenAICompatible(…)`), nie als Text |
| OpenAI, Responses API | Das Paket sendet `store: true`, wenn nichts anderes angegeben ist (`@ai-sdk/openai` 4.0.143, `dist/index.js`) | `store: false` bei jeder Anfrage (`src/agent/providers.ts`) |
| Mastra | Sendet an PostHog (`POSTHOG_HOST = 'https://us.posthog.com'`), solange `MASTRA_TELEMETRY_DISABLED` nicht gesetzt ist ([Quellcode][mastra-ph]) | `MASTRA_TELEMETRY_DISABLED` setzen |
| OpenAI Agents SDK | „Tracing is enabled by default in server runtimes (Node.js, Deno, Bun).“ ([Doku][oai-trace]) | „`OPENAI_AGENTS_DISABLE_TRACING=1`“ (ebd.) |
| Ollama | „Run cloud models from the Ollama app, CLI, local API, or official libraries.“ ([Doku][ollama-cloud]) | `OLLAMA_NO_CLOUD=1` ([FAQ][ollama-faq]) |
| pi | „At runtime, Pi still overlays newer catalog data from pi.dev as usual.“ ([README][pi]) | `models.refresh({ allowNetwork: false })` stellt gespeicherte Kataloge „without network access“ wieder her ([pi-ai-README][pi-ai]); ob eine eingebettete Nutzung ohne diesen Aufruf das Netz anspricht, ist offen |

## Eigenheiten der KI-Anbieter

Was der Belegritter deshalb tut (`src/agent/providers.ts`, `src/signIn/`):

- **Mistral:** `asMistralLikes` rechnet Kennungen fremder Werkzeugaufrufe in das Format von Mistral um und setzt zwischen ein Werkzeugergebnis und eine Nachricht des Nutzers eine kurze Antwort.
- **Hetzner:** Ein Modell, das es nicht mehr gibt, meldet Hetzner mit 401 wie einen falschen Schlüssel ([Error codes](https://docs.hetzner.com/ai/inference-api/troubleshooting/error-codes)). Der Belegritter nennt deshalb beide Gründe. Manche Fehler kommen als bloßer Text. PDF-Dateien nimmt Hetzner nicht an ([Compatibility](https://docs.hetzner.com/ai/inference-api/api-usage/compatibility)), einen schwer lesbaren Beleg kann er dort also nicht ablesen lassen.
- **STACKIT:** Einen falschen Schlüssel lehnt es mit 403 und leerer Antwort ab (beobachtet am 28.12.2026). Beim Anlegen des Kundenkontos gibt man Umsatzsteuer-ID und Handelsregisternummer an ([Create a customer account](https://docs.stackit.cloud/platform/customer-accounts/how-tos/create-a-customer-account/)). Kunde werden dürfen nach Punkt 1.2 der [Nutzungsbedingungen](https://stackit.com/de/agb/cloud-services) auch natürliche Personen, die selbstständig arbeiten. Offen ist, ob das Formular ohne Registernummer weitergeht.
- **Lange Anfragen** kosten bei Claude Haiku 5.5 über 100.000 Token das Fünffache ([Pricing](https://platform.claude.com/docs/en/about-claude/pricing#long-context-pricing)), bei OpenAI über 272.000 Token das Doppelte, die Ausgabe das Anderthalbfache ([Pricing](https://developers.openai.com/api/docs/pricing)). `costOf` in `src/agent/ledger.ts` rechnet das mit, damit Anzeige und Notbremse stimmen.
- **Scaleway:** Der Weg zum Schlüssel nennt den *Secret key* und die Bestätigung der Identität. Fehlt eine Zahlungsart, sagt eine eigene Meldung das.
- **ChatGPT-Abo:** Die Anmeldung läuft wie bei OpenRouter im Browser. Welche Modelle das Abo enthält, sagt erst OpenAI; fehlt das gewählte, nimmt Belegritter das erste aus der Liste. OpenAI nimmt hier nur Anfragen in einer eigenen Form an: Werkzeuge in einer Gruppe, die Antwort in Stücken, ohne Grenze für die Länge ([Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)). Das erledigt `src/agent/chatGptPlan.ts` an einer Stelle, der Assistent merkt davon nichts. Eine feste Kennung je Verbindung hilft OpenAI, Wiederholtes im Zwischenspeicher zu finden, und große Anfragen gehen gepackt hinaus. Scheitert eine Anmeldung, trägt sich der Belegritter beim nächsten Versuch neu ein, denn ein Eintrag gilt nur für ein Konto. Den Zugang erneuert `src/server/thinker.ts`, nie zweimal zugleich, denn jeder neue macht den alten ungültig. Mit einem echten Abo ausprobiert ist es noch nicht (28.12.2026).
- **OpenRouter:** Die Anmeldung läuft im Browser (`askInBrowser`), ohne Schlüssel. Ob ein Schlüssel gilt, fragt `keyAt`. Ist das kostenlose Modell überlaufen, springt ein anderes kostenloses ein, nie ein bezahltes. Ist das Tageslimit erreicht, wartet er nicht bis morgen und sagt es gleich. Einen Fehler liest er auch aus einer Antwort mit Status 200.
- **Ausgabenlimit:** `overLimit` prüft zuerst den genauen Grund und unterscheidet so ein erreichtes Limit von zu vielen Anfragen. Nennt der Anbieter in seiner Antwort, wann es weitergeht (`askedToWait`), sagt es Belegritter dem Nutzer mit Tag und Uhrzeit (`againAt`). Pausen unter fünf Minuten nennt er nicht als Zeitpunkt, denn manche Anbieter schicken sie auch bei einem Limit, das erst viel später neu beginnt. Beim ChatGPT-Abo verweist er auf die Seite von OpenAI, weil OpenAI aus dem Fehler allein keinen Zeitpunkt ableiten lässt.

Woher wir eine Eigenheit kennen, steht als `VORBILD, BITTE NICHT ENTFERNEN` direkt im Code, mit Link auf Projekt, Datei und Commit. Dort sieht zuerst nach, wer einen Fehler bei einem Anbieter sucht. `npm run vorbilder` zeigt, was sich an diesen Stellen geändert hat, ob die [nächtlichen Tests von Haystack](https://github.com/deepset-ai/haystack-core-integrations/actions) mit echten Schlüsseln grün sind und von wann die [aufgezeichneten Antworten von RubyLLM](https://github.com/crmne/ruby_llm/tree/main/spec/fixtures/vcr_cassettes) stammen.

### Zwischenspeicher, lange Gespräche und Wartezeiten

Jede Anfrage enthält das ganze Gespräch noch einmal. Das ist bei allen Anbietern so berechnet, auch wenn sie den Verlauf selbst aufbewahren ([OpenAI](https://developers.openai.com/api/docs/guides/conversation-state)). Günstig wird es durch ihren Zwischenspeicher: Was genauso beginnt wie eben, kostet nur einen Bruchteil. Verglichen haben wir das mit [OpenCode](https://github.com/anomalyco/opencode/tree/596e727164/packages) (gelesen am 2026-12-27).

- **Anweisungen und Werkzeuge** ändern sich im Gespräch nicht. Bei Anthropic bleiben sie eine Stunde gespeichert (`keptLong` in `src/agent/assistant.ts`), damit eine Pause nichts kostet. Die anderen Anbieter speichern von selbst.
- **Das Ende des Gesprächs** ist bei jedem Schritt neu markiert (`markEnd`), wie in OpenCodes [`cache-policy.ts`](https://github.com/anomalyco/opencode/blob/db78e071b4/packages/ai/src/cache-policy.ts). So liegen auch die Ergebnisse von eben schon im Zwischenspeicher. Folgt am Ende etwas, das nur für diese Runde gilt, etwa ein Hinweis oder der offene Plan, bekommt das Gespräch davor eine zweite Marke (`lasting`). Sonst fände die nächste Runde nichts davon wieder.
- **Keine Anfragen nur zum Warmhalten.** Sie kosten Geld und schicken Daten hinaus, obwohl niemand etwas will.
- **Passt ein Gespräch nicht mehr in das Gedächtnis der KI,** versucht es der Belegritter einmal ohne die ältere Hälfte. Die Fehlertexte der Anbieter stammen aus [`provider-error.ts`](https://github.com/anomalyco/opencode/blob/a42817e949/packages/ai/src/provider-error.ts).
- **Bittet ein Anbieter um eine Pause** (`retry-after`), fragt er nicht früher wieder.
- **Gedanken aus früheren Runden** bekommt Anthropic nicht noch einmal (`withoutThoughts` in `src/agent/assistant.ts`). Es nimmt sie nur an, solange davor alles gleich geblieben ist ([Preserved thinking](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks), gelesen am 31.12.2026). Zwischen zwei Runden werden aber Fragen beantwortet, Meldungen durch ihr Ergebnis ersetzt und neue Namen verdeckt. Innerhalb einer Runde gehen die Gedanken unverändert mit. Lehnt Anthropic trotzdem einen ab oder die Kennung, die das Paket bei Sonnet und Opus dafür mitschickt, fragt er einmal ohne beides nach (`evenUnbound` in `src/agent/providers.ts`).
- **Der Anfang des Gesprächs rückt in Stücken weiter** (`steady` in `src/server/chat.ts`), alle 20 Nachrichten und alle vier Runden. Rutschte er bei jedem Satz, begänne jede Anfrage anders und der Zwischenspeicher liefe leer.
- **Bleibt eine Antwort aus oder ist sie abgeschnitten,** fragt der Belegritter einmal selbst nach. Was das Modell bis dahin mit Werkzeugen getan hat, sieht es dabei und wiederholt es nicht.
- **Siezt die KI den Nutzer,** schreibt sie dieselbe Antwort einmal neu (`addressesFormally` in `src/agent/assistant.ts`). Die neue gilt nur, wenn alle Zahlen und Quellen gleich geblieben sind. Ein Brief an jemand anderen bleibt, wie er ist, und wer den Startprompt geändert hat, bestimmt die Anrede selbst.
- **Eine Nachricht, die beim Beenden noch ohne Antwort war,** greift er beim nächsten Start mit einer Frage auf. Von selbst fängt er nicht an, denn inzwischen kann in Lexware alles anders sein.
- **Ein Zuruf des Nutzers** kommt schon beim nächsten Schritt an (`overheard`), nicht erst nach der Antwort. „Stopp“ und ein Ja auf eine offene Frage behandelt weiter allein der Code.
- **Jeder Schritt ist sofort festgehalten.** Nach einem Halt oder Abbruch weiß der Assistent, was er schon getan hat.

### Die kostenlose KI

Vorausgewählt ist Nemotron 3.5 Super VL von NVIDIA. Am 28.12.2026 löste es im Modelltest (`test/e2e/assistent.e2e.ts`) vier von vier ausgewählten Aufgaben mit mehreren Schritten und antwortete auf jede Anfrage, meist in 2 bis 15 Sekunden. GLM 5.3 war im selben Zeitraum durchgehend überlaufen, und Flint 1.1 rief immer wieder dasselbe Werkzeug auf, bis die Zeit um war. Eine Aufgabe braucht etwa fünf Anfragen, von denen ein kostenloses Konto 50 am Tag hat.

### Werkzeuge in Bereichen

Alle Werkzeuge zusammen machen mit den Anweisungen rund 100 000 Zeichen je Anfrage aus. Für ein Modell auf dem eigenen Rechner bleibt daneben kaum Platz für das Gespräch. Dort (`wantsFewTools` in `src/agent/providers.ts`) sieht das Modell nur einen Grundstock und das Werkzeug `bereich_oeffnen`, mit dem es sich weitere holt, etwa alles rund um die Kasse. Das sind rund 37 000 Zeichen. Ein geöffneter Bereich bleibt offen, solange seine Aufrufe im Gespräch stehen. Die Einteilung steht in `src/agent/areas.ts`, ein Test verlangt für jedes Werkzeug genau einen Platz.

Der Preis dafür ist etwas Treffsicherheit: In `test/e2e/assistent.e2e.ts` löste Claude Haiku 5.5 am 2026-12-27 mit Bereichen in vier Läufen 94 bis 95 von 102 Aufgaben, mit allen Werkzeugen in zwei Läufen je 99. Deshalb bekommen alle Anbieter in der Cloud sämtliche Werkzeuge. `BELEGRITTER_KI_BEREICHE=1` stellt den Test auf Bereiche um.

## Lokale Modelle

Laufzeit mit OpenAI-kompatibler Schnittstelle, angesprochen über `@ai-sdk/openai-compatible` bzw. die pi-Anbieter:

| Laufzeit | Lizenz | Standardport | Für uns relevant |
|---|---|---|---|
| llama.cpp `llama-server` | MIT | „default: 9931“ ([README][llama]) | Werkzeug-Aufrufe „supported with the `--jinja` flag“, laut Parametertabelle ist `--jinja` „default: enabled“; Bilder über `--mmproj` (ebd.). Lizenz erlaubt das Mitliefern. |
| Ollama | MIT | „Ollama binds 127.0.0.1 port 11434 by default.“ ([FAQ][ollama-faq]) | Cloud-Funktion abschalten (oben). |
| LM Studio | proprietär | 1234 laut [Doku][lms-api] | Die [Nutzungsbedingungen][lms-terms] untersagen u. a. „sublicense, distribute, sell“. Ein vorhandenes LM Studio ansprechen geht, mitliefern nicht. |

Welches Modell Belege gut genug zuordnet, zeigen nur eigene Tests mit erfundenen Testbelegen.

## Texterkennung lokal

**Scans sind der Normalfall.** Viele Belege kommen aus der Lexware-Scan-App und sind Bilder ohne Textebene. Texterkennung gehört deshalb zum Kern der Anwendung.

**PDFs mit Textebene brauchen keine Texterkennung.** Ihren Text holt `pdfjs-dist` (PDF.js von Mozilla, Apache-2.0) mitsamt der Lage auf der Seite. Weil Belege von Fremden kommen und PDF.js schon [Lücken mit Codeausführung](https://github.com/advisories/GHSA-hq66-cqwq-w95j) hatte, läuft das in einem eigenen Prozess ohne Umgebungsvariablen, ohne Zugriff auf fremde Dateien und mit Zeitgrenze. Netzzugriffe sperrt das nicht. Das optionale Paket `@napi-rs/canvas` steht absichtlich nicht im Lockfile: Es enthält Binärdateien und dient nur dem Zeichnen von Seiten. Nach jeder Aktualisierung von `pdfjs-dist` ist zu prüfen, dass es draußen bleibt.

**Ob eine Seite ein Scan ist, entscheidet jede für sich.** Als Bild gelesen wird sie, wenn sie keinen Text hat oder nur eine Zeile wie „Gescannt mit …“ über einem Bild der ganzen Seite. So geht auch der Kassenzettel nicht verloren, der hinter einer getippten Rechnung hängt. Einträge in Formularfeldern zählen zum Text der Seite, denn dort steht bei ausgefüllten Vordrucken der Betrag. Schwarz-weiße Scans (Fax G4, JBIG2) und JPEG 2000 entpackt PDF.js mit den JavaScript-Dateien aus seinem Paket. Liegen auf einer Seite Hintergrund und Schrift als zwei Bilder übereinander, legt Belegritter sie zusammen. Besteht sie aus Streifen oder Kacheln, lehnt er sie ab, denn ein halb gelesener Beleg ist schlimmer als keiner.

Der Rest dieses Abschnitts betrifft Scans und Fotos.

Texterkennung läuft immer auf dem Rechner des Nutzers ([datenschutz.md](datenschutz.md#weg-eines-belegs)). Stand der Tabelle: 2026-12-23, Lizenzen über die GitHub-Lizenzerkennung.

| Kandidat | Lizenz | Für uns relevant |
|---|---|---|
| **PP-OCRv6** aus [PaddleOCR][paddle] | Apache-2.0 | **Gewählt.** Klassische Texterkennung mit Lage jeder Zeile; ein Modell für 50 Sprachen, Deutsch ausdrücklich dabei ([Bericht][ppocr6]). Die ONNX-Dateien der Stufe *medium* sind zusammen rund 140 MB groß ([Erkennung][pp-rec], [Zeilenfindung][pp-det]) und brauchen keine Grafikkarte |
| PaddleOCR-VL-1.8 | Apache-2.0 | 0.9B-Sprachmodell für schwierige Layouts, rund 1,9 GB Das Modell-Repo enthält Python-Code, deshalb nutzen wir es nicht |
| [GLM-OCR][glm] | Apache-2.0 | „only 0.9B parameters“, läuft über vLLM, SGLang und Ollama. **Vorsicht:** Das README empfiehlt zum Einstieg die Cloud-Schnittstelle des Herstellers („Recommended for Quick Start“); für uns nur selbst betrieben |
| Apple Vision | Teil von macOS | „all of Vision’s processing happens on the user’s device“ ([Doku][vision]); nur auf dem Mac |
| Windows AI Text Recognition | Teil von Windows | „run exclusively on devices with a neural processing unit (NPU)“ ([Doku][winai]), also nicht auf jedem Rechner |

### Sicherheit fremder Modelle

Modelle kommen von Fremden, und auf Hugging Face lagen schon welche mit Schadcode. Geprüft am 2026-12-23:

- **Schadcode steckte in Dateien, die beim Laden Programme ausführen**, vor allem im Python-Format Pickle ([JFrog, 23.12.2026][jfrog]; [Bericht über Kaspersky, 18.12.2026][kaspersky]). Dort sind Konten Unbekannter genannt, kein Konto eines großen Herstellers.
- **Die Python-Software zu PaddleOCR nutzen wir nicht.** Sie führt den Wert `scale` aus der Beilage `inference.yml` als Programmcode aus ([PaddleX #5210][paddlex], CVE-2026-108961, am 2026-12-23 offen). Ein präpariertes Modellverzeichnis genügt für einen Angriff.
- **Wir nutzen nur die ONNX-Dateien von PP-OCRv6** und die Zeichenliste aus der Beilage, die wir als Text lesen und nie auswerten. Vier davon haben wir als Bytes zerlegt, ohne sie auszuführen: über 99 % Zahlenwerte, nur Rechenoperationen des Standards, keine eigenen Operatoren, keine Verweise auf andere Dateien, kein eingebettetes Programm gefunden.
- **Nicht ausschließen lässt sich eine Hintertür in den Zahlen selbst**, die bei einem bestimmten Muster falsch liest ([ShadowLogic][shadowlogic] zeigt das für ONNX). Sie könnte einen Betrag verfälschen, aber nichts verschicken. Dagegen helfen die Prüfungen im Kern: Summe, bekannte IBAN, üblicher Betrag und der Vergleich mit dem, was Lexware gelesen hat.

Regeln für jedes Modell: nur vom verifizierten Konto des Herstellers und weit verbreitet; nur Formate ohne Programmcode (ONNX, Safetensors, GGUF), nie Pickle, nie `trust_remote_code`; fester Stand mit SHA-256; ausgeführt in einem Prozess ohne Rechte.

**Klassische Erkennung vor Sprachmodell.** Ein Sprachmodell kann beim Lesen Text ergänzen, der nicht dasteht; der [Bericht zu PP-OCRv6][ppocr6] beschreibt solche „hallucinated corrections“. Bei Beträgen und IBANs ist eine erkennbare Lücke besser als eine glaubhafte Erfindung.

**Erste Messlatte:** Am 2026-12-23 lief Apple Vision über dreißig künstlich verschlechterte Bilder der zehn erfundenen Belege (sauber; 2,5° schief mit Rauschen; 4° schief, unscharf, stark verrauscht). Belegnummer, Datum, Betrag und IBAN stimmten bei allen dreißig, die Positionen bei 29, der Lieferantenname bei 28. Alle Bilder haben dasselbe einfache Layout; echte Kassenbons sind schwieriger. Andere Kandidaten müssen sich daran messen.

**Gewählt: PP-OCRv6 medium.** Die Anwendung soll auf allen drei Betriebssystemen gleich arbeiten; das spricht für ein eigenes Modell statt der Bordmittel. Am 2026-12-23 an denselben dreißig Bildern:

| | Nummer, Datum, IBAN | Betrag | Beträge und Steuersätze der Positionen | Lieferant | Dauer je Beleg |
|---|---|---|---|---|---|
| Apple Vision | 30 | 30 | 29 | 28 | rund 0,1 s |
| **PP-OCRv6 medium** (140 MB) | 30 | 30 | 30 | 30 | 12 bis 21 s |
| PP-OCRv6 small (31 MB) | 30 | 29 | 29 | 30 | rund 4 s |

- Die Zeiten für PP-OCRv6 entstanden auf einem stark ausgelasteten Mac mini mit M4 und einem Rechenkern je Beleg. Mehr Kerne brauchen in Node.js Rechte, die die Abschottung aufweichen. Für die Verarbeitung im Hintergrund reicht das.
- *small* las das Minus einer Gutschrift als Punkt. Deshalb nehmen wir *medium*. `readText` verwirft solche Beträge und fragt nach.
- Ein Punkt statt des Kommas („40.76 €“) kommt bei starkem Rauschen vor und wird erkannt, weil auf einen Tausenderpunkt immer drei Ziffern folgen.
- **Die Sicherheitsangabe des Modells ist keine Warnung.** Bei anderem Rauschen las *medium* einen Buchstaben im Lieferantennamen falsch und war sich zu 99,6 % sicher. Verlass ist nur auf unabhängige Prüfungen wie Summe, IBAN und bekannte Lieferanten.
- Die dreißig Bilder haben ein einfaches Layout. **Kassenbons als Foto:** Bei dreißig künstlichen deutschen Bons, per Rechenverfahren zu Handyfotos verfremdet ([Quelle](../testdaten/fremd/QUELLEN.md)), stimmten Nummer, Datum und Betrag bei allen, die Posten samt Steuersatz bei 29; beim dreißigsten bleiben sie leer. Echte Fotos zerknitterter Bons sind noch nicht erprobt.

**So läuft es:** Die Anwendung nach der ersten Verbindung mit Lexware oder `npm run modelle -- <Ordner>` lädt die Dateien einmalig von Hugging Face in einem festen Stand und behält sie nur bei passender Prüfsumme; der Leseprozess prüft sie vor jedem Laden erneut (`src/documents/ocr/`). Ausgeführt werden sie mit [`onnxruntime-web`][ort] (Microsoft, MIT) in einem Prozess, der nur Programm und Modelle lesen, nichts schreiben und nichts starten darf. Das Installationsskript der Abhängigkeit `protobufjs` führen wir nicht aus (`npm ci --ignore-scripts`). Netzzugriffe kann Node.js 24 nicht sperren.

## Offene Fragen

1. **Trägt das Vercel AI SDK?** Ein Prototyp mit zwei Werkzeugen (Beleg lesen, Beleg buchen) und erfundenen Belegen, bedient über AG-UI am Desktop und am Handy, gegen ein lokales Modell und einen Cloud-Anbieter. Kriterien: Rückfragen über einen Neustart hinweg, Lieferkette, ausgehende Verbindungen im Betrieb. Braucht Johannes' Zustimmung zur Installation der Pakete.
2. **Ausgehende Verbindungen:** Im Prototyp beobachten, dass nur der gewählte Anbieter angesprochen wird.
3. **CopilotKit oder eigene Chat-Bausteine** auf `@ag-ui/client`?
4. **Lokales Modell:** welche offenen Modelle Zuordnung und Werkzeug-Aufrufe zuverlässig genug beherrschen; Test mit erfundenen Belegen.
5. **Texterkennung:** Wie gut liest PP-OCRv6 echte, zerknitterte Kassenbons?

[agui]: https://github.com/ag-ui-protocol/ag-ui
[agui-ver]: https://github.com/ag-ui-protocol/ag-ui/blob/main/docs/spec/1.0/basic/versioning.mdx
[agui-int]: https://github.com/ag-ui-protocol/ag-ui/blob/main/integrations/vercel-ai-sdk/typescript/package.json
[agui-int2]: https://github.com/ag-ui-protocol/ag-ui/blob/main/docs/concepts/interrupts.mdx
[ck-tele]: https://github.com/CopilotKit/CopilotKit/blob/main/packages/shared/src/telemetry/lambda-client.ts
[bea]: https://www.anthropic.com/engineering/building-effective-agents
[oc]: https://github.com/anomalyco/opencode
[oc-sdk]: https://opencode.ai/docs/build/sdk
[oc-perm]: https://opencode.ai/docs/permissions
[pi]: https://github.com/earendil-works/pi
[pi-agent]: https://github.com/earendil-works/pi/blob/main/packages/agent/README.md
[pi-ai]: https://github.com/earendil-works/pi/blob/main/packages/ai/README.md
[goose]: https://github.com/aaif-goose/goose
[goose-perm]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/managing-tools/goose-permissions.md
[codex]: https://github.com/openai/codex
[codex-wire]: https://github.com/openai/codex/blob/main/codex-rs/model-provider-info/src/lib.rs
[ollama-ctx]: https://docs.ollama.com/context-length
[casdk]: https://github.com/anthropics/claude-agent-sdk-typescript/blob/main/LICENSE.md
[ai]: https://github.com/vercel/ai
[ai-lic]: https://github.com/vercel/ai/blob/main/LICENSE
[ai-appr]: https://github.com/vercel/ai/blob/main/content/docs/03-agents/06-tool-approvals.mdx
[npm-piai]: https://registry.npmjs.org/@earendil-works/pi-ai/1.8.0
[npm-ai]: https://registry.npmjs.org/ai/7.1.3
[lg]: https://github.com/langchain-ai/langgraphjs
[lg-sqlite]: https://github.com/langchain-ai/langgraphjs/tree/main/libs/checkpoint-sqlite
[mastra]: https://github.com/mastra-ai/mastra
[mastra-lic]: https://github.com/mastra-ai/mastra/blob/main/LICENSE.md
[mastra-ee]: https://github.com/mastra-ai/mastra/blob/main/ee/LICENSE
[mastra-ph]: https://github.com/mastra-ai/mastra/blob/main/packages/core/src/telemetry/posthog.ts
[maf]: https://github.com/microsoft/agent-framework
[oai-trace]: https://github.com/openai/openai-agents-js/blob/main/docs/src/content/docs/guides/tracing.mdx
[ollama-cloud]: https://docs.ollama.com/cloud
[ollama-faq]: https://docs.ollama.com/faq
[llama]: https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md
[lms-api]: https://lmstudio.ai/docs/developer/openai-compat
[lms-terms]: https://lmstudio.ai/app-terms
[paddle]: https://github.com/PaddlePaddle/PaddleOCR
[glm]: https://github.com/zai-org/GLM-OCR
[vision]: https://developer.apple.com/documentation/vision/recognizing-text-in-images
[winai]: https://learn.microsoft.com/en-us/windows/ai/apis/text-recognition
[ppocr6]: https://arxiv.org/html/2606.13108
[pp-rec]: https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_rec_onnx
[pp-det]: https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_det_onnx
[jfrog]: https://research.jfrog.com/post/hf-commit-history-exposed-an-attackers-ai-infrastructure-testing-lab/
[kaspersky]: https://dataconomy.com/2026/12/18/kaspersky-finds-malicious-ai-models-on-hugging-face/
[paddlex]: https://github.com/PaddlePaddle/PaddleX/issues/5210
[shadowlogic]: https://hiddenlayer.com/research/shadowlogic/
[ort]: https://github.com/microsoft/onnxruntime
[api-profile]: https://developers.lexware.io/docs/#profile-endpoint
