// A5a on the emulator: Blanc's Settings (docs/superpowers/specs/2026-11-07-android-settings-design.md).
//   - The root shows Blanc's sections and rows in order, with Chromium's four pages under More, and none
//     of Chrome's Google or sign-in rows or wording.
//   - Search engine, Theme and Island position change and show the new value.
//   - The blocker switch and the allowed-sites list work with no tab open.
//   - Sync opens the Sync sheet; Clear site data asks first.
//   - No Settings screen has Chrome's help button, which opens Google's Chrome help.
//   - Coming back after hours away reopens the last tab (Chrome would open its new tab page).
// Fails closed: a row or screen it can't find fails.
//
//   node chromium/tests/android/settings.mjs --apk <ChromePublic.apk> --evidence <dir>
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {finishPendingSave} from './support/prefs-file.mjs';

const PACKAGE = 'me.bnfy.blanc.dev';
const SETTINGS = `${PACKAGE}/org.chromium.chrome.browser.settings.SettingsActivity`;
// In order, top to bottom, down the root, under the header.
const ROWS = ['Browsing', 'Search engine', 'Default browser',
  'Autofill passwords', 'Choose password manager', 'Appearance', 'Theme', 'Island position', 'Text wrap',
  'Privacy', 'Blanc Blocker', 'Allowed sites', 'Clear cookies, cache & site data', 'Measure usage', 'Sync', 'More',
  'Site settings', 'Notifications', 'Downloads', 'Language', 'About', 'Version', 'Website', 'Privacy policy', 'Support',
  'Open-source licenses', 'Show the welcome again'];
const BANNED = [/\bChrome\b/, /\bGoogle\b/, /Sign in/, /Safety/, /Homepage/];
// DuckDuckGo, Google, Bing, Brave Search and Kagi are engine names, not Google wording.
const ENGINE_NAMES = /^(Google|DuckDuckGo|Bing|Brave Search|Kagi)$/;
const AUTOFILL_SUMMARY = 'Lets the password manager you choose in Android, like Bitwarden, Proton Pass or 1Password, '
  + "fill passwords in Blanc, and other forms where it supports them. Google Password Manager doesn't fill in Blanc.";

