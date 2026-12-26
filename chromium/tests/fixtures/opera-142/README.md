# Opera 142 profile files

Written by Opera 142.0.6098.63 for Linux (Chromium 159.0.8154.108) on
December 25, 2026, run with a throwaway home folder, and kept byte for byte.
Opera's Mac build of the same version wrote the same layout and the same
bookmark roots. Nothing here is a person's data: the pages are a local test
server's and the bookmarks are `*.example` addresses.

- `Bookmarks` is `~/.config/opera/Default/Bookmarks`. Beside Chromium's three
  roots (Opera names `other` "Imported bookmarks") it has `custom_root`:
  `userRoot` ("Other bookmarks"), `unsorted`, `speedDial` (a folder per
  device, here "blanc-android-build", holding the tiles), `trash`, `pinboard`
  and `unsyncedPinboard`. One bookmark was made in each, and one was moved to
  the Trash.
- `Session_13442703904876827` is `Default/Sessions/Session_…` after a clean
  quit: two windows, nine tabs (one pinned, two in an unnamed tab group, two
  in a second workspace), of which `opera://bookmarks` and
  `chrome://startpageshared/` are not web pages. Opera adds its own commands
  (252, 254 and 255, which carry each window's and tab's workspace) to
  Chromium's; Blanc's reader skips them.

Opera also writes `EncryptedBookmarks2` and `Sessions_Encrypted` beside these;
Blanc reads only the plain files above.
