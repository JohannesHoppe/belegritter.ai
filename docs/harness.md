# Harness: Bibliothek, Voreinstellungen, lokale Modelle

Stand: 2026-12-17. Alle Zitate an diesem Tag im Originaltext gefunden (GitHub-Dateien per `gh api`, Webseiten per Abruf), Lizenzen über die GitHub-Lizenzerkennung bzw. die Lizenzdatei.

Ein Harness ist alles an einem Agenten außer dem Modell: Werkzeuge, Schleife, Kontext-Management, Rechte und Freigaben. Dieses Dokument hält fest, auf welcher Grundlage lex-harness seinen Harness baut und welche Voreinstellungen fertiger Bausteine dabei abzuschalten sind. Die Anforderungen kommen aus [architektur.md](architektur.md): Anbieter frei wählbar (lokal oder Cloud mit eigenem Schlüssel), alles läuft beim Nutzer, Schreiben nur nach Freigabe, keine Verbindungen, die der Nutzer nicht kennt, offene Lizenz.

## Entscheidung

**Ein dünner eigener Harness auf einer Bibliothek, die die Anbieter vereinheitlicht.** Kandidaten sind das Vercel AI SDK und pi; welcher es wird, entscheidet ein kleiner Prototyp (siehe offene Fragen).

Begründung (eigener Schluss aus den Tabellen unten): Die fertigen Harnesses sind für Coding gebaut. Die Teile, auf die es lex-harness ankommt (Freigaben vor jedem Schreiben, enge fachliche Werkzeuge, Protokoll), müssten wir dort ohnehin selbst bauen oder umbauen. Anthropic rät in [Building Effective Agents][bea] (19.12.2024) zum selben Weg: „We suggest that developers start by using LLM APIs directly: many patterns can be implemented in a few lines of code. If you do use a framework, ensure you understand the underlying code.“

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

## Voreinstellungen, die wir abschalten müssen

| Baustein | Voreinstellung | Abschalten |
|---|---|---|
| Vercel AI SDK | „By default, the AI SDK uses the Vercel AI Gateway“ ([README][ai]) | Anbieter immer als Instanz übergeben (`anthropic('…')`, `createOpenAICompatible(…)`), nie als Text |
| Mastra | Sendet an PostHog (`POSTHOG_HOST = 'https://us.posthog.com'`), solange `MASTRA_TELEMETRY_DISABLED` nicht gesetzt ist ([Quellcode][mastra-ph]) | `MASTRA_TELEMETRY_DISABLED` setzen |
| OpenAI Agents SDK | „Tracing is enabled by default in server runtimes (Node.js, Deno, Bun).“ ([Doku][oai-trace]) | „`OPENAI_AGENTS_DISABLE_TRACING=1`“ (ebd.) |
| Ollama | „Run cloud models from the Ollama app, CLI, local API, or official libraries.“ ([Doku][ollama-cloud]) | `OLLAMA_NO_CLOUD=1` ([FAQ][ollama-faq]) |
| pi | „At runtime, Pi still overlays newer catalog data from pi.dev as usual.“ ([README][pi]) | `models.refresh({ allowNetwork: false })` stellt gespeicherte Kataloge „without network access“ wieder her ([pi-ai-README][pi-ai]); ob eine eingebettete Nutzung ohne diesen Aufruf das Netz anspricht, ist offen |

## Lokale Modelle

Laufzeit mit OpenAI-kompatibler Schnittstelle, angesprochen über `@ai-sdk/openai-compatible` bzw. die pi-Anbieter:

| Laufzeit | Lizenz | Standardport | Für uns relevant |
|---|---|---|---|
| llama.cpp `llama-server` | MIT | „default: 9931“ ([README][llama]) | Werkzeug-Aufrufe „supported with the `--jinja` flag“, laut Parametertabelle ist `--jinja` „default: enabled“; Bilder über `--mmproj` (ebd.). Lizenz erlaubt das Mitliefern. |
| Ollama | MIT | „Ollama binds 127.0.0.1 port 11434 by default.“ ([FAQ][ollama-faq]) | Cloud-Funktion abschalten (oben). |
| LM Studio | proprietär | 1234 laut [Doku][lms-api] | Die [Nutzungsbedingungen][lms-terms] untersagen u. a. „sublicense, distribute, sell“. Ein vorhandenes LM Studio ansprechen geht, mitliefern nicht. |

Welches Modell Belege gut genug zuordnet, zeigen nur eigene Tests mit erfundenen Testbelegen.

## Texterkennung lokal

Texterkennung läuft immer auf dem Rechner des Nutzers ([datenschutz.md](datenschutz.md#weg-eines-belegs)). Stand der Tabelle: 2026-12-23, Lizenzen über die GitHub-Lizenzerkennung.

| Kandidat | Lizenz | Für uns relevant |
|---|---|---|
| [Tesseract][tess] | Apache-2.0 | „more than 100 languages“; klassische Texterkennung ohne Sprachmodell; darf mitgeliefert werden |
| [PaddleOCR][paddle] | Apache-2.0 | Ein Modell für 50 Sprachen, darunter „46 Latin-script languages“; zusätzlich `PaddleOCR-VL-1.8 (0.9B)`, das PDFs und Bilder in Markdown oder JSON umwandelt |
| [GLM-OCR][glm] | Apache-2.0 | „only 0.9B parameters“, läuft über vLLM, SGLang und Ollama. **Vorsicht:** Das README empfiehlt zum Einstieg die Cloud-Schnittstelle des Herstellers („Recommended for Quick Start“); für uns nur selbst betrieben |
| Apple Vision | Teil von macOS | „all of Vision’s processing happens on the user’s device“ ([Doku][vision]); nur auf dem Mac |
| Windows AI Text Recognition | Teil von Windows | „run exclusively on devices with a neural processing unit (NPU)“ ([Doku][winai]), also nicht auf jedem Rechner |

Die Anwendung soll auf allen drei Betriebssystemen gleich arbeiten; das spricht für einen mitgelieferten Kandidaten statt der Bordmittel. Die Entscheidung fällt nach einem Vergleich an erfundenen Belegen: Trefferquote bei Betrag, Datum und Lieferant, Größe, Tempo auf einem gewöhnlichen Rechner.

## Offene Fragen

1. **pi oder Vercel AI SDK?** Ein Prototyp mit denselben zwei Werkzeugen (Beleg lesen, Beleg buchen mit Freigabe) auf beiden Bibliotheken, gegen ein lokales Modell und einen Cloud-Anbieter. Kriterien: Aufwand für Freigaben, Lieferkette, ausgehende Verbindungen im Betrieb. Braucht Johannes' Zustimmung zur Installation der Pakete.
2. **Spricht `pi-ai` eingebettet von selbst pi.dev an?** Im Prototyp die ausgehenden Verbindungen beobachten.
3. **Protokoll:** wo es entsteht (eigener Lexware-Client, durch den jeder Werkzeug-Aufruf läuft, oder Hooks der Bibliothek) und in welchem Format.
4. **Lokales Modell:** welche offenen Modelle Zuordnung und Werkzeug-Aufrufe zuverlässig genug beherrschen; Test mit erfundenen Belegen.
5. **Texterkennung:** welcher lokale Kandidat; braucht Johannes' Zustimmung zur Installation.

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
[tess]: https://github.com/tesseract-ocr/tesseract
[paddle]: https://github.com/PaddlePaddle/PaddleOCR
[glm]: https://github.com/zai-org/GLM-OCR
[vision]: https://developer.apple.com/documentation/vision/recognizing-text-in-images
[winai]: https://learn.microsoft.com/en-us/windows/ai/apis/text-recognition
