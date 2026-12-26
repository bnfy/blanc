'use strict';

// Website and documentation PRs skip the Electron jobs in parity-guards.yml
// through a `changes` job. Skipping must report (job-level `if:`, never a
// workflow `paths` filter, or a required check never reports and the PR stays
// blocked). Only a positive website-only classification narrows Linux tests.
// Site claims and download redirects must stay covered.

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

test('parity guards keep website coverage and fail closed on incomplete classification', () => {
  const text = workflow('parity-guards.yml');
  assert.doesNotMatch(text.slice(0, text.indexOf('\njobs:\n')), /paths/, 'no workflow-level path filter');
  const all = jobs(text);
  for (const name of GATED) {
    assert.match(all[name], /\n    needs: changes\n/, `${name} waits for the classification`);
    assert.ok(all[name].includes(GATE), `${name} runs unless changes proved website-only`);
  }
  assert.doesNotMatch(all.changes, /needs:|\n    if:/);
  assert.match(all.changes, /website_only: \$\{\{ steps.classify.outputs.website_only \}\}/);
  assert.match(all.substrate, /needs: changes\n    if: \$\{\{ !cancelled\(\) \}\}/);
  assert.ok(all.substrate.includes("needs.changes.result == 'success' && needs.changes.outputs.website_only == 'true'"));
  assert.match(all.substrate, /if: env.WEBSITE_ONLY == 'true'\n        run: bash scripts\/ci-website-paths.sh --test-site/);
  assert.match(all.substrate, /if: env.WEBSITE_ONLY != 'true'\n        run: npm run test:unit/);
  for (const name of ['Sync Worker quota', 'Compatibility evidence', 'tokens / settings']) {
    const step = all.substrate.split('      - name: ').find(block => block.startsWith(name));
    assert.ok(step.includes("if: env.WEBSITE_ONLY != 'true'"), name);
  }
  assert.ok(all['acceptance-wiring'].includes("needs.changes.result != 'success' || needs.changes.outputs.website_only != 'true'"));
  for (const command of ['npm run security:dependencies', 'node scripts/audit-surface-inventory.mjs --check', 'npm run brand:check']) {
    const step = all.substrate.split('      - name: ').find(block => block.includes(command));
    assert.doesNotMatch(step, /if: env.WEBSITE_ONLY/);
  }
  assert.deepEqual(Object.keys(all).sort(), ['acceptance-wiring', 'changes', 'substrate', ...GATED].sort(),
    'a new job must decide whether it belongs behind the gate');
});

test('both workflows classify PRs and main pushes with the same script', () => {
  for (const file of ['parity-guards.yml', 'unit-tests.yml']) {
    const changes = jobs(workflow(file)).changes;
    assert.match(changes, /BEFORE: \$\{\{ github.event.before \}\}/);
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

test('website tests include product claims and redirects without loading desktop suites', { skip: process.platform === 'win32' }, t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'site-tests-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.writeFileSync(path.join(tmp, 'node'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
  const args = execFileSync('bash', [classifier, '--test-site'], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: tmp + path.delimiter + process.env.PATH },
  }).trim().split('\n');
  assert.equal(args.shift(), '--test');
  for (const name of ['website-blanc-2', 'website-feature-evidence', 'site-attribution-consent', 'site-blanc-player',
    'site-download-page', 'ping-worker-dl', 'newsletter-worker', 'public-truth']) {
    assert.ok(args.includes('test/unit/' + name + '.test.js'), name);
  }
  for (const name of ['site-mute', 'site-security', 'site-zoom', 'blancmail-promo', 'workspace-test-coverage']) {
    assert.ok(!args.includes('test/unit/' + name + '.test.js'), name);
  }
});

