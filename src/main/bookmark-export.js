'use strict';

// Favorites written as the Netscape bookmark HTML file every major browser
// imports. The reverse of bookmark-import.js. Pure: no Electron.

const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  // A line break inside a name would split the entry for line-based readers.
  .replace(/[\r\n]+/g, ' ');

/** `tree` is bookmarks.getTree(): folders and favorites in the order the
 * Favorites page shows them. Every favorite is written, whatever its
 * address, and so are empty folders. Icons are left out: browsers fetch
 * their own. Answers { html, count }. */
function buildNetscapeBookmarks(tree) {
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];
  let count = 0;
  const walk = (node, depth) => {
    const indent = '    '.repeat(depth);
    for (const child of node.children) {
      if (child.kind === 'folder') {
        lines.push(`${indent}<DT><H3>${escapeHtml(child.folder.name)}</H3>`, `${indent}<DL><p>`);
        walk(child.folder, depth + 1);
        lines.push(`${indent}</DL><p>`);
      } else {
        const { url, title, addedAt } = child.item;
        const added = Number.isFinite(addedAt) && addedAt >= 1000 ? ` ADD_DATE="${Math.floor(addedAt / 1000)}"` : '';
        lines.push(`${indent}<DT><A HREF="${escapeHtml(url)}"${added}>${escapeHtml(title || url)}</A>`);
        count += 1;
      }
    }
  };
  walk(tree, 1);
  lines.push('</DL><p>', '');
  return { html: lines.join('\n'), count };
}

module.exports = { buildNetscapeBookmarks };
