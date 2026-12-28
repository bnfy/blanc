import { after, before } from 'node:test';
import { chromium } from 'playwright';

export const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

export async function contextFor(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1268, height: 900 }, reducedMotion: 'reduce', ...options });
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  await context.addInitScript(() => { try { localStorage.setItem('measurement-consent-v2', 'denied'); } catch {} });
  return context;
}

export async function openDemos(page) {
  await page.goto(`${baseURL}/features`);
  await page.locator('#blanc-1 > summary').click();
  await page.locator('.bento-board').scrollIntoViewIfNeeded();
}
