'use strict';

// Website and documentation PRs skip the Electron jobs in parity-guards.yml
// through a `changes` job. Skipping must report (job-level `if:`, never a
// workflow `paths` filter, or a required check never reports and the PR stays
// blocked), must fail closed, and must never reach the unit suite or the
// drift guards, which also check the website's claims ledgers.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const workflow = (name) => fs.readFileSync(path.join(ROOT, '.github', 'workflows', name), 'utf8');

function jobs(text) {
  const body = text.slice(text.indexOf('\njobs:\n') + 7);
  const out = {};
  for (const block of body.split(/\n(?=  [a-z][a-z0-9-]*:\n)/)) {
    const name = block.match(/^\s*([a-z][a-z0-9-]*):\n/)[1];
    out[name] = block;
  }
  return out;
}

const GATE = "if: ${{ !cancelled() && needs.changes.outputs.app != 'false' }}";
const GATED = ['oauth-compatibility', 'modified-link-clicks', 'tab-handoff', 'workspace-regressions', 'shared-spaces', 'favorites-import', 'quiet-tabs', 'browser-shortcuts'];

test('parity guards gate only the Electron jobs, and fail closed', () => {
  const text = workflow('parity-guards.yml');
  assert.doesNotMatch(text.slice(0, text.indexOf('\njobs:\n')), /paths/, 'no workflow-level path filter');
  const all = jobs(text);
  for (const name of GATED) {
    assert.match(all[name], /\n    needs: changes\n/, `${name} waits for the classification`);
    assert.ok(all[name].includes(GATE), `${name} runs unless changes proved website-only`);
  }
  for (const name of ['changes', 'substrate', 'acceptance-wiring']) {
    assert.doesNotMatch(all[name], /needs:|\n    if:/, `${name} always runs`);
  }
  assert.match(all.substrate, /run: npm run test:unit\n/, 'the unit suite still runs on Linux');
  assert.deepEqual(Object.keys(all).sort(), ['acceptance-wiring', 'changes', 'substrate', ...GATED].sort(),
    'a new job must decide whether it belongs behind the gate');
});

test('both workflows classify PRs and main pushes with the same script', () => {
  for (const file of ['parity-guards.yml', 'unit-tests.yml']) {
    const changes = jobs(workflow(file)).changes;
    assert.match(changes, /BEFORE: \$\{\{ github.event.before \}\}/);
    assert.match(changes, /BASE: \$\{\{ github.event.pull_request.base.sha \}\}/);
    assert.match(changes, /AFTER: \$\{\{ github.event.pull_request.head.sha \}\}/);
    assert.match(changes, /bash scripts\/ci-website-paths\.sh --event >> "\$GITHUB_OUTPUT"/);
    assert.doesNotMatch(changes, /if: github.event_name == 'pull_request'\s*\n/);
  }
});

const classifier = path.join(ROOT, 'scripts/ci-website-paths.sh');
function classify(paths, event = 'pull_request') {
  const output = execFileSync('bash', [classifier], {
    encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_NAME: event },
    input: paths.length ? paths.join('\0') + '\0' : '',
  });
  return Object.fromEntries(output.trim().split('\n').map(line => line.split('=')));
}

const homepage = [
  'docs/website-family-homepage-claims.json', 'site/src/pages/index.astro', 'test/site/header.test.mjs',
  'test/unit/patron-checkout-cta.test.js', 'test/unit/public-truth.test.js',
  'test/unit/site-attribution-consent.test.js', 'test/unit/site-cream.test.js', 'test/unit/site-island-visual.test.js',
  'test/unit/website-feature-evidence.test.js', 'test/unit/website-home-demos.test.js', 'test/unit/website-home-hero.test.js',
  'test/unit/website-horizon-shield.test.js', 'test/unit/website-revamp-trust.test.js',
];

test('the #1952 homepage change skips both desktop suites, including after merge', () => {
  for (const event of ['pull_request', 'push']) {
    assert.deepEqual(classify(homepage, event), { website: 'true', website_only: 'true', app: 'false' });
    for (const file of ['src/main/main.js', 'test/unit/site-zoom.test.js', 'test/unit/site-security.test.js',
      'test/unit/site-mute.test.js', 'test/unit/site-unknown.test.js', 'test/desktop/steps/shared-spaces.steps.js',
      'package.json', 'assets/sunrise-mark.svg', 'ASSET-LICENSE.md', 'nested/file.md']) {
      assert.deepEqual(classify([...homepage, file], event),
        { website: 'true', website_only: 'false', app: 'true' }, file);
    }
  }
  assert.equal(classify(['test/unit/patron-checkout-cta.test.js']).app, 'true');
  assert.equal(classify(['site/page.astro', 'test/unit/patron-checkout-cta.test.js']).app, 'true');
  assert.equal(classify([]).app, 'true');
});

