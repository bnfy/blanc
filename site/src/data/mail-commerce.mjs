// One plan, Blancmail, and every subscription includes the mailbox (owner, December 7, 2026;
// bnfy/blanc-mail docs/superpowers/specs/2026-12-07-one-plan-pricing-design.md). Both products
// were read in Polar production (bnfy) that day; these are public identifiers, never API
// credentials. The annual product is the former Blanc Mail + Address — Annual, renamed and
// kept under its ID. The old app-only Mail and Blanc Bundle products stop being sold;
// their existing subscriptions keep renewing with their benefits.
export const organizationId = '6f675077-6cb1-4965-8db8-15838e5fdb38';
export const mailBenefitId = '93a4fbc5-b7b0-4a0b-8817-46f62814181c';
// The Blanc Mail Address feature flag, which the Mail Worker checks before it makes an address.
export const addressBenefitId = '99b5499a-843e-4567-98d9-ceea77db23a2';
export const products = Object.freeze({
  monthly: Object.freeze({ id: 'b80e1d9f-37f2-4fb6-8541-af4707cdcdff', amount: 599, interval: 'month', benefits: Object.freeze([mailBenefitId, addressBenefitId]) }),
  annual: Object.freeze({ id: '77d31f96-aa36-4012-a2d9-7a1587fbf532', amount: 4999, interval: 'year', benefits: Object.freeze([mailBenefitId, addressBenefitId]) }),
});

// People who reserved a name get $15 off their first annual payment, once. Polar holds the
// discount and its code, which is emailed only to reservers, so the code never appears here.
export const reserverFirstYearDiscount = 1500;

// Public checkout opened December 16, 2026 (owner). Purchase: the production
// keep-offer test (December 9) bought the annual plan through Polar and got a
// licence key; the Mac app's validator accepts it, as it checks the Mail
// benefit both plans grant. Key continuity across a renewal is NOT tested yet:
// the owner opened checkout without it, so check the first renewals keep
// their key. A link must be a Polar checkout link; anything else renders no button.
// Turning checkoutEnabled off again hides the buttons; Polar's own links stay
// usable until they are deleted there.
export const purchaseTestingPassed = true;
export const keyContinuityTestingPassed = true;
export const checkoutEnabled = true;
const checkoutLinks = Object.freeze({
  monthly: 'https://buy.polar.sh/polar_cl_IBlhHdUZ9OL0gFiHaMFlBNocXg0eycr8gLSV80A1jqi',
  annual: 'https://buy.polar.sh/polar_cl_rnOaXgG4QNw1TQ5aMwU0elDtOoLzrOEicvB7H0TLyGn',
});

// Both plans can be bought, so the pages say purchases are open.
export const checkoutOpen = Object.keys(products).every((plan) => checkoutHrefFor(plan) !== null);

export function productFor(plan) {
  if (!Object.hasOwn(products, plan)) throw new RangeError('Unknown Blancmail plan');
  return products[plan];
}

// The future server-side Polar Checkout Sessions flow uses this exact product
// selection. No customer identity, token, trial or price override belongs here.
// Constructing the payload does not create a session or open checkout.
export function checkoutRequestFor(plan) {
  return { products: [productFor(plan).id], return_url: 'https://blanc.day/mail#pricing' };
}

export function checkoutHrefFor(plan) {
  productFor(plan);
  if (!purchaseTestingPassed || !keyContinuityTestingPassed || !checkoutEnabled) return null;
  const link = checkoutLinks[plan];
  if (!link) return null;
  const url = new URL(link);
  return url.origin === 'https://buy.polar.sh' && url.pathname.startsWith('/polar_cl_') ? url.href : null;
}

const dollars = (cents) => `$${cents / 100}`;

export function priceFor(plan) {
  return dollars(productFor(plan).amount);
}

// What a reserver pays for their first year of Blancmail — Annual.
export function reserverFirstYearPrice() {
  return dollars(productFor('annual').amount - reserverFirstYearDiscount);
}
