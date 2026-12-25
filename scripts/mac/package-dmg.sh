#!/bin/bash
# Builds Belegritter.app, packs it into a DMG to drag into Applications, and signs it.
# Building needs no secret. Signing takes the finished DMG and runs neither the
# app nor any package, so no foreign code runs next to the certificate:
#
#   package-dmg.sh dmg      Build dist/Belegritter.dmg, signed ad hoc.
#   package-dmg.sh sign     Sign the app inside dist/Belegritter.dmg and the DMG
#                           -> dist/signed/. With TAG, the app must be that version.
#   package-dmg.sh submit   Submit dist/signed/ to Apple (Apple checks the app inside
#                           as well) and wait for the answer. Exits 1 if Apple rejects
#                           it, 0 if it accepts it or is still checking. dist/signed/
#                           then also holds the submission's ID and time.
#   package-dmg.sh finish   With dist/signed/, without any key: staple Apple's ticket
#                           -> dist/Belegritter.dmg, and check that the app inside is
#                           Belegritter, signed by the team, starts and, with TAG,
#                           is of that version. That there is no ticket (yet) looks
#                           the same for a DMG still being checked and a rejected
#                           one, so after TICKET_DAYS it counts as rejected
#                           (notary-status.yml shows Apple's answer). Writes
#                           result=accepted|pending|invalid to $GITHUB_OUTPUT.
#                           Exits 0 on accepted/pending, 1 on invalid.
#   package-dmg.sh history  List all submissions at Apple with their status.
#
# Environment:
#   MACOS_SIGN_IDENTITY  "Developer ID Application: ..." (sign), "-" to try it ad hoc
#   MACOS_TEAM_ID        expected team ID of the signatures (finish)
#   TAG                  the release's tag v<x.y.z>, empty for a build without one
#   NOTARY_KEY           path to the API key (.p8); NOTARY_KEY_ID, NOTARY_ISSUER (submit, history)
#   NOTARY_WAIT_MINUTES  how long submit and finish wait for Apple (default 0: ask once)
set -euo pipefail
cd "$(dirname "$0")/../.."

NAME="Belegritter"
BUNDLE_ID="art.haushoppe.belegritter"
APP="dist/mac-universal/$NAME.app"
DMG="dist/$NAME.dmg"
SIGNED="dist/signed"
SIGNED_DMG="$SIGNED/$NAME.dmg"
NOTARY_ID="$SIGNED/notary-id.txt"
SUBMITTED_AT="$SIGNED/submitted-at.txt"
ENTITLEMENTS="desktop/resources/entitlements.plist"
TICKET_DAYS=7

output() { if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "$1" >> "$GITHUB_OUTPUT"; fi; }

check_notary_env() {
  : "${NOTARY_KEY:?NOTARY_KEY missing}"
  # Strip blanks/newlines from pasted values
  NOTARY_KEY_ID=$(printf '%s' "${NOTARY_KEY_ID:-}" | tr -d '[:space:]')
  NOTARY_ISSUER=$(printf '%s' "${NOTARY_ISSUER:-}" | tr -d '[:space:]')
  if ! [[ "$NOTARY_KEY_ID" =~ ^[A-Z0-9]{10}$ ]]; then
    echo "NOTARY_KEY_ID is not a key ID (10 characters, as in the file name AuthKey_XXXXXXXXXX.p8)" >&2
    exit 1
  fi
  if ! [[ "$NOTARY_ISSUER" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]]; then
    echo "NOTARY_ISSUER_ID is not an issuer ID (form xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx," >&2
    echo "shown at the top of the Team Keys page in App Store Connect)" >&2
    exit 1
  fi
}

nt() { xcrun notarytool "$@" --key "$NOTARY_KEY" --key-id "$NOTARY_KEY_ID" --issuer "$NOTARY_ISSUER"; }

