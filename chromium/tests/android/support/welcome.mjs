// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// The welcome card, which a release build shows over the first page of every fresh start. Only a
// debug build skips it for FirstMinute.SKIP_FILE, so a check of a release build marks it finished.

// SettingsStore.WALKTHROUGH_KEY: the walkthrough version someone finished, here later than any.
export const WALKTHROUGH_KEY = 'blanc.walkthrough_completed_version';
export const WELCOME_FINISHED = `<int name="${WALKTHROUGH_KEY}" value="2147483647" />`;

// Marks the welcome finished in an app that has no data yet and isn't running, before its first
// launch. Not by relaunching: the network gate records one launch, the first, and a second would
// write its NetLog over the first one's. Not by tapping through the card either: its Continue turns
// Measure usage on, so every run would count as a person's launch. Needs a rooted adbd. The file gets
// the app's own owner and SELinux label, or Blanc couldn't read or replace it.
export function finishWelcome(shell, packageName) {
  const data = `/data/data/${packageName}`, dir = `${data}/shared_prefs`, file = `${dir}/${packageName}_preferences.xml`;
  shell([
    'set -e',
    `mkdir -p ${dir}`,
    `echo '<map>${WELCOME_FINISHED}</map>' > ${file}`,
    `chown -R $(stat -c %u:%g ${data}) ${dir}`,
    `chmod 771 ${dir}`,
    `chmod 660 ${file}`,
    `chcon -R $(stat -c %C ${data}) ${dir}`,
  ].join('; '));
}
