// Pictures of the Blanc 2 Password Manager and Profile Picker for a person to look at.
//   node chromium/tests/native-blanc2-screens.mjs CONFIG OUT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {NativeFixture} from './lib/fixture.mjs';
import {waitFor} from './lib/cdp.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';
import {createProfile, picker} from './fork-steps/profiles.mjs';
const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
fs.mkdirSync(out, {recursive: true});
const f = new NativeFixture(), w = createWorld(f), result = {candidate: config.candidate, checks: [], errors: []};
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-screens-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const deep = `const all=(s,r=document)=>[...r.querySelectorAll('*')].flatMap(e=>[...(e.matches(s)?[e]:[]),...(e.shadowRoot?all(s,e.shadowRoot):[])]);`;
const target = (re) => waitFor(async () => (await f.targets()).find((t) => re.test(t.url)), Boolean, String(re), 15000);
async function shots(page, name, sizes, schemes = ['light', 'dark']) {
  for (const [label, width, height] of sizes) for (const scheme of schemes) {
    if (width) await page.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
    // The browser's own Light or Dark: its color page doesn't follow an emulated one.
    await w.call('setAppearance', scheme);
    await sleep(1200);
    const {data} = await page.send('Page.captureScreenshot', {format: 'png'});
    fs.writeFileSync(path.join(out, `${name}-${label}-${scheme}.png`), Buffer.from(data, 'base64'));
    const cut = await page.eval(`(()=>{${deep}const d=document.documentElement;return {over:d.scrollWidth-d.clientWidth,cut:all('button,cr-button,h1,h2,a').filter(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1).map(e=>(e.id||e.innerText||e.tagName).slice(0,40))}})()`);
    result.checks.push({name, label, scheme, dark: await page.eval(`matchMedia('(prefers-color-scheme: dark)').matches+' '+getComputedStyle(document.body).backgroundColor`), ...cut});
  }
}
const part = async (name, run) => { try { await run(); } catch (error) { result.errors.push(name + ': ' + String(error.stack || error).slice(0, 700)); process.exitCode = 1; } };
try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host); await w.reset();
  await w.call('setWindowContentSize', 1280, 900).catch(() => 0);
  const sizes = [['wide', 1280, 860], ['narrow', 620, 860]];
  await part('passwords', async () => {
    await w.call('openTab', f.base + '/screens');
    const page = await f.connectTarget(await target(/\/screens$/));
    await page.send('Page.navigate', {url: 'chrome://password-manager/passwords'}); await sleep(2500);
    result.url = await page.eval('location.href');
    await shots(page, 'passwords-empty', sizes);
    const added = await page.eval(`(async()=>{const r=[];for(const [u,n] of [['https://example.com','sam@example.com'],['https://example.org','sam'],['https://a-much-longer-site-name.example.net','a.long.user.name@example.net']]){try{await chrome.passwordsPrivate.addPassword({url:u,username:n,password:'Test-only-1234!',note:'',useAccountStore:false});r.push('ok')}catch(e){r.push(String(e))}}return r})()`);
    result.added = added; await sleep(1500);
    await shots(page, 'passwords-list', sizes);
    for (const [name, route] of [['checkup', 'checkup'], ['settings', 'settings']]) {
      await page.send('Page.navigate', {url: 'chrome://password-manager/' + route}); await sleep(1800); await shots(page, 'passwords-' + name, sizes);
    }
  });
  await part('picker', async () => {
    await createProfile(w, 'Work');
    // The window takes light or dark when it opens, so each has its own.
    for (const scheme of ['light', 'dark']) {
      await w.call('setAppearance', scheme);
      for (const t of (await f.targets()).filter((t) => t.url.startsWith('chrome://profile-picker')))
        await f.host.send('Target.closeTarget', {targetId: t.id ?? t.targetId});
      await waitFor(async () => !(await f.targets()).some((t) => t.url.startsWith('chrome://profile-picker')), Boolean, 'the old profile window to close', 10000);
      await picker(w);
      const page = await f.connectTarget(await target(/^(chrome|blanc):\/\/profile-picker/)); await sleep(2000);
      await shots(page, 'picker', [['normal', 800, 600], ['small', 480, 560]], [scheme]);
    }
  });
} catch (error) { result.errors.push(String(error.stack || error).slice(0, 900)); process.exitCode = 1; }
finally { await f.close().catch(() => 0); fs.rmSync(parent, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2)); console.log(JSON.stringify(result)); }