# Poll until Accepted/Invalid or the wait time is up. Network hiccups count as
# "?" and polling goes on; Apple refusing the key (revoked, a changed issuer,
# an agreement to accept) counts as "Unauthorized", which no later run fixes.
# notarytool's own message is shown. Prints the last status.
wait_status() {
  local id=$1 minutes=$2 status deadline out err
  deadline=$(( $(date +%s) + minutes * 60 ))
  err=$(mktemp)
  while :; do
    status="?"
    if out=$(nt info "$id" --output-format json 2>"$err"); then
      status=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["status"])' <<< "$out" 2>/dev/null || echo "?")
    else
      sed 's/^/   notarytool: /' "$err" >&2
      if grep -qiE '(^|[^0-9a-f-])40[13]([^0-9a-f-]|$)|unauthori[sz]ed|forbidden|authenticat|agreement' "$err"; then status="Unauthorized"; fi
    fi
    echo "$(date -u +%H:%M) $id: $status" >&2
    case "$status" in
      Accepted|Invalid|Rejected|Unauthorized) rm -f "$err"; echo "$status"; return ;;
    esac
    if [ "$(date +%s)" -ge "$deadline" ]; then rm -f "$err"; echo "$status"; return; fi
    sleep 60
  done
}

# Does it start, and may it compile code at run time (the entitlement allow-jit)?
check_start() {
  ELECTRON_RUN_AS_NODE=1 "$1/Contents/MacOS/$NAME" -e \
    'new WebAssembly.Module(Buffer.from("0061736d01000000", "hex")); console.log("Starts with Electron " + process.versions.electron)'
}

# With TAG: the app has the release's version
check_version() {
  local version
  version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$1/Contents/Info.plist") || return 1
  if [ -n "${TAG:-}" ] && [ "v$version" != "$TAG" ]; then
    echo "The app in the DMG is version $version, the release is $TAG" >&2; return 1
  fi
}

# sign_app <app> <identity>: from the inside out. First every program and library,
# then the frameworks and helper apps around them, last the app itself.
sign_app() {
  local app=$1 options=(--force --sign "$2" --entitlements "$ENTITLEMENTS") file
  # Ad hoc there is no team, and the Hardened Runtime would refuse the frameworks inside
  [ "$2" = - ] || options+=(--options runtime --timestamp)
  while IFS= read -r -d '' file; do
    case "$(head -c 4 "$file" | xxd -p)" in
      cafebabe|cffaedfe|cefaedfe) codesign "${options[@]}" "$file" ;;
    esac
  done < <(find "$app/Contents" -type f -size +3c -print0)
  while IFS= read -r file; do
    case "$file" in *.framework) file="$file/Versions/A" ;; esac
    codesign "${options[@]}" "$file"
  done < <(find "$app/Contents" -depth -type d \( -name '*.framework' -o -name '*.app' \))
  codesign "${options[@]}" "$app"
  codesign --verify --strict --deep "$app"
}

