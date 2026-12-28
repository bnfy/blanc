// Settings → Profiles, the profile photo (patch 0170): a picture chosen there is
// previewed and not saved until asked, Save keeps it when Settings opens again,
// a file that isn't a picture is refused with a message, and Remove brings the
// Sunrise back. Files are given to the page's own file input, so the system's
// file dialog isn't covered. It also pictures that page and the private Start
// Page, in light and dark, for a person to look at.
//   node chromium/tests/native-profile-photo.mjs CONFIG OUT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';

const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
assert.equal(fs.existsSync(out), false);
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, checks: []};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-profile-photo-'));
const picture = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc/branding/beta/dock/Ink-light.png');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Settings is nested shadow roots: search them all.
const deep = `const all=(s,r=document)=>[...r.querySelectorAll('*')].flatMap(e=>[...(e.matches(s)?[e]:[]),...(e.shadowRoot?all(s,e.shadowRoot):[])]);`;
const openProfile = async () => {
  // Blanc's own links name only Settings' sections; a tab opened at this page moves to the sheet.
  await f.browser.send('Target.createTarget', {url: 'chrome://settings/manageProfile'});
  const target = await waitFor(async () => (await f.targets()).find((t) => /^(blanc|chrome):\/\/settings\/manageProfile/.test(t.url)), Boolean, 'Settings → Profiles', 15000);
  const page = await f.connectTarget(target);
  const run = (code) => page.eval(`(async()=>{${deep}${code}})()`);
  const view = () => run(`const a=all('#photoAction')[0],s=all('#photoSecondary')[0],i=all('img.photo')[0],e=all('.photo-row [role="alert"]')[0];
    return a?{action:a.innerText.trim(),busy:a.disabled,secondary:!!s&&!s.hidden,photo:i?i.src.slice(0,22):null,error:e?e.innerText.trim():''}:null`);
  await waitFor(view, (v) => v && !v.busy, 'the photo controls', 15000);
  const choose = async (file) => {
    const {result: input} = await page.send('Runtime.evaluate', {expression: `(()=>{${deep}return all('#photoInput')[0]})()`});
    await page.send('DOM.setFileInputFiles', {files: [file], objectId: input.objectId});
  };
  return {page, run, view, choose};
};
const shoot = async (page, name) => {
  await sleep(500);
  const {data} = await page.send('Page.captureScreenshot', {format: 'png'});
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64'));
};
const scheme = (page, value) => page.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value}]});
const closeSheet = async () => {
  await f.host.eval('window.BlancPrototypeHost.closeSheet()');
  await waitFor(async () => (await f.targets()).some((t) => /:\/\/settings\/manageProfile/.test(t.url)), (open) => !open, 'Settings closes', 15000);
};
try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host);
  await w.reset();
  await w.call('setWindowContentSize', 1280, 900).catch(() => 0);

  let s = await openProfile();
  const first = await s.view();
  assert.equal(first.photo, null, 'a new profile has no photo');
  assert.equal(first.secondary, false, 'and nothing to remove');
  await shoot(s.page, 'profile-1-none');

  await s.choose(picture);
  const preview = await waitFor(s.view, (v) => v?.photo && !v.busy, 'the preview', 15000);
  assert.notEqual(preview.action, first.action, 'the button offers to save');
  await shoot(s.page, 'profile-2-preview');
  await closeSheet();
  s = await openProfile();
  assert.equal((await s.view()).photo, null, 'a preview that was not saved is not kept');
  result.checks.push('a chosen picture is previewed, and is not kept unless it is saved');

  await s.choose(picture);
  await waitFor(s.view, (v) => v?.photo && !v.busy, 'the preview again', 15000);
  await s.run(`all('#photoAction')[0].click()`);
  await waitFor(s.view, (v) => v?.photo && !v.busy && v.action !== preview.action, 'the saved photo', 15000);
  await closeSheet();
  s = await openProfile();
  const kept = await waitFor(s.view, (v) => v?.photo, 'the photo after Settings opens again', 15000);
  assert.equal(kept.secondary, true, 'a saved photo can be removed');
  for (const mode of ['light', 'dark']) { await scheme(s.page, mode); await shoot(s.page, 'profile-3-saved-' + mode); }
  result.checks.push('a saved photo is still there when Settings opens again');

  const text = path.join(parent, 'not-a-picture.png');
  fs.writeFileSync(text, 'This is not a picture.');
  await s.choose(text);
  const refused = await waitFor(s.view, (v) => v?.error && !v.busy, 'the message', 15000);
  assert.ok(refused.photo, 'the saved photo stays');
  result.checks.push('a file that is not a picture is refused with a message, and the saved photo stays');

  await s.run(`all('#photoSecondary')[0].click()`);
  await waitFor(s.view, (v) => v && !v.photo && !v.busy, 'the photo is removed', 15000);
  await closeSheet();
  s = await openProfile();
  assert.equal((await s.view()).photo, null, 'and stays removed');
  result.checks.push('Remove takes the photo away for good');
  await closeSheet();

  const before = new Set((await f.targets()).map((t) => t.id));
  await w.call('openTab', 'blanc://newtab/?private=1', {private: true});
  const target = await waitFor(async () => (await f.targets()).find((t) => t.type === 'page' && /newtab/.test(t.url) && !before.has(t.id)), Boolean, 'the private Start Page', 15000);
  const start = await f.connectTarget(target);
  await sleep(2600); // the page's 2 s cross-fade
  for (const mode of ['light', 'dark']) { await scheme(start, mode); await shoot(start, 'private-start-' + mode); }
  result.checks.push('the private Start Page opens and is pictured');
  result.result = 'pass';
} catch (error) {
  result.result = 'fail';
  result.error = String(error.stack || error);
  result.targets = (await f.targets().catch(() => [])).map((t) => `${t.type} ${t.url}`);
  process.exitCode = 1;
} finally {
  await f.close().catch(() => 0);
  fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
