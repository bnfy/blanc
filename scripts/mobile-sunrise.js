'use strict';

const fs = require('node:fs');

// Use the same paint layer as the desktop Ink stack. Each platform supplies
// the tile, mask and lighting. The SVG already includes the optical inset.
const svg = fs.readFileSync(require.resolve('../chromium/blanc/branding/ink.svg'), 'utf8');
const mark = svg.replace(/<g id="tile">.*?<\/g>/, '');
if (mark === svg || !mark.includes('url(#paint)')) throw new Error('Expected the Sunrise 2 paint and tile layers');

module.exports = { sunriseMark: Buffer.from(mark), sunriseBackground: '#FFFFFF' };
