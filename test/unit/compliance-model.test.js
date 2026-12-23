const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  ROOT,
  auditedLicense,
  createComplianceArtifacts,
  integrityHash,
  npmPurl,
  packageName,
  resolveDependencyPath,
  runtimeSbom,
} = require('../../scripts/compliance-model');
const {
  existingLicenseFiles,
  packageCompliance,
  resourcesDirectory,
  safeLicenseFilename,
} = require('../../scripts/package-compliance');
const { verifyPackagedCompliance } = require('../../scripts/verify-packaged-compliance');

test('runtime SBOM covers npm closure, Electron, fonts, and blocker provenance', () => {
  const generated = createComplianceArtifacts();
  const sbom = generated.runtime.sbom;
  const refs = new Set(sbom.components.map((component) => component['bom-ref']));

  assert.equal(generated.runtime.runtimePackages.length, 35);
  assert.equal(sbom.components.length, 51);
  assert.ok(refs.has('asset:instrument-sans-font'));
  assert.ok(refs.has('asset:roboto-flex-clock-font'));
  assert.ok(refs.has('asset:ublock-origin'));
  assert.ok(refs.has('pkg:npm/electron@45.5.0'));
  assert.ok(refs.has('pkg:npm/%401password/sdk@0.6.0'));
  assert.ok(refs.has('pkg:npm/%401password/sdk-core@0.6.0'));
  assert.ok(refs.has('asset:inter-font'));
  assert.ok(refs.has('asset:jetbrains-mono-font'));
  assert.ok(refs.has('asset:caveat-font'));
  assert.ok(refs.has('asset:allo-font'));
  assert.ok(refs.has('asset:easylist-data'));
  assert.ok(refs.has('asset:easyprivacy-data'));
  assert.ok(refs.has('asset:ghostery-resources'));
  assert.ok(refs.has('asset:blanc-adblock-seed'));
  assert.ok(refs.has('asset:dark-reader-engine'));
  assert.ok(refs.has('asset:kagi-bangs-data'));
  assert.equal([...refs].some((ref) => ref.includes('playwright')), false);
  assert.equal([...refs].some((ref) => ref.includes('electron-builder@')), false);

  const root = sbom.dependencies.find((item) => item.ref.startsWith('application:runtime:'));
  assert.ok(root.dependsOn.includes('pkg:npm/electron@45.5.0'));
  assert.ok(root.dependsOn.includes('asset:blanc-adblock-seed'));
  const seed = sbom.dependencies.find((item) => item.ref === 'asset:blanc-adblock-seed');
  assert.deepEqual(seed.dependsOn, [
    'asset:easylist-data',
    'asset:easyprivacy-data',
    'asset:ghostery-resources',
    'pkg:npm/%40ghostery/adblocker-electron@2.20.3',
  ]);
});

test('missing license metadata and a disallowed shipped license fail closed', () => {
  assert.throws(
    () => auditedLicense({
      lockFile: 'fixture-lock.json',
      name: 'unknown-license',
      entry: { version: '1.0.0' },
    }),
    /has no audited license metadata/
  );

  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, 'compliance/policy.json'), 'utf8'));
  policy.runtimeAllowedLicenseExpressions = policy.runtimeAllowedLicenseExpressions.filter(
    (license) => license !== 'MIT'
  );
  const rootModel = require('../../scripts/compliance-model').lockModel({
    workspace: 'root',
    packageFile: 'package.json',
    lockFile: 'package-lock.json',
    policy,
  });
  assert.throws(() => runtimeSbom(rootModel, policy), /unaudited runtime license MIT/);
});

test('runtime license policy selects EasyList CC BY-SA and contains no strong-copyleft npm package', () => {
  const generated = createComplianceArtifacts();
  const expressions = generated.runtime.sbom.components.flatMap((component) =>
    component['bom-ref'] === 'asset:ublock-origin' ? [] : component.licenses.map((choice) => choice.expression || choice.license.id));
  assert.equal(generated.policy.runtimeAssetLicenseExceptions['ublock-origin'], 'GPL-3.0-or-later');
  assert.equal(generated.policy.runtimeAllowedLicenseExpressions.includes('GPL-3.0-or-later'), false);
  for (const expression of expressions) {
    assert.ok(
      generated.policy.runtimeAllowedLicenseExpressions.includes(expression),
      expression
    );
  }
  assert.equal(expressions.some((expression) => /(?:^|[^L])GPL/.test(expression)), false);
  assert.ok(expressions.includes('CC-BY-SA-3.0-or-later'));
  assert.ok(expressions.includes('MPL-2.0'));
});