test('CodeQL keeps the full baseline and scans website-only PRs with extended queries', () => {
  const scan = jobs(workflow('codeql.yml')).javascript;
  assert.ok(scan.includes("if: github.event_name == 'pull_request'"));
  assert.ok(scan.includes('git show HEAD^1:scripts/ci-website-paths.sh'));
  assert.ok(scan.includes("steps.scope.outputs.website_only == 'true'"));
  assert.match(scan, /queries: security-extended/);
  const ignored = scan.match(/paths-ignore: \[([^\]]+)\]/)[1].split(', ');
  for (const dir of ignored) {
    assert.equal(classify(['site/src/pages/index.astro', dir + '/modified.js']).website_only, 'false', dir);
  }
});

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
    [['cloudflare/newsletter-worker/src/index.js', 'cloudflare/newsletter-worker/src/newsletter-page.js',
      'test/unit/newsletter-worker.test.js'], true, true],
    [['cloudflare/newsletter-worker/src/newsletter-page.js', 'src/main/main.js'], true, false],
    [['cloudflare/newsletter-worker/src/ambassador-page.js'], true, true],
    [['cloudflare/newsletter-worker/README.md'], true, true],
    [['cloudflare/newsletter-worker/wrangler.toml'], false, false],
    [['package-lock.json'], true, false],
    [['.github/workflows/site.yml'], true, true],
    [['.github/workflows/unit-tests.yml'], true, false],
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

test('site browser scheduling stays website-only for PRs and pushes', () => {
  const paths = ['.github/workflows/site.yml', 'scripts/ci-website-paths.sh',
    'test/unit/ci-website-only-gate.test.js', 'test/site/browser-shards.mjs', 'test/site/header.test.mjs'];
  for (const event of ['pull_request', 'push']) {
    for (const file of paths) {
      assert.deepEqual(classify([file], event), {website: 'true', website_only: 'true', app: 'false'});
    }
    for (const file of ['package-lock.json', '.github/workflows/unit-tests.yml', 'src/main/main.js']) {
      assert.deepEqual(classify([...paths, file], event), {website: 'true', website_only: 'false', app: 'true'});
    }
  }
});

test('browser matrix covers all files exactly once, including new suites', async () => {
  const { splitSuites } = await import('../site/browser-shards.mjs');
  const { build, browsers } = jobs(workflow('site.yml'));
  assert.match(build, /actions\/upload-artifact@/);
  assert.doesNotMatch(browsers, /needs:/);
  assert.match(browsers, /mcr\.microsoft\.com\/playwright@sha256:[a-f0-9]{64}/);
  assert.match(build, /build-transfer\.mjs pack/);
  const steps = ['npm ci', 'wait-for-build.mjs', 'actions/download-artifact@', 'build-transfer.mjs restore', 'browser-shards.mjs'];
  for (let i = 0; i < steps.length; i++) {
    assert.ok(browsers.indexOf(steps[i]) > (i ? browsers.indexOf(steps[i - 1]) : -1), steps[i]);
  }
  assert.match(browsers, /actions\/download-artifact@/);
  assert.match(browsers, /fail-fast: false/);
  assert.doesNotMatch(browsers, /continue-on-error|npm run build/);
  assert.ok(browsers.includes('browser-shards.mjs ${{ matrix.shard }} ${{ strategy.job-total }}'));
  const indices = JSON.parse(browsers.match(/shard: (\[.*\])/)[1]);
  const files = fs.readdirSync(path.join(ROOT, 'test/site')).filter(f => f.endsWith('.test.mjs'));
  assert.ok(indices.length > 1);
  for (const input of [files, [...files, 'future-page.test.mjs']]) {
    const shards = splitSuites(input, indices.length);
    assert.deepEqual(shards, splitSuites([...input].reverse(), indices.length));
    assert.deepEqual(indices.flatMap(i => shards[i].files).sort(), [...input].sort());
    assert.ok(shards.every(s => s.files.length > 0));
  }
  assert.throws(() => splitSuites(files, 0));
  assert.throws(() => splitSuites([], indices.length));
});

test('a failed browser test or invalid shard fails its job', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-shard-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const runner = path.join(dir, 'browser-shards.mjs');
  fs.copyFileSync(path.join(ROOT, 'test/site/browser-shards.mjs'), runner);
  const env = {...process.env};
  delete env.NODE_TEST_CONTEXT;
  const run = index => spawnSync(process.execPath, [runner, String(index), '1'], {env, encoding: 'utf8'});
  fs.writeFileSync(path.join(dir, 'sample.test.mjs'), 'throw Error("fixture failure")');
  const failure = run(0);
  assert.match(failure.stdout + failure.stderr, /fixture failure/);
  assert.equal(failure.status, 1);
  fs.writeFileSync(path.join(dir, 'sample.test.mjs'), 'import test from "node:test"; test("ok", () => {});');
  assert.equal(run(0).status, 0);
  assert.equal(run(1).status, 1);
});

