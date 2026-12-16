'use strict';

// How a downloaded update is offered. Blanc asks in a dialog; Blanc Player,
// which has no dialogs over its video, shows Restart to Update under its
// Island instead (spec 2026-11-30-blanc-player-reduced-role). Either way the
// restart runs only while the update is still ready (`canRestart`). Pure.

async function presentUpdateReady({ info, t, notifyReady, showDialog, canRestart, restart }) {
  const restartIfReady = () => {
    if (canRestart()) restart();
  };
  if (typeof notifyReady === 'function') {
    notifyReady({ version: info.version, restart: restartIfReady });
    return 'line';
  }
  const { response } = await showDialog({
    type: 'info',
    buttons: [t('update.ready.restart'), t('update.ready.later')],
    defaultId: 0,
    message: t('update.ready.message', { version: info.version }),
    detail: t('update.ready.detail'),
  });
  if (response === 0) restartIfReady();
  return 'dialog';
}

module.exports = { presentUpdateReady };
