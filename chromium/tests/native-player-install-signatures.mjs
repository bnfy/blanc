// Check the actual platform trust decisions without running an installer.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createEvidenceDirectory} from './lib/evidence-file.mjs';
import {NativeFixture} from './lib/fixture.mjs';
import {assertNodeRuntime, assertRendering} from './lib/render-guard.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {createWorld} from './world.mjs';

assertNodeRuntime();
assert.ok(['darwin', 'win32'].includes(process.platform));
const [file, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(file));
createEvidenceDirectory(out);
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-player-trust-'));
const f = new NativeFixture();
const w = createWorld(f);
const result = {candidate: config.candidate, checks: []};
try {
  await f.launch(config, path.join(parent, 'fixture'), {testHooks: true, diskAssets: false});
  await installDriver(f.host);
  await assertRendering(e => f.host.eval(e));
  if (process.platform === 'darwin') {
    const app = path.join(parent, 'Blanc Player.app');
    const contents = path.join(app, 'Contents');
    fs.mkdirSync(path.join(contents, 'MacOS'), {recursive: true});
    fs.copyFileSync('/usr/bin/true', path.join(contents, 'MacOS', 'Player'));
    fs.writeFileSync(path.join(contents, 'Info.plist'), `<plist version="1.0"><dict>
      <key>CFBundleIdentifier</key><string>me.bnfy.blanc.player</string>
      <key>CFBundleExecutable</key><string>Player</string>
      <key>CFBundlePackageType</key><string>APPL</string></dict></plist>`);
    execFileSync('/usr/bin/codesign', ['--force', '-s', '-', app]);
    const check = p => w.native('checkPlayerAppSignature', [p]);
    assert.equal(await check(app), false);
    result.checks.push('an ad hoc signature with the Player identifier is refused');
    const installed = name => {
      for (const dir of ['/Applications', path.join(os.homedir(), 'Applications')]) {
        const app = path.join(dir, name + '.app');
        try {
          return {app, info: fs.readFileSync(path.join(app, 'Contents/Info.plist'))};
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
    };
    const blanc = installed('Blanc');
    if (blanc) {
      assert.equal(execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', '-'],
        {input: blanc.info, encoding: 'utf8'}).trim(), 'me.bnfy.bowser');
      assert.equal(await check(blanc.app), false);
      result.checks.push('released Blanc has the wrong identifier');
    } else if (!process.env.CI) {
      assert.fail('Install released Blanc for the identifier check');
    }
    const player = installed('Blanc Player');
    if (player) {
      assert.equal(await check(player.app), true);
      result.checks.push('the installed Player passes its signature and Gatekeeper checks');
    }
  } else {
    // Emit a real unsigned console executable with the runner's .NET compiler.
    const exe = path.join(parent, 'unsigned.exe');
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Add-Type -TypeDefinition 'public class Sample {public static void Main() {}}' -OutputAssembly $env:SAMPLE_EXE -OutputType ConsoleApplication"],
    {env: {...process.env, SAMPLE_EXE: exe}});
    assert.ok(fs.statSync(exe).size > 0);
    assert.equal(await w.native('checkPlayerInstallerSignature', [exe]), false);
    result.checks.push('an unsigned installer is refused');
  }
  result.result = 'pass';
} catch (error) {
  result.result = error.code === 'BLANC_ENVIRONMENT_STOP' ? 'blocked-environment' : 'fail';
  result.error = String(error.stack);
  process.exitCode = 1;
} finally {
  const exit = await f.close();
  if (exit?.code !== 0) { result.exit = exit; result.result = 'fail'; process.exitCode = 1; }
  fs.rmSync(parent, {recursive: true, force: true});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
