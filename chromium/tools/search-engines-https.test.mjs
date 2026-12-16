// V12 as amended (owner, 2026-11-29): Chromium's search engine settings may
// not make or keep an engine that sends searches over the internet
// unencrypted, as shipping Blanc refuses (search-engine-template.js, F5-10).
// Plain http:// stays allowed to this computer or the home network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const PATCH = 'patches/0123-blanc-search-engines-https.patch';
const patch = read(PATCH);
// The lines a file's hunks add, by file.
function added(file) {
  const start = patch.indexOf(`+++ b/${file}\n`);
  assert.ok(start >= 0, `${PATCH} patches ${file}`);
  const end = patch.indexOf('\ndiff --git ', start);
  return patch.slice(start, end < 0 ? undefined : end).split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
}

test('the desktop lane applies the patch, after the #1808 one', () => {
  const lane = JSON.parse(read('lanes/desktop.json'));
  const at = lane.patches.indexOf(PATCH);
  assert.ok(at > 0, 'listed');
  assert.equal(lane.patches[at - 1], 'patches/0122-blanc-island-click-through.patch');
  const manifest = JSON.parse(read('upstream/manifest.json'));
  for (const file of ['chrome/browser/ui/search_engines/BUILD.gn', 'chrome/browser/ui/search_engines/edit_search_engine_controller.cc',
    'chrome/browser/ui/search_engines/keyword_editor_controller.cc']) assert.ok(manifest.files[file], `${file} is pinned`);
  assert.equal(Object.keys(manifest.files).length, lane.fileCount);
});

test('the Add and Edit dialog refuses an address that searches unencrypted', () => {
  const lines = added('chrome/browser/ui/search_engines/edit_search_engine_controller.cc');
  assert.match(lines, /#include "blanc\/browser\/ui\/modules\/custom_template.h"/);
  // Chromium's own checks still run first, and the rule judges the fixed-up
  // address (a bare host gains http://), expanded as a search would be.
  assert.match(lines, /if \(!IsSearchEngineURLValidToUse\(url_input, service, template_url_\)\)/);
  assert.match(lines, /GetFixedUpSearchEngineUrl\(url_input, service->search_terms_data\(\)\)/);
  assert.match(lines, /blanc::custom_search::SendsSearchesSecurely\(\s*GURL\(candidate\.url_ref\(\)\.ReplaceSearchTerms\(/);
});

test('Make default is neither offered nor carried out for such an engine', () => {
  const lines = added('chrome/browser/ui/search_engines/keyword_editor_controller.cc');
  assert.match(lines, /return template_url_service_->CanMakeDefault\(url\) &&\s*BlancSendsSearchesSecurely\(url,/);
  // The request path (HandleSetDefaultSearchEngine → MakeDefaultTemplateURL)
  // refuses too, so a forged WebUI message can't get around the button.
  assert.match(lines, /if \(!BlancSendsSearchesSecurely\(template_url,\s*template_url_service_->search_terms_data\(\)\)\) \{\s*return;/);
  // Expanded first: Google's address is {google:baseURL}… until replaced.
  assert.match(lines, /url->url_ref\(\)\.ReplaceSearchTerms\(\s*TemplateURLRef::SearchTermsArgs\(u"blanc"\), data, nullptr\)/);
  assert.match(added('chrome/browser/ui/search_engines/BUILD.gn'), /"\/\/blanc\/browser\/sync:search_validation",/);
});

test('one rule, shipping\'s: https://, or http:// only to a local host', () => {
  const header = read('blanc/browser/ui/modules/custom_template.h');
  assert.match(header, /^class GURL;$/m, 'forward-declared: fork headers can\'t include url/ under C++ modules');
  assert.match(header, /bool SendsSearchesSecurely\(const GURL& url\);/);
  const source = read('blanc/browser/ui/modules/custom_template.cc');
  assert.match(source, /bool SendsSearchesSecurely\(const GURL& url\) \{\s*return url\.is_valid\(\) &&\s*\(url\.SchemeIs\("https"\) \|\| \(url\.SchemeIs\("http"\) && LocalHost\(url\)\)\);/);
  // The custom-address validator Sync and the Island use is the same rule.
  assert.match(source, /!SendsSearchesSecurely\(url\)\) return std::nullopt;/);
  const shipping = fs.readFileSync(path.join(ROOT, '..', 'src/main/search-engine-template.js'), 'utf8');
  assert.match(shipping, /url\.protocol === 'http:' && isLocalNetworkHost\(url\.hostname\)/);
});

test('the suite adapter answers a refused address with the engine still selected', () => {
  const adapter = read('tests/adapters/commands.mjs');
  assert.match(adapter, /url\.invalid\?'refused'/);
  assert.match(adapter, /if\(state==='refused'\)\{d\.find\('#cancel',root\)\.click\(\);return \{value:false,refused:true\};\}/);
  assert.match(adapter, /if\(result\.refused\)return w\.call\('searchEngine'\);/);
});
