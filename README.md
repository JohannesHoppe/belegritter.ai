# Belegritter.ai

**Der große Held der kleinen Unternehmer.**  
Dein Rechner, deine Burg.

Eigener Agenten-Harness für die Buchhaltung in Lexware Office: Belege und Kontoumsätze nach explizit formulierten Regeln verarbeiten, Ausreißer erkennen, nachfragen statt raten.

Mission und Arbeitsregeln: [CLAUDE.md](CLAUDE.md). Wissensstand: [docs/](docs/README.md).

Status: Die Desktop-Anwendung liest, fragt und bucht in einem Testkonto. Zum Herunterladen gibt es noch nichts. Wird öffentlich entwickelt.

Belegritter ist ein unabhängiges Projekt und steht in keiner Verbindung zu Lexware bzw. der Haufe Group.

## Nachprüfbar gebaut

Wer einem Programm seine Buchhaltung anvertraut, soll prüfen können, dass es wirklich aus diesem Quellcode stammt. Dafür gibt es bei jeder veröffentlichten Version zwei Wege.

**1. GitHub bestätigt die Herkunft.** Das DMG entsteht auf den Rechnern von GitHub ([release.yml](.github/workflows/release.yml)) aus einem Commit, den jeder lesen kann. GitHub unterschreibt dazu eine Bestätigung, die Datei, Commit und Baulauf verbindet. Für eine Datei, die dieser Ablauf nicht gebaut hat, kann sie niemand ausstellen, auch der Autor nicht. So prüfst du sie mit der [GitHub-CLI](https://cli.github.com):

```sh
gh attestation verify ~/Downloads/Belegritter.dmg --repo JohannesHoppe/belegritter.ai
```

**2. Du baust die Anwendung selbst nach.** Aus demselben Quellcode entstehen dieselben Dateien. Hol dir auf einem Mac mit Node.js 24 den Stand der Version, die du installiert hast, bau sie und vergleiche:

```sh
npm ci --ignore-scripts && npm --prefix app ci --ignore-scripts
npm run app:bauen && npm run installer -- --mac -c.mac.identity=- -c.mac.hardenedRuntime=false
node scripts/mac/compare-apps.ts /Applications/Belegritter.app dist/mac-universal/Belegritter.app
```

Verglichen wird jede Datei der Anwendung. Außen vor bleibt nur die Signatur, denn die kann nur ausstellen, wer das Zertifikat hat. Das DMG als Ganzes ist deshalb nicht bitgleich, sein Inhalt schon.

## Lizenz und Beiträge

Belegritter steht unter der [GNU Affero General Public License v3.0 oder später](LICENSE). Name, Logo und die gezeichneten Figuren ([docs/figuren.md](docs/figuren.md)) sind nicht mitlizenziert. Beiträge sind willkommen; vor dem ersten Merge unterschreibt jeder Beitragende einmal das Contributor License Agreement in [CONTRIBUTING.md](CONTRIBUTING.md).
