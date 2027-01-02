// Pure readers for the Android acceptance harness: what the tab grid and the palette show, in a
// UI Automator dump, and the names of the fixture sites. No adb here, so they're unit-tested
// (chromium/tools/android-acceptance.test.mjs).

// UI Automator quotes an attribute with ' when its value holds a " (a hint like e.g. "work").
const attr = (node, name) => {
  const m = new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`).exec(node);
  return m ? (m[1] ?? m[2]).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : '';
};
const nodes = xml => [...xml.matchAll(/<node\b[^>]*>/g)].map(m => m[0]);

// The grid's tabs in display order, each with its group, and its groups. A group header reads
// "work, 2 tabs, Fold group" and is followed by its cards, or by "N tabs tucked away" when folded; private
// tabs follow the "Private" heading.
export function gridState(xml) {
  const tabs = [], groups = [];
  let group = null, left = 0, privateTabs = false;
  for (const node of nodes(xml)) {
    const desc = attr(node, 'content-desc'), text = attr(node, 'text');
    const header = /^(.+), (\d+) tabs?, (Fold|Unfold) group$/.exec(desc);
    if (header) {
      group = {name: header[1], count: Number(header[2]), collapsed: header[3] === 'Unfold'};
      groups.push(group);
      left = group.count;
      continue;
    }
    if (/^\d+ tabs? tucked away$/.test(text) && group) {
      left = 0;
      continue;
    }
    if (text === 'Private') {
      privateTabs = true;
      left = 0;
      continue;
    }
    const card = /^Switch to (.*)$/.exec(desc);
    if (!card) continue;
    tabs.push({title: card[1], group: left > 0 ? group.name : null, private: privateTabs, selected: /\sselected="true"/.test(node)});
    if (left > 0) left--;
  }
  return {tabs, groups};
}

// The palette's rows: each a title and a subtitle. A command's title starts with "/", a group's
// subtitle counts its tabs, a favorite's is its address and an open tab's is its host. They are the
// texts inside the list (its ScrollView), which since #1693 sits above the field when the Island is
// at the bottom and below it when the Island is at the top; a dump without a list reads what follows
// the field. While typing, a result's subtitle starts with where it's from ("Favorites · https://…") and
// the row Enter opens ends in a ↵ of its own; both are left out here.
const SOURCE = /^(?:Spaces · )?(?:Private tab|Open tabs|Favorites|History) · /;
export function paletteRows(xml) {
  const all = nodes(xml);
  const box = node => /\sbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)?.slice(1).map(Number);
  const field = all.findIndex(n => /class="android\.widget\.EditText"/.test(n));
  const list = box(all.find(n => /class="android\.widget\.ScrollView"/.test(n)) ?? '');
  const inList = node => {
    const b = box(node);
    return b && b[0] >= list[0] && b[1] >= list[1] && b[2] <= list[2] && b[3] <= list[3];
  };
  const candidates = list ? all.filter((n, i) => i !== field && inList(n)) : all.slice(field + 1);
  const texts = candidates.map(n => attr(n, 'text')).filter(t => t && t !== 'No matches' && t !== '↵');
  const rows = [];
  for (let i = 0; i + 1 < texts.length; i += 2) {
    const title = texts[i], from = SOURCE.exec(texts[i + 1])?.[0] ?? '', subtitle = texts[i + 1].slice(from.length);
    const kind = title.startsWith('/') ? 'command' : /^\d+ tabs?$/.test(subtitle) ? 'group'
      : from.endsWith('History · ') ? 'history' : /^https?:\/\//.test(subtitle) ? 'favorite' : 'tab';
    rows.push({kind, title, subtitle});
  }
  return rows;
}

// A scenario's site name as an address: "a.example" as it is, "plain" under .example.
export function fixtureUrl(name, pathname = '/') {
  return `https://${name.includes('.') ? name : `${name}.example`}${pathname}`;
}

// The fixture server's page title: the host, and the path when it isn't "/".
export function pageTitle(host, pathname) {
  return pathname === '/' ? host : host + pathname;
}

// One pixel of `adb exec-out screencap` (raw RGBA after a 12- or 16-byte header) as [r, g, b].
export function rawPixel(raw, x, y) {
  const width = raw.readUInt32LE(0), height = raw.readUInt32LE(4);
  const offset = raw.length - width * height * 4 + (y * width + x) * 4;
  return [raw[offset], raw[offset + 1], raw[offset + 2]];
}

// The DevTools socket of the app whose main process is `pid`, from /proc/net/unix: Chromium names
// it chrome_devtools_remote, or chrome_devtools_remote_<pid> when another Chromium app (the debug
// build, say) already holds that name.
export function devtoolsSocket(pid, unixTable) {
  const own = `chrome_devtools_remote_${pid}`;
  return pid && new RegExp(`@${own}$`, 'm').test(unixTable) ? own : 'chrome_devtools_remote';
}

// A SharedPreferences file with `entry` (one XML element named `name`) in place of any old one.
// Android writes a file with no entries as <map />. Anything that isn't a preferences file is an
// error, never a silent no-op: a lost edit shows up later as an unrelated failure.
export function withPref(xml, entry, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rest = xml.replace(new RegExp(`\\s*<[a-z]+ name="${escaped}"[^>]*?(/>|>[^<]*</[a-z]+>)`), '')
    .replace(/<map\s*\/>/, '<map>\n</map>');
  if (!rest.includes('</map>')) throw Error(`Not a preferences file: ${xml.slice(0, 80)}`);
  return rest.replace('</map>', `    ${entry}\n</map>`);
}
