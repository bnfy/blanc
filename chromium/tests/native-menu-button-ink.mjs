// The menu button on Windows and Linux sits on the Start Page's wallpaper, so
// its lines must stand out (3:1, WCAG 1.4.11) against a daytime picture in dark
// mode and a night one in light mode as well. It runs this checkout's Island,
// not the build's, so a change can be checked before it is built. On a Mac,
// which has no such button, it shows the button only to measure it.
//   node chromium/tests/native-menu-button-ink.mjs CONFIG OUT
// BLANC_MENU_INK_ASSETS names an Island folder to measure instead.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {decodePng, contrastIn} from './android/private-look.mjs';

const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
assert.equal(fs.existsSync(out), false);
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, checks: [], contrast: {}};
// Liquid Glass would draw the picture under the page, where its capture can't see it.
if (process.platform === 'darwin') f.extraArgs = ['--disable-features=BlancMacLiquidGlass'];
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-menu-ink-'));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tree = path.join(parent, 'tree');
const git = (...args) => execFileSync('git', ['-C', root, ...args], {stdio: ['ignore', 'ignore', 'inherit']});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const strip = `document.getElementById('strip')`;
try {
  config.assets = process.env.BLANC_MENU_INK_ASSETS || path.join(parent, 'assets');
  if (!process.env.BLANC_MENU_INK_ASSETS) {
    // assets.mjs hashes each file, and a Windows runner's default core.autocrlf
    // hands it CRLF copies, so assemble from a checkout without that.
    git('-c', 'core.autocrlf=false', 'worktree', 'add', '--detach', tree, 'HEAD');
    execFileSync(process.execPath, [path.join(tree, 'chromium/tools/assets.mjs'), `--out=${config.assets}`], {cwd: tree, stdio: ['ignore', 'ignore', 'inherit']});
  }
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: true});
  await installDriver(f.host);
  await w.reset();
  await w.call('setWindowContentSize', 1280, 800).catch(() => 0);
  const target = await waitFor(async () => (await f.targets()).find((t) => t.type === 'page' && /newtab/.test(t.url)), Boolean, 'the Start Page', 15000);
  const start = await f.connectTarget(target);
  if (process.platform === 'darwin') await f.host.eval(`${strip}.contentDocument.getElementById('mainMenuButton').hidden = false`);
  for (const appearance of ['light', 'dark']) {
    await w.call('setAppearance', appearance);
    await waitFor(() => f.host.eval(`matchMedia('(prefers-color-scheme: dark)').matches`), (dark) => dark === (appearance === 'dark'), appearance + ' mode', 10000);
    for (const picture of ['light', 'dark']) {
      await start.eval(`document.querySelector('[data-kickturn-mode="${picture}"]').click()`);
      const tone = await waitFor(() => f.host.eval(`document.documentElement.dataset.bandTone`), (t) => t === picture, `the ${picture} picture behind the band`, 10000);
      await sleep(2600); // the page's 2 s cross-fade
      const box = await f.host.eval(`(() => { const frame = ${strip}, at = frame.getBoundingClientRect(),
        r = frame.contentDocument.querySelector('#mainMenuButton svg').getBoundingClientRect();
        return {x: Math.round(at.x + r.x), y: Math.round(at.y + r.y), width: Math.round(r.width), height: Math.round(r.height), scale: devicePixelRatio}; })()`);
      assert.ok(box.width > 8, 'the menu button is drawn');
      const {data} = await f.host.send('Page.captureScreenshot', {format: 'png', clip: {x: 0, y: 0, width: 400, height: 80, scale: 1}});
      const png = Buffer.from(data, 'base64'), name = `${appearance}-mode-${picture}-picture`;
      fs.writeFileSync(path.join(out, name + '.png'), png);
      const image = decodePng(png), scale = image.width / 400;
      const seen = contrastIn(image, {left: Math.round(box.x * scale), top: Math.round(box.y * scale),
        right: Math.round((box.x + box.width) * scale), bottom: Math.round((box.y + box.height) * scale)});
      result.contrast[name] = {tone, ...seen};
    }
  }
  for (const [name, seen] of Object.entries(result.contrast)) {
    assert.ok(seen.contrast >= 3, `${name}: ${seen.contrast}:1`);
    result.checks.push(`${name}: ${seen.contrast}:1`);
  }
  result.result = 'pass';
} catch (error) {
  result.result = 'fail';
  result.error = String(error.stack || error);
  process.exitCode = 1;
} finally {
  await f.close().catch(() => 0);
  if (fs.existsSync(tree)) try { git('worktree', 'remove', '--force', tree); } catch { /* the folder goes below */ }
  fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
