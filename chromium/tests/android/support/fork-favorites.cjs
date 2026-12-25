// A fork's side of Favorites, for tests of the layout mirror: a bookmark model that behaves as
// Chromium's does (new children go last, folders outlive their favorites), the Favorites step the
// forks run against the Sync runner, and the layout step after it.
const {peer} = require('./sync-peer.cjs');
const SEP = ' \u203a ';
let ids = 0;

function call(device, method, ...args) {
  return new Promise((done, fail) => device.context.__call(method, JSON.stringify(args), (ok, text) => (ok ? done(JSON.parse(text)) : fail(Error(text)))));
}

// Clears the local Worker's per-minute counters, as after a quiet minute: a refused request makes
// the runner wait a minute.
function quietMinute(worker) {
  for (const key of [...worker.env.records.keys()]) if (/^(rl|ip):/.test(key)) worker.env.records.delete(key);
}
function pass(device, worker) { quietMinute(worker); return device.pass(); }

class Fork {
  constructor(name, worker, options = {}) {
    Object.assign(this, {name, worker, options, run: `run-${++ids}`, seen: new Map(), root: {id: 'root', children: []}, unsent: new Set(), aside: new Set()});
    this.device = peer(name, worker.url, options);
  }
  sync() { return pass(this.device, this.worker); }
  call(method, ...args) { return call(this.device, method, ...args); }

  // The model.
  folder(path, create = false) {
    let at = this.root;
    for (const name of path ? path.split(SEP) : []) {
      let next = at.children.find(child => child.children && child.name.toLowerCase() === name.toLowerCase());
      if (!next && !create) return null;
      if (!next) at.children.push(next = {id: `folder-${++ids}`, name, children: []});
      at = next;
    }
    return at;
  }
  walk(visit, at = this.root, path = null) {
    for (const child of [...at.children]) {
      visit(child, at, path);
      if (child.children) this.walk(visit, child, path === null ? child.name : path + SEP + child.name);
    }
  }
  save(name, path = null) { this.folder(path, true).children.push({id: `favorite-${++ids}`, url: `https://example.com/${name}`, title: name}); }
  remove(node) { this.walk((child, parent) => { if (child === node) parent.children.splice(parent.children.indexOf(child), 1); }); }
  favorite(name) { let found; this.walk(child => { if (child.title === name) found = child; }); return found; }
  move(name, path) { const node = this.favorite(name); this.remove(node); this.folder(path, true).children.push(node); }
  names(path = null) { return this.folder(path)?.children.map(child => child.title ?? child.name) ?? null; }
  arrange(path, ...names) { const at = this.folder(path); at.children = names.map(name => at.children.find(child => (child.title ?? child.name) === name)); }

  // The Favorites step: what changed here goes to the runner, then what the runner has comes here.
  // `aside`: addresses this fork keeps under another of Chromium's top folders, outside the ones described.
  // After restart({lost: true}) it knows Chromium opened without its last changes, as the phone's
  // ProfileSync does: the runner's side stands, and nothing old goes out.
  async favorites() {
    const lost = this.lost;
    this.lost = false;
    const here = new Map();
    this.walk((node, parent, path) => { if (node.url && !this.unsent.has(node.url)) here.set(new URL(node.url).href, {node, path}); });
    const list = async () => new Map((await this.call('bookmarks.listBookmarks')).map(item => [new URL(item.url).href, item]));
    let there = await list();
    for (const [url, {node, path}] of here) {
      if (lost) break;
      if (!this.seen.has(url) && !there.has(url)) await this.call('phone.saveFavorite', node.url, node.title, path);
      else if (this.seen.has(url) && this.seen.get(url) !== path && there.has(url)) await this.call('phone.moveFavorite', there.get(url).url, path);
    }
    for (const url of lost ? [] : this.seen.keys()) if (!here.has(url) && !this.aside.has(url) && there.has(url)) await this.call('phone.removeFavorite', there.get(url).url);
    there = await list();
    for (const [url, {node, path}] of here) {
      const item = there.get(url);
      if (!item) this.remove(node);
      else if ((item.folder ?? null) !== path) { this.remove(node); this.folder(item.folder, true).children.push(node); }
    }
    for (const [url, item] of there) if (!here.has(url) && !this.aside.has(url)) this.folder(item.folder, true).children.push({id: `favorite-${++ids}`, url: item.url, title: item.title});
    this.seen = new Map([...there].map(([url, item]) => [url, item.folder ?? null]));
  }

