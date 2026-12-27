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
bundle="$RUNNER_TEMP/Blanc.xcresult"
args=(test-without-building -project Blanc.xcodeproj -scheme Blanc
      -destination "id=$phone" -derivedDataPath "$RUNNER_TEMP/ios-build"
      -retry-tests-on-failure -test-iterations 2)
# Hosted or a shared-input-only PR. Keep the existing test selection.
if [[ "$RUNNER_ENVIRONMENT" != self-hosted || "${1:-}" == -only-testing:BlancTests ]]; then
  exec xcodebuild "${args[@]}" "$@" "${parallel[@]}" -resultBundlePath "$bundle"
fi

# These two sequences fail intermittently on a reused Simulator. Give each
# its own boot. The same list partitions the suite in both directions, so
# every test runs. Keep going after a failure to collect all three results.
shortcuts=(
  BlancUITests/KeyboardShortcutsUITests/testNewCloseAndReopenTabs
  BlancUITests/KeyboardShortcutsUITests/testCommandNumberAndShiftBracketsSwitchTabs
)
parts="$RUNNER_TEMP/iphone-results"
mkdir -p "$parts"
status=0
xcodebuild "${args[@]}" "${parallel[@]}" "${shortcuts[@]/#/-skip-testing:}" \
  -resultBundlePath "$parts/suite.xcresult" || status=$?
for test in "${shortcuts[@]}"; do
  # Xcode usually shuts down the destination itself when it exits.
  xcrun simctl shutdown "$phone" 2>/dev/null || true
  part="$parts/${test##*/}.xcresult"
  if xcodebuild "${args[@]}" -parallel-testing-enabled NO "-only-testing:$test" \
      -resultBundlePath "$part"; then
    # Xcode can succeed with an empty selection after a test is renamed.
    if ! xcrun xcresulttool get test-results summary --path "$part" |
        python3 -c 'import json,sys; sys.exit(json.load(sys.stdin)["passedTests"] != 1)'; then
      echo "::error::Expected one passing test for $test"
      status=1
    fi
  else
    status=$?
  fi
done
xcrun xcresulttool merge --output-path "$bundle" "$parts"/*.xcresult
exit "$status"
