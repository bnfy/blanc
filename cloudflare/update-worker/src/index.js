// Blanc's update server for Windows. Blanc Beta's release comes from
// release.json, which the Windows release stages write (W3 Task D1), and
// Blanc's from stable.json (chromium/release/windows-stable-channel.mjs); with
// no release there, each offers nothing.
import {makeWorker} from './worker.js';
import {CUP_PUBLIC_SPKI_HEX} from './cup-public-key.js';
import release from './release.json';
import stable from './stable.json';
import logoLight from '../assets/logo_light.bmp';
import logoDark from '../assets/logo_dark.bmp';

export default makeWorker({publicSpkiHex: CUP_PUBLIC_SPKI_HEX, release, stable, icons: {light: logoLight, dark: logoDark}});
