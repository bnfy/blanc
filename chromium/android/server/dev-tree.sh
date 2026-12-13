#!/usr/bin/env bash
# Applies a Blanc commit to the second Android source tree (README.md, "A second source tree") and
# regenerates an output's GN files there. Never touches ~/chromium-android, its lock or its
# .blanc-applied-commit; the second tree keeps its own copies of both.
#
#   bash dev-tree.sh apply COMMIT          # apply COMMIT's Android source (fetched into ~/blanc-dev)
#   bash dev-tree.sh gen AndroidDebugX64   # write args from chromium/android/args/debug-x64.gn, gn gen
#
# Builds go through the guard as usual, from the applied commit's own tools:
#   node <export>/chromium/tools/build.mjs ~/chromium-android-dev/src --lane=android --build \
#     --out=AndroidDebugX64 --local-jobs=8
set -euo pipefail
TREE="${HOME}/chromium-android-dev"
SRC="${TREE}/src"
CLONE="${HOME}/blanc-dev"
APPLIED="${TREE}/.blanc-applied-commit"
LOCK="${TREE}/.blanc-android.lock"
EVIDENCE="${HOME}/blanc-evidence/android/dev-tree"
die() { echo "dev-tree.sh: $*" >&2; exit 1; }
[[ -d "${SRC}" && -d "${CLONE}" ]] || die "expected ${SRC} and ${CLONE}"
mkdir "${LOCK}" 2>/dev/null || die "the second tree is in use (${LOCK} exists)"
trap 'rmdir "${LOCK}"' EXIT
# The guard never takes this lock, so also refuse while it is building here: changing the source or
# the GN files under a running build corrupts it.
if pgrep -af 'siso ninja' | grep -qF -- "-C ${SRC}/"; then die "a build is running in ${SRC}; wait for it"; fi
if compgen -G "${SRC}/out/*/.blanc-build-guard.lock" >/dev/null; then die "the build guard holds an output in ${SRC}; wait for it"; fi

case "${1:-}" in
  apply)
    commit="${2:-}"; [[ "${commit}" =~ ^[0-9a-f]{40}$ ]] || die "give a full commit"
    previous="$(cat "${APPLIED}")"
    git -C "${CLONE}" fetch -q origin "${commit}" "${previous}"
    work="${EVIDENCE}/apply-$(date -u +%Y%m%d-%H%M%S)"
    mkdir -p "${work}/export"
    git -C "${CLONE}" archive --format=tar "${commit}" | tar -x -C "${work}/export"
    python3 - "${CLONE}" "${previous}" "${work}/previous-map.json" <<'PY'
import json, subprocess, sys
clone, previous, out = sys.argv[1:]
show = lambda name: json.loads(subprocess.check_output(['git', '-C', clone, 'show', f'{previous}:{name}']))
android, canonical = show('chromium/source-map-android.json'), show('chromium/source-map.json')
json.dump({'upstream': android['upstream'], 'upstreamFiles': android['upstreamFiles'],
           'canonicalSha256': canonical['canonicalSha256']}, open(out, 'x'), indent=2)
PY
    python3 "${work}/export/chromium/tools/apply.py" --lane android --src "${SRC}" \
      --previous-map "${work}/previous-map.json" --apply --backup "${work}/backup"
    # As a release apply does (record.mjs applyToCheckout): Chromium at the lane's pin, and no change
    # in the tree that Blanc doesn't apply, or the build tests something the commit doesn't name.
    python3 - "${SRC}" "${work}/export/chromium/source-map-android.json" <<'PY'
import json, re, subprocess, sys
src, source_map = sys.argv[1:]
android = json.load(open(source_map))
head = subprocess.check_output(['git', '-C', src, 'rev-parse', 'HEAD'], text=True).strip()
if head != android['upstream']:
    sys.exit(f'dev-tree.sh: Chromium is at {head}, not the pinned {android["upstream"]}; copy the shared tree again')
status = subprocess.check_output(['git', '-C', src, 'status', '--porcelain', '--untracked-files=no'], text=True)
paths = [p for line in status.splitlines() if line for p in re.sub(r'^\s*[MADRCUT?!]{1,2}\s+', '', line).split(' -> ')]
stray = [p for p in paths if p not in android['upstreamFiles']]
if stray:
    sys.exit("dev-tree.sh: Chromium has changes Blanc doesn't apply: " + ', '.join(stray[:5]))
PY
    echo "${commit}" > "${APPLIED}"
    for asset in zxing/core-3.5.3.jar:blanc/android/zxing/core-3.5.3.jar blocker-20261212/engine.js:blanc/android/blocker_assets/engine.js; do
      mkdir -p "$(dirname "${SRC}/${asset#*:}")"
      cp "${HOME}/blanc-assets/${asset%%:*}" "${SRC}/${asset#*:}"
    done
    echo "Applied ${commit} over ${previous}. Tools: ${work}/export/chromium/tools"
    ;;
  gen)
    out="${2:-}"
    case "${out}" in
      AndroidDebugX64) template=debug-x64.gn ;;
      AndroidDebug) template=debug-arm64.gn ;;
      *) die "outputs: AndroidDebugX64 or AndroidDebug" ;;
    esac
    commit="$(cat "${APPLIED}")"
    mkdir -p "${SRC}/out/${out}"
    git -C "${CLONE}" show "${commit}:chromium/android/args/${template}" > "${SRC}/out/${out}/args.gn"
    (cd "${SRC}" && "${HOME}/depot_tools/gn" gen "out/${out}")
    ;;
  *) die "usage: dev-tree.sh apply COMMIT | gen OUTPUT" ;;
esac