const bounds = (xml, text) => {
  const escaped = text.replace(/&/g, '&amp;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`<node[^>]*text="${escaped}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(xml);
  return m ? {left: +m[1], top: +m[2], right: +m[3], bottom: +m[4]} : null;
};
// Bounds of the first text field on screen, or null.
const fieldBounds = xml => {
  const m = /<node[^>]*class="android.widget.EditText"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml);
  return m ? {left: +m[1], top: +m[2], right: +m[3], bottom: +m[4]} : null;
};
const byId = (xml, id) => {
  const m = new RegExp(`<node[^>]*resource-id="[^"]*:id/${id}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(xml);
  return m ? {left: +m[1], top: +m[2], right: +m[3], bottom: +m[4]} : null;
};
const byDescription = (xml, text) => {
  const m = new RegExp(`<node[^>]*content-desc="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(xml);
  return m ? {left: +m[1], top: +m[2], right: +m[3], bottom: +m[4]} : null;
};
const texts = xml => [...xml.matchAll(/ text="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));

function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence');
  if (!apk || !evidence) throw Error('Usage: settings.mjs --apk <path> --evidence <dir>');
  fs.mkdirSync(evidence, {recursive: true});
  const adb = (...args) => execFileSync('adb', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  const sleep = s => execFileSync('sleep', [String(s)]);
  // Screens where Chrome's help button showed; `screen` names whatever the script opened last.
  const helpOn = new Set();
  let screen = 'Settings';
  const dump = () => {
    adb('shell', 'uiautomator', 'dump', '/sdcard/blanc-ui.xml');
    const xml = adb('shell', 'cat', '/sdcard/blanc-ui.xml');
    if (/content-desc="[^"]*\bHelp\b/i.test(xml)) helpOn.add(screen);
    return xml;
  };
  const shot = name => fs.writeFileSync(path.join(evidence, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024}));
  const results = [];
  // Each check also fails on a crash logged since the last one, so a crash names its step.
  const fatalCount = () => (adb('logcat', '-d', '-b', 'crash').match(/FATAL EXCEPTION/g) || []).length;
  let crashesSeen = 0;
  const check = (name, problems) => {
    const now = fatalCount();
    if (now > crashesSeen) problems = [...problems, 'Blanc crashed during this check'];
    crashesSeen = now;
    results.push({case: name, problems});
  };
  const size = adb('shell', 'wm', 'size').match(/(\d+)x(\d+)/);
  const [width, height] = [+size[1], +size[2]];
  const scroll = (down = true) => { adb('shell', 'input', 'swipe', String(width / 2), String(height * (down ? 0.75 : 0.3)), String(width / 2), String(height * (down ? 0.3 : 0.75)), '300'); sleep(0.8); };
  const tapAt = b => { adb('shell', 'input', 'tap', String(Math.round((b.left + b.right) / 2)), String(Math.round((b.top + b.bottom) / 2))); sleep(1.5); };
  // Scrolls (from the top) until `text` is on screen, then taps it. Returns the screen's XML first.
  const open = () => { adb('shell', 'am', 'force-stop', PACKAGE); adb('shell', 'am', 'start', '-n', SETTINGS); sleep(4); screen = 'Settings'; };
  const find = text => {
    for (let i = 0; i < 10; i++) {
      const xml = dump();
      if (bounds(xml, text)) return xml;
      scroll(true);
    }
    return null;
  };
  const tapText = text => { const xml = find(text); if (!xml) return false; tapAt(bounds(xml, text)); return true; };
  const rowSummary = row => { const xml = find(row); if (!xml) return null; const all = texts(xml); return all[all.indexOf(row) + 1] ?? null; };
  const toTop = () => { for (let i = 0; i < 6; i++) scroll(false); };

  adb('install', '-r', apk);
  adb('shell', 'pm', 'clear', PACKAGE);
  // Only this run's crashes count.
  adb('logcat', '-b', 'crash', '-c');
  adb('root');
  adb('shell', 'cmd', 'uimode', 'night', 'no');
  adb('shell', 'am', 'start', '-a', 'android.intent.action.APPLICATION_PREFERENCES',
    '-c', 'android.intent.category.APP_BROWSER', '-c', 'android.intent.category.PREFERENCE', '-p', PACKAGE);
  sleep(4);
  shot('root-top');
  // The Blanc 2 lockup is a picture, so its name is a description, above every row.
  const top = dump(), lockup = byDescription(top, 'Blanc'), first = bounds(top, 'Browsing');
  check('the root opens with the Blanc 2 lockup', lockup && first && lockup.bottom <= first.top ? [] : ['no lockup above the rows']);

  // The root: every row in order, nothing from Chrome's Google side.
  const seen = [];
  const everything = [];
  for (let i = 0; i < 14; i++) {
    const t = texts(dump());
    everything.push(...t);
    for (const row of ROWS) if (t.includes(row) && !seen.includes(row)) seen.push(row);
    scroll(true);
  }
  shot('root-bottom');
  check("Android's app preferences link shows Blanc's autofill switch and summary",
    seen.includes('Autofill passwords') && everything.includes(AUTOFILL_SUMMARY) ? [] : ['missing autofill switch or summary']);
  check('the root lists Blanc\'s rows in order', JSON.stringify(seen) === JSON.stringify(ROWS) ? [] : [`saw ${JSON.stringify(seen)}`]);
  check('no unexpected Chrome or Google wording on the root', everything.filter(t =>
    BANNED.some(b => b.test(t)) && !ENGINE_NAMES.test(t) && t !== AUTOFILL_SUMMARY)
    .map(t => `"${t}"`));

  check('Settings has no search box (it would find the Chromium pages Blanc hides)', everything.includes('Search settings') ? ['"Search settings" is on screen'] : []);

  // Search engine.
  open();
  let problems = [];
  if (!tapText('Search engine')) problems.push('no Search engine row');
  else {
    const dialog = texts(dump());
    for (const engine of ['DuckDuckGo', 'Google', 'Bing', 'Brave Search', 'Kagi']) if (!dialog.includes(engine)) problems.push(`no ${engine}`);
    shot('search-engine');
    if (!tapText('Kagi')) problems.push('no Kagi option');
    toTop();
    if (rowSummary('Search engine') !== 'Kagi') problems.push(`summary ${rowSummary('Search engine')}`);
  }
  check('Search engine changes to Kagi', problems);

  // Theme.
  open();
  problems = [];
  if (!tapText('Theme')) problems.push('no Theme row');
  else {
    if (!tapText('Dark')) problems.push('no Dark option');
    sleep(1);
    toTop();
    if (rowSummary('Theme') !== 'Dark') problems.push(`summary ${rowSummary('Theme')}`);
    shot('theme-dark');
  }
  adb('shell', 'cmd', 'uimode', 'night', 'no');
  check('Theme changes to Dark', problems);

  // Island position.
  open();
  problems = [];
  if (!tapText('Island position')) problems.push('no Island position row');
  else {
    if (!tapText('Top')) problems.push('no Top option');
    toTop();
    if (rowSummary('Island position') !== 'Top') problems.push(`summary ${rowSummary('Island position')}`);
  }
  check('Island position changes to Top', problems);

  // The blocker switch, and allowed sites, with no tab open.
  open();
  problems = [];
  // The state of the switch that follows the "Blanc Blocker" title, from the screen's own nodes.
  const switchOn = () => {
    const nodes = (find('Blanc Blocker') ?? '').match(/<node [^>]*>/g) ?? [];
    const title = nodes.findIndex(n => n.includes('text="Blanc Blocker"'));
    const widget = nodes.slice(title + 1, title + 8).find(n => /class="android.widget.Switch"/.test(n));
    const m = widget && /checked="(true|false)"/.exec(widget);
    return m ? m[1] === 'true' : null;
  };
  const before = switchOn();
  if (before === null) problems.push('no blocker switch');
  else {
    tapText('Blanc Blocker');
    sleep(1);
    if (switchOn() !== !before) problems.push('the switch did not flip');
    tapText('Blanc Blocker');
    sleep(1);
    if (switchOn() !== before) problems.push('the switch did not flip back');
  }
  check('the blocker switch flips and flips back', problems);

  problems = [];
  if (!tapText('Allowed sites')) problems.push('no Allowed sites row');
  else {
    const field = fieldBounds(dump());
    if (!field) problems.push('no address field');
    else tapAt(field);
    adb('shell', 'input', 'text', 'https://www.Example.org/');
    adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER');
    sleep(1.5);
    if (!texts(dump()).some(text => text === 'example.org')) problems.push('example.org was not added');
    shot('allowed-sites');
    const again = fieldBounds(dump());
    if (again) tapAt(again);
    adb('shell', 'input', 'text', 'not%sa%ssite');
    adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER');
    sleep(1);
    if (!texts(dump()).includes('Enter a valid website address.')) problems.push('no invalid-address message');
    const xml = dump();
    const remove = /content-desc="Remove site: example\.org"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(xml)
      || /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"[^>]*content-desc="Remove site: example\.org"/.exec(xml);
    if (!remove) problems.push('no Remove button for example.org');
    else { tapAt({left: +remove[1], top: +remove[2], right: +remove[3], bottom: +remove[4]}); if (texts(dump()).some(text => text === 'example.org')) problems.push('example.org stayed'); }
  }
  check('allowed sites adds, refuses and removes', problems);

  // Sync opens the Sync sheet; Clear site data asks first.
  open();
  problems = [];
  if (!tapText('Not connected')) problems.push('no Sync row');
  else {
    sleep(1.5);
    if (!texts(dump()).includes('Pair with desktop Blanc')) problems.push('the Sync sheet did not open');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  }
  check('the Sync row opens the Sync sheet', problems);
  open();
  problems = [];
  if (!tapText('Clear cookies, cache & site data')) problems.push('no Clear site data row');
  else {
    sleep(1);
    if (!texts(dump()).some(t => t.startsWith('Clear all cookies, cache, and site data'))) problems.push('no confirmation');
    shot('clear-confirm');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  }
  check('Clear site data asks before it clears', problems);

  // The ways in, and the Island following the setting live. The Island is at the top (set above).
  const launch = () => { adb('shell', 'am', 'force-stop', PACKAGE); adb('shell', 'monkey', '-p', PACKAGE, '-c', 'android.intent.category.LAUNCHER', '1'); sleep(6); };
  const inSettings = () => texts(dump()).includes('Browsing');
  const viaPalette = text => {
    const domain = byId(dump(), 'blanc_island_domain');
    if (!domain) return false;
    tapAt(domain);
    adb('shell', 'input', 'text', text.replace(/ /g, '%s'));
    sleep(1);
    adb('shell', 'input', 'keyevent', 'KEYCODE_ENTER');
    sleep(3);
    return true;
  };
  launch();
  problems = [];
  const island = byId(dump(), 'blanc_island_pill');
  if (!island) problems.push('no Island');
  else if (island.top > height * 0.3) problems.push(`the Island is not at the top (${island.top} of ${height})`);
  check('the Island sits at the top when Settings says Top', problems);

  problems = [];
  if (!viaPalette('/settings')) problems.push('no palette');
  else if (!inSettings()) problems.push('/settings did not open Settings');
  else {
    if (!tapText('Island position')) problems.push('no Island position row');
    else if (!tapText('Bottom')) problems.push('no Bottom option');
    adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
    sleep(2);
    const moved = byId(dump(), 'blanc_island_pill');
    if (!moved) problems.push('no Island after Back');
    else if (moved.bottom < height * 0.7) problems.push(`the Island did not move to the bottom (${moved.bottom} of ${height})`);
    shot('island-moved');
  }
  check('/settings opens Settings, and Island position moves the Island at once', problems);

  launch();
  problems = [];
  if (!viaPalette('blanc://settings#privacy')) problems.push('no palette');
  else {
    const t = texts(dump());
    if (!t.includes('Blanc Blocker')) problems.push('Privacy was not on screen');
    if (t.includes('Browsing')) problems.push('the root was not scrolled to Privacy');
  }
  check('blanc://settings#privacy opens Settings at Privacy', problems);

  launch();
  problems = [];
  if (!viaPalette('blanc://settings#sync')) problems.push('no palette');
  else if (!texts(dump()).includes('Pair with desktop Blanc')) problems.push('the Sync sheet did not open');
  check('blanc://settings#sync opens the Sync sheet', problems);

  launch();
  problems = [];
  const domain = byId(dump(), 'blanc_island_domain');
  if (!domain) problems.push('no Island');
  else {
    tapAt(domain);
    const button = byDescription(dump(), 'Settings');
    if (!button) problems.push('no Settings button in the palette');
    else { tapAt(button); sleep(3); if (!inSettings()) problems.push('the Settings button did not open Settings'); }
  }
  check('the palette\'s Settings button opens Settings', problems);

  // The pages kept under More: every screen of each, one level down, scanned for Chrome's wording.
  // Each row's screen is reached from a fresh start, so a Back that lands somewhere else can't derail
  // the crawl. A row that opens a system screen (Notifications) is checked only up to that row.
  const scanScreen = () => {
    const found = [];
    let previous = '';
    for (let i = 0; i < 8; i++) {
      const t = texts(dump());
      const key = JSON.stringify(t);
      if (key === previous) break;
      previous = key;
      found.push(...t);
      scroll(true);
    }
    return found;
  };
  const wording = (label, all) => [...new Set(all.filter(t => BANNED.some(b => b.test(t)) && !ENGINE_NAMES.test(t)))].map(t => `${label}: "${t}"`);
  // Settings swaps pages with an animation, and a dump taken during it still holds the root's rows;
  // waits until the root's Browsing heading is gone.
  const leftRoot = () => {
    for (let i = 0; i < 10; i++) { if (!texts(dump()).includes('Browsing')) return true; sleep(0.5); }
    return false;
  };
  const visit = (page, row) => {
    open();
    if (!tapText(page) || !leftRoot()) return null;
    screen = page;
    sleep(1.2);
    if (row && !tapText(row)) return null;
    if (row) screen = `${page} > ${row}`;
    sleep(1.2);
    return scanScreen();
  };
  for (const page of ['Site settings', 'Downloads']) {
    problems = [];
    const top = visit(page);
    if (!top) problems.push(`no ${page} row`);
    else {
      problems.push(...wording(page, top));
      // The page's rows: its first-screen titles (not their summaries) that open a screen of their own.
      open();
      tapText(page);
      if (!leftRoot()) problems.push(`${page} never replaced the root`);
      sleep(1.2);
      shot(`more-${page.toLowerCase().replace(/ /g, '-')}`);
      const rows = [...new Set(texts(dump()))].filter(t => !['Settings', 'Search settings', page].includes(t)).slice(0, 10);
      for (const row of rows) {
        const inside = visit(page, row);
        if (inside) problems.push(...wording(`${page} > ${row}`, inside));
      }
    }
    check(`no Chrome or Google wording in ${page}`, [...new Set(problems)]);
    console.log(`${problems.length ? 'FAIL' : 'pass'}  no Chrome or Google wording in ${page}`);
  }

  check('no Settings screen has Chrome\'s help button', [...helpOn].map(where => `help button on ${where}`));

  // Back after more than Chrome's four hours: Chrome would open a new tab page at launch and, finding
  // Blanc's Start Page address instead of its own, fail a check. Blanc reopens the last tab, as the iPhone does.
  problems = [];
  adb('shell', 'am', 'force-stop', PACKAGE);
  adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', "'https://example.com/'", '-p', PACKAGE);
  sleep(6);
  // Home first: Chromium saves which tab is active when it stops, and a bare force-stop skips that.
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
  sleep(3);
  adb('shell', 'am', 'force-stop', PACKAGE);
  const prefs = `/data/data/${PACKAGE}/shared_prefs/${PACKAGE}_preferences.xml`;
  finishPendingSave(command => adb('shell', command), prefs);
  const away = String(Date.now() - 5 * 3600 * 1000);
  // Chrome caches its return time from the launch before; an update from an older build still holds
  // its four hours (14400 s), so the check plants that too.
  const returnTime = 'Chrome.Flags.FeatureParamCached.StartSurfaceReturnTime:start_surface_return_time_on_tablet_seconds';
  const planted = ['Chrome.StartSurface.LastVisibleTimeMs', 'ChromeTabbedActivity.BackgroundTimeMs', returnTime];
  // Drops whatever the file holds for those three (any value, -1 included), then adds them.
  const xml = adb('shell', 'cat', prefs).split('\n')
    .filter(line => !planted.some(name => line.includes(`name="${name}"`)))
    .join('\n')
    .replace('</map>', `    <long name="${planted[0]}" value="${away}" />\n    <long name="${planted[1]}" value="${away}" />\n    <int name="${returnTime}" value="14400" />\n</map>`);
  const local = path.join(evidence, 'prefs-away.xml');
  fs.writeFileSync(local, xml);
  const owner = adb('shell', 'stat', '-c', '%u:%g', prefs).trim();
  adb('push', local, prefs);
  adb('shell', 'chown', owner, prefs);
  adb('shell', 'chmod', '660', prefs);
  fs.rmSync(local);
  const fatal = () => (adb('logcat', '-d', '-b', 'crash').match(/FATAL EXCEPTION/g) || []).length;
  const crashesBefore = fatal();
  adb('shell', 'monkey', '-p', PACKAGE, '-c', 'android.intent.category.LAUNCHER', '1');
  sleep(8);
  if (fatal() > crashesBefore) problems.push('Blanc crashed at launch');
  const shown = texts(dump());
  // The Island shows the page's host as its own text; an exact match, not a substring.
  if (!shown.some(text => text === 'example.com')) problems.push(`the last tab isn't shown: ${JSON.stringify(shown.slice(0, 8))}`);
  shot('back-after-hours');
  check('coming back after hours away reopens the last tab', problems);

  const crashes = adb('logcat', '-d', '-b', 'crash');
  // Later stages clear the buffer, so a crash keeps its log here.
  if (/FATAL EXCEPTION/.test(crashes)) fs.writeFileSync(path.join(evidence, 'crash.txt'), crashes);
  check('no crash during the run', /FATAL EXCEPTION/.test(crashes) ? ['a crash was logged (crash.txt)'] : []);

  fs.writeFileSync(path.join(evidence, 'settings.json'), JSON.stringify(results, null, 2));
  let failed = 0;
  for (const r of results) { console.log(`${r.problems.length ? 'FAIL' : 'pass'}  ${r.case}${r.problems.length ? `: ${r.problems.join('; ')}` : ''}`); if (r.problems.length) failed++; }
  if (failed) process.exitCode = 1;
}

main(process.argv.slice(2));
