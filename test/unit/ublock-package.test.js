'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readVerifiedPackage, adaptPackage, installVerifiedFiles, readHostSources } = require('../../src/main/ublock-package');
const root = path.resolve(__dirname, '../..');
const hosts = readHostSources(root);
test('adaptation preserves upstream filtering engine and rejects another source revision', () => {
  const { files } = readVerifiedPackage(path.join(root, 'ublock'));
  const result = adaptPackage(files, hosts);
  for (const [name, bytes] of files) if (name.includes('filtering') || name.startsWith('js/resources/')) assert(result.get(name).equals(bytes), name);
  const bad = new Map(files); bad.set('js/start.js', Buffer.from('unsupported version'));
  assert.throws(() => adaptPackage(bad, hosts), /ubo-patch-version/);
  const storage = result.get('js/storage.js').toString();
  assert(storage.includes("const userResourcesLocation = 'unset'"));
  assert(storage.includes('const success = false'));
  assert(result.get('js/messaging.js').toString().includes('delete hiddenSettings.userResourcesLocation'));
});
test('Blanc text reaches the popup and Dashboard in the interface language, beside the formatter only', () => {
  const vm = require('node:vm');
  const { files } = readVerifiedPackage(path.join(root, 'ublock'));
  const german = adaptPackage(files, readHostSources(root, { locale: 'de', formatLocale: 'de-DE' }));
  const scope = { Intl };
  scope.self = scope;
  vm.runInNewContext(german.get('blanc-i18n.js').toString() + german.get('blanc-strings.js').toString(), scope);
  // The formatter alone: no catalog of Blanc's pages, so it never touches uBO's own data-i18n markup.
  assert.equal(scope.blancStrings, undefined);
  assert(Object.keys(scope.BlancUboStrings.messages).every(key => key.startsWith('ublock.')));
  const t = scope.blancI18n.createTranslator(scope.BlancUboStrings);
  assert.equal(t('ublock.popup.blocked', { count: 1234 }), '1.234 Anfragen blockiert');
  // English by default, as recorded in ublock/adaptation.json.
  assert.match(adaptPackage(files, hosts).get('blanc-strings.js').toString(), /"ublock\.popup\.report":"Report an issue"/);
  const loads = (html, shim) => html.indexOf('blanc-i18n.js') < html.indexOf('blanc-strings.js') && html.indexOf('blanc-strings.js') < html.indexOf(shim);
  assert(loads(german.get('popup-fenix.html').toString(), 'blanc-popup.js'));
  assert(loads(german.get('3p-filters.html').toString(), 'blanc-dashboard.js'));
  assert.throws(() => readHostSources(root, { locale: '../../x' }), /ubo-strings-locale/);
});
test('shim text is a recorded host input read from the package root, so the packaged check sees what ships', t => {
  const { HOST_INPUTS } = require('../../src/main/ublock-package');
  const record = JSON.parse(fs.readFileSync(path.join(root, 'ublock/adaptation.json'), 'utf8'));
  assert(HOST_INPUTS.includes('src/main/ublock-strings.json'));
  assert(record.host.some(entry => entry.path === 'src/main/ublock-strings.json'));
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-host-root-'));
  t.after(() => fs.rmSync(copy, { recursive: true, force: true }));
  for (const name of HOST_INPUTS) {
    fs.mkdirSync(path.dirname(path.join(copy, name)), { recursive: true });
    fs.copyFileSync(path.join(root, name), path.join(copy, name));
  }
  const strings = JSON.parse(fs.readFileSync(path.join(copy, 'src/main/ublock-strings.json'), 'utf8'));
  strings.en.messages['ublock.popup.report'] = 'Altered in this root';
  fs.writeFileSync(path.join(copy, 'src/main/ublock-strings.json'), JSON.stringify(strings));
  const { files } = readVerifiedPackage(path.join(root, 'ublock'));
  assert.match(adaptPackage(files, readHostSources(copy)).get('blanc-strings.js').toString(), /Altered in this root/);
});
test('atomic managed install repairs corruption and interruption without changing identity', t => {
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-package-test-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const destination = path.join(temporary, 'extension');
  const bytes = new Map([['manifest.json', Buffer.from('{}')], ['js/script.js', Buffer.from('verified')]]);
  installVerifiedFiles(bytes, destination);
  fs.writeFileSync(path.join(destination, 'js/script.js'), 'corrupted');
  fs.writeFileSync(path.join(destination, 'unlisted.js'), 'bad');
  fs.mkdirSync(path.join(temporary, '.extension.staging-interrupted'));
  assert.equal(installVerifiedFiles(bytes, destination), destination);
  assert.equal(fs.readFileSync(path.join(destination, 'js/script.js'), 'utf8'), 'verified');
  assert(!fs.existsSync(path.join(destination, 'unlisted.js')));
  assert(!fs.existsSync(path.join(temporary, '.extension.staging-interrupted')));
  fs.renameSync(destination, path.join(temporary, '.extension.previous'));
  installVerifiedFiles(bytes, destination);
  assert(fs.existsSync(path.join(destination, 'manifest.json')));
});
test('managed writes reject path traversal and symlink parents', t => {
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-package-test-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  assert.throws(() => installVerifiedFiles(new Map([['../escape', Buffer.from('bad')]]), path.join(temporary, 'extension')), /ubo-package-path/);
  fs.symlinkSync(temporary, path.join(temporary, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => installVerifiedFiles(new Map([['x', Buffer.from('bad')]]), path.join(temporary, 'link', 'extension')), /ubo-package-symlink/);
});

test('corrupt executable or source bytes fail verification before an extension can load', t => {
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-corruption-test-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const { hash } = require('../../src/main/ublock-package');
  fs.mkdirSync(path.join(temporary, 'upstream'));
  const script = Buffer.from('pinned executable');
  const source = Buffer.from('pinned source');
  fs.writeFileSync(path.join(temporary, 'upstream/script.js'), script);
  fs.writeFileSync(path.join(temporary, 'source.txt'), source);
  fs.writeFileSync(path.join(temporary, 'pinned.json'), JSON.stringify({ format: 1, version: '1.75.0',
    files: [{ path: 'script.js', size: script.length, sha256: hash(script) }],
    sources: [{ path: 'source.txt', sha256: hash(source) }],
  }));
  readVerifiedPackage(temporary);
  fs.writeFileSync(path.join(temporary, 'upstream/script.js'), 'altered');
  assert.throws(() => readVerifiedPackage(temporary), /ubo-package-integrity/);
  fs.writeFileSync(path.join(temporary, 'upstream/script.js'), script);
  fs.writeFileSync(path.join(temporary, 'source.txt'), 'altered');
  assert.throws(() => readVerifiedPackage(temporary), /ubo-source-integrity/);
});

test('adapted resource secrets and content session IDs use isolated cryptographic randomness', () => {
  const vm = require('node:vm');
  const { files } = readVerifiedPackage(path.join(root, 'ublock'));
  const result = adaptPackage(files, hosts);
  const requests = [];
  const context = vm.createContext({ vAPI: {}, crypto: { getRandomValues(bytes) {
    requests.push(bytes.length);
    bytes.fill(requests.length);
    return bytes;
  } }, Math: { random() { throw new Error('insecure randomness'); } } });
  for (const [file, name] of [['js/vapi-background.js', 'generateSecret'], ['js/vapi-client.js', 'randomToken']]) {
    const source = result.get(file).toString();
    const begin = source.indexOf('vAPI.' + name + ' =');
    const end = source.indexOf('\n};', begin) + 3;
    assert(begin >= 0 && end > begin);
    vm.runInContext(source.slice(begin, end), context);
  }
  assert.equal(context.vAPI.generateSecret().length, 32);
  assert.equal(context.vAPI.generateSecret(3).length, 96);
  const first = context.vAPI.randomToken();
  const second = context.vAPI.randomToken();
  assert.match(first, /^[a-z][a-f0-9]{32}$/);
  assert.notEqual(first, second);
  assert.deepEqual(requests, [16, 16, 16, 16, 16, 16]);
});

test('every byte-checked text host input and package record is LF-pinned for default Windows Git checkouts', () => {
  const { HOST_INPUTS } = require('../../src/main/ublock-package');
  const { execFileSync } = require('node:child_process');
  const files = [...HOST_INPUTS.filter(name => /\.(js|css|json|svg|md|txt)$/.test(name)), ...['LICENSE.txt', 'pinned.json', 'README.md', 'source-audit.json', 'preferred-sources.json', 'codeql-baseline.json', 'distribution.json', 'adaptation.json', 'adaptation.patch'].map(name => 'ublock/' + name)];
  const output = execFileSync('git', ['check-attr', 'eol', '--', ...files], { cwd: root, encoding: 'utf8' });
  for (const name of files) assert(output.includes(name + ': eol: lf'), name);
});

test('source inventory regeneration retains immutable component archives and rejects tampering', t => {
  const { sourceInputs } = require('../../scripts/check-ublock-package.cjs');
  const sources = sourceInputs(path.join(root, 'ublock'));
  for (const member of ['preferred-sources.json', 'sources/css-tree-2.2.1.tar.gz', 'sources/js-beautify-1.14.7.tar.gz', 'sources/hsluv-0.1.0-preferred.tar.gz', 'sources/uAssets-1.75.0-main-preferred.tar.gz', 'sources/uAssets-1.75.0-prod.tar.gz']) assert(sources.some(source => source.path === member), member);
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(),'ubo-source-record-'));
  t.after(() => fs.rmSync(temporary,{recursive:true,force:true}));
  fs.mkdirSync(path.join(temporary,'sources'));
  fs.copyFileSync(path.join(root,'ublock/LICENSE.txt'),path.join(temporary,'LICENSE.txt'));
  const record = JSON.parse(fs.readFileSync(path.join(root,'ublock/preferred-sources.json')));
  record.components = [record.components[0]];
  fs.copyFileSync(path.join(root,'ublock',record.components[0].sourcePath),path.join(temporary,record.components[0].sourcePath));
  fs.writeFileSync(path.join(temporary,'preferred-sources.json'),JSON.stringify(record));
  sourceInputs(temporary);
  // Every file here is packaged, so a replaced archive left behind would ship.
  const leftover = path.join(temporary,'sources/hsluv-0.1.0.tar.gz');
  fs.writeFileSync(leftover,'replaced archive');
  assert.throws(() => sourceInputs(temporary), /ubo-source-unlisted/);
  fs.rmSync(leftover);
  fs.writeFileSync(path.join(temporary,record.components[0].sourcePath),'altered');
  assert.throws(() => sourceInputs(temporary), /preferred-source-integrity/);
  record.components[0].sourcePath = '../escape.tar.gz';
  fs.writeFileSync(path.join(temporary,'preferred-sources.json'),JSON.stringify(record));
  assert.throws(() => sourceInputs(temporary), /preferred-source-integrity/);
});

