// Chromium lints its WebUI stylesheets while it builds, so a patch that
// restates a selector or uses double quotes passes check-patches and stops
// every build at a lint_css step (2026-12-26: patches 0117 and 0168). This
// finds those two mistakes in the patched stylesheets without a build. It is
// not Chromium's whole lint: only a build runs that, and the TypeScript one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = process.env.BLANC_STYLE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The folders whose stylesheets a build lints; error pages' are not.
const LINTED = /^(?:chrome\/browser|ui\/webui)\/resources\/.+\.css$/;

// Selectors a block already used, and strings in double quotes.
function styleProblems(source) {
  const css = source.replace(/\/\*[^]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
      // Chromium's preprocessor tags hold rules of their own.
      .replace(/<if\s+expr=(?:"[^"]*"|'[^']*')\s*>/g, (tag) => '@if{' + tag.replace(/[^\n]/g, ''))
      .replace(/<\/if>/g, '}');
  const problems = [], blocks = [new Map()];
  let line = 1, text = '', start = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '\n') line++;
    if (c === '"' || c === "'") {
      if (c === '"') problems.push({line, problem: 'double quotes'});
      const from = i;
      while (++i < css.length && css[i] !== c && css[i] !== '\n') if (css[i] === '\\') i++;
      text += css.slice(from, i + 1);
      continue;
    }
    if (c === '{') {
      const selector = text.trim().replace(/\s+/g, ' ').split(/,(?![^(]*\))/).map((part) => part.trim()).sort().join(', ');
      if (selector && !selector.startsWith('@')) {
        const seen = blocks.at(-1);
        if (seen.has(selector)) problems.push({line: start, problem: `repeats ${selector}, first used at line ${seen.get(selector)}`, selector});
        else seen.set(selector, start);
      }
      blocks.push(new Map());
      text = '';
    } else if (c === '}') {
      if (blocks.length > 1) blocks.pop();
      text = '';
    } else if (c === ';') {
      text = '';
    } else {
      if (!text.trim() && c.trim()) start = line;
      text += c;
    }
  }
  return problems;
}
// What `patched` adds to Chromium's own file, which may have its own.
function added(pristine, patched) {
  const key = ({problem, selector}) => selector ?? problem, left = new Map();
  for (const p of styleProblems(pristine)) left.set(key(p), (left.get(key(p)) ?? 0) + 1);
  return styleProblems(patched).filter((p) => {
    const n = left.get(key(p)) ?? 0;
    left.set(key(p), n - 1);
    return n <= 0;
  });
}

test('the check finds a repeated selector and double quotes, and nothing else', () => {
  const found = (css) => styleProblems(css).map(({line, problem}) => `${line}: ${problem}`);
  assert.deepEqual(found('.a {\n  color: red;\n}\n\n.a {\n  gap: 1px;\n}\n'), ['5: repeats .a, first used at line 1']);
  assert.deepEqual(found('.a,\n.b { gap: 0 }\n.b, .a { gap: 0 }'), ['3: repeats .a, .b, first used at line 1']);
  assert.deepEqual(found('.a {\n  font-family: "Inter";\n}'), ['2: double quotes']);
  assert.deepEqual(found('.p {\n  .a { gap: 0 }\n  .a { gap: 0 }\n}'), ['3: repeats .a, first used at line 2']);
  assert.deepEqual(found('.a { gap: 0 }\n/* .a { "x" } */\n@media (width > 1px) { .a { gap: 1px } }\n.p { .a { gap: 0 } }\n'
      + ".a::before { content: '{'; }\n.a:is(.b, .c) { gap: 0 }\n<if expr=\"is_macosx\">\n.a { gap: 2px }\n</if>\n"), []);
});

test('the patched WebUI stylesheets add nothing Chromium\'s stylelint refuses', (t) => {
  const lane = JSON.parse(fs.readFileSync(path.join(root, 'lanes/desktop.json'), 'utf8'));
  const patches = lane.patches.map((file) => path.join(root, file))
      .map((file) => ({file, sheets: [...fs.readFileSync(file, 'utf8').matchAll(/^\+\+\+ b\/(\S+)/gm)].map((m) => m[1]).filter((f) => LINTED.test(f))}))
      .filter(({sheets}) => sheets.length);
  const sheets = [...new Set(patches.flatMap((patch) => patch.sheets))].sort();
  assert.ok(sheets.length > 20, 'the lane patches WebUI stylesheets');
  const tree = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-webui-style-'));
  t.after(() => fs.rmSync(tree, {recursive: true, force: true}));
  const pristine = (file) => {
    const from = path.join(root, lane.upstreamDir, file);
    return fs.existsSync(from) ? fs.readFileSync(from, 'utf8') : null; // a patch may add a sheet
  };
  for (const file of sheets) {
    const source = pristine(file);
    if (source === null) continue;
    fs.mkdirSync(path.dirname(path.join(tree, file)), {recursive: true});
    fs.writeFileSync(path.join(tree, file), source);
  }
  for (const patch of patches)
    execFileSync('git', ['apply', ...patch.sheets.map((file) => '--include=' + file), patch.file], {cwd: tree});
  const problems = sheets.flatMap((file) => added(pristine(file) ?? '', fs.readFileSync(path.join(tree, file), 'utf8'))
      .map(({line, problem}) => `${file}:${line} ${problem}`));
  assert.deepEqual(problems, [], 'Fold a new rule into the one Chromium already has, and use single quotes.');
});
