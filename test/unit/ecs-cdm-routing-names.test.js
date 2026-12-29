'use strict';
// Blanc Player (owner, 2026-11-29: "Player's own names"): the CDM routing
// evidence check reads the helper names from the app it is given, so the
// same check proves Blanc's and Player's layouts.
const test = require('node:test');
const assert = require('node:assert/strict');
const { verify } = require('../../scripts/verify-ecs-cdm-routing.cjs');

function fakeExec(calls) {
  return (command, args) => {
    calls.push([command, ...args].join(' '));
    if (command === 'otool') return 'header\nheader\nsame machine code';
    if (command === 'codesign' && args.includes('--entitlements')) {
      return args[args.length - 1].endsWith('(Plugin)')
        ? '<key>com.apple.security.cs.disable-library-validation</key>\n\t<true/>'
        : '<plist/>';
    }
    return '';
  };
}

for (const [app, name] of [['/apps/Blanc.app', 'Blanc'], ['/apps/Blanc Player.app', 'Blanc Player']]) {
  test(`the routing check reads ${name}'s own helper names`, () => {
    const calls = [];
    const result = verify(app, '/runtime', { exec: fakeExec(calls) });
    // Tool paths are joined by the host's path module; compare them as POSIX.
    const all = calls.join('\n').replaceAll('\\', '/');
    assert.match(all, new RegExp(`${name} Helper\\.app/Contents/MacOS/${name} Core Helper`));
    assert.match(all, new RegExp(`${name} Helper \\(Plugin\\)\\.app/Contents/MacOS/${name} Helper \\(Plugin\\)`));
    assert.match(all, new RegExp(`Contents/MacOS/${name}(\\s|$)`));
    assert.equal(result.soleException, `${name} Helper (Plugin)`);
    if (name === 'Blanc Player') assert.doesNotMatch(all, /Frameworks\/Blanc Helper/);
  });
}

test('the DRM playback smoke expects the CDM in the app\'s own Plugin helper', () => {
  const { expectedCdmHelper } = require('../../test/desktop/ecs-drm-playback-smoke.cjs');
  assert.equal(expectedCdmHelper('/Applications/Blanc.app'), 'Blanc Helper (Plugin)');
  assert.equal(expectedCdmHelper('/tmp/x/Blanc Player.app'), 'Blanc Player Helper (Plugin)');
});
