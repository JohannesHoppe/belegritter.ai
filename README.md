# belegritter.ai

**Der große Held der kleinen Unternehmer.**  
Dein Rechner, deine Burg.

Du versinkst im Zettelchaos und hast keine Lust mehr, Knöpfe zu drücken? Der Belegritter ist dein AI-Harness für Lexware Office (lexoffice). Er bucht Belege nach Regeln in deinen Worten, ordnet Zahlungen zu, erkennt Ausreißer und fragt im Zweifel nach.

Mission und Arbeitsregeln: [CLAUDE.md](CLAUDE.md). Dokumentation: [docs/](docs/README.md).

Status: Die Desktop-Anwendung liest, fragt und bucht. Erprobt ist sie bisher nur in einem Testkonto. Zum Herunterladen gibt es noch nichts. Wird öffentlich entwickelt.

## Ausprobieren

Der Übungsbetrieb zeigt den Belegritter an einer erfundenen Buchhaltung, ohne Schlüssel, Lexware-Konto und KI. Bis es Installer gibt, startet er aus dem Quellcode mit Node.js 24:

```sh
npm ci --ignore-scripts && npm --prefix app ci --ignore-scripts
npm run app:bauen
npm run app
```

Öffne die angezeigte Adresse und wähle *Übungsbetrieb öffnen*. Zum Verknüpfen von Zahlungen braucht es Google Chrome oder Microsoft Edge.

Der Belegritter ist ein unabhängiges Projekt und steht in keiner Verbindung zu Lexware bzw. der Haufe Group.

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

**Was der Nachweis nicht sagt:** Er belegt die Herkunft, nicht, dass der Quellcode fehlerfrei ist.

### Selbst nachbauen

Wer sich auch auf GitHub nicht verlassen will, baut die Anwendung auf einem Mac mit Node.js 24 aus demselben Commit nach und vergleicht sie Datei für Datei:

```sh
npm ci --ignore-scripts && npm --prefix app ci --ignore-scripts
npm run app:bauen && ./scripts/mac/package-dmg.sh dmg
node scripts/mac/compare-apps.ts /Applications/Belegritter.app dist/mac-universal/Belegritter.app
```

Die Signatur bleibt beim Vergleich außen vor, denn sie kann nur ausstellen, wer das Zertifikat hat. Am 24.12.2026 war ein Probebau von GitHub in allen 3110 Dateien gleich mit einem Bau auf einem anderen Mac. Das ist unser Ziel für jede Version, aber keine Zusage: Eine andere Version von macOS oder Node.js kann Unterschiede ergeben.

## Lizenz und Beiträge

Der Belegritter steht unter der [GNU Affero General Public License v3.0 oder später](LICENSE). Name, Logo und die gezeichneten Figuren ([docs/figuren.md](docs/figuren.md)) sind nicht mitlizenziert. Beiträge sind willkommen; vor dem ersten Merge unterschreibt jeder Beitragende einmal das Contributor License Agreement in [CONTRIBUTING.md](CONTRIBUTING.md).
