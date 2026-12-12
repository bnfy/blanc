'use strict';
// Blanc for iPhone and iPad draws the browser forks' Hairline icons in place of
// SF Symbols (owner, December 12, 2026): every icon goes through HairlineIcon.swift,
// and every icon name a view uses has a Hairline icon in ios/Blanc/hairline-icons.json.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const SOURCES = ['ios/Blanc/Blanc', 'ios/Blanc/BlancShare'].map((dir) => path.join(root, dir));
const HELPER = 'HairlineIcon.swift';
const table = JSON.parse(fs.readFileSync(path.join(root, 'ios/Blanc/hairline-icons.json'), 'utf8'));

function swiftFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return swiftFiles(file);
    return entry.name.endsWith('.swift') ? [file] : [];
  });
}

const sources = SOURCES.flatMap(swiftFiles).map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));

// A call's arguments from just after its `(`: split at top-level commas,
// stopping at its `)`; quotes and nested brackets are kept whole.
function argumentsFrom(text) {
  const args = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (const ch of text) {
    if (quoted) {
      current += ch;
      if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if ('([{'.includes(ch)) depth += 1;
    else if (')]}'.includes(ch)) {
      if (depth === 0) break;
      depth -= 1;
    } else if (ch === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

// The quoted names in an argument; a string compared with `==` is a condition.
const quotedNames = (argument) =>
  (argument.replace(/[!=]=\s*"[^"]*"/g, '').match(/"([a-z0-9.]+)"/g) ?? []).map((s) => s.slice(1, -1));

// The SF Symbol names a line passes to the helpers: `Image(icon: "a")`,
// `UIImage.icon(x ? "a" : "b")`, a labelled `icon:` argument (`symbol:` on the Glance
// card's header buttons), and the
// Island menu's `action(copyKey, "a")` and `zoom(copyKey, "a", 1)`.
function iconNames(line) {
  const names = [];
  for (const match of line.matchAll(/(?:\bImage\(icon:|\bUIImage\.icon\()/g)) {
    names.push(...quotedNames(argumentsFrom(line.slice(match.index + match[0].length))[0] ?? ''));
  }
  for (const match of line.matchAll(/\w\(/g)) {
    const before = line.slice(0, match.index + 1);
    if (/\bImage$|\.icon$/.test(before)) continue;
    const args = argumentsFrom(line.slice(match.index + match[0].length));
    for (const arg of args) {
      // `symbol:` names an icon only on the Glance card's header buttons; elsewhere it's a Space's symbol id.
      const labelled = arg.match(/^icon:\s*([\s\S]*)$/) ?? (/\bheaderButton$/.test(before) ? arg.match(/^symbol:\s*([\s\S]*)$/) : null);
      if (labelled) names.push(...quotedNames(labelled[1]));
    }
    if (/\b(?:action|zoom)$/.test(before) && args.length > 1) names.push(...quotedNames(args[1]));
  }
  return [...new Set(names)];
}

test('the vendored drawings, the Swift table and the symbol catalog are up to date', () => {
  const result = spawnSync(process.execPath, ['scripts/build-ios-hairline-icons.mjs', '--check'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('no view draws an SF Symbol directly', () => {
  const offenders = [];
  for (const { file, text } of sources) {
    if (path.basename(file) === HELPER) continue;
    text.split('\n').forEach((line, i) => {
      if (/\bImage\(systemName:|UIImage\(systemName:|systemImage:/.test(line)) offenders.push(`${path.relative(root, file)}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], 'use Image(icon:), UIImage.icon(_:) or Label(_:icon:) from HairlineIcon.swift');
});

test('every icon a view names has a Hairline icon', () => {
  const used = new Set();
  for (const { file, text } of sources) {
    if (path.basename(file) === HELPER) continue;
    for (const line of text.split('\n')) for (const name of iconNames(line)) used.add(name);
  }
  // This device's symbol (`ThisDevice.symbol`).
  used.add('iphone');
  used.add('ipad');
  assert.ok(used.size > 40, `found only ${used.size} icon names; is the scan still finding them?`);
  const missing = [...used].filter((name) => !(name in table.symbols)).sort();
  assert.deepEqual(missing, []);
  const unused = Object.keys(table.symbols).filter((name) => !used.has(name)).sort();
  assert.deepEqual(unused, [], 'hairline-icons.json maps a name no view uses');
});

test('the scan finds each form a view uses', () => {
  assert.deepEqual(iconNames('Image(icon: open ? "chevron.down" : "chevron.right").font(.system(size: 9))'), ['chevron.down', 'chevron.right']);
  assert.deepEqual(iconNames('Button(SyncCopy.text("groupMenu.close"), icon: "xmark", role: .destructive) {'), ['xmark']);
  assert.deepEqual(iconNames('image: UIImage.icon(pinned ? "pin.slash" : "pin")) { _ in run("pin") })'), ['pin.slash', 'pin']);
  assert.deepEqual(iconNames('? action("ios.island.stop", "stop.circle") { tab.stop() }'), ['stop.circle']);
  assert.deepEqual(iconNames('[zoom("menu.zoomIn", "plus.magnifyingglass", 1),'), ['plus.magnifyingglass']);
  assert.deepEqual(iconNames('return action(mobile ? "ios.menu.requestMobileSite" : "ios.menu.requestDesktopSite",'), []);
  assert.deepEqual(iconNames('Image(icon: tab.currentURL.scheme == "blanc" ? "sun.horizon" : "globe")'), ['sun.horizon', 'globe']);
  assert.deepEqual(iconNames('return action(saved ? "tabMenu.removeFavorite" : "tabMenu.saveFavorite", saved ? "heart.fill" : "heart") {'), ['heart.fill', 'heart']);
  assert.deepEqual(iconNames('headerButton("split.keepAsSplit", symbol: "rectangle.split.2x1",'), ['rectangle.split.2x1']);
  assert.deepEqual(iconNames('let work = SpaceRecord(id: "b", name: "Work", color: "#426c4c", symbol: "briefcase",'), []);
  assert.deepEqual(iconNames('row(icon: "arrow.up.right", title: item.title.isEmpty ? item.url : item.title,'), ['arrow.up.right']);
});
