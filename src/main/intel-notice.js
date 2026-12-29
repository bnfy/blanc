'use strict';

// Blanc 2 doesn't run on Intel Macs, so this is their last Blanc (owner,
// December 23, 2026; readiness plan gate G3 on chromium/next). They are told
// once per version, and Settings → About goes on saying it. `translated` is an
// Intel build on Apple silicon, which can move to Blanc 2.

function isIntelMac({ platform, arch, translated, flavor }) {
  return flavor === 'blanc' && platform === 'darwin' && arch === 'x64' && !translated;
}

const shouldShow = ({ seen, ...computer }) => !seen && isIntelMac(computer);

async function showIntelNotice({ t, showDialog, openFavorites }) {
  const { response } = await showDialog({
    type: 'info',
    message: t('intel.title'),
    detail: [[t('intel.last'), t('intel.detail')].join(' '), t('intel.favorites')].join('\n\n'),
    buttons: [t('intel.export'), t('dialog.ok')],
    defaultId: 1,
    cancelId: -1, // no Esc: Electron would take Return, and the blue, from OK
  });
  if (response === 0) openFavorites();
}

module.exports = { isIntelMac, shouldShow, showIntelNotice };
