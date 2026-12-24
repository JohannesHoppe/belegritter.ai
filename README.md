# Belegritter.ai

**Der große Held der kleinen Unternehmer.**  
Dein Rechner, deine Burg.

Eigener Agenten-Harness für die Buchhaltung in Lexware Office: Belege und Kontoumsätze nach explizit formulierten Regeln verarbeiten, Ausreißer erkennen, nachfragen statt raten.

Mission und Arbeitsregeln: [CLAUDE.md](CLAUDE.md). Wissensstand: [docs/](docs/README.md).

Status: Die Desktop-Anwendung liest, fragt und bucht in einem Testkonto. Zum Herunterladen gibt es noch nichts. Wird öffentlich entwickelt.

Belegritter ist ein unabhängiges Projekt und steht in keiner Verbindung zu Lexware bzw. der Haufe Group.

## Nachweislich aus diesem Quellcode

Wer einem Programm seine Buchhaltung anvertraut, soll prüfen können, woher es kommt. Jede veröffentlichte Version für den Mac bauen deshalb die Rechner von GitHub, mit einem [Ablauf](.github/workflows/release.yml), den jeder lesen kann. GitHub unterschreibt dazu einen Herkunftsnachweis (*Build Attestation*). Er hält fest, aus welchem Commit und in welchem Baulauf eine Datei entstanden ist. Auf einem privaten Rechner, auch dem des Autors, lässt sich so ein Nachweis nicht ausstellen.

So prüfst du die installierte Anwendung mit der [GitHub-CLI](https://cli.github.com):

```sh
codesign --verify --deep --strict /Applications/Belegritter.app
gh attestation verify /Applications/Belegritter.app/Contents/MacOS/Belegritter --repo JohannesHoppe/belegritter.ai --signer-workflow JohannesHoppe/belegritter.ai/.github/workflows/release.yml
```

Der erste Befehl stellt sicher, dass keine Datei der Anwendung nach dem Signieren verändert wurde. Bleibt er stumm, ist alles in Ordnung. Der zweite prüft den Herkunftsnachweis des Programms, in dessen Signatur die Prüfsummen der übrigen Dateien verankert sind.

Schon vor dem Installieren lässt sich das geladene DMG prüfen:

```sh
gh attestation verify ~/Downloads/Belegritter.dmg --repo JohannesHoppe/belegritter.ai
```

Dieser Nachweis stammt aus dem [Ablauf](.github/workflows/mac-release.yml), der Apples Bestätigung an das fertige DMG heftet. Den Commit, aus dem die Anwendung gebaut wurde, nennt der Nachweis des Programms.

**Was der Nachweis nicht sagt:** Er belegt die Herkunft, nicht, dass der Quellcode fehlerfrei ist. Er bedeutet auch nicht, dass ein eigener Bau bitgleich ausfällt. Wer selbst baut, kann beide Anwendungen mit [`compare-apps.ts`](scripts/mac/compare-apps.ts) Datei für Datei vergleichen.

## Lizenz und Beiträge

Belegritter steht unter der [GNU Affero General Public License v3.0 oder später](LICENSE). Name, Logo und die gezeichneten Figuren ([docs/figuren.md](docs/figuren.md)) sind nicht mitlizenziert. Beiträge sind willkommen; vor dem ersten Merge unterschreibt jeder Beitragende einmal das Contributor License Agreement in [CONTRIBUTING.md](CONTRIBUTING.md).