test('committed compliance artifacts exactly match the deterministic model', () => {
  const generated = createComplianceArtifacts();
  for (const [relative, expected] of Object.entries(generated.files)) {
    assert.equal(fs.readFileSync(path.join(ROOT, relative), 'utf8'), expected, relative);
  }
  assert.match(generated.files['compliance/THIRD_PARTY_NOTICES.txt'], /The EasyList authors/);
  assert.match(generated.files['compliance/THIRD_PARTY_NOTICES.txt'], /LICENSES\.chromium\.html/);
  assert.match(generated.files['compliance/THIRD_PARTY_NOTICES.txt'], /released under the MIT License/);
  assert.doesNotMatch(generated.files['compliance/THIRD_PARTY_NOTICES.txt'], /proprietary|UNLICENSED/);
});

test('Git preserves deterministic compliance artifacts and evidence as LF on Windows', () => {
  const attributes = fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8');
  for (const pattern of [
    '/compliance/*.json text eol=lf',
    '/compliance/*.txt text eol=lf',
    '/compliance/evidence/*.txt text eol=lf',
  ]) {
    assert.ok(attributes.includes(pattern), pattern);
  }
});

test('both lock SBOMs include every unique locked name/version with audited license metadata', () => {
  const generated = createComplianceArtifacts();
  const root = JSON.parse(generated.files['compliance/root-lock-sbom.cdx.json']);
  const site = JSON.parse(generated.files['compliance/site-lock-sbom.cdx.json']);
  assert.equal(root.components.length, 457); // Cucumber 13.3 and Playwright 1.66 graph; electron-builder 26.18 keeps minimatch 10 beside the root's 11, pkijs keeps @noble/hashes 1.8.0 beside 1.8.2, and glob 14 adds @isaacs/nonrecursive-glob-match; tar 8 (overridden) drops its four 7.x dependencies; every semver 7 is overridden to 7.8.6 (GHSA-rfgr-cjwv-66j6), so 7.7.4 and 7.8.5 are gone; plist 5 (overridden, GHSA-rwwr-mcmf-whxp) drops base64-js.
  assert.equal(site.components.length, 286); // Reviewed Astro 7.5 graph (no esbuild; css-select 7 keeps css-what 8 beside svgo's 7; vite 8.4.4 for GHSA-p4f5-76q4-ffq7), Three.js, no retired JetBrains Mono package, and no Newsreader (removed with the Blanc 2.0 website, December 2026).
  const onePassword = root.components.find((component) => component.name === '@1password/sdk');
  assert.deepEqual(onePassword.licenses, [{ license: { id: 'MIT' } }]);
  const zod = site.components.find((component) => component.name === 'zod');
  assert.deepEqual(zod.licenses, [{ license: { id: 'MIT' } }]);
  assert.equal(zod.properties.some((item) => item.name === 'blanc:licenseOverride'), false);
  const three = site.components.find((component) => component.name === 'three');
  assert.deepEqual(three.licenses, [{ license: { id: 'MIT' } }]);
});

test('lock helpers resolve nested packages and convert integrity to CycloneDX hashes', () => {
  const lock = require('../../package-lock.json');
  assert.equal(packageName('node_modules/a/node_modules/@scope/pkg'), '@scope/pkg');
  assert.equal(npmPurl('@scope/pkg', '1.2.3'), 'pkg:npm/%40scope/pkg@1.2.3');
  assert.equal(
    resolveDependencyPath(lock.packages, 'node_modules/app-builder-lib', 'minimatch'),
    'node_modules/app-builder-lib/node_modules/minimatch'
  );
  assert.equal(
    resolveDependencyPath(lock.packages, 'node_modules/electron-updater', 'semver'),
    'node_modules/semver'
  );
  assert.deepEqual(integrityHash('sha256-AA=='), [{ alg: 'SHA-256', content: '00' }]);
});

