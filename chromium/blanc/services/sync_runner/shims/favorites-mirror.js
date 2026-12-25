// Keeps a fork's bookmark folders and shipping's Favorites layout alike: the order a person chose
// inside a folder, and the folders that hold nothing. Chromium's bookmark model is the fork's
// truth, so the browser describes its folders, this compares them with shipping's tree and with
// what the two last agreed, writes what changed here into the layout through shipping's own
// functions, and answers with what to change there. Clocks are shipping's alone.
// Design: docs/superpowers/specs/2026-12-24-fork-favorites-layout-sync-design.md.
const fs = __require('shim:fs');
const tree = () => __require('src/main/favorites-tree.js');
const model = () => __require('src/main/favorites-layout-model.js');
const store = () => __require('src/main/favorites-layout.js');
const bookmarks = () => __require('src/main/bookmarks.js');
const sync = () => __require('src/main/sync.js');
const FILE = '/sync/favorites-mirror.json';
// The order a folder had when this run began, and the newest few after it.
const MAX_ORDERS = 4;
// Chromium has surely saved a change by then: it writes its bookmarks a few seconds after one.
const SETTLE_MILLIS = 10_000;

// {account, saved: {url: folder key}, left: [folder key], created: [folder key], applied: run, token,
//  keys: {uuid: order key} of the favorites in ordered folders, folders: {uuid: row}}. A row: {path, order: [uuid], stamp, ordered, run, confirmed, had, and
//  when they apply: orders, quiet, waiting, gone, was: {folder key it had before a rename here: when}}.
// removed: {uuid: {key, run, gone}} of the folders removed here, by Sync or a person, until a later run
// has seen them absent. Losing the file publishes nothing.
let state;
function load() {
  if (state === undefined) { try { state = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { state = null; } }
  return state;
}
let written;
function save() {
  const text = JSON.stringify(state);
  if (text !== written) fs.writeFileSync(FILE, text);
  written = text;
}

const itemKey = item => tree().pathKey(tree().storedPath(item.folder));
const stampOf = entry => entry ? `${entry.at}:${entry.tie}` : '';
const clockOf = stamp => Number.parseInt(stamp, 10) || 0;
/** Whether two orders agree on everything both hold. */
function agrees(a, b) {
  const inA = new Set(a), inB = new Set(b), left = a.filter(id => inB.has(id)), right = b.filter(id => inA.has(id));
  return left.every((id, at) => id === right[at]);
}
/** Puts `id` after whichever of the items before it in `order` is already placed, or first. */
function place(placed, held, order, at) {
  let before = at - 1;
  while (before >= 0 && !held.has(order[before])) before--;
  placed.splice(before < 0 ? 0 : placed.indexOf(order[before]) + 1, 0, order[at]);
  held.add(order[at]);
}

/** Something here was taken out of this folder, so it and those around it stay even if empty. */
function leave(key) {
  const segments = tree().splitPath(key), left = new Set(state.left);
  for (let depth = 1; depth <= segments.length; depth++) left.add(tree().joinPath(segments.slice(0, depth)));
  state.left = [...left];
}

// What this device's own calls did to Favorites. A favorite with no note here arrived through
// Sync, and so did the emptying of a folder: neither is a person's doing on this device.
const NOTED = new Set(['bookmarks.mergeFromSync', 'bookmarks.saveFavorite', 'bookmarks.setBookmarkFolder',
  'bookmarks.removeBookmark', 'phone.saveFavorite', 'phone.moveFavorite', 'phone.removeFavorite']);
const folders = () => new Map(bookmarks().listBookmarks().map(item => [item.url, itemKey(item)]));
const watch = method => (NOTED.has(method) && load() ? folders() : null);
function note(before) {
  if (!before) return;
  const after = folders();
  for (const [url, key] of after) if (before.get(url) !== key) state.saved[url] = key;
  for (const [url, key] of before) {
    if (after.get(url) === key) continue;
    if (!after.has(url)) delete state.saved[url];
    leave(key);
  }
  save();
}

/** The described folders Sync can name, by id, each before what is inside it. One whose path is
 * too long, or another folder's, is left out with everything under it. */
function describe({root, folders: described}) {
  const {cleanSegment, joinPath, pathKey, MAX_PATH} = tree();
  const all = new Map(described.map(folder => [folder.id, folder])), nodes = new Map(), keys = new Set();
  const walk = (id, segments) => {
    const folder = all.get(id), path = joinPath(segments), key = pathKey(path);
    if (!folder || nodes.has(id) || keys.has(key) || (path !== null && path.length > MAX_PATH)) return;
    keys.add(key);
    nodes.set(id, {id, path, key, name: segments.at(-1), children: folder.children});
    for (const child of folder.children) {
      const name = child.folder ? cleanSegment(all.get(child.id)?.name) : null;
      if (name !== null) walk(child.id, [...segments, name]);
    }
  };
  walk(root, []);
  return nodes;
}

/** Shipping's tree by folder key, parents first. */
function shippingTree() {
  const byKey = new Map();
  const walk = node => {
    byKey.set(node.key, node);
    for (const child of node.children) if (child.kind === 'folder') walk(child.folder);
  };
  walk(bookmarks().getTree());
  return byKey;
}
const holdsFavorite = node => node.children.some(child => child.kind === 'favorite' || holdsFavorite(child.folder));

function mirror(native) {
  const answer = {token: null, create: [], remove: [], order: []};
  if (!sync().status().enabled) return answer;
  const {isWithin, pathKey, splitPath, joinPath, favoriteChildKey, folderChildKey} = tree();
  const {layoutEntry, movePrefix, removeFolderEntry, ensureFolder, setFolderOrders} = model();
  const account = sync().sharedContext().accountId;
  const first = load()?.account !== account;
  if (first) state = {account, saved: {}, left: [], created: [], token: 0, keys: {}, folders: {}};
  const rows = state.folders, run = native.run;
  const nodes = describe(native);
  const clock = {at: Date.now(), tie: __require('shim:crypto').randomUUID()};
  const items = bookmarks().listBookmarks(), byAddress = new Map();
  for (const item of items) {
    let address = item.url;
    try { address = new URL(item.url).href; } catch { /* kept as it is */ }
    if (!byAddress.has(address)) byAddress.set(address, item);
  }
  let layout = store().getLayout();

  // Folders removed here. One that is back in a later run lost its removal with Chromium's unsaved
  // bookmark file; one that is back in the same run was put back by a person.
  const removed = new Map(Object.entries(state.removed ?? {}));
  for (const [id, was] of removed) {
    if (nodes.has(id) ? was.gone && was.run === run : was.run !== run) removed.delete(id);
    else if (!nodes.has(id)) was.gone = true;
  }

  // What other devices changed since the last pass, read before this one writes anything. An entry
  // older than the one agreed means the layout's own save was lost, not that anybody changed it.
  const changed = new Set(), behind = new Set();
  for (const [id, row] of Object.entries(rows)) {
    const stamp = stampOf(layoutEntry(layout, row.path));
    if (stamp === row.stamp) continue;
    (clockOf(stamp) < clockOf(row.stamp) ? behind : changed).add(id);
  }

  // Back at a place it had before a rename or move in the last run: Chromium lost that. Its favorites
  // are at the new place already, so this folder and those in it are leftovers. If they went back
  // to the old place with it, it is a rename like any other.
  const before = new Map(Object.entries(rows).map(([id, row]) => [id, pathKey(row.path)]));
  const leftovers = [...nodes.values()].filter(({id, key}) => rows[id] && rows[id].run !== run && before.get(id) !== key &&
    Object.hasOwn(rows[id].was ?? {}, key) && !items.some(item => isWithin(itemKey(item), key)));
  for (const {id, key} of nodes.values()) {
    if (!rows[id] || !leftovers.some(each => isWithin(key, each.key))) continue;
    removed.set(id, {key, run: rows[id].run, gone: true});
    delete rows[id];
  }

  // Renamed or moved here, outermost first: what is inside follows its folder. A folder whose new
  // place still belongs to one that is about to move waits for it; two that trade places go
  // through a name no folder has, which leaves the layout again below.
  const moved = new Set(), BETWEEN = '\ue000';
  const move = (from, to) => {
    const depth = splitPath(from).length, follow = path => joinPath([...splitPath(to), ...splitPath(path).slice(depth)]);
    leave(tree().parentPath(pathKey(from)));
    layout = movePrefix(layout, from, to, clock);
    for (const row of Object.values(rows)) if (row.path !== null && isWithin(row.path, from)) row.path = follow(row.path);
    state.left = state.left.map(key => (isWithin(key, from) ? pathKey(follow(key)) : key));
  };
  for (;;) {
    const waiting = Object.entries(rows).filter(([id, row]) => row.path !== null && nodes.has(id) && nodes.get(id).key !== pathKey(row.path))
      .sort((a, b) => splitPath(a[1].path).length - splitPath(b[1].path).length);
    if (!waiting.length) break;
    for (const [id] of waiting) moved.add(id);
    const free = waiting.find(([id]) => !waiting.some(([other, row]) => other !== id && isWithin(nodes.get(id).key, row.path)));
    if (free) { move(free[1].path, nodes.get(free[0]).path); continue; }
    const [id, row] = waiting.find(([, each]) => !tree().leafName(each.path).startsWith(BETWEEN));
    move(row.path, joinPath([...splitPath(row.path).slice(0, -1), BETWEEN + waiting.findIndex(([each]) => each === id)]));
  }
  if (moved.size) layout = {version: 1, folders: Object.fromEntries(Object.entries(layout.folders).filter(([key]) => !key.includes(BETWEEN)))};

  // Deleted here, or renamed to something Sync can't name. A folder first seen last run and missing now was never saved by Chromium, so
  // nobody deleted it. One that Sync still has favorites in waits for them to go.
  const here = new Map([...nodes.values()].map(node => [node.key, node]));
  for (const [id, row] of Object.entries(rows)) {
    if (nodes.has(id)) continue;
    const lost = row.run !== run && !row.confirmed;
    if (!lost && !here.has(pathKey(row.path))) {
      if (items.some(item => isWithin(itemKey(item), row.path))) continue;
      const entry = layoutEntry(layout, row.path);
      if (entry && !entry.gone) layout = removeFolderEntry(layout, row.path, clock);
      leave(tree().parentPath(pathKey(row.path)));
      removed.set(id, {key: pathKey(row.path), run, gone: true});
    }
    delete rows[id];
  }
  // Made here for Sync since the last pass, and gone again already.
  for (const key of state.applied === run ? state.created : []) {
    const entry = layoutEntry(layout, key);
    if (entry && !entry.gone && !here.has(key) && !items.some(item => isWithin(itemKey(item), key))) {
      layout = removeFolderEntry(layout, entry.path, clock);
      leave(tree().parentPath(key));
    }
  }

  // Empty here, innermost first, so a folder left with nothing but removed ones is empty too.
  const removing = new Set(), left = new Set(state.left);
  for (const node of [...nodes.values()].reverse()) {
    if (node.path === null || node.children.some(child => !removing.has(child.id))) continue;
    const row = rows[node.id], entry = layoutEntry(layout, node.path);
    if (entry && !entry.gone) continue;
    if (first || (row?.quiet && !moved.has(node.id))) continue;
    // Gone elsewhere, or emptied by Sync and kept by nobody. Everything else is a person's folder.
    const dropped = row ? !left.has(node.key) && !moved.has(node.id) && (entry?.gone || row.had)
      : state.created.includes(node.key) || removed.get(node.id)?.key === node.key;
    if (dropped) removing.add(node.id);
    else layout = ensureFolder(layout, node.path, clock);
  }
  store().setLayout(layout);
  layout = store().getLayout();

  const shipping = shippingTree();
  const create = [];
  for (const [key, node] of shipping) {
    if (key === '' || here.has(key) || holdsFavorite(node)) continue;
    create.push(key);
    answer.create.push(node.path);
  }
  // Innermost first: native removes only empty folders.
  answer.remove = [...removing];
  for (const id of removed.keys()) if (nodes.has(id)) removed.delete(id);
  for (const id of removing) removed.set(id, {key: nodes.get(id).key, run, gone: false});

  // Whether a person put this folder's child here on this device.
  const savedHere = (node, child) => {
    if (!child.folder) return state.saved[byAddress.get(child.url).url] === node.key;
    const inner = nodes.get(child.id);
    return moved.has(child.id) || (inner.children.length ? inner.children.some(each => shared(inner, each) && savedHere(inner, each))
      : !state.created.includes(inner.key));
  };
  // The key shipping's order lists know a child by, when both sides hold it in this folder.
  const shared = (node, child) => {
    if (child.folder) {
      const inner = nodes.get(child.id);
      return inner && !removing.has(child.id) && shipping.has(inner.key) ? folderChildKey(inner.name) : null;
    }
    const item = child.url === undefined ? null : byAddress.get(child.url);
    return item && itemKey(item) === node.key ? favoriteChildKey(item.url) : null;
  };
  const deleted = new Set(bookmarks().exportForSync().tombstones.map(each => favoriteChildKey(each.url)));
  const elsewhere = new Set(items.map(item => favoriteChildKey(item.url)));
  const writes = [], next = {}, agreedKeys = new Map(), synced = sync().status().lastSyncedAt;

  for (const node of nodes.values()) {
    const row = rows[node.id];
    if (removing.has(node.id)) { if (row) next[node.id] = row; continue; }
    const there = shipping.get(node.key), entry = layoutEntry(layout, node.path);
    const ordered = !!entry && !entry.gone && entry.order.length > 0;
    const keys = new Map(), ids = new Map();
    for (const child of there ? node.children : []) {
      const key = shared(node, child);
      if (key === null || ids.has(key)) continue;
      keys.set(child.id, key); ids.set(key, child.id);
    }
    const mine = [...keys.keys()];
    const theirs = (there?.children ?? []).map(child => ids.get(child.key)).filter(Boolean);
    const newRun = !!row && row.run !== run;
    // Removed elsewhere, but its favorites are still here. Their moves may only be on their way, so
    // until a whole pass has gone by, nothing here is written over the removal.
    const leaving = !entry?.gone || !row ? undefined : row.gone?.stamp === stampOf(entry) ? row.gone : {stamp: stampOf(entry), synced};
    if (leaving?.synced === synced) {
      next[node.id] = {...row, path: node.path, run, confirmed: row.confirmed || newRun, had: true, gone: leaving};
      continue;
    }
    // Back at an earlier order: the browser never applied the agreed one, or Chromium lost its
    // save, and with it anything that came later. At any other order, a person moved something.
    const restore = !!row && (row.waiting || newRun) && !agrees(row.order, mine) && (row.orders ?? []).some(earlier => {
      const had = new Set(earlier), since = new Set(row.order.filter(id => !had.has(id)));
      return agrees(earlier, mine) && !mine.some(id => since.has(id));
    });
    const remote = row ? changed.has(node.id) : ordered;
    const reordered = !!row && !remote && !restore && (!agrees(row.order, mine) || (behind.has(node.id) && row.ordered));
    // An address edited here: the same bookmark, which the order lists know by another key now.
    const rekeyed = new Set(ordered ? mine.filter(id => (state.keys[id] ?? keys.get(id)) !== keys.get(id)) : []);
    let order = mine, placedHere = rekeyed.size > 0;
    if (ordered && !(reordered && !row.ordered)) {
      const agreed = new Set(row ? row.order : mine), settled = mine.filter(id => agreed.has(id) && !(remote && rekeyed.has(id))), held = new Set(settled);
      const from = restore && !remote ? row.order : remote ? theirs : mine;
      order = from.filter(id => held.has(id));
      const fresh = new Map(node.children.filter(child => keys.has(child.id) && !held.has(child.id)).map(child => [child.id, savedHere(node, child)]));
      theirs.forEach((id, at) => { if (fresh.get(id) === false) place(order, held, theirs, at); });
      mine.forEach((id, at) => { if (fresh.get(id) === true) { place(order, held, mine, at); placedHere = true; } });
    }
    if (reordered || placedHere) {
      // Every key shipping lists keeps its place but the shared ones, which take the new order.
      let at = 0;
      const list = there.children.map(child => (ids.has(child.key) ? keys.get(order[at++]) : child.key));
      // A favorite or folder still on its way here keeps its place in the order too.
      const held = new Set(list), known = entry?.order ?? [];
      known.forEach((key, index) => {
        if (held.has(key) || deleted.has(key) || elsewhere.has(key) || goneFolder(layout, node, key)) return;
        place(list, held, known, index);
      });
      if (JSON.stringify(list) !== JSON.stringify(known)) writes.push({path: entry?.path ?? node.path, order: list});
    }
    const apply = order.some((id, at) => id !== mine[at]);
    if (apply) {
      let at = 0;
      answer.order.push({id: node.id, children: node.children.map(child => (keys.has(child.id) ? order[at++] : child.id))});
    }
    const orders = [...(row ? newRun ? [row.order, mine] : row.orders ?? [row.order] : [mine]), order]
      .filter((each, at, list) => at === 0 || JSON.stringify(each) !== JSON.stringify(list[at - 1]));
    next[node.id] = {path: node.path, order, run, confirmed: !!row?.confirmed || newRun, had: !!there?.children.length};
    agreedKeys.set(node.id, keys);
    if (leaving) next[node.id].gone = leaving;
    const was = Object.entries(!row || newRun ? {} : row.was ?? {}).filter(([, at]) => clock.at - at < SETTLE_MILLIS);
    if (moved.has(node.id)) was.push([before.get(node.id), clock.at]);
    if (was.length) next[node.id].was = Object.fromEntries(was);
    if (orders.length > 1) next[node.id].orders = orders.length > MAX_ORDERS ? [orders[0], ...orders.slice(1 - MAX_ORDERS)] : orders;
    if (apply) next[node.id].waiting = true;
    // Sync holds nothing by this folder's name, so emptying it isn't a reason to send the name.
    if (!there) next[node.id].quiet = true;
  }
  // Deleted here, but Sync still has favorites under it.
  for (const [id, row] of Object.entries(rows)) if (!next[id] && !nodes.has(id)) next[id] = row;

  if (writes.length) store().setLayout(setFolderOrders(layout, writes, clock));
  layout = store().getLayout();
  for (const [id, row] of Object.entries(next)) {
    if (!nodes.has(id) || removing.has(id)) continue;
    const entry = layoutEntry(layout, row.path);
    row.stamp = stampOf(entry);
    row.ordered = !!entry && !entry.gone && entry.order.length > 0;
  }
  const orderKeys = Object.fromEntries([...agreedKeys].filter(([id]) => next[id].ordered).flatMap(([, keys]) => [...keys]).filter(([, key]) => key.startsWith('u:')));
  if (answer.create.length || answer.remove.length || answer.order.length) answer.token = ++state.token;
  Object.assign(state, {folders: next, keys: orderKeys, saved: {}, left: [], created: create, removed: Object.fromEntries(removed), run, applied: null});
  save();
  return answer;
}

const goneFolder = (layout, node, key) => key.startsWith('f:') &&
  Object.values(layout.folders).some(entry => entry.gone && entry.path !== null &&
    tree().pathKey(tree().parentPath(entry.path)) === node.key && tree().folderChildKey(tree().leafName(entry.path)) === key);

/** The browser carried out the answer with this token. */
function mirrored(token) {
  if (!load() || token !== state.token) return false;
  for (const row of Object.values(state.folders)) delete row.waiting;
  state.applied = state.run;
  save();
  return true;
}

module.exports = {mirror, mirrored, watch, note};
