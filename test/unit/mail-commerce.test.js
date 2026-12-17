const assert = require('node:assert/strict');
const { test } = require('node:test');

test('Blancmail checkout selects one production plan and is open', async () => {
  const commerce = await import('../../site/src/data/mail-commerce.mjs');
  const expected = {
    monthly: 'b80e1d9f-37f2-4fb6-8541-af4707cdcdff',
    annual: '77d31f96-aa36-4012-a2d9-7a1587fbf532',
  };
  assert.deepEqual(Object.keys(commerce.products), Object.keys(expected));
  for (const [plan, id] of Object.entries(expected)) {
    assert.deepEqual(commerce.checkoutRequestFor(plan), {
      products: [id], return_url: 'https://blanc.day/mail#pricing',
    });
    // Public checkout is open (owner, December 16, 2026): each plan links to a Polar checkout link.
    assert.match(commerce.checkoutHrefFor(plan), /^https:\/\/buy\.polar\.sh\/polar_cl_[A-Za-z0-9]+$/);
    // Every plan includes the mailbox: the Mail Worker makes an address only for the Address benefit.
    assert.deepEqual(commerce.productFor(plan).benefits, [commerce.mailBenefitId, commerce.addressBenefitId]);
  }
  for (const retired of ['mail-monthly', 'mail-annual', 'mail-address-annual', 'suite-monthly', 'suite-annual', 'toString']) {
    assert.throws(() => commerce.checkoutRequestFor(retired), RangeError);
  }
  assert.throws(() => commerce.checkoutHrefFor('patron-monthly'), RangeError);
  assert.equal(commerce.purchaseTestingPassed, true);
  assert.equal(commerce.keyContinuityTestingPassed, true);
  assert.equal(commerce.checkoutEnabled, true);
  assert.equal(commerce.checkoutOpen, true);
  assert.equal(commerce.addressBenefitId, '99b5499a-843e-4567-98d9-ceea77db23a2');
  assert.equal(commerce.priceFor('monthly'), '$5.99');
  assert.equal(commerce.priceFor('annual'), '$49.99');
  assert.equal(commerce.productFor('monthly').interval, 'month');
  assert.equal(commerce.productFor('annual').interval, 'year');
  // Reservers pay $34.99 for their first year; the code itself lives only in Polar and their email.
  assert.equal(commerce.reserverFirstYearPrice(), '$34.99');
});
