// The short comparison (owner, December 9, 2026: "a simplified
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
      proton: 'Free or $47.88 a year for Mail Plus',
      gmail: 'Free for personal use',
      apple: 'Free, iCloud+ from $0.99 a month',
      hey: 'From $99 a year',
    },
  },
  {
    row: 'ads-outgoing',
    label: 'Ads',
    cells: { blancmail: 'None', proton: 'None', gmail: 'On free Gmail', apple: null, hey: 'None' },
  },
  {
    row: 'encryption',
    label: 'End-to-end encryption',
    cells: {
      blancmail: 'Between Blanc addresses and to verified keys',
      proton: 'Between Proton users',
      gmail: 'Client-side encryption on select Workspace plans',
      apple: 'Optional S/MIME in Apple Mail',
      hey: 'No',
    },
  },
  {
    row: 'encryption',
    label: 'Stored mail locked with your own key',
    cells: {
      blancmail: 'Yes, a key made on your device',
      proton: 'Yes, zero-access storage',
      gmail: 'Client-side encryption on select Workspace plans',
      apple: 'No, Apple holds the keys',
      hey: 'HEY manages encryption',
    },
  },
  {
    row: 'custom-domain',
    label: 'Your own domain',
    cells: { blancmail: '1 included', proton: '1 on Mail Plus', gmail: 'Workspace only', apple: 'Up to 5', hey: 'Separate plan' },
  },
  {
    row: 'aliases',
    label: 'Aliases and masked addresses',
    cells: { blancmail: '10 masked aliases', proton: '10 on Free and Mail Plus', gmail: 'Plus addressing', apple: 'Hide My Email with iCloud+', hey: 'Domain aliases only' },
  },
  {
    row: 'ai',
    label: 'AI features',
    cells: { blancmail: 'None, by choice', proton: 'Writing assistant on select plans', gmail: 'Gemini', apple: 'Apple Intelligence', hey: 'Optional AI connections' },
  },
];

// A null cell is one the service doesn't state (mail-compare.json's notStated).
export const notStatedShort = 'Not stated';
