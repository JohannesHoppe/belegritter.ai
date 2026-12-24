# Eine Version veröffentlichen

Stand: 2026-12-24. Veröffentlicht wird bisher nur für macOS. Für Windows und Linux baut die CI bei jeder Änderung `Belegritter-Setup.exe` und `Belegritter.AppImage`, startet die verpackte Anwendung und hebt beide Dateien sieben Tage auf. Sie sind nicht signiert und nur zum Testen da.

## Eine neue Version

Auf einem sauberen `main`, dessen Prüfungen auf GitHub grün sind:

```sh
npm version 0.1.0 -m "Version %s"
git push --follow-tags
```

Den Rest erledigen zwei Abläufe:

1. **`release.yml`** wartet, bis die Prüfungen des Commits grün sind, baut die Anwendung, signiert sie, packt das DMG, reicht es bei Apple ein und legt die Version auf GitHub an. Auf Apple wartet dieser Lauf nicht.
2. **`mac-release.yml`** fragt Apple danach und alle 30 Minuten. Ist die Prüfung bestanden, heftet er die Bestätigung an das DMG, prüft es wie ein fremder Mac und hängt es an die Version. Erst dann gilt sie als die neueste, damit der Link zum Herunterladen nie ins Leere führt.

**Kein Mac frei?** GitHub hat oft zu wenige Macs und bricht einen Bau ab, der 15 Minuten lang keinen bekommt. `release-rerun.yml` startet ihn dann selbst neu, bis zu 50-mal innerhalb von drei Tagen. Endet ein Bau aus einem anderen Grund, bleibt er rot und will angesehen werden.

Ein veröffentlichter Tag wird nie verschoben oder neu gebaut. Stimmt etwas nicht, kommt eine neue Version.

**Probelauf:** `gh workflow run release.yml` baut `main`, ohne etwas zu veröffentlichen. Ohne Zugangsdaten entsteht ein DMG zum Testen, das nur mit einem Umweg startet.

`gh workflow run notary-status.yml` zeigt, was Apple mit den eingereichten Dateien macht.

## Zugangsdaten

Sie liegen in der geschützten Umgebung `release` auf GitHub. Nur `main` und Versions-Tags bekommen sie, Pull Requests nie. Jeder Job, der diese Umgebung nutzt, wartet, bis Johannes ihn auf GitHub freigibt, auch ein Probebau und ein Neustart. Admins können die Freigabe nicht überspringen. Vor der Freigabe gehören die Änderungen seit der letzten Version durchgesehen, auch die an den Workflows.

| Name | Inhalt |
|---|---|
| `MACOS_CERT_P12`, `MACOS_CERT_PASSWORD` | Zertifikat *Developer ID Application* mit privatem Schlüssel und sein Kennwort |
| `NOTARY_KEY_P8`, `NOTARY_KEY_ID`, `NOTARY_ISSUER_ID` | API-Schlüssel für die Prüfung durch Apple |

Dieses Skript prüft die Dateien und den Zugang bei Apple und lädt erst dann alles hoch:

```sh
scripts/mac/set-signing-secrets.sh DEVELOPER_ID.p12 AuthKey_XXXXXXXXXX.p8 ISSUER_ID
```

Läuft das Zertifikat ab, starten schon signierte Versionen weiter. Für neue braucht es ein neues Zertifikat und einen weiteren Aufruf des Skripts.
