// Appended inside the pinned settings module. Extend its existing validation
// and per-key clocks on desktop and Android. No unclocked default in the payload:
// a new runner must not replace a migrated profile's choice on first sync.
if (desktopVisualThemes) {
  SYNCED_KEYS.push('visualTheme');
  const sanitizeShipping = sanitize;
  sanitize = partial => {
    const clean = sanitizeShipping(partial);
    if (desktopVisualThemes.includes(partial.visualTheme)) clean.visualTheme = partial.visualTheme;
    return clean;
  };

  // Give only deliberate local edits a versioned tie breaker. Old peers
  // already transport the opaque token beside the winning revision. A new
  // Champagne choice must be clocked even if the old raw value was identical.
  module.exports.setSettings = partial => {
    if (!desktopVisualThemes.includes(partial.visualTheme)) return setSettings(partial);
    const {visualTheme, ...other} = partial;
    ensureStore().update(data => {
      data.visualTheme = visualTheme;
      data._syncMeta ??= {};
      data._syncTieBreakers ??= {};
      data._syncMeta.visualTheme = nextSyncWriteTimestamp(data._syncMeta.visualTheme, Date.now());
      data._syncTieBreakers.visualTheme = 'v2:' + crypto.randomUUID();
    });
    if (Object.keys(other).length) return setSettings(other);
    for (const fn of listeners) fn(getSettings());
    return getSettings();
  };
}

// On main only Android has migrated to the new default.
if (__host.platform === 'android') {
  // Give only deliberate local edits a versioned tie breaker. Old peers
  // already transport the opaque token beside the winning revision. A new
  // Champagne choice must be clocked even if the old raw value was identical.
  module.exports.setSettings = partial => {
    if (!desktopVisualThemes.includes(partial.visualTheme)) return setSettings(partial);
    const {visualTheme, ...other} = partial;
    ensureStore().update(data => {
      data.visualTheme = visualTheme;
      data._syncMeta ??= {};
      data._syncTieBreakers ??= {};
      data._syncMeta.visualTheme = nextSyncWriteTimestamp(data._syncMeta.visualTheme, Date.now());
      data._syncTieBreakers.visualTheme = 'v2:' + crypto.randomUUID();
    });
    if (Object.keys(other).length) return setSettings(other);
    for (const fn of listeners) fn(getSettings());
    return getSettings();
  };
}
