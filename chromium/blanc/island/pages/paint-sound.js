// Locally synthesized Blanc Canvas v1 tactile cues & 9 full-screen clear wipe
// signatures. AudioContext is created lazily on the first user-triggered cue;
// zero audio assets, zero network requests, RAM-only in Private tabs.
(() => {
  'use strict';

  const STORAGE_KEY = 'paint.sound';
  // [start offset, startFreq, duration, peakGain, oscillatorType, endFreq]
  const CUES = Object.freeze({
    toolPick: [[0, 290, 0.032, 0.06, 'triangle', 340]],
    swatchPick: [[0, 420, 0.028, 0.055, 'sine', 470]],
    patternPick: [[0, 360, 0.03, 0.055, 'triangle', 420], [0.024, 480, 0.035, 0.045, 'sine', 520]],
    modeSwitch: [[0, 330, 0.045, 0.06, 'triangle', 440], [0.038, 494, 0.065, 0.055, 'sine', 523.25]],
    bucket: [[0, 240, 0.055, 0.075, 'sine', 420], [0.04, 340, 0.07, 0.07, 'sine', 560]],
    stamp: [[0, 185, 0.045, 0.09, 'triangle', 110], [0.025, 310, 0.04, 0.05, 'sine', 240]],
    spray: [[0, 1400, 0.045, 0.025, 'sawtooth', 900]],
    shape: [[0, 350, 0.04, 0.055, 'sine', 460]],
    select: [[0, 520, 0.03, 0.045, 'triangle', 600]],
    coloring: [[0, 392, 0.06, 0.06, 'sine', 440], [0.055, 523.25, 0.09, 0.065, 'sine', 659.25]],
    saveDone: [[0, 440, 0.065, 0.065, 'sine', 440], [0.06, 587.33, 0.095, 0.07, 'sine', 659.25]],
    // Playful studio-dog double chirp for the origami/porcelain Undo Dog.
    undoDog: [[0, 410, 0.055, 0.085, 'triangle', 560], [0.06, 480, 0.065, 0.075, 'triangle', 310]],
    redo: [[0, 349.23, 0.05, 0.065, 'sine', 440], [0.045, 523.25, 0.075, 0.065, 'sine', 587.33]],
    clear: [[0, 523.25, 0.05, 0.07, 'triangle', 392], [0.045, 392, 0.065, 0.07, 'triangle', 261.63], [0.1, 261.63, 0.09, 0.06, 'sine', 196]],
    railFlip: [[0, 260, 0.04, 0.055, 'sine', 360]],
    toggle: [[0, 440, 0.05, 0.06, 'sine', 460]],
    exportDone: [[0, 440, 0.08, 0.07, 'sine', 440], [0.075, 554.37, 0.1, 0.07, 'sine', 554.37], [0.15, 659.25, 0.14, 0.075, 'sine', 659.25]],
    // 9 distinctive Clear Canvas full-screen wipe signatures.
    wipeRocket: [[0, 180, 0.22, 0.085, 'sawtooth', 720], [0.14, 480, 0.28, 0.07, 'triangle', 1240]],
    wipeConfetti: [[0, 260, 0.04, 0.095, 'triangle', 95], [0.045, 660, 0.07, 0.06, 'sine', 880], [0.095, 784, 0.08, 0.055, 'sine', 1046]],
    wipeOrigami: [[0, 340, 0.07, 0.06, 'triangle', 280], [0.09, 440, 0.08, 0.06, 'triangle', 360], [0.18, 540, 0.1, 0.055, 'sine', 440]],
    wipeDrain: [[0, 620, 0.34, 0.07, 'sine', 135], [0.08, 490, 0.28, 0.055, 'triangle', 110]],
    wipeChecker: [[0, 520, 0.04, 0.06, 'square', 520], [0.055, 440, 0.04, 0.06, 'square', 440], [0.11, 370, 0.04, 0.06, 'square', 370], [0.165, 294, 0.07, 0.06, 'triangle', 220]],
    wipeRain: [[0, 880, 0.06, 0.045, 'sine', 520], [0.05, 784, 0.06, 0.045, 'sine', 440], [0.1, 698, 0.07, 0.045, 'sine', 370], [0.16, 587, 0.1, 0.05, 'sine', 293]],
    wipeWind: [[0, 220, 0.2, 0.055, 'sine', 560], [0.15, 560, 0.24, 0.05, 'sine', 260]],
    wipeShutter: [[0, 310, 0.035, 0.065, 'triangle', 260], [0.05, 340, 0.035, 0.065, 'triangle', 280], [0.1, 380, 0.04, 0.065, 'triangle', 310], [0.155, 420, 0.055, 0.06, 'sine', 340]],
    wipeSweep: [[0, 420, 0.09, 0.06, 'sine', 260]],
    // Phase 3: Title Toybox & Studio Swat arcade cues.
    boing: [[0, 190, 0.08, 0.075, 'triangle', 460], [0.075, 440, 0.12, 0.065, 'sine', 310]],
    swatMiss: [[0, 260, 0.045, 0.045, 'triangle', 150]],
    swatHit: [[0, 520, 0.04, 0.085, 'triangle', 760], [0.035, 680, 0.055, 0.07, 'sine', 960]],
    swatBossHit: [[0, 180, 0.06, 0.095, 'sawtooth', 120], [0.045, 320, 0.07, 0.075, 'triangle', 520]],
    swatHurt: [[0, 320, 0.08, 0.085, 'sawtooth', 165], [0.07, 190, 0.12, 0.075, 'triangle', 110]],
    swatWin: [
      [0, 523.25, 0.08, 0.075, 'triangle', 523.25],
      [0.08, 659.25, 0.08, 0.075, 'triangle', 659.25],
      [0.16, 783.99, 0.09, 0.08, 'triangle', 783.99],
      [0.25, 1046.5, 0.22, 0.085, 'sine', 1046.5],
    ],
  });

  function createPaintSound({ AudioContextClass, storage, persist = true } = {}) {
    let context = null;
    let enabled = true;
    if (persist) {
      try { enabled = storage?.getItem(STORAGE_KEY) !== 'off'; } catch { /* default on */ }
    }

    function ensureContext() {
      if (!AudioContextClass) return null;
      try {
        if (context?.state === 'closed') context = null;
        if (!context) context = new AudioContextClass();
        if (context.state === 'suspended') {
          Promise.resolve(context.resume()).catch(() => {});
        }
        return context;
      } catch {
        return null;
      }
    }

    function discardContext() {
      const discarded = context;
      context = null;
      if (!discarded || discarded.state === 'closed') return;
      try { Promise.resolve(discarded.close()).catch(() => {}); } catch { /* already gone */ }
    }

    function play(name) {
      const cue = CUES[name];
      if (!enabled || !cue) return false;
      const audio = ensureContext();
      if (!audio) return false;

      try {
        const now = audio.currentTime;
        for (const [offset, startFreq, duration, peak, type, endFreq] of cue) {
          const start = now + offset;
          const oscillator = audio.createOscillator();
          const gain = audio.createGain();
          oscillator.type = type;
          oscillator.frequency.setValueAtTime(startFreq, start);
          if (Number.isFinite(endFreq) && endFreq !== startFreq) {
            oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
          }
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(peak, start + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
          oscillator.connect(gain);
          gain.connect(audio.destination);
          oscillator.start(start);
          oscillator.stop(start + duration + 0.01);
        }
        return true;
      } catch {
        discardContext();
        return false;
      }
    }

    function setEnabled(next) {
      enabled = !!next;
      if (persist) {
        try { storage?.setItem(STORAGE_KEY, enabled ? 'on' : 'off'); } catch { /* session only */ }
      }
      if (!enabled) discardContext();
      return enabled;
    }

    return { isEnabled: () => enabled, setEnabled, play };
  }

  const exports = { CUES, STORAGE_KEY, createPaintSound };
  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else {
    const isPrivate = new URLSearchParams(window.location.search).has('private');
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    let storage = null;
    if (!isPrivate) {
      try { storage = window.localStorage; } catch { /* preference stays in memory */ }
    }
    window.PaintSound = createPaintSound({ AudioContextClass, storage, persist: !isPrivate });
  }
})();
