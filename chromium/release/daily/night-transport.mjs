// The two steps of a desktop night that cross a network on their own: the
// build server's answer over SSH and a check run's results from GitHub. Both
// failed on passing errors on December 8, 2026 (a dropped connection, a failed
// download), so each is waited out or tried again here, for Windows and Linux.

// A results download that fails is tried again, 30 seconds apart.
export const DOWNLOAD_TRIES = 5;
// A dropped connection is waited out for up to 4 hours, polling each minute.
export const SERVER_POLLS = 240;
const SERVER_LOCK = '~/chromium-desktop/.blanc-checkout.lock';

export const lastJSONLine = text => { try { return JSON.parse(text.trim().split('\n').at(-1)); } catch { return null; } };

// The server phase's answer: its printed line, or, when the connection ended
// without one, the record it leaves beside its evidence (server-result.json).
// The bootstrap holds the checkout lock until after that record is written, so
// once the lock is gone the record is there or never will be. Null if none.
export function serverResult({first, ssh, exec, evidence, polls = SERVER_POLLS}) {
  let built = lastJSONLine(first.stdout);
  for (let poll = 0; !built && first.status !== 0 && poll < polls; poll++) {
    if (poll > 0) exec('sleep', ['60']);
    const seen = ssh(`test -e ${SERVER_LOCK} && echo running; cat ${evidence}/server-result.json 2>/dev/null; true`);
    if (seen.status !== 0) continue;
    built = lastJSONLine(seen.stdout);
    if (!built && !/^running$/m.test(seen.stdout)) break;
  }
  return built;
}

// Downloads a run's results into |dir|, starting clean each try; false if
// every try failed.
export function downloadResults({io, exec, args, dir, tries = DOWNLOAD_TRIES}) {
  for (let attempt = 1; attempt <= tries; attempt++) {
    if (attempt > 1) exec('sleep', ['30']);
    io.remove(dir);
    if (exec('gh', [...args, '--dir', dir]).status === 0) return true;
  }
  return false;
}

// Why a run's results are missing: a run that failed may have stopped before
// saving any (December 9, 2026: apt couldn't reach its mirror), which no
// download fixes, so say that instead of blaming the download.
export const lostResultsReason = conclusion => conclusion === 'success'
  ? 'the results of a check run could not be downloaded'
  : 'a check run failed before it saved its results';
