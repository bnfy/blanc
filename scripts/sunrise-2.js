'use strict';

// The approved four-stroke Sunrise 2. Keep the optical offset and inset in
// the artwork. Platform masks and glass are applied outside the mark.
const fs = require('node:fs');
const sharp = require('sharp');

const sunriseMark = fs.readFileSync(require.resolve('../assets/sunrise-2.svg'));
const sunriseBackground = '#FFFFFF';
const light = sunriseMark.toString('utf8');
const dark = light.replace('fill="#F04A0A"', 'fill="#FF6E30"');
if (light === dark) throw new Error('Missing Sunrise 2 foreground color');

async function sunrisePackage() {
  const { createIconDocument } = require('./after-pack-app-icons');
  const doc = createIconDocument({
    background: sunriseBackground, darkBackground: '#1D1814',
    layerName: 'Sunrise 2', glass: true, specular: true,
  });
  const layer = doc.groups[0].layers[0];
  delete layer['image-name'];
  layer['image-name-specializations'] = [
    { value: 'sunrise-2.png' },
    { appearance: 'dark', value: 'sunrise-2-dark.png' },
    { appearance: 'tinted', value: 'sunrise-2-dark.png' },
  ];
  const png = (svg) => sharp(svg).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  return { doc, images: {
    'sunrise-2.png': await png(sunriseMark),
    'sunrise-2-dark.png': await png(Buffer.from(dark)),
  } };
}

module.exports = { sunriseMark, sunriseBackground, sunrisePackage };
