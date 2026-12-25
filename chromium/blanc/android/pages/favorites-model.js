// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// The Android Favorites page's pure rules: sorting, finding a folder by its
// " › " path, search, which folders a Move may go to, and the hash that keeps
// the open folder in the address. No DOM; bookmarks.js draws from these.
(function () {
  const SEPARATOR = ' › ';
  const SORTS = Object.freeze(['newest', 'oldest', 'az', 'za', 'yours']);
  const SORT_KEY = 'blanc.favorites.sort';

  // Search folds in the device's language; a folder's name matches as desktop and Chromium's folder
  // key match it, in no particular language (a Turkish phone would otherwise make I and ı one).
  const fold = text => String(text).toLocaleLowerCase();
  const folderKey = text => String(text).toLowerCase();
  const parts = path => (path ? String(path).split(SEPARATOR) : []);
  const collator = locale => new Intl.Collator(locale || undefined, {sensitivity: 'base', numeric: true});

  function readSort(storage) {
    try {
      const value = storage.getItem(SORT_KEY);
      return SORTS.includes(value) ? value : 'newest';
    } catch {
      return 'newest';
    }
  }

  function writeSort(storage, sort) {
    if (!SORTS.includes(sort)) return;
    try { storage.setItem(SORT_KEY, sort); } catch {}
  }

  function child(folder, name) {
    const wanted = folderKey(name);
    return folder.folders.find(each => folderKey(each.name) === wanted) || null;
  }

  function findFolder(tree, path) {
    let folder = tree;
    for (const name of parts(path)) {
      folder = child(folder, name);
      if (!folder) return null;
    }
    return folder;
  }

  function nearestFolder(tree, path) {
    let folder = tree;
    for (const name of parts(path)) {
      const next = child(folder, name);
      if (!next) break;
      folder = next;
    }
    return folder;
  }

  function sortFolders(folders, locale) {
    const compare = collator(locale);
    return [...folders].sort((a, b) => compare.compare(a.name, b.name));
  }

  function sortFavorites(favorites, sort, locale) {
    const compare = collator(locale);
    const byTitle = (a, b) => compare.compare(a.title, b.title) || compare.compare(a.url, b.url);
    const order = {
      newest: (a, b) => (b.addedAt - a.addedAt) || byTitle(a, b),
      oldest: (a, b) => (a.addedAt - b.addedAt) || byTitle(a, b),
      az: byTitle,
      za: (a, b) => byTitle(b, a),
    }[SORTS.includes(sort) ? sort : 'newest'];
    return [...favorites].sort(order);
  }

  // What a folder shows, in order: {folder} and {favorite} rows. "Your order" is the order inside
  // the folder itself, which Sync keeps as the one chosen on a computer, folders and favorites
  // mixed. Every other sort puts folders first. Chromium's own folders (Bookmarks bar) come after
  // the person's; they have no place (`at`) of their own.
  const fixedRoot = folder => folder.fixed && !folder.path.includes(SEPARATOR);
  function rows(folder, sort, locale) {
    const roots = folder.folders.filter(fixedRoot).map(each => ({folder: each}));
    const own = folder.folders.filter(each => !fixedRoot(each));
    if (sort === 'yours') {
      return [...own.map(each => ({folder: each, at: each.at})), ...folder.favorites.map(each => ({favorite: each, at: each.at}))]
        .sort((a, b) => a.at - b.at).concat(roots);
    }
    return [...sortFolders(own, locale).map(each => ({folder: each})), ...roots,
      ...sortFavorites(folder.favorites, sort, locale).map(each => ({favorite: each}))];
  }

  function crumbs(path) {
    const names = parts(path);
    return [{name: '', path: ''}, ...names.map((name, i) => ({name, path: names.slice(0, i + 1).join(SEPARATOR)}))];
  }

  function search(tree, query, sort, locale) {
    const wanted = fold(String(query || '').trim());
    if (!wanted) return [];
    const hits = [];
    (function walk(folder) {
      for (const {folder: inner, favorite} of rows(folder, 'yours')) {
        if (inner) walk(inner);
        else if (fold(favorite.title).includes(wanted) || fold(favorite.url).includes(wanted)) {
          hits.push({favorite, path: folder.path});
        }
      }
    })(tree);
    if (sort === 'yours') return hits;
    const hitOf = new Map(hits.map(hit => [hit.favorite, hit]));
    return sortFavorites(hits.map(hit => hit.favorite), sort, locale).map(favorite => hitOf.get(favorite));
  }

  // Every folder in drawing order (A to Z at each level), with whether the
  // selection may go there: never into a fixed folder, a moving folder, or
  // anything inside one.
  function moveTargets(tree, moving, locale) {
    const movingPaths = (moving.folders || []).map(folderKey);
    const insideMoving = path => movingPaths.some(each => {
      const p = folderKey(path);
      return p === each || p.startsWith(each + SEPARATOR);
    });
    const targets = [];
    (function walk(folder, depth, underFixed) {
      const fixed = underFixed || folder.fixed;
      targets.push({path: folder.path, name: folder.name, depth, disabled: fixed || insideMoving(folder.path)});
      // Chromium's own folders (Bookmarks bar) after the person's.
      const children = sortFolders(folder.folders, locale).sort((a, b) => Number(!!a.fixed) - Number(!!b.fixed));
      for (const each of children) walk(each, depth + 1, fixed);
    })(tree, 0, false);
    return targets;
  }

  // Whether moving these folders into `target` keeps every path inside them within Chromium's 100
  // units (kFolderMaxLength), so a selection is refused whole rather than moved in part.
  const FOLDER_MAX = 100;
  function movedPathsFit(tree, folders, target) {
    const prefix = target ? target + SEPARATOR : '';
    return folders.every(path => {
      const from = findFolder(tree, path);
      if (!from) return true;
      const cut = path.length - parts(path).pop().length;
      let fits = true;
      (function walk(each) {
        if (prefix.length + each.path.length - cut > FOLDER_MAX) fits = false;
        for (const inner of each.folders) walk(inner);
      })(from);
      return fits;
    });
  }

  // The top level has no fragment at all, so its address stays chrome://blanc/bookmarks.html (an
  // empty URL in pushState drops the fragment).
  const hashFor = path => path ? '#' + encodeURIComponent(path) : '';

  function pathFromHash(hash) {
    const raw = String(hash || '').replace(/^#/, '');
    try { return decodeURIComponent(raw); } catch { return ''; }
  }

  globalThis.BlancFavoritesModel = Object.freeze({
    SEPARATOR, SORTS, readSort, writeSort, findFolder, nearestFolder, sortFolders, rows, fixedRoot, movedPathsFit,
    sortFavorites, crumbs, search, moveTargets, hashFor, pathFromHash,
  });
})();