  // The layout step.
  describe() {
    const folders = [];
    const add = node => {
      folders.push({id: node.id, name: node.name ?? '', children: node.children.map(child => (child.children ? {id: child.id, folder: true}
        : this.unsent.has(child.url) ? {id: child.id} : {id: child.id, url: new URL(child.url).href}))});
      for (const child of node.children) if (child.children) add(child);
    };
    add(this.root);
    return {run: this.run, root: this.root.id, folders};
  }
  // As ApplyMirror does (browser/sync/favorites_mirror.h). Answers whether all of it was done.
  apply({create, remove, order}) {
    const nodes = new Map([[this.root.id, this.root]]);
    let done = true;
    this.walk(node => nodes.set(node.id, node));
    for (const {id, children} of order) {
      const at = nodes.get(id), by = new Map(at.children.map(child => [child.id, child]));
      if (children.length === by.size && children.every(child => by.has(child))) at.children = children.map(child => by.get(child));
      else done = false;
    }
    for (const id of remove) {
      if (nodes.get(id)?.children?.length === 0) this.remove(nodes.get(id));
      else done = false;
    }
    for (const path of create) this.folder(path, true);
    return done;
  }
  async layout({apply = true, confirm = true} = {}) {
    const answer = await this.call('favorites.mirror', this.describe());
    if (apply && this.apply(answer) && confirm && answer.token !== null) await this.call('favorites.mirrored', answer.token);
    return answer;
  }
  async pass() {
    await this.sync();
    await this.favorites();
    const answer = await this.layout();
    await this.sync();
    return answer;
  }
  // Blanc quits (or crashes) and opens again. `model` is the bookmark file it opens with.
  restart({model = this.root, stores = this.device.stores, lost = false} = {}) {
    this.lost = lost;
    this.run = `run-${++ids}`;
    this.root = JSON.parse(JSON.stringify(model));
    this.device = peer(this.name, this.worker.url, {...this.options, stores: {...stores}});
  }
  saved() { return JSON.parse(JSON.stringify(this.root)); }
  clock() { return this.device.module('favorites-layout').exportForSync()?.at ?? 0; }
  entry(path) { return this.device.module('favorites-layout-model').layoutEntry(this.device.module('favorites-layout').getLayout(), path); }
}

// Shipping desktop: the same modules, with its Favorites manager on.
class Desktop {
  constructor(name, worker, options) {
    this.worker = worker;
    this.device = peer(name, worker.url, options);
    this.device.module('bookmarks').setManagerLive?.(true);
  }
  get bookmarks() { return this.device.module('bookmarks'); }
  get store() { return this.device.module('favorites-layout'); }
  get model() { return this.device.module('favorites-layout-model'); }
  save(name, path = null) {
    const url = `https://example.com/${name}`;
    this.bookmarks.saveFavorite(url, name);
    if (path) this.bookmarks.setBookmarkFolder(this.item(name).id, path);
  }
  item(name) { return this.bookmarks.listBookmarks().find(item => item.title === name); }
  node(path) {
    let at = this.bookmarks.getTree();
    for (const name of path ? path.split(SEP) : []) at = at?.children.find(child => child.kind === 'folder' && child.folder.name === name)?.folder;
    return at;
  }
  names(path = null) { const node = this.node(path); return node ? Array.from(node.children, child => (child.kind === 'folder' ? child.folder.name : child.item.title)) : null; }
  paths() { return Array.from(this.device.module('favorites-tree').listFolderPaths(this.bookmarks.getTree())); }
  arrange(path, ...names) {
    const at = this.node(path);
    const order = names.map(name => at.children.find(child => (child.kind === 'folder' ? child.folder.name : child.item.title) === name).key);
    this.store.setLayout(this.model.setFolderOrder(this.store.getLayout(), path, order, this.stamp()));
  }
  makeFolder(path) { this.store.setLayout(this.model.ensureFolder(this.store.getLayout(), path, this.stamp())); }
  dropFolder(path) { this.store.setLayout(this.model.removeFolderEntry(this.store.getLayout(), path, this.stamp())); }
  stamp() { return {at: Date.now(), tie: `t${++ids}`}; }
  clock() { return this.store.exportForSync()?.at ?? 0; }
  pass() { return pass(this.device, this.worker); }
}

module.exports = {Fork, Desktop, quietMinute};
