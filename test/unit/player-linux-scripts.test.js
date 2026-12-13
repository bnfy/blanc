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
  assert.ok(repo.includes("grep -rqs 'https://pkg.blanc.day/deb' /etc/apt/sources.list.d"));
  assert.ok(repo.includes('deb [arch=amd64 signed-by=/usr/share/keyrings/blanc-beta.gpg] https://pkg.blanc.day/deb stable main'));
  assert.ok(repo.includes('/etc/apt/sources.list.d/blanc-beta.list'));
  assert.match(repo, /gpg .*--dearmor/);
  assert.ok(repo.includes('/etc/yum.repos.d/blanc-beta.repo'));
  assert.ok(repo.includes('[blanc-beta]\nname=Blanc Beta\nmirrorlist=https://pkg.blanc.day/rpm/stable/$basearch/mirrorlist\nenabled=1\ngpgcheck=1\nrepo_gpgcheck=1\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-blanc\n'));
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

test('only purge or erase without Beta can clean up Player-managed sources', () => {
  const remove = read('after-remove.tpl');
  assert.match(remove, /purge\|0/);
  assert.match(remove, /dpkg-query .*blanc-beta/);
  assert.match(remove, /rpm -q blanc-beta/);
  assert.match(remove, /cmp -s/);
  for (const file of ['blanc-beta.list', 'blanc-beta.gpg', 'blanc-beta.repo', 'RPM-GPG-KEY-blanc']) assert.ok(remove.includes(file));
});

test('the package scripts pass ShellCheck', (t) => {
  const check = spawnSync('shellcheck', ['-S', 'warning', 'after-install.tpl', 'after-remove.tpl', 'blanc-player-repository'], { cwd: dir, encoding: 'utf8' });
  if (check.error?.code === 'ENOENT') return t.skip('ShellCheck is unavailable');
  assert.equal(check.status, 0, check.stdout + check.stderr);
});
