// A4's emulator checks: shipping sync in the sandboxed runner, against the real Worker code and a
// peer running the same bundle under Node's crypto. Fails closed: a missing answer fails.
//
//   node chromium/tests/android/sync.mjs --apk <ChromePublic.apk> --evidence <dir> [--only <text>]
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {Device, PACKAGE, adb, sleep, startFixtures} from './acceptance/support/device.mjs';
import {jsLiteral} from '../lib/js-literal.mjs';
import {answer, call, callNoWait, startWorker, useWorker, value} from './support/sync-device.mjs';

const require = createRequire(import.meta.url);
const {peer} = require('./support/sync-peer.cjs');
const {Desktop} = require('./support/fork-favorites.cjs');
const urls = list => [...list].map(item => item.url).sort();
const holds = (list, url) => new Set(urls(list)).has(url);
async function until(test, what, seconds = 30) {
  for (let waited = 0; waited < seconds; waited++) {
    if (await test()) return;
    await new Promise(done => setTimeout(done, 1000));
  }
  throw Error(`waiting for ${what}`);
}
const sandboxed = () => adb('shell', 'ps', '-A', '-o', 'PID,NAME').split('\n').filter(l => /sandboxed_process/.test(l)).map(l => l.trim().split(/\s+/)[0]);
const FIRST = 'https://example.org/first', PHONE = 'https://example.org/phone';