case "${1:-}" in
  dmg)
    rm -rf dist
    # The file name stays the same, so the download link always points at the newest
    # version. Ad hoc there is no team, and the Hardened Runtime would refuse the
    # frameworks inside.
    npm run --silent installer -- --mac -c.mac.identity=- -c.mac.hardenedRuntime=false
    codesign --verify --strict --deep "$APP"
    check_start "$APP"
    ;;

  sign)
    : "${MACOS_SIGN_IDENTITY:?MACOS_SIGN_IDENTITY missing}"
    TMP=$(mktemp -d); MNT="$TMP/volume"; mkdir "$MNT"
    trap 'hdiutil detach "$MNT" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
    hdiutil convert "$DMG" -format UDRW -o "$TMP/rw.dmg" >/dev/null
    # codesign writes a copy of each file: room for the largest one
    hdiutil resize -size "$(( $(stat -f %z "$TMP/rw.dmg") / 1048576 + 1024 ))m" "$TMP/rw.dmg"
    hdiutil attach -nobrowse -noautoopen -mountpoint "$MNT" "$TMP/rw.dmg" >/dev/null
    check_version "$MNT/$NAME.app"
    sign_app "$MNT/$NAME.app" "$MACOS_SIGN_IDENTITY"
    rm -rf "$SIGNED"; mkdir -p "$SIGNED"
    # Outside the DMG too: its hash is attested (release.yml)
    cp "$MNT/$NAME.app/Contents/MacOS/$NAME" "dist/$NAME"
    hdiutil detach "$MNT" >/dev/null
    hdiutil convert "$TMP/rw.dmg" -format UDZO -imagekey zlib-level=9 -o "$SIGNED_DMG" >/dev/null
    if [ "$MACOS_SIGN_IDENTITY" = - ]; then codesign --force -s - "$SIGNED_DMG"
    else codesign --force -s "$MACOS_SIGN_IDENTITY" --timestamp "$SIGNED_DMG"; fi
    ;;

  submit)
    check_notary_env
    out=$(nt submit "$SIGNED_DMG" --output-format json)
    echo "$out"
    id=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])' <<< "$out")
    [[ "$id" =~ ^[0-9a-f-]{36}$ ]] || { echo "Invalid submission ID" >&2; exit 1; }
    echo "$id" > "$NOTARY_ID"
    date +%s > "$SUBMITTED_AT"
    status=$(wait_status "$id" "${NOTARY_WAIT_MINUTES:-0}")
    case "$status" in
      Accepted) ;;
      Invalid|Rejected)
        nt log "$id" || true
        echo "Apple rejected the DMG ($status), see the log above." >&2; exit 1 ;;
      Unauthorized)
        echo "Apple refused the API key (see notarytool's message above): check the NOTARY_* secrets and the developer agreement." >&2; exit 1 ;;
      *) echo "Apple is still checking ($status). finish asks again." ;;
    esac
    ;;

  finish)
    : "${MACOS_TEAM_ID:?MACOS_TEAM_ID missing}"
    # Only process a DMG with our signature: a certificate Apple issued to the team
    ours="anchor apple generic and certificate leaf[subject.OU] = \"$MACOS_TEAM_ID\""
    codesign -v -R "=$ours" "$SIGNED_DMG" \
      || { echo "DMG is not signed by team $MACOS_TEAM_ID" >&2; exit 1; }
    submitted=$(tr -d '[:space:]' < "$SUBMITTED_AT")
    [[ "$submitted" =~ ^[0-9]+$ ]] || { echo "Invalid submission time" >&2; exit 1; }
    # Staple the ticket: the DMG then opens without a warning even offline
    cp "$SIGNED_DMG" "$DMG"
    deadline=$(( $(date +%s) + ${NOTARY_WAIT_MINUTES:-0} * 60 ))
    until xcrun stapler staple "$DMG"; do
      if [ "$(date +%s)" -lt "$deadline" ]; then sleep 60; continue; fi
      rm -f "$DMG"
      if [ $(( $(date +%s) - submitted )) -gt $(( TICKET_DAYS * 86400 )) ]; then
        echo "Apple has no ticket $TICKET_DAYS days after the submission: see notary-status.yml for its answer." >&2
        output result=invalid
        exit 1
      fi
      echo "No ticket yet. The next run asks again."
      output result=pending
      exit 0
    done
    xcrun stapler validate "$DMG"
    echo "== Checking like Gatekeeper"
    spctl -a -vv -t open --context context:primary-signature "$DMG"
    MNT=$(mktemp -d)
    hdiutil attach -nobrowse -readonly -mountpoint "$MNT" "$DMG" >/dev/null
    wrong=0 # Another app or version in the DMG stays wrong however often we ask
    rc=0; spctl -a -vv -t exec "$MNT/$NAME.app" || rc=$?
    # Gatekeeper accepts any developer's notarized app: it must be this one
    codesign -v --strict -R "=identifier \"$BUNDLE_ID\" and $ours" "$MNT/$NAME.app" \
      || { echo "The app in the DMG is not $BUNDLE_ID signed by team $MACOS_TEAM_ID" >&2; wrong=1; }
    check_version "$MNT/$NAME.app" || wrong=1
    [ "$wrong" -eq 0 ] || rc=1
    # Only here and not where it is signed: this job has no certificate
    # A busy runner may fail once; an app that never starts will not start next time either
    if [ "$rc" -eq 0 ]; then
      check_start "$MNT/$NAME.app" || { sleep 10; check_start "$MNT/$NAME.app"; } || { wrong=1; rc=1; }
    fi
    hdiutil detach "$MNT" >/dev/null || true
    if [ "$wrong" -ne 0 ]; then output result=invalid; fi
    [ "$rc" -eq 0 ] || exit 1
    output result=accepted
    ;;

  history)
    check_notary_env
    nt history
    ;;

  *)
    echo "Usage: $0 dmg|sign|submit|finish|history" >&2
    exit 2
    ;;
esac
echo "Done ($1)"
