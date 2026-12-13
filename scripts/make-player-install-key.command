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
openssl genpkey -algorithm ed25519 -out "$tmp/private.pem"
openssl pkey -in "$tmp/private.pem" -pubout -out "$tmp/public.pem"
node -e '
  const value = require("node:fs").readFileSync(0, "utf8");
  process.stdout.write(JSON.stringify({
    category: "SECURE_NOTE", fields: [{ type: "CONCEALED", label: "private key", value }]
  }));
' < "$tmp/private.pem" > "$tmp/item.json"
op item create --vault Dev --category "Secure Note" --title "$title" --template "$tmp/item.json" >/dev/null
op read 'op://Dev/Blanc Player Install Signing/private key' | openssl pkey -pubout | cmp -s - "$tmp/public.pem"
(set -C; cat "$tmp/public.pem" > "$public")
cat "$public"
shasum -a 256 "$public"
