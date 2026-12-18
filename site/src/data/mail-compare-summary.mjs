// The short comparison on /mail (owner, December 9, 2026: "a simplified
// competitor analysis chart"): Blancmail beside the four services that also
// give you a mailbox, on seven rows. Each cell shortens the matching cell of
// /mail/compare (mail-compare.json, `row`), which carries its first-party
// sources; test/unit/site-mail-compare-data.test.js keeps the two in step.
// Wording is recorded in docs/website-mail-redesign-2026-12-04.md.
export const summaryColumns = ['blancmail', 'proton', 'gmail', 'apple', 'hey'];

export const summaryRows = [
  {
    row: 'price',
    label: 'Price',
    cells: {
      blancmail: '$49.99 a year, 14-day Mac beta trial, free iPhone beta',
      proton: '$47.88 a year',
      gmail: 'Free; your own domain needs Workspace',
      apple: 'From $0.99 a month',
      hey: '$99 a year',
    },
  },
  {
    row: 'ads-outgoing',
    label: 'Ads',
    cells: { blancmail: 'None', proton: 'None', gmail: 'On free Gmail', apple: 'None stated', hey: 'None' },
  },
  {
    row: 'encryption',
    label: 'End-to-end encryption',
    cells: {
      blancmail: 'Between Blanc addresses, and to published keys',
      proton: 'Between Proton users',
      gmail: 'Only on some Workspace plans',
      apple: 'No',
      hey: 'No',
    },
  },
  {
    row: 'encryption',
    label: 'Stored mail locked with your own key',
    cells: {
      blancmail: 'Yes, a key made on your iPhone',
      proton: 'Yes, zero-access storage',
      gmail: 'Only on some Workspace plans',
      apple: 'No, Apple holds the keys',
      hey: 'No, HEY holds the keys',
    },
  },
  {
    row: 'custom-domain',
    label: 'Your own domain',
    cells: { blancmail: '1 included', proton: '1 on Mail Plus', gmail: 'Workspace only', apple: 'Up to 5', hey: 'Separate plan' },
  },
  {
    row: 'aliases',
    label: 'Hide-my-email aliases',
    cells: { blancmail: '10 included', proton: '10 on Mail Plus', gmail: null, apple: 'Included', hey: null },
  },
  {
    row: 'ai',
    label: 'Built-in AI',
    cells: { blancmail: 'None, by choice', proton: 'Scribe, optional', gmail: 'Gemini', apple: 'Apple Intelligence', hey: 'AI agents' },
  },
];

// A null cell is one the service doesn't state (mail-compare.json's notStated).
export const notStatedShort = 'Not stated';
