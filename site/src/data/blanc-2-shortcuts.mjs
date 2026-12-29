// Desktop release snapshots and exclusions are recorded in
// docs/website-blanc-2-shortcuts-claims.json. site-slash-commands.test.js
// checks these combinations against each tagged build, including aliases.
// One space between keycaps, a pipe between alternative combinations.
const row = (id, action, mac, other, command, note) => ({ id, action, mac, other, command, note });
const slash = (command, action, note) => row(command.split(' ')[0], action, null, null, command, note);

export const sections = [
  {
    name: 'The Island',
    rows: [
      row('address', 'Focus the address and search', '⌘ L', 'Ctrl L|Alt D', null, 'Search open tabs, groups, Favorites and history, or type a web address.'),
      row('show-shortcuts', 'Show keyboard shortcuts', '⌘ /', 'Ctrl /'),
      row('submit', 'Open an address or run a command', 'Return', 'Enter'),
      row('dismiss', 'Dismiss the Island or Find bar', 'Esc', 'Esc'),
      row('toggle-island-autohide', 'Turn Island auto-hide on or off', '⇧ ⌘ B', 'Ctrl Alt B'),
      row('toggle-vertical-tabs', 'Switch between horizontal and vertical tabs', '⌥ ⌘ V', 'Ctrl Alt V'),
    ],
  },
  {
    name: 'Tabs & windows',
    rows: [
      row('new-tab', 'Open a new tab', '⌘ T', 'Ctrl T', '/new'),
      row('new-private-tab', 'Open a private tab', '⇧ ⌘ N', 'Ctrl Shift N', '/private'),
      row('new-window', 'Open a new window', '⌘ N', 'Ctrl N'),
      row('close-window', 'Close the window', '⇧ ⌘ W', null),
      row('close-tab', 'Close this tab', '⌘ W', 'Ctrl W', '/close'),
      row('reopen-tab', 'Reopen the last closed tab', '⇧ ⌘ T', 'Ctrl Shift T', '/reopen'),
      row('background-link', 'Open a link in a background tab', '⌘ Click', 'Ctrl Click'),
      slash('/pin', 'Pin or unpin this tab'),
      slash('/mute', 'Mute or unmute this tab'),
      slash('/rename [name]', 'Rename this tab', 'Type /rename on its own to restore the page title.'),
      slash('/sleep', 'Put eligible background tabs to sleep'),
      slash('/bring-tabs', 'Bring open tabs over from another browser'),
      slash('/send <device>', 'Send this page to a synced device', 'Use the device name. This command is hidden in private tabs.'),
    ],
  },
  {
    name: 'Switching tabs',
    rows: [
      row('next-tab', 'Next tab', '⌃ Tab', 'Ctrl Tab', null, 'Blanc cycles through recently used tabs by default.'),
      row('previous-tab', 'Previous tab', '⌃ ⇧ Tab', 'Ctrl Shift Tab'),
      row('next-tab-in-order', 'Next tab in list order', '⌃ PageDown', 'Ctrl PageDown'),
      row('previous-tab-in-order', 'Previous tab in list order', '⌃ PageUp', 'Ctrl PageUp'),
      row('switch-last-active-tab', 'Switch to the last active tab', '⌥ ⌘ Z', null),
      row('tab-1', 'Jump to a tab or group', '⌘ 1–9', 'Ctrl 1–9', null, 'With groups, ungrouped pins share the first slot if present. Each group and each run of loose tabs gets a slot. Without groups, 9 selects the last tab.'),
    ],
  },
  {
    name: 'Groups & Spaces',
    rows: [
      slash('/group <name>', 'Move this tab into a group', 'For example, /group Research creates Research if it doesn’t exist yet.'),
      slash('/ungroup', 'Remove this tab from its group'),
      slash('/close-group', 'Close every tab in the current group'),
      slash('/space [name]', 'Open the Spaces switcher', 'Add a name to switch to a saved Space or start creating one. /workspace also works.'),
      row('next-tab-in-group', 'Next tab in the group', '⌥ ⌘ →', 'Ctrl Alt →'),
      row('previous-tab-in-group', 'Previous tab in the group', '⌥ ⌘ ←', 'Ctrl Alt ←'),
      row('next-group', 'Next group', '⌥ ⌘ ↓', 'Ctrl Alt ↓'),
      row('previous-group', 'Previous group', '⌥ ⌘ ↑', 'Ctrl Alt ↑'),
      row('select', 'Select or deselect a tab in the Island', '⌘ Click', 'Ctrl Click'),
      row('range', 'Select a range of tabs', '⇧ Click', 'Shift Click'),
      row('extend', 'Extend the selection from a focused tab', '⇧ ↑|⇧ ↓', 'Shift ↑|Shift ↓'),
      row('move', 'Move a focused tab or group in the Island', '⌥ ⇧ ↑|⌥ ⇧ ↓', 'Alt Shift ↑|Alt Shift ↓'),
    ],
  },
  {
    name: 'Pages & links',
    rows: [
      row('copy-link', 'Copy this page’s link', '⇧ ⌘ C', 'Ctrl Shift C', '/copy'),
      row('copy-clean-link', 'Copy a clean link', '⌥ ⇧ ⌘ C', null, '/copy clean', 'Removes known tracking parameters from the copied link.'),
      row('find', 'Find on this page', '⌘ F', 'Ctrl F', '/find'),
      row('back', 'Go back', '⌘ [', 'Alt ←'),
      row('forward', 'Go forward', '⌘ ]', 'Alt →'),
      row('reload', 'Reload', '⌘ R', 'Ctrl R|F5'),
      row('hard-reload', 'Reload without using the cache', '⇧ ⌘ R', 'Ctrl Shift R'),
      row('print', 'Print this page', '⌘ P', 'Ctrl P'),
      row('zoom-in', 'Zoom in', '⌘ +|⌘ =', 'Ctrl +|Ctrl ='),
      row('zoom-out', 'Zoom out', '⌘ -', 'Ctrl -'),
      row('zoom-reset', 'Reset zoom', '⌘ 0', 'Ctrl 0'),
      row('toggle-glance', 'Open or close Glance', '⇧ ⌘ G', 'Ctrl Shift G'),
      slash('/glance [text]', 'Open the Glance picker', 'Add text to filter the choices.'),
      slash('/reader', 'Toggle Chromium’s Reading Mode'),
      slash('/route [off]', 'Route links from other apps to this profile or Space', 'Use /route on a regular site to set the rule for its domain. Use /route off to remove it.'),
    ],
  },
  {
    name: 'Favorites & history',
    rows: [
      row('favorites-add', 'Add this page to Favorites', '⌘ D', 'Ctrl D', '/save [folder]', 'In a regular tab, try /save Work > Clients to save inside a nested folder.'),
      row('favorites-show', 'Show Favorites', '⌥ ⌘ B', 'Ctrl Shift O', '/favorites'),
      row('history', 'Open browsing history', '⌘ Y', 'Ctrl H', '/history'),
      slash('/archive', 'View archived tabs'),
      row('downloads', 'Show downloads', '⇧ ⌘ J', 'Ctrl J|Ctrl Shift J', '/downloads'),
      slash('/clear', 'Clear local browsing history', 'In a regular window, this immediately removes all local visits for that profile. It does not clear cookies or the cache.'),
    ],
  },
  {
    name: 'Settings & tools',
    rows: [
      row('settings', 'Open Settings', '⌘ ,', 'Ctrl ,', '/settings'),
      slash('/sync', 'Open Sync settings'),
      slash('/theme [mode]', 'Change the appearance', 'Use system, light or dark. Leave the mode out to cycle through them.'),
      slash('/allow-ads', 'Allow ads on this site'),
      slash('/block-ads', 'Change ad blocking', 'On an allowed site, this removes the exception and enables blocking. Otherwise it toggles blocking everywhere.'),
      slash('/canvas', 'Open Blanc Canvas'),
      slash('/invite', 'Invite a friend to Blanc', 'Opens a draft in your email app or copies the invitation if no app is available.'),
    ],
  },
];

export const keyNames = {
  '⌘': 'Command', '⌥': 'Option', '⌃': 'Control', '⇧': 'Shift',
  '→': 'Right', '←': 'Left', '↑': 'Up', '↓': 'Down',
  'Ctrl': 'Control', 'Esc': 'Escape', 'PageDown': 'Page Down', 'PageUp': 'Page Up',
};
