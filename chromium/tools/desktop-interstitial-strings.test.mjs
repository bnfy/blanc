// Patch 0138. Reconstruct the four inputs without a Chromium checkout.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const config = JSON.parse(read('blanc/interstitial-strings.json'));
const patch = 'patches/0138-blanc-interstitial-wording.patch';
const bundles = 'blanc/interstitial_strings';
const deps = config.grd + '.gritdeps';
const security = 'components/security_interstitials_strings.grdp';
const ssl = 'components/ssl_errors_strings.grdp';

// Chromium 160.0.8195.19, across Windows, Mac and Linux. The values are
// locales where grit falls back to English for this particular message.
const desktop = {
  IDS_ABH_PROMPT_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH: ['zu'],
  IDS_ABH_PROMPT_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH: ['zu'],
  IDS_CERT_ERROR_AUTHORITY_INVALID_DETAILS_V2: ['zu'],
  IDS_CLOCK_ERROR_EXPLANATION: ['hi', 'ne'],
  IDS_CONNECTION_HELP_CONNECTION_NOT_PRIVATE_DETAILS: ['cs', 'fi', 'hr', 'mr', 'sk', 'sl', 'sv'],
  IDS_CONNECTION_HELP_MITM_SOFTWARE_DETAILS: ['sk'],
  IDS_CONNECTION_HELP_MITM_SOFTWARE_TITLE: ['cs', 'fi', 'hr', 'sk', 'sl'],
  IDS_HARMFUL_V3_EXPLANATION_PARAGRAPH: ['cs', 'fi', 'zu'],
  IDS_HARMFUL_V3_PRIMARY_PARAGRAPH: ['zu'],
  IDS_HTTPS_ONLY_MODE_FOR_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH: [],
  IDS_HTTPS_ONLY_MODE_WITH_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH: [],
  IDS_KNOWN_INTERCEPTION_BODY2: [],
  IDS_MALWARE_V3_EXPLANATION_PARAGRAPH: ['cs', 'fi', 'zu'],
  IDS_MALWARE_V3_PRIMARY_PARAGRAPH: ['zu'],
  IDS_MITM_SOFTWARE_HEADING: ['bs', 'cs', 'fi', 'hr', 'sk', 'sl', 'uz'],
  IDS_PHISHING_V4_EXPLANATION_PARAGRAPH: ['cs', 'fi', 'zu'],
  IDS_PHISHING_V4_PRIMARY_PARAGRAPH: ['zu'],
  IDS_SAFE_BROWSING_ENHANCED_PROTECTION_MESSAGE: ['bs', 'cs', 'da', 'fi', 'hr', 'sk', 'sl', 'sv', 'uz'],
  IDS_SSL_NONOVERRIDABLE_INVALID: ['cy', 'hi', 'ne'],
  IDS_SSL_NONOVERRIDABLE_MORE: ['hi', 'hr'],
};

// Reviewed carriedWithoutTheName entries. These omit the product altogether.
const reviewed = {
  az: ['IDS_SSL_NONOVERRIDABLE_INVALID'],
  de: ['IDS_SAFE_BROWSING_ENHANCED_PROTECTION_MESSAGE'],
  he: ['IDS_HARMFUL_V3_PRIMARY_PARAGRAPH'],
  ja: ['IDS_ABH_PROMPT_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH', 'IDS_ABH_PROMPT_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH',
    'IDS_HARMFUL_V3_PRIMARY_PARAGRAPH', 'IDS_HTTPS_ONLY_MODE_FOR_TYPICALLY_SECURE_BROWSING_PRIMARY_PARAGRAPH',
    'IDS_HTTPS_ONLY_MODE_WITH_SITE_ENGAGEMENT_PRIMARY_PARAGRAPH', 'IDS_MALWARE_V3_PRIMARY_PARAGRAPH',
    'IDS_PHISHING_V4_PRIMARY_PARAGRAPH'],
  ru: ['IDS_HARMFUL_V3_PRIMARY_PARAGRAPH', 'IDS_KNOWN_INTERCEPTION_BODY2', 'IDS_MALWARE_V3_PRIMARY_PARAGRAPH',
    'IDS_PHISHING_V4_PRIMARY_PARAGRAPH'],
  uz: ['IDS_KNOWN_INTERCEPTION_BODY2'],
  vi: ['IDS_HARMFUL_V3_PRIMARY_PARAGRAPH', 'IDS_MALWARE_V3_PRIMARY_PARAGRAPH', 'IDS_PHISHING_V4_PRIMARY_PARAGRAPH'],
};

function applyPatch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-wording-'));
  try {
    const files = [config.grd, deps, security, ssl];
    assert.deepEqual([...read(patch).matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]).sort(), files.sort());
    fs.mkdirSync(path.join(dir, 'components'));
    for (const file of files) fs.copyFileSync(path.join(root, 'upstream', file), path.join(dir, file));
    execFileSync('git', ['apply', path.join(root, patch)], {cwd: dir});
    return Object.fromEntries(files.map(file => [file, fs.readFileSync(path.join(dir, file), 'utf8')]));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}
