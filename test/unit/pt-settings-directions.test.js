// Blanc's Settings page is titled "Configurações" on the computer and the iPhone alike, so Portuguese
// directions to it say so. "Ajustes" is Apple's own app (Ajustes do iOS, Ajustes do Sistema).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../../copy/messages/pt-BR.json');

test('Portuguese directions name Blanc’s Settings and Sync pages by their titles', () => {
  const text = (key) => (catalog.messages ?? catalog)[key].message;
  assert.equal(text('settings.page.title'), 'Configurações');
  assert.equal(text('footer.settings'), 'Configurações');
  assert.equal(text('settings.nav.sync'), 'Sincronização');
  const wrong = Object.entries(catalog.messages ?? catalog)
    .filter(([, entry]) => /Ajustes →|→ Sync\b/.test(entry?.message ?? ''))
    .map(([key]) => key);
  assert.deepEqual(wrong, []);
});
