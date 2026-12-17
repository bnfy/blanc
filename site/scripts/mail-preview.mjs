import { readFile } from 'node:fs/promises';

// Pages serves these redirects and a separate Worker in production. In a
// paired checkout the Worker project supplies a self-contained offline form.
export default function mailPreview() {
  return {
    name: 'mail-preview',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') return next();
          const path = req.url?.split('?')[0].replace(/\/$/, '');
          // Mirror the site's fail-closed default when the Cloudflare
          // consent endpoint is absent from the local Astro server.
          if (path === '/measurement-region') {
            res.setHeader('Content-Type', 'application/json');
            return res.end(JSON.stringify({optInRequired: true}));
          }
          if (['/mail/pricing', '/mail/download', '/mail/support'].includes(path)) {
            res.writeHead(302, { Location: '/mail#' + path.split('/').pop() });
            return res.end();
          }
          if (path !== '/mail/beta-survey') return next();
          const source = new URL('../../../Blancmail/docs/beta-survey/preview.html', import.meta.url);
          try {
            const html = await readFile(source, 'utf8');
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(html
              .replace('../../native/MailMVP/Resources/Fonts/Allo.ttf', '/fonts/allo/allo-variable-latin.woff2')
              .replace('format("truetype")', 'format("woff2")')
              .replace('../brand/wordmark/blancmail-wordmark-light-2600.png', '/mail/wordmark/blancmail-wordmark-light.svg')
              .replace('./letter.webp', '/mail/postage/letter.webp'));
          } catch (error) {
            next(error.code === 'ENOENT' ? undefined : error);
          }
        });
      },
    },
  };
}
