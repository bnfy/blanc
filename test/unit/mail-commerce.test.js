const assert = require('node:assert/strict');
const { test } = require('node:test');

test('Mail and Bundle checkout selects one production plan and stays closed', async () => {
  const commerce = await import('../../site/src/data/mail-commerce.mjs');
  const expected = {
    'mail-monthly': 'b39dbdde-a607-4b94-bbba-f20c5acd6439',
    'mail-annual': '72c489be-30a0-4dee-9a02-2a482458f17b',
    'mail-address-annual': '77d31f96-aa36-4012-a2d9-7a1587fbf532',
    'suite-monthly': 'bb3a14c5-7fab-4f64-a7b2-718aafec9966',
    'suite-annual': '28957184-d99d-4954-bdb6-56397a606816',
  };
  for (const [plan, id] of Object.entries(expected)) {
    assert.deepEqual(commerce.checkoutRequestFor(plan), {
      products: [id], return_url: 'https://blanc.day/mail#pricing',
    });
    assert.equal(commerce.checkoutHrefFor(plan), null);
  }
  assert.throws(() => commerce.checkoutRequestFor('toString'), RangeError);
  assert.throws(() => commerce.checkoutHrefFor('patron-monthly'), RangeError);
  assert.equal(commerce.purchaseTestingPassed, false);
  assert.equal(commerce.keyContinuityTestingPassed, false);
  assert.equal(commerce.checkoutEnabled, false);
  assert.equal(commerce.noddingOffBenefitId, '972583d1-c22d-415d-bd69-494ed63c5220');
  assert.deepEqual(commerce.productFor('suite-monthly').benefits, [
    'ed1cce8c-d87e-4d27-b9d7-d30bda2de402', commerce.mailBenefitId, commerce.noddingOffBenefitId,
  ]);
  assert.deepEqual(commerce.productFor('suite-annual').benefits, [
    'ed1cce8c-d87e-4d27-b9d7-d30bda2de402', commerce.mailBenefitId, commerce.noddingOffBenefitId,
  ]);
  // Nodding Off is only in Bundle, never in a Mail-only plan.
  assert.ok(!commerce.productFor('mail-monthly').benefits.includes(commerce.noddingOffBenefitId));
  assert.ok(!commerce.productFor('mail-annual').benefits.includes(commerce.noddingOffBenefitId));
  assert.deepEqual(commerce.productFor('mail-address-annual').benefits, [commerce.mailBenefitId]);
  assert.equal(commerce.priceFor('mail-annual'), '$39.99');
  assert.equal(commerce.priceFor('mail-address-annual'), '$49.99');
  // The address adds $10 a year to Blancmail Annual; the page says so from these amounts.
  assert.equal(commerce.productFor('mail-address-annual').amount - commerce.productFor('mail-annual').amount, 1000);
  assert.equal(commerce.priceFor('suite-monthly'), '$7.99');
  assert.equal(commerce.priceFor('suite-annual'), '$79.99');
});
