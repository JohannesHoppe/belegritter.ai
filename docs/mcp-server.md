# MCP-Server für Lexware Office

Stand: 2026-12-08. Jede Aussage mit Link auf die Quelle, alle Links am 2026-12-08 gegen den Originaltext geprüft. Nichts davon ist installiert; vor einer Installation gilt die globale Regel: Paket prüfen, Johannes fragen, feste Version.

## Offizieller Server von Lexware

Quelle für den ganzen Abschnitt: [Lexware Office MCP][mcp].

- Server-Adresse `https://mcp.lexware.de/mcp`, „Offiziell von Lexware betrieben“.
- Anmeldung: „Du meldest dich über die gewohnte Lexware-Anmeldung an (OAuth). Dein Passwort sieht die KI nie, einen API-Key brauchst du nicht.“ Im KI-Assistenten trägt man „Client-ID und Client Secret aus der Anleitung“ ein.
- „Der MCP ist in der Version XL enthalten.“
- Umfang: „Der Lexware Office MCP bildet den Umfang der Public API ab, zum Lesen und zum Schreiben.“ Damit hat er dieselben Lücken wie die API, insbesondere keine Kontoumsätze (siehe [lexware-public-api.md](lexware-public-api.md#was-die-api-nicht-kann)).
- Rechnungen und andere wichtige Belege legt er als Entwurf an, „wenn du nicht aktiv einen finalisierten Beleg anforderst“.
- Dateien lädt er nicht hoch: „Die Belegdatei lädst du selbst über den Link hoch, den er dir gibt.“
- „Jede GoBD-relevante Aktion deines Assistenten wird protokolliert.“ „Trennst du die Verbindung in Lexware Office, ist der Zugriff sofort beendet.“
- Nur lesend nutzen: „Beim Verbinden bestätigst du einmal den vollen Funktionsumfang. In deinem KI-Assistenten schaltest du danach einzelne Werkzeuge ab“.
- „Aktuell sind Claude und ChatGPT verfügbar.“

Für Belegritter interessant als schneller Weg für Fragen im Chat. Für einen eigenen, regelbasierten Ablauf mit Datei-Upload brauchen wir die Public API direkt.

## Community-Server (GitHub, Auswahl)

Sterne, letzter Push und Lizenz per `gh api repos/<repo>` am 2026-12-08 abgerufen. Merkmale stehen im README des jeweiligen Repos bzw. in dessen Kurzbeschreibung. In keinem dieser READMEs ist ein Zugriff auf Bankumsätze beschrieben.

| Repository | Sterne | Letzter Push | Lizenz | Merkmale |
|---|---|---|---|---|
| [JannikWempe/mcp-lexware-office](https://github.com/JannikWempe/mcp-lexware-office) | 78 | 2026-11-06 | MIT | Zwei Tools: „`search` to explore a curated Lexware API catalog and `execute`“; „Read-only by default“; Trockenlauf mit `dryRun: true`; Protokoll jedes HTTP-Aufrufs; Datei-Upload nur aus Verzeichnissen in `LEXWARE_OFFICE_UPLOAD_DIRS` |
| [marselsel/Lexware-MCP-Server](https://github.com/marselsel/Lexware-MCP-Server) | 46 | 2026-12-02 | MIT | „Self-hostable MCP server with OAuth 2.1“; „62 tools across three tiers“; `LEXWARE_READ_ONLY=true`; optional `upload-file-from-url` für Share-Links |
| [lazyants/lexware-mcp-server](https://github.com/lazyants/lexware-mcp-server) | 9 | 2026-12-07 | nicht als Standardlizenz erkannt | `LEXWARE_READ_ONLY=true`; mehrere Einstiegspunkte, um weniger Tools zu laden |
| [benethos-hub/lexware-office-mcp](https://github.com/benethos-hub/lexware-office-mcp) | 5 | 2026-12-08 | MIT | „runs over stdio or HTTP“ |
| [corvek-solutions/lexware-office-skills](https://github.com/corvek-solutions/lexware-office-skills) | 2 | 2026-11-27 | MIT | Agent Skills statt MCP, „Entwurf zuerst“ |
| [OEM-Mrks/lxw-cli](https://github.com/OEM-Mrks/lxw-cli) | 0 | 2026-11-13 | MIT | „Inoffizielles CLI/TUI/MCP-Tool für die Lexware Office API“ |

Weitere Treffer der GitHub-Suche mit 0 bis 1 Stern (u. a. NikoMix/mcp-lexoffice, PoJo93/mcp-lexoffice, dmesh-io/lexoffice-mcp, makririch/buchpilot-mcp, lepatrick/lexware-mcp-community) haben wir nicht angesehen. Außerdem gibt es Angebote bei Zapier (https://zapier.com/mcp/lexware-office) und einen Connector für Microsoft Power Platform (https://learn.microsoft.com/en-us/connectors/lexoffice); deren Inhalt haben wir nicht geprüft.

Ideen zum Übernehmen, unabhängig davon, ob wir einen dieser Server nutzen: standardmäßig nur lesend, Trockenlauf vor jedem Schreiben, Protokoll jedes Aufrufs, gestufte Rechte.

[mcp]: https://www.lexware.de/funktionen/lexware-mcp/
