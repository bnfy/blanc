#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
public=build/player-install-key.pub
title='Blanc Player Install Signing'
if [[ -e "$public" || -L "$public" ]]; then
  echo "The install public key already exists." >&2
  exit 1
fi
op item list --vault Dev --format json | node -e '
  const items = JSON.parse(require("node:fs").readFileSync(0));
  if (items.some(item => item.title === process.argv[1])) {
    console.error("The install signing item already exists.");
    process.exit(1);
  }
' "$title"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# macOS's own openssl (LibreSSL) can't make Ed25519 keys; Node can.
node -e '
  const { generateKeyPairSync } = require("node:crypto");
  const fs = require("node:fs");
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  fs.writeFileSync(process.argv[1], privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  fs.writeFileSync(process.argv[2], publicKey.export({ type: "spki", format: "pem" }));
' "$tmp/private.pem" "$tmp/public.pem"
node -e '
  const value = require("node:fs").readFileSync(0, "utf8");
  process.stdout.write(JSON.stringify({
    category: "SECURE_NOTE", fields: [{ type: "CONCEALED", label: "private key", value }]
  }));
' < "$tmp/private.pem" > "$tmp/item.json"
op item create --vault Dev --category "Secure Note" --title "$title" --template "$tmp/item.json" >/dev/null
# Read the saved key back and check it matches before writing the public half.
op read 'op://Dev/Blanc Player Install Signing/private key' | node -e '
  const { createPrivateKey, createPublicKey } = require("node:crypto");
  const fs = require("node:fs");
  const saved = createPublicKey(createPrivateKey(fs.readFileSync(0, "utf8"))).export({ type: "spki", format: "pem" });
  if (saved !== fs.readFileSync(process.argv[1], "utf8")) {
    console.error("The key saved in 1Password does not match. Nothing was written.");
    process.exit(1);
  }
' "$tmp/public.pem"
(set -C; cat "$tmp/public.pem" > "$public")
cat "$public"
shasum -a 256 "$public"
