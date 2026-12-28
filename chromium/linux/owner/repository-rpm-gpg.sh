#!/bin/bash
# rpmsign supplies GnuPG's package data on stdin and the signature arguments.
# The agent already holds the passphrase (open_signing_key); never ask for it here.
set +x
set -euo pipefail
exec gpg --batch --pinentry-mode loopback "$@"
