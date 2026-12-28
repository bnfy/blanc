#!/bin/bash
# ios.yml passes the device family and xcodebuild arguments. The Studio's
# runners share one home directory. Keep the lock file across waiters (-k).
set -euo pipefail

quiet_time() {
  # Leave room for an in-flight suite before the 02:00 Eastern Mac nightly.
  # ps can see the nightly under the other account. Read all of its output
  # (grep -q can close the pipe early) and default to quiet if ps fails.
  case "$(TZ=America/New_York date +%H%M)" in
    01[45]?|020[0-4]) return 0 ;;
  esac
  local processes
  processes=$(ps -Ao command) || return 0
  [[ "$processes" == *beta-nightly.sh* ]]
}

family=$1
shift
parallel=(-parallel-testing-enabled NO)
if [[ "$RUNNER_ENVIRONMENT" == self-hosted ]]; then
  if [[ "${1:-}" == --locked ]]; then
    shift
    # A waiting suite can acquire the lock after the nightly has started.
    if [[ "$family" == iPhone ]] && ! quiet_time; then
      parallel=(-parallel-testing-enabled YES -parallel-testing-worker-count 3)
    fi
  elif [[ "$family" == iPhone ]] || quiet_time; then
    exec lockf -k "$HOME/.blanc-iphone-suite.lock" bash "$0" "$family" --locked "$@"
  fi
fi
echo "$family: ${parallel[*]}"
if [[ "$family" == iPad ]]; then
  exec xcodebuild "$@" "${parallel[@]}"
fi

phone=$1
shift
# These need a wide screen, and on a phone each opens Blanc only to skip. The
# iPad job in ios.yml runs them (test/unit/ios-ci-scripts.test.js checks that).
wide=(
  BlancUITests/DuoUITests
  BlancUITests/GlanceUITests/testKeepAsSplitPutsItBesideThePage
  BlancUITests/IPadWindowUITests
  BlancUITests/MultipleWindowsUITests
  BlancUITests/SplitViewUITests
)
exec xcodebuild test-without-building -project Blanc.xcodeproj -scheme Blanc \
  -destination "id=$phone" -derivedDataPath "$RUNNER_TEMP/ios-build" \
  -retry-tests-on-failure -test-iterations 2 \
  "$@" "${wide[@]/#/-skip-testing:}" "${parallel[@]}" \
  -resultBundlePath "$RUNNER_TEMP/Blanc.xcresult"
