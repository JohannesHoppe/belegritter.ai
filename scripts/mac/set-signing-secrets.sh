#!/bin/bash
# Checks Apple's signing files and puts them into the GitHub secrets of the
# environment "release". Run on the Mac that holds the files, with gh logged in.
#
#   scripts/mac/set-signing-secrets.sh DEVID.p12 AuthKey_XXXXXXXXXX.p8 ISSUER_ID
#
# DEVID.p12 holds the certificate "Developer ID Application" with its private key,
# the .p8 is the App Store Connect API key for notarization. The .p12 password is
# asked for (not echoed, not in the shell history).
set -euo pipefail

REPO="${REPO:-JohannesHoppe/belegritter.ai}"
TEAM="87884AP46G"
OPENSSL=/usr/bin/openssl

fail() { echo "error: $*" >&2; exit 1; }
[ $# -eq 3 ] || { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
P12=$1; P8=$2; ISSUER=$3

KEY_ID=$(basename "$P8" .p8); KEY_ID=${KEY_ID#AuthKey_}
[[ "$KEY_ID" =~ ^[A-Z0-9]{10}$ ]] || fail "$P8: the name must be AuthKey_XXXXXXXXXX.p8"
grep -q "BEGIN PRIVATE KEY" "$P8" || fail "$P8: no API key in it"
[[ "$ISSUER" =~ ^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$ ]] || fail "$ISSUER is not an issuer ID"

read -r -s -p "Password of the .p12 file: " P12_PASSWORD; echo
# openssl gets the password in its environment, gh never does
p12() { P12_PASSWORD="$P12_PASSWORD" "$OPENSSL" pkcs12 -in "$P12" -passin env:P12_PASSWORD "$@" 2>/dev/null; }
NAME=$(p12 -nokeys -clcerts | "$OPENSSL" x509 -noout -subject | sed -E 's/.*CN ?= ?([^,/]*).*/\1/') || fail "$P12: can't read it (wrong password?)"
[[ "$NAME" == "Developer ID Application: "*"($TEAM)" ]] || fail "$P12 holds \"$NAME\", expected Developer ID Application of team $TEAM"
p12 -nocerts -nodes | grep -q "PRIVATE KEY" || fail "$P12: no private key in it"
echo "Certificate: $NAME"
xcrun notarytool history --key "$P8" --key-id "$KEY_ID" --issuer "$ISSUER" >/dev/null || fail "Apple refused the API key"
echo "API key: accepted by Apple"

secret() { gh secret set "$1" --env release -R "$REPO"; }
base64 -i "$P12" | secret MACOS_CERT_P12
printf '%s' "$P12_PASSWORD" | secret MACOS_CERT_PASSWORD
secret NOTARY_KEY_P8 < "$P8"
printf '%s' "$KEY_ID" | secret NOTARY_KEY_ID
printf '%s' "$ISSUER" | secret NOTARY_ISSUER_ID
echo "Done. The next run of release.yml signs with them."
