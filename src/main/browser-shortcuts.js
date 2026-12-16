'use strict';

// One definition for menu accelerators, input dispatch, and the shortcut sheet.
// labelKey names each command's menu label in the interface catalog.
const COMMANDS = Object.freeze({
  'new-window': { labelKey: 'menu.newWindow', primary: 'CmdOrCtrl+N' },
  'new-tab': { labelKey: 'menu.newTab', primary: 'CmdOrCtrl+T' },
  'new-private-tab': { labelKey: 'menu.newPrivateTab', primary: 'CmdOrCtrl+Shift+N' },
  'close-tab': { labelKey: 'menu.closeTab', primary: 'CmdOrCtrl+W' },
  'reopen-tab': { labelKey: 'menu.reopenClosedTab', primary: 'CmdOrCtrl+Shift+T' },
  address: { labelKey: 'menu.searchCommands', primary: 'CmdOrCtrl+L', aliases: ['Alt+D'] },
  find: { labelKey: 'menu.find', primary: 'CmdOrCtrl+F' },
  reload: { labelKey: 'menu.reloadTab', primary: 'CmdOrCtrl+R', aliases: ['F5'] },
  'hard-reload': { labelKey: 'menu.hardReloadTab', primary: 'CmdOrCtrl+Shift+R' },
  // Windows/Linux leave Ctrl+[ / Ctrl+] to pages (Gmail, Docs, editors), as
  // Chrome does, and go back and forward with Alt+Left/Right.
  back: { labelKey: 'pill.back', primary: 'CmdOrCtrl+[', desktopPrimary: 'Alt+Left' },
  forward: { labelKey: 'pill.forward', primary: 'CmdOrCtrl+]', desktopPrimary: 'Alt+Right' },
  // Windows and Linux leave Ctrl+Y to the page and Edit → Redo, as Chrome does
  // (owner, November 23, 2026); History is Ctrl+H there.
  history: { labelKey: 'menu.showHistory', primary: 'CmdOrCtrl+Y', desktopPrimary: 'Ctrl+H' },
  downloads: { labelKey: 'menu.downloads', primary: 'CmdOrCtrl+Shift+J', desktopPrimary: 'Ctrl+J', aliases: ['Ctrl+Shift+J'] },
  settings: { labelKey: 'menu.settings', primary: 'CmdOrCtrl+,' },
  // Ctrl+Tab follows Settings → Switch tabs with Ctrl+Tab (most recent use or
  // list order, tab-switcher.js); Ctrl+PageDown/PageUp always go by position.
  'next-tab': { labelKey: 'menu.nextTab', primary: 'Ctrl+Tab' },
  'previous-tab': { labelKey: 'menu.previousTab', primary: 'Ctrl+Shift+Tab' },
  'next-tab-in-order': { labelKey: 'menu.nextTabInOrder', primary: 'Ctrl+PageDown' },
  'previous-tab-in-order': { labelKey: 'menu.previousTabInOrder', primary: 'Ctrl+PageUp' },
  // Arc's Copy URL key. Chrome gives this chord to DevTools' element picker
  // on every platform, so no page expects to receive it.
  'copy-link': { labelKey: 'tabMenu.copyLink', primary: 'CmdOrCtrl+Shift+C' },
});

function browserCommandDefinition(id, platform = process.platform) {
  const command = COMMANDS[id];
  if (!command) return null;
  return {
    labelKey: command.labelKey,
    primary: platform === 'darwin' ? command.primary : command.desktopPrimary ?? command.primary,
    aliases: platform === 'darwin' ? [] : [...(command.aliases ?? [])],
  };
}

function acceleratorMatches(input, accelerator, platform) {
  const parts = accelerator.toLowerCase().split('+');
  // Accelerators name arrow keys Left/Right; input events say ArrowLeft/Right.
  const key = { left: 'arrowleft', right: 'arrowright' }[parts.at(-1)] ?? parts.at(-1);
  parts.pop();
  const modifiers = new Set(parts.map(modifier => modifier === 'cmdorctrl'
    ? platform === 'darwin' ? 'meta' : 'ctrl'
    : modifier));
  return String(input.key).toLowerCase() === key &&
    !!input.control === modifiers.has('ctrl') &&
    !!input.meta === modifiers.has('meta') &&
    !!input.alt === modifiers.has('alt') &&
    !!input.shift === modifiers.has('shift');
}

function matchBrowserShortcut(input, platform = process.platform) {
  if (input?.type !== 'keyDown' || input.isComposing ||
      input.modifiers?.some(modifier => String(modifier).toLowerCase() === 'altgraph')) return null;
  for (const id of Object.keys(COMMANDS)) {
    const definition = browserCommandDefinition(id, platform);
    if ([definition.primary, ...definition.aliases].some(binding => acceleratorMatches(input, binding, platform))) return id;
  }
  return null;
}

function createBrowserCommandExecutor(actions, { platform = process.platform } = {}) {
  return (id, runtime, sender = null) => {
    const action = Object.hasOwn(COMMANDS, id) ? actions[id] : null;
    if (!action || !runtime || runtime.closing || runtime.resident) return false;
    const detachedMacAction = platform === 'darwin' && !runtime.window &&
      ['new-window', 'new-tab', 'new-private-tab', 'reopen-tab'].includes(id);
    if (!detachedMacAction && (!runtime.window || runtime.window.isDestroyed())) return false;
    // The key event's webContents, so a command can act on the pane it was
    // pressed in (glance-focus.js). Menu clicks pass none.
    action(runtime, sender);
    return true;
  };
}

/** `consumes(id)` false lets a command's key press reach the page too: Ctrl+Tab
 * in most-recent order, whose Control release must still arrive (a consumed
 * press takes the following key releases with it), and whose repeats step.
 * `defers(id)` true leaves the press alone entirely, for the application
 * menu's accelerator to run: Ctrl+W during a Ctrl+Tab switch, which must
 * neither be consumed nor run twice. `allows(id)` false leaves the press to
 * the page: a command Blanc Player doesn't have. */
function installBrowserShortcuts({ webContents, getRuntime, ownsSurface, execute, platform = process.platform, observe = () => {}, consumes = () => true, defers = () => false, allows = () => true }) {
  if (platform !== 'win32' && platform !== 'linux') return;
  webContents.on('before-input-event', (event, input) => {
    const id = matchBrowserShortcut(input, platform);
    // `allows(id)` false: the command doesn't exist here (Blanc Player), so the
    // key is left alone for the page.
    if (!id || webContents.isDestroyed() || !allows(id)) return;
    const runtime = getRuntime();
    if (!runtime || !ownsSurface(runtime, webContents)) return;
    if (defers(id, runtime)) return;
    // This suppresses both page input and Electron's menu accelerator. Repeats
    // are consumed too, so holding Ctrl+W cannot close an entire workspace.
    const consumed = consumes(id);
    if (consumed) event.preventDefault();
    if (input.isAutoRepeat && consumed) return;
    const handled = execute(id, runtime, webContents);
    observe({ id, runtimeId: runtime.id, webContentsId: webContents.id, handled });
  });
}

module.exports = { BROWSER_COMMAND_IDS: Object.keys(COMMANDS), browserCommandDefinition, matchBrowserShortcut, createBrowserCommandExecutor, installBrowserShortcuts };
