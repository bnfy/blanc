// Random edits on two forks and shipping desktop, some made while others are, with quits and
// crashes (Chromium losing its last changes); then everything must settle: the same folders and orders, every favorite, one clock,
// and no upload. `storm(seed)` answers what went wrong, or null.
const {Fork, Desktop} = require('./fork-favorites.cjs');
const {createSyncFixture} = require('../../../../test/desktop/support/sync-fixture.js');
const SEP = ' \u203a ';

const parentOf = (fork, node) => { let found; fork.walk((each, parent) => { if (each === node) found = parent; }); return found; };

async function storm(seed, {steps = 14, crashes = true, phone = false, log = () => {}, source} = {}) {
  let state = seed * 2654435761 >>> 0;
  const random = n => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state % n; };
  const pick = list => list[random(list.length)];
  const shuffle = list => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = random(i + 1); [out[i], out[j]] = [out[j], out[i]]; } return out; };
  const worker = await createSyncFixture();
  try {
    const forks = [new Fork('A', worker, {source}), new Fork('B', worker, {source})], desktop = new Desktop('D', worker), all = [...forks, desktop];
    for (const each of all) if (!(await each.device.sync.enable({handle: 'storm', passphrase: 'correct horse battery staple'})).ok) return 'could not join';
    const settle = async rounds => { for (let i = 0; i < rounds; i++) for (const each of all) await each.pass(); };
    const PATHS = ['P', 'Q', `P${SEP}R`, `Q${SEP}S`, `P${SEP}R${SEP}T`];
    let made = 0;
    const live = new Set();
    const paths = fork => { const found = []; fork.walk((node, parent, path) => { if (node.children) found.push(path === null ? node.name : path + SEP + node.name); }); return found; };
    const favorites = fork => { const found = []; fork.walk(node => { if (node.url) found.push(node.title); }); return found; };
    for (let i = 0; i < 6; i++) { const name = `s${++made}`; live.add(name); pick(forks).save(name, pick([null, ...PATHS])); }
    await settle(3);
    const files = new Map(forks.map(fork => [fork, fork.saved()]));
    for (let step = 0; step < steps; step++) {
      if (random(5) === 0) {
        const at = pick([null, ...desktop.paths()]), names = desktop.names(at);
        const what = random(4);
        if (what === 0 && names?.length > 1) { const order = shuffle(names); log(`D order ${at}: ${order}`); desktop.arrange(at, ...order); }
        else if (what === 1) { const path = pick(PATHS); log(`D make ${path}`); desktop.makeFolder(path); }
        else if (what === 2) { const name = `d${++made}`, path = pick([null, ...PATHS]); log(`D save ${name} in ${path}`); live.add(name); desktop.save(name, path); }
      } else {
        const fork = pick(forks), who = fork.name, what = random(11), folders = paths(fork);
        const path = pick([null, ...folders]);
        if (what <= 2 && fork.names(path).length > 1) { const order = shuffle(fork.names(path)); log(`${who} order ${path}: ${order}`); fork.arrange(path, ...order); }
        else if (what === 3) { const name = `f${++made}`, to = pick([null, ...PATHS]); log(`${who} save ${name} in ${to}`); live.add(name); fork.save(name, to); }
        else if (what === 4) { const to = pick(PATHS); log(`${who} make ${to}`); fork.folder(to, true); }
        else if (what === 5 && favorites(fork).length) { const name = pick(favorites(fork)), to = pick([null, ...PATHS]); log(`${who} move ${name} to ${to}`); fork.move(name, to); }
        else if (what === 6 && folders.length) {
          const empty = folders.filter(each => fork.names(each).length === 0);
          if (empty.length) { const gone = pick(empty); log(`${who} delete ${gone}`); fork.remove(fork.folder(gone)); }
        } else if (what === 7 && folders.length) {
          const from = pick(folders), name = `N${++made}`; log(`${who} rename ${from} to ${name}`); fork.folder(from).name = name;
        } else if (what === 9 && folders.length > 1) {
          const [a, b] = shuffle(folders).map(each => fork.folder(each));
          const taken = (node, name) => { let found = false; fork.walk((each, parent) => { if (each !== node && each.children && parent.children.includes(node) && each.name === name) found = true; }); return found; };
          if (random(2) && parentOf(fork, a) === parentOf(fork, b)) { log(`${who} trade ${a.name} and ${b.name}`); [a.name, b.name] = [b.name, a.name]; }
          else if (!taken(a, 'P')) { log(`${who} rename ${a.name} to P`); a.name = 'P'; }
        } else if (what === 10 && favorites(fork).length) {
          const name = pick(favorites(fork)); log(`${who} edit ${name}`); fork.favorite(name).url = `https://example.com/${name}-${++made}`;
        } else if (what === 8 && crashes) {
          const lost = random(2) === 0;
          log(`${who} ${lost ? 'crash' : 'quit'}`);
          // A crash loses at most what came after the last pass of the run before. `phone`: the
          // favorites step knows it, as Android's does.
          fork.restart(lost ? {model: files.get(fork), lost: phone} : {});
        }
      }
      if (random(3) === 0) {
        const each = pick(all); log(`${each.name ?? 'D'} pass`); await each.pass();
        if (each.saved && random(3) !== 0) files.set(each, each.saved());
      }
    }
    log('settle');
    await settle(6);
    const clocks = all.map(each => each.clock());
    const puts = () => worker.requests.filter(request => request.method === 'PUT' && request.store === 'settings').length;
    const before = puts();
    const tree = fork => JSON.stringify(fork.describe().folders);
    const trees = forks.map(tree);
    await settle(2);
    const problems = [];
    if (puts() !== before) problems.push(`still uploading settings (${puts() - before})`);
    if (new Set(clocks).size !== 1 || clocks.some((clock, at) => clock !== all[at].clock())) problems.push(`clocks ${clocks} then ${all.map(each => each.clock())}`);
    if (forks.some((fork, at) => tree(fork) !== trees[at])) problems.push('a tree still changes');
    // By name: one whose address two devices edit at once is kept twice, as in shipping.
    if (!crashes) for (const fork of forks) if (new Set(favorites(fork)).size !== live.size) problems.push(`${fork.name} lost some of ${[...live]}: ${favorites(fork)}`);
    const known = new Set([...paths(forks[0]), ...paths(forks[1]), ...desktop.paths()].map(path => path.toLowerCase()));
    for (const key of [null, ...known]) {
      const held = [...forks.map(fork => fork.names(key)), desktop.names(desktop.paths().find(path => path.toLowerCase() === key) ?? null)];
      if (key !== null && !desktop.paths().some(path => path.toLowerCase() === key)) held[2] = null;
      const ordered = desktop.model.layoutEntry(desktop.store.getLayout(), key)?.order.length > 0;
      const shown = held.map(names => names && JSON.stringify(ordered ? names : [...names].sort()));
      if (new Set(shown).size !== 1) problems.push(`${key ?? 'top'}${ordered ? ' (ordered)' : ''}: A ${shown[0]} B ${shown[1]} D ${shown[2]}`);
    }
    return problems.length ? problems.join('\n') : null;
  } finally { await worker.close(); }
}
module.exports = {storm};