async function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence'), only = option('--only');
  if (!apk || !evidence) throw Error('Usage: sync.mjs --apk <path> --evidence <dir> [--only <text>]');
  fs.mkdirSync(evidence, {recursive: true});
  adb('install', '-r', apk);
  const stopFixtures = startFixtures();
  // Each check gets its own: the Worker's limits would otherwise carry from one to the next.
  let worker = await startWorker();
  const d = new Device();
  const results = [], measures = {};
  const check = async (name, body, extra = '') => {
    if (only && !name.includes(only)) return;
    try {
      worker.stop();
      worker = await startWorker();
      useWorker(worker, extra);
      adb('logcat', '-c');
      await d.reset();
      results.push({case: name, problems: (await body()) ?? []});
    } catch (error) {
      results.push({case: name, problems: [error.message]});
    }
    const last = results.at(-1);
    console.log(`${last.problems.length ? 'FAIL' : 'pass'} ${last.case}${last.problems.length ? ': ' + last.problems.join('; ') : ''}`);
  };
  // A peer with an account the phone can join, holding one Favorite.
  const startedPeer = async name => {
    const device = peer(name, worker.url);
    if (!(await device.sync.startNew({handle: 'tester'})).ok) throw Error('peer account');
    device.module('bookmarks').saveFavorite(FIRST, 'First');
    await device.pass();
    device.sync.resetRequestWindowForTest();
    return device;
  };
  try {
    await check('a passphrase on the phone reaches the same account as on a peer', async () => {
      const device = peer('Passphrase', worker.url);
      const account = {handle: 'same-account', passphrase: 'correct horse battery staple'};
      if (!(await device.sync.enable(account)).ok) return ['peer enable'];
      device.module('bookmarks').saveFavorite(FIRST, 'First');
      await device.pass();
      const before = sandboxed();
      const started = Date.now();
      const enabled = await value('sync.enable', [account]);
      measures.enableMs = Date.now() - started;
      const runner = sandboxed().find(pid => !before.includes(pid));
      if (runner) measures.runnerPssKb = Number(/TOTAL PSS:\s*(\d+)/.exec(adb('shell', 'dumpsys', 'meminfo', runner))?.[1]);
      if (!enabled.ok) return [JSON.stringify(enabled)];
      const list = await value('bookmarks.listBookmarks');
      return holds(list, FIRST) ? [] : [JSON.stringify(list)];
    });

    await check('the phone joins with a code a peer shows', async () => {
      const device = await startedPeer('Shows');
      const {code} = await device.sync.beginPairing();
      const joined = await value('sync.joinWithCode', [code]);
      if (!joined.ok) return [JSON.stringify(joined)];
      const list = await value('bookmarks.listBookmarks');
      return holds(list, FIRST) ? [] : [JSON.stringify(list)];
    });

    await check('a peer joins with a code the phone shows and gets its Favorite', async () => {
      await value('sync.startNew', [{handle: 'tester'}]);
      await value('bookmarks.saveFavorite', [PHONE, 'Phone']);
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 120);
      await value('sync.resetRequestWindowForTest');
      const {code} = await value('sync.beginPairing', [], 120);
      const device = peer('Joins', worker.url);
      if (!(await device.sync.joinWithCode(code)).ok) return ['peer join'];
      await device.pass();
      const list = device.module('bookmarks').listBookmarks();
      return holds(list, PHONE) ? [] : [JSON.stringify(list)];
    });

    await check('a code another device used comes off the Sync screen, which names the device', async () => {
      await value('sync.startNew', [{handle: 'tester'}]);
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 120);
      d.runInPalette('/sync');
      // The grouped list puts the row below the fold on a phone, so scroll until it shows.
      await d.waitFor(async () => {
        if (d.has({text: 'Add another device'})) return true;
        d.swipe(540, 1500, 540, 700, 300, 1);
        return false;
      }, 'Add another device', 20);
      d.tap({text: 'Add another device'});
      const shown = /\b[0-9A-Z]{4}-[0-9A-Z]{4}\b/;
      await d.waitFor(async () => shown.test(d.dump()), 'the code', 20);
      const code = shown.exec(d.dump())[0];
      const device = peer('Studio', worker.url);
      if (!(await device.sync.joinWithCode(code)).ok) return ['peer join'];
      // A device the phone knows of is what tells it the code was used, so the peer announces itself.
      await device.pass();
      try {
        await d.waitFor(async () => !d.dump().includes(code), 'the used code to go', 60);
      } catch {
        return ['the used code is still on screen a minute later'];
      }
      return d.has({text: 'Studio joined.'}) ? [] : ['the screen does not name the device'];
    });

    await check('a killed runner answers, restarts and keeps what it saved', async () => {
      const device = await startedPeer('Killed');
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await value('bookmarks.saveFavorite', [PHONE, 'Phone']);
      sleep(11);
      const id = callNoWait('sync.syncNow');
      d.killSandboxed();
      const ended = await answer(id);
      const list = await value('bookmarks.listBookmarks');
      if (!holds(list, PHONE)) return [`after the kill: ${JSON.stringify(list)}`];
      await value('sync.resetRequestWindowForTest');
      const synced = await value('sync.syncNow', [], 120);
      await device.pass();
      const kept = urls(device.module('bookmarks').listBookmarks());
      return new Set(kept).has(PHONE) ? [] : [`ended ${JSON.stringify(ended)}, synced ${JSON.stringify(synced)}, peer has ${kept.join()}`];
    });

    await check('a Favorite saved as the runner dies is neither lost nor deleted', async () => {
      const device = await startedPeer('Dies');
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await until(async () => holds(await value('test.favorites'), FIRST), 'the Favorite in Chromium');
      await d.view('https://dying.example/');
      d.menu('Save to Favorites');
      d.killSandboxed();
      await until(async () => holds(await value('bookmarks.listBookmarks'), 'https://dying.example/'), 'the runner to get it again');
      return holds(await value('test.favorites'), 'https://dying.example/') ? [] : ['deleted from Chromium'];
    });

    // runner.flush answered once the runner had handed its stores to the browser, not once they
    // were written. With the stores' folder unwritable the phone still recorded a new Favorite as
    // agreed, and after a restart the runner, which never had it on disk, read as having deleted it.
    await check('a Favorite the runner could not save is not called agreed, and a restart keeps it', async () => {
      const device = await startedPeer('Unsaved');
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await until(async () => holds(await value('test.favorites'), FIRST), 'the Favorite in Chromium');
      const UNSAVED = 'https://unsaved.example/', stores = 'app_chrome/blanc_sync', port = new URL(worker.url).port;
      const asApp = (...command) => adb('shell', 'run-as', PACKAGE, ...command);
      const was = asApp('stat', '-c', '%a', stores).trim();
      // Off the network, so the account can't hand the Favorite back and hide what the phone decided.
      adb('reverse', '--remove', `tcp:${port}`);
      try {
        asApp('chmod', '500', stores);
        try {
          await d.view(UNSAVED);
          d.menu('Save to Favorites');
          await until(async () => holds(await value('bookmarks.listBookmarks'), UNSAVED), 'the runner to hear of it');
          // Time for the pass to end, and for Chromium to save its own bookmarks.
          sleep(10);
          adb('shell', 'am', 'force-stop', PACKAGE);
          if (asApp('cat', `${stores}/bookmarks.json`).includes('unsaved.example')) return ['the store was written after all'];
        } finally {
          asApp('chmod', was, stores);
        }
        await d.launch();
        await until(async () => holds(await value('bookmarks.listBookmarks'), UNSAVED) || !holds(await value('test.favorites'), UNSAVED),
          'the phone to settle the Favorite', 60);
        return holds(await value('test.favorites'), UNSAVED) ? [] : ['deleted from Chromium'];
      } finally {
        adb('reverse', `tcp:${port}`, `tcp:${port}`);
      }
    });

    await check('a lost Keystore key turns Sync off and asks for a code', async () => {
      const device = await startedPeer('Keeps');
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await value('test.loseKey');
      await d.relaunch();
      sleep(4);
      d.runInPalette('/sync');
      await d.waitFor(async () => d.dump().includes('Pairing or recovery code'), 'the code field', 20);
      const status = await value('sync.status');
      // A new device reads the account from the Worker, so this proves nothing there was wiped.
      device.sync.resetRequestWindowForTest();
      const fresh = peer('Fresh', worker.url);
      const pairing = await device.sync.beginPairing();
      if (!pairing.code) return [`the peer could not show a second code: ${JSON.stringify(pairing)}`];
      const joined = await fresh.sync.joinWithCode(pairing.code);
      const passed = await fresh.pass();
      const kept = urls(fresh.module('bookmarks').listBookmarks());
      if (status.enabled !== false) return [`still on: ${JSON.stringify(status)}`];
      return new Set(kept).has(FIRST) ? []
        : [`the account lost its Favorite: join ${JSON.stringify(joined)}, pass ${JSON.stringify(passed)}, kept [${kept}]`];
    });

    await check('a peer\'s Favorite and theme arrive, and a Favorite saved here reaches it', async () => {
      const device = await startedPeer('Profile');
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await until(async () => holds(await value('test.favorites'), FIRST), 'the Favorite in Chromium');
      device.module('settings').setSettings({theme: 'dark'});
      await device.pass();
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 120);
      await until(async () => adb('shell', 'run-as', PACKAGE, 'cat', `shared_prefs/${PACKAGE}_preferences.xml`).includes('name="ui_theme_setting" value="2"'), 'the theme');
      await d.view('https://saved.example/');
      d.menu('Save to Favorites');
      await until(async () => holds(await value('bookmarks.listBookmarks'), 'https://saved.example/'), 'the runner to hear');
      // The Worker allows an account 30 reads a minute, and this check has used them.
      sleep(61);
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 120);
      await device.pass();
      const kept = urls(device.module('bookmarks').listBookmarks());
      return new Set(kept).has('https://saved.example/') ? [] : [kept.join()];
    });

    // Every upload makes the account's other open devices download the store, and they used to upload
    // in turn, for as long as two were on (bnfy/blanc#2185).
    await check('Favorites that did not change are not uploaded', async () => {
      const device = await startedPeer('Quiet');
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await until(async () => holds(await value('test.favorites'), FIRST), 'the Favorite in Chromium');
      const books = device.module('bookmarks');
      // What two passes on each device upload.
      const round = async () => {
        const before = await worker.uploads('bookmarks');
        for (let n = 0; n < 2; n++) {
          await worker.quiet();
          await value('sync.resetRequestWindowForTest');
          await value('sync.syncNow', [], 120);
          device.sync.resetRequestWindowForTest();
          await device.sync.syncNow(['bookmarks']);
        }
        return (await worker.uploads('bookmarks')) - before;
      };
      await round();
      const quiet = [await round(), await round()];
      await value('bookmarks.saveFavorite', [PHONE, 'Phone']);
      const saved = await round();
      const arrived = holds(books.listBookmarks(), PHONE);
      books.removeBookmark([...books.listBookmarks()].find(item => item.url === FIRST).id);
      const removed = await round();
      await until(async () => !holds(await value('test.favorites'), FIRST), 'the delete in Chromium');
      const kept = holds(await value('test.favorites'), PHONE);
      return [...(quiet.some(Boolean) ? [`uploads with nothing changed: ${quiet.join(', ')}`] : []),
        ...(saved === 1 ? [] : [`uploads for one new Favorite: ${saved}`]), ...(arrived ? [] : ['the new Favorite did not arrive']),
        ...(removed === 1 ? [] : [`uploads for one delete: ${removed}`]), ...(kept ? [] : ['the phone lost its own Favorite'])];
    });

    // Folder paths travel whole (" › " inside one folder string), so the peer here, on the shared bundle
    // that predates nested folders, stands in for an older desktop too.
    await check('nested folders and renames cross both ways', async () => {
      const S = ' › ', ACME = 'https://acme.example/';
      const folderOf = (list, url) => list.find(item => item.url === url)?.folder ?? null;
      const device = await startedPeer('Folders');
      device.module('bookmarks').saveFavorite(ACME, 'Acme', '', `Work${S}Clients`);
      await device.pass();
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await until(async () => folderOf(await value('test.favorites'), ACME) === `Work${S}Clients`, 'Work › Clients on the phone', 120);
      device.module('bookmarks').renameFolder(`Work${S}Clients`, 'Accounts');
      await device.pass();
      sleep(61);
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 120);
      await until(async () => folderOf(await value('test.favorites'), ACME) === `Work${S}Accounts`, 'the peer\'s rename on the phone', 60);
      // The phone renames through its Favorites page, as a person's tap does.
      await d.page(`location.assign('chrome://blanc/bookmarks.html')`);
      await d.waitForUrl('chrome://blanc/bookmarks.html');
      const renamed = await d.page(`window.bowserPages.bookmarks.renameFolder('Work', 'Office')`);
      if (!renamed?.ok) return [`the phone's rename: ${JSON.stringify(renamed)}`];
      sleep(61);
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 120);
      await device.pass();
      const there = folderOf(device.module('bookmarks').listBookmarks(), ACME);
      return there === `Office${S}Accounts` ? [] : [`the peer has ${JSON.stringify(there)}`];
    });

    // The rules are tested in Node (tools/favorites-mirror.test.mjs); this is the phone carrying them
    // out in Chromium's bookmark model, against shipping's own Favorites manager.
    const address = name => `https://example.com/${name}`;
    const foldersPhone = async () => {
      const other = new Desktop('Orders', {url: worker.url, env: {records: new Map()}});
      if (!(await other.device.sync.startNew({handle: 'tester'})).ok) throw Error('peer account');
      for (const name of ['a', 'b', 'c']) other.save(name, 'Reading');
      await other.pass();
      other.device.sync.resetRequestWindowForTest();
      const {code} = await other.device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      // What a folder on the phone holds, in Chromium's order; null when it has no such folder.
      const here = async name => {
        const {root, folders} = await value('test.folders');
        const byId = new Map(folders.map(folder => [folder.id, folder]));
        const top = byId.get(root).children.map(child => byId.get(child.id)).filter(Boolean);
        const at = name ? top.find(folder => folder.name === name) : byId.get(root);
        return at ? at.children.map(child => byId.get(child.id)?.name ?? child.url?.split('/').pop() ?? '?') : null;
      };
      const exchange = async () => {
        for (const side of ['phone', 'peer', 'phone']) {
          await worker.quiet();
          if (side === 'peer') { await other.pass(); continue; }
          await value('sync.resetRequestWindowForTest');
          await value('sync.syncNow', [], 120);
        }
      };
      const reach = async (read, wanted, what) => {
        let last;
        for (let tries = 0; tries < 12; tries++) {
          await exchange();
          last = await read();
          if (JSON.stringify(last) === JSON.stringify(wanted)) return;
          await new Promise(done => setTimeout(done, 1000));
        }
        throw Error(`${what}: ${JSON.stringify(last)}, not ${JSON.stringify(wanted)}`);
      };
      await reach(async () => (await here('Reading'))?.sort(), ['a', 'b', 'c'], 'the folder on the phone');
      return {other, here, exchange, reach};
    };

    await check('folder order and empty folders cross both ways', async () => {
      const {other, here, exchange, reach} = await foldersPhone();
      const there = name => other.names(name);
      other.arrange('Reading', 'b', 'c', 'a');
      other.makeFolder('Made there');
      await reach(async () => [await here('Reading'), await here('Made there')], [['b', 'c', 'a'], []], 'an order and an empty folder from the peer');
      await d.page(`location.assign('chrome://blanc/bookmarks.html')`);
      await d.waitForUrl('chrome://blanc/bookmarks.html');
      // The Favorites page's own calls, as a person's taps make them.
      const page = async (member, ...args) => {
        const reply = await d.page(`window.bowserPages.bookmarks.${member}(...${jsLiteral(args)})`);
        if (!reply?.ok) throw Error(`${member}: ${JSON.stringify(reply)}`);
      };
      await page('createFolder', '', 'Made here');
      await reach(async () => there('Made here'), [], 'an empty folder from the phone');
      await page('removeFolder', 'Made there');
      other.dropFolder('Made here');
      await reach(async () => [there('Made there'), await here('Made here'), await here('Made there')], [null, null, null], 'both removals');
      await page('renameFolder', 'Reading', 'Articles');
      await reach(async () => [there('Articles'), there('Reading'), await here('Articles')], [['b', 'c', 'a'], null, ['b', 'c', 'a']], 'the renamed folder');
      // One saved on the phone stays last, where the phone put it. One under Bookmarks bar, in a
      // folder of the same name, syncs by that name and stays under the bar here.
      if (!(await call('test.favoritesSeed', {items: [
        {folders: ['Articles'], url: address('d'), title: 'd'},
        {root: 'bar', folders: ['Articles'], url: address('bar'), title: 'bar'},
      ]})).ok) throw Error('the seed');
      await reach(async () => [there('Articles')?.filter(name => name !== 'bar'), there('Articles')?.length, await here('Articles')],
        [['b', 'c', 'a', 'd'], 5, ['b', 'c', 'a', 'd']], 'one saved here and one under Bookmarks bar');
      const settled = [other.clock(), there('Articles')];
      for (let i = 0; i < 3; i++) await exchange();
      const rested = [other.clock(), there('Articles')];
      return JSON.stringify(rested) === JSON.stringify(settled) ? [] : [`at rest: ${JSON.stringify(settled)} became ${JSON.stringify(rested)}`];
    });

    await check('Your order on the Favorites page is the order another device chose', async () => {
      const {other, here, reach} = await foldersPhone();
      other.makeFolder('Reading › Deep');
      other.arrange('Reading', 'b', 'Deep', 'c', 'a');
      await reach(() => here('Reading'), ['b', 'Deep', 'c', 'a'], 'the order on the phone');
      const page = 'chrome://blanc/bookmarks.html#Reading';
      await d.page(`location.assign(${jsLiteral(page)})`);
      await d.waitForUrl(page);
      await d.page(`localStorage.setItem('blanc.favorites.sort', 'yours'); location.reload()`);
      const shown = () => d.page(`[...document.querySelectorAll('#favList .fav-name')].map(name => name.textContent).join()`);
      await until(async () => await shown() === 'b,Deep,c,a', 'the order on the page');
      // And with the page open, when it changes again.
      other.arrange('Reading', 'Deep', 'a', 'b', 'c');
      await reach(shown, 'Deep,a,b,c', 'the new order on the open page');
      return [];
    });

    await check('an order survives Blanc ending before Chromium saved it', async () => {
      const {other, here, exchange, reach} = await foldersPhone();
      // Chromium writes its bookmarks a couple of seconds after a change.
      const saved = () => adb('shell', 'run-as', PACKAGE, 'sh', '-c', `'md5sum app_chrome/Default/*ookmarks*'`);
      let lost = false;
      for (const order of [['c', 'a', 'b'], ['b', 'c', 'a'], ['a', 'c', 'b'], ['c', 'b', 'a']]) {
        sleep(4);
        const before = saved();
        other.arrange('Reading', ...order);
        await worker.quiet();
        await other.pass();
        const clock = other.clock();
        await worker.quiet();
        await value('sync.resetRequestWindowForTest');
        await value('sync.syncNow', [], 120);
        await until(async () => JSON.stringify(await here('Reading')) === JSON.stringify(order), 'the order on the phone');
        adb('shell', 'am', 'force-stop', PACKAGE);
        lost = saved() === before;
        await d.launch();
        for (let i = 0; i < 3; i++) await exchange();
        await reach(async () => [await here('Reading'), other.names('Reading'), other.clock()], [order, order, clock], 'after the restart');
        if (lost) break;
      }
      return lost ? [] : ['no round ended Blanc before Chromium saved, so nothing was proven'];
    });

    // What the phone has written down as held by both sides: one round below is only a proof if Sync
    // had agreed on the change when Blanc ended, and Chromium hadn't saved it.
    const agreed = () => {
      const xml = adb('shell', 'run-as', PACKAGE, 'cat', `shared_prefs/${PACKAGE}_preferences.xml`);
      const text = value => value.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      const json = name => JSON.parse(text(new RegExp(`<string name="${name}">([^<]*)<`).exec(xml)?.[1] ?? '{}'));
      const seen = /<set name="blanc\.sync\.favorites\.seen">([\s\S]*?)<\/set>/.exec(xml)?.[1] ?? '';
      return {seen: new Set([...seen.matchAll(/<string>([^<]*)</g)].map(each => text(each[1]))),
        titles: json('blanc\\.sync\\.favorites\\.titles'), folders: json('blanc\\.sync\\.favorites\\.folders')};
    };
    const soon = async (test, what) => {
      for (const start = Date.now(); Date.now() - start < 30_000;) {
        if (await test()) return;
        await new Promise(done => setTimeout(done, 100));
      }
      throw Error(`waiting for ${what}`);
    };
    // Each change to a favorite, made on another device and on the phone.
    const act = {
      deleted: {there: (bookmarks, id) => bookmarks.removeBookmark(id), here: 'page.removeMany([id])', want: () => null},
      renamed: {there: (bookmarks, id, name) => bookmarks.editFavorite(id, {title: `${name} again`}),
        here: 'page.edit(id, {title: `${name} again`, url})', want: name => [address(name), `${name} again`, 'Reading']},
      moved: {there: (bookmarks, id) => bookmarks.moveFavorites([id], null), here: 'page.move([id], "")', want: name => [address(name), name, null]},
      'given a new address': {here: 'page.edit(id, {title: name, url: `${url}-new`})', want: name => [`${address(name)}-new`, name, 'Reading']},
      saved: {want: name => [address(name), name, 'Reading']},
    };
    for (const [change, where] of [['deleted', 'elsewhere'], ['deleted', 'on the phone'], ['renamed', 'elsewhere'], ['renamed', 'on the phone'],
      ['moved', 'elsewhere'], ['moved', 'on the phone'], ['given a new address', 'on the phone'], ['saved', 'on the phone']]) {
      await check(`a favorite ${change} ${where} stays so when Blanc ends before Chromium saved it`, async () => {
        const {other, exchange} = await foldersPhone();
        const saved = () => adb('shell', 'run-as', PACKAGE, 'sh', '-c', `'md5sum app_chrome/Default/*ookmarks*'`);
        const bookmarks = other.device.module('bookmarks');
        let lost = false, name;
        // Every favorite with either address, so a copy left behind shows too.
        const only = list => JSON.stringify([...list].filter(item => [address(name), `${address(name)}-new`].includes(item.url))
          .map(item => [item.url, item.title, item.folder ?? null]));
        const phone = async () => only(await value('test.favorites'));
        const runner = async () => only(await value('bookmarks.listBookmarks'));
        for (name of ['w', 'x', 'y', 'z']) {
          const want = JSON.stringify([act[change].want(name)].filter(Boolean));
          if (change !== 'saved') {
            const start = JSON.stringify([[address(name), name, 'Reading']]);
            other.save(name, 'Reading');
            for (let tries = 0; tries < 6 && await phone() !== start; tries++) await exchange();
            if (await phone() !== start) throw Error(`${name} never reached the phone`);
            // Until it has settled as one both sides hold, and Chromium has saved it.
            sleep(12);
            await exchange();
          }
          sleep(4);
          const before = saved();
          if (where === 'elsewhere') {
            act[change].there(bookmarks, other.item(name).id, name);
            await worker.quiet();
            await other.pass();
            await worker.quiet();
            await value('sync.resetRequestWindowForTest');
            await value('sync.syncNow', [], 120);
          } else if (change === 'saved') {
            if (!(await call('test.favoritesSeed', {items: [{folders: ['Reading'], url: address(name), title: name}]})).ok) throw Error('the seed');
          } else {
            await d.page(`location.assign('chrome://blanc/bookmarks.html')`);
            await d.waitForUrl('chrome://blanc/bookmarks.html');
            // The Favorites page's own calls, as a person's taps make them.
            const reply = await d.page(`(async () => {
              const page = window.bowserPages.bookmarks, name = ${jsLiteral(name)}, url = ${jsLiteral(address(name))};
              const find = at => at.favorites.find(item => item.title === name) ?? at.folders.map(find).find(Boolean);
              const id = find(await page.tree()).id;
              return ${act[change].here};
            })()`);
            if (!reply?.ok) throw Error(`the page: ${JSON.stringify(reply)}`);
          }
          await soon(async () => {
            if (await phone() !== want || await runner() !== want) return false;
            const now = agreed(), [url, title, folder] = act[change].want(name) ?? [];
            return url ? now.seen.has(url) && now.titles[url] === title && now.folders[url] === (folder ?? '')
              && (url === address(name) || !now.seen.has(address(name))) : !now.seen.has(address(name));
          }, `Sync to agree on ${name} ${change}`);
          adb('shell', 'am', 'force-stop', PACKAGE);
          lost = saved() === before;
          await d.launch();
          for (let i = 0; i < 3; i++) await exchange();
          const after = [await phone(), await runner(), only(bookmarks.listBookmarks())];
          if (after.some(each => each !== want)) return [`${name}: phone ${after[0]}, runner ${after[1]}, peer ${after[2]}, not ${want}`];
          if (lost) break;
        }
        return lost ? [] : ['no round ended Blanc before Chromium saved, so nothing was proven'];
      });
    }

    // A folder changed on the phone takes its favorites and its order with it.
    for (const [change, call, folders, inside] of [
      ['renamed', ['renameFolder', 'Reading', 'Articles'], ['Articles', 'Shelf'], 'Articles'],
      ['moved', ['moveFolder', 'Reading', 'Shelf'], ['Shelf'], null],
      ['deleted', ['removeFolder', 'Reading'], ['Shelf', 'a', 'b', 'c'], null],
    ]) {
      await check(`a folder ${change} on the phone stays so when Blanc ends before Chromium saved it`, async () => {
        const {other, here, exchange, reach} = await foldersPhone();
        const saved = () => adb('shell', 'run-as', PACKAGE, 'sh', '-c', `'md5sum app_chrome/Default/*ookmarks*'`);
        other.makeFolder('Shelf');
        other.arrange('Reading', 'c', 'a', 'b');
        await reach(async () => [await here('Reading'), await here('Shelf')], [['c', 'a', 'b'], []], 'the folders on the phone');
        const look = async () => JSON.stringify([(await here()).sort(), inside && await here(inside), other.names().sort(), inside && other.names(inside),
          (await value('test.favorites')).filter(item => item.url.startsWith(address(''))).map(item => item.folder)]);
        const where = {renamed: 'Articles', moved: 'Shelf › Reading', deleted: null}[change];
        const want = JSON.stringify([folders, inside && ['c', 'a', 'b'], folders, inside && ['c', 'a', 'b'], [where, where, where]]);
        // Until all of it has settled as held by both sides, and Chromium has saved it.
        sleep(12);
        await exchange();
        await d.page(`location.assign('chrome://blanc/bookmarks.html')`);
        await d.waitForUrl('chrome://blanc/bookmarks.html');
        sleep(4);
        const before = saved();
        const [member, ...args] = call;
        const reply = await d.page(`window.bowserPages.bookmarks.${member}(...${jsLiteral(args)})`);
        if (!reply?.ok) throw Error(`${member}: ${JSON.stringify(reply)}`);
        await soon(() => ['a', 'b', 'c'].every(name => agreed().folders[address(name)] === (where ?? '')), `Sync to agree on the folder ${change}`);
        adb('shell', 'am', 'force-stop', PACKAGE);
        if (saved() !== before) return ['Chromium saved before Blanc ended, so nothing was proven'];
        await d.launch();
        for (let i = 0; i < 3; i++) await exchange();
        const after = await look();
        return after === want ? [] : [`${after}, not ${want}`];
      });
    }

    await check('a folder deleted elsewhere stays deleted when Blanc ends before Chromium saved it', async () => {
      const {other, here, exchange} = await foldersPhone();
      const saved = () => adb('shell', 'run-as', PACKAGE, 'sh', '-c', `'md5sum app_chrome/Default/*ookmarks*'`);
      let lost = false;
      for (const name of ['One', 'Two', 'Three', 'Four']) {
        other.makeFolder(name);
        await exchange();
        await until(async () => (await here(name)) !== null, `${name} on the phone`);
        sleep(4);
        const before = saved();
        other.dropFolder(name);
        await worker.quiet();
        await other.pass();
        await worker.quiet();
        await value('sync.resetRequestWindowForTest');
        await value('sync.syncNow', [], 120);
        await until(async () => (await here(name)) === null, `${name} gone from the phone`);
        adb('shell', 'am', 'force-stop', PACKAGE);
        lost = saved() === before;
        await d.launch();
        for (let i = 0; i < 3; i++) await exchange();
        const after = [await here(name), other.names(name)];
        if (after.some(each => each !== null)) return [`${name} came back: ${JSON.stringify(after)}`];
        if (lost) break;
      }
      return lost ? [] : ['no round ended Blanc before Chromium saved, so nothing was proven'];
    });

    await check('a setting a newer desktop added survives a phone edit and a restart', async () => {
      const device = await startedPeer('Newer');
      const settings = device.module('settings');
      const exportSettings = settings.exportForSync;
      settings.exportForSync = () => {
        const out = exportSettings();
        out.values.futureSetting = 'kept';
        out.meta.futureSetting = Date.now();
        return out;
      };
      settings.setSettings({theme: 'light'});
      await device.pass();
      device.sync.resetRequestWindowForTest();
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      await value('settings.setSettings', [{theme: 'dark'}]);
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 120);
      await d.relaunch();
      const exported = await value('settings.exportForSync');
      return exported.values.futureSetting === 'kept' && exported.values.theme === 'dark' ? [] : [JSON.stringify(exported).slice(0, 300)];
    });

    // A peer and the phone on one account, ready to pass as often as a check needs.
    const paired = async name => {
      const device = await startedPeer(name);
      const {code} = await device.sync.beginPairing();
      await value('sync.joinWithCode', [code]);
      return device;
    };
    // With the Spaces switch on a full pass takes more requests than one window allows, and the
    // phone waits each window out: a minute, or two when a pass of its own was already under way.
    const phonePass = async () => {
      await value('sync.resetRequestWindowForTest');
      await value('sync.syncNow', [], 240);
    };
    const peerTabs = device => {
      const list = [...device.sync.listRemoteDevices()].flatMap(entry => [...entry.tabs]);
      return new Set(list.map(tab => tab.url));
    };

    await check('sharing is off until asked, then open tabs reach a peer and private ones never', async () => {
      const device = await paired('Tabs');
      await d.view('https://shared.example/');
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      sleep(2);
      await d.launch();
      await phonePass();
      await device.pass();
      if (peerTabs(device).has('https://shared.example/')) return ['shared before asked'];
      await value('sync.setSyncTabs', [true]);
      d.menu('New Private Tab');
      sleep(2);
      d.runInPalette('https://shared2.example/');
      await d.waitForUrl('https://shared2.example/', 20);
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      sleep(2);
      await d.launch();
      await phonePass();
      await device.pass();
      const seen = peerTabs(device);
      if (!seen.has('https://shared.example/')) return [`missing: ${[...seen].join()}`];
      if (seen.has('https://shared2.example/')) return ['a private tab reached the peer'];
      await value('sync.setSyncTabs', [false]);
      await phonePass();
      await device.pass();
      return peerTabs(device).has('https://shared.example/') ? ['still shared after turning it off'] : [];
    });

    await check('an open tab reaches a peer with its icon, and keeps it over a restart', async () => {
      const device = await paired('Icons');
      await value('sync.setSyncTabs', [true]);
      await d.view('https://site.example/icon');
      sleep(3);
      // In front of the other, so that one isn't loaded again after the restart below.
      await d.view('https://plain.example/');
      const icons = async () => {
        // Going home is one of the times the phone reports its tabs.
        adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
        sleep(3);
        await d.launch();
        await value('sync.resetRequestWindowForTest');
        await value('sync.syncNow', [['session', 'icons']], 240);
        device.sync.resetRequestWindowForTest();
        await device.sync.syncNow(['session', 'icons']);
        return new Map([...device.sync.listRemoteDevices()].flatMap(entry => [...entry.tabs]).map(tab => [tab.url, tab.favicon]));
      };
      const problems = [];
      for (const when of ['first', 'after a restart']) {
        const seen = await icons();
        const icon = seen.get('https://site.example/icon');
        const side = icon ? Buffer.from(icon.split(',')[1], 'base64').readUInt32BE(16) : 0;
        if (side !== 32) problems.push(`${when}: ${seen.has('https://site.example/icon') ? `the icon is ${side || 'missing'}` : 'the tab is missing'}`);
        if (seen.get('https://plain.example/') !== null) problems.push(`${when}: a page without an icon shows ${seen.get('https://plain.example/')}`);
        if (when === 'first') {
          // Chromium writes a page's icon to its database up to ten seconds after it loads.
          sleep(12);
          adb('shell', 'am', 'force-stop', PACKAGE);
          await d.launch();
          sleep(3);
        }
      }
      return problems;
    });

    await check('a tab closed here reaches a peer, a peer\'s close reopens from the palette, a private close stays', async () => {
      const device = await paired('Closer');
      await value('sync.setSyncSpaces', [true]);
      device.sync.setSyncSpaces(true);
      const peerClosed = () => [...device.module('synced-closed').inbox(device.sync.sharedContext())];
      await d.view('https://closed-here.example/');
      d.runInPalette('/close');
      d.menu('New Private Tab');
      sleep(2);
      d.runInPalette('https://closed-private.example/');
      await d.waitForUrl('https://closed-private.example/', 20);
      d.runInPalette('/close');
      await phonePass();
      await device.pass();
      const rows = new Set(peerClosed().map(row => row.url));
      if (!rows.has('https://closed-here.example/')) return [`not on the peer: ${[...rows].join()}`];
      if (rows.has('https://closed-private.example/')) return ['a private close reached the peer'];
      const ctx = device.sync.sharedContext();
      device.module('synced-closed').addOwnItem(ctx, {id: 'peer-closed-1', url: 'https://closed-there.example/',
        title: 'Closed there', closedAt: Date.now(), spaceId: null});
      device.sync.resetRequestWindowForTest();
      await device.pass();
      // The Worker allows an account 30 reads a minute; these passes are far faster than a phone's.
      sleep(61);
      await phonePass();
      await until(async () => [...await value('closed.inbox')].some(row => row.id === 'peer-closed-1'), 'the peer\'s close');
      d.tap({id: 'blanc_island_domain'});
      await d.scrollPaletteTo('Recently closed', 'the band');
      d.tap({desc: /^Recently closed, 2,/});
      await d.waitFor(async () => d.dump().includes('Closed on Closer'), 'the device line', 15);
      d.tap({text: 'Closed there'});
      await d.waitForUrl('https://closed-there.example/', 20);
      await until(async () => ![...await value('closed.inbox')].some(row => row.id === 'peer-closed-1'), 'the row to go');
      return [];
    });

    // Forget on a tab closed here took it off the phone only: the peer went on listing it for a day.
    await check('forgetting a tab closed here takes it off the peer too', async () => {
      const device = await paired('Forgetter');
      await value('sync.setSyncSpaces', [true]);
      device.sync.setSyncSpaces(true);
      const pages = ['https://forget-one.example/', 'https://forget-two.example/'];
      const onPeer = () => [...device.module('synced-closed').inbox(device.sync.sharedContext())].map(row => row.url).filter(url => pages.includes(url)).sort();
      // Only the store these rows travel in: with the Spaces switch on, a full pass on the phone
      // waits out its request window, a minute or two. This one waits as long when a pass of the
      // phone's own is under way and has the window, so it gets the same time as a full pass.
      const closedPass = async what => {
        await value('sync.resetRequestWindowForTest');
        try { await value('sync.syncNow', [['closed']], 240); } catch (error) { throw Error(`${what}: ${error.message}`); }
      };
      for (const page of pages) {
        await d.view(page);
        d.runInPalette('/close');
      }
      await closedPass('the pass after closing');
      await device.pass();
      if (onPeer().length !== 2) return [`not both on the peer: ${onPeer().join()}`];
      d.tap({id: 'blanc_island_domain'});
      await d.scrollPaletteTo('Recently closed', 'the band');
      d.tap({desc: /^Recently closed, 2,/});
      const shown = () => { const xml = d.dump(); return pages.filter(page => xml.includes(new URL(page).host)); };
      await d.waitFor(async () => shown().length === 2, 'both rows', 15);
      d.tap({desc: /Forget closed tab/});
      await d.waitFor(async () => shown().length === 1, 'one row to go', 15);
      const kept = shown();
      // The Worker allows an account 30 reads a minute; these passes are far faster than a phone's.
      sleep(61);
      await closedPass('the pass after Forget');
      device.sync.resetRequestWindowForTest();
      await device.pass();
      return onPeer().join() === kept.join() ? [] : [`the peer lists ${onPeer().join() || 'neither'}, the phone ${kept.join()}`];
    });

    await check('closing a tab without Sync keeps it in the palette, and the row survives a restart', async () => {
      await d.view('https://closed-alone.example/');
      d.runInPalette('/close');
      await d.relaunch();
      d.tap({id: 'blanc_island_domain'});
      await d.scrollPaletteTo('Recently closed', 'the band');
      d.tap({desc: /^Recently closed, 1,/});
      await d.waitFor(async () => d.dump().includes('closed-alone.example'), 'the row', 15);
      return [];
    });

    await check('a sent page waits in the palette, opens in a tab and goes', async () => {
      const device = await paired('Sender');
      await device.pass();
      const targets = [...device.sync.listSendTargets()];
      if (!targets.length) return ['no target on the peer'];
      device.sync.resetRequestWindowForTest();
      const sent = await device.sync.sendTab({url: 'https://sent.example/', title: 'Sent page', to: targets[0].id});
      if (sent.status !== 'sent') return [JSON.stringify(sent)];
      // The Worker allows an account 30 reads a minute; these passes are far faster than a phone's.
      sleep(61);
      await phonePass();
      await until(async () => [...await value('sync.listSentToThisDevice')].length === 1, 'the page to arrive');
      d.tap({id: 'blanc_island_domain'});
      await d.waitFor(async () => d.dump().includes('Sent page'), 'the sent row', 15);
      d.tap({text: 'Sent page'});
      await d.waitForUrl('https://sent.example/', 20);
      await until(async () => [...await value('sync.listSentToThisDevice')].length === 0, 'the page to go');
      return [];
    });

    await check('a sent page reaches an open Start Page and dismisses there', async () => {
      const device = await paired('Start');
      await device.pass();
      const [target] = [...device.sync.listSendTargets()];
      device.sync.resetRequestWindowForTest();
      await device.sync.sendTab({url: 'https://onstart.example/', title: 'On the Start Page', to: target.id});
      sleep(61);
      await phonePass();
      // The list belongs to the Ledger layout, so on Billboard it's filled but out of sight.
      const shown = async () => d.page(`document.getElementById('sentList').textContent.includes('On the Start Page')`);
      await until(shown, 'the row on the Start Page');
      await d.page(`document.querySelector('.sent-dismiss').click()`);
      await until(async () => [...await value('sync.listSentToThisDevice')].length === 0, 'the dismissal');
      return [];
    });

    await check('/send sends the current page to the named device', async () => {
      const device = await paired('Receiver');
      await d.view('https://tosend.example/');
      await until(async () => [...await value('sync.listSendTargets')].length > 0, 'a target');
      d.runInPalette('/send Receiver');
      // The Worker allows an account 30 reads a minute, and pairing has used most of them.
      sleep(61);
      device.sync.resetRequestWindowForTest();
      await device.pass();
      const inbox = [...device.sync.listSentToThisDevice()];
      return inbox.some(item => item.url === 'https://tosend.example/') ? [] : [JSON.stringify(inbox)];
    });

    await check('a background run with no window keeps this phone\'s tabs and brings Favorites', async () => {
      const device = await paired('Background');
      await d.view('https://kept.example/');
      await value('sync.setSyncTabs', [true]);
      await d.relaunch();
      sleep(61);
      await phonePass();
      await device.pass();
      if (!peerTabs(device).has('https://kept.example/')) return ['the tab never reached the peer'];
      device.module('bookmarks').saveFavorite('https://later.example/', 'Later');
      sleep(61);
      device.sync.resetRequestWindowForTest();
      await device.pass();
      adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
      sleep(2);
      adb('shell', 'am', 'kill', PACKAGE);
      sleep(2);
      // pidof exits non-zero when nothing runs, which is what this check needs.
      let running = true;
      try { adb('shell', 'pidof', PACKAGE); } catch { running = false; }
      if (running) return ['Blanc is still running'];
      sleep(61);
      adb('shell', 'cmd', 'jobscheduler', 'run', '-f', PACKAGE, '120');
      sleep(20);
      device.sync.resetRequestWindowForTest();
      await device.pass();
      if (!peerTabs(device).has('https://kept.example/')) return ['the run wiped this phone\'s tabs'];
      // Before any window opens, so only the background run can have brought it.
      if (!adb('shell', 'run-as', PACKAGE, 'cat', 'app_chrome/blanc_sync/bookmarks.json').includes('later.example')) return ['the job brought nothing'];
      await d.launch();
      await until(async () => holds(await value('test.favorites'), 'https://later.example/'), 'the Favorite');
      return [];
    });

    await check('three early endings stop the runner, and it says so', async () => {
      for (let i = 0; i < 3; i++) {
        await value('sync.status');
        d.killSandboxed();
        sleep(1);
      }
      const result = await call('sync.status');
      return result.ok === false && result.error === 'unavailable' ? [] : [JSON.stringify(result)];
    });

    await check('a wrong bundle never runs', async () => {
      const result = await call('sync.status');
      return result.ok === false ? [] : [JSON.stringify(result)];
    }, '--blanc-sync-test-bad-bundle');
  } finally {
    worker.stop();
    stopFixtures();
  }
  fs.writeFileSync(path.join(evidence, 'sync.json'), JSON.stringify({results, measures, checkedAt: new Date().toISOString()}, null, 2) + '\n');
  console.log(`Sync: ${JSON.stringify(measures)}`);
  if (!results.length || results.some(r => r.problems.length)) process.exitCode = 1;
  process.exit();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(`Sync: ${error.message}`); process.exit(1); });
}