// Antivirus engines flagged two upstream publisher scripts that nothing builds
// or runs: HSLuv's scripts/secrets.sh and uAssets' tools/update-3rdparties.sh.
test('no packaged source archive carries a publisher script that antivirus engines flag', () => {
  const { gunzipSync } = require('node:zlib');
  const tarNames = archive => {
    const tar = gunzipSync(archive);
    const text = (at, length) => tar.toString('utf8', at, at + length).replace(/\0.*$/s, '');
    const names = [];
    for (let at = 0; tar[at]; at += 512 + Math.ceil(parseInt(text(at + 124, 12), 8) / 512) * 512) {
      const prefix = text(at + 345, 155);
      names.push((prefix && prefix + '/') + text(at, 100));
    }
    return names;
  };
  const directory = path.join(root, 'ublock/sources');
  const archives = new Map(fs.readdirSync(directory).map(name => ['sources/' + name, tarNames(fs.readFileSync(path.join(directory, name)))]));
  for (const [name, members] of archives) {
    assert(members.length > 10, name);
    for (const flagged of ['/scripts/secrets.sh', '/tools/update-3rdparties.sh']) assert(!members.some(member => member.endsWith(flagged)), name + flagged);
  }
  const { components } = JSON.parse(fs.readFileSync(path.join(root, 'ublock/preferred-sources.json')));
  const prepared = components.filter(component => component.sourcePreparation);
  assert.deepEqual(prepared.map(component => component.sourcePreparation.omittedPath.replace(/^[^/]+\//, '')), ['scripts/secrets.sh', 'tools/update-3rdparties.sh']);
  // The rest of the build source stays, licences and build definitions included.
  const kept = { 'hsluv-0.1.0': ['LICENSE', 'haxe/src/hsluv/Hsluv.hx'], 'uAssets-1.75.0-main': ['LICENSE', 'Makefile'] };
  for (const component of prepared) {
    const members = archives.get(component.sourcePath);
    for (const file of kept[component.name]) assert(members.some(member => member.endsWith('/' + file)), component.name + ' ' + file);
  }
});


test('native inspector waits for the existing cosmetic bootstrap before its filtering guard', async () => {
  const vm = require('node:vm');
  const { files } = readVerifiedPackage(path.join(root, 'ublock'));
  const adapted = adaptPackage(files, hosts);
  const script = adapted.get('js/scriptlets/dom-inspector.js').toString();
  const prefix = script.slice(script.indexOf('(async ( ) => {'), script.indexOf('const inspectorUniqueId'));
  let ready;
  const vAPI = { blancBootstrapReady: new Promise(resolve => { ready = resolve; }) };
  const context = vm.createContext({ vAPI, Object });
  let settled = false;
  const pending = vm.runInContext(prefix + 'return true; })()', context).then(result => { settled = true; return result; });
  await Promise.resolve();
  assert.equal(settled, false, 'early injection must not silently return before the native cosmetic reply');
  vAPI.domFilterer = {};
  ready();
  assert.equal(await pending, true);
  for (const domFilterer of [null, undefined]) {
    assert.equal(await vm.runInNewContext(prefix + 'return true; })()', { vAPI: { domFilterer, blancBootstrapReady: Promise.resolve() }, Object }), undefined,
      'completed bootstrap with cosmetic filtering unavailable retains upstream refusal');
  }
});

test('content bootstrap completion follows its original response handler without another message', async () => {
  const vm = require('node:vm');
  const { files } = readVerifiedPackage(path.join(root, 'ublock'));
  const source = adaptPackage(files, hosts).get('js/contentscript.js').toString();
  const bootstrap = source.match(/vAPI\.bootstrap = function\(\) \{[\s\S]*?\n    \};/)?.[0];
  assert.ok(bootstrap);
  let reply, processed = false, sends = 0;
  const vAPI = { effectiveSelf: { location: { href: 'https://fixture.invalid/' } }, messaging: { send(channel, request) {
    assert.equal(channel, 'contentscript'); assert.equal(request.what, 'retrieveContentScriptParameters'); sends++;
    return new Promise(resolve => { reply = resolve; });
  } } };
  const context = vm.createContext({ vAPI, self: {}, onResponseReady: () => { processed = true; } });
  vm.runInContext(bootstrap, context);
  const pending = vAPI.bootstrap();
  assert.equal(pending, vAPI.blancBootstrapReady);
  assert.equal(processed, false);
  reply({}); await pending;
  assert.equal(processed, true); assert.equal(sends, 1);
});

// The browser's main process awaits these. The synchronous forms remain for
// build and release scripts; both must produce identical verified results.
const listTree = directory => {
  const result = new Map();
  const scan = relative => {
    for (const entry of fs.readdirSync(path.join(directory, relative), { withFileTypes: true })) {
      const name = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isDirectory()) scan(name); else result.set(name, fs.readFileSync(path.join(directory, name)));
    }
  };
  scan('');
  return result;
};
test('awaited install reproduces the synchronous verified package byte for byte', async t => {
  const { installVerifiedPackage, installVerifiedPackageAsync, readHostSourcesAsync } = require('../../src/main/ublock-package');
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-async-install-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const expected = installVerifiedPackage({ root: path.join(root, 'ublock'), destination: path.join(temporary, 'sync'), hostSources: hosts });
  const actual = await installVerifiedPackageAsync({ root: path.join(root, 'ublock'), destination: path.join(temporary, 'async'), hostSources: await readHostSourcesAsync(root) });
  assert.equal(actual.path, path.join(temporary, 'async'));
  assert.equal(actual.version, expected.version);
  assert.deepEqual([...actual.scripts.keys()], [...expected.scripts.keys()]);
  for (const [name, bytes] of expected.scripts) assert(Buffer.isBuffer(actual.scripts.get(name)) && actual.scripts.get(name).equals(bytes), name);
  const syncTree = listTree(expected.path), asyncTree = listTree(actual.path);
  assert.deepEqual([...asyncTree.keys()].sort(), [...syncTree.keys()].sort());
  for (const [name, bytes] of syncTree) assert(asyncTree.get(name).equals(bytes), name);
  assert.deepEqual(fs.readdirSync(temporary).sort(), ['async', 'sync'], 'no staging or backup directory remains');
});
test('awaited read fails closed with the same integrity and path errors', async t => {
  const { hash, readVerifiedPackageAsync } = require('../../src/main/ublock-package');
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-async-corruption-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  fs.mkdirSync(path.join(temporary, 'upstream'));
  const script = Buffer.from('pinned executable');
  const source = Buffer.from('pinned source');
  fs.writeFileSync(path.join(temporary, 'upstream/script.js'), script);
  fs.writeFileSync(path.join(temporary, 'source.txt'), source);
  const pin = { format: 1, version: '1.75.0', files: [{ path: 'script.js', size: script.length, sha256: hash(script) }], sources: [{ path: 'source.txt', sha256: hash(source) }] };
  fs.writeFileSync(path.join(temporary, 'pinned.json'), JSON.stringify(pin));
  assert((await readVerifiedPackageAsync(temporary)).files.get('script.js').equals(script));
  fs.writeFileSync(path.join(temporary, 'upstream/script.js'), 'altered');
  await assert.rejects(readVerifiedPackageAsync(temporary), /ubo-package-integrity/);
  fs.writeFileSync(path.join(temporary, 'upstream/script.js'), script);
  fs.writeFileSync(path.join(temporary, 'source.txt'), 'altered');
  await assert.rejects(readVerifiedPackageAsync(temporary), /ubo-source-integrity/);
  fs.writeFileSync(path.join(temporary, 'pinned.json'), JSON.stringify({ ...pin, files: [{ ...pin.files[0], path: '../script.js' }] }));
  await assert.rejects(readVerifiedPackageAsync(temporary), /ubo-package-path/);
  fs.writeFileSync(path.join(temporary, 'pinned.json'), JSON.stringify({ ...pin, version: '1.74.0' }));
  await assert.rejects(readVerifiedPackageAsync(temporary), /ubo-package-invalid/);
});
test('awaited managed install repairs interruption and rejects traversal and symlink parents', async t => {
  const { installVerifiedFilesAsync } = require('../../src/main/ublock-package');
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-async-managed-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const destination = path.join(temporary, 'extension');
  const bytes = new Map([['manifest.json', Buffer.from('{}')], ['js/script.js', Buffer.from('verified')]]);
  assert.equal(await installVerifiedFilesAsync(bytes, destination), destination);
  fs.writeFileSync(path.join(destination, 'js/script.js'), 'corrupted');
  fs.writeFileSync(path.join(destination, 'unlisted.js'), 'bad');
  fs.mkdirSync(path.join(temporary, '.extension.staging-interrupted'));
  assert.equal(await installVerifiedFilesAsync(bytes, destination), destination);
  assert.equal(fs.readFileSync(path.join(destination, 'js/script.js'), 'utf8'), 'verified');
  assert(!fs.existsSync(path.join(destination, 'unlisted.js')));
  assert(!fs.existsSync(path.join(temporary, '.extension.staging-interrupted')));
  fs.renameSync(destination, path.join(temporary, '.extension.previous'));
  await installVerifiedFilesAsync(bytes, destination);
  assert(fs.existsSync(path.join(destination, 'manifest.json')));
  assert(!fs.existsSync(path.join(temporary, '.extension.previous')));
  await assert.rejects(installVerifiedFilesAsync(new Map([['../escape', Buffer.from('bad')]]), path.join(temporary, 'other')), /ubo-package-path/);
  fs.symlinkSync(temporary, path.join(temporary, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(installVerifiedFilesAsync(new Map([['x', Buffer.from('bad')]]), path.join(temporary, 'link', 'extension')), /ubo-package-symlink/);
});
test('awaited install returns to the event loop between file operations', async t => {
  // A synchronous install held the main process for 18+ s on a slow Windows
  // disk, so main-process pages such as blanc://newtab could not load.
  const { installVerifiedPackageAsync, readHostSourcesAsync } = require('../../src/main/ublock-package');
  const temporary = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ubo-async-turns-')));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const destination = path.join(temporary, 'extension');
  const { files } = readVerifiedPackage(path.join(root, 'ublock'));
  for (const label of ['cold', 'warm']) {
    const hostSources = await readHostSourcesAsync(root);
    let turns = 0, done = false;
    const spin = () => { if (done) return; turns++; setImmediate(spin); };
    setImmediate(spin);
    try { await installVerifiedPackageAsync({ root: path.join(root, 'ublock'), destination, hostSources }); } finally { done = true; }
    // Every file is read (and on a cold start written) with its own awaited
    // operation; a single await around synchronous work yields only once.
    assert(turns > files.size, `${label} install yielded ${turns} times for ${files.size} files`);
  }
});
