#!/bin/bash
# Run one stage at a time from the registered Mac.
set +x
set -euo pipefail
umask 077
[[ $# == 1 && $1 =~ ^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){2}$ ]] || {
  echo "Usage: $0 VERSION" >&2
  exit 2
}
source "$(dirname "$0")/repository-common.sh"
open_repository_work
release="$HOME/Projects/Blanc/records/player-linux-release/$1"
mkdir -p "$release"
script="$(dirname "$0")/../../release/player-linux-release.mjs"
node_bin=${BLANC_NODE:-node}
next=$("$node_bin" "$script" status "$release" | "$node_bin" -pe 'JSON.parse(require("node:fs").readFileSync(0,"utf8")).next ?? ""')
if [[ -z $next ]]; then echo 'Every Player repository stage is complete.'; exit 0; fi
echo "Running the Player $next stage."
"$node_bin" "$script" "$next" "$release"
