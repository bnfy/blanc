'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('native candidate dispatcher accepts only one sandboxed CDM service tuple', { skip: process.platform !== 'darwin' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-cdm-dispatch-unit-'));
  try {
    const source = path.resolve(__dirname, '../../scripts/ecs-cdm-dispatch.c');
    fs.writeFileSync(path.join(dir, 'test.c'), `#define main dispatcher_main\n#include ${JSON.stringify(source)}\n#undef main\nint main(int argc, char **argv) { return is_cdm(argc, argv) ? 0 : 1; }\n`);
    const executable = path.join(dir, 'test');
    execFileSync('xcrun', ['clang', '-Wall', '-Wextra', '-Werror', path.join(dir, 'test.c'), '-o', executable]);
    const good = ['--type=utility', '--utility-sub-type=media.mojom.CdmServiceBroker', '--service-sandbox-type=cdm', '--seatbelt-client=5'];
    execFileSync(executable, good);
    for (const args of [[], good.slice(0, 3), ...good.map((_, i) => good.filter((__, j) => i !== j)),
      ...good.map(value => [...good, value]), [...good, '--no-sandbox'], [...good, '--disable-sandbox'],
      [...good.slice(0, 3), '--seatbelt-client=abc'], [...good, '--type=renderer'],
      ['--type=utility', '--utility-sub-type=node.mojom.NodeService', '--service-sandbox-type=none', '--seatbelt-client=5']]) {
      assert.throws(() => execFileSync(executable, args));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// Blanc Player (owner, 2026-11-29: "Player's own names"): the same dispatcher,
// compiled with BLANC_APP_NAME, routes Player's own helpers; with no name it
// routes Blanc's exactly as before.
function routeInFakeBundle(appName, define) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-cdm-route-unit-'));
  try {
    const frameworks = path.join(dir, `${appName}.app/Contents/Frameworks`);
    const helperDir = path.join(frameworks, `${appName} Helper.app/Contents/MacOS`);
    const pluginDir = path.join(frameworks, `${appName} Helper (Plugin).app/Contents/MacOS`);
    fs.mkdirSync(helperDir, { recursive: true });
    fs.mkdirSync(pluginDir, { recursive: true });
    const marker = path.join(dir, 'ran');
    const stub = (file, label) => { fs.writeFileSync(file, `#!/bin/sh\necho ${label} > "${marker}"\n`); fs.chmodSync(file, 0o755); };
    stub(path.join(helperDir, `${appName} Core Helper`), 'core');
    stub(path.join(pluginDir, `${appName} Helper (Plugin)`), 'plugin');
    const dispatcher = path.join(helperDir, `${appName} Helper`);
    execFileSync('xcrun', ['clang', '-Wall', '-Wextra', '-Werror', ...define, path.resolve(__dirname, '../../scripts/ecs-cdm-dispatch.c'), '-o', dispatcher]);
    const run = (args) => { fs.rmSync(marker, { force: true }); execFileSync(dispatcher, args); return fs.readFileSync(marker, 'utf8').trim(); };
    return {
      cdm: run(['--type=utility', '--utility-sub-type=media.mojom.CdmServiceBroker', '--service-sandbox-type=cdm', '--seatbelt-client=5']),
      other: run(['--type=renderer']),
    };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('the dispatcher routes Blanc Player\'s own helpers when built with its name', { skip: process.platform !== 'darwin' }, () => {
  assert.deepEqual(routeInFakeBundle('Blanc Player', ['-DBLANC_APP_NAME="Blanc Player"']), { cdm: 'plugin', other: 'core' });
});

test('with no name the dispatcher still routes Blanc\'s helpers', { skip: process.platform !== 'darwin' }, () => {
  assert.deepEqual(routeInFakeBundle('Blanc', []), { cdm: 'plugin', other: 'core' });
});

test('a dispatcher built for Blanc refuses to run inside Player\'s helper', { skip: process.platform !== 'darwin' }, () => {
  assert.throws(() => routeInFakeBundle('Blanc Player', []));
});
