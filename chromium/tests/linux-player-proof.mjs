// Disposable hosted runners only. Each leg gets a fresh system and one install path.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readIfPresent} from '../linux/repository/files.mjs';

const run = (cmd, ...args) => execFileSync(cmd, args, {encoding: 'utf8', timeout: 600000, maxBuffer: 16 * 1024 * 1024});
const sudo = (...args) => run('sudo', '-n', ...args);
const manual = new URL('../linux/manual-repository.md', import.meta.url);

export function proofInputs(system, method, repository, version, digest) {
  assert.ok(['ubuntu', 'debian', 'fedora'].includes(system), 'Unexpected proof system');
  assert.ok(['packagekit', 'manual'].includes(method), 'Unexpected install method');
  const target = /^(stable-)?(staging|production)$/.exec(repository);
  assert.ok(target, 'Unexpected repository');
  assert.match(version, /^(0|[1-9]\d*)(?:\.(0|[1-9]\d*)){2}$/);
  assert.match(digest, /^[a-f0-9]{64}$/);
  return {system, method, repository, version, digest,
    browser: target[1] ? 'blanc' : 'blanc-beta',
    host: target[2] === 'production' ? 'https://pkg.blanc.day' : 'https://pkg-staging.blanc.day',
    path: target[1] ? '/stable' : '',
    report: 'player-proof-' + system + '-' + method + '.json'};
}

// Stable Blanc's manual setup is the beta's with its own name and address.
export function setupScript(heading, {browser, host, path: prefix}) {
  const section = fs.readFileSync(manual, 'utf8').split('\n## ' + heading + '\n')[1]?.split('\n## ')[0];
  const script = section?.match(/^```sh\n([\s\S]*?)\n```$/m)?.[1];
  assert.ok(script, 'Missing manual commands for ' + heading);
  return script.replaceAll('https://pkg.blanc.day', host + prefix).replaceAll('blanc-beta', browser)
    .replaceAll('Blanc Beta', browser === 'blanc' ? 'Blanc' : 'Blanc Beta');
}

function setup(heading, spec) {
  execFileSync('bash', ['-euo', 'pipefail'], {input: setupScript(heading, spec), stdio: ['pipe', 'inherit', 'inherit']});
}

function sources(rpm) {
  const dir = rpm ? '/etc/yum.repos.d' : '/etc/apt/sources.list.d';
  const paths = fs.readdirSync(dir).filter(name => (rpm ? /\.repo$/ : /\.(?:list|sources)$/).test(name))
    .map(name => path.join(dir, name));
  if (!rpm) paths.push('/etc/apt/sources.list');
  return paths.flatMap(file => readIfPresent(() => fs.readFileSync(file, 'utf8'), '').split('\n')
    .filter(line => !/^\s*#/.test(line) && /https:\/\/pkg(?:-staging)?\.blanc\.day\//.test(line))
    .map(line => ({file, line})));
}

async function prove(spec) {
  const {system, method, browser, host, digest, version} = spec;
  const origin = host + spec.path;
  assert.equal(process.platform, 'linux');
  assert.equal(process.arch, 'x64');
  assert.notEqual(process.getuid(), 0);
  const os = fs.readFileSync('/etc/os-release', 'utf8');
  const field = key => new RegExp('^' + key + '="?([^"\\n]+)"?$', 'm').exec(os)?.[1];
  assert.equal(field('ID'), system);
  assert.equal(field('VERSION_ID'), {ubuntu: '24.04', debian: '12', fedora: '45'}[system]);
  if (system === 'ubuntu') assert.equal(fs.readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim(), '1');
  const rpm = system === 'fedora';
  const pointer = () => JSON.parse(run('curl', '-q', '-fsS', '--proto', '=https', origin + '/current.json'));
  const before = pointer();
  assert.equal(before.digest, digest);
  assert.deepEqual(sources(rpm), []);
  for (const name of ['blanc', 'blanc-beta', 'blanc-player']) assert.ok(!fs.existsSync('/usr/bin/' + name));
  setup('Download and verify the key', spec);
  setup(rpm ? 'Fedora' : 'Debian and Ubuntu', spec);
  const install = name => rpm ? sudo('dnf', '-y', 'install', name) : sudo('apt-get', '-y', 'install', name);
  if (method === 'packagekit') {
    install(browser);
    assert.ok(fs.existsSync('/usr/bin/' + browser));
    // The browser can replace the manual entry with its managed production source.
    // Keep the installed key and signature policy, pointing only its host at staging.
    const entries = sources(rpm);
    assert.equal(entries.length, 1);
    if (host !== 'https://pkg.blanc.day') {
      sudo('sed', '-i', 's|https://pkg\\.blanc\\.day/|https://pkg-staging.blanc.day/|g', entries[0].file);
    }
    assert.ok(sources(rpm)[0].line.includes(origin + '/'));
    sudo('pkcon', '-y', 'refresh', 'force');
    process.stdout.write(run('pkcon', 'resolve', 'blanc-player'));
    run('pkcon', '-y', 'install', 'blanc-player');
  } else {
    install('blanc-player');
    assert.ok(!fs.existsSync('/usr/bin/' + browser));
  }
  const installed = rpm ? run('rpm', '-q', '--qf', '%{VERSION}.%{ARCH}', 'blanc-player')
    : run('dpkg-query', '-W', '-f=${Version}.${Architecture}', 'blanc-player');
  assert.equal(installed, version + (rpm ? '.x86_64' : '.amd64'));
  assert.equal(sources(rpm).length, 1, 'expected exactly one Blanc source');
  assert.equal(fs.realpathSync('/usr/bin/blanc-player'), '/opt/Blanc Player/blanc-ecs-launcher');
  const output = run('xvfb-run', '-a', 'dbus-run-session', '--', 'blanc-player', '--version');
  assert.ok(output.trim(), 'the Player launcher did not report a version');
  assert.deepEqual(pointer(), before, 'repository changed during the install');
  return {...spec, pass: true};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [system, method, repository, version, digest, results, ...extra] = process.argv.slice(2);
  assert.ok(results && !extra.length, 'Expected SYSTEM METHOD REPOSITORY VERSION DIGEST RESULTS');
  const spec = proofInputs(system, method, repository, version, digest);
  const report = await prove(spec);
  fs.writeFileSync(path.join(results, spec.report), JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
}