test('the event diff includes both sides of renames and every commit in a push', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'website-ci-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim();
  const run = (event, before = '') => execFileSync('bash', [classifier, '--event'], {
    cwd, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_NAME: event, BEFORE: before },
  });
  git('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(cwd, 'desktop.js'), 'original');
  git('add', '.');
  git('commit', '-qm', 'base');
  const before = git('rev-parse', 'HEAD');
  const invalid = spawnSync('bash', [classifier, '--event'], {
    cwd, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request' },
  });
  assert.notEqual(invalid.status, 0);
  assert.equal(invalid.stdout, '', 'a missing PR base must never publish a skip decision');
  git('switch', '-qc', 'feature');
  fs.mkdirSync(path.join(cwd, 'site'));
  git('mv', 'desktop.js', 'site/moved.js');
  git('commit', '-qm', 'rename');
  const rename = git('rev-parse', 'HEAD');
  fs.writeFileSync(path.join(cwd, 'site/index.html'), 'home');
  git('add', '.');
  git('commit', '-qm', 'website');
  assert.match(run('push', rename), /website_only=true\napp=false/);
  assert.match(run('push', before), /website_only=false\napp=true/);
  git('switch', '-q', 'main');
  git('merge', '-q', '--no-ff', 'feature', '-m', 'merge');
  assert.match(run('pull_request'), /website_only=false\napp=true/);
  for (const event of ['workflow_dispatch', 'schedule', 'push']) {
    assert.match(run(event), /website_only=false\napp=true/);
  }
});

