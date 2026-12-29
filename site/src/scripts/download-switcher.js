// Both desktop editions share the same native platform radio group. Only the
// initial selection and inbound links need JavaScript. Nothing is persisted.
export function detectSystem(userAgent, maxTouchPoints = 0) {
  if (/Windows/i.test(userAgent)) return 'win';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'iphone';
  if (/Android/i.test(userAgent)) return 'android';
  if (/Mac OS X|Macintosh/i.test(userAgent)) return maxTouchPoints > 1 ? 'iphone' : 'mac';
  if (/Linux/i.test(userAgent)) return 'linux';
  return null;
}

// Landing on a platform from the homepage or Browser menu takes precedence
// over detection, even on a phone. #betas always leads to a desktop build.
const platforms = new Map([
  ['#beta', 'mac'], ['#beta-windows', 'win'], ['#beta-linux', 'linux'],
  ['#download-options', 'mac'], ['#dl-win', 'win'], ['#dl-linux', 'linux'],
  ['#iphone', 'iphone'], ['#android', 'android'],
]);
const legacyLinks = new Map([
  ['#dl-mac-arm64', 'mac'], ['#dl-mac-x64', 'mac'],
  ['#dl-legacy-win', 'win'], ['#dl-legacy-linux', 'linux'],
]);

export function initDownloadSwitcher(view = window) {
  const chooser = view.document.querySelector('[data-download-chooser]');
  if (!chooser) return null;
  const detected = detectSystem(view.navigator.userAgent, view.navigator.maxTouchPoints);
  const desktop = detected === 'win' || detected === 'linux' ? detected : 'mac';
  function selectSystem(fallback) {
    const hash = view.location?.hash;
    const legacy = hash === '#legacy' || legacyLinks.has(hash);
    const system = platforms.get(hash) ?? legacyLinks.get(hash) ??
      (hash === '#betas' || legacy ? desktop : fallback);
    if (!system) return null;
    const radio = chooser.querySelector('input[name="dl-os"][value="' + system + '"]');
    if (radio) radio.checked = true;
    const disclosure = chooser.querySelector('#legacy');
    if (disclosure) disclosure.open = legacy;
    return system;
  }
  view.addEventListener?.('hashchange', () => selectSystem(null));
  return selectSystem(detected);
}
