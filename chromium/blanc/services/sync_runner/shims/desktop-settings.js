// Appended inside the pinned settings module. Extend its existing validation
// and per-key clocks only on desktop. No unclocked default in the payload:
// a new runner must not replace a migrated profile's choice on first sync.
if (desktopVisualThemes) {
  SYNCED_KEYS.push('visualTheme');
  const sanitizeShipping = sanitize;
  sanitize = partial => {
    const clean = sanitizeShipping(partial);
    if (desktopVisualThemes.includes(partial.visualTheme)) clean.visualTheme = partial.visualTheme;
    return clean;
  };
}
