// The desktop host supplies the actual menu bindings for this platform.
// Keep the reference in sync with overlay.js. The fork has no dark-site or
// 1Password bridge, and SettingsSheetURL has no Patron destination.
const { t } = blancI18n;
const SLASH_COMMANDS = [
  ['menu.tabs', [
    ['/new', 'slash.new.hint'],
    ['/private', 'slash.private.hint'],
    ['/close', 'slash.close.hint'],
    ['/reopen', 'slash.reopen.hint'],
    ['/pin', 'slash.pin.hint'],
    ['/mute', 'slash.mute.hint'],
    ['/sleep', 'slash.sleep.hint'],
    ['/rename [name]', 'slash.rename.doc'],
    ['/glance [text]', 'shortcuts.glance'],
    ['/send [device]', 'shortcuts.send'],
    ['/bring-tabs', 'slash.bringTabs.hint'],
  ]],
  ['shortcuts.groups', [
    ['/space [name]', 'slash.space.hint'],
    ['/group <name>', 'slash.group.doc'],
    ['/ungroup', 'slash.ungroup.hint'],
    ['/close-group', 'slash.closeGroup.hint'],
  ]],
  ['shortcuts.library', [
    ['/favorites', 'slash.favorites.hint'],
    ['/save [folder]', 'slash.save.doc'],
    ['/history', 'slash.history.hint'],
    ['/archive', 'slash.archive.hint'],
    ['/downloads', 'slash.downloads.hint'],
    ['/clear', 'slash.clear.hint'],
  ]],
  ['shortcuts.page', [
    ['/copy [clean]', 'slash.copy.doc'],
    ['/reader', 'slash.reader.hint'],
    ['/find', 'slash.find.hint'],
    ['/block-ads', 'slash.blockAds.hint'],
    ['/allow-ads', 'slash.allowAds.hint'],
    ['/route [off]', 'slash.route.doc'],
  ]],
  ['shortcuts.tools', [
    ['/settings', 'slash.settings.hint'],
    ['/sync', 'slash.sync.hint'],
    ['/theme [system|light|dark]', 'slash.theme.doc'],
    ['/canvas', 'slash.paint.hint'],
    ['/invite', 'slash.invite.hint'],
  ]],
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const modifiers = { '⌃': 'ctrl', '⌥': 'alt', '⇧': 'shift', '⌘': 'cmd' };
const modifierNames = new Set(Object.values(modifiers));
const aliases = new Map([
  ['command', 'cmd'], ['control', 'ctrl'], ['option', 'alt'],
  [normalize(t('key.ctrl')), 'ctrl'], [normalize(t('key.shift')), 'shift'],
  [normalize(t('key.alt')), 'alt'],
]);
function terms(text) {
  // Leave a final literal + (Zoom In) and / (Show All Shortcuts) intact.
  return normalize(text).replace(/[⌃⌥⇧⌘]/gu, key => ' ' + modifiers[key] + ' ')
    .replace(/\+(?=.)/gu, ' ').trim().split(/\s+/u).map(word => aliases.get(word) ?? word);
}

function keycaps(keys) {
  const kbd = element('kbd', 'shortcut-keys');
  const separator = keys.includes('+') && !/[⌃⌥⇧⌘]/u.test(keys) ? '+' : '';
  for (const chord of keys.split(' / ')) {
    if (kbd.childElementCount) kbd.append(' / ');
    const combo = element('span', 'shortcut-chord');
    for (const key of chord.split(/(?<=[⌃⌥⇧⌘])|\+(?=.)/u)) {
      if (combo.childElementCount) combo.append(separator);
      combo.append(element('span', 'shortcut-key', key));
    }
    kbd.append(combo);
  }
  return kbd;
}

function commandPill(syntax) {
  const kbd = element('kbd', 'shortcut-command');
  const [command, argument] = syntax.split(' ');
  kbd.append(element('span', 'shortcut-token', command));
  if (argument) kbd.append(' ', element('span', 'shortcut-arg', argument));
  return kbd;
}

function section(title, rows, command = false) {
  const wrap = element('section', 'shortcut-section');
  const list = element('div', 'shortcut-list');
  wrap.append(element('h2', 'section-title', title), list);
  const entries = rows.map(({label, keys}) => {
    const row = element('div', 'shortcut-row');
    const kbd = command ? commandPill(keys) : keycaps(keys);
    kbd.dataset.i18nIgnore = '';
    row.append(element('span', 'shortcut-label', label), kbd);
    list.append(row);

    const description = normalize(title + ' ' + label);
    const syntax = normalize(keys + (keys.startsWith('/space ') ? ' /workspace' : ''));
    // Match modifiers and keys within one binding. Ctrl+F5 must not match
    // the two independent alternatives Ctrl+R and F5.
    const chords = command ? [] : keys.split(' / ').map(terms);
    return {row, matches(query, binding, exact) {
      if (binding) return chords.some(chord => (!exact || chord.length === query.length) &&
        query.every(word => chord.includes(word)));
      return query.every(word => description.includes(word) ||
        (command ? syntax.includes(word) : chords.some(chord => chord.includes(word))));
    }};
  });
  return {wrap, entries};
}

(async () => {
  const {surface, shortcuts} = window.bowserPages;
  const {rows} = await shortcuts.list();
  const byCategory = new Map();
  for (const row of rows) {
    if (!byCategory.has(row.category)) byCategory.set(row.category, []);
    byCategory.get(row.category).push(row);
  }

  const root = document.getElementById('sections');
  const filters = document.querySelector('.shortcut-filters');
  const search = document.getElementById('search');
  const clear = document.querySelector('.shortcut-clear');
  const status = document.querySelector('.shortcut-status');
  const empty = element('div', 'shortcut-empty', t('shortcuts.noMatches'));
  const hint = element('p', 'shortcut-hint', t('shortcuts.commandIntro'));
  const keyboard = [...byCategory].map(([title, items]) => ({
    title, sections: [section(title, items)],
  }));
  const commands = {
    title: t('shortcuts.slashCommands'),
    sections: SLASH_COMMANDS.map(([key, items]) => section(t(key),
      items.map(([keys, id]) => ({keys, label: t(id)})), true)),
  };
  const bangs = {title: t('settings.general.bangs.label')};
  bangs.sections = [section(bangs.title, [{label: t('shortcuts.bangs'), keys: '!code words'}], true)];
  const all = {title: t('shortcuts.all')};
  const groups = [all, commands, ...keyboard, bangs];
  const results = [...keyboard, commands, bangs];
  let selected = all;
  for (const group of groups) {
    const button = element('button', 'shortcut-filter');
    button.type = 'button';
    button.setAttribute('aria-controls', 'sections');
    group.count = element('span', 'shortcut-count');
    group.count.setAttribute('aria-hidden', 'true');
    button.append(element('span', 'shortcut-name', group.title), group.count);
    button.addEventListener('click', () => {
      selected = group;
      update();
      button.scrollIntoView({block: 'nearest', inline: 'nearest'});
    });
    filters.append(button);
    group.button = button;
  }
  for (const group of results) {
    if (group === commands) root.append(hint);
    for (const {wrap} of group.sections) root.append(wrap);
  }
  root.append(empty);

  function update() {
    const query = search.value.trim() ? terms(search.value) : [];
    const binding = query.some(word => modifierNames.has(word));
    const exact = binding && query.some(word => !modifierNames.has(word));
    all.total = 0;
    for (const group of results) {
      const included = selected === all || selected === group;
      let count = 0;
      for (const {wrap, entries} of group.sections) {
        let shown = 0;
        for (const {row, matches} of entries) {
          row.hidden = !matches(query, binding, exact);
          if (!row.hidden) shown++;
        }
        wrap.hidden = !included || !shown;
        count += shown;
      }
      group.total = count;
      all.total += count;
    }
    for (const {button, count, total} of groups) {
      count.textContent = total;
      const active = selected.button === button;
      button.setAttribute('aria-pressed', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    const count = selected.total;
    empty.hidden = count > 0;
    hint.hidden = !(selected === commands || selected === all) || !commands.total;
    clear.hidden = !search.value;
    surface.armEscape(!clear.hidden);
    status.textContent = count ? t('shortcuts.results', {count}) : empty.textContent;
    root.scrollTop = 0;
  }

  filters.addEventListener('keydown', event => {
    const index = groups.indexOf(selected);
    const next = {ArrowDown: index + 1, ArrowRight: index + 1, ArrowUp: index - 1,
      ArrowLeft: index - 1, Home: 0, End: groups.length - 1}[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const {button} = groups[(next + groups.length) % groups.length];
    button.focus({preventScroll: true});
    button.click();
  });
  function clearSearch() {
    search.value = '';
    update();
    search.focus();
  }
  clear.addEventListener('click', clearSearch);
  surface.onEscape(clearSearch);
  search.addEventListener('input', update);
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });
  update();
  search.focus({preventScroll: true});
})();
