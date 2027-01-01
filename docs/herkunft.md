# Herkunft prüfen

Wer einem Programm seine Buchhaltung anvertraut, soll prüfen können, woher es kommt. Jede veröffentlichte Version bauen deshalb die Rechner von GitHub, mit einem [Ablauf](../.github/workflows/release.yml), den jeder lesen kann. GitHub unterschreibt dazu einen Herkunftsnachweis (*Build Attestation*). Er hält fest, aus welchem Commit und in welchem Baulauf eine Datei entstanden ist. Auf einem privaten Rechner, auch dem des Autors, lässt sich so ein Nachweis nicht ausstellen.

Prüfen lässt sich das mit der [GitHub-CLI](https://cli.github.com).

## Mac

So prüfst du die installierte Anwendung:

```sh
codesign --verify --deep --strict /Applications/Belegritter.app
gh attestation verify /Applications/Belegritter.app/Contents/MacOS/Belegritter --repo JohannesHoppe/belegritter.ai --signer-workflow JohannesHoppe/belegritter.ai/.github/workflows/release.yml
```

Der erste Befehl stellt sicher, dass keine Datei der Anwendung nach dem Signieren verändert wurde. Bleibt er stumm, ist alles in Ordnung. Der zweite prüft den Herkunftsnachweis des Programms, in dessen Signatur die Prüfsummen der übrigen Dateien verankert sind.

Schon vor dem Installieren lässt sich das geladene DMG prüfen:

```sh
gh attestation verify ~/Downloads/Belegritter.dmg --repo JohannesHoppe/belegritter.ai
```

Dieser Nachweis stammt aus dem [Ablauf](../.github/workflows/mac-release.yml), der Apples Bestätigung an das fertige DMG heftet. Den Commit, aus dem die Anwendung gebaut wurde, nennt der Nachweis des Programms.

## Windows und Linux

Diese Dateien tragen keine Signatur. Ob sie von uns kommen und unverändert sind, sagt deshalb nur der Herkunftsnachweis. Prüfe sie vor dem Installieren, in dem Ordner, in dem sie liegen. Es reicht die Zeile zu deiner Datei:

```sh
gh attestation verify Belegritter-Setup.exe --repo JohannesHoppe/belegritter.ai --signer-workflow JohannesHoppe/belegritter.ai/.github/workflows/release.yml
gh attestation verify Belegritter.deb --repo JohannesHoppe/belegritter.ai --signer-workflow JohannesHoppe/belegritter.ai/.github/workflows/release.yml
gh attestation verify Belegritter.AppImage --repo JohannesHoppe/belegritter.ai --signer-workflow JohannesHoppe/belegritter.ai/.github/workflows/release.yml
```

Lade sie nur von belegritter.ai oder von [GitHub](https://github.com/JohannesHoppe/belegritter.ai/releases).

**Was der Nachweis nicht sagt:** Er belegt die Herkunft, nicht, dass der Quellcode fehlerfrei ist.

## Selbst nachbauen

Wer sich auch auf GitHub nicht verlassen will, baut die Anwendung für den Mac auf einem Mac mit Node.js 24 aus demselben Commit nach und vergleicht sie Datei für Datei:

```sh
npm ci --ignore-scripts && npm --prefix app ci --ignore-scripts
npm run app:bauen && ./scripts/mac/package-dmg.sh dmg
node scripts/mac/compare-apps.ts /Applications/Belegritter.app dist/mac-universal/Belegritter.app
```

Die Signatur bleibt beim Vergleich außen vor, denn sie kann nur ausstellen, wer das Zertifikat hat. Die Kennung für die Anmeldung bei Google (`google.json`) kommt erst beim Veröffentlichen dazu, der Vergleich zeigt ihren Inhalt gesondert an. Am 24.12.2026 war ein Probebau von GitHub in allen 3110 Dateien gleich mit einem Bau auf einem anderen Mac. Das ist unser Ziel für jede Version, aber keine Zusage: Eine andere Version von macOS oder Node.js kann Unterschiede ergeben.