test('sparse classification includes both scripts and still detects shared workflow changes', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-ci-scope-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgsign=false', ...args], {cwd: dir, encoding: 'utf8'}).trim();
  const run = before => execFileSync('bash', [classifier, '--event'], {
    cwd: dir, encoding: 'utf8', env: {...process.env, GITHUB_EVENT_NAME: 'push', BEFORE: before},
  });
  git('init', '-q', '-b', 'main');
  const workflows = path.join(dir, '.github/workflows');
  fs.mkdirSync(workflows, {recursive: true});
  const files = ['unit-tests.yml', 'parity-guards.yml'];
  for (const file of files) {
    const scope = jobs(workflow(file)).changes;
    assert.match(scope, /fetch-depth: 2/);
    const sparse = scope.match(/          sparse-checkout-cone-mode: false\n          sparse-checkout: \|\n            \/scripts\/ci-website-paths.sh\n            \/scripts\/ci-fork-only-push.sh\n/);
    assert.ok(sparse, file);
    fs.writeFileSync(path.join(workflows, file), workflow(file).replace(sparse[0], '')
      .replace('  site:\n    permissions:\n      contents: read\n      actions: read\n', '  site:\n'));
  }
  git('add', '.');
  git('commit', '-qm', 'before sparse checkouts');
  const base = git('rev-parse', 'HEAD');
  for (const file of files) fs.writeFileSync(path.join(workflows, file), workflow(file));
  git('commit', '-qam', 'website runner setup');
  assert.match(run(base), /website_only=true\napp=false/);
  for (const file of files) {
    const before = git('rev-parse', 'HEAD');
    fs.appendFileSync(path.join(workflows, file), '\n  additional-job:\n    runs-on: ubuntu-latest\n');
    git('commit', '-qam', 'changed shared job');
    assert.match(run(before), /website_only=false\napp=true/);
  }
});

test('the website transfer includes overrides and hidden files and rejects stale public assets', async t => {
  const { pack, restore } = await import('../site/build-transfer.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-output-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const bundle = path.join(dir, 'bundle');
  const runner = path.join(dir, 'runner');
  for (const base of ['dist', 'public', 'runner/public']) {
    fs.mkdirSync(path.join(dir, base, '.well-known'), {recursive: true});
    fs.writeFileSync(path.join(dir, base, 'shared.png'), 'same');
    fs.writeFileSync(path.join(dir, base, 'index.html'), base);
  }
  fs.writeFileSync(path.join(dir, 'dist/.well-known/security.txt'), 'generated');
  fs.writeFileSync(path.join(dir, 'public/unused'), 'excluded');
  pack(dir, bundle);
  assert.equal(fs.existsSync(path.join(bundle, 'generated/shared.png')), false);
  restore(runner, bundle);
  assert.equal(fs.readFileSync(path.join(runner, 'dist/index.html'), 'utf8'), 'dist');
  assert.equal(fs.readFileSync(path.join(runner, 'dist/.well-known/security.txt'), 'utf8'), 'generated');
  assert.equal(fs.readFileSync(path.join(runner, 'dist/shared.png'), 'utf8'), 'same');
  assert.equal(fs.existsSync(path.join(runner, 'dist/unused')), false);
  fs.rmSync(path.join(runner, 'dist'), {recursive: true});
  fs.writeFileSync(path.join(runner, 'public/shared.png'), 'changed');
  assert.throws(() => restore(runner, bundle), /Build mismatch/);
});

test('browser workers only proceed when their own build artifact is ready', async () => {
  const { waitForBuild } = await import('../site/wait-for-build.mjs');
  const env = {GITHUB_API_URL: 'https://api.github.com', GITHUB_REPOSITORY: 'bnfy/blanc', GITHUB_RUN_ID: '123'};
  let tries = 0;
  await waitForBuild(env, async url => {
    assert.equal(url, 'https://api.github.com/repos/bnfy/blanc/actions/runs/123/artifacts?name=site-dist');
    tries++;
    return {ok: true, json: async () => ({artifacts: [{name: 'other'}, {name: 'site-dist', expired: tries < 2}]})};
  }, async () => {});
  assert.equal(tries, 2);
  await assert.rejects(waitForBuild(env, async () => ({status: 403})), /403/);
});
