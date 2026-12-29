#!/bin/bash
# Approve both versions and architectures from the build-checked beta candidates,
# or with --rollout=0..100 the stable browser's packages.
set +x
set -euo pipefail
umask 077
rollout=()
if [[ ${1:-} =~ ^--rollout=([0-9]+)$ ]]; then rollout=("${BASH_REMATCH[1]}"); shift; fi
[[ $# == 3 || $# == 4 ]] || {
  echo "Usage: $0 [--rollout=PERCENT] VERIFIED_PACKAGES NEW_APPROVED_DIR CHECKSUM_LINES [CARRIED_DIR] | --candidates ARCHIVE_SHA256SUMS CANDIDATE_DIR NEW_APPROVED_DIR" >&2
  exit 2
}
source "$(dirname "$0")/repository-common.sh"
open_repository_work
: "${work:?}" "${repo:?}"
mkdir "$work/carried"
if [[ $1 == --candidates ]]; then
  [[ $# == 4 ]] || exit 2
  python3 "$repo/metadata.py" unpack-beta "$2" "$3" "$work/packages"
  output=$4
else
  python3 "$repo/metadata.py" copy-packages "$1" "$work/packages" "$3"
  output=$2
  if [[ $# == 4 ]]; then
    carried=$4
    [[ -d "$carried" ]] || exit 2
    shopt -s nullglob
    for file in "$carried/"*.deb "$carried/"*.rpm; do
      [[ -f "$file" && ! -L "$file" ]]
      cmp "$file" "$work/packages/${file##*/}"
      touch "$work/carried/${file##*/}"
    done
    shopt -u nullglob
  fi
fi
open_signing_key
open_rpm_database
for rpm in "$work/packages/"*.rpm; do
  if [[ -f "$work/carried/${rpm##*/}" ]]; then
    python3 "$repo/metadata.py" verify-rpm "$rpm" "$work/rpmdb"
  else
    sign_rpm "$rpm"
  fi
done
python3 "$repo/metadata.py" approve "$work/packages" ${rollout[@]+"${rollout[@]}"}
sign_record "$work/packages/approved-packages.json"
finish_directory "$work/packages" "$output"

