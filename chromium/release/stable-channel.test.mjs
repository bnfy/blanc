// Blanc for macOS's update channel: what the browser accepts
// (stable_update_policy.h, compiled here), what its Info.plist says, and the
// feed that drives both.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {generateKeyPairSync, sign} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {FEED, assetURL, feed, parse, release, setRollout, withdraw} from './stable-channel.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const {publicKey, privateKey} = generateKeyPairSync('ed25519');
const key = publicKey.export({type: 'spki', format: 'der'}).subarray(-32).toString('base64');
const bytes = Buffer.from('disk image');
const signature = sign(null, bytes, privateKey).toString('base64');
const first = () => release(null, {version: '2.0.0', build: 2000, rollout: 10}, bytes, signature, key);

test('the browser accepts the next release and nothing else', {skip: process.platform !== 'darwin'}, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-stable-policy-'));
  try {
    const source = path.join(dir, 'policy.cc'), binary = path.join(dir, 'policy');
    fs.writeFileSync(source, `#include "blanc/browser/mac/stable_update_policy.h"
#include <cassert>
int main() { using namespace blanc::stable;
 const std::string base = "https://github.com/bnfy/blanc/releases/download/";
 const std::string next = ${JSON.stringify(assetURL({version: '2.0.1', rollback: false}))};
 const std::string back = ${JSON.stringify(assetURL({version: '1.58.0', rollback: true}))};
 assert(AllowUpdate("2000", "2001", "2.0.1", next, "arm64", false, false));
 assert(AllowUpdate("9999", "10000", "2.0.1", next, "arm64", false, false));
 assert(!AllowUpdate("2001", "2001", "2.0.1", next, "arm64", false, false));
 assert(!AllowUpdate("2002", "2001", "2.0.1", next, "arm64", false, false));
 assert(!AllowUpdate("2000", "2001", "2.0.1", next, "x64", false, false));
 assert(!AllowUpdate("2000", "2001", "2.0.1", next, "arm64", true, false));
 for (auto url : {next + "?x=1", base + "v2.0.2/Blanc-2.0.1-mac-arm64.dmg", base + "v2.0.1/Blanc-2.0.1-arm64.dmg",
                  std::string("http://github.com/bnfy/blanc/releases/download/v2.0.1/Blanc-2.0.1-mac-arm64.dmg"),
                  std::string("https://attacker.example/Blanc-2.0.1-mac-arm64.dmg")})
   assert(!AllowUpdate("2000", "2001", "2.0.1", url, "arm64", false, false));
 for (auto version : {"2.0", "2.0.1-beta.1", "02.0.1", "2.0.01", "2.0.1.0", "", "3", "a.b.c"}) {
   assert(!MajorVersion(version));
   assert(!AllowUpdate("2000", "2001", version, base + "v" + version + "/Blanc-" + version + "-mac-arm64.dmg", "arm64", false, false));
 }
 // Back to Electron Blanc only when the feed says so, and only forwards in build.
 assert(AllowUpdate("2000", "2001", "1.58.0", back, "arm64", false, true));
 assert(!AllowUpdate("2000", "2001", "1.58.0", back, "arm64", false, false));
 assert(!AllowUpdate("2000", "1580", "1.58.0", back, "arm64", false, true));
 assert(!AllowUpdate("2000", "2001", "2.0.1", next, "arm64", false, true));
 for (auto text : {"1561", "1999", "0", "02000", "100000", "2000a", ""}) assert(!UpdateBuild(text));
 assert(UpdateBuild("2000") == 2000 && UpdateBuild("99999") == 99999);
 const std::string local = "http://127.0.0.1:49262/Blanc-2.0.1-mac-arm64.dmg";
 assert(AllowLocalUpdate("2000", "2001", "2.0.1", local, "arm64", false, false));
 assert(!AllowUpdate("2000", "2001", "2.0.1", local, "arm64", false, false));
 assert(!AllowLocalUpdate("2000", "2001", "2.0.1", next, "arm64", false, false));
 for (auto text : {"", "-1", "101", "1000", "1 ", "05", "5.5"}) assert(!Rollout(text));
 assert(Rollout("0") == 0 && Rollout("5") == 5 && Rollout("100") == 100);
 assert(Offered(25, 24, false, false) && !Offered(25, 25, false, false));
 assert(Offered(1, 99, true, false) && Offered(1, 99, false, true) && Offered(100, 99, false, false));
 assert(!Offered(0, 0, false, false) && !Offered(0, 0, true, true));
 assert(ListsBuild("2000", "2000") && ListsBuild("2000,2003", "2003") && ListsBuild("2000,2003", "2000"));
 assert(!ListsBuild("", "2000") && !ListsBuild("20001", "2000") && !ListsBuild("2000,2003", "2001") && !ListsBuild("1561", "1561"));
 // A share is about that share of installs; widening keeps everyone who had it;
 // and the next release has another order.
 int ten = 0, half = 0, both = 0;
 for (uint64_t i = 1; i <= 100000; ++i) {
   const uint64_t seed = i * 0xD1342543DE82EF95ull;
   const int bucket = Bucket(seed, 2000), later = Bucket(seed, 2001);
   assert(bucket >= 0 && bucket < 100 && bucket == Bucket(seed, 2000));
   ten += bucket < 10; half += bucket < 50; both += bucket < 10 && later < 10;
 }
 assert(ten > 9500 && ten < 10500 && half > 49000 && half < 51000 && both > 800 && both < 1200);
}`);
    const built = spawnSync('/usr/bin/clang++', ['-std=c++20', '-Wall', '-Wextra', '-Werror', '-I', root, source, '-o', binary], {encoding: 'utf8'});
    assert.equal(built.status, 0, built.stderr);
    const ran = spawnSync(binary, [], {encoding: 'utf8'});
    assert.equal(ran.status, 0, ran.stderr);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

const python = (body, input) => {
  const run = spawnSync('python3', ['-B', '-c', `import sys,json,runpy
m=runpy.run_path(${JSON.stringify(path.join(root, 'blanc/branding/release/metadata.py'))})
x=json.load(sys.stdin)
${body}`], {input: JSON.stringify(input), encoding: 'utf8'});
  assert.equal(run.status, 0, run.stderr);
  return run.stdout ? JSON.parse(run.stdout) : null;
};

test('the app carries Electron Blanc\'s identity, link types and its own data folder', () => {
  const info = python("print(json.dumps(m['metadata'](x,'2.0.0',2000)))", {CFBundleVersion: '8219.4', CrFrameworkVersion: '161.0.8219.4',
    CFBundleDocumentTypes: [{CFBundleTypeName: 'HTML'}],
    CFBundleURLTypes: [{CFBundleURLSchemes: ['http', 'https', 'file']}, {CFBundleURLSchemes: ['chromium']}]});
  assert.equal(info.CFBundleIdentifier, 'me.bnfy.bowser');
  assert.equal(info.CrProductDirName, 'Blanc Browser');
  assert.deepEqual([info.CFBundleName, info.CFBundleShortVersionString, info.CFBundleVersion], ['Blanc', '2.0.0', '2000']);
  assert.equal(info.CrFrameworkVersion, '161.0.8219.4');
  assert.deepEqual(info.CFBundleURLTypes.flatMap(type => type.CFBundleURLSchemes), ['http', 'https', 'file', 'blanc-import']);
  assert.deepEqual(info.CFBundleDocumentTypes, [{CFBundleTypeName: 'HTML'}]);
  assert.match(read('blanc/branding/release/BRANDING'), /^MAC_BUNDLE_ID=me\.bnfy\.bowser$/m);
  assert.match(read('blanc/branding/release/BRANDING'), /^MAC_TEAM_ID=XYGUCY4498$/m);
  python(`for version,build in [('1.58.0',2000),('2.0.0-beta.1',2000),('2.0',2000),('2.0.0',1561),('2.0.0',100000)]:
 try: m['metadata'](x,version,build)
 except ValueError: pass
 else: raise AssertionError(version)`, {});
});

test('the app reads one feed and updates by itself, as Electron Blanc does', () => {
  const info = python(`print(json.dumps([m['updater_metadata']({},x,'arm64'),m['updater_metadata']({},x,'arm64',True)]))`, key);
  assert.equal(info[0].SUFeedURL, FEED);
  assert.deepEqual([info[0].SUEnableAutomaticChecks, info[0].SUAutomaticallyUpdate, info[0].SUVerifyUpdateBeforeExtraction], [true, true, true]);
  assert.equal(info[0].BlancLocalQualification, undefined);
  assert.equal(info[1].SUFeedURL, 'http://127.0.0.1:49262/mac/arm64.xml');
  python(`for k,arch in [(x,'x64'),('AAAA','arm64')]:
 try: m['updater_metadata']({},k,arch)
 except ValueError: pass
 else: raise AssertionError(arch)`, key);
  const updater = read('blanc/browser/mac/beta_updater.mm');
  for (const address of [info[0].SUFeedURL, info[1].SUFeedURL]) assert.ok(updater.includes(`@"${address}"`), address);
  // Release-only code: no beta compiles it. The first full Mac release build
  // stopped on these two (2026-12-21); stand-in headers had let them through.
  assert.doesNotMatch(updater, /strtoull|GetConfiguredLocale/);
});

test('a release starts small, widens, pauses and is withdrawn', () => {
  const start = first();
  assert.deepEqual(parse(start), {version: '2.0.0', build: 2000, length: bytes.length, signature, rollout: 10, withdrawnBuilds: [], rollback: false});
  assert.equal(parse(setRollout(start, 50)).rollout, 50);
  assert.equal(parse(setRollout(start, 0)).rollout, 0);
  const stopped = withdraw(start);
  assert.deepEqual([parse(stopped).rollout, parse(stopped).withdrawnBuilds], [0, [2000]]);
  assert.throws(() => setRollout(stopped, 10), /withdrawn/);
  const fixed = release(stopped, {version: '2.0.1', build: 2001, rollout: 100}, bytes, signature, key);
  assert.deepEqual(parse(fixed).withdrawnBuilds, [2000]);
  const back = release(stopped, {version: '1.58.0', build: 2001, rollout: 100, rollback: true}, bytes, signature, key);
  assert.match(back, /v1\.58\.0\/Blanc-1\.58\.0-arm64\.dmg/);
});

test('a wrong feed is never written', () => {
  const start = first();
  assert.throws(() => release(start, {version: '2.0.1', build: 2000, rollout: 10}, bytes, signature, key), /higher/);
  assert.throws(() => release(null, {version: '2.0.0', build: 2000, rollout: 10}, Buffer.from('other'), signature, key), /signature/i);
  assert.throws(() => release(start, {version: '1.58.0', build: 2001, rollout: 10}, bytes, signature, key), /2\.0\.0 or later/);
  assert.throws(() => release(start, {version: '1.58.0', build: 2001, rollout: 10, rollback: true}, bytes, signature, key), /names the builds/);
  assert.throws(() => feed({...parse(start), build: 1561}), /2000/);
  for (const rollout of [-1, 101, 2.5, NaN]) assert.throws(() => setRollout(start, rollout), /rollout/);
  assert.throws(() => parse(start.replace('releases/download/v2.0.0', 'releases/download/v2.0.1')), /differs/);
  assert.throws(() => parse(start.replace('</item>', '</item><item></item>')), /differs/);
});

test('the command line changes only the feed file it is given', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-stable-feed-'));
  try {
    const file = path.join(dir, 'arm64.xml');
    fs.writeFileSync(file, first());
    const run = (...args) => spawnSync(process.execPath, [path.join(root, 'release/stable-channel.mjs'), ...args], {encoding: 'utf8'});
    assert.match(run('rollout', file, '25').stdout, /offered to 25%[\s\S]*until the website is deployed/);
    assert.equal(parse(fs.readFileSync(file, 'utf8')).rollout, 25);
    assert.equal(run('rollout', file).status, 1);
    assert.equal(run('rollout', file, '200').status, 1);
    assert.equal(parse(fs.readFileSync(file, 'utf8')).rollout, 25);
    assert.match(run('withdraw', file).stdout, /offered to 0%; withdrawn builds: 2000/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('a Mac release build embeds what a finished app needs, and only Apple Silicon', () => {
  const gni = read('blanc/config.gni');
  assert.match(gni, /blanc_mac_packaged =\s*target_os == "mac" && \(blanc_beta_channel \|\| blanc_channel == "release"\)/);
  assert.match(gni, /assert\(target_cpu == "arm64",\s*"Intel Macs stay on Electron Blanc/);
  assert.match(gni, /assert\(blanc_blocker_bundle != "", "Mac release builds embed the blocker bundle"\)/);
  assert.match(read('blanc/services/blocker/blocker_available.h'), /BUILDFLAG\(BLANC_MAC_PACKAGED\)/);
  assert.match(read('blanc/services/blocker/blocker_proxy.cc'), /#elif BUILDFLAG\(BLANC_MAC_PACKAGED\) \|\| BUILDFLAG\(BLANC_WIN_PACKAGED\)/);
  // A generated flag would change buildflags.h everywhere, and the Windows and
  // Linux nights (--reject-buildflags) would refuse to build.
  assert.doesNotMatch(read('blanc/BUILD.gn'), /"BLANC_MAC_PACKAGED=/);
  assert.match(read('blanc/common/mac_packaged.h'), /IS_MAC\) && \\\s*\(BUILDFLAG\(BLANC_BETA_CHANNEL\) \|\| BUILDFLAG\(BLANC_RELEASE_CHANNEL\)\)/);
  const patch = read('patches/0147-blanc-mac-stable-updates.patch');
  assert.match(patch, /^\+#include "blanc\/common\/mac_packaged\.h"/m);
  assert.match(patch, /\+    branding_file_path = "\/\/blanc\/branding\/release\/BRANDING"/);
  assert.equal(patch.match(/^\+#if BUILDFLAG\(BLANC_MAC_PACKAGED\)/gm).length, 4);
  assert.match(patch, /blancStableUpdater/);
});
