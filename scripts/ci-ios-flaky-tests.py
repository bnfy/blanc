#!/usr/bin/env python3
"""List the iOS tests that failed at least once, from an xcodebuild result bundle.

ios.yml runs a failing test once more, so a flaky test can pass a run without
anyone noticing. This names each one as a GitHub warning and in the job
summary, with the tests that hit a known issue (XCTExpectFailure):

    python3 scripts/ci-ios-flaky-tests.py Blanc.xcresult

It reads the result bundle, not the log: tests that run side by side print
their lines in another format, and sometimes on top of each other.
"""
import json
import os
import subprocess
import sys


def test_cases(nodes):
    for node in nodes:
        kind = node.get("nodeType", "")
        if kind == "Test Case":
            yield node
        else:
            yield from test_cases(node.get("children", []))


def attempts(case):
    """Each try's result. A test tried once has no Repetition nodes."""
    tries = [c for c in case.get("children", []) if c.get("nodeType") == "Repetition"]
    return [t.get("result") for t in tries] or [case.get("result")]


def failures(report):
    """(name, passed in the end) for every test with a failed try, by name."""
    found = {}
    for case in test_cases(report.get("testNodes", [])):
        results = attempts(case)
        if "Failed" in results:
            found[case.get("nodeIdentifier") or case["name"]] = results[-1] == "Passed"
    return sorted(found.items())


def known_issues(report):
    """Tests that passed only because a failure in them was expected."""
    return sorted({case.get("nodeIdentifier") or case["name"]
                   for case in test_cases(report.get("testNodes", []))
                   if "Expected Failure" in attempts(case)})


def main():
    bundle = sys.argv[1]
    if not os.path.isdir(bundle):
        return
    report = json.loads(subprocess.run(
        ["xcrun", "xcresulttool", "get", "test-results", "tests", "--path", bundle],
        check=True, capture_output=True, text=True).stdout)
    found = failures(report)
    known = known_issues(report)
    if not found and not known:
        return
    lines = ["### iOS tests that failed at least once"] if found else []
    for name, passed in found:
        if passed:
            print(f"::warning title=Flaky iOS test::{name} failed, then passed on its second try")
            lines.append(f"- `{name}`: failed, then passed on its second try")
        else:
            print(f"{name} failed every try")
            lines.append(f"- `{name}`: failed every try")
    if known:
        lines.append("### iOS tests that hit a known issue")
    for name in known:
        print(f"::notice title=Known iOS test issue::{name} hit a failure its test expects")
        lines.append(f"- `{name}`")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as out:
            out.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
