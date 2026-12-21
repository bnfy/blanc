'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dir = path.resolve(__dirname, '../../build/player-linux');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');

test('installation and daily repair share one scoped source and honor the opt-out', () => {
  const install = read('after-install.tpl');
  assert.match(install, /^\/etc\/cron.daily\/blanc-player \|\| echo .*>&2$/m);
  const repo = read('blanc-player-repository');
  assert.match(repo, /repo_add=.*false/);
  assert.ok(repo.includes('/etc/default/blanc-player'));
  // Either browser's repository carries Player; stable Blanc's is the one to add.
  assert.ok(repo.includes("grep -rqsE 'https://pkg\\.blanc\\.day/(stable/)?deb' /etc/apt/sources.list.d"));
  assert.ok(repo.includes('deb [arch=amd64 signed-by=/usr/share/keyrings/blanc.gpg] https://pkg.blanc.day/stable/deb stable main'));
  assert.ok(repo.includes('/etc/apt/sources.list.d/blanc.list'));
  assert.match(repo, /gpg .*--dearmor/);
  assert.ok(repo.includes('/etc/yum.repos.d/blanc.repo'));
  assert.ok(repo.includes('[blanc]\nname=Blanc\nmirrorlist=https://pkg.blanc.day/stable/rpm/stable/$basearch/mirrorlist\nenabled=1\ngpgcheck=1\nrepo_gpgcheck=1\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-blanc\n'));
  const hash = require('node:crypto').createHash('sha256').update(read('blanc-repository.asc')).digest('hex');
  assert.equal(hash, 'fe3a9d27051d1d7c71e121a82897d8a222e6f434064061e3d1288a36cd09bedc');
});

test('terminal launch uses the ECS launcher and the AppArmor profile covers the core', () => {
  const install = read('after-install.tpl').replaceAll('${sanitizedProductName}', 'Blanc Player').replaceAll('${executable}', 'blanc-player');
  assert.match(install, /ln -\w+ '\/opt\/Blanc Player\/blanc-ecs-launcher' '\/usr\/bin\/blanc-player'/);
  assert.match(install, /unshare --user true/);
  assert.match(install, /chmod 4755 .*chrome-sandbox/);
  assert.ok(install.includes("APPARMOR_PROFILE_TARGET='/etc/apparmor.d/blanc-player'"));
  assert.match(install, /apparmor_parser --replace/);
  assert.doesNotMatch(install, /--no-sandbox/);
  const xml = read('blanc-player.metainfo.xml');
  assert.match(xml, /<id>blanc-player\.desktop<\/id>/);
  assert.match(xml, /<launchable type="desktop-id">blanc-player\.desktop<\/launchable>/);
});

test('only purge or erase without stable Blanc can clean up Player-managed sources', () => {
  const remove = read('after-remove.tpl');
  assert.match(remove, /purge\|0/);
  assert.match(remove, /dpkg-query .*' blanc 2>/);
  assert.match(remove, /rpm -q blanc >/);
  assert.doesNotMatch(remove, /blanc-beta/);
  assert.match(remove, /cmp -s/);
  for (const file of ['blanc.list', 'blanc.gpg', 'blanc.repo', 'RPM-GPG-KEY-blanc']) assert.ok(remove.includes(file));
});

// The scripts themselves, against a throwaway root. They need GNU install and gpg.
const runnable = process.platform === 'linux' && spawnSync('gpg', ['--version']).status === 0;
test('Player adds the stable source only when neither browser brought one', { skip: !runnable && 'needs Linux and gpg' }, (t) => {
  const os = require('node:os');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'player-source-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const moved = text => text.replace(/(^|[\s'"=])\/(etc|usr\/share|var\/lib|opt)\//gm, (_, before, dir) => `${before}${sandbox}/${dir}/`);
  let sandbox;
  const write = (file, text) => {
    const target = path.join(sandbox, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  };
  const has = file => fs.existsSync(path.join(sandbox, file));
  const prepare = (name, type) => {
    sandbox = path.join(root, name);
    for (const dir of ['etc/apt/sources.list.d', 'etc/yum.repos.d', 'usr/share/keyrings', 'var/lib']) fs.mkdirSync(path.join(sandbox, dir), { recursive: true });
    write('opt/Blanc Player/blanc-repository.asc', read('blanc-repository.asc'));
    write('opt/Blanc Player/resources/package-type', type);
  };
  const run = (script, ...args) => {
    const result = spawnSync('sh', ['-s', '--', ...args], { input: moved(script), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  const setup = () => run(read('blanc-player-repository'));
  const purge = arg => run(read('after-remove.tpl').slice(read('after-remove.tpl').indexOf('state=/var/lib')), arg);

  prepare('deb-alone', 'deb');
  setup();
  setup();
  assert.match(fs.readFileSync(path.join(sandbox, 'etc/apt/sources.list.d/blanc.list'), 'utf8'), /pkg\.blanc\.day\/stable\/deb stable main/);
  assert.ok(has('usr/share/keyrings/blanc.gpg'));
  purge('purge');
  assert.ok(!has('etc/apt/sources.list.d/blanc.list') && !has('usr/share/keyrings/blanc.gpg') && !has('var/lib/blanc-player'));

  for (const [name, source] of [['blanc', 'https://pkg.blanc.day/stable/deb'], ['blanc-beta', 'https://pkg.blanc.day/deb']]) {
    prepare('deb-beside-' + name, 'deb');
    write(`etc/apt/sources.list.d/${name}.list`, `deb [arch=amd64 signed-by=/x] ${source} stable main\n`);
    setup();
    assert.deepEqual(fs.readdirSync(path.join(sandbox, 'etc/apt/sources.list.d')), [name + '.list']);
    assert.deepEqual(fs.readdirSync(path.join(sandbox, 'usr/share/keyrings')), [], 'no stray key');
  }

  prepare('rpm-alone', 'rpm');
  setup();
  assert.match(fs.readFileSync(path.join(sandbox, 'etc/yum.repos.d/blanc.repo'), 'utf8'), /^mirrorlist=https:\/\/pkg\.blanc\.day\/stable\/rpm\/stable\/\$basearch\/mirrorlist$/m);
  purge('0');
  assert.ok(!has('etc/yum.repos.d/blanc.repo') && !has('etc/pki/rpm-gpg/RPM-GPG-KEY-blanc'));
  prepare('rpm-beside-beta', 'rpm');
  write('etc/yum.repos.d/blanc-beta.repo', '[blanc-beta]\nmirrorlist=https://pkg.blanc.day/rpm/stable/$basearch/mirrorlist\n');
  setup();
  assert.deepEqual(fs.readdirSync(path.join(sandbox, 'etc/yum.repos.d')), ['blanc-beta.repo']);

  // A person's own edit is never removed.
  prepare('deb-edited', 'deb');
  setup();
  fs.appendFileSync(path.join(sandbox, 'etc/apt/sources.list.d/blanc.list'), '# mine\n');
  purge('purge');
  assert.ok(has('etc/apt/sources.list.d/blanc.list'));
});

test('the package scripts pass ShellCheck', (t) => {
  const check = spawnSync('shellcheck', ['-S', 'warning', 'after-install.tpl', 'after-remove.tpl', 'blanc-player-repository'], { cwd: dir, encoding: 'utf8' });
  if (check.error?.code === 'ENOENT') return t.skip('ShellCheck is unavailable');
  assert.equal(check.status, 0, check.stdout + check.stderr);
});
