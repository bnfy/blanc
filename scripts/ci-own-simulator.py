#!/usr/bin/env python3
"""Print the UDID of this runner's own iOS Simulator, making it on first use.

The owner's Mac Studio runs several GitHub Actions runners at once
(docs/ci-self-hosted-macos-runner.md). If they picked a Simulator the way the
hosted jobs do, two iOS jobs could boot the same device. So each runner keeps
its own device, named for the runner and the model family, erased at the
start of each job. On iPhone, prefer the latest installed standard iOS
runtime even when a runner still has a device on the previous version:

    python3 scripts/ci-own-simulator.py "iPhone"
    python3 scripts/ci-own-simulator.py "iPad Pro 11"

Tests that run side by side use clones of that device, which xcodebuild makes
and deletes itself. A cancelled job can leave them running, so they are cleared
here too, and by ios.yml when its job ends:

    python3 scripts/ci-own-simulator.py --clear-clones "iPhone"
"""
import json
import os
import re
import subprocess
import sys
import time


# Where xcodebuild keeps the clones it tests on.
CLONES = os.path.expanduser("~/Library/Developer/XCTestDevices")


def simctl(*args):
    return subprocess.run(["xcrun", "simctl", *args], check=True, capture_output=True, text=True).stdout


def state(udid):
    for devices in json.loads(simctl("list", "devices", "--json"))["devices"].values():
        for device in devices:
            if device["udid"] == udid:
                return device["state"]
    return None


def start_clean(udid):
    """Erase the runner's device before each job, as a hosted runner's would be.

    True once it is erased; False if it couldn't be, and the caller makes a
    new device in its place.

    A kept device kept the app's state from the job before: the windows
    MultipleWindowsUITests opened came back at the next launch, so the iPad's
    one window was no longer full width and the palette opened as a sheet
    (DuoUITests), and unit tests found no foreground scene. All three Mac
    Studio runners failed xctest-ipad that way from December 14, 2026, on
    code the same suite had passed on a new device the day before.
    """
    # Erasing needs it shut down, and `simctl shutdown` can return while the
    # device is still Shutting Down: erasing then failed with status 149 (not
    # allowed in its current state) on a Mac Studio runner.
    subprocess.run(["xcrun", "simctl", "shutdown", udid], capture_output=True)
    for _ in range(60):
        if state(udid) == "Shutdown":
            break
        time.sleep(1)
    erase = subprocess.run(["xcrun", "simctl", "erase", udid], capture_output=True, text=True)
    if erase.returncode == 0:
        return True
    print(f"Couldn't erase {udid} ({erase.stderr.strip()}); making a new device", file=sys.stderr)
    subprocess.run(["xcrun", "simctl", "delete", udid], capture_output=True)
    return False


def clones_of(name, listing):
    """UDIDs of xcodebuild's clones of the device called `name`, no other's."""
    clone = re.compile(r"Clone \d+ of " + re.escape(name))
    return [device["udid"] for devices in listing["devices"].values()
            for device in devices if clone.fullmatch(device["name"])]


def clear_clones(name):
    if not os.path.isdir(CLONES):
        return
    # Best effort: a leftover clone costs CPU and disk, never a job.
    listed = subprocess.run(["xcrun", "simctl", "--set", CLONES, "list", "devices", "--json"],
                            capture_output=True, text=True)
    for udid in clones_of(name, json.loads(listed.stdout)) if listed.returncode == 0 else []:
        command = ["xcrun", "simctl", "--set", CLONES]
        subprocess.run([*command, "shutdown", udid], capture_output=True)
        deleted = subprocess.run([*command, "delete", udid], capture_output=True, text=True)
        if deleted.returncode:
            print(f"Couldn't delete clone {udid} of {name}: {deleted.stderr.strip()}", file=sys.stderr)
        else:
            print(f"Cleared a leftover clone of {name}", file=sys.stderr)


def numbers(text):
    # A memory variant ("(16GB)") is not a newer model.
    return [int(n) for n in re.findall(r"\d+", re.sub(r"\s*\(\d+GB\)", "", text))]


def main():
    family = sys.argv[-1]
    name = f"Blanc CI {os.environ.get('RUNNER_NAME', 'local')} {family}"
    clear_clones(name)
    if "--clear-clones" in sys.argv:
        return

    runtimes = json.loads(simctl("list", "runtimes", "available", "--json"))["runtimes"]
    runtime, model = destination(family, runtimes)
    listing = json.loads(simctl("list", "devices", "available", "--json"))["devices"]
    for udid in candidates(name, family, runtime, listing):
        if start_clean(udid):
            print(udid)
            return
    print(simctl("create", name, model, runtime).strip())


def candidates(name, family, runtime, listing):
    # Keep the iPad smoke on its existing device. Leave older iPhones
    # alone, including any with the same name on a different runtime.
    return [device["udid"] for installed, devices in listing.items()
            if family != "iPhone" or installed == runtime
            for device in devices if device["name"] == name]


def destination(family, runtimes):
    best = None
    for runtime in runtimes:
        version = re.search(r"\.iOS-(\d+)-(\d+)$", runtime["identifier"])
        models = [t for t in runtime.get("supportedDeviceTypes", []) if t["name"].startswith(family)]
        if version and models:
            key = (int(version.group(1)), int(version.group(2)))
            # Older runtimes skip the hardware shortcut tests.
            if family == "iPhone" and key[0] < 27:
                continue
            if best is None or key > best[0]:
                # The newest model: highest numbers in its name, then the plainest.
                model = max(models, key=lambda t: (numbers(t["name"]), -len(t["name"])))
                best = (key, runtime["identifier"], model["identifier"])
    if best is None:
        sys.exit(f"No iOS runtime with a {family} Simulator on this runner")
    return best[1], best[2]


if __name__ == "__main__":
    main()
