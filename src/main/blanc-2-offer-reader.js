'use strict';

// Reads the file that says whether Blanc 2 is offered (blanc-2-offer.js), from
// a session of its own: no cookies, nothing kept, nothing about the person.

const MAX_BYTES = 16 * 1024;
const TIMEOUT_MS = 15 * 1000;

/** Resolves to the file's text, or null when there is none; rejects otherwise. */
function createOfferReader({ url, getSession, timeoutMs = TIMEOUT_MS }) {
  return async function readOffer() {
    const response = await getSession().fetch(url, {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404) return null;
    if (response.status !== 200) throw new Error(`the Blanc 2 offer answered ${response.status}`);
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (bytes > MAX_BYTES) throw new Error('the Blanc 2 offer is too long');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  };
}

module.exports = { createOfferReader };
