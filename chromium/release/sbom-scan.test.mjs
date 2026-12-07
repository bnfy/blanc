import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Mac night 20261206-2341: Chromium 160's tools/licenses/licenses.py reads
// args.exclude_build_tool_deps in _DiscoverMetadatas, which the scan's
// arguments didn't carry. The scan keeps every dependency, as on 159.
test('the scan gives 160 licenses.py every argument it reads and keeps build-tool dependencies', t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sbom-scan-')); t.after(() => fs.rmSync(base, {recursive: true, force: true}));
  fs.mkdirSync(path.join(base, 'tools/licenses'), {recursive: true}); fs.mkdirSync(path.join(base, 'out/BlancBeta'), {recursive: true});
  fs.writeFileSync(path.join(base, 'out/BlancBeta/args.gn'), 'fixture');
  fs.writeFileSync(path.join(base, 'tools/licenses/licenses.py'), [
    'OPTIONAL_FIELDS = []', 'class LicenseError(Exception): pass', 'def ParseDir(*args, **kwargs): pass',
    'def _DiscoverMetadatas(args):',
    '    for name in ("gn_target", "gn_out_dir", "scan_root", "exclude_dirs", "extra_third_party_dirs", "extra_allowed_dirs", "exclude_build_tool_deps", "enable_warnings", "shipped_only"):',
    '        getattr(args, name)',
    '    assert args.exclude_build_tool_deps is False, "the scan must not drop build-tool dependencies"',
    '    return [], False', ''].join('\n'));
  const out = path.join(base, 'scan.json');
  const result = spawnSync('python3', ['-B', fileURLToPath(new URL('./sbom_scan.py', import.meta.url)), '--src', base, '--out-dir', 'out/BlancBeta', out],
    {encoding: 'utf8', env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(fs.readFileSync(out, 'utf8')).components.length, 0);
});