const patched = applyPatch();
const messages = new Map();
for (const file of [security, ssl]) {
  for (const [, name, body] of patched[file].matchAll(/<message name="([^"]+)"[^>]*>([\s\S]*?)<\/message>/g)) {
    if (!body.includes('Blanc')) continue;
    assert.ok(!messages.has(name), name + ' has a single Blanc variant');
    messages.set(name, body);
  }
}

test('0138 changes only product names in the reviewed desktop variants', () => {
  assert.ok(JSON.parse(read('lanes/desktop.json')).patches.includes(patch));
  assert.deepEqual(config.files, [security, ssl, 'components/error_page_strings.grdp']);
  assert.deepEqual(config.messages, Object.keys(desktop));
  assert.deepEqual([...messages.keys()].sort(), config.messages);
  assert.deepEqual(Object.keys(config.notChanged), ['IDS_SAFE_BROWSING_HATS_CUSTOM_INVITATION']);
  for (const [name, body] of messages) {
    assert.match(body, /Blanc/, name);
    assert.doesNotMatch(body, /Chrom|Google Blanc/, name);
  }
  // Only the desktop V2 variant has both Chromium branding and the certificate link.
  assert.match(messages.get('IDS_CERT_ERROR_AUTHORITY_INVALID_DETAILS_V2'), /BEGIN_VIEW_CERTIFICATE_LINK/);
  for (const file of [security, ssl]) {
    const restored = patched[file].replace(/<message name="([^"]+)"[^>]*>([\s\S]*?)<\/message>/g, (all, name, body) => {
      if (!body.includes('Blanc')) return all;
      const chromium = /^IDS_(CLOCK_ERROR|SSL_NONOVERRIDABLE|KNOWN_INTERCEPTION|CERT_ERROR)_/.test(name);
      return all.replaceAll('Blanc', chromium ? 'Chromium' : 'Chrome');
    });
    assert.equal(restored, read('upstream/' + file));
  }
});

test('every desktop bundle is listed exactly once for its language and in the sorted dependencies', () => {
  const files = fs.readdirSync(path.join(root, bundles)).map(file => bundles + '/' + file).sort();
  assert.equal(files.length, 81);
  const inputs = patched[deps].split('\n').filter(line => line && !line.startsWith('#'));
  assert.deepEqual(inputs, [...inputs].sort());
  assert.deepEqual(inputs.filter(line => line.startsWith('blanc/')), files);
  const lines = [...patched[config.grd].matchAll(/<file path="\.\.\/(blanc\/[^"]+)" lang="([^"]+)" \/>/g)];
  assert.deepEqual(lines.map(m => m[1]).sort(), files);
  for (const [, file, lang] of lines) {
    assert.equal(file, bundles + '/interstitial_strings_' + lang + '.xtb');
    assert.ok(read(file).includes('<translationbundle lang="' + lang + '">'), lang);
  }
});

// Grit fingerprints the unescaped message with placeholder names, without their examples.
function translationId(body) {
  const text = body.replace(/<ph name="([^"]+)"[^>]*>[\s\S]*?<\/ph>/g, '$1').trim()
    .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&amp;', '&');
  return String(crypto.createHash('md5').update(text).digest().readBigUInt64BE() & 0x7fffffffffffffffn);
}
const placeholders = body => [...body.matchAll(/<ph name="([^"]+)"/g)].map(m => m[1]).sort();

test('translations match the new English, keep Google Safe Browsing and omit only reviewed names', () => {
  const names = new Map([...messages].map(([name, body]) => [translationId(body), name]));
  const unnamed = {};
  for (const file of fs.readdirSync(path.join(root, bundles))) {
    const lang = /^interstitial_strings_(.+)\.xtb$/.exec(file)[1];
    const translated = [];
    for (const [, id, text] of read(bundles + '/' + file).matchAll(/<translation id="(\d+)">([\s\S]*?)<\/translation>/g)) {
      const name = names.get(id);
      assert.ok(name, lang + ' ' + id);
      translated.push(name);
      assert.deepEqual(placeholders(text), placeholders(messages.get(name)), lang + ' ' + name);
      assert.doesNotMatch(text, /Chrom|Хром|хром|क्रोम|クローム|크롬|כרום|كروم|کروم|ক্রোম|โครม|குரோம்|Google Blanc/, lang + ' ' + name);
      assert.equal(text.includes('Google'), messages.get(name).includes('Google Safe Browsing'), lang + ' ' + name);
      if (!text.includes('Blanc')) (unnamed[lang] ??= []).push(name);
    }
    assert.deepEqual(translated.sort(), config.messages.filter(name => !desktop[name].includes(lang)), lang);
    if (unnamed[lang]) unnamed[lang].sort();
  }
  assert.deepEqual(unnamed, reviewed);
});
