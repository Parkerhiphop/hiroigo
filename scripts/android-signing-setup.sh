#!/usr/bin/env bash
# One-time setup of the Android signing key. See docs/android.md.
# Creates the key outside the repo, stores it in GitHub Secrets, and writes its
# public fingerprint to assetlinks.json. Never prints the key or the password.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

dir="${HIROIGO_SIGNING_DIR:-$HOME/hiroigo-android-signing}"
if [ -e "$dir" ]; then
  echo "$dir already exists. A new key cannot update an app signed with the old one; not replacing it." >&2
  exit 1
fi
gh auth status >/dev/null

mkdir -p "$dir"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

openssl rand -hex 24 >"$dir/password.txt"
openssl req -x509 -newkey rsa:4096 -sha256 -nodes -days 10950 -subj "/CN=hiroigo" \
  -keyout "$work/key.pem" -out "$work/cert.pem" 2>/dev/null
openssl pkcs12 -export -name hiroigo -inkey "$work/key.pem" -in "$work/cert.pem" \
  -out "$dir/hiroigo.p12" -passout "file:$dir/password.txt"

openssl base64 -A -in "$dir/hiroigo.p12" | gh secret set ANDROID_KEYSTORE_BASE64
tr -d '\n' <"$dir/password.txt" | gh secret set ANDROID_KEYSTORE_PASSWORD

fingerprint="$(openssl x509 -in "$work/cert.pem" -noout -fingerprint -sha256 | cut -d= -f2)"
FINGERPRINT="$fingerprint" node -e '
  const fs = require("node:fs");
  const path = "public/.well-known/assetlinks.json";
  const links = JSON.parse(fs.readFileSync(path, "utf8"));
  links[0].target.sha256_cert_fingerprints = [process.env.FINGERPRINT];
  fs.writeFileSync(path, JSON.stringify(links, null, 2) + "\n");
'
pnpm exec prettier --write public/.well-known/assetlinks.json >/dev/null

echo "Key and password: $dir (back up this folder)"
echo "Updated public/.well-known/assetlinks.json. Commit and push it."
