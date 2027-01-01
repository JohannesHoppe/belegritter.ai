# Entscheidung: Technik-Grundlage

Stand: 2026-12-23. Dieses Dokument hält fest, womit Belegritter gebaut wird, welche Alternativen wir betrachtet haben und warum die Wahl so ausfällt. Zitate und Zahlen stammen vom selben Tag, die Zitate sind im Originaltext nachgelesen. Einzelheiten zu Bibliotheken und Voreinstellungen stehen in [harness.md](harness.md), der Aufbau in [architektur.md](architektur.md).

## Ergebnis

| Baustein | Wahl | Warum |
|---|---|---|
| Aufbau | kleiner Server auf dem Rechner des Nutzers, Web-App für Desktop und Handy | Daten bleiben beim Nutzer, trotzdem lässt sich unterwegs arbeiten |
| Harness | eigener, dünner Harness auf dem **Vercel AI SDK** | schlank, Rückfragen eingebaut, Anbieter frei wählbar |
| Verbindung zur Oberfläche | **AG-UI** für das Gespräch, eigene HTTP-Schnittstelle für alles andere | Oberfläche und Harness lassen sich unabhängig voneinander austauschen |
| Oberfläche | **Angular** | eine Web-App für alle Geräte |
| Lexware-Zugang | **Playwright** mit dem Chromium, das in Electron steckt | bedient die Weboberfläche in der eigenen Sitzung des Nutzers |
| Desktop-Hülle | **Electron**, gebaut mit `electron-builder` | bringt Node.js mit, der Nutzer installiert nur eine Anwendung ([Einzelheiten](#warum-electron)) |
| Datenbank | **SQLite** über das in Node.js eingebaute `node:sqlite` | eine Datei auf dem Rechner, kein zusätzliches Paket. Node führt das Modul als [„Release candidate“][node-sqlite] |

## Maßstab

1. **Schlank und kontrollierbar schlägt mächtig.** Der Agent bekommt nur unsere fachlichen Werkzeuge. Was er nicht können soll, ist nicht eingebaut, statt nur abgeschaltet.
2. Läuft vollständig auf dem Rechner des Nutzers, auch auf Windows, ohne Docker und ohne Datenbankserver.
3. Vom Handy aus bedienbar, auch per Sprache.
4. Modell und Anbieter frei wählbar, auch lokal.
5. Offene Rückfragen überstehen einen Neustart.
6. Freizügige Lizenz, mit der sich die fertige Anwendung weitergeben lässt.
7. Keine Telemetrie, oder sicher abschaltbar.

## Warum ein eigener Harness

Kein fertiges Produkt erfüllt den Maßstab. Die Teile, die Belegritter ausmachen, sind ohnehin eigener Code: Lexware-Werkzeuge, Regeln, Rückfragen, Ausreißer-Erkennung und [Logbuch](architektur.md#7-logbuch-jede-aktion-bleibt-nachvollziehbar). Übrig bleiben die Schleife und die Anbindung der Modelle, und dafür genügt eine Bibliothek.

| Kandidat | Warum nicht |
|---|---|
| OpenClaw | Umfang weit über unserem Bedarf, dadurch schwer zu kontrollieren. Nach einem Neustart gilt: „Pending approvals and browser connections are not restored.“ ([Doku][oclaw]) |
| Goose | „`Autonomous Mode` is applied by default.“ ([Doku][goose-perm]); der Zugriff vom Handy ist „no longer available“ ([Doku][goose-mobile]) |
| Rakazo | Funktional am nächsten: Handy, Sprache, Rückfragen. Aber ein ganzes eigenes Produkt mit Postgres; ohne Docker nur auf Macs mit Apple-Chip ab macOS 26 ([Doku][rakazo]). Als Vorlage lesenswert |
| Nod | „research preview“, teilt Nutzungsdaten, „on by default“ ([README][nod]) |
| Moltis | Eine leere Erlaubnisliste erlaubt alles: „Empty allow = permit all.“ ([Doku][moltis]) |
| Heddle | Vom Zuschnitt passend, aber offene Rückfragen sind „process-local by design; a restart interrupts the waiting run“ ([Doku][heddle]) |
| Letta Code | „Letta Cloud is the default.“ ([README][letta]) |
| Pi Roam | Fernsteuerung im Browser ist fertig, aber auf Programmieren zugeschnitten und verlangt Node.js ab 26.15.1 ([package.json][roam]) |

## Warum das Vercel AI SDK

In der engsten Wahl standen das Vercel AI SDK und `pi-agent-core`. Beide liefern die Schleife, den Aufruf der Werkzeuge und frei wählbare Anbieter.

| | Vercel AI SDK (`ai` 7.1.18) | `pi-agent-core` 1.11.0 |
|---|---|---|
| Rückfrage vor einem Werkzeug | eingebaut: `toolApproval` ([Doku][ai-appr]) | selbst zu bauen über den Hook `beforeToolCall` ([README][pi-agent]) |
| Sitzungen und Speicher | selbst zu bauen | selbst zu bauen: „The package now contains only `Agent`, the agent loop, the proxy stream, and their types.“ ([Änderungsprotokoll][pi-log]) |
| Pakete insgesamt | 34, rund 25 MB, keine Installationsskripte | 81, rund 78 MB, ein Installationsskript (`protobufjs`) |
| Downloads pro Woche | 52 Millionen | 12 Millionen |
| Stabilität | etwa jedes halbe Jahr eine neue Hauptversion | Version 1.0 vom 01.10.2026, Bruch der Schnittstelle in 1.5.0 |
| AG-UI | selbst zu bauen: der [mitgelieferte Anschluss][agui-vercel] setzt `ai` 4 voraus | selbst zu bauen; [Pi App][piapp] zeigt, dass es geht |
| Lizenz | Apache-2.0 | MIT |

Zur Zählung: von npm berechnete Paketliste ohne Installation, entpackte Größe laut Registry. Beim Vercel AI SDK mit den Anbietern Mistral, Anthropic und OpenAI-kompatibel; `pi-agent-core` bringt seine Anbieter über `pi-ai` immer alle mit.

**Ausschlaggebend:** Bei gleichem Umfang ist das Vercel AI SDK weniger als halb so groß, bringt die Rückfragen mit und ist weiter verbreitet. Der größere Funktionsumfang von pi steckt nicht in `pi-agent-core`, sondern in `pi-durable`, und dort steht: „**Experimental.** The API changes without notice between releases.“ ([README][pi-durable])

**Was wir dafür in Kauf nehmen:**

- Regelmäßige Umstellungen auf neue Hauptversionen.
- Anbieter immer als Objekt übergeben, nie als Text, sonst läuft die Anfrage über Vercels Gateway ([harness.md](harness.md#voreinstellungen-die-wir-abschalten-müssen)).
- Speicher für Gespräche, Verbindung vom Handy und Mitteilungen bauen wir selbst.

### Weitere Bibliotheken

| Kandidat | Warum nicht |
|---|---|
| Mastra | `@mastra/core` enthält Code unter der Mastra Enterprise License, den der Rest des Pakets importiert. Die Weitergabe an Dritte, auch in einem mitgelieferten `node_modules`, „is governed by the Mastra Enterprise License“ ([Lizenzseite][mastra]). Dazu Telemetrie, die man abschalten muss |
| eve | Setzt auf dem Vercel AI SDK auf und kann mehr, aber: „Upgrading eve strands sessions started by the previous version“ ([Doku][eve]) |
| TanStack AI Harness | „The harness is experimental.“ ([Doku][tanstack]) |

## Warum Electron

Der Nutzer soll einen Installer öffnen und sonst nichts. Electron bringt die Laufzeit für unseren Server mit: Version 45.8.2 enthält Node.js 24.24.0 ([Versionsliste][el-rel]). Der Preis sind große Installer.

| Kandidat | Warum nicht |
|---|---|
| Tauri | Kleinere Hülle, aber unser Node.js-Server müsste als [eigenes Programm je System][tauri-side] beigelegt werden |
| Einzelne Node.js-Datei | Bei Node.js „Active development“ ([Doku][node-sea]); Fenster, Symbol in der Leiste und Updates fehlen |
| Electron Forge statt `electron-builder` | Kein Baustein für NSIS-Setup und AppImage in den [mitgelieferten Makers][forge] |

`electron-builder` läuft nur beim Bauen und wird nicht ausgeliefert. Für seine Unterpakete meldet `npm audit` am 23.12.2026 zehn offene Lücken, die sich ohne Versionswechsel nicht beheben lassen. Es verarbeitet nur unsere eigenen Dateien in der CI; vor der ersten öffentlichen Version ist das neu zu bewerten.

## Warum AG-UI

AG-UI ist ein offenes Protokoll unter MIT-Lizenz mit [Regeln für die Verträglichkeit zwischen Versionen][agui-ver]. Es trennt Oberfläche und Harness, sodass sich jede Seite einzeln wechseln lässt. Seine Grenze liegt bei den Rückfragen: Eine offene Rückfrage sperrt das Gespräch. Die Liste offener Belege läuft deshalb über die eigene HTTP-Schnittstelle ([harness.md](harness.md#ag-ui-zwischen-server-und-oberfläche)).

## Wann wir neu abwägen

Die Wahl der Bibliothek ist umkehrbar, weil Regeln, Rückfragen, Logbuch und Werkzeuge nicht von ihr abhängen. Anlässe für eine neue Abwägung:

- Der Prototyp zeigt, dass Rückfragen oder lokale Modelle mit dem Vercel AI SDK nicht sauber funktionieren.
- `pi-durable` wird stabil, und wir brauchen Abläufe, die über viele Schritte hinweg fortgesetzt werden.
- Lizenz, Telemetrie oder Zwang zu einem Cloud-Dienst ändern sich.

[el-rel]: https://releases.electronjs.org/
[tauri-side]: https://v2.tauri.app/develop/sidecar/
[node-sea]: https://nodejs.org/docs/latest-v24.x/api/single-executable-applications.html
[forge]: https://github.com/electron/forge/tree/main/packages/maker
[node-sqlite]: https://nodejs.org/docs/latest-v24.x/api/sqlite.html
[oclaw]: https://github.com/openclaw/openclaw/blob/main/docs/gateway/restart-recovery.md
[goose-perm]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/guides/managing-tools/goose-permissions.md
[goose-mobile]: https://github.com/aaif-goose/goose/blob/main/documentation/docs/experimental/remote-access/mobile-access.md
[rakazo]: https://github.com/elie222/rakazo/blob/main/docs/desktop-mac-without-docker.md
[nod]: https://github.com/n8n-io/nod/blob/main/README.md
[moltis]: https://github.com/moltis-org/moltis/blob/main/docs/src/tool-policy.md
[heddle]: https://github.com/roackb2/heddle/blob/main/docs/architecture/durable-state.md
[letta]: https://github.com/letta-ai/letta-code/blob/main/README.md
[roam]: https://github.com/earendil-works/pi/blob/main/apps/roam/package.json
[ai-appr]: https://github.com/vercel/ai/blob/main/content/docs/03-agents/06-tool-approvals.mdx
[pi-agent]: https://github.com/earendil-works/pi/blob/main/packages/agent/README.md
[pi-log]: https://github.com/earendil-works/pi/blob/main/packages/agent/CHANGELOG.md
[pi-durable]: https://github.com/earendil-works/pi/blob/main/packages/durable/README.md
[agui-vercel]: https://github.com/ag-ui-protocol/ag-ui/blob/main/integrations/vercel-ai-sdk/typescript/package.json
[agui-ver]: https://github.com/ag-ui-protocol/ag-ui/blob/main/docs/spec/1.0/basic/versioning.mdx
[piapp]: https://github.com/shengxiao20/pi-app
[mastra]: https://github.com/mastra-ai/mastra/blob/main/docs/src/content/en/docs/license.mdx
[eve]: https://github.com/vercel/eve/blob/main/docs/guides/deployment/self-hosted-operations.md
[tanstack]: https://github.com/TanStack/ai/blob/main/docs/harness/overview.md
