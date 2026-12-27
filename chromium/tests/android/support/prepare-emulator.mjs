// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// What an emulator needs before a check runs on it, whoever started it. startFixtures() calls this
// each time, once adb is root. A phone is left alone.
const SKIP_FILE = '/data/local/tmp/blanc-walkthrough-off'; // FirstMinute.SKIP_FILE
const CLOSE_MS = 250;

export function prepareEmulator(adb) {
  if (adb('shell', 'getprop ro.boot.qemu').trim() !== '1') return;
  // How far behind this computer the emulator is, taking its answer as given halfway through the call.
  const behind = () => {
    const asked = Date.now(), its = Number(adb('shell', 'date +%s%3N')), answered = Date.now();
    return (asked + answered) / 2 - its;
  };
  // An emulator can start more than 20 seconds slow. Sync keeps the newest change, so an edit made
  // there would lose to the older one a peer on this computer holds, and the check would report the
  // edit as lost.
  if (Math.abs(behind()) > CLOSE_MS) {
    adb('shell', 'settings put global auto_time 0');
    adb('shell', `date -u @${(Date.now() / 1000).toFixed(3)}`);
    const left = behind();
    if (!(Math.abs(left) <= 1000)) throw Error(`the emulator's clock is ${(left / 1000).toFixed(1)} s behind and can't be set`);
  }
  // A fresh emulator starts with mobile data off, its only way out. Pages come from fixtures, so most
  // checks wouldn't notice, but the network gate would pass with nothing able to leave the emulator.
  adb('shell', 'svc data enable');
  // A fresh emulator would show the welcome card over whatever a check looks for. walkthrough.mjs
  // and launch-ping.mjs test the card, and take this file away themselves.
  adb('shell', `touch ${SKIP_FILE}`);
  adb('shell', `chmod 644 ${SKIP_FILE}`);
}
