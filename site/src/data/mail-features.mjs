// Concise platform availability matrix for the optional on-demand drawer on /mail.
// Separates what ships today (iPhone TestFlight beta & inbox.day webmail) from
// what arrives with the Mac app or paid launch.

export const platformMatrix = [
  { capability: 'Blanc address & 15 GB mailbox', iphone: 'Now (beta)', web: 'Now', mac: 'At launch' },
  { capability: 'Collections & Spaces (synced)', iphone: 'Now (beta)', web: 'Now', mac: 'At launch' },
  { capability: 'Server-side Snooze & Undo Send', iphone: 'Now (beta)', web: 'Now', mac: 'At launch' },
  { capability: 'Stories for newsletters', iphone: 'Now (beta)', web: '—', mac: '—' },
  { capability: 'Blanc image proxy & tracker blocking', iphone: 'Next release', web: 'Now', mac: 'At launch' },
  { capability: 'Custom domain & 10 aliases', iphone: 'At launch', web: 'At launch', mac: 'At launch' },
  { capability: 'Gmail & Proton Mail accounts', iphone: '—', web: '—', mac: 'At launch' },
  { capability: 'Move from Proton (via Bridge)', iphone: '—', web: '—', mac: 'At launch' },
  { capability: 'Rules as sentences & Ghost Mode', iphone: '—', web: 'Ghost syncs', mac: 'At launch' },
];