test('a checkout of the PR head compares it with where the PR left main', t => {
  // Buildkite checks out the head itself, two commits deep, not GitHub's merge.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'website-ci-head-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const origin = path.join(root, 'origin');
  const run = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim();
  const commit = (file, message) => {
    fs.mkdirSync(path.dirname(path.join(origin, file)), { recursive: true });
    fs.writeFileSync(path.join(origin, file), message);
    run(origin, 'add', '.');
    run(origin, 'commit', '-qm', message);
    return run(origin, 'rev-parse', 'HEAD');
  };
  fs.mkdirSync(origin);
  run(origin, 'init', '-q', '-b', 'main');
  run(origin, 'config', 'uploadpack.allowFilter', 'true');
  run(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  commit('README.md', 'base');
  const classifyHead = (after, base) => {
    const cwd = fs.mkdtempSync(path.join(root, 'checkout-'));
    run(cwd, 'init', '-q');
    run(cwd, 'remote', 'add', 'origin', `file://${origin}`);
    run(cwd, 'fetch', '-q', '--depth=2', 'origin', after);
    run(cwd, 'checkout', '-q', after);
    return spawnSync('bash', [classifier, '--event'], {
      cwd, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request', AFTER: after, BASE: base },
    });
  };
  run(origin, 'switch', '-qc', 'desktop');
  commit('src/main/main.js', 'desktop change');
  commit('site/one.html', 'first page');
  const desktop = commit('site/two.html', 'second page');
  run(origin, 'switch', '-qc', 'website', 'main');
  commit('site/three.html', 'third page');
  run(origin, 'switch', '-q', 'main');
  const main = commit('src/main/other.js', 'someone else');
  assert.match(classifyHead(desktop, main).stdout, /app=true/, 'a desktop change before the last commits still counts');
  run(origin, 'switch', '-q', 'website');
  assert.match(classifyHead(run(origin, 'rev-parse', 'HEAD'), main).stdout, /website_only=true\napp=false/, "main's own changes don't count");
  run(origin, 'merge', '-q', '--no-edit', 'main');
  assert.match(classifyHead(run(origin, 'rev-parse', 'HEAD'), main).stdout, /website_only=true\napp=false/, 'nor once main is merged in');
  const unknown = classifyHead(desktop, 'f'.repeat(40));
  assert.notEqual(unknown.status, 0);
  assert.equal(unknown.stdout, '', 'an unknown base must never publish a skip decision');
});

function electronJobsRun(paths) {
  return classify(paths).app === 'true';
}

test('a beta download update skips the Electron jobs; anything in the app still runs them (2026-11-29)', () => {
  // #1788 and #1810: the Download page data, its claims ledger, the ping
  // Worker's /dl redirects and the audit inventory's hash of them.
  assert.equal(electronJobsRun(['site/src/data/blanc-beta-windows.json', 'docs/website-blanc-beta-windows-159.0.8154.916-claims.json',
    'cloudflare/ping-worker/src/dl.js', 'security/audit-surface-inventory.json']), false);
  assert.equal(electronJobsRun(['cloudflare/ping-worker/wrangler.toml', 'cloudflare/ping-worker/package.json']), false);
  for (const appFile of ['src/main/main.js', 'cloudflare/sync-worker/src/index.js', 'cloudflare/tab-import-worker/src/index.js',
    'security/other-policy.json', 'scripts/audit-surface-inventory.mjs', 'cloudflare/ping-worker-old/src/dl.js', 'THIRD-PARTY-NOTICES.md']) {
    assert.equal(electronJobsRun(['cloudflare/ping-worker/src/dl.js', appFile]), true, appFile);
  }
  assert.equal(electronJobsRun(['README.md', 'docs/x.md', 'site/a.astro']), false);
});

test('the merge workflow reports on every PR and avoids duplicate Site runs on main', () => {
  const text = workflow('unit-tests.yml');
  const on = text.slice(text.indexOf('\non:\n'), text.indexOf('\npermissions:'));
  assert.match(on, /\n  pull_request:\n/);
  assert.match(on, /\n  push:\n    branches: \[main\]\n/, 'merged combinations are tested on main');
  assert.doesNotMatch(on, /paths/, 'no path filter on the required workflow');

  const all = jobs(text);
  assert.ok(all.site.includes("github.event_name == 'pull_request'"));
  assert.match(all.unit, /needs: changes/);
  assert.ok(all.unit.includes("needs.changes.outputs.website_only != 'true'"));
  assert.ok(all.site.includes("needs.changes.outputs.website == 'true'"));
  assert.match(all.site, /uses: \.\/\.github\/workflows\/site\.yml/);
  assert.match(workflow('site.yml'), /\n  workflow_call:\n/);
  assert.match(all['website-and-unit-checks'], /always\(\)/, 'the gate runs when a dependency fails or is skipped');
  assert.match(all['website-and-unit-checks'], /needs: \[changes, site, unit\]/);
});

test('only website paths skip the native unit matrix', () => {
  const cases = [
    [['site/src/components/Header.astro', 'test/site/header.test.mjs'], true, true],
    [['site/public/voice clip\nold name.mp3'], true, true],
    [['src/main/main.js', 'site/src/pages/index.astro'], true, false],
    [['package-lock.json'], true, false],
    [['.github/workflows/site.yml'], true, false],
    [['docs/website-notes.md'], false, false],
    [['site-old/index.html'], false, false],
    [[], false, false],
  ];
  for (const [paths, website, websiteOnly] of cases) {
    const result = classify(paths);
    assert.equal(result.website, String(website), JSON.stringify(paths));
    assert.equal(result.website_only, String(websiteOnly), JSON.stringify(paths));
  }

  // Every push path that triggers Site must also trigger it in a PR.
  for (const pattern of workflow('site.yml').matchAll(/^      - '(.+)'$/gm)) {
    const file = pattern[1].replace('**', 'example');
    assert.equal(classify([file]).website, 'true', file);
  }
});

test('the required merge gate only succeeds when the selected suites pass', () => {
  const gate = jobs(workflow('unit-tests.yml'))['website-and-unit-checks'];
  const script = gate.split('        run: |\n')[1];
  const variables = ['PATHS_RESULT', 'WEBSITE', 'WEBSITE_ONLY', 'SITE_RESULT', 'UNIT_RESULT'];
  const cases = [
    [['success', 'true', 'true', 'success', 'skipped'], 0],
    [['success', 'true', 'false', 'success', 'success'], 0],
    [['success', 'false', 'false', 'skipped', 'success'], 0],
    [['success', 'true', 'true', 'failure', 'skipped'], 1],
    [['success', 'true', 'true', 'cancelled', 'skipped'], 1],
    [['success', 'true', 'false', 'success', 'failure'], 1],
    [['success', 'false', 'false', 'skipped', 'skipped'], 1],
    [['success', 'false', 'false', 'skipped', 'failure'], 1],
    [['failure', '', '', 'skipped', 'success'], 1],
    [['success', '', '', 'skipped', 'success'], 1],
  ];
  for (const [values, expected] of cases) {
    const env = { ...process.env, ...Object.fromEntries(variables.map((key, index) => [key, values[index]])) };
    const result = spawnSync('bash', ['-e', '-c', script], { env, encoding: 'utf8' });
    assert.equal(result.status, expected, values.join(':') + '\n' + result.stderr);
  }
});
