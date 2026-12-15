// The Blanc 2.0 Island's files that the site's replicas draw from, read at
// build time (Vite ?raw). styles is the app's whole stylesheet, its imports
// inlined (fork-island-styles.mjs); messages its English interface strings.
import islandCss from '../../../chromium/blanc/island/styles.css?raw';
import typography from '../../../chromium/blanc/island/pages/typography.css?raw';
import appearance from '../../../chromium/blanc/island/pages/appearance.css?raw';
import palette from '../../../chromium/blanc/island/pages/visual-themes.css?raw';
import prototype from '../../../chromium/blanc/island/prototype.css?raw';
import hairlineMap from '../../../chromium/blanc/hairline-map.json';
import hairlineIcons from '../../../chromium/blanc/hairline/icons.json';
import strings from '../../../chromium/blanc/island/strings.js?raw';
import { forkExtensionsIcon, forkIslandMessages, forkIslandStyles } from './fork-island-styles.mjs';

export const styles = forkIslandStyles({ styles: islandCss, typography, appearance, palette, prototype });
export const extensionsIcon = forkExtensionsIcon({ map: hairlineMap, icons: hairlineIcons });
export const messages = forkIslandMessages(strings);
