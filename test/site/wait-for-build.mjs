// Build and browser jobs start together. GitHub publishes the artifact before
// the workflow finishes. Read only this run, including on PRs from forks.
import { setTimeout as delay } from 'node:timers/promises';

export async function waitForBuild(env, request = fetch, sleep = delay) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID, GH_TOKEN } = env;
  const run = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    const response = await request(run + '/artifacts?name=site-dist', {
      headers: { Authorization: 'Bearer ' + GH_TOKEN },
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) {
      const { artifacts } = await response.json();
      if (artifacts.some(a => a.name === 'site-dist' && !a.expired)) return;
    } else if (response.status < 500) {
      throw new Error('Reading build artifacts failed: ' + response.status);
    }
    await sleep(2500);
  }
  throw new Error('Timed out waiting for site-dist. Check the site build job.');
}

if (import.meta.main) await waitForBuild(process.env);
