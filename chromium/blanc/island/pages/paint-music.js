// Blanc Canvas v2 — 15-Voice Synthesized Music Composer, Scrolling Touch Staff,
// Hopping Origami Undo Dog Playhead, and Pure-JS Offline WAV Exporter.
// Zero audio files, zero external dependencies, strictly offline (media-src 'none').
(() => {
  'use strict';

  const MAX_MEASURES = 96;
  const DEFAULT_MEASURES = 16;
  const MAX_POLYPHONY = 8;
  const MIN_BPM = 60;
  const MAX_BPM = 200;

  // 13 diatonic staff slots from high G5 (slot 0) down to low B3 (slot 12).
  // Treble staff lines are slots 1 (F5), 3 (D5), 5 (B4), 7 (G4), 9 (E4); C4 ledger at 11.
  const STAFF_PITCHES = Object.freeze([
    { slot: 0, note: 'G5', midi: 79, line: false },
    { slot: 1, note: 'F5', midi: 77, line: true },
    { slot: 2, note: 'E5', midi: 76, line: false },
    { slot: 3, note: 'D5', midi: 74, line: true },
    { slot: 4, note: 'C5', midi: 72, line: false },
    { slot: 5, note: 'B4', midi: 71, line: true },
    { slot: 6, note: 'A4', midi: 69, line: false },
    { slot: 7, note: 'G4', midi: 67, line: true },
    { slot: 8, note: 'F4', midi: 65, line: false },
    { slot: 9, note: 'E4', midi: 64, line: true },
    { slot: 10, note: 'D4', midi: 62, line: false },
    { slot: 11, note: 'C4', midi: 60, line: false, ledger: true },
    { slot: 12, note: 'B3', midi: 59, line: false },
  ]);

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function noteFrequency(slot, accidental = 0) {
    const idx = Math.max(0, Math.min(STAFF_PITCHES.length - 1, Math.round(slot)));
    const acc = accidental > 0 ? 1 : accidental < 0 ? -1 : 0;
    return midiToFreq(STAFF_PITCHES[idx].midi + acc);
  }

  function stepsPerMeasure(timeSig) {
    return timeSig === '3/4' ? 3 : 4;
  }

  // --- 15 Original Synthesized Voices (matching approved Mockup 4 order) ----
  function drawTokenPoly(ctx, pts, fill, stroke = '#2c2a26', lw = 1.35) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); }
  }

  const INSTRUMENTS = Object.freeze([
    {
      id: 'marimba', name: 'Marimba', color: '#ba662b', accent: '#df9b30',
      drawIcon(ctx) {
        ctx.strokeStyle = '#5c4628'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(-11, -3); ctx.lineTo(11, -1); ctx.moveTo(-11, 4); ctx.lineTo(11, 2); ctx.stroke();
        const bars = [[-9, 13], [-5, 11.5], [-1, 10], [3, 8.8], [7, 7.6]];
        for (const [x, h] of bars) {
          ctx.beginPath(); ctx.roundRect(x, -h / 2, 3.2, h, 1);
          ctx.fillStyle = '#ba662b'; ctx.fill();
          ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.1; ctx.stroke();
        }
      },
    },
    {
      id: 'rhodes', name: 'Electric Piano', color: '#2c2a26', accent: '#e8b93c',
      drawIcon(ctx) {
        ctx.beginPath(); ctx.roundRect(-11, -7, 22, 14, 2.5);
        ctx.fillStyle = '#c6812c'; ctx.fill(); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.25; ctx.stroke();
        ctx.fillStyle = '#fffdf9'; ctx.fillRect(-9, -2, 18, 7.5); ctx.strokeRect(-9, -2, 18, 7.5);
        ctx.fillStyle = '#2c2a26';
        for (const x of [-6.8, -3.5, 0.8, 4.1]) ctx.fillRect(x, -2, 2.1, 4.5);
      },
    },
    {
      id: 'chiptune', name: 'Chiptune', color: '#84a37b', accent: '#45356b',
      drawIcon(ctx) {
        ctx.beginPath(); ctx.roundRect(-7.5, -10.5, 15, 21, 2.4);
        ctx.fillStyle = '#ebe3d4'; ctx.fill(); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.25; ctx.stroke();
        ctx.fillStyle = '#84a37b'; ctx.fillRect(-5, -8, 10, 7.2); ctx.strokeRect(-5, -8, 10, 7.2);
        ctx.fillStyle = '#2c2a26'; ctx.fillRect(-5, 3, 4.2, 1.8); ctx.fillRect(-3.8, 1.8, 1.8, 4.2);
        ctx.fillStyle = '#e04f33';
        ctx.beginPath(); ctx.arc(3.8, 3.2, 1.4, 0, Math.PI * 2); ctx.arc(1.5, 5.4, 1.4, 0, Math.PI * 2); ctx.fill();
      },
    },
    {
      id: 'brass', name: 'Brass Horn', color: '#df9b30', accent: '#f2da6d',
      drawIcon(ctx) {
        ctx.save(); ctx.rotate(-0.4);
        ctx.beginPath(); ctx.roundRect(-9, -2.5, 13, 5, 2);
        ctx.fillStyle = '#e8b93c'; ctx.fill(); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.2; ctx.stroke();
        drawTokenPoly(ctx, [[3, -2], [11, -6.5], [11, 6.5], [3, 2]], '#f2da6d');
        ctx.fillStyle = '#c6812c';
        for (const x of [-5, -2.5, 0]) ctx.fillRect(x, -5.2, 1.6, 2.8);
        ctx.restore();
      },
    },
    {
      id: 'guitar', name: 'Acoustic Guitar', color: '#c05834', accent: '#f7f1e3',
      drawIcon(ctx) {
        ctx.save(); ctx.rotate(-0.7);
        ctx.beginPath(); ctx.arc(-4.5, 1.5, 5.4, 0, Math.PI * 2); ctx.arc(1, 0, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#c6812c'; ctx.fill(); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#5c4628'; ctx.fillRect(3.5, -1.6, 9, 3.2); ctx.strokeRect(3.5, -1.6, 9, 3.2);
        ctx.beginPath(); ctx.arc(-2.5, 0.8, 1.9, 0, Math.PI * 2); ctx.fillStyle = '#2c2a26'; ctx.fill();
        ctx.restore();
      },
    },
    {
      id: 'bass', name: 'Upright Bass', color: '#7c2f1b', accent: '#c6812c',
      drawIcon(ctx) {
        ctx.save(); ctx.rotate(-0.55);
        ctx.beginPath(); ctx.ellipse(-3, 2, 6.2, 5, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#8b4328'; ctx.fill(); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.fillStyle = '#2c2a26'; ctx.fillRect(2, -1.4, 10, 2.8);
        ctx.strokeStyle = '#f2da6d'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(-7, 1); ctx.lineTo(11, -0.4); ctx.moveTo(-7, 2.6); ctx.lineTo(11, 0.8); ctx.stroke();
        ctx.restore();
      },
    },
    {
      id: 'musicbox', name: 'Music Box', color: '#e8b93c', accent: '#fffdf9',
      drawIcon(ctx) {
        ctx.beginPath();
        for (let i = 0; i < 10; i += 1) {
          const r = i % 2 === 0 ? 10.5 : 4.6;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = '#e8b93c'; ctx.fill(); ctx.strokeStyle = '#805d28'; ctx.lineWidth = 1.3; ctx.stroke();
        ctx.beginPath(); ctx.arc(-2.5, -2.5, 1.8, 0, Math.PI * 2); ctx.fillStyle = '#fffdf9'; ctx.fill();
      },
    },
    {
      id: 'organ', name: 'Pipe Organ', color: '#805d28', accent: '#df9b30',
      drawIcon(ctx) {
        ctx.fillStyle = '#df9b30'; ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.05;
        const pipes = [[-7, 8], [-4.2, 11], [-1.4, 13.5], [1.4, 13.5], [4.2, 11], [7, 8]];
        for (const [x, h] of pipes) {
          ctx.fillRect(x - 1.2, 2 - h, 2.4, h);
          ctx.strokeRect(x - 1.2, 2 - h, 2.4, h);
        }
        ctx.fillStyle = '#8b4328'; ctx.fillRect(-9.5, 2, 19, 7.5); ctx.strokeRect(-9.5, 2, 19, 7.5);
        ctx.fillStyle = '#fffdf9'; ctx.fillRect(-6.5, 4, 13, 3.2);
      },
    },
    {
      id: 'drums', name: 'Drum Kit', color: '#e04f33', accent: '#f7f1e3',
      drawIcon(ctx) {
        ctx.beginPath(); ctx.arc(0, 2.5, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = '#f7f1e3'; ctx.fill(); ctx.strokeStyle = '#c05834'; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.fillStyle = '#e8b93c'; ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(-8, -5.5, 4.4, 1.6, -0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(8, -5.5, 4.4, 1.6, 0.15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(-8, 9); ctx.moveTo(8, -4); ctx.lineTo(8, 9); ctx.stroke();
      },
    },
    {
      id: 'woodblock', name: 'Woodblock', color: '#9c6334', accent: '#d9a466',
      drawIcon(ctx) {
        drawTokenPoly(ctx, [[-10, 0], [3, -7], [11, -3], [-2, 4]], '#c6812c');
        drawTokenPoly(ctx, [[-10, 0], [-2, 4], [-2, 9], [-10, 5]], '#8b4328');
        drawTokenPoly(ctx, [[-2, 4], [11, -3], [11, 2], [-2, 9]], '#a65d2e');
        ctx.fillStyle = '#2c2a26'; ctx.fillRect(-8, 2.4, 4.5, 1.8);
      },
    },
    {
      id: 'dog', name: 'Undo Dog', color: '#fbf6ee', accent: '#c78b4a',
      drawIcon(ctx) {
        drawTokenPoly(ctx, [[-7, -2], [-9, -10], [-3, -5], [3, -5], [9, -10], [7, -2], [9, 3], [5, 8], [-5, 8], [-9, 3]], '#fbf6ee');
        drawTokenPoly(ctx, [[-8.2, -8.5], [-4.2, -5.2], [-6.8, -2.8]], '#c78b4a', '#2c2a26', 1);
        drawTokenPoly(ctx, [[8.2, -8.5], [4.2, -5.2], [6.8, -2.8]], '#c78b4a', '#2c2a26', 1);
        ctx.fillStyle = '#2c2a26';
        ctx.beginPath(); ctx.arc(-2.6, 0, 1.3, 0, Math.PI * 2); ctx.arc(2.6, 0, 1.3, 0, Math.PI * 2); ctx.fill();
        drawTokenPoly(ctx, [[-1.6, 2.6], [1.6, 2.6], [0, 4.4]], '#2c2a26', null);
      },
    },
    {
      id: 'cat', name: 'Studio Cat', color: '#f7f1e3', accent: '#d4a373',
      drawIcon(ctx) {
        drawTokenPoly(ctx, [[-8, -2], [-8.5, -10], [-3, -6.5], [3, -6.5], [8.5, -10], [8, -2], [7, 7], [-7, 7]], '#f7f1e3');
        drawTokenPoly(ctx, [[-7, -8], [-4, -6], [-6.5, -4]], '#e8b9a0', null);
        drawTokenPoly(ctx, [[7, -8], [4, -6], [6.5, -4]], '#e8b9a0', null);
        ctx.fillStyle = '#2c2a26';
        ctx.beginPath(); ctx.arc(-2.8, 0.2, 1.25, 0, Math.PI * 2); ctx.arc(2.8, 0.2, 1.25, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-9, 1); ctx.lineTo(-5, 1.6); ctx.moveTo(-9, 3.5); ctx.lineTo(-5, 3);
        ctx.moveTo(9, 1); ctx.lineTo(5, 1.6); ctx.moveTo(9, 3.5); ctx.lineTo(5, 3); ctx.stroke();
      },
    },
    {
      id: 'bird', name: 'Bluebird', color: '#2f8187', accent: '#df9b30',
      drawIcon(ctx) {
        ctx.beginPath(); ctx.ellipse(-1, 1.5, 8.2, 6, -0.25, 0, Math.PI * 2);
        ctx.fillStyle = '#4e96b2'; ctx.fill(); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.2; ctx.stroke();
        ctx.beginPath(); ctx.arc(4.5, -4, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        drawTokenPoly(ctx, [[8.2, -4.6], [12, -3.4], [8.2, -2]], '#df9b30', '#2c2a26', 1);
        ctx.beginPath(); ctx.arc(5.4, -4.6, 1.15, 0, Math.PI * 2); ctx.fillStyle = '#2c2a26'; ctx.fill();
        ctx.beginPath(); ctx.ellipse(-1.5, 2.5, 4.5, 2.6, -0.2, 0, Math.PI * 2); ctx.fillStyle = '#f2da6d'; ctx.fill();
      },
    },
    {
      id: 'boing', name: 'Spring Boing', color: '#c6812c', accent: '#f2da6d',
      drawIcon(ctx) {
        ctx.save(); ctx.rotate(-0.65);
        ctx.strokeStyle = '#805d28'; ctx.lineWidth = 2.1; ctx.lineCap = 'round';
        for (let i = -2; i <= 2; i += 1) {
          ctx.beginPath(); ctx.ellipse(i * 3.5, 0, 2.2, 6.2, 0, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
      },
    },
    {
      id: 'bubble', name: 'Bubble Pop', color: '#8cc4d0', accent: '#e5b8d9',
      drawIcon(ctx) {
        const g = ctx.createRadialGradient(-3.5, -3.5, 1.5, 0, 0, 10.5);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.55, '#c7e5ee');
        g.addColorStop(0.85, '#e8cde0');
        g.addColorStop(1, '#9fb6c8');
        ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = '#7e97a8'; ctx.lineWidth = 1.15; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(-3.8, -3.8, 3, 1.7, -0.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fill();
      },
    },
  ]);

  const INSTRUMENT_BY_ID = Object.freeze(Object.fromEntries(INSTRUMENTS.map((v) => [v.id, v])));

  // --- 3 Original Built-In Demo Songs (100% original Blanc melodies) --------
  const DEMO_SONGS = Object.freeze([
    {
      id: 'demo-sunrise-stroll',
      title: 'Sunrise Stroll',
      timeSig: '4/4',
      bpm: 124,
      measures: 8,
      loop: true,
      notes: [
        // Measure 1 (C major sunny bounce)
        { step: 0, slot: 7, voice: 'marimba', accidental: 0 },
        { step: 0, slot: 11, voice: 'bass', accidental: 0 },
        { step: 0, slot: 11, voice: 'drums', accidental: 0 },
        { step: 1, slot: 5, voice: 'bird', accidental: 0 },
        { step: 2, slot: 4, voice: 'marimba', accidental: 0 },
        { step: 2, slot: 7, voice: 'drums', accidental: 0 },
        { step: 3, slot: 5, voice: 'musicbox', accidental: 0 },
        // Measure 2
        { step: 4, slot: 6, voice: 'marimba', accidental: 0 },
        { step: 4, slot: 8, voice: 'bass', accidental: 0 },
        { step: 4, slot: 11, voice: 'drums', accidental: 0 },
        { step: 5, slot: 4, voice: 'brass', accidental: 0 },
        { step: 6, slot: 7, voice: 'guitar', accidental: 0 },
        { step: 6, slot: 7, voice: 'drums', accidental: 0 },
        { step: 7, slot: 5, voice: 'guitar', accidental: 0 },
        // Measure 3
        { step: 8, slot: 4, voice: 'cat', accidental: 0 },
        { step: 8, slot: 9, voice: 'bass', accidental: 0 },
        { step: 8, slot: 11, voice: 'drums', accidental: 0 },
        { step: 9, slot: 6, voice: 'woodblock', accidental: 0 },
        { step: 10, slot: 7, voice: 'marimba', accidental: 0 },
        { step: 10, slot: 7, voice: 'drums', accidental: 0 },
        { step: 11, slot: 8, voice: 'dog', accidental: 0 },
        // Measure 4
        { step: 12, slot: 7, voice: 'marimba', accidental: 0 },
        { step: 12, slot: 10, voice: 'bass', accidental: 0 },
        { step: 12, slot: 11, voice: 'drums', accidental: 0 },
        { step: 13, slot: 5, voice: 'bird', accidental: 0 },
        { step: 14, slot: 3, voice: 'musicbox', accidental: 0 },
        { step: 14, slot: 7, voice: 'drums', accidental: 0 },
        { step: 15, slot: 2, voice: 'bubble', accidental: 0 },
        // Measure 5-8 upbeat resolution
        { step: 16, slot: 4, voice: 'marimba', accidental: 0 },
        { step: 16, slot: 11, voice: 'bass', accidental: 0 },
        { step: 17, slot: 2, voice: 'rhodes', accidental: 0 },
        { step: 18, slot: 3, voice: 'marimba', accidental: 0 },
        { step: 19, slot: 4, voice: 'bird', accidental: 0 },
        { step: 20, slot: 5, voice: 'rhodes', accidental: 0 },
        { step: 20, slot: 8, voice: 'bass', accidental: 0 },
        { step: 21, slot: 7, voice: 'guitar', accidental: 0 },
        { step: 22, slot: 6, voice: 'musicbox', accidental: 0 },
        { step: 23, slot: 5, voice: 'woodblock', accidental: 0 },
        { step: 24, slot: 4, voice: 'marimba', accidental: 0 },
        { step: 24, slot: 7, voice: 'rhodes', accidental: 0 },
        { step: 24, slot: 11, voice: 'bass', accidental: 0 },
        { step: 25, slot: 2, voice: 'musicbox', accidental: 0 },
        { step: 26, slot: 0, voice: 'bird', accidental: 0 },
        { step: 27, slot: 4, voice: 'bubble', accidental: 0 },
        { step: 28, slot: 4, voice: 'marimba', accidental: 0 },
        { step: 28, slot: 9, voice: 'rhodes', accidental: 0 },
        { step: 28, slot: 11, voice: 'bass', accidental: 0 },
        { step: 29, slot: 7, voice: 'dog', accidental: 0 },
        { step: 30, slot: 4, voice: 'musicbox', accidental: 0 },
      ],
    },
    {
      id: 'demo-porcelain-waltz',
      title: 'Porcelain Waltz (3/4)',
      timeSig: '3/4',
      bpm: 112,
      measures: 8,
      loop: true,
      notes: [
        { step: 0, slot: 11, voice: 'bass', accidental: 0 }, { step: 0, slot: 4, voice: 'musicbox', accidental: 0 },
        { step: 1, slot: 7, voice: 'rhodes', accidental: 0 }, { step: 2, slot: 5, voice: 'rhodes', accidental: 0 },
        { step: 3, slot: 9, voice: 'bass', accidental: 0 }, { step: 3, slot: 2, voice: 'musicbox', accidental: 0 },
        { step: 4, slot: 7, voice: 'rhodes', accidental: 0 }, { step: 5, slot: 4, voice: 'bird', accidental: 0 },
        { step: 6, slot: 8, voice: 'bass', accidental: 0 }, { step: 6, slot: 3, voice: 'musicbox', accidental: 0 },
        { step: 7, slot: 6, voice: 'rhodes', accidental: 0 }, { step: 8, slot: 5, voice: 'musicbox', accidental: 0 },
        { step: 9, slot: 10, voice: 'bass', accidental: 0 }, { step: 9, slot: 7, voice: 'organ', accidental: 0 },
        { step: 10, slot: 5, voice: 'guitar', accidental: 0 }, { step: 11, slot: 4, voice: 'guitar', accidental: 0 },
        { step: 12, slot: 11, voice: 'bass', accidental: 0 }, { step: 12, slot: 2, voice: 'musicbox', accidental: 0 },
        { step: 13, slot: 4, voice: 'rhodes', accidental: 0 }, { step: 14, slot: 3, voice: 'musicbox', accidental: 0 },
        { step: 15, slot: 8, voice: 'bass', accidental: 0 }, { step: 15, slot: 4, voice: 'musicbox', accidental: 0 },
        { step: 16, slot: 6, voice: 'guitar', accidental: 0 }, { step: 17, slot: 5, voice: 'bird', accidental: 0 },
        { step: 18, slot: 7, voice: 'bass', accidental: 0 }, { step: 18, slot: 5, voice: 'organ', accidental: 0 },
        { step: 19, slot: 7, voice: 'rhodes', accidental: 0 }, { step: 20, slot: 6, voice: 'musicbox', accidental: 0 },
        { step: 21, slot: 11, voice: 'bass', accidental: 0 }, { step: 21, slot: 4, voice: 'musicbox', accidental: 0 },
        { step: 21, slot: 7, voice: 'organ', accidental: 0 }, { step: 22, slot: 2, voice: 'bubble', accidental: 0 },
      ],
    },
    {
      id: 'demo-studio-hop',
      title: 'Studio Hop',
      timeSig: '4/4',
      bpm: 138,
      measures: 4,
      loop: true,
      notes: [
        { step: 0, slot: 4, voice: 'chiptune', accidental: 0 }, { step: 0, slot: 11, voice: 'drums', accidental: 0 },
        { step: 1, slot: 3, voice: 'chiptune', accidental: 0 }, { step: 2, slot: 2, voice: 'chiptune', accidental: 0 },
        { step: 2, slot: 7, voice: 'drums', accidental: 0 }, { step: 3, slot: 4, voice: 'boing', accidental: 0 },
        { step: 4, slot: 5, voice: 'chiptune', accidental: 0 }, { step: 4, slot: 11, voice: 'drums', accidental: 0 },
        { step: 5, slot: 4, voice: 'chiptune', accidental: 0 }, { step: 6, slot: 7, voice: 'brass', accidental: 0 },
        { step: 6, slot: 7, voice: 'drums', accidental: 0 }, { step: 7, slot: 5, voice: 'woodblock', accidental: 0 },
        { step: 8, slot: 6, voice: 'chiptune', accidental: 0 }, { step: 8, slot: 11, voice: 'drums', accidental: 0 },
        { step: 9, slot: 4, voice: 'dog', accidental: 0 }, { step: 10, slot: 2, voice: 'chiptune', accidental: 0 },
        { step: 10, slot: 7, voice: 'drums', accidental: 0 }, { step: 11, slot: 0, voice: 'musicbox', accidental: 0 },
        { step: 12, slot: 4, voice: 'chiptune', accidental: 0 }, { step: 12, slot: 7, voice: 'brass', accidental: 0 },
        { step: 12, slot: 11, voice: 'drums', accidental: 0 }, { step: 14, slot: 4, voice: 'cat', accidental: 0 },
        { step: 15, slot: 2, voice: 'bubble', accidental: 0 },
      ],
    },
  ]);

  function sanitizeSong(raw) {
    const timeSig = raw?.timeSig === '3/4' ? '3/4' : '4/4';
    const bpm = Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(Number(raw?.bpm) || 124)));
    const measures = Math.max(4, Math.min(MAX_MEASURES, Math.round(Number(raw?.measures) || DEFAULT_MEASURES)));
    const maxStep = measures * stepsPerMeasure(timeSig);
    const notes = [];
    const counts = new Map();
    if (Array.isArray(raw?.notes)) {
      for (const n of raw.notes) {
        const step = Math.round(Number(n?.step));
        const slot = Math.round(Number(n?.slot));
        const voice = typeof n?.voice === 'string' && INSTRUMENT_BY_ID[n.voice] ? n.voice : null;
        if (!voice || step < 0 || step >= maxStep || slot < 0 || slot >= STAFF_PITCHES.length) continue;
        const c = counts.get(step) || 0;
        if (c >= MAX_POLYPHONY) continue;
        const acc = n.accidental > 0 ? 1 : n.accidental < 0 ? -1 : 0;
        if (notes.some((ex) => ex.step === step && ex.slot === slot && ex.voice === voice)) continue;
        notes.push({ step, slot, voice, accidental: acc });
        counts.set(step, c + 1);
      }
    }
    return {
      id: typeof raw?.id === 'string' && raw.id.length <= 64 ? raw.id : null,
      title: typeof raw?.title === 'string' ? raw.title.trim().slice(0, 64) : 'Untitled Tune',
      timeSig,
      bpm,
      measures,
      loop: raw?.loop !== false,
      notes,
    };
  }

  // --- Pure Undoable Staff Controller --------------------------------------
  function createStaffController(initialSong = DEMO_SONGS[0]) {
    let song = sanitizeSong(initialSong);
    const undoStack = [];
    const redoStack = [];
    const MAX_HISTORY = 50;

    function cloneNotes(list) {
      return list.map((n) => ({ ...n }));
    }

    function snapshot() {
      undoStack.push({
        timeSig: song.timeSig,
        bpm: song.bpm,
        measures: song.measures,
        notes: cloneNotes(song.notes),
      });
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack.length = 0;
    }

    function placeNote({ step, slot, voice, accidental = 0 }) {
      const spm = stepsPerMeasure(song.timeSig);
      const maxStep = song.measures * spm;
      const st = Math.round(step);
      const sl = Math.round(slot);
      if (!INSTRUMENT_BY_ID[voice] || st < 0 || st >= maxStep || sl < 0 || sl >= STAFF_PITCHES.length) {
        return { ok: false, reason: 'bounds' };
      }
      const acc = accidental > 0 ? 1 : accidental < 0 ? -1 : 0;
      const existingIdx = song.notes.findIndex((n) => n.step === st && n.slot === sl && n.voice === voice);
      if (existingIdx >= 0) {
        snapshot();
        if (song.notes[existingIdx].accidental === acc) {
          song.notes.splice(existingIdx, 1);
          return { ok: true, action: 'removed' };
        }
        song.notes[existingIdx].accidental = acc;
        return { ok: true, action: 'updated' };
      }
      const colNotes = song.notes.filter((n) => n.step === st);
      if (colNotes.length >= MAX_POLYPHONY) return { ok: false, reason: 'polyphony' };
      snapshot();
      song.notes.push({ step: st, slot: sl, voice, accidental: acc });
      return { ok: true, action: 'added' };
    }

    function removeNote({ step, slot, voice = null }) {
      const st = Math.round(step);
      const sl = Math.round(slot);
      const idx = voice
        ? song.notes.findIndex((n) => n.step === st && n.slot === sl && n.voice === voice)
        : song.notes.findLastIndex((n) => n.step === st && n.slot === sl);
      if (idx < 0) return false;
      snapshot();
      song.notes.splice(idx, 1);
      return true;
    }

    function clearStaff() {
      if (!song.notes.length) return false;
      snapshot();
      song.notes = [];
      return true;
    }

    function undo() {
      if (!undoStack.length) return false;
      redoStack.push({ timeSig: song.timeSig, bpm: song.bpm, measures: song.measures, notes: cloneNotes(song.notes) });
      const prev = undoStack.pop();
      song.timeSig = prev.timeSig;
      song.bpm = prev.bpm;
      song.measures = prev.measures;
      song.notes = prev.notes;
      return true;
    }

    function redo() {
      if (!redoStack.length) return false;
      undoStack.push({ timeSig: song.timeSig, bpm: song.bpm, measures: song.measures, notes: cloneNotes(song.notes) });
      const next = redoStack.pop();
      song.timeSig = next.timeSig;
      song.bpm = next.bpm;
      song.measures = next.measures;
      song.notes = next.notes;
      return true;
    }

    function setTimeSig(timeSig) {
      const next = timeSig === '3/4' ? '3/4' : '4/4';
      if (next === song.timeSig) return false;
      snapshot();
      song.timeSig = next;
      const limit = song.measures * stepsPerMeasure(next);
      song.notes = song.notes.filter((n) => n.step < limit);
      return true;
    }

    function setBpm(bpm) {
      song.bpm = Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(Number(bpm) || 124)));
      return song.bpm;
    }

    function setMeasures(measures) {
      const next = Math.max(4, Math.min(MAX_MEASURES, Math.round(Number(measures) || DEFAULT_MEASURES)));
      if (next === song.measures) return false;
      snapshot();
      song.measures = next;
      const limit = next * stepsPerMeasure(song.timeSig);
      song.notes = song.notes.filter((n) => n.step < limit);
      return true;
    }

    function setLoop(loop) {
      song.loop = Boolean(loop);
    }

    function loadSong(next) {
      snapshot();
      song = sanitizeSong(next);
      return song;
    }

    function totalSteps() {
      return song.measures * stepsPerMeasure(song.timeSig);
    }

    function lastActiveStep() {
      const spm = stepsPerMeasure(song.timeSig);
      if (!song.notes.length) return spm * 4 - 1;
      const maxNoteStep = song.notes.reduce((m, n) => Math.max(m, n.step), 0);
      return Math.ceil((maxNoteStep + 1) / spm) * spm - 1;
    }

    return {
      getSong: () => ({ ...song, notes: cloneNotes(song.notes) }),
      notesAtStep: (step) => song.notes.filter((n) => n.step === step),
      placeNote,
      removeNote,
      clearStaff,
      undo,
      redo,
      canUndo: () => undoStack.length > 0,
      canRedo: () => redoStack.length > 0,
      setTimeSig,
      setBpm,
      setMeasures,
      setLoop,
      loadSong,
      totalSteps,
      lastActiveStep,
    };
  }

  // --- 15-Voice Pure Web Audio Synthesizer ---------------------------------
  const noiseCache = new WeakMap();

  function getNoiseBuffer(ctx) {
    let buf = noiseCache.get(ctx);
    if (buf) return buf;
    const len = Math.floor((ctx.sampleRate || 44100) * 0.4);
    buf = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
    const data = buf.getChannelData(0);
    let seed = 1337;
    for (let i = 0; i < len; i += 1) {
      seed = (seed * 16807) % 2147483647;
      data[i] = ((seed - 1) / 1073741823) - 1;
    }
    noiseCache.set(ctx, buf);
    return buf;
  }

  function makeGain(ctx, dest, peak, start, attack, release) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, start + attack + release);
    g.connect(dest);
    return g;
  }

  /** Synthesize one note of any of the 15 voices onto any BaseAudioContext. */
  function synthesizeVoice(ctx, dest, voiceId, freq, startTime, duration = 0.28, volume = 0.2) {
    const t = Math.max(0, startTime);
    const f = Math.max(40, Math.min(4800, freq));
    const dur = Math.max(0.08, duration);

    switch (voiceId) {
      case 'marimba': {
        const g = makeGain(ctx, dest, volume * 0.9, t, 0.005, dur * 0.9);
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        o1.type = 'sine'; o1.frequency.setValueAtTime(f, t);
        o2.type = 'sine'; o2.frequency.setValueAtTime(f * 4, t);
        g2.gain.setValueAtTime(0.28, t);
        g2.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        o1.connect(g); o2.connect(g2); g2.connect(g);
        o1.start(t); o2.start(t); o1.stop(t + dur); o2.stop(t + 0.07);
        return true;
      }
      case 'rhodes': {
        const g = makeGain(ctx, dest, volume * 0.85, t, 0.008, dur * 1.45);
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain();
        o1.type = 'sine'; o1.frequency.setValueAtTime(f, t);
        o2.type = 'triangle'; o2.frequency.setValueAtTime(f * 2, t);
        g2.gain.setValueAtTime(0.32, t);
        g2.gain.exponentialRampToValueAtTime(0.01, t + dur * 0.5);
        o1.connect(g); o2.connect(g2); g2.connect(g);
        o1.start(t); o2.start(t); o1.stop(t + dur * 1.5); o2.stop(t + dur * 0.6);
        return true;
      }
      case 'chiptune': {
        const g = makeGain(ctx, dest, volume * 0.55, t, 0.004, dur * 0.85);
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.setValueAtTime(f, t);
        o.frequency.setValueAtTime(f * 1.006, t + dur * 0.35);
        o.connect(g); o.start(t); o.stop(t + dur * 0.9);
        return true;
      }
      case 'brass': {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(f * 1.6, t);
        filter.frequency.exponentialRampToValueAtTime(Math.min(5400, f * 5.2), t + 0.05);
        filter.frequency.exponentialRampToValueAtTime(f * 2.1, t + dur * 1.1);
        const g = makeGain(ctx, dest, volume * 0.65, t, 0.028, dur * 1.05);
        const o = ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
        o.connect(filter); filter.connect(g);
        o.start(t); o.stop(t + dur * 1.15);
        return true;
      }
      case 'guitar': {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(Math.min(6000, f * 6), t);
        filter.frequency.exponentialRampToValueAtTime(f * 1.4, t + dur * 1.1);
        const g = makeGain(ctx, dest, volume * 0.78, t, 0.004, dur * 1.15);
        const o = ctx.createOscillator();
        o.type = 'triangle'; o.frequency.setValueAtTime(f, t);
        const o2 = ctx.createOscillator();
        o2.type = 'sawtooth'; o2.frequency.setValueAtTime(f, t);
        const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.32, t);
        o.connect(filter); o2.connect(g2); g2.connect(filter); filter.connect(g);
        o.start(t); o2.start(t); o.stop(t + dur * 1.2); o2.stop(t + dur * 1.2);
        return true;
      }
      case 'bass': {
        const sub = f * 0.5;
        const g = makeGain(ctx, dest, volume * 1.05, t, 0.008, dur * 1.15);
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.28, t);
        o1.type = 'sine'; o1.frequency.setValueAtTime(sub, t);
        o2.type = 'triangle'; o2.frequency.setValueAtTime(sub * 2, t);
        o1.connect(g); o2.connect(g2); g2.connect(g);
        o1.start(t); o2.start(t); o1.stop(t + dur * 1.25); o2.stop(t + dur * 0.7);
        return true;
      }
      case 'musicbox': {
        const hi = Math.min(4400, f * 2);
        const g = makeGain(ctx, dest, volume * 0.65, t, 0.003, dur * 1.65);
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.36, t);
        o1.type = 'sine'; o1.frequency.setValueAtTime(hi, t);
        o2.type = 'sine'; o2.frequency.setValueAtTime(hi * 2.756, t);
        o1.connect(g); o2.connect(g2); g2.connect(g);
        o1.start(t); o2.start(t); o1.stop(t + dur * 1.7); o2.stop(t + dur * 0.55);
        return true;
      }
      case 'organ': {
        const g = makeGain(ctx, dest, volume * 0.62, t, 0.015, dur * 1.15);
        for (const [mult, amp] of [[1, 0.65], [2, 0.35], [3, 0.18]]) {
          const o = ctx.createOscillator();
          const og = ctx.createGain();
          o.type = 'sine'; o.frequency.setValueAtTime(f * mult, t);
          og.gain.setValueAtTime(amp, t);
          o.connect(og); og.connect(g);
          o.start(t); o.stop(t + dur * 1.2);
        }
        return true;
      }
      case 'drums': {
        if (f < 330) {
          // Kick drum
          const g = makeGain(ctx, dest, volume * 1.15, t, 0.004, 0.22);
          const o = ctx.createOscillator();
          o.type = 'sine';
          o.frequency.setValueAtTime(148, t);
          o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
          o.connect(g); o.start(t); o.stop(t + 0.24);
        } else if (f < 560) {
          // Snare drum (filtered noise + body tone)
          const src = ctx.createBufferSource();
          src.buffer = getNoiseBuffer(ctx);
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass'; bp.frequency.setValueAtTime(1850, t);
          const gn = makeGain(ctx, dest, volume * 0.78, t, 0.003, 0.15);
          src.connect(bp); bp.connect(gn); src.start(t); src.stop(t + 0.16);
          const o = ctx.createOscillator();
          const go = makeGain(ctx, dest, volume * 0.45, t, 0.003, 0.09);
          o.type = 'triangle'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(125, t + 0.08);
          o.connect(go); o.start(t); o.stop(t + 0.1);
        } else {
          // Crisp hi-hat / cymbal
          const src = ctx.createBufferSource();
          src.buffer = getNoiseBuffer(ctx);
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass'; hp.frequency.setValueAtTime(6200, t);
          const gn = makeGain(ctx, dest, volume * 0.55, t, 0.002, 0.085);
          src.connect(hp); hp.connect(gn); src.start(t); src.stop(t + 0.095);
        }
        return true;
      }
      case 'woodblock': {
        const g = makeGain(ctx, dest, volume * 0.9, t, 0.002, 0.085);
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f * 1.45, t);
        o.frequency.exponentialRampToValueAtTime(f * 1.32, t + 0.06);
        o.connect(g); o.start(t); o.stop(t + 0.095);
        return true;
      }
      case 'dog': {
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass'; filter.Q.setValueAtTime(2.6, t);
        filter.frequency.setValueAtTime(f * 2.1, t);
        filter.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.14);
        const g = makeGain(ctx, dest, volume * 0.85, t, 0.008, 0.16);
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f * 0.85, t);
        o.frequency.exponentialRampToValueAtTime(f * 1.18, t + 0.04);
        o.frequency.exponentialRampToValueAtTime(f * 0.68, t + 0.15);
        o.connect(filter); filter.connect(g);
        o.start(t); o.stop(t + 0.18);
        return true;
      }
      case 'cat': {
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass'; filter.Q.setValueAtTime(3.8, t);
        filter.frequency.setValueAtTime(f * 2.4, t);
        filter.frequency.exponentialRampToValueAtTime(f * 3.2, t + 0.09);
        filter.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.24);
        const g = makeGain(ctx, dest, volume * 0.78, t, 0.025, 0.24);
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f * 0.92, t);
        o.frequency.exponentialRampToValueAtTime(f * 1.16, t + 0.1);
        o.frequency.exponentialRampToValueAtTime(f * 0.84, t + 0.25);
        o.connect(filter); filter.connect(g);
        o.start(t); o.stop(t + 0.28);
        return true;
      }
      case 'bird': {
        const hi = Math.min(3600, f * 2);
        const g = makeGain(ctx, dest, volume * 0.62, t, 0.006, 0.17);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(hi * 0.92, t);
        o.frequency.exponentialRampToValueAtTime(hi * 1.24, t + 0.055);
        o.frequency.exponentialRampToValueAtTime(hi * 0.96, t + 0.11);
        o.frequency.exponentialRampToValueAtTime(hi * 1.18, t + 0.16);
        o.connect(g); o.start(t); o.stop(t + 0.19);
        return true;
      }
      case 'boing': {
        const g = makeGain(ctx, dest, volume * 0.75, t, 0.006, 0.28);
        const o = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(f * 0.65, t);
        o.frequency.exponentialRampToValueAtTime(f * 1.15, t + 0.11);
        o.frequency.exponentialRampToValueAtTime(f * 0.92, t + 0.27);
        lfo.type = 'sine'; lfo.frequency.setValueAtTime(22, t);
        lfoGain.gain.setValueAtTime(f * 0.14, t);
        lfo.connect(lfoGain); lfoGain.connect(o.frequency);
        o.connect(g);
        o.start(t); lfo.start(t); o.stop(t + 0.3); lfo.stop(t + 0.3);
        return true;
      }
      case 'bubble': {
        const g = makeGain(ctx, dest, volume * 0.8, t, 0.004, 0.11);
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(f * 0.65, t);
        o.frequency.exponentialRampToValueAtTime(Math.min(4400, f * 2.15), t + 0.095);
        o.connect(g); o.start(t); o.stop(t + 0.12);
        return true;
      }
      default:
        return false;
    }
  }

  // --- Pure-JS 16-bit PCM WAV Encoder & Offline Renderer -------------------
  function encodeWav16(samples, sampleRate = 44100) {
    const numSamples = samples.length;
    const dataBytes = numSamples * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i)); };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    writeStr(36, 'data');
    view.setUint32(40, dataBytes, true);

    let peak = 0;
    for (let i = 0; i < numSamples; i += 1) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    const scale = peak > 0.92 ? 0.92 / peak : 1;
    let offset = 44;
    for (let i = 0; i < numSamples; i += 1) {
      const clamped = Math.max(-1, Math.min(1, samples[i] * scale));
      view.setInt16(offset, clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767), true);
      offset += 2;
    }
    return new Uint8Array(buffer);
  }

  /** Render a full Blanc Canvas song into an offline 16-bit WAV Uint8Array + Blob. */
  async function renderSongToWav(songInput, { OfflineAudioContextClass, sampleRate = 44100 } = {}) {
    const song = sanitizeSong(songInput);
    const spm = stepsPerMeasure(song.timeSig);
    const stepSec = 60 / song.bpm;
    const maxStep = song.notes.length
      ? Math.ceil((song.notes.reduce((m, n) => Math.max(m, n.step), 0) + 1) / spm) * spm
      : spm * 4;
    const durationSec = Math.max(1, maxStep * stepSec + 0.75);
    const totalSamples = Math.ceil(durationSec * sampleRate);

    const OfflineCtx = OfflineAudioContextClass
      ?? (typeof window !== 'undefined' ? (window.OfflineAudioContext || window.webkitOfflineAudioContext) : null);

    let channelData;
    if (OfflineCtx) {
      const ctx = new OfflineCtx(1, totalSamples, sampleRate);
      for (const note of song.notes) {
        const freq = noteFrequency(note.slot, note.accidental);
        synthesizeVoice(ctx, ctx.destination, note.voice, freq, note.step * stepSec + 0.02, stepSec * 0.85, 0.22);
      }
      const rendered = await ctx.startRendering();
      channelData = rendered.getChannelData(0);
    } else {
      // Deterministic pure-JS fallback synthesizer (enables full WAV verification in Node tests).
      channelData = new Float32Array(totalSamples);
      for (const note of song.notes) {
        const freq = noteFrequency(note.slot, note.accidental);
        const startIdx = Math.floor((note.step * stepSec + 0.02) * sampleRate);
        const len = Math.floor(Math.min(0.32, stepSec * 0.85) * sampleRate);
        for (let i = 0; i < len && startIdx + i < totalSamples; i += 1) {
          const env = Math.min(1, i / 160) * Math.exp((-4.5 * i) / len);
          channelData[startIdx + i] += Math.sin((2 * Math.PI * freq * i) / sampleRate) * 0.2 * env;
        }
      }
    }

    const bytes = encodeWav16(channelData, sampleRate);
    const blob = typeof Blob !== 'undefined' ? new Blob([bytes], { type: 'audio/wav' }) : null;
    return { bytes, blob, durationSec, sampleRate };
  }

  // --- Interactive Canvas Staff Renderer & Lookahead Sequencer -------------
  function createMusicWorkspace({
    canvas,
    songCtrl,
    getSoundEnabled = () => true,
    isReducedMotion = () => false,
    onChange = () => {},
    onPlayStateChange = () => {},
  }) {
    const ctx = canvas.getContext('2d');
    const LEFT_GUTTER = 112;
    const COL_W = 54;
    let topPad = 70;
    let slotHeight = 16;

    let activeVoice = 'marimba';
    let accidental = 0; // 0 natural, 1 sharp, -1 flat
    let eraseMode = false;
    let scrollX = 0;
    let playing = false;
    let playStartAudioTime = 0;
    let nextStepIndex = 0;
    // The step length playStartAudioTime was laid out with.
    let anchoredStepSec = 0;
    let playheadStep = -1;
    let scheduleTimer = 0;
    let rafId = 0;
    let audioCtx = null;
    let masterGain = null;
    let externalDest = null;

    // Live touch/pointer drag-to-pitch state
    let dragPreview = null; // { pointerId, step, slot, voice, accidental }
    const activeTouches = new Map();
    let twoFingerScroll = null;

    function ensureAudio() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx || audioCtx.state === 'closed') {
        audioCtx = new Ctx();
        masterGain = audioCtx.createGain();
        masterGain.gain.setValueAtTime(0.9, audioCtx.currentTime);
        masterGain.connect(audioCtx.destination);
        if (externalDest) {
          try { masterGain.connect(externalDest); } catch { /* ignore */ }
        }
      }
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    }

    function previewPitch(voice, slot, acc = 0) {
      if (!getSoundEnabled()) return;
      const ac = ensureAudio();
      if (!ac) return;
      synthesizeVoice(ac, masterGain, voice, noteFrequency(slot, acc), ac.currentTime + 0.005, 0.24, 0.24);
    }

    function maxScrollX() {
      const totalCols = songCtrl.totalSteps();
      const totalWidth = LEFT_GUTTER + totalCols * COL_W + 40;
      const cssW = canvas.clientWidth || 960;
      return Math.max(0, totalWidth - cssW);
    }

    function setScrollX(next) {
      scrollX = Math.max(0, Math.min(maxScrollX(), next));
      render();
    }

    function stepToX(step) {
      return LEFT_GUTTER + step * COL_W + COL_W / 2 - scrollX;
    }

    function slotToY(slot) {
      return topPad + slot * slotHeight;
    }

    function hitTest(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < LEFT_GUTTER - 6) return null;
      const step = Math.floor((x - LEFT_GUTTER + scrollX) / COL_W);
      const slot = Math.round((y - topPad) / slotHeight);
      if (step < 0 || step >= songCtrl.totalSteps()) return null;
      const clampedSlot = Math.max(0, Math.min(STAFF_PITCHES.length - 1, slot));
      return { step, slot: clampedSlot, x, y };
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(320, Math.round(rect.width || 960));
      const h = Math.round(rect.height || 336);
      // Rendering and hit testing share the same pitch spacing, even on a
      // short staff. Leave room above for measure numbers and below for B3.
      slotHeight = Math.min(16, (h - 90) / (STAFF_PITCHES.length - 1));
      topPad = Math.round((h - 12 * slotHeight) / 2) + 16;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      render();
    }

    function drawTrebleClef(c, x, topY) {
      c.save();
      c.translate(x, topY + 62 * slotHeight / 16);
      c.scale(slotHeight / 16, slotHeight / 16);
      c.strokeStyle = effectiveDark() ? '#d4ad66' : '#5c4628';
      c.fillStyle = c.strokeStyle;
      c.lineWidth = 3.2;
      c.lineCap = 'round';
      // Stylized tactile treble clef curve
      c.beginPath();
      c.moveTo(4, -52);
      c.bezierCurveTo(18, -38, 12, -14, -4, 0);
      c.bezierCurveTo(-18, 12, -16, 36, 2, 36);
      c.bezierCurveTo(18, 36, 20, 14, 6, 8);
      c.bezierCurveTo(-5, 4, -8, 16, 0, 22);
      c.stroke();
      c.beginPath();
      c.moveTo(3, -52);
      c.quadraticCurveTo(-5, -36, 4, 48);
      c.quadraticCurveTo(2, 58, -7, 54);
      c.stroke();
      c.beginPath();
      c.arc(-7, 54, 3.2, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    function drawOrigamiDogPlayhead(c, x, y, bounce) {
      c.save();
      c.translate(x, y - bounce);
      c.scale(1.08, 1.08);
      INSTRUMENT_BY_ID.dog.drawIcon(c);
      c.restore();
    }

    // Dark exactly when paint.css is: a private tab, or the system in dark.
    const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    function effectiveDark() {
      const theme = document.documentElement.dataset.theme;
      return theme === 'dark' || theme === 'private' || (!theme && Boolean(darkQuery?.matches));
    }
    darkQuery?.addEventListener?.('change', () => render());

    function render() {
      const w = (canvas.clientWidth || 960);
      const h = (canvas.clientHeight || 336);
      const song = songCtrl.getSong();
      const spm = stepsPerMeasure(song.timeSig);
      const isDark = effectiveDark();

      ctx.clearRect(0, 0, w, h);

      // Soft warm sunrise mountain horizon along the bottom of the staff card (Mockup 4!)
      ctx.save();
      ctx.fillStyle = isDark ? 'rgba(212, 173, 102, 0.06)' : 'rgba(182, 152, 114, 0.12)';
      ctx.beginPath();
      ctx.moveTo(0, h);
      ctx.lineTo(0, h - 42);
      ctx.quadraticCurveTo(w * 0.16, h - 72, w * 0.34, h - 48);
      ctx.quadraticCurveTo(w * 0.52, h - 28, w * 0.72, h - 64);
      ctx.quadraticCurveTo(w * 0.88, h - 86, w, h - 50);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const staffLineColor = isDark ? 'rgba(244, 232, 212, 0.28)' : 'rgba(92, 70, 40, 0.45)';
      const beatGuideColor = isDark ? 'rgba(212, 173, 102, 0.12)' : 'rgba(128, 93, 40, 0.13)';
      const barlineColor = isDark ? 'rgba(212, 173, 102, 0.48)' : 'rgba(186, 142, 72, 0.65)';
      const labelColor = isDark ? 'rgba(244, 232, 212, 0.65)' : 'rgba(92, 70, 40, 0.72)';

      // 5 horizontal staff lines (slots 1, 3, 5, 7, 9)
      ctx.strokeStyle = staffLineColor;
      ctx.lineWidth = 1.25;
      for (const slot of [1, 3, 5, 7, 9]) {
        const y = slotToY(slot);
        ctx.beginPath();
        ctx.moveTo(22, y);
        ctx.lineTo(w - 20, y);
        ctx.stroke();
      }

      // Vertical beat guides & gold measure barlines
      ctx.save();
      ctx.beginPath();
      ctx.rect(LEFT_GUTTER - 6, 0, w - LEFT_GUTTER + 6, h);
      ctx.clip();

      const firstStep = Math.max(0, Math.floor((scrollX - 10) / COL_W));
      const lastStep = Math.min(songCtrl.totalSteps() - 1, firstStep + Math.ceil((w - LEFT_GUTTER) / COL_W) + 2);

      for (let step = firstStep; step <= lastStep; step += 1) {
        const colLeft = LEFT_GUTTER + step * COL_W - scrollX;
        const cx = colLeft + COL_W / 2;
        const isMeasureStart = step % spm === 0;

        if (isMeasureStart) {
          ctx.strokeStyle = barlineColor;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(colLeft, slotToY(0) - 10);
          ctx.lineTo(colLeft, slotToY(11) + 12);
          ctx.stroke();

          ctx.fillStyle = labelColor;
          ctx.font = '600 12px "Allo", sans-serif';
          ctx.fillText(`M${Math.floor(step / spm) + 1}`, colLeft + 8, topPad - 24);
        }

        // Subtle center-beat guide
        ctx.strokeStyle = beatGuideColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, slotToY(1));
        ctx.lineTo(cx, slotToY(9));
        ctx.stroke();
      }

      // Active playhead golden beam + Hopping Origami Undo Dog (Mockup 4!)
      if (playheadStep >= 0) {
        const px = stepToX(playheadStep);
        if (px >= LEFT_GUTTER - 24 && px <= w + 24) {
          const grad = ctx.createLinearGradient(0, topPad - 34, 0, slotToY(12) + 28);
          grad.addColorStop(0, 'rgba(208, 152, 62, 0)');
          grad.addColorStop(0.25, 'rgba(208, 152, 62, 0.85)');
          grad.addColorStop(0.75, 'rgba(208, 152, 62, 0.85)');
          grad.addColorStop(1, 'rgba(208, 152, 62, 0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(px, topPad - 34);
          ctx.lineTo(px, slotToY(12) + 28);
          ctx.stroke();

          const phase = playheadStep - Math.floor(playheadStep);
          const hop = isReducedMotion() ? 0 : Math.sin(phase * Math.PI) * 14;
          drawOrigamiDogPlayhead(ctx, px, topPad - 8, hop);
        }
      }

      // Placed notes
      const activeWholeStep = Math.floor(playheadStep);
      for (const note of song.notes) {
        if (note.step < firstStep - 1 || note.step > lastStep + 1) continue;
        const inst = INSTRUMENT_BY_ID[note.voice];
        if (!inst) continue;
        const nx = stepToX(note.step);
        const ny = slotToY(note.slot);
        const isHit = playing && note.step === activeWholeStep;

        // Ledger line for C4 / B3
        if (note.slot >= 11) {
          ctx.strokeStyle = staffLineColor;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(nx - 14, slotToY(11));
          ctx.lineTo(nx + 14, slotToY(11));
          ctx.stroke();
        }

        if (isHit) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(nx, ny, 19, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(223, 155, 48, 0.24)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(208, 152, 62, 0.8)';
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.translate(nx, ny);
        const sc = isHit && !isReducedMotion() ? 1.15 : 1;
        ctx.scale(sc, sc);
        inst.drawIcon(ctx);
        ctx.restore();

        if (note.accidental !== 0) {
          ctx.fillStyle = isDark ? '#f2da6d' : '#805d28';
          ctx.font = '700 13px "Allo", sans-serif';
          ctx.fillText(note.accidental > 0 ? '♯' : '♭', nx - 21, ny + 4);
        }
      }

      // Drag-to-pitch golden halo ring (Mockup 4!)
      if (dragPreview) {
        const inst = INSTRUMENT_BY_ID[dragPreview.voice];
        const nx = stepToX(dragPreview.step);
        const ny = slotToY(dragPreview.slot);
        ctx.save();
        ctx.beginPath();
        ctx.arc(nx, ny, 24, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? 'rgba(212, 173, 102, 0.22)' : 'rgba(255, 253, 249, 0.92)';
        ctx.fill();
        ctx.strokeStyle = '#d4a14c';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.translate(nx, ny);
        ctx.scale(1.15, 1.15);
        inst?.drawIcon(ctx);
        ctx.restore();

        ctx.fillStyle = isDark ? '#f2da6d' : '#805d28';
        ctx.font = '600 11px "Allo", sans-serif';
        const pitchLabel = STAFF_PITCHES[dragPreview.slot].note + (dragPreview.accidental > 0 ? '♯' : dragPreview.accidental < 0 ? '♭' : '');
        ctx.fillText(pitchLabel, nx - 12, ny - 30);
      }

      ctx.restore();

      // Fixed left margin mask + Treble Clef + Time Signature
      ctx.save();
      ctx.fillStyle = isDark ? '#24201b' : '#fffdf9';
      ctx.fillRect(0, 0, LEFT_GUTTER - 6, h - 55);
      // Redraw left segment of 5 staff lines cleanly over gutter
      ctx.strokeStyle = staffLineColor;
      ctx.lineWidth = 1.25;
      for (const slot of [1, 3, 5, 7, 9]) {
        const y = slotToY(slot);
        ctx.beginPath(); ctx.moveTo(22, y); ctx.lineTo(LEFT_GUTTER - 6, y); ctx.stroke();
      }
      drawTrebleClef(ctx, 48, topPad + 14);
      ctx.fillStyle = isDark ? '#e9dcc6' : '#3a2d1d';
      ctx.font = '700 28px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(song.timeSig === '3/4' ? '3' : '4', 88, slotToY(4) + 12);
      ctx.fillText('4', 88, slotToY(8) + 12);
      ctx.restore();
    }

    // --- Lookahead Playback Engine -----------------------------------------
    // A tempo change mid-song keeps the next unscheduled step at the time it
    // was due and spaces the following ones at the new tempo, so there's no
    // burst of late notes and no silent gap.
    function rebaseTempo(stepSec) {
      if (anchoredStepSec && anchoredStepSec !== stepSec) {
        const nextDue = playStartAudioTime + nextStepIndex * anchoredStepSec;
        playStartAudioTime = nextDue - nextStepIndex * stepSec;
      }
      anchoredStepSec = stepSec;
    }

    function schedulerTick() {
      if (!playing || !audioCtx) return;
      const song = songCtrl.getSong();
      const stepSec = 60 / song.bpm;
      rebaseTempo(stepSec);
      const endStep = songCtrl.lastActiveStep();
      const lookahead = 0.14;

      while (playStartAudioTime + nextStepIndex * stepSec < audioCtx.currentTime + lookahead) {
        if (nextStepIndex > endStep) {
          if (song.loop) {
            playStartAudioTime += (endStep + 1) * stepSec;
            nextStepIndex = 0;
          } else {
            stop();
            return;
          }
        }
        const when = playStartAudioTime + nextStepIndex * stepSec;
        if (getSoundEnabled()) {
          const notes = songCtrl.notesAtStep(nextStepIndex);
          for (const n of notes) {
            synthesizeVoice(audioCtx, masterGain, n.voice, noteFrequency(n.slot, n.accidental), when, stepSec * 0.85, 0.22);
          }
        }
        nextStepIndex += 1;
      }
    }

    function animLoop() {
      if (!playing || !audioCtx) return;
      const song = songCtrl.getSong();
      const stepSec = 60 / song.bpm;
      rebaseTempo(stepSec);
      const elapsed = (audioCtx.currentTime - playStartAudioTime) / stepSec;
      playheadStep = Math.max(0, elapsed);

      // Gently auto-scroll to keep the playhead in view
      const px = stepToX(playheadStep);
      const cssW = canvas.clientWidth || 960;
      if (px > cssW - 120) scrollX = Math.min(maxScrollX(), scrollX + (px - (cssW - 180)));
      else if (px < LEFT_GUTTER + 30 && scrollX > 0) scrollX = Math.max(0, scrollX - (LEFT_GUTTER + 60 - px));

      render();
      rafId = requestAnimationFrame(animLoop);
    }

    function play({ fromStart = false } = {}) {
      const ac = ensureAudio();
      if (!ac) return false;
      if (playing && !fromStart) return true;
      stop({ keepScroll: true });
      playing = true;
      nextStepIndex = 0;
      playheadStep = 0;
      playStartAudioTime = ac.currentTime + 0.04;
      anchoredStepSec = 60 / songCtrl.getSong().bpm;
      scheduleTimer = setInterval(schedulerTick, 25);
      schedulerTick();
      rafId = requestAnimationFrame(animLoop);
      onPlayStateChange(true);
      return true;
    }

    function stop({ keepScroll = false } = {}) {
      if (scheduleTimer) clearInterval(scheduleTimer);
      scheduleTimer = 0;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      const wasPlaying = playing;
      playing = false;
      playheadStep = -1;
      if (!keepScroll) scrollX = 0;
      render();
      if (wasPlaying) onPlayStateChange(false);
    }

    // --- Pointer & Touch Interaction (with Swipe Shield!) ------------------
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (e.pointerType === 'touch') {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size >= 2) {
          dragPreview = null;
          const pts = [...activeTouches.values()];
          twoFingerScroll = { lastMidX: (pts[0].x + pts[1].x) / 2 };
          render();
          return;
        }
      }
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const hit = hitTest(e.clientX, e.clientY);
      if (!hit) return;

      const isErase = eraseMode || e.button === 2 || e.button === 5 || (e.buttons & 32) !== 0;
      if (isErase) {
        if (songCtrl.removeNote({ step: hit.step, slot: hit.slot })) {
          onChange();
          render();
        }
        return;
      }

      dragPreview = { pointerId: e.pointerId, step: hit.step, slot: hit.slot, voice: activeVoice, accidental };
      previewPitch(activeVoice, hit.slot, accidental);
      render();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size >= 2 && twoFingerScroll) {
          const pts = [...activeTouches.values()];
          const midX = (pts[0].x + pts[1].x) / 2;
          setScrollX(scrollX - (midX - twoFingerScroll.lastMidX));
          twoFingerScroll.lastMidX = midX;
          return;
        }
      }
      if (!dragPreview || dragPreview.pointerId !== e.pointerId) return;
      const hit = hitTest(e.clientX, e.clientY);
      if (!hit) return;
      if (hit.slot !== dragPreview.slot || hit.step !== dragPreview.step) {
        dragPreview.step = hit.step;
        dragPreview.slot = hit.slot;
        previewPitch(dragPreview.voice, hit.slot, dragPreview.accidental);
        render();
      }
    });

    function finishPointer(e, cancel = false) {
      if (e.pointerType === 'touch') {
        activeTouches.delete(e.pointerId);
        if (activeTouches.size < 2) twoFingerScroll = null;
      }
      if (!dragPreview || dragPreview.pointerId !== e.pointerId) return;
      const placed = dragPreview;
      dragPreview = null;
      if (!cancel) {
        const res = songCtrl.placeNote(placed);
        if (res.ok) onChange();
      }
      render();
    }

    canvas.addEventListener('pointerup', (e) => finishPointer(e, false));
    canvas.addEventListener('pointercancel', (e) => finishPointer(e, true));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Swipe-navigation shield: route horizontal & vertical wheel to smooth staff scrolling.
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      setScrollX(scrollX + delta);
    }, { passive: false });

    return {
      resize,
      render,
      play,
      stop,
      isPlaying: () => playing,
      setVoice(id) { if (INSTRUMENT_BY_ID[id]) { activeVoice = id; previewPitch(id, 4, accidental); } },
      getVoice: () => activeVoice,
      setAccidental(acc) { accidental = acc > 0 ? 1 : acc < 0 ? -1 : 0; },
      getAccidental: () => accidental,
      setEraseMode(on) { eraseMode = Boolean(on); },
      isEraseMode: () => eraseMode,
      previewVoice(id) { if (INSTRUMENT_BY_ID[id]) previewPitch(id, 4, 0); },
      getAudioContext: () => ensureAudio(),
      connectAudioDestination(node) {
        externalDest = node || null;
        if (masterGain && externalDest) {
          try { masterGain.connect(externalDest); } catch { /* ignore */ }
        }
      },
      disconnectAudioDestination(node) {
        if (masterGain && node) {
          try { masterGain.disconnect(node); } catch { /* ignore */ }
        }
        if (externalDest === node) externalDest = null;
      },
    };
  }

  const exports = {
    MAX_MEASURES,
    DEFAULT_MEASURES,
    MAX_POLYPHONY,
    STAFF_PITCHES,
    INSTRUMENTS,
    INSTRUMENT_BY_ID,
    DEMO_SONGS,
    midiToFreq,
    noteFrequency,
    stepsPerMeasure,
    sanitizeSong,
    createStaffController,
    synthesizeVoice,
    encodeWav16,
    renderSongToWav,
    createMusicWorkspace,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintMusic = exports;
})();
