import { fileURLToPath } from 'node:url';

const workerPage = fileURLToPath(new URL('../../cloudflare/newsletter-worker/src/newsletter-page.js', import.meta.url));

// Dev-only previews use the real renderer. No Worker requests, tokens or KV.
export default function newsletterPreview() {
  return {
    name: 'newsletter-preview',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const match = req.url?.match(/^\/newsletter\/(confirmed|unsubscribed|expired|inactive)\/?$/);
          if (!match || !['GET', 'HEAD'].includes(req.method)) return next();
          try {
            const { newsletterPage } = await server.ssrLoadModule('/@fs/' + workerPage);
            const response = await newsletterPage(match[1], true);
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
