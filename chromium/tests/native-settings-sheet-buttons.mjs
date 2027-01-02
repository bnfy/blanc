// Settings buttons that look for their own window. Blanc shows Settings in a
// sheet, which is no tab, and Chromium stops the whole app when it finds none
// (Password Manager crashed every beta through 2.0.0-beta.37).
//   node chromium/tests/native-settings-sheet-buttons.mjs CONFIG OUT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';
import {jsLiteral} from './lib/js-literal.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, checks: [], errors: []};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-settings-buttons-'));
const sheetTarget = async () => (await f.targets()).find((t) => /^(chrome|blanc):\/\/settings\//.test(t.url));
const deep = `const all=(s,r=document)=>[...r.querySelectorAll('*')].flatMap(e=>[...(e.matches(s)?[e]:[]),...(e.shadowRoot?all(s,e.shadowRoot):[])]);`;
async function openSettings(route) {
  await w.call('openTab', f.base + '/settings-' + route);
  const tab = await f.connectTarget(await waitFor(async () => (await f.targets()).find((t) => t.url.endsWith('/settings-' + route)), Boolean, 'the page under Settings', 15000));
  await tab.send('Page.navigate', {url: 'chrome://settings/' + route}).catch(() => 0);
  const sheet = await f.connectTarget(await waitFor(sheetTarget, Boolean, 'Settings', 15000));
  // In the sheet the page under it stays where it was.
  assert.ok((await f.targets()).some((t) => t.url.endsWith('/settings-' + route)), 'Settings opened in a tab, not in the sheet');
  return sheet;
}
const check = async (name, route, press, lands) => {
  try {
    const sheet = await openSettings(route);
    await waitFor(() => sheet.eval(`(()=>{${deep}${press}})()`).catch(() => false), Boolean, name + ' button', 15000);
    if (lands) {
      const opened = await waitFor(async () => (await f.targets()).find((t) => lands.test(t.url)), Boolean, name + ' page', 15000);
      await waitFor(sheetTarget, (t) => !t, 'the sheet to close', 10000);
      result.checks.push({name, url: opened.url});
    } else {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      assert.ok((await f.targets()).length, 'Blanc is still running');
      result.checks.push({name, alive: true});
    }
  } catch (error) { result.errors.push(name + ': ' + String(error.stack || error).slice(0, 600)); process.exitCode = 1; }
};
const click = (pattern) => `const e=all('cr-link-row,cr-button,button').find(e=>e.offsetParent&&${pattern}.test((e.label||e.innerText||'').trim()));if(!e)return false;setTimeout(()=>e.click(),50);return true`;
const send = (message, ...args) => `setTimeout(()=>chrome.send(${jsLiteral(message)},${jsLiteral(args)}),50);return true`;
try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host); await w.reset();
  await check('Password Manager', 'autofill', click('/^Password Manager/'), /password-manager\/passwords/);
  await check('Password check', 'privacy', send('showPasswordManager', 1), /password-manager\/checkup/);
  await check('Get help with Blanc', 'help', click('/^Get help/'), /^https:\/\/blanc\.day\/support/);
  // Last: it leaves the system's file dialog open.
  await check('Import from a bookmarks file', 'importData', send('importFromBookmarksFile'), null);
} catch (error) { result.errors.push(String(error.stack || error).slice(0, 900)); process.exitCode = 1; }
finally { await f.close().catch(() => 0); fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 1)); }