test('packaging helpers use platform resource roots and find only legal notice files', async (t) => {
  const context = {
    appOutDir: '/tmp/out',
    packager: { appInfo: { productFilename: 'Blanc' } },
  };
  assert.equal(
    resourcesDirectory({ ...context, electronPlatformName: 'darwin' }),
    path.join('/tmp/out', 'Blanc.app', 'Contents/Resources')
  );
  assert.equal(
    resourcesDirectory({ ...context, electronPlatformName: 'win32' }),
    path.join('/tmp/out', 'resources')
  );
  assert.equal(safeLicenseFilename('@scope/pkg', '1.2.3'), 'scope__pkg--1.2.3.txt');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-license-files-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'LICENSE'), 'a');
  fs.writeFileSync(path.join(dir, 'NOTICE.txt'), 'b');
  fs.writeFileSync(path.join(dir, 'package.json'), '{}');
  assert.deepEqual(
    (await existingLicenseFiles(dir)).map((file) => path.basename(file)),
    ['LICENSE', 'NOTICE.txt']
  );
});

test('after-pack compliance payload contains SBOM, framework notices, and every runtime license', async (t) => {
  const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-packaged-compliance-'));
  t.after(() => fs.rmSync(appOutDir, { recursive: true, force: true }));
  const context = {
    electronPlatformName: 'darwin',
    appOutDir,
    packager: { appInfo: { productFilename: 'Blanc' } },
  };
  // Electron-builder places these beside the unpacked app on Windows/Linux
  // and may already place them in Resources on macOS. The compliance hook
  // normalizes either layout into the packaged resources directory.
  fs.writeFileSync(path.join(appOutDir, 'LICENSE.electron.txt'), 'Electron MIT fixture\n');
  fs.writeFileSync(path.join(appOutDir, 'LICENSES.chromium.html'), '<html>Chromium fixture</html>\n');
  await packageCompliance(context);

  const resources = resourcesDirectory(context);
  assert.match(fs.readFileSync(path.join(resources, 'THIRD_PARTY_NOTICES.txt'), 'utf8'), /EasyPrivacy/);
  assert.equal(
    fs.readFileSync(path.join(resources, 'LICENSE.blanc.txt'), 'utf8'),
    fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')
  );
  assert.equal(JSON.parse(fs.readFileSync(path.join(resources, 'runtime-sbom.cdx.json'))).components.length, 51);
  assert.equal(fs.readFileSync(path.join(resources, 'LICENSE.electron.txt'), 'utf8'), 'Electron MIT fixture\n');
  assert.equal(fs.readFileSync(path.join(resources, 'LICENSES.chromium.html'), 'utf8'), '<html>Chromium fixture</html>\n');

  const licenses = fs.readdirSync(path.join(resources, 'ThirdPartyLicenses'));
  assert.equal(licenses.length, 47, '35 runtime npm records plus seven OFL fonts, uBlock GPL/LGPL, Lucide, Dark Reader and Kagi bangs');
  assert.equal(fs.readFileSync(path.join(resources, 'ThirdPartyLicenses/LGPL-3.0.txt'), 'utf8'), fs.readFileSync(path.join(ROOT, 'ublock/licenses/LGPL-3.0.txt'), 'utf8'));
  assert.ok(licenses.includes('1password__sdk--0.6.0.txt'));
  assert.ok(licenses.includes('1password__sdk-core--0.6.0.txt'));
  assert.ok(licenses.includes('lazy-val--1.0.5.txt'));
  assert.ok(licenses.includes('inter-OFL.txt'));
  assert.equal(fs.readFileSync(path.join(resources, 'ThirdPartyLicenses/LICENSE.txt'), 'utf8'), fs.readFileSync(path.join(ROOT, 'ublock/LICENSE.txt'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(resources, 'ThirdPartyLicenses/lucide-LICENSE.txt'), 'utf8'), fs.readFileSync(path.join(ROOT, 'src/renderer/ublock-popup-icons/lucide-LICENSE.txt'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(resources, 'ThirdPartyLicenses/darkreader-LICENSE.txt'), 'utf8'), fs.readFileSync(path.join(ROOT, 'dark-reader/darkreader-LICENSE.txt'), 'utf8'));
  assert.equal(fs.readFileSync(path.join(resources, 'ThirdPartyLicenses/kagi-bangs-LICENSE.txt'), 'utf8'), fs.readFileSync(path.join(ROOT, 'bangs/sources/kagi-bangs-LICENSE.txt'), 'utf8'));
  assert.ok(licenses.includes('jetbrains-mono-OFL.txt'));
  assert.ok(licenses.includes('caveat-OFL.txt'));
  assert.ok(licenses.includes('roboto-flex-OFL.txt'));
  const { createPackage } = require('@electron/asar');
  const payload = path.join(appOutDir, 'fixture-source');
  fs.mkdirSync(payload);
  fs.writeFileSync(path.join(payload, 'package.json'), JSON.stringify({ blancUblockBundled: true }));
  await createPackage(payload, path.join(resources, 'app.asar'));
  assert.doesNotThrow(() => verifyPackagedCompliance(resources));
  const lgpl = path.join(resources, 'ThirdPartyLicenses/LGPL-3.0.txt');
  fs.writeFileSync(lgpl, 'Incorrect nonempty license text');
  assert.throws(() => verifyPackagedCompliance(resources), /packaged license differs from source/);
  fs.copyFileSync(path.join(ROOT, 'ublock/licenses/LGPL-3.0.txt'), lgpl);

  fs.writeFileSync(path.join(resources, 'runtime-sbom.cdx.json'), '{}');
  assert.throws(() => verifyPackagedCompliance(resources), /packaged runtime SBOM is stale/);
});

test('ordinary packaging records only distributed components when uBO is excluded', async (t) => {
  const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-excluded-ubo-compliance-'));
  t.after(() => fs.rmSync(appOutDir, { recursive: true, force: true }));
  const context = { electronPlatformName: 'win32', appOutDir, packager: { appInfo: { productFilename: 'Blanc' }, info: { metadata: { blancUblockBundled: false } } } };
  fs.writeFileSync(path.join(appOutDir, 'LICENSE.electron.txt'), 'Electron MIT fixture');
  fs.writeFileSync(path.join(appOutDir, 'LICENSES.chromium.html'), 'Chromium fixture');
  await packageCompliance(context);
  const resources = resourcesDirectory(context);
  const payload = path.join(appOutDir, 'fixture-source');
  fs.mkdirSync(payload);
  fs.writeFileSync(path.join(payload, 'package.json'), JSON.stringify({ blancUblockBundled: false }));
  await require('@electron/asar').createPackage(payload, path.join(resources, 'app.asar'));
  const sbom = JSON.parse(fs.readFileSync(path.join(resources, 'runtime-sbom.cdx.json')));
  assert(!sbom.components.some(item => /uBlock Origin/.test(item.name)));
  assert(!fs.existsSync(path.join(resources, 'ThirdPartyLicenses/LICENSE.txt')));
  assert(!fs.existsSync(path.join(resources, 'ThirdPartyLicenses/LGPL-3.0.txt')));
  assert.doesNotThrow(() => verifyPackagedCompliance(resources));
});


test("Blanc Player's SBOM names Player and its own version, and changes nothing else", () => {
  const blanc = JSON.parse(createComplianceArtifacts().files['compliance/runtime-sbom.cdx.json']);
  const player = JSON.parse(createComplianceArtifacts({
    application: { name: 'blanc-player', productName: 'Blanc Player', version: '1.0.0' },
  }).files['compliance/runtime-sbom.cdx.json']);
  assert.equal(player.metadata.component.name, 'Blanc Player');
  assert.equal(player.metadata.component.version, '1.0.0');
  assert.equal(player.metadata.component['bom-ref'], 'application:runtime:blanc-player@1.0.0');
  assert.deepEqual(player.components, blanc.components);
});
