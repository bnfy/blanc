// Follows one GitHub Actions run to its end and returns its conclusion.
//
// `gh run watch` stops whenever a GitHub API read fails, while the run itself
// goes on: on 2026-11-29 an HTTP 404 or 500 reading a run's jobs stopped three
// release stages whose runs then passed (46313609072, 46318510917,
// 46322591309). So the watch's exit status is never the verdict. The run's own
// status and conclusion are, each read retried; a watch that ends while the
// run is still going is started again.
import {ReleaseCheckError} from './policy.mjs';

export const FOLLOW = {readAttempts: 10, readDelayMs: 15000, maxWatches: 40, rewatchDelayMs: 15000};

// exec(command, args, options) -> {status, stdout}; sleep(ms) blocks.
export function followRun({exec, sleep, run, repo, watchArgs = [], options = FOLLOW}) {
  const id = String(run);
  for (let watches = 1; ; watches++) {
    exec('gh', ['run', 'watch', id, '--repo', repo, ...watchArgs], {interactive: true});
    const view = readRun({exec, sleep, id, repo, options});
    if (view.status === 'completed') return view.conclusion ?? '';
    if (watches >= options.maxWatches) {
      throw new ReleaseCheckError(`run ${id} was still ${view.status} after ${watches} watches; follow it on GitHub before rerunning the stage`);
    }
    console.log(`GitHub stopped the watch of run ${id} while it was ${view.status}; watching it again.`);
    sleep(options.rewatchDelayMs);
  }
}

function readRun({exec, sleep, id, repo, options}) {
  for (let attempt = 1; ; attempt++) {
    const result = exec('gh', ['run', 'view', id, '--repo', repo, '--json', 'status,conclusion']);
    if (result.status === 0) {
      try {
        const view = JSON.parse(result.stdout);
        if (typeof view?.status === 'string' && view.status) return view;
      } catch { /* read again */ }
    }
    if (attempt >= options.readAttempts) throw new ReleaseCheckError(`GitHub did not show run ${id}; follow it on GitHub before rerunning the stage`);
    sleep(options.readDelayMs);
  }
}

export const blockingSleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
