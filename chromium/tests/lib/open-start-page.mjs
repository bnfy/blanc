// Exercise the packaged page via the Island, including on beta and release
// builds that omit the native test driver. The fixture owns a throwaway profile.
import {waitFor} from './cdp.mjs';

export async function openStartPage(fixture, {firstRun = false} = {}) {
  const previous = new Set((await fixture.targets()).map(target => target.id));
  await fixture.host.eval("window.BlancPrototypeHost.api.createTab('chrome://newtab/')");
  const target = await waitFor(async () => (await fixture.targets()).find(t =>
    t.type === 'page' && /newtab/.test(t.url) && !previous.has(t.id)), Boolean, 'new Start Page');
  const page = await fixture.connectTarget(target);
  await waitFor(() => page.eval("document.body.classList.contains('layout-ready')"), Boolean, 'Start Page layout');
  if (firstRun) {
    await waitFor(() => page.eval("!!document.getElementById('obSkip')?.offsetWidth"), Boolean, 'first-run setup');
    await page.eval("document.getElementById('obSkip').click()");
    await waitFor(() => page.eval("document.getElementById('onboardDialog').hidden"), Boolean, 'setup dismissed');
  }
  return page;
}
