// Which release of Blanc for Windows (the release channel) one installation is
// offered. Blanc Beta doesn't use this: it offers its one release to everyone.
// The data is stable.json:
//   {appId, releases: [{version, url, size, sha256, run, arguments, rollout}], withdrawn: [version]}
// with releases newest first. chromium/release/windows-stable-channel.mjs
// writes and checks it with the functions below.
import {compareVersions} from './versions.js';

export const PLACES = 100;
const NOT_INSTALLED = '0.0.0.0';

// Each installation has a place from 0 to 99, given at random and sent back by
// the updater as its cohort. A hundred places are shared by everyone, so a
// place identifies no one.
const COHORT = /^place:(\d|[1-9]\d)$/;
export const placeOf = cohort => { const m = COHORT.exec(cohort ?? ''); return m ? Number(m[1]) : null; };
export const cohortOf = place => `place:${place}`;
const ALL_PLACES = Array.from({length: PLACES}, (_, place) => place);
// Draws 0 to 127 until it is a place, so every place is equally likely.
export const randomPlace = (draw = () => crypto.getRandomValues(new Uint8Array(1))[0] & 127) => {
  for (;;) {
    const place = ALL_PLACES[draw()];
    if (place !== undefined) return place;
  }
};

// A place's turn in one release's rollout. For each version this is an exact
// shuffle of the hundred places (multiplying by a number coprime to 100 and
// adding another), so 25% is 25 places and nobody is always first.
export function turnFor(place, version) {
  let h = 2166136261;
  for (const c of version) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  let step = (h >>> 8) % PLACES;
  while (step % 2 === 0 || step % 5 === 0) step = (step + 1) % PLACES;
  // The whole shuffle, then this place's entry in it.
  return ALL_PLACES.map(p => (p * step + h % PLACES) % PLACES)[place];
}

// The newest release this installation may have now, or null. Anyone asking by
// hand, installing for the first time or running a withdrawn version doesn't
// wait for a turn, but a release at 0% is offered to no one.
export function offerFor(app, place, {releases = [], withdrawn = []}) {
  const noWait = app.installsource === 'ondemand' || compareVersions(app.version, NOT_INSTALLED) === 0 ||
    withdrawn.some(version => compareVersions(version, app.version) === 0);
  return releases.find(release => release.rollout > 0 && !withdrawn.includes(release.version) &&
    compareVersions(app.version, release.version) < 0 && (noWait || turnFor(place, release.version) < release.rollout)) ?? null;
}

export function stableAnswer(app, stable, random = randomPlace) {
  const place = placeOf(app.cohort) ?? random();
  return {cohort: cohortOf(place), offer: offerFor(app, place, stable)};
}

export function validateStable(data) {
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const version = value => typeof value === 'string' && /^\d{1,5}(\.\d{1,5}){3}$/.test(value);
  check(/^\{[0-9a-f-]{36}\}$/.test(data?.appId), 'stable.json needs an app id');
  check(Array.isArray(data.releases) && Array.isArray(data.withdrawn) && data.withdrawn.every(version), 'stable.json needs releases and withdrawn versions');
  data.releases.forEach((r, i) => {
    check(version(r.version), 'a release version has four parts');
    check(i === 0 || compareVersions(data.releases[i - 1].version, r.version) > 0, 'releases go from newest to oldest');
    check(/^[0-9a-f]{64}$/.test(r.sha256) && Number.isInteger(r.size) && r.size > 0 && r.url.endsWith(`/update/win/pkg/${r.sha256}.crx3`),
      `the package of ${r.version} is not described`);
    check(r.run === 'mini_installer.exe' && typeof r.arguments === 'string', `the installer of ${r.version} is not named`);
    check(Number.isInteger(r.rollout) && r.rollout >= 0 && r.rollout <= 100, 'a rollout is from 0 to 100');
    check(!data.withdrawn.includes(r.version) || r.rollout === 0, `${r.version} was withdrawn, so its rollout is 0`);
  });
  return data;
}
