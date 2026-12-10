#!/usr/bin/env bash
set -euo pipefail
# Installs apt packages on a GitHub-hosted Linux runner, retrying the whole
# update and install after a pause. Acquire::Retries (set by the mirror switch) only
# retries at once, and on December 9, 2026 kernel.org refused connections for
# minutes, stopping the Linux nightly's x64 suite (run 48279289284). Switch
# the mirror first, in the same step, as every apt step does.
if [[ ${GITHUB_ACTIONS:-} != true || ${RUNNER_OS:-} != Linux ]]; then
  echo 'apt packages are only installed on disposable GitHub Linux runners.' >&2
  exit 1
fi
for attempt in 1 2 3; do
  if sudo apt-get update && sudo apt-get install -y "$@"; then exit 0; fi
  if [[ $attempt == 3 ]]; then break; fi
  echo "apt failed (attempt $attempt of 3); trying again in 60 seconds." >&2
  sleep 60
done
exit 1
