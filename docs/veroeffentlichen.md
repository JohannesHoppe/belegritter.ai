# Eine Version veröffentlichen

Stand: 2027-01-01. Eine Version enthält `Belegritter.dmg`, `Belegritter-Setup.exe`, `Belegritter.deb` und `Belegritter.AppImage`. Die Namen bleiben bei jeder Version gleich, damit die Links der Seite zum Herunterladen (belegritter.ai/download.html) immer zur neuesten führen. Signiert und von Apple geprüft ist das DMG. Die Dateien für Windows und Linux tragen keine Signatur; Windows fragt deshalb vor dem ersten Start nach.

Die Bilder für die Installation, also das Fenster auf dem Mac, das Seitenbild des Assistenten und das Symbol für Windows, zeichnet `npm run installer:bilder` aus [`desktop/installer/bilder.html`](../desktop/installer/bilder.html) und dem Programmsymbol.

## Eine neue Version

1. `npm version 0.1.0 --no-git-tag-version` setzt die Nummer. Was die Version bringt, steht in `docs/versionen/v0.1.0.md`; dieser Text erscheint auf GitHub. Beides kommt zusammen auf `main`.
2. Probelauf mit Signatur (siehe unten), solange noch nichts öffentlich ist.
3. Sind die Prüfungen des Commits auf `main` grün, bekommt genau er den Tag:

```sh
git tag -a v0.1.0 -m "Version 0.1.0"
git push origin v0.1.0
```

**Sicherheitsupdate:** Steht dieses Wort im Text der Version, zeigt der Belegritter bei allen älteren Versionen ein Band über jeder Seite. Sonst steht nur ein Knopf unter der Navigation (`src/server/newVersion.ts`).

Den Rest erledigen zwei Abläufe:

1. **`release.yml`** wartet, bis die Prüfungen des Commits grün sind, testet, baut dann das DMG ohne jeden Schlüssel und bucht in der fertigen Anwendung einen Beleg im Übungsbetrieb. Daneben baut und startet er die Fassungen für Windows und Linux. Danach wartet er auf die **eine Freigabe** durch Johannes. Erst dann signiert er die Anwendung in genau diesem DMG, reicht es bei Apple ein, wartet bis zu 30 Minuten auf die Antwort und legt die Version mit den Dateien für Windows und Linux auf GitHub an. Lehnt Apple ab, endet er rot und es gibt keine Version.
2. **`mac-release.yml`** sieht danach und alle 30 Minuten nach, ob Apples Bestätigung da ist. Er heftet sie an das DMG, prüft es wie ein fremder Mac, prüft, ob Electron darin mit den Rechten der Signatur startet, und hängt das DMG an die Version. Dafür braucht er weder Schlüssel noch Freigabe. Erst dann gilt die Version als die neueste, damit der Link zum Herunterladen nie ins Leere führt. Kommt sieben Tage lang keine Bestätigung, gibt er auf.

**Kein Mac frei?** GitHub hat oft zu wenige Macs und bricht einen Bau ab, der 15 Minuten lang keinen bekommt. `release-rerun.yml` startet ihn dann selbst neu, auch den Vergleichsbau und die Tests auf dem iPhone, bis zu 50-mal innerhalb von drei Tagen. Endet ein Bau aus einem anderen Grund, bleibt er rot und will angesehen werden.

Ein veröffentlichter Tag wird nie verschoben oder neu gebaut, und eine veröffentlichte Datei wird nie ersetzt. Läuft ein Auftrag noch einmal, ergänzt er nur, was fehlt. Stimmt etwas nicht, kommt eine neue Version mit neuer Nummer.

**Probelauf:** `gh workflow run release.yml` baut `main`, ohne etwas zu veröffentlichen und ohne Freigabe. Das DMG startet auf anderen Macs nur mit einem Umweg. Mit `-f signed=true` wird es nach der Freigabe auch signiert und von Apple geprüft.

**Nachbau:** `reproducible.yml` baut die Anwendung auf zwei Macs mit verschiedenen macOS-Versionen und vergleicht sie Datei für Datei, sobald sich etwas am Bau ändert. Mit `gh workflow run reproducible.yml -f tag=v0.1.0` vergleicht er auch die veröffentlichte Version mit einem Nachbau.

`gh workflow run notary-status.yml` zeigt nach einer Freigabe, was Apple mit den eingereichten Dateien macht.

## Wenn eine Version fehlerhaft ist

Ein Fehler wird immer mit einer neuen Version behoben, nie mit der Rückkehr zu einer älteren. Eine ältere Fassung öffnet Daten nicht, die eine neuere umgebaut hat: Sie könnte darin etwas falsch verstehen und danach falsch buchen. Stattdessen bittet sie, die neueste Fassung zu laden. Ein Umbau der Datenbank, der ausgeliefert ist, wird deshalb auch nicht zurückgenommen oder geändert, sondern nur durch einen weiteren am Ende der Liste ergänzt (`src/storage/database.ts`).

## Zugangsdaten

Sie liegen in der geschützten Umgebung `release` auf GitHub. Nur `main` und Versions-Tags bekommen sie, Pull Requests nie. Nur das Signieren und die Statusabfrage bei Apple nutzen diese Umgebung, und beide warten, bis Johannes sie auf GitHub freigibt, auch nach einem Neustart. Neben dem Zertifikat laufen weder Pakete noch die Anwendung selbst. `test/workflows.test.ts` hält das fest. Admins können die Freigabe nicht überspringen. Vor der Freigabe gehören die Änderungen seit der letzten Version durchgesehen, auch die an den Workflows.

| Name | Inhalt |
|---|---|
| `MACOS_CERT_P12`, `MACOS_CERT_PASSWORD` | Zertifikat *Developer ID Application* mit privatem Schlüssel und sein Kennwort |
| `NOTARY_KEY_P8`, `NOTARY_KEY_ID`, `NOTARY_ISSUER_ID` | API-Schlüssel für die Prüfung durch Apple |

Dieses Skript prüft die Dateien und den Zugang bei Apple und lädt erst dann alles hoch:

```sh
scripts/mac/set-signing-secrets.sh DEVELOPER_ID.p12 AuthKey_XXXXXXXXXX.p8 ISSUER_ID
```

Läuft das Zertifikat ab, starten schon signierte Versionen weiter. Für neue braucht es ein neues Zertifikat und einen weiteren Aufruf des Skripts.
