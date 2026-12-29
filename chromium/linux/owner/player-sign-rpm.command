#!/bin/bash
# The release checksums cover the signed copy. Never replace the input.
set +x
set -euo pipefail
umask 077
[[ $# == 2 && $1 == *.rpm && $2 == *.rpm && -f $1 && ! -L $1 && ! -e $2 && ! -L $2 ]] || {
  echo "Usage: $0 unsigned.rpm new-signed.rpm" >&2
  exit 2
}
source "$(dirname "$0")/repository-common.sh"
open_repository_work
: "${work:?}"
cp -- "$1" "$work/player.rpm"
open_signing_key
open_rpm_database
sign_rpm "$work/player.rpm"
python3 - "$work/player.rpm" "$2" <<'PY'
import os, shutil, sys, tempfile
from pathlib import Path
out = Path(sys.argv[2])
with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
    signed = Path(tmp) / 'signed.rpm'
    shutil.copyfile(sys.argv[1], signed)
    os.link(signed, out)
PY
