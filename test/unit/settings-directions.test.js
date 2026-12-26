// Directions to Blanc's own Settings name its pages, buttons and switches as the screen does, in every
// language. The computer, the iPhone and Android share these titles. Other apps' settings (iOS, macOS,
// 1Password) have their own names and are left out.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const catalog = (locale) => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, `../../copy/messages/${locale}.json`), 'utf8'));
  return file.messages ?? file;
};
const TITLES = {
  Sync: 'settings.nav.sync', General: 'settings.nav.general',
  'Add another device': 'settings.sync.addAnotherDevice',
};
const en = catalog('en');
const directions = Object.entries(en).map(([key, entry]) => {
  const found = /(?<!iOS |System )Settings((?: → (?:Sync|General|Add another device))+)/.exec(entry?.message ?? '');
  return found && { key, steps: ['settings.page.title', ...found[1].split(' → ').slice(1).map((step) => TITLES[step])] };
}).filter(Boolean);

test('every direction to a page in Blanc’s Settings is covered', () => {
  assert.ok(directions.length >= 7, String(directions.length));
  const arrows = Object.entries(en).filter(([, entry]) => /(?<!iOS |System )Settings →/.test(entry?.message ?? ''))
    .map(([key]) => key).filter((key) => !/1Password|SDK/.test(en[key].message));
  assert.deepEqual(directions.map(({ key }) => key).sort(), arrows.sort());
});

for (const locale of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
  test(`directions to Settings use the titles on screen (${locale})`, () => {
    const messages = catalog(locale), text = (key) => messages[key].message;
    assert.equal(text('footer.settings'), text('settings.page.title'), 'the iPhone and the computer title Settings alike');
    for (const { key, steps } of directions)
      assert.ok(text(key).includes(steps.map(text).join(' → ')), `${key}: ${text(key)}`);
    // The switch a phone sends people to on their computer.
    assert.ok(text('ios.welcome.spacesLater').includes(text('settings.sync.what.spaces')), text('ios.welcome.spacesLater'));
    assert.ok(text('history.archived.empty').includes(text('settings.general.tabArchive.label')), text('history.archived.empty'));
  });
}
