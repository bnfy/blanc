// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Blanc for Android's Favorites page: one folder at a time, as Chrome for
// Android draws them (design: docs/superpowers/specs/2026-12-10-android-
// favorites-folders-design.md). Folders lead, then favorites in the chosen
// order; a row's ⋮ opens a bottom menu; a long press selects. Every change
// goes through bowserPages.bookmarks, whose replies are {ok} or {ok: false,
// error}; the tree is read again after each one and when the model changes
// elsewhere (bookmarks.onChanged). Rules with no DOM live in favorites-model.js.
(async () => {
  const {t} = blancI18n;
  const M = globalThis.BlancFavoritesModel;
  const {icon} = globalThis.BlancFavoritesIcons;
  const api = window.bowserPages.bookmarks;
  const locale = blancI18n.formatLocale?.() || document.documentElement.lang || undefined;
  const $ = id => document.getElementById(id);

  // Where Blanc's Island floats (Settings → Island position), as the Start Page learns it: the last
  // answer at once (it shares this origin's storage), then the browser's own (favorites.css makes room).
  const ISLAND_KEY = 'blanc.android.island';
  const placeIsland = value => { document.documentElement.dataset.island = value === 'top' ? 'top' : 'bottom'; };
  try { placeIsland(localStorage.getItem(ISLAND_KEY)); } catch { placeIsland('bottom'); }
  window.blancAndroidIsland = value => {
    placeIsland(value);
    try { localStorage.setItem(ISLAND_KEY, document.documentElement.dataset.island); } catch { /* the mark still applies */ }
  };
  window.chrome?.send?.('blancAndroidIsland', []);

  const els = {
    bar: $('favBar'), back: $('favBack'), title: $('favTitle'), search: $('favSearch'), sort: $('favSort'),
    more: $('favMore'), searchBar: $('favSearchBar'), searchClose: $('favSearchClose'),
    searchInput: $('favSearchInput'), selectBar: $('favSelectBar'), selClose: $('favSelClose'),
    selCount: $('favSelCount'), selMove: $('favSelMove'), selRemove: $('favSelRemove'), path: $('favPath'),
    list: $('favList'), sheet: $('favSheet'), sheetTitle: $('favSheetTitle'), sheetItems: $('favSheetItems'),
    picker: $('favPicker'), pickerClose: $('favPickerClose'), pickerList: $('favPickerList'),
    pickerNew: $('favPickerNew'), pickerMove: $('favPickerMove'), dialog: $('favDialog'),
    dialogForm: $('favDialogForm'), dialogTitle: $('favDialogTitle'), nameLabel: $('favNameLabel'),
    nameText: $('favNameText'), nameInput: $('favNameInput'), urlLabel: $('favUrlLabel'),
    urlInput: $('favUrlInput'), dialogError: $('favDialogError'), dialogCancel: $('favDialogCancel'),
    dialogOk: $('favDialogOk'), undo: $('favUndo'), undoText: $('favUndoText'), undoBtn: $('favUndoBtn'),
    status: $('favStatus'),
  };

  for (const [button, name] of [[els.back, 'arrow-left'], [els.search, 'search'], [els.sort, 'list-filter'],
    [els.more, 'more-vertical'], [els.searchClose, 'arrow-left'], [els.selClose, 'x'], [els.selMove, 'move'],
    [els.selRemove, 'trash'], [els.pickerClose, 'x']]) {
    button.append(icon(name));
  }

  els.title.tabIndex = -1; // where focus lands when a folder opens
  let tree = {path: '', name: '', fixed: false, folders: [], favorites: []};
  let current = M.pathFromHash(location.hash);
  let sort = M.readSort(localStorage);
  let query = '';
  let searching = false;
  const selection = new Map(); // key -> {kind, path | id}
  let lastFocus = null;

  const announce = text => { els.status.textContent = ''; els.status.textContent = text; };
  const keyOf = (kind, value) => `${kind}:${value}`;
  const countIn = folder => folder.favorites.length + folder.folders.reduce((n, each) => n + countIn(each), 0);
  const hostOf = url => { try { return new URL(url).host || url; } catch { return url; } };
  const findFavorite = id => {
    let hit = null;
    (function walk(folder) {
      for (const each of folder.favorites) if (each.id === id) hit = {favorite: each, path: folder.path};
      if (!hit) for (const each of folder.folders) walk(each);
    })(tree);
    return hit;
  };

  function errorText(error, about) {
    switch (error) {
      case 'too-long': return t('favorites.manager.error.tooLong');
      case 'cycle': return t('favorites.manager.error.cycle');
      case 'invalid': return t('favorites.manager.error.invalid');
      case 'missing': return about === 'favorite' ? t('favorites.manager.error.favoriteMissing') : t('favorites.manager.error.missing');
      case 'exists': return t('favorites.manager.error.exists');
      case 'invalid-url': return t('favorites.manager.error.invalidUrl');
      case 'fixed': return t('android.favorites.error.fixed');
      case 'stale': return t('android.favorites.undoFailed');
      default: return t('android.favorites.error.failed');
    }
  }

  // Calls the bridge; a refusal or a broken call is a reply with an error.
  async function call(method, ...args) {
    try {
      const reply = await api[method](...args);
      return reply && typeof reply === 'object' ? reply : {ok: false, error: 'failed'};
    } catch {
      return {ok: false, error: 'failed'};
    }
  }

  // --- Layers. Each sheet, picker, dialog, search and selection is a history
  // entry, so Android's Back closes the top one before it leaves a folder.
  const layers = [];
  // While the bottom menu or the Move picker is up, nothing behind it takes focus or a tap, as
  // behind the name dialog (a modal <dialog>).
  const page = document.querySelector('main');
  const keepFocusIn = () => { page.inert = !els.sheet.hidden || !els.picker.hidden; };
  function openLayer(name, close) {
    layers.push({name, close});
    history.pushState({folder: current, layer: layers.length, depth: pushed}, '', M.hashFor(current));
    keepFocusIn();
  }
  // Resolves once Back has closed the layer, so whatever opens next lands
  // on top of the right history entry.
  const settling = [];
  function closeLayer(name) {
    if (!layers.length || layers[layers.length - 1].name !== name) return Promise.resolve();
    return new Promise(resolve => { settling.push(resolve); history.back(); });
  }
  const hasLayer = name => layers.some(layer => layer.name === name);
  window.addEventListener('popstate', event => {
    const depth = event.state?.layer || 0;
    // Each layer's close puts focus back behind it, so the page is live again first.
    while (layers.length > depth) { page.inert = false; layers.pop().close(); }
    keepFocusIn();
    for (const resolve of settling.splice(0)) resolve();
    if (!layers.length) {
      // How many folders deep this page is comes with the entry: closing a menu leaves it as it was.
      pushed = event.state?.depth || 0;
      const wanted = M.pathFromHash(location.hash);
      if (wanted !== current) { current = wanted; render({focusTop: true}); }
    }
  });

  let pushed = 0; // folders this page opened, so its back arrow can be Android's Back
  function go(path) {
    if (layers.length) return;
    pushed++;
    current = path;
    history.pushState({folder: path, layer: 0, depth: pushed}, '', M.hashFor(path));
    render({focusTop: true});
    window.scrollTo(0, 0);
  }

  // --- Drawing.
  function render({focusTop = false, keepScroll = false} = {}) {
    const folder = M.nearestFolder(tree, current);
    if (folder.path !== current) {
      current = folder.path;
      history.replaceState({...history.state, folder: current}, '', M.hashFor(current));
    }
    const scroll = window.scrollY;
    const atRoot = !current;
    els.back.hidden = atRoot;
    els.title.textContent = atRoot ? t('pagesNav.bookmarks') : folder.name;
    // This script names the page, so the language pass never renames it.
    els.title.dataset.i18nIgnore = '';
    document.title = els.title.textContent;
    els.more.disabled = false;
    drawPath(folder);
    els.list.replaceChildren();
    document.querySelector('.fav-empty')?.remove();
    els.list.setAttribute('role', 'list');
    if (searching) drawSearch();
    else drawFolder(folder);
    document.body.classList.toggle('fav-selecting', selection.size > 0);
    if (keepScroll) window.scrollTo(0, scroll);
    if (focusTop) els.title.focus({preventScroll: true});
  }

  function drawPath(folder) {
    els.path.replaceChildren();
    if (searching) return;
    const sortName = t(`android.favorites.sort.${sort === 'az' ? 'az' : sort === 'za' ? 'za' : sort}`);
    if (current) {
      const crumbs = M.crumbs(folder.path);
      crumbs.forEach((crumb, i) => {
        if (i) {
          const sep = document.createElement('span');
          sep.className = 'fav-crumb-sep';
          sep.setAttribute('aria-hidden', 'true');
          sep.textContent = '›';
          els.path.append(sep);
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'fav-crumb';
        button.textContent = i ? crumb.name : t('pagesNav.bookmarks');
        if (i) button.dataset.i18nIgnore = '';
        if (i === crumbs.length - 1) button.setAttribute('aria-current', 'page');
        else button.addEventListener('click', () => go(crumb.path));
        els.path.append(button);
      });
    }
    const order = document.createElement('span');
    order.className = 'fav-path-sort';
    order.textContent = (current ? '· ' : '') + sortName;
    els.path.append(order);
  }

  function drawFolder(folder) {
    // Chromium's own folders (Bookmarks bar) after the person's.
    const folders = M.sortFolders(folder.folders, locale).sort((x, y) => isFixedRoot(x) - isFixedRoot(y));
    const favorites = M.sortFavorites(folder.favorites, sort, locale);
    for (const each of folders) els.list.append(folderRow(each));
    for (const each of favorites) els.list.append(favoriteRow(each, null));
    if (!folders.length && !favorites.length) {
      els.list.removeAttribute('role');
      empty(current ? t('favorites.manager.emptyFolder') : t('android.favorites.empty'));
    }
  }

  function drawSearch() {
    const hits = M.search(tree, query, sort, locale);
    for (const hit of hits) els.list.append(favoriteRow(hit.favorite, hit.path));
    if (query.trim() && !hits.length) {
      els.list.removeAttribute('role');
      empty(t('favorites.manager.noResults'));
    }
    if (query.trim()) announce(t('favorites.manager.results', {count: hits.length}));
  }

  function empty(text) {
    const note = document.createElement('p');
    note.className = 'fav-empty';
    note.textContent = text;
    els.list.after(note);
  }

  function baseRow(kind, key, name, sub) {
    const row = document.createElement('div');
    row.className = 'fav-row';
    row.dataset.kind = kind;
    row.dataset.key = key;
    row.setAttribute('role', 'listitem');
    const text = document.createElement('div');
    text.className = 'fav-text';
    text.dataset.i18nIgnore = '';
    const title = document.createElement('div');
    title.className = 'fav-name';
    title.textContent = name;
    const line = document.createElement('div');
    line.className = 'fav-sub';
    line.textContent = sub;
    text.append(title, line);
    const lead = document.createElement('span');
    lead.className = 'fav-lead';
    lead.setAttribute('aria-hidden', 'true');
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'fav-icon-btn fav-row-more';
    more.setAttribute('aria-haspopup', 'dialog');
    more.setAttribute('aria-label', t('favorites.manager.more', {title: name}));
    more.append(icon('more-vertical'));
    row.append(lead, text, more);
    if (selection.has(key)) row.classList.add('selected');
    return {row, lead, text, more};
  }

  // Bookmarks bar and the other folders Chromium keeps can be opened but not
  // changed; folders inside them can only move out.
  const isFixedRoot = folder => folder.fixed && !folder.path.includes(M.SEPARATOR);

  function folderRow(folder) {
    const key = keyOf('folder', folder.path);
    const {row, lead, text, more} = baseRow('folder', key, folder.name, t('favorites.manager.items', {count: countIn(folder)}));
    lead.append(icon(selection.has(key) ? 'check' : 'folder'));
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'fav-visually-hidden';
    open.textContent = t('android.favorites.folderRow', {name: folder.name});
    row.prepend(open);
    wireRow(row, () => go(folder.path), {kind: 'folder', path: folder.path, root: isFixedRoot(folder)});
    if (isFixedRoot(folder)) more.remove();
    else more.addEventListener('click', event => { event.stopPropagation(); folderMenu(folder, more); });
    return row;
  }

  function favoriteRow(favorite, where) {
    const key = keyOf('favorite', favorite.id);
    const sub = where === null ? hostOf(favorite.url) : (where ? where : t('pagesNav.bookmarks'));
    const {row, lead, more} = baseRow('favorite', key, favorite.title || favorite.url, sub);
    lead.append(selection.has(key) ? icon('check') : window.blancRowIcon.rowIcon(document, favorite.url, favorite.favicon));
    const link = document.createElement('a');
    link.className = 'fav-visually-hidden';
    link.href = favorite.url;
    link.textContent = favorite.title || favorite.url;
    link.dataset.i18nIgnore = '';
    row.prepend(link);
    wireRow(row, () => { location.href = favorite.url; }, {kind: 'favorite', id: favorite.id});
    more.addEventListener('click', event => { event.stopPropagation(); favoriteMenu(favorite, more); });
    return row;
  }

  // A tap opens (or, while selecting, toggles); a 500 ms press that moves
  // less than 10 px starts selecting with this row.
  function wireRow(row, open, item) {
    let timer = 0;
    let start = null;
    let longPressed = false;
    const cancel = () => { clearTimeout(timer); timer = 0; row.classList.remove('pressed'); };
    row.addEventListener('pointerdown', event => {
      if (event.target.closest('.fav-row-more')) return;
      longPressed = false;
      start = {x: event.clientX, y: event.clientY};
      row.classList.add('pressed');
      timer = setTimeout(() => {
        timer = 0;
        longPressed = true;
        row.classList.remove('pressed');
        navigator.vibrate?.(10);
        toggle(item);
      }, 500);
    });
    row.addEventListener('pointermove', event => {
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 10) cancel();
    });
    row.addEventListener('pointerup', cancel);
    row.addEventListener('pointercancel', cancel);
    row.addEventListener('contextmenu', event => event.preventDefault());
    row.addEventListener('click', event => {
      if (event.target.closest('.fav-row-more')) return;
      event.preventDefault();
      if (longPressed) { longPressed = false; return; }
      if (selection.size) toggle(item);
      else open();
    });
  }

  // --- Selection.
  function toggle(item) {
    const key = item.kind === 'folder' ? keyOf('folder', item.path) : keyOf('favorite', item.id);
    if (item.kind === 'folder' && item.root) return;
    const starting = selection.size === 0;
    if (selection.has(key)) selection.delete(key);
    else selection.set(key, item);
    if (starting && selection.size) openLayer('select', endSelection);
    if (!selection.size) { closeLayer('select'); return; }
    drawSelection();
    render({keepScroll: true});
  }
  function drawSelection() {
    const on = selection.size > 0;
    els.bar.hidden = on || searching;
    els.searchBar.hidden = on || !searching;
    els.selectBar.hidden = !on;
    els.selCount.textContent = t('favorites.manager.selected', {count: selection.size});
    const hasFolder = [...selection.values()].some(item => item.kind === 'folder');
    els.selRemove.disabled = hasFolder;
    if (on) announce(els.selCount.textContent);
  }
  function endSelection() {
    selection.clear();
    drawSelection();
    render({keepScroll: true});
  }
  els.selClose.addEventListener('click', () => closeLayer('select'));
  els.selMove.addEventListener('click', () => openPicker([...selection.values()], els.selMove));
  els.selRemove.addEventListener('click', async () => {
    const ids = [...selection.values()].filter(item => item.kind === 'favorite').map(item => item.id);
    if (!ids.length) return;
    await closeLayer('select');
    const reply = await call('removeMany', ids);
    if (!reply.ok) { announce(errorText(reply.error, 'favorite')); return; }
    showUndo(t('android.favorites.removed', {count: reply.removed ?? ids.length}));
    await refresh();
  });

  // --- Search.
  els.search.addEventListener('click', () => {
    searching = true;
    query = '';
    els.searchInput.value = '';
    els.bar.hidden = true;
    els.searchBar.hidden = false;
    openLayer('search', endSearch);
    render();
    els.searchInput.focus();
  });
  function endSearch() {
    searching = false;
    query = '';
    els.searchBar.hidden = true;
    els.bar.hidden = selection.size > 0;
    render();
    els.search.focus({preventScroll: true});
  }
  els.searchClose.addEventListener('click', () => closeLayer('search'));
  els.searchInput.addEventListener('input', () => { query = els.searchInput.value; render(); });

  // --- The bottom menu.
  function openSheet(title, items, anchor) {
    lastFocus = anchor;
    els.sheetTitle.textContent = title || '';
    els.sheetTitle.toggleAttribute('data-i18n-ignore', !!title);
    if (title) els.sheet.setAttribute('aria-labelledby', 'favSheetTitle');
    else els.sheet.removeAttribute('aria-labelledby');
    els.sheetItems.replaceChildren();
    const role = items.some(item => item.checked !== undefined) ? 'menuitemradio' : 'menuitem';
    els.sheetItems.setAttribute('role', 'menu');
    for (const item of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'fav-sheet-item';
      button.setAttribute('role', role);
      if (item.checked !== undefined) button.setAttribute('aria-checked', String(item.checked));
      if (item.icon) button.append(icon(item.icon));
      const label = document.createElement('span');
      label.textContent = item.label;
      button.append(label);
      if (item.checked !== undefined) {
        const mark = icon('check');
        mark.classList.add('fav-check');
        button.append(mark);
      }
      button.disabled = !!item.disabled;
      button.addEventListener('click', async () => {
        await closeLayer('sheet');
        item.run();
      });
      els.sheetItems.append(button);
    }
    els.sheet.hidden = false;
    openLayer('sheet', () => {
      els.sheet.hidden = true;
      lastFocus?.focus?.({preventScroll: true});
    });
    els.sheetItems.querySelector('button:not(:disabled)')?.focus();
  }
  els.sheet.addEventListener('click', event => { if (event.target === els.sheet) closeLayer('sheet'); });

  function favoriteMenu(favorite, anchor) {
    openSheet(favorite.title || favorite.url, [
      {icon: 'external-link', label: t('favorites.manager.openNewTab'), run: () => window.open(favorite.url, '_blank')},
      {icon: 'square-pen', label: t('favorites.manager.edit'), run: () => editFavorite(favorite, anchor)},
      {icon: 'move', label: t('favorites.manager.moveTo'), run: () => openPicker([{kind: 'favorite', id: favorite.id}], anchor)},
      {icon: 'list-checks', label: t('android.favorites.select'), run: () => toggle({kind: 'favorite', id: favorite.id})},
      {icon: 'trash', label: t('favorites.manager.remove'), run: () => removeFavorites([favorite.id])},
    ], anchor);
  }

  function folderMenu(folder, anchor) {
    const fixed = folder.fixed;
    openSheet(folder.name, [
      {icon: 'pencil', label: t('favorites.manager.rename'), disabled: fixed, run: () => renameFolder(folder, anchor)},
      {icon: 'move', label: t('favorites.manager.moveTo'), run: () => openPicker([{kind: 'folder', path: folder.path}], anchor)},
      {icon: 'list-checks', label: t('android.favorites.select'), run: () => toggle({kind: 'folder', path: folder.path})},
      {icon: 'trash', label: t('favorites.manager.deleteFolder'), disabled: fixed, run: () => deleteFolder(folder)},
    ], anchor);
  }

  els.sort.addEventListener('click', () => openSheet(t('android.favorites.sort'), M.SORTS.map(each => ({
    label: t(`android.favorites.sort.${each}`),
    checked: each === sort,
    run: () => { sort = each; M.writeSort(localStorage, sort); render({keepScroll: true}); },
  })), els.sort));

  els.more.addEventListener('click', () => {
    const here = M.nearestFolder(tree, current);
    openSheet('', [
      {icon: 'folder-plus', label: t('favorites.manager.newFolder'), disabled: here.fixed,
        run: () => askName({title: t('favorites.manager.newFolder'), ok: t('android.favorites.create'), value: '',
          anchor: els.more, submit: async name => {
            const reply = await call('createFolder', current, name);
            if (reply.ok) await refresh();
            return reply;
          }})},
      {icon: 'list-checks', label: t('android.favorites.select'), disabled: !(here.favorites.length || here.folders.some(f => !isFixedRoot(f))),
        run: () => {
          const first = M.sortFavorites(here.favorites, sort, locale)[0];
          if (first) toggle({kind: 'favorite', id: first.id});
          else {
            const folder = M.sortFolders(here.folders, locale).find(f => !isFixedRoot(f));
            if (folder) toggle({kind: 'folder', path: folder.path});
          }
        }},
    ], els.more);
  });

  // --- Changes.
  async function removeFavorites(ids) {
    const reply = await call('removeMany', ids);
    if (!reply.ok) { announce(errorText(reply.error, 'favorite')); return; }
    showUndo(t('android.favorites.removed', {count: reply.removed ?? ids.length}));
    await refresh();
  }

  async function deleteFolder(folder) {
    const reply = await call('removeFolder', folder.path);
    if (!reply.ok) { announce(errorText(reply.error)); return; }
    showUndo(t('android.favorites.folderDeleted', {folder: folder.name}));
    await refresh();
  }

  function renameFolder(folder, anchor) {
    askName({title: t('favorites.manager.rename'), ok: t('favorites.manager.editSave'), value: folder.name, anchor,
      submit: async name => {
        const reply = await call('renameFolder', folder.path, name);
        if (reply.ok) {
          // Renaming the folder that's open, or one above it, moves the page with it.
          const old = folder.path;
          if (current === old || current.startsWith(old + M.SEPARATOR)) {
            current = reply.path + current.slice(old.length);
            history.replaceState({...history.state, folder: current}, '', M.hashFor(current));
          }
          await refresh();
        }
        return reply;
      }});
  }

  function editFavorite(favorite, anchor) {
    askName({title: t('favorites.manager.editTitle'), ok: t('favorites.manager.editSave'), value: favorite.title,
      url: favorite.url, anchor,
      submit: async (title, url) => {
        const reply = await call('edit', favorite.id, {title, url});
        if (reply.ok) await refresh();
        return {...reply, about: 'favorite'};
      }});
  }

  // The name (and address) dialog. A live refresh never closes it or clears
  // what's typed; the keyboard keeps the field in view.
  function askName({title, ok, value, url, anchor, submit}) {
    lastFocus = anchor;
    els.dialogTitle.textContent = title;
    els.dialogOk.textContent = ok;
    els.nameText.textContent = t(url === undefined ? 'favorites.manager.newFolderPlaceholder' : 'favorites.manager.editName');
    els.nameInput.value = value || '';
    els.urlLabel.hidden = url === undefined;
    els.urlInput.value = url || '';
    els.dialogError.textContent = '';
    els.dialog.onsubmit = async event => {
      event.preventDefault();
      const name = els.nameInput.value.trim();
      if (url === undefined && !name) { els.nameInput.focus(); return; }
      els.dialogOk.disabled = true;
      const reply = await submit(name, els.urlInput.value.trim());
      els.dialogOk.disabled = false;
      if (reply.ok) { closeLayer('dialog'); return; }
      els.dialogError.textContent = errorText(reply.error, reply.about);
      (reply.error === 'invalid-url' || reply.error === 'exists' ? els.urlInput : els.nameInput).focus();
    };
    els.dialog.showModal();
    openLayer('dialog', () => {
      els.dialog.close();
      lastFocus?.focus?.({preventScroll: true});
    });
    els.nameInput.focus();
    els.nameInput.select();
  }
  els.dialog.addEventListener('cancel', event => { event.preventDefault(); closeLayer('dialog'); });
  els.dialogCancel.addEventListener('click', () => closeLayer('dialog'));
  for (const input of [els.nameInput, els.urlInput]) {
    input.addEventListener('focus', () => setTimeout(() => input.scrollIntoView({block: 'nearest'}), 300));
  }

  // --- The Move picker: every folder; the selection can't go into itself,
  // into a fixed folder, or into a folder it's moving.
  let moving = [];
  let target = '';
  let origin = null; // where everything being moved already is, if one place
  function openPicker(items, anchor) {
    lastFocus = anchor;
    moving = items;
    const here = items.length === 1 && items[0].kind === 'favorite' ? findFavorite(items[0].id)?.path ?? current : current;
    target = here;
    const places = new Set(items.map(item => item.kind === 'favorite'
      ? findFavorite(item.id)?.path : item.path.slice(0, Math.max(0, item.path.lastIndexOf(M.SEPARATOR)))));
    origin = places.size === 1 ? [...places][0] : null;
    drawPicker();
    els.picker.hidden = false;
    openLayer('picker', () => {
      els.picker.hidden = true;
      lastFocus?.focus?.({preventScroll: true});
    });
    els.pickerList.querySelector('[aria-selected="true"]')?.scrollIntoView({block: 'center'});
    els.pickerList.querySelector('[aria-selected="true"]')?.focus({preventScroll: true});
  }
  function drawPicker() {
    const folders = moving.filter(item => item.kind === 'folder').map(item => item.path);
    const targets = M.moveTargets(tree, {folders}, locale);
    if (!targets.some(each => each.path === target && !each.disabled)) target = '';
    els.pickerList.replaceChildren();
    for (const each of targets) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'fav-target';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(each.path === target));
      button.style.setProperty('--fav-depth', String(each.depth));
      button.disabled = each.disabled;
      button.append(icon('folder'));
      const name = document.createElement('span');
      name.className = 'fav-target-name';
      name.textContent = each.depth ? each.name : t('pagesNav.bookmarks');
      if (each.depth) name.dataset.i18nIgnore = '';
      const mark = icon('check');
      mark.classList.add('fav-check');
      button.append(name, mark);
      button.addEventListener('click', () => { target = each.path; drawPicker(); });
      els.pickerList.append(button);
    }
    const chosen = targets.find(each => each.path === target);
    els.pickerMove.textContent = t('android.favorites.moveHere', {folder: chosen?.depth ? chosen.name : t('pagesNav.bookmarks')});
    els.pickerNew.disabled = !!chosen?.disabled;
    els.pickerMove.disabled = !chosen || chosen.disabled || (origin !== null && origin.toLocaleLowerCase() === target.toLocaleLowerCase());
  }
  els.pickerClose.addEventListener('click', () => closeLayer('picker'));
  els.pickerNew.addEventListener('click', () => askName({
    title: t('favorites.manager.newFolder'), ok: t('android.favorites.create'), value: '', anchor: els.pickerNew,
    submit: async name => {
      const reply = await call('createFolder', target, name);
      if (reply.ok) { await refresh(); target = reply.path; drawPicker(); }
      return reply;
    }}));
  els.pickerMove.addEventListener('click', async () => {
    const ids = moving.filter(item => item.kind === 'favorite').map(item => item.id);
    const folders = moving.filter(item => item.kind === 'folder').map(item => item.path);
    // Checked before anything moves, so a selection never moves in part.
    if (!M.movedPathsFit(tree, folders, target)) { announce(errorText('too-long')); return; }
    let reply = {ok: true};
    if (ids.length) reply = await call('move', ids, target);
    for (const path of folders) {
      if (!reply.ok) break;
      reply = await call('moveFolder', path, target);
    }
    if (!reply.ok) { announce(errorText(reply.error)); await refresh(); drawPicker(); return; }
    await closeLayer('picker');
    await closeLayer('select');
    await refresh();
  });

  // --- Undo: five seconds, the newest change only.
  let undoTimer = 0;
  function showUndo(text) {
    clearTimeout(undoTimer);
    els.undoText.textContent = text;
    els.undoBtn.disabled = false;
    els.undo.hidden = false;
    announce(text);
    undoTimer = setTimeout(() => { els.undo.hidden = true; }, 5000);
  }
  els.undoBtn.addEventListener('click', async () => {
    els.undoBtn.disabled = true;
    clearTimeout(undoTimer);
    const reply = await call('undo');
    if (reply.ok) {
      els.undo.hidden = true;
      await refresh();
      return;
    }
    els.undoText.textContent = errorText(reply.error === 'stale' ? 'stale' : reply.error);
    announce(els.undoText.textContent);
    undoTimer = setTimeout(() => { els.undo.hidden = true; }, 5000);
  });

  // --- Reading the tree.
  async function refresh() {
    const next = await api.tree().catch(() => null);
    if (!next || !Array.isArray(next.folders)) return;
    tree = next;
    // Selected things that are gone drop out of the selection.
    for (const [key, item] of selection) {
      const alive = item.kind === 'folder' ? M.findFolder(tree, item.path) : findFavorite(item.id);
      if (!alive) selection.delete(key);
    }
    if (hasLayer('select') && !selection.size) closeLayer('select');
    else if (selection.size) drawSelection();
    render({keepScroll: true});
    if (!els.picker.hidden) drawPicker();
  }

  els.back.addEventListener('click', () => {
    if (pushed > 0) { history.back(); return; }
    const crumbs = M.crumbs(current);
    current = crumbs.length > 1 ? crumbs[crumbs.length - 2].path : '';
    history.replaceState({folder: current, layer: 0, depth: 0}, '', M.hashFor(current));
    render({focusTop: true});
  });

  window.bowserPages.bookmarks.onChanged?.(() => { refresh(); });
  history.replaceState({folder: current, layer: 0, depth: 0}, '', M.hashFor(current));
  await refresh();
})();
