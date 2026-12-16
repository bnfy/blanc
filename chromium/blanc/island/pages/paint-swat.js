// Blanc Canvas v3 — "Studio Swat" Multi-Touch Desktop Arcade Minigame
// & Interactive "BLANC CANVAS" Title Letter Toybox.
// Pure deterministic game engine (`createSwatEngine`, `TITLE_TOYS`) runs in Node tests;
// Canvas renderer supports simultaneous multi-touch swatting, pen, and mouse play.
(() => {
  'use strict';

  const STAGE_W = 960;
  const STAGE_H = 560;
  const MAX_LIVES = 4;
  const COMBO_WINDOW_MS = 1400;

  const BUG_TYPES = Object.freeze({
    gnat: Object.freeze({ id: 'gnat', radius: 22, hp: 1, points: 100, speed: 125, color: '#2c2a26', wing: '#f7f1e3' }),
    moth: Object.freeze({ id: 'moth', radius: 27, hp: 1, points: 150, speed: 98, color: '#df9b30', wing: '#f2da6d' }),
    dart: Object.freeze({ id: 'dart', radius: 24, hp: 1, points: 250, speed: 195, color: '#e04f33', wing: '#fffdf9' }),
    spore: Object.freeze({ id: 'spore', radius: 16, hp: 1, points: 50, speed: 165, color: '#45356b', wing: '#bf517b' }),
    boss: Object.freeze({ id: 'boss', radius: 52, hp: 12, points: 1500, speed: 112, color: '#8b4328', wing: '#df9b30' }),
  });

  const WAVES = Object.freeze([
    { wave: 1, name: 'Morning Sketch', targetKills: 12, maxActive: 5, spawnMs: 920, pool: ['gnat', 'gnat', 'moth'], boss: false },
    { wave: 2, name: 'Afternoon Draft', targetKills: 18, maxActive: 7, spawnMs: 740, pool: ['gnat', 'moth', 'moth', 'dart'], boss: false },
    { wave: 3, name: 'Queen Ink-Beetle', targetKills: 1, maxActive: 6, spawnMs: 1250, pool: ['gnat', 'dart'], boss: true },
  ]);

  // 11 interactive title letters, one small toy each, spelling BLANC CANVAS.
  const TITLE_TOYS = Object.freeze([
    { index: 0, letter: 'B', toy: 'bounce', cue: 'boing', color: '#e04f33' },
    { index: 1, letter: 'L', toy: 'glow', cue: 'swatchPick', color: '#df9b30' },
    { index: 2, letter: 'A', toy: 'origami', cue: 'wipeOrigami', color: '#84a37b' },
    { index: 3, letter: 'N', toy: 'stars', cue: 'modeSwitch', color: '#2f6b97' },
    { index: 4, letter: 'C', toy: 'palette', cue: 'patternPick', color: '#bf517b' },
    { index: 5, letter: 'C', toy: 'plane', cue: 'wipeRocket', color: '#c6812c' },
    { index: 6, letter: 'A', toy: 'petals', cue: 'wipeConfetti', color: '#3f7d58' },
    { index: 7, letter: 'N', toy: 'bubble', cue: 'bucket', color: '#2f8187' },
    { index: 8, letter: 'V', toy: 'melody', cue: 'saveDone', color: '#45356b' },
    { index: 9, letter: 'A', toy: 'ink', cue: 'spray', color: '#d2603a' },
    { index: 10, letter: 'S', toy: 'dog', cue: 'undoDog', color: '#805d28' },
  ]);

  function waveConfigFor(waveNum) {
    const cycle = Math.floor((waveNum - 1) / 3);
    const base = WAVES[(waveNum - 1) % 3];
    const speedScale = 1 + cycle * 0.22;
    return {
      ...base,
      wave: waveNum,
      speedScale,
      bossHp: base.boss ? BUG_TYPES.boss.hp + cycle * 4 : 0,
      spawnMs: Math.max(420, Math.round(base.spawnMs / (1 + cycle * 0.16))),
    };
  }

  /**
   * Pure deterministic Studio Swat state machine (runs in Node tests & browser).
   */
  function createSwatEngine({ width = STAGE_W, height = STAGE_H, rng = Math.random } = {}) {
    let status = 'title'; // 'title' | 'playing' | 'wave-clear' | 'victory' | 'gameover'
    let wave = 1;
    let score = 0;
    let lives = MAX_LIVES;
    let combo = 0;
    let lastHitMs = -9999;
    let clockMs = 0;
    let waveKills = 0;
    let spawnTimerMs = 0;
    let bossSpawned = false;
    let nextEntityId = 1;
    let entities = [];
    let splats = [];
    let rings = [];
    let popups = [];

    function spawnEntity(kind, opts = {}) {
      const spec = BUG_TYPES[kind] || BUG_TYPES.gnat;
      const cfg = waveConfigFor(wave);
      const pad = spec.radius + 18;
      let x = opts.x;
      let y = opts.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        const edge = Math.floor(rng() * 4);
        if (edge === 0) { x = pad + rng() * (width - pad * 2); y = -spec.radius; }
        else if (edge === 1) { x = width + spec.radius; y = pad + rng() * (height - pad * 2); }
        else if (edge === 2) { x = pad + rng() * (width - pad * 2); y = height + spec.radius; }
        else { x = -spec.radius; y = pad + rng() * (height - pad * 2); }
      }
      const targetX = width * (0.2 + rng() * 0.6);
      const targetY = height * (0.2 + rng() * 0.6);
      const angle = Math.atan2(targetY - y, targetX - x);
      const spd = spec.speed * (cfg.speedScale || 1) * (0.88 + rng() * 0.24);
      const entity = {
        id: nextEntityId++,
        kind: spec.id,
        x,
        y,
        vx: opts.vx ?? Math.cos(angle) * spd,
        vy: opts.vy ?? Math.sin(angle) * spd,
        radius: spec.radius,
        hp: opts.hp ?? (spec.id === 'boss' ? cfg.bossHp : spec.hp),
        maxHp: opts.hp ?? (spec.id === 'boss' ? cfg.bossHp : spec.hp),
        points: spec.points,
        ageMs: 0,
        phase: rng() * Math.PI * 2,
        flashMs: 0,
        attackCooldownMs: spec.id === 'boss' ? 1600 : (spec.id === 'dart' ? 2400 : 5200),
      };
      entities.push(entity);
      return entity;
    }

    function startWave(waveNum) {
      wave = Math.max(1, waveNum);
      const cfg = waveConfigFor(wave);
      status = 'playing';
      waveKills = 0;
      spawnTimerMs = 250;
      bossSpawned = false;
      entities = [];
      if (cfg.boss) {
        spawnEntity('boss', { x: width / 2, y: 120, hp: cfg.bossHp });
        bossSpawned = true;
      }
    }

    function startGame() {
      score = 0;
      lives = MAX_LIVES;
      combo = 0;
      lastHitMs = -9999;
      clockMs = 0;
      splats = [];
      rings = [];
      popups = [];
      startWave(1);
    }

    function continueEncore() {
      lives = Math.min(MAX_LIVES, lives + 1);
      startWave(wave + 1);
    }

    function hurtPlayer(x, y) {
      if (status !== 'playing') return { hurt: false };
      lives = Math.max(0, lives - 1);
      combo = 0;
      popups.push({ x, y, text: '−1', color: '#d93829', ageMs: 0, ttlMs: 850 });
      if (lives <= 0) {
        status = 'gameover';
        return { hurt: true, gameover: true };
      }
      return { hurt: true, gameover: false };
    }

    /**
     * Process a single swat tap/click at canvas coordinates (x, y).
     * Can be invoked multiple times per frame for true simultaneous multi-touch swatting!
     */
    function swatAt(x, y, { pointerType = 'mouse' } = {}) {
      if (status !== 'playing') return { hit: false, events: [] };
      const bonusPad = pointerType === 'touch' ? 22 : 12;
      rings.push({ x, y, ageMs: 0, ttlMs: 260, hit: false });
      const ring = rings[rings.length - 1];

      const events = [];
      let hitCount = 0;

      // Sort by closest center so overlapping bugs resolve crisply; a big swat can hit clustered spores too!
      const sorted = [...entities].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));

      for (const e of sorted) {
        if (e.flashMs > 0 && e.kind === 'boss') continue;
        const dist = Math.hypot(e.x - x, e.y - y);
        if (dist > e.radius + bonusPad) continue;

        hitCount += 1;
        ring.hit = true;
        e.hp -= 1;

        if (clockMs - lastHitMs <= COMBO_WINDOW_MS) combo = Math.min(5, combo + 1);
        else combo = 1;
        lastHitMs = clockMs;

        if (e.hp <= 0) {
          const gained = e.points * combo;
          score += gained;
          entities = entities.filter((item) => item.id !== e.id);
          splats.push({ x: e.x, y: e.y, color: BUG_TYPES[e.kind].color, radius: e.radius * 0.85, ageMs: 0, ttlMs: 1400 });
          popups.push({
            x: e.x,
            y: e.y - 12,
            text: combo > 1 ? `+${gained} ×${combo}` : `+${gained}`,
            color: e.kind === 'boss' ? '#df9b30' : '#2c2a26',
            ageMs: 0,
            ttlMs: 850,
          });
          events.push({ type: e.kind === 'boss' ? 'boss-defeated' : 'kill', kind: e.kind, gained, combo });

          if (e.kind === 'boss') {
            entities = [];
            status = 'victory';
            events.push({ type: 'victory', wave });
            break;
          } else if (e.kind !== 'spore') {
            waveKills += 1;
          }
        } else {
          // Boss took damage!
          e.flashMs = 260;
          e.vx = (rng() < 0.5 ? -1 : 1) * BUG_TYPES.boss.speed * 1.45;
          e.vy = (rng() - 0.5) * 140;
          score += 50;
          popups.push({ x: e.x, y: e.y - 24, text: `−1 HP`, color: '#e04f33', ageMs: 0, ttlMs: 650 });
          events.push({ type: 'boss-hit', hp: e.hp, maxHp: e.maxHp });
        }

        // Single swat clears at most 2 overlapping bugs/spores at once (feels fair & punchy!)
        if (hitCount >= 2) break;
      }

      if (hitCount === 0) {
        combo = 0;
        events.push({ type: 'miss' });
      } else if (status === 'playing') {
        const cfg = waveConfigFor(wave);
        if (!cfg.boss && waveKills >= cfg.targetKills) {
          entities = [];
          wave += 1;
          startWave(wave);
          events.push({ type: 'wave-advance', wave });
        }
      }

      return { hit: hitCount > 0, hitCount, events };
    }

    function step(dtMs) {
      const dt = Math.max(0, Math.min(64, dtMs));
      clockMs += dt;
      const dtSec = dt / 1000;
      const events = [];

      // Age visual effects in every state
      splats = splats.filter((s) => { s.ageMs += dt; return s.ageMs < s.ttlMs; });
      rings = rings.filter((r) => { r.ageMs += dt; return r.ageMs < r.ttlMs; });
      popups = popups.filter((p) => { p.ageMs += dt; p.y -= dtSec * 34; return p.ageMs < p.ttlMs; });

      if (status !== 'playing') return events;

      const cfg = waveConfigFor(wave);
      spawnTimerMs -= dt;
      if (spawnTimerMs <= 0 && entities.length < cfg.maxActive) {
        const remaining = cfg.boss ? 99 : (cfg.targetKills - waveKills - entities.filter((e) => e.kind !== 'spore').length);
        if (remaining > 0) {
          const kind = cfg.pool[Math.floor(rng() * cfg.pool.length)];
          spawnEntity(kind);
          spawnTimerMs = cfg.spawnMs;
        }
      }

      const toRemove = new Set();
      for (const e of entities) {
        e.ageMs += dt;
        if (e.flashMs > 0) e.flashMs = Math.max(0, e.flashMs - dt);

        if (e.kind === 'moth') {
          e.vy += Math.sin(e.ageMs * 0.006 + e.phase) * 260 * dtSec;
        } else if (e.kind === 'gnat') {
          e.vx += Math.cos(e.ageMs * 0.005 + e.phase) * 220 * dtSec;
          e.vy += Math.sin(e.ageMs * 0.007 + e.phase) * 220 * dtSec;
        } else if (e.kind === 'boss') {
          e.vx += Math.cos(e.ageMs * 0.0022) * 140 * dtSec;
          e.vy += Math.sin(e.ageMs * 0.0031) * 120 * dtSec;
          e.attackCooldownMs -= dt;
          if (e.attackCooldownMs <= 0) {
            e.attackCooldownMs = Math.max(950, 1750 - wave * 80);
            const ang = rng() * Math.PI * 2;
            spawnEntity('spore', {
              x: e.x,
              y: e.y + 18,
              vx: Math.cos(ang) * BUG_TYPES.spore.speed,
              vy: Math.sin(ang) * BUG_TYPES.spore.speed,
            });
          }
        }

        // Speed clamp for smooth playability
        const maxSpd = BUG_TYPES[e.kind].speed * (cfg.speedScale || 1) * 1.35;
        const curSpd = Math.hypot(e.vx, e.vy);
        if (curSpd > maxSpd) {
          e.vx = (e.vx / curSpd) * maxSpd;
          e.vy = (e.vy / curSpd) * maxSpd;
        }

        e.x += e.vx * dtSec;
        e.y += e.vy * dtSec;

        // Bounce gracefully inside drafting table bounds
        const pad = e.radius + 10;
        if (e.ageMs > 500) {
          if (e.x < pad && e.vx < 0) { e.x = pad; e.vx = -e.vx; }
          if (e.x > width - pad && e.vx > 0) { e.x = width - pad; e.vx = -e.vx; }
          if (e.y < pad && e.vy < 0) { e.y = pad; e.vy = -e.vy; }
          if (e.y > height - pad && e.vy > 0) { e.y = height - pad; e.vy = -e.vy; }
        }

        // Spores and aggressive darts sting the artist if left unswatted too long!
        if (e.kind === 'spore' && e.ageMs > 3400) {
          toRemove.add(e.id);
          const res = hurtPlayer(e.x, e.y);
          if (res.hurt) events.push({ type: 'hurt', gameover: res.gameover });
        } else if (e.kind === 'dart' && e.ageMs > 5800) {
          toRemove.add(e.id);
          const res = hurtPlayer(e.x, e.y);
          if (res.hurt) events.push({ type: 'hurt', gameover: res.gameover });
        }
      }

      if (toRemove.size) {
        entities = entities.filter((e) => !toRemove.has(e.id));
      }

      return events;
    }

    return {
      startGame,
      startWave,
      continueEncore,
      spawnEntity,
      swatAt,
      step,
      setTitle() { status = 'title'; entities = []; },
      getState: () => ({
        status,
        wave,
        waveName: waveConfigFor(wave).name,
        targetKills: waveConfigFor(wave).targetKills,
        waveKills,
        score,
        lives,
        maxLives: MAX_LIVES,
        combo,
        entities,
        splats,
        rings,
        popups,
        bossSpawned,
      }),
    };
  }

  // --- Studio Swat Canvas Renderer & Multi-Touch Controller ----------------
  function drawBug(ctx, e, reducedMotion) {
    const flap = reducedMotion ? 0 : Math.sin(e.ageMs * 0.045 + e.phase) * 0.42;
    ctx.save();
    ctx.translate(e.x, e.y);
    const dir = e.vx < 0 ? -1 : 1;

    if (e.kind === 'boss') {
      // Queen Ink-Beetle: ornate copper & origami scarab with crown & HP arc
      ctx.save();
      ctx.scale(dir, 1);
      // Shimmering wings
      ctx.fillStyle = e.flashMs > 0 ? '#ffffff' : 'rgba(242, 218, 109, 0.85)';
      ctx.strokeStyle = '#2c2a26';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-18, -14, 30, 14, -0.45 + flap * 0.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(18, -14, 30, 14, 0.45 - flap * 0.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      // Carapace
      ctx.beginPath();
      ctx.ellipse(0, 6, 36, 26, 0, 0, Math.PI * 2);
      ctx.fillStyle = e.flashMs > 0 ? '#e04f33' : '#8b4328';
      ctx.fill(); ctx.stroke();
      // Gold geometric ridge
      ctx.fillStyle = '#df9b30';
      ctx.beginPath(); ctx.moveTo(-12, -14); ctx.lineTo(0, -28); ctx.lineTo(12, -14); ctx.closePath(); ctx.fill(); ctx.stroke();
      // Eyes
      ctx.fillStyle = '#fffdf9';
      ctx.beginPath(); ctx.arc(14, -2, 6, 0, Math.PI * 2); ctx.arc(24, 4, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2c2a26';
      ctx.beginPath(); ctx.arc(16, -2, 2.5, 0, Math.PI * 2); ctx.arc(25, 4, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // Boss HP bar above carapace
      const bw = 72;
      const pct = Math.max(0, e.hp / Math.max(1, e.maxHp));
      ctx.fillStyle = 'rgba(44, 42, 38, 0.25)';
      ctx.fillRect(-bw / 2, -46, bw, 7);
      ctx.fillStyle = '#e04f33';
      ctx.fillRect(-bw / 2, -46, bw * pct, 7);
      ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1;
      ctx.strokeRect(-bw / 2, -46, bw, 7);
      ctx.restore();
      return;
    }

    if (e.kind === 'spore') {
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fillStyle = '#45356b'; ctx.fill();
      ctx.strokeStyle = '#bf517b'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(-3, -3, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#f2da6d'; ctx.fill();
      ctx.restore();
      return;
    }

    ctx.scale(dir, 1);
    const spec = BUG_TYPES[e.kind];
    // Origami folded wings
    ctx.fillStyle = spec.wing;
    ctx.strokeStyle = '#2c2a26';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(-6, -8, e.kind === 'moth' ? 17 : 12, e.kind === 'moth' ? 10 : 6, -0.5 + flap, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(6, -8, e.kind === 'moth' ? 17 : 12, e.kind === 'moth' ? 10 : 6, 0.5 - flap, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // Body
    ctx.beginPath();
    if (e.kind === 'dart') {
      ctx.moveTo(16, 0); ctx.lineTo(-10, -9); ctx.lineTo(-15, 0); ctx.lineTo(-10, 9); ctx.closePath();
    } else {
      ctx.ellipse(0, 3, e.kind === 'moth' ? 10 : 11, e.kind === 'moth' ? 14 : 9, 0, 0, Math.PI * 2);
    }
    ctx.fillStyle = spec.color; ctx.fill(); ctx.stroke();

    // Crisp studio eyes
    ctx.fillStyle = '#fffdf9';
    ctx.beginPath(); ctx.arc(6, 1, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c2a26';
    ctx.beginPath(); ctx.arc(7, 1, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function createSwatWorkspace({
    canvas,
    getSound = () => null,
    isReducedMotion = () => false,
    onHudChange = () => {},
    onScoreFinish = () => {},
  }) {
    const ctx = canvas.getContext('2d');
    canvas.width = STAGE_W;
    canvas.height = STAGE_H;

    const engine = createSwatEngine({ width: STAGE_W, height: STAGE_H });
    let rafId = 0;
    let lastTime = 0;
    let running = false;
    let hoverPos = null;
    let activeSwatVisualMs = 0;
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

    function render() {
      const st = engine.getState();
      const theme = document.documentElement.dataset.theme;
      const isDark = theme === 'dark' || theme === 'private' || (!theme && systemDark.matches);

      // Let the studio surface show through the grid.
      ctx.clearRect(0, 0, STAGE_W, STAGE_H);

      // Subtle architectural drafting grid
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)';
      ctx.lineWidth = 1;
      for (let x = 40; x < STAGE_W; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, STAGE_H); ctx.stroke();
      }
      for (let y = 40; y < STAGE_H; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(STAGE_W, y); ctx.stroke();
      }

      // Fading ink splats from swatted bugs
      for (const sp of st.splats) {
        const alpha = Math.max(0, 0.28 * (1 - sp.ageMs / sp.ttlMs));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = sp.color;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(sp.x + sp.radius * 0.9, sp.y - 6, sp.radius * 0.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(sp.x - sp.radius * 0.8, sp.y + 8, sp.radius * 0.28, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Active origami/ink bugs
      const reduced = isReducedMotion();
      for (const e of st.entities) drawBug(ctx, e, reduced);

      // Multi-touch swat impact mesh rings
      for (const r of st.rings) {
        const p = r.ageMs / r.ttlMs;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.strokeStyle = r.hit ? '#df9b30' : 'rgba(128, 93, 40, 0.5)';
        ctx.lineWidth = r.hit ? 3.5 : 2;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 18 + p * 26, 0, Math.PI * 2);
        ctx.stroke();
        // Tactile wire-mesh swatter grid flash
        ctx.strokeStyle = r.hit ? 'rgba(224, 79, 51, 0.55)' : 'rgba(128, 93, 40, 0.3)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(r.x - 16, r.y - 16, 32, 32);
        ctx.beginPath();
        ctx.moveTo(r.x - 16, r.y); ctx.lineTo(r.x + 16, r.y);
        ctx.moveTo(r.x, r.y - 16); ctx.lineTo(r.x, r.y + 16);
        ctx.stroke();
        ctx.restore();
      }

      // Floating score popups
      ctx.font = '700 18px "Allo", sans-serif';
      ctx.textAlign = 'center';
      for (const pop of st.popups) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - pop.ageMs / pop.ttlMs);
        ctx.fillStyle = isDark && pop.color === '#2c2a26' ? '#f4e8d4' : pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        ctx.restore();
      }

      // Mouse / pen swatter hover cursor
      if (hoverPos && st.status === 'playing') {
        ctx.save();
        ctx.translate(hoverPos.x, hoverPos.y);
        const sc = activeSwatVisualMs > 0 ? 0.84 : 1;
        ctx.scale(sc, sc);
        ctx.strokeStyle = isDark ? '#e8e9eb' : '#34363a';
        ctx.fillStyle = 'rgba(130,130,130,0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(-22, -22, 44, 44, 10); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1;
        for (const d of [-10, 0, 10]) {
          ctx.beginPath(); ctx.moveTo(-20, d); ctx.lineTo(20, d); ctx.moveTo(d, -20); ctx.lineTo(d, 20); ctx.stroke();
        }
        ctx.restore();
      }
    }

    function loop(now) {
      if (!running) return;
      const dt = lastTime ? now - lastTime : 16;
      lastTime = now;
      if (activeSwatVisualMs > 0) activeSwatVisualMs = Math.max(0, activeSwatVisualMs - dt);

      const events = engine.step(dt);
      const st = engine.getState();
      for (const ev of events) {
        if (ev.type === 'hurt') {
          getSound()?.play?.('swatHurt');
          if (ev.gameover) onScoreFinish(st);
        }
      }
      render();
      onHudChange(st);
      rafId = requestAnimationFrame(loop);
    }

    function toCanvas(e) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * STAGE_W,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * STAGE_H,
      };
    }

    // Multi-touch pointerdown: every finger / pen / mouse click swats independently!
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const pt = toCanvas(e);
      if (e.pointerType !== 'touch') hoverPos = pt;
      activeSwatVisualMs = 110;

      const res = engine.swatAt(pt.x, pt.y, { pointerType: e.pointerType });
      const sfx = getSound();
      for (const ev of res.events) {
        if (ev.type === 'kill') sfx?.play?.('swatHit');
        else if (ev.type === 'boss-hit') sfx?.play?.('swatBossHit');
        else if (ev.type === 'boss-defeated' || ev.type === 'victory') {
          sfx?.play?.('swatWin');
          onScoreFinish(engine.getState());
        } else if (ev.type === 'wave-advance') sfx?.play?.('saveDone');
        else if (ev.type === 'miss') sfx?.play?.('swatMiss');
      }
      onHudChange(engine.getState());
      render();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') hoverPos = toCanvas(e);
    });
    canvas.addEventListener('pointerleave', () => { hoverPos = null; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

    function startLoop() {
      if (running) return;
      running = true;
      lastTime = 0;
      rafId = requestAnimationFrame(loop);
    }

    function stopLoop() {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    }

    render();

    return {
      startGame() {
        engine.startGame();
        startLoop();
        onHudChange(engine.getState());
        render();
      },
      continueEncore() {
        engine.continueEncore();
        startLoop();
        onHudChange(engine.getState());
        render();
      },
      pause() { stopLoop(); },
      resume() { if (engine.getState().status === 'playing') startLoop(); else render(); },
      showTitle() {
        stopLoop();
        engine.setTitle();
        onHudChange(engine.getState());
        render();
      },
      getState: () => engine.getState(),
      render,
    };
  }

  const exports = {
    STAGE_W,
    STAGE_H,
    MAX_LIVES,
    COMBO_WINDOW_MS,
    BUG_TYPES,
    WAVES,
    TITLE_TOYS,
    waveConfigFor,
    createSwatEngine,
    createSwatWorkspace,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintSwat = exports;
})();
