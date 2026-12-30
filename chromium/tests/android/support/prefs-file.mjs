// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Editing a stopped app's SharedPreferences file. Android saves one by renaming it to `.bak`,
// writing it again and deleting the `.bak`. An app stopped in between leaves the `.bak`, and at the
// next start Android puts that back in place of the file, which would undo an edit without a word:
// the welcome card then covered the Island in the nightlies of December 24 and 25, 2026.

// Puts a leftover `.bak` back now, as the next start would. Call it after the force-stop and before
// reading the file. `runAs`: the debug package, for a file only the app itself may touch.
export function finishPendingSave(shell, file, runAs = null) {
  const restore = `if [ -e "${file}.bak" ]; then mv -f "${file}.bak" "${file}"; fi`;
  return shell(runAs ? `run-as ${runAs} sh -c '${restore}'` : restore);
}
