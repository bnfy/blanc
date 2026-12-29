import browserIcons from './scripts/browser-icons.mjs';
import { defineConfig } from 'astro/config';
import workerResultPreviews from './scripts/worker-result-previews.mjs';
import mailDevelopmentRoutes from './scripts/mail-preview.mjs';
import searchIndex from './scripts/search-index.mjs';
import { fileURLToPath } from 'node:url';
import { SITE_ORIGIN } from './src/lib/site-origin.mjs';
import { DL_TARGETS } from '../cloudflare/ping-worker/src/dl.js';

// Cloudflare routes /dl/* to blanc-ping before the static site in production.
// Forward only known installer paths in dev and preview, without local query data.
const downloadRedirects = {
  '/dl/': {
    bypass(req, res) {
      const path = req.url.split('?')[0];
      if (req.method !== 'GET' || !DL_TARGETS.has(path.slice('/dl/'.length))) return false;
      res.writeHead(302, { Location: SITE_ORIGIN + path, 'Cache-Control': 'no-store' });
      res.end();
      return path; // Response complete. Never proxy local headers or cookies.
    },
  },
};

export default defineConfig({
  site: SITE_ORIGIN,
  output: 'static',
  devToolbar: { enabled: false },
  integrations: [browserIcons(), mailDevelopmentRoutes(), workerResultPreviews(), searchIndex(), {
    name: 'isolated-vite-cache',
    hooks: {
      'astro:config:setup': ({ command, updateConfig }) => {
        // A build beside a running preview must not replace its optimized
        // dependencies: lazy imports otherwise fail with Outdated Optimize Dep.
        updateConfig({ vite: { cacheDir: fileURLToPath(new URL(`./node_modules/.vite-${command}/`, import.meta.url)) } });
      },
    },
  }],
  // Astro 7 changes the default to 'jsx' (JSX-rule whitespace stripping),
  // which glues inline elements together — "in our repository" rendered as
  // "inour repository", and the Intel download card's accessible name lost
  // its separators. `true` is today's Astro 5 default, declared explicitly so
  // the 7.x upgrade keeps the collapse-to-single-space compressor.
  compressHTML: true,
  // 'file' reproduces the pre-Astro deployed layout exactly: about.html,
  // features/island.html, ... — the URL contract with search engines.
  build: {
    format: 'file',
    // Explicit asset contract: styles and scripts are always external hashed
    // files, never inlined (site.js is 4023 bytes, under Vite's 4096 default).
    inlineStylesheets: 'never',
  },
  vite: {
    preview: { proxy: downloadRedirects },
    build: {
      assetsInlineLimit: 0,
      // Astro builds for 'esnext', which leaves Lightning CSS minifying with
      // no browser targets. It then folds `animation-timeline` into the
      // `animation` shorthand as the newest spec allows, but no browser
      // accepts that yet, so every scroll-driven animation was dropped in the
      // build (test/site/scroll-motion.test.mjs). These are Vite's own
      // 'baseline-widely-available' targets.
      cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    },
    // Dev server: index.astro imports the ROOT package.json (JSON-LD
    // softwareVersion), which sits outside this Vite root.
    server: { proxy: downloadRedirects, fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] } },
  },
});
