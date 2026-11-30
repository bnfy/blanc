'use strict';

// Bananify runs sync, usage counting, and the tab-import relay for official
// Blanc builds. A build published under another product name stops calling
// them on its own, while any server that build runs itself is unaffected.
// This is not a security boundary: anyone can edit it out of a fork, and the
// Workers' own rate limits stay the defense against deliberate misuse.
//
// The product name comes from the packaged package.json, the same value
// Electron uses for app.getName(), so plain `node --test` can load this file.
const { productName } = require('../../package.json');
const { OFFICIAL_APP_NAME, FLAVOR, isPlayer } = require('./flavor');

function isBananifyServiceUrl(url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return true; // unreadable: treat as ours, so the check below fails closed
  }
  // blanc.day is the umbrella domain; blancbrowser.com keeps the tab relay.
  return host === 'blanc.day'
    || host.endsWith('.blanc.day')
    || host === 'blancbrowser.com'
    || host.endsWith('.blancbrowser.com')
    || host.endsWith('.bnfy-441.workers.dev');
}

// Blanc Player calls none of them either, whatever its name (spec: no Sync,
// telemetry, tab relay or What's New in Player).
function bananifyServiceAllowed(url, appName = productName, flavor = FLAVOR) {
  return (appName === OFFICIAL_APP_NAME && !isPlayer(flavor)) || !isBananifyServiceUrl(url);
}

module.exports = { OFFICIAL_APP_NAME, isBananifyServiceUrl, bananifyServiceAllowed };
