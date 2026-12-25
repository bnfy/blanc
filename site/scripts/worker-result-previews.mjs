import { fileURLToPath } from 'node:url';

const workerDir = new URL('../../cloudflare/newsletter-worker/src/', import.meta.url);

// Dev-only previews use the real renderers. No Worker requests, tokens or KV.
export default function workerResultPreviews() {
  return {
    name: 'worker-result-previews',
    hooks: {
      'astro:server:setup': ({ server }) => {
        const load = file => server.ssrLoadModule('/@fs/' + fileURLToPath(new URL(file, workerDir)));
        server.middlewares.use(async (req, res, next) => {
          if (!['GET', 'HEAD'].includes(req.method)) return next();
          const newsletter = req.url?.match(/^\/newsletter\/(confirmed|unsubscribed|expired|inactive)\/?$/);
          const application = req.url?.match(/^\/ambassadors\/(received|invalid|unreadable|autofill|limited|unavailable|unsent)\/?$/);
          if (!newsletter && !application) return next();
          try {
            const response = application
              ? await (await load('ambassador-page.js')).ambassadorResult(application[1], { localPreview: true })
              : await (await load('newsletter-page.js')).newsletterPage(newsletter[1], true);
            res.writeHead(response.status, Object.fromEntries(response.headers));
            res.end(req.method === 'HEAD' ? undefined : await response.text());
          } catch (error) {
            next(error);
          }
        });
      },
    },
  };
}
