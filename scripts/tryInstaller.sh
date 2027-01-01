#!/usr/bin/env bash
# Installiert das gebaute Paket wie ein Nutzer, startet die Anwendung und nennt den folgenden Schritten ihren Ort. Mit "remove" entfernt es sie wieder.
# Nur für die Rechner von GitHub, die danach verschwinden: bash scripts/tryInstaller.sh install|remove
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "Nur auf GitHub: Das ändert das System." >&2; exit 1; }

if [ "$RUNNER_OS" = Linux ]; then
  program=/opt/Belegritter/belegritter
  install=(sudo apt-get install -y ./dist/Belegritter.deb)
  start=(xvfb-run -a belegritter)
  remove=(sudo apt-get remove -y belegritter)
else
  # Hierhin installiert der Assistent ohne Administratorrechte.
  program="$(cygpath "$LOCALAPPDATA")/Programs/Belegritter/Belegritter.exe"
  # Mit /S laufen beide Assistenten ohne Fragen. Ohne die Variable machte die Bash daraus einen Pfad.
  export MSYS_NO_PATHCONV=1
  install=(./dist/Belegritter-Setup.exe /S)
  start=("$program")
  remove=("$(dirname "$program")/Uninstall Belegritter.exe" /S)
fi

case "${1:-}" in
  install)
    "${install[@]}"
    [ -f "$program" ] || { echo "::error::Nach der Installation fehlt $program"; exit 1; }
    # 124 heißt, die Anwendung lief, bis die Zeit um war. Auch ein Ende ohne Fehler wäre zu früh.
    code=0; timeout 20 "${start[@]}" || code=$?
    [ "$code" = 124 ] || { echo "::error::Die installierte Anwendung hat sich beendet, Code $code"; exit 1; }
    if [ "$RUNNER_OS" = Linux ]; then
      # Das Paket erlaubt der Anwendung die Abschottung, die Ubuntu anderen Programmen verbietet. Die Tests danach starten eine Kopie an einem anderen Ort, für die das nicht gilt.
      sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
      echo "BELEGRITTER_PROGRAMM=$program" >> "$GITHUB_ENV"
    else
      # Prozesse, die die Zeitgrenze überlebt haben, hielten sonst Dateien fest.
      taskkill /F /T /IM Belegritter.exe || echo "Die Anwendung ist schon beendet."
      echo "BELEGRITTER_PROGRAMM=$(cygpath -w "$program")" >> "$GITHUB_ENV"
    fi
    ;;
  remove)
    "${remove[@]}"
    # Unter Windows arbeitet der Assistent in einem eigenen Prozess weiter.
    for _ in $(seq 60); do [ -e "$program" ] || exit 0; sleep 1; done
    echo "::error::Nach dem Entfernen liegt $program noch da"; exit 1
    ;;
  *) echo "Aufruf: tryInstaller.sh install|remove" >&2; exit 1 ;;
esac
