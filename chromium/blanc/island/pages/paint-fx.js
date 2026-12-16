// Blanc Canvas v1 — The 9 Full-Screen Clear Wipes (reversible via Undo Dog).
// Pure wipe metadata and reduced-motion resolution are exported for Node tests.
(() => {
  'use strict';

  const CLEAR_WIPES = Object.freeze([
    { id: 'rocket', cue: 'wipeRocket', durationMs: 720, icon: 'pt-wipe-rocket' },
    { id: 'confetti', cue: 'wipeConfetti', durationMs: 680, icon: 'pt-wipe-confetti' },
    { id: 'origami', cue: 'wipeOrigami', durationMs: 640, icon: 'pt-wipe-origami' },
    { id: 'drain', cue: 'wipeDrain', durationMs: 760, icon: 'pt-wipe-drain' },
    { id: 'checker', cue: 'wipeChecker', durationMs: 620, icon: 'pt-wipe-checker' },
    { id: 'rain', cue: 'wipeRain', durationMs: 680, icon: 'pt-wipe-rain' },
    { id: 'wind', cue: 'wipeWind', durationMs: 700, icon: 'pt-wipe-wind' },
    { id: 'shutter', cue: 'wipeShutter', durationMs: 600, icon: 'pt-wipe-shutter' },
    { id: 'sweep', cue: 'wipeSweep', durationMs: 220, icon: 'pt-wipe-sweep' },
  ]);

  const WIPE_BY_ID = Object.freeze(Object.fromEntries(CLEAR_WIPES.map((w) => [w.id, w])));

  function resolveWipe(id, { reducedMotion = false } = {}) {
    if (reducedMotion) return WIPE_BY_ID.sweep;
    return WIPE_BY_ID[id] || WIPE_BY_ID.rocket;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
  }

  function easeInOutQuad(t) {
    const x = Math.max(0, Math.min(1, t));
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }

  function drawPaperRocket(ctx, x, y, angle, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    // Warm exhaust flame
    ctx.beginPath();
    ctx.moveTo(-18, -5);
    ctx.lineTo(-34, 0);
    ctx.lineTo(-18, 5);
    ctx.closePath();
    ctx.fillStyle = '#df9b30';
    ctx.fill();
    // Fins
    ctx.fillStyle = '#e04f33';
    ctx.strokeStyle = '#2c2a26';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-14, -7); ctx.lineTo(-22, -16); ctx.lineTo(-6, -9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-14, 7); ctx.lineTo(-22, 16); ctx.lineTo(-6, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    // Fuselage
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.quadraticCurveTo(6, -12, -16, -9);
    ctx.lineTo(-16, 9);
    ctx.quadraticCurveTo(6, 12, 22, 0);
    ctx.closePath();
    ctx.fillStyle = '#fffdf9';
    ctx.fill();
    ctx.stroke();
    // Nosecone & porthole
    ctx.beginPath(); ctx.moveTo(22, 0); ctx.quadraticCurveTo(15, -6, 10, -7); ctx.lineTo(10, 7); ctx.quadraticCurveTo(15, 6, 22, 0); ctx.closePath();
    ctx.fillStyle = '#e04f33'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#2f8187'; ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /**
   * Animate one of the 9 full-screen clear wipes over `liveCanvas` using a
   * pre-captured offscreen snapshot of the artwork (the underlying document
   * canvas is already freshly cleared and pushed onto Undo so the wipe is
   * 100% non-blocking and reversible).
   */
  function runClearWipe({ wipeId, snapshotCanvas, liveCanvas, reducedMotion = false, onComplete = () => {} }) {
    const wipe = resolveWipe(wipeId, { reducedMotion });
    const ctx = liveCanvas.getContext('2d');
    const w = liveCanvas.width;
    const h = liveCanvas.height;

    if (!ctx || !snapshotCanvas || reducedMotion || wipe.id === 'sweep') {
      if (ctx) ctx.clearRect(0, 0, w, h);
      onComplete();
      return () => {};
    }

    // Deterministic per-tile seeds for smooth multi-column/shard wipes.
    const cols = 16;
    const rows = 10;
    const cellW = w / cols;
    const cellH = h / rows;
    const shards = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const seed = Math.sin((r * 31 + c * 17) * 12.9898) * 43758.5453;
        const frac = seed - Math.floor(seed);
        const angle = (frac - 0.5) * Math.PI * 2;
        shards.push({
          c, r,
          sx: c * cellW, sy: r * cellH,
          vx: Math.cos(angle) * (w * 0.28 + frac * w * 0.2),
          vy: Math.sin(angle) * (h * 0.28) - h * 0.14,
          rot: (frac - 0.5) * 5,
          delay: frac * 0.35,
          speed: 0.65 + frac * 0.7,
        });
      }
    }

    const start = performance.now();
    let rafId = 0;
    let cancelled = false;

    function renderFrame(now) {
      if (cancelled) return;
      const p = Math.min(1, (now - start) / wipe.durationMs);
      ctx.clearRect(0, 0, w, h);

      if (wipe.id === 'rocket') {
        const e = easeInOutQuad(p);
        const rx = -w * 0.08 + (w * 1.18) * e;
        const ry = h * 0.88 - (h * 0.78) * e;
        // Clip away the left/bottom wake behind the rocket.
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(rx, 0);
        ctx.lineTo(w, 0);
        ctx.lineTo(w, h);
        ctx.lineTo(rx - h * 0.35, h);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(snapshotCanvas, 0, 0);
        ctx.restore();
        // Paper exhaust confetti
        const palette = ['#e04f33', '#df9b30', '#84a37b', '#2f6b97', '#f7f1e3'];
        for (let i = 0; i < 18; i += 1) {
          const back = (i + 1) * (w * 0.018);
          const jitter = Math.sin(i * 4.3 + p * 18) * (h * 0.045);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - i / 19);
          ctx.translate(rx - back * 0.82, ry + back * 0.52 + jitter);
          ctx.rotate(i + p * 8);
          ctx.fillStyle = palette[i % palette.length];
          const sz = Math.max(3, w * 0.008);
          ctx.fillRect(-sz / 2, -sz / 2, sz, sz * 0.7);
          ctx.restore();
        }
        drawPaperRocket(ctx, rx, ry, -0.58, Math.max(0.65, w / 520));
      } else if (wipe.id === 'confetti') {
        const e = easeOutCubic(p);
        for (const s of shards) {
          const tx = s.sx + s.vx * e;
          const ty = s.sy + s.vy * e + (h * 0.55) * p * p;
          const scale = Math.max(0, 1 - p * 0.85);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - p * 1.05);
          ctx.translate(tx + cellW / 2, ty + cellH / 2);
          ctx.rotate(s.rot * e);
          ctx.scale(scale, scale);
          ctx.drawImage(snapshotCanvas, s.sx, s.sy, cellW, cellH, -cellW / 2, -cellH / 2, cellW, cellH);
          ctx.restore();
        }
      } else if (wipe.id === 'origami') {
        const e = easeInOutQuad(p);
        const fold = Math.min(1, e * 1.4);
        const lift = Math.max(0, (e - 0.55) / 0.45);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - lift);
        ctx.translate(w / 2 + lift * w * 0.25, h / 2 - lift * h * 0.25);
        ctx.rotate(lift * 0.35);
        const qw = (w / 2) * (1 - fold * 0.48);
        const qh = (h / 2) * (1 - fold * 0.48);
        ctx.drawImage(snapshotCanvas, 0, 0, w, h, -qw, -qh, qw * 2, qh * 2);
        ctx.strokeStyle = 'rgba(128, 93, 40, 0.35)';
        ctx.lineWidth = Math.max(1, w / 400);
        ctx.beginPath(); ctx.moveTo(-qw, 0); ctx.lineTo(qw, 0); ctx.moveTo(0, -qh); ctx.lineTo(0, qh); ctx.stroke();
        ctx.restore();
      } else if (wipe.id === 'drain') {
        const strips = 32;
        const sw = w / strips;
        for (let i = 0; i < strips; i += 1) {
          const wave = Math.sin(i * 1.7) * 0.14 + 0.16;
          const local = Math.max(0, Math.min(1, (p - wave * 0.6) / (1 - wave * 0.4)));
          const drop = easeInOutQuad(local) * h * 1.08;
          ctx.drawImage(snapshotCanvas, i * sw, 0, sw, h, i * sw, drop, sw + 0.5, h);
        }
      } else if (wipe.id === 'checker') {
        for (const s of shards) {
          const parity = (s.c + s.r) & 1;
          const threshold = parity ? 0.45 : 0;
          const local = Math.max(0, Math.min(1, (p - threshold) / 0.55));
          if (local >= 1) continue;
          const sc = 1 - easeOutCubic(local);
          ctx.save();
          ctx.translate(s.sx + cellW / 2, s.sy + cellH / 2);
          ctx.scale(sc, sc);
          ctx.drawImage(snapshotCanvas, s.sx, s.sy, cellW, cellH, -cellW / 2, -cellH / 2, cellW, cellH);
          ctx.restore();
        }
      } else if (wipe.id === 'rain') {
        const lines = 40;
        const lw = w / lines;
        for (let i = 0; i < lines; i += 1) {
          const delay = ((i * 7) % 11) / 36;
          const local = Math.max(0, Math.min(1, (p - delay) / (1 - delay)));
          const y = local * local * h * 1.15;
          ctx.drawImage(snapshotCanvas, i * lw, 0, lw, h, i * lw, y, lw + 0.5, h);
        }
      } else if (wipe.id === 'wind') {
        const bands = 20;
        const bh = h / bands;
        for (let i = 0; i < bands; i += 1) {
          const delay = Math.abs(Math.sin(i * 0.9)) * 0.25;
          const local = Math.max(0, Math.min(1, (p - delay) / (1 - delay)));
          const shiftX = easeInOutQuad(local) * w * 1.15;
          const liftY = -Math.sin(local * Math.PI) * (h * 0.045);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - local * 0.85);
          ctx.drawImage(snapshotCanvas, 0, i * bh, w, bh, shiftX, i * bh + liftY, w, bh + 0.5);
          ctx.restore();
        }
      } else if (wipe.id === 'shutter') {
        const slats = 12;
        const sh = h / slats;
        for (let i = 0; i < slats; i += 1) {
          const delay = (i / slats) * 0.28;
          const local = Math.max(0, Math.min(1, (p - delay) / 0.72));
          const scaleY = Math.max(0, 1 - easeInOutQuad(local));
          if (scaleY <= 0.01) continue;
          ctx.save();
          ctx.translate(0, i * sh + sh / 2);
          ctx.scale(1, scaleY);
          ctx.drawImage(snapshotCanvas, 0, i * sh, w, sh, 0, -sh / 2, w, sh);
          ctx.restore();
        }
      }

      if (p < 1) {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        ctx.clearRect(0, 0, w, h);
        onComplete();
      }
    }

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, w, h);
    };
  }

  const exports = {
    CLEAR_WIPES,
    WIPE_BY_ID,
    resolveWipe,
    runClearWipe,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintFx = exports;
})();
