// Blanc Canvas v1 — 84 original procedural studio stamps across 8 categories,
// 16x16 Custom Stamp Maker pure grid engine (with Mirror H/V symmetry), and
// 8 crisp closed-region Coloring Book line-art templates.
// 100% original MIT artwork; zero copyrighted assets; pure logic testable in Node.
(() => {
  'use strict';

  const STAMP_CATEGORIES = Object.freeze([
    { id: 'nature', label: 'Nature' },
    { id: 'sky', label: 'Sky' },
    { id: 'animals', label: 'Creatures' },
    { id: 'studio', label: 'Studio' },
    { id: 'places', label: 'Places' },
    { id: 'retro', label: 'Retro' },
    { id: 'emblems', label: 'Emblems' },
    { id: 'marks', label: 'Marks' },
  ]);

  // Compact procedural drawing helpers for stamps in [-16..16] space.
  function pathPoly(ctx, pts, close = true) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    if (close) ctx.closePath();
  }

  function drawStar(ctx, cx, cy, outerR, innerR, points = 5) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i += 1) {
      const r = (i & 1) ? innerR : outerR;
      const a = (i * Math.PI) / points - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawHeart(ctx, cx, cy, s) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.72);
    ctx.bezierCurveTo(cx - s * 1.15, cy + s * 0.1, cx - s * 1.1, cy - s * 0.82, cx, cy - s * 0.22);
    ctx.bezierCurveTo(cx + s * 1.1, cy - s * 0.82, cx + s * 1.15, cy + s * 0.1, cx, cy + s * 0.72);
    ctx.closePath();
  }

  function fillAndStroke(ctx, fill, stroke = '#2c2a26', lw = 1.4) {
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }

  // 84 original built-in stamps (category, id, name, draw(ctx, primaryColor))
  const BUILTIN_STAMPS = Object.freeze([
    // --- Nature & Botanicals (12) ---
    { id: 'gingko', category: 'nature', name: 'Gingko Leaf', draw: (ctx, c) => {
      ctx.beginPath(); ctx.moveTo(0, 12); ctx.lineTo(0, 2); ctx.strokeStyle = '#5c4628'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 3); ctx.quadraticCurveTo(-13, 0, -10, -10); ctx.quadraticCurveTo(-4, -13, -1, -6);
      ctx.quadraticCurveTo(0, -10, 1, -6); ctx.quadraticCurveTo(4, -13, 10, -10); ctx.quadraticCurveTo(13, 0, 0, 3);
      fillAndStroke(ctx, '#e8b93c');
    } },
    { id: 'pine', category: 'nature', name: 'Pine Tree', draw: (ctx) => {
      ctx.fillStyle = '#7c5534'; ctx.fillRect(-2.5, 7, 5, 6);
      pathPoly(ctx, [[0, -13], [8, -2], [4.5, -2], [10, 4], [5.5, 4], [11, 9], [-11, 9], [-5.5, 4], [-10, 4], [-4.5, -2], [-8, -2]]);
      fillAndStroke(ctx, '#3f7d58');
    } },
    { id: 'daisy', category: 'nature', name: 'Daisy', draw: (ctx, c) => {
      for (let i = 0; i < 8; i += 1) {
        ctx.save(); ctx.rotate((i * Math.PI) / 4);
        ctx.beginPath(); ctx.ellipse(0, -8, 3.2, 5.5, 0, 0, Math.PI * 2);
        fillAndStroke(ctx, '#fffaf0', '#2c2a26', 1.1); ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, Math.PI * 2); fillAndStroke(ctx, '#e8b93c', '#2c2a26', 1.2);
    } },
    { id: 'tulip', category: 'nature', name: 'Tulip', draw: (ctx, c) => {
      ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(0, 1); ctx.strokeStyle = '#3f7d58'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-5, 8, 5, 2.2, -0.5, 0, Math.PI * 2); fillAndStroke(ctx, '#84a37b', '#2c2a26', 1.1);
      ctx.beginPath(); ctx.moveTo(-7, -10); ctx.lineTo(-3, -5); ctx.lineTo(0, -12); ctx.lineTo(3, -5); ctx.lineTo(7, -10);
      ctx.quadraticCurveTo(8, 2, 0, 3); ctx.quadraticCurveTo(-8, 2, -7, -10); fillAndStroke(ctx, c || '#e04f33');
    } },
    { id: 'mushroom', category: 'nature', name: 'Toadstool', draw: (ctx, c) => {
      ctx.beginPath(); ctx.roundRect(-4.5, 1, 9, 11, 3); fillAndStroke(ctx, '#f7f1e3');
      ctx.beginPath(); ctx.arc(0, 2, 11.5, Math.PI, 0); ctx.closePath(); fillAndStroke(ctx, c || '#e04f33');
      for (const [x, y, r] of [[-5, -4, 2.2], [4.5, -5.5, 1.9], [0, -8, 1.7]]) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#fffdf9'; ctx.fill();
      }
    } },
    { id: 'leaf', category: 'nature', name: 'Botanical Leaf', draw: (ctx) => {
      ctx.beginPath(); ctx.moveTo(-10, 10); ctx.quadraticCurveTo(-11, -7, 10, -11); ctx.quadraticCurveTo(10, 8, -10, 10);
      fillAndStroke(ctx, '#84a37b');
      ctx.beginPath(); ctx.moveTo(-11, 11); ctx.lineTo(7, -7); ctx.strokeStyle = '#225842'; ctx.lineWidth = 1.3; ctx.stroke();
    } },
    { id: 'acorn', category: 'nature', name: 'Acorn', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(0, 2, 8, 0, Math.PI); ctx.quadraticCurveTo(0, 13, 0, 13); ctx.closePath(); fillAndStroke(ctx, '#c6812c');
      ctx.beginPath(); ctx.ellipse(0, 1, 9.5, 4.5, 0, Math.PI, 0); ctx.closePath(); fillAndStroke(ctx, '#7c5534');
      ctx.beginPath(); ctx.moveTo(0, -3.5); ctx.quadraticCurveTo(2, -9, 5, -9); ctx.strokeStyle = '#5c4628'; ctx.lineWidth = 1.8; ctx.stroke();
    } },
    { id: 'blossom', category: 'nature', name: 'Cherry Blossom', draw: (ctx) => {
      for (let i = 0; i < 5; i += 1) {
        ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
        ctx.beginPath(); ctx.ellipse(0, -6.5, 4.5, 6, 0, 0, Math.PI * 2);
        fillAndStroke(ctx, '#f2c6d4', '#8e425e', 1.1); ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); fillAndStroke(ctx, '#e8b93c', '#8e425e', 1);
    } },
    { id: 'cactus', category: 'nature', name: 'Potted Succulent', draw: (ctx) => {
      pathPoly(ctx, [[-7, 3], [7, 3], [5, 12], [-5, 12]]); fillAndStroke(ctx, '#c05834');
      ctx.beginPath(); ctx.roundRect(-4, -10, 8, 13, 4); fillAndStroke(ctx, '#3f7d58');
      ctx.beginPath(); ctx.roundRect(-9.5, -6, 4.5, 6, 2); fillAndStroke(ctx, '#3f7d58');
      ctx.beginPath(); ctx.roundRect(5, -8, 4.5, 7, 2); fillAndStroke(ctx, '#3f7d58');
    } },
    { id: 'bamboo', category: 'nature', name: 'Bamboo Sprig', draw: (ctx) => {
      for (const y of [-10, -2, 6]) { ctx.beginPath(); ctx.roundRect(-2.5, y, 5, 7, 1.5); fillAndStroke(ctx, '#3f7d58'); }
      ctx.beginPath(); ctx.ellipse(7, -6, 5.5, 2, -0.4, 0, Math.PI * 2); fillAndStroke(ctx, '#84a37b', '#225842', 1.1);
      ctx.beginPath(); ctx.ellipse(-7, 1, 5.5, 2, 0.4, 0, Math.PI * 2); fillAndStroke(ctx, '#84a37b', '#225842', 1.1);
    } },
    { id: 'clover', category: 'nature', name: 'Four-Leaf Clover', draw: (ctx) => {
      for (let i = 0; i < 4; i += 1) {
        ctx.save(); ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
        ctx.beginPath(); ctx.arc(0, -5.5, 4.5, 0, Math.PI * 2); fillAndStroke(ctx, '#3f7d58', '#225842', 1.2); ctx.restore();
      }
      ctx.beginPath(); ctx.moveTo(0, 2); ctx.quadraticCurveTo(2, 10, 6, 13); ctx.strokeStyle = '#225842'; ctx.lineWidth = 1.8; ctx.stroke();
    } },
    { id: 'fern', category: 'nature', name: 'Fern Frond', draw: (ctx) => {
      ctx.beginPath(); ctx.moveTo(0, 13); ctx.quadraticCurveTo(-2, 0, 0, -12); ctx.strokeStyle = '#225842'; ctx.lineWidth = 1.6; ctx.stroke();
      for (let i = 0; i < 5; i += 1) {
        const y = 7 - i * 4;
        const w = 8 - i * 1.1;
        ctx.beginPath(); ctx.ellipse(-w * 0.55, y, w * 0.55, 1.8, -0.35, 0, Math.PI * 2); fillAndStroke(ctx, '#84a37b', '#225842', 1);
        ctx.beginPath(); ctx.ellipse(w * 0.55, y, w * 0.55, 1.8, 0.35, 0, Math.PI * 2); fillAndStroke(ctx, '#84a37b', '#225842', 1);
      }
    } },

    // --- Weather & Sky (10) ---
    { id: 'sunrise', category: 'sky', name: 'Blanc Sunrise', draw: (ctx) => {
      ctx.strokeStyle = '#c6812c'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (let i = 0; i <= 6; i += 1) {
        const a = Math.PI + (i * Math.PI) / 6;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 8.5, 4 + Math.sin(a) * 8.5);
        ctx.lineTo(Math.cos(a) * 12.5, 4 + Math.sin(a) * 12.5); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 4, 6.2, Math.PI, 0); ctx.closePath(); fillAndStroke(ctx, '#df9b30', '#805d28', 1.4);
      ctx.beginPath(); ctx.moveTo(-13, 4.5); ctx.lineTo(13, 4.5); ctx.strokeStyle = '#805d28'; ctx.lineWidth = 1.8; ctx.stroke();
    } },
    { id: 'moon', category: 'sky', name: 'Crescent Moon', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(0, 0, 10.5, 0.4, Math.PI * 1.85);
      ctx.quadraticCurveTo(-2, -1, 5, 9); ctx.closePath(); fillAndStroke(ctx, '#f2da6d', '#805d28', 1.3);
    } },
    { id: 'sun', category: 'sky', name: 'Golden Sun', draw: (ctx) => {
      ctx.strokeStyle = '#df9b30'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
      for (let i = 0; i < 12; i += 1) {
        const a = (i * Math.PI) / 6;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
        ctx.lineTo(Math.cos(a) * 12.5, Math.sin(a) * 12.5); ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(0, 0, 6.4, 0, Math.PI * 2); fillAndStroke(ctx, '#f2da6d', '#c6812c', 1.4);
    } },
    { id: 'cloud', category: 'sky', name: 'Soft Cloud', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(-6, 3, 5, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(-1, -2, 6, Math.PI, Math.PI * 2); ctx.arc(6.5, 2, 5.2, Math.PI * 1.5, Math.PI * 0.5);
      ctx.closePath(); fillAndStroke(ctx, '#fffdf9', '#6d7f8c', 1.4);
    } },
    { id: 'raincloud', category: 'sky', name: 'Rain Cloud', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(-6, -2, 4.6, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(0, -6, 5.6, Math.PI, Math.PI * 2); ctx.arc(6, -2, 4.6, Math.PI * 1.5, Math.PI * 0.5);
      ctx.closePath(); fillAndStroke(ctx, '#d4d7da', '#6d7f8c', 1.3);
      ctx.strokeStyle = '#2f6b97'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
      for (const x of [-5, 0, 5]) { ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x - 1.5, 11); ctx.stroke(); }
    } },
    { id: 'rainbow', category: 'sky', name: 'Rainbow Arc', draw: (ctx) => {
      const bands = [['#e04f33', 11.5], ['#e8b93c', 8.8], ['#3f7d58', 6.1], ['#2f6b97', 3.4]];
      for (const [col, r] of bands) {
        ctx.beginPath(); ctx.arc(0, 6, r, Math.PI, 0); ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.stroke();
      }
    } },
    { id: 'shooting-star', category: 'sky', name: 'Shooting Star', draw: (ctx) => {
      ctx.strokeStyle = '#df9b30'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-12, 8); ctx.quadraticCurveTo(-5, 3, 2, -1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-10, 11); ctx.quadraticCurveTo(-3, 6, 3, 2); ctx.stroke();
      drawStar(ctx, 5, -4, 7.5, 3.3, 5); fillAndStroke(ctx, '#f2da6d', '#805d28', 1.2);
    } },
    { id: 'twinkles', category: 'sky', name: 'Twinkle Cluster', draw: (ctx, c) => {
      for (const [x, y, r] of [[-2, -2, 8], [7, -7, 4], [6, 6, 4.5]]) {
        drawStar(ctx, x, y, r, r * 0.28, 4); fillAndStroke(ctx, c || '#e8b93c', '#805d28', 1);
      }
    } },
    { id: 'snowflake', category: 'sky', name: 'Snowflake', draw: (ctx) => {
      ctx.strokeStyle = '#2f6b97'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      for (let i = 0; i < 6; i += 1) {
        ctx.save(); ctx.rotate((i * Math.PI) / 3);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -11); ctx.moveTo(-3, -8); ctx.lineTo(0, -6); ctx.lineTo(3, -8); ctx.stroke();
        ctx.restore();
      }
    } },
    { id: 'wind', category: 'sky', name: 'Breeze Swirl', draw: (ctx, c) => {
      ctx.strokeStyle = c || '#2f8187'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-12, -3); ctx.lineTo(6, -3); ctx.arc(6, -6.5, 3.5, Math.PI / 2, -Math.PI * 0.8, true); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-9, 3); ctx.lineTo(9, 3); ctx.arc(9, 6.5, 3.5, -Math.PI / 2, Math.PI * 0.8); ctx.stroke();
    } },

    // --- Animals & Creatures (12) ---
    { id: 'origami-dog', category: 'animals', name: 'Origami Dog', draw: (ctx) => {
      pathPoly(ctx, [[-8, -3], [-10, -11], [-4, -7], [4, -7], [10, -11], [8, -3], [10, 2], [6, 6], [6, 11], [-6, 11], [-6, 6], [-10, 2]]);
      fillAndStroke(ctx, '#f7f1e3');
      pathPoly(ctx, [[-9.2, -9.8], [-5, -7], [-8, -4.5]]); ctx.fillStyle = '#c6812c'; ctx.fill();
      pathPoly(ctx, [[9.2, -9.8], [5, -7], [8, -4.5]]); ctx.fillStyle = '#c6812c'; ctx.fill();
      ctx.fillStyle = '#2c2a26';
      ctx.beginPath(); ctx.arc(-3.5, -1, 1.3, 0, Math.PI * 2); ctx.arc(3.5, -1, 1.3, 0, Math.PI * 2); ctx.fill();
      pathPoly(ctx, [[-1.6, 2], [1.6, 2], [0, 3.6]]); ctx.fill();
    } },
    { id: 'cat', category: 'animals', name: 'Ceramic Cat', draw: (ctx) => {
      pathPoly(ctx, [[-9, -2], [-9, -11], [-3, -6], [3, -6], [9, -11], [9, -2], [9, 6], [4, 10], [-4, 10], [-9, 6]]);
      fillAndStroke(ctx, '#f7f1e3');
      ctx.fillStyle = '#2c2a26';
      ctx.beginPath(); ctx.arc(-3.5, 0, 1.3, 0, Math.PI * 2); ctx.arc(3.5, 0, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#805d28'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-12, 2); ctx.lineTo(-6, 3); ctx.moveTo(-12, 5); ctx.lineTo(-6, 5);
      ctx.moveTo(12, 2); ctx.lineTo(6, 3); ctx.moveTo(12, 5); ctx.lineTo(6, 5); ctx.stroke();
    } },
    { id: 'songbird', category: 'animals', name: 'Songbird', draw: (ctx, c) => {
      ctx.beginPath(); ctx.ellipse(-1, 2, 9, 6.5, -0.2, 0, Math.PI * 2); fillAndStroke(ctx, c || '#2f8187');
      pathPoly(ctx, [[7, -1], [12, 1], [7, 3]]); fillAndStroke(ctx, '#e8b93c', '#2c2a26', 1.1);
      pathPoly(ctx, [[-9, 3], [-13, 0], [-11, 7]]); fillAndStroke(ctx, c || '#2f8187', '#2c2a26', 1.1);
      ctx.fillStyle = '#fffdf9'; ctx.beginPath(); ctx.arc(3.5, -1, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2c2a26'; ctx.beginPath(); ctx.arc(4, -1, 0.9, 0, Math.PI * 2); ctx.fill();
    } },
    { id: 'fox', category: 'animals', name: 'Studio Fox', draw: (ctx) => {
      pathPoly(ctx, [[0, 10], [-10, -2], [-9, -11], [-3, -6], [3, -6], [9, -11], [10, -2]]);
      fillAndStroke(ctx, '#e04f33');
      pathPoly(ctx, [[0, 10], [-7, 2], [0, 3], [7, 2]]); ctx.fillStyle = '#fffaf0'; ctx.fill();
      ctx.fillStyle = '#2c2a26';
      ctx.beginPath(); ctx.arc(-3.5, -1, 1.2, 0, Math.PI * 2); ctx.arc(3.5, -1, 1.2, 0, Math.PI * 2); ctx.arc(0, 8.5, 1.6, 0, Math.PI * 2); ctx.fill();
    } },
    { id: 'whale', category: 'animals', name: 'Paper Whale', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(-2, 2, 9, Math.PI, 0); ctx.lineTo(11, 2); ctx.quadraticCurveTo(11, 8, 4, 8);
      ctx.lineTo(-11, 8); ctx.closePath(); fillAndStroke(ctx, '#2f6b97');
      pathPoly(ctx, [[8, 2], [13, -4], [12, 2], [13, 5]]); fillAndStroke(ctx, '#2f6b97', '#2c2a26', 1.2);
      ctx.strokeStyle = '#2f8187'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-2, -7); ctx.quadraticCurveTo(-6, -12, -8, -10); ctx.moveTo(-2, -7); ctx.quadraticCurveTo(2, -12, 4, -10); ctx.stroke();
      ctx.fillStyle = '#fffdf9'; ctx.beginPath(); ctx.arc(-6, 3, 1.3, 0, Math.PI * 2); ctx.fill();
    } },
    { id: 'koi', category: 'animals', name: 'Koi Fish', draw: (ctx, c) => {
      ctx.beginPath(); ctx.ellipse(-1, 0, 9.5, 5, 0, 0, Math.PI * 2); fillAndStroke(ctx, '#fffaf0');
      ctx.beginPath(); ctx.arc(-3, -1, 3.2, 0, Math.PI * 2); ctx.fillStyle = c || '#e04f33'; ctx.fill();
      pathPoly(ctx, [[8, 0], [13, -5], [11.5, 0], [13, 5]]); fillAndStroke(ctx, c || '#e04f33', '#2c2a26', 1.1);
      ctx.fillStyle = '#2c2a26'; ctx.beginPath(); ctx.arc(-7, -1, 1.1, 0, Math.PI * 2); ctx.fill();
    } },
    { id: 'butterfly', category: 'animals', name: 'Butterfly', draw: (ctx, c) => {
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(s * 6, -4, 6.5, 5.5, s * 0.3, 0, Math.PI * 2); fillAndStroke(ctx, c || '#df9b30');
        ctx.beginPath(); ctx.ellipse(s * 5, 5, 4.8, 4.2, -s * 0.3, 0, Math.PI * 2); fillAndStroke(ctx, '#e8b93c');
      }
      ctx.beginPath(); ctx.roundRect(-1.5, -7, 3, 14, 1.5); fillAndStroke(ctx, '#2c2a26', '#2c2a26', 1);
    } },
    { id: 'bee', category: 'animals', name: 'Honeybee', draw: (ctx) => {
      ctx.beginPath(); ctx.ellipse(-2, -7, 4, 5.5, -0.3, 0, Math.PI * 2); fillAndStroke(ctx, '#fffdf9', '#6d7f8c', 1.1);
      ctx.beginPath(); ctx.ellipse(3, -7, 4, 5.5, 0.3, 0, Math.PI * 2); fillAndStroke(ctx, '#fffdf9', '#6d7f8c', 1.1);
      ctx.beginPath(); ctx.ellipse(0, 1, 9.5, 6, 0, 0, Math.PI * 2); fillAndStroke(ctx, '#e8b93c');
      ctx.fillStyle = '#2c2a26'; ctx.fillRect(-3, -4.5, 2.5, 11); ctx.fillRect(2, -4.5, 2.5, 11);
    } },
    { id: 'snail', category: 'animals', name: 'Garden Snail', draw: (ctx) => {
      ctx.beginPath(); ctx.ellipse(1, 7, 11, 3.5, 0, 0, Math.PI * 2); fillAndStroke(ctx, '#bfa582');
      ctx.beginPath(); ctx.arc(-2, 0, 7, 0, Math.PI * 2); fillAndStroke(ctx, '#c05834');
      ctx.beginPath(); ctx.arc(-2, 0, 3.5, 0, Math.PI * 1.7); ctx.strokeStyle = '#f7f1e3'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(8, 4); ctx.lineTo(10, -1); ctx.moveTo(10, 4); ctx.lineTo(12, 0); ctx.stroke();
    } },
    { id: 'duckling', category: 'animals', name: 'Duckling', draw: (ctx) => {
      ctx.beginPath(); ctx.ellipse(-1, 5, 8.5, 5.5, 0, 0, Math.PI * 2); fillAndStroke(ctx, '#f2da6d');
      ctx.beginPath(); ctx.arc(4, -3, 5, 0, Math.PI * 2); fillAndStroke(ctx, '#f2da6d');
      pathPoly(ctx, [[8.5, -3.5], [13, -2], [8.5, -0.5]]); fillAndStroke(ctx, '#e04f33', '#2c2a26', 1);
      ctx.fillStyle = '#2c2a26'; ctx.beginPath(); ctx.arc(5.5, -4, 1.1, 0, Math.PI * 2); ctx.fill();
    } },
    { id: 'owl', category: 'animals', name: 'Studio Owl', draw: (ctx) => {
      ctx.beginPath(); ctx.ellipse(0, 2, 8.5, 10, 0, 0, Math.PI * 2); fillAndStroke(ctx, '#bfa582');
      ctx.beginPath(); ctx.arc(-3.5, -2, 3.3, 0, Math.PI * 2); ctx.arc(3.5, -2, 3.3, 0, Math.PI * 2); fillAndStroke(ctx, '#fffdf9');
      ctx.fillStyle = '#2c2a26'; ctx.beginPath(); ctx.arc(-3.5, -2, 1.4, 0, Math.PI * 2); ctx.arc(3.5, -2, 1.4, 0, Math.PI * 2); ctx.fill();
      pathPoly(ctx, [[-1.5, 1], [1.5, 1], [0, 4]]); fillAndStroke(ctx, '#df9b30', '#2c2a26', 1);
    } },
    { id: 'dragon', category: 'animals', name: 'Paper Dragon', draw: (ctx, c) => {
      pathPoly(ctx, [[-11, 6], [-5, -8], [2, -4], [9, -10], [11, 0], [6, 8], [-4, 10]]);
      fillAndStroke(ctx, c || '#3f7d58');
      pathPoly(ctx, [[-2, -4], [4, -10], [5, -2]]); fillAndStroke(ctx, '#e8b93c', '#2c2a26', 1.1);
      ctx.fillStyle = '#fffdf9'; ctx.beginPath(); ctx.arc(-5, -3, 1.4, 0, Math.PI * 2); ctx.fill();
    } },

    // --- Studio & Stationery (10) ---
    { id: 'teacup', category: 'studio', name: 'Ceramic Teacup', draw: (ctx, c) => {
      ctx.beginPath(); ctx.arc(8, 2, 4, -Math.PI / 2, Math.PI / 2); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.beginPath(); ctx.roundRect(-9, -3, 17, 11, [2, 2, 7, 7]); fillAndStroke(ctx, c || '#f7f1e3');
      ctx.beginPath(); ctx.moveTo(-11, 10); ctx.lineTo(11, 10); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.strokeStyle = '#805d28'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-3, -6); ctx.quadraticCurveTo(-5, -9, -2, -12); ctx.moveTo(3, -6); ctx.quadraticCurveTo(1, -9, 4, -12); ctx.stroke();
    } },
    { id: 'pencil', category: 'studio', name: 'Wood Pencil', draw: (ctx) => {
      ctx.save(); ctx.rotate(-Math.PI / 4);
      ctx.beginPath(); ctx.roundRect(-11, -3, 17, 6, 1); fillAndStroke(ctx, '#e8b93c');
      pathPoly(ctx, [[6, -3], [12, 0], [6, 3]]); fillAndStroke(ctx, '#f7f1e3');
      ctx.fillStyle = '#e04f33'; ctx.fillRect(-13, -3, 3.5, 6);
      ctx.restore();
    } },
    { id: 'palette', category: 'studio', name: 'Paint Palette', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(0, 0, 10.5, 0.3, Math.PI * 2 - 0.1); ctx.quadraticCurveTo(3, 4, 9.5, 3);
      fillAndStroke(ctx, '#f7f1e3');
      for (const [x, y, col] of [[-5, -4, '#e04f33'], [0, -6, '#e8b93c'], [5, -3, '#3f7d58'], [-5, 3, '#2f6b97']]) {
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      }
    } },
    { id: 'notebook', category: 'studio', name: 'Sketchbook', draw: (ctx, c) => {
      ctx.beginPath(); ctx.roundRect(-9, -11, 18, 22, 2.5); fillAndStroke(ctx, c || '#2f6b97');
      ctx.fillStyle = '#fffdf9'; ctx.fillRect(-5, -6, 10, 6);
      ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.4;
      for (const y of [-7, -2, 3, 8]) { ctx.beginPath(); ctx.moveTo(-11, y); ctx.lineTo(-7, y); ctx.stroke(); }
    } },
    { id: 'paper-plane', category: 'studio', name: 'Paper Airplane', draw: (ctx) => {
      pathPoly(ctx, [[-12, 1], [12, -9], [3, 10], [-2, 3]]); fillAndStroke(ctx, '#fffdf9');
      ctx.beginPath(); ctx.moveTo(12, -9); ctx.lineTo(-2, 3); ctx.strokeStyle = '#805d28'; ctx.lineWidth = 1.3; ctx.stroke();
    } },
    { id: 'crane', category: 'studio', name: 'Origami Crane', draw: (ctx, c) => {
      pathPoly(ctx, [[-12, 3], [-2, -2], [3, -11], [6, -2], [12, 1], [3, 4], [0, 9], [-4, 4]]);
      fillAndStroke(ctx, c || '#f7f1e3');
      pathPoly(ctx, [[-3, -1], [4, -10], [3, 3]]); fillAndStroke(ctx, '#fffdf9', '#2c2a26', 1.1);
    } },
    { id: 'postage', category: 'studio', name: 'Postage Stamp', draw: (ctx, c) => {
      ctx.beginPath(); ctx.rect(-10, -11, 20, 22); fillAndStroke(ctx, '#fffdf9', '#2c2a26', 1.4);
      ctx.fillStyle = c || '#e04f33'; ctx.fillRect(-7, -8, 14, 16);
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fillStyle = '#f2da6d'; ctx.fill();
    } },
    { id: 'wax-seal', category: 'studio', name: 'Wax Seal', draw: (ctx, c) => {
      ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, Math.PI * 2); fillAndStroke(ctx, c || '#c05834', '#7c2f1b', 1.4);
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.strokeStyle = '#f7f1e3'; ctx.lineWidth = 1.2; ctx.stroke();
      drawStar(ctx, 0, 0, 4.2, 2, 5); ctx.fillStyle = '#f7f1e3'; ctx.fill();
    } },
    { id: 'lamp', category: 'studio', name: 'Desk Lamp', draw: (ctx) => {
      pathPoly(ctx, [[-8, 11], [8, 11], [6, 8], [-6, 8]]); fillAndStroke(ctx, '#2c2a26');
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(-4, 0); ctx.lineTo(3, -7); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 2; ctx.stroke();
      pathPoly(ctx, [[-1, -10], [10, -4], [4, 1], [-4, -5]]); fillAndStroke(ctx, '#e8b93c');
    } },
    { id: 'coffee-pot', category: 'studio', name: 'Pour-Over Kettle', draw: (ctx) => {
      pathPoly(ctx, [[-7, 10], [-5, -4], [5, -4], [7, 10]]); fillAndStroke(ctx, '#2c2a26');
      ctx.beginPath(); ctx.moveTo(-6, 6); ctx.quadraticCurveTo(-13, 2, -10, -5); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.beginPath(); ctx.arc(7, 2, 4, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -6, 2.2, 0, Math.PI * 2); fillAndStroke(ctx, '#c6812c');
    } },

    // --- Coastal & Places (10) ---
    { id: 'lighthouse', category: 'places', name: 'Lighthouse', draw: (ctx) => {
      pathPoly(ctx, [[-6, 12], [-4, -6], [4, -6], [6, 12]]); fillAndStroke(ctx, '#fffdf9');
      ctx.fillStyle = '#e04f33'; ctx.fillRect(-4.6, -2, 9.2, 4.2); ctx.fillRect(-5.4, 5, 10.8, 4.2);
      ctx.beginPath(); ctx.arc(0, -8, 4, Math.PI, 0); ctx.closePath(); fillAndStroke(ctx, '#e04f33');
      ctx.fillStyle = '#f2da6d'; ctx.fillRect(-3, -8, 6, 2.5);
    } },
    { id: 'sailboat', category: 'places', name: 'Sailboat', draw: (ctx, c) => {
      pathPoly(ctx, [[-11, 5], [11, 5], [7, 10], [-7, 10]]); fillAndStroke(ctx, c || '#2f6b97');
      pathPoly(ctx, [[0, 4], [0, -11], [9, 3]]); fillAndStroke(ctx, '#fffdf9');
      pathPoly(ctx, [[-1.5, 4], [-1.5, -7], [-8, 3]]); fillAndStroke(ctx, '#f7f1e3');
    } },
    { id: 'cabin', category: 'places', name: 'Cozy Cabin', draw: (ctx) => {
      ctx.fillStyle = '#ba662b'; ctx.fillRect(-8, -1, 16, 11); ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 1.3; ctx.strokeRect(-8, -1, 16, 11);
      pathPoly(ctx, [[-11, 0], [0, -10], [11, 0]]); fillAndStroke(ctx, '#6d7f8c');
      ctx.fillStyle = '#f2da6d'; ctx.fillRect(-5, 2, 4, 4); ctx.fillStyle = '#5c4628'; ctx.fillRect(2, 3, 4, 7);
    } },
    { id: 'observatory', category: 'places', name: 'Observatory', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(0, 0, 9, Math.PI, 0); ctx.lineTo(9, 10); ctx.lineTo(-9, 10); ctx.closePath(); fillAndStroke(ctx, '#d4d7da');
      ctx.strokeStyle = '#2c2a26'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(2, -4); ctx.lineTo(11, -11); ctx.stroke();
      ctx.fillStyle = '#6d7f8c'; ctx.fillRect(-3, 3, 6, 7);
    } },
    { id: 'torii', category: 'places', name: 'Torii Gate', draw: (ctx) => {
      ctx.fillStyle = '#e04f33';
      ctx.fillRect(-7.5, -6, 3, 17); ctx.fillRect(4.5, -6, 3, 17);
      ctx.fillRect(-10, -4, 20, 2.5);
      pathPoly(ctx, [[-12, -9], [12, -9], [10, -6.5], [-10, -6.5]]); fillAndStroke(ctx, '#e04f33', '#2c2a26', 1.1);
    } },
    { id: 'mountain', category: 'places', name: 'Mountain Peak', draw: (ctx) => {
      pathPoly(ctx, [[-13, 10], [-2, -10], [10, 10]]); fillAndStroke(ctx, '#6d7f8c');
      pathPoly(ctx, [[-2, -10], [-6, -3], [-2, -4], [2, -2]]); fillAndStroke(ctx, '#fffdf9', '#2c2a26', 1);
      pathPoly(ctx, [[1, 10], [7, -2], [13, 10]]); fillAndStroke(ctx, '#84a37b');
    } },
    { id: 'balloon', category: 'places', name: 'Hot Air Balloon', draw: (ctx, c) => {
      ctx.beginPath(); ctx.arc(0, -3, 8.5, 0, Math.PI * 2); fillAndStroke(ctx, c || '#e04f33');
      ctx.beginPath(); ctx.ellipse(0, -3, 3.6, 8.4, 0, 0, Math.PI * 2); fillAndStroke(ctx, '#f2da6d', '#2c2a26', 1.1);
      ctx.fillStyle = '#ba662b'; ctx.fillRect(-3, 8, 6, 4.5); ctx.strokeRect(-3, 8, 6, 4.5);
    } },
    { id: 'anchor', category: 'places', name: 'Anchor', draw: (ctx, c) => {
      ctx.strokeStyle = c || '#2f6b97'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(0, -8, 2.6, 0, Math.PI * 2); ctx.moveTo(0, -5); ctx.lineTo(0, 10);
      ctx.moveTo(-6, -2); ctx.lineTo(6, -2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 3, 8, 0.2, Math.PI - 0.2); ctx.stroke();
    } },
    { id: 'bridge', category: 'places', name: 'Arch Bridge', draw: (ctx) => {
      ctx.beginPath(); ctx.moveTo(-12, 8); ctx.lineTo(-12, 0); ctx.quadraticCurveTo(0, -8, 12, 0); ctx.lineTo(12, 8);
      ctx.lineTo(8, 8); ctx.arc(0, 8, 8, 0, Math.PI, true); ctx.closePath(); fillAndStroke(ctx, '#c05834');
    } },
    { id: 'lantern', category: 'places', name: 'Paper Lantern', draw: (ctx, c) => {
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 9.5, 0, 0, Math.PI * 2); fillAndStroke(ctx, c || '#e86a42');
      ctx.fillStyle = '#2c2a26'; ctx.fillRect(-4, -11, 8, 2.5); ctx.fillRect(-4, 8.5, 8, 2.5);
      ctx.strokeStyle = '#805d28'; ctx.lineWidth = 1;
      for (const y of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(-7.5, y); ctx.lineTo(7.5, y); ctx.stroke(); }
    } },

    // --- Retro & Playful (10) ---
    { id: 'floppy', category: 'retro', name: 'Floppy Disk', draw: (ctx, c) => {
      pathPoly(ctx, [[-10, -10], [7, -10], [10, -7], [10, 10], [-10, 10]]); fillAndStroke(ctx, c || '#2f6b97');
      ctx.fillStyle = '#d4d7da'; ctx.fillRect(-5, -10, 10, 7);
      ctx.fillStyle = '#fffdf9'; ctx.fillRect(-6, 1, 12, 9);
    } },
    { id: 'retro-pc', category: 'retro', name: 'Classic Computer', draw: (ctx) => {
      ctx.beginPath(); ctx.roundRect(-9, -11, 18, 20, 2); fillAndStroke(ctx, '#f7f1e3');
      ctx.fillStyle = '#2c2a26'; ctx.fillRect(-6.5, -8, 13, 9);
      ctx.fillStyle = '#84a37b'; ctx.fillRect(-5, -6.5, 10, 6);
      ctx.fillStyle = '#6d7f8c'; ctx.fillRect(0, 4, 6, 2);
    } },
    { id: 'vinyl', category: 'retro', name: 'Vinyl Record', draw: (ctx, c) => {
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); fillAndStroke(ctx, '#2c2a26');
      ctx.beginPath(); ctx.arc(0, 0, 4.3, 0, Math.PI * 2); fillAndStroke(ctx, c || '#e04f33', '#fffdf9', 0.9);
      ctx.beginPath(); ctx.arc(0, 0, 1.3, 0, Math.PI * 2); ctx.fillStyle = '#fffdf9'; ctx.fill();
    } },
    { id: 'cassette', category: 'retro', name: 'Cassette Tape', draw: (ctx, c) => {
      ctx.beginPath(); ctx.roundRect(-11, -7, 22, 14, 2); fillAndStroke(ctx, c || '#e8b93c');
      ctx.fillStyle = '#2c2a26'; ctx.fillRect(-8, -4, 16, 6);
      ctx.fillStyle = '#fffdf9';
      ctx.beginPath(); ctx.arc(-4, -1, 2, 0, Math.PI * 2); ctx.arc(4, -1, 2, 0, Math.PI * 2); ctx.fill();
    } },
    { id: 'handheld', category: 'retro', name: 'Pocket Synth', draw: (ctx) => {
      ctx.beginPath(); ctx.roundRect(-8, -11, 16, 22, 2.5); fillAndStroke(ctx, '#d4d7da');
      ctx.fillStyle = '#84a37b'; ctx.fillRect(-5.5, -8.5, 11, 7.5);
      ctx.fillStyle = '#2c2a26'; ctx.fillRect(-5, 3, 4, 1.8); ctx.fillRect(-3.9, 1.9, 1.8, 4);
      ctx.fillStyle = '#bf517b'; ctx.beginPath(); ctx.arc(4, 3, 1.6, 0, Math.PI * 2); ctx.arc(1.5, 5.5, 1.6, 0, Math.PI * 2); ctx.fill();
    } },
    { id: 'camera', category: 'retro', name: 'Film Camera', draw: (ctx) => {
      ctx.beginPath(); ctx.roundRect(-11, -6, 22, 14, 2.5); fillAndStroke(ctx, '#2c2a26');
      ctx.fillStyle = '#d4d7da'; ctx.fillRect(-11, -6, 22, 4.5);
      ctx.beginPath(); ctx.arc(1, 2, 4.8, 0, Math.PI * 2); fillAndStroke(ctx, '#6d7f8c', '#fffdf9', 1.4);
    } },
    { id: 'compass', category: 'retro', name: 'Compass Rose', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, Math.PI * 2); fillAndStroke(ctx, '#fffdf9');
      pathPoly(ctx, [[0, -8], [3, 0], [0, 8], [-3, 0]]); fillAndStroke(ctx, '#2c2a26');
      pathPoly(ctx, [[0, -8], [3, 0], [-3, 0]]); ctx.fillStyle = '#e04f33'; ctx.fill();
    } },
    { id: 'hourglass', category: 'retro', name: 'Hourglass', draw: (ctx) => {
      ctx.fillStyle = '#7c5534'; ctx.fillRect(-8, -11, 16, 2.5); ctx.fillRect(-8, 8.5, 16, 2.5);
      pathPoly(ctx, [[-6.5, -8.5], [6.5, -8.5], [1, 0], [6.5, 8.5], [-6.5, 8.5], [-1, 0]]); fillAndStroke(ctx, '#f2da6d');
    } },
    { id: 'key', category: 'retro', name: 'Brass Key', draw: (ctx) => {
      ctx.strokeStyle = '#c6812c'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(-6, 0, 4.5, 0, Math.PI * 2); ctx.moveTo(-1.5, 0); ctx.lineTo(11, 0);
      ctx.moveTo(7, 0); ctx.lineTo(7, 4); ctx.moveTo(10.5, 0); ctx.lineTo(10.5, 3); ctx.stroke();
    } },
    { id: 'rocket', category: 'retro', name: 'Paper Rocket', draw: (ctx) => {
      ctx.save(); ctx.rotate(Math.PI / 4);
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(7, -4, 5, 7); ctx.lineTo(-5, 7); ctx.quadraticCurveTo(-7, -4, 0, -12);
      fillAndStroke(ctx, '#fffdf9');
      pathPoly(ctx, [[-5, 2], [-9, 8], [-4, 7]]); fillAndStroke(ctx, '#e04f33');
      pathPoly(ctx, [[5, 2], [9, 8], [4, 7]]); fillAndStroke(ctx, '#e04f33');
      ctx.beginPath(); ctx.arc(0, -2, 2.6, 0, Math.PI * 2); fillAndStroke(ctx, '#2f8187');
      ctx.restore();
    } },

    // --- Music & Emblems (10) ---
    { id: 'eighth-note', category: 'emblems', name: 'Music Note', draw: (ctx, c) => {
      ctx.fillStyle = c || '#2c2a26'; ctx.strokeStyle = c || '#2c2a26'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(-3, 7, 4.2, 3.2, -0.35, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(0.8, 6); ctx.lineTo(0.8, -10); ctx.quadraticCurveTo(8, -8, 8, -2); ctx.stroke();
    } },
    { id: 'beamed-notes', category: 'emblems', name: 'Beamed Notes', draw: (ctx, c) => {
      ctx.fillStyle = c || '#2c2a26'; ctx.strokeStyle = c || '#2c2a26'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(-6, 8, 3.5, 2.6, -0.3, 0, Math.PI * 2); ctx.ellipse(5, 6, 3.5, 2.6, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-3, 7); ctx.lineTo(-3, -8); ctx.lineTo(8, -10); ctx.lineTo(8, 5); ctx.stroke();
    } },
    { id: 'star-seal', category: 'emblems', name: 'Star Seal', draw: (ctx, c) => {
      drawStar(ctx, 0, 0, 11, 5, 5); fillAndStroke(ctx, c || '#e8b93c', '#805d28', 1.4);
    } },
    { id: 'heart', category: 'emblems', name: 'Heart', draw: (ctx, c) => {
      drawHeart(ctx, 0, 1, 11); fillAndStroke(ctx, c || '#e04f33');
    } },
    { id: 'sparkle-burst', category: 'emblems', name: 'Sparkle Burst', draw: (ctx, c) => {
      drawStar(ctx, 0, 0, 11.5, 3, 8); fillAndStroke(ctx, c || '#df9b30', '#805d28', 1.1);
    } },
    { id: 'ribbon', category: 'emblems', name: 'Ribbon Bow', draw: (ctx, c) => {
      pathPoly(ctx, [[0, 0], [-11, -6], [-9, 5]]); fillAndStroke(ctx, c || '#bf517b');
      pathPoly(ctx, [[0, 0], [11, -6], [9, 5]]); fillAndStroke(ctx, c || '#bf517b');
      ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); fillAndStroke(ctx, '#f7f1e3');
    } },
    { id: 'crown', category: 'emblems', name: 'Crown', draw: (ctx) => {
      pathPoly(ctx, [[-10, 7], [-11, -5], [-5, 1], [0, -8], [5, 1], [11, -5], [10, 7]]);
      fillAndStroke(ctx, '#e8b93c', '#805d28', 1.4);
    } },
    { id: 'laurel', category: 'emblems', name: 'Laurel Wreath', draw: (ctx) => {
      ctx.strokeStyle = '#3f7d58'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(0, 0, 9.5, 0.4, Math.PI - 0.4); ctx.stroke();
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i += 1) {
          const a = -0.3 + i * 0.55;
          ctx.save(); ctx.translate(s * Math.cos(a) * 9, Math.sin(a) * 9); ctx.rotate(s * (a + 0.5));
          ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 1.6, 0, 0, Math.PI * 2); fillAndStroke(ctx, '#84a37b', '#225842', 0.9); ctx.restore();
        }
      }
    } },
    { id: 'check-badge', category: 'emblems', name: 'Stamp Approved', draw: (ctx, c) => {
      drawStar(ctx, 0, 0, 11, 8.8, 12); fillAndStroke(ctx, c || '#3f7d58', '#225842', 1.2);
      ctx.strokeStyle = '#fffdf9'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-4.5, 0.5); ctx.lineTo(-1, 4); ctx.lineTo(5, -3.5); ctx.stroke();
    } },
    { id: 'diamond-gem', category: 'emblems', name: 'Faceted Gem', draw: (ctx, c) => {
      pathPoly(ctx, [[-7, -7], [7, -7], [11, -1], [0, 11], [-11, -1]]); fillAndStroke(ctx, c || '#2f8187');
      ctx.strokeStyle = '#fffdf9'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-11, -1); ctx.lineTo(11, -1); ctx.moveTo(-4, -7); ctx.lineTo(0, 11); ctx.lineTo(4, -7); ctx.stroke();
    } },

    // --- Frames & Marks (10) ---
    { id: 'corner', category: 'marks', name: 'Corner Flourish', draw: (ctx, c) => {
      ctx.strokeStyle = c || '#805d28'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-10, 10); ctx.lineTo(-10, -10); ctx.lineTo(10, -10); ctx.stroke();
      ctx.beginPath(); ctx.arc(-4, -4, 3, 0, Math.PI * 2); ctx.stroke();
    } },
    { id: 'dotted-line', category: 'marks', name: 'Dotted Divider', draw: (ctx, c) => {
      ctx.fillStyle = c || '#805d28';
      for (let x = -10; x <= 10; x += 5) { ctx.beginPath(); ctx.arc(x, 0, 1.8, 0, Math.PI * 2); ctx.fill(); }
    } },
    { id: 'wave-border', category: 'marks', name: 'Wave Line', draw: (ctx, c) => {
      ctx.strokeStyle = c || '#2f6b97'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.quadraticCurveTo(-6, -7, 0, 0); ctx.quadraticCurveTo(6, 7, 12, 0); ctx.stroke();
    } },
    { id: 'arrow-right', category: 'marks', name: 'Arrow', draw: (ctx, c) => {
      ctx.strokeStyle = c || '#2c2a26'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(10, 0); ctx.moveTo(4, -6); ctx.lineTo(10, 0); ctx.lineTo(4, 6); ctx.stroke();
    } },
    { id: 'curved-arrow', category: 'marks', name: 'Curved Arrow', draw: (ctx, c) => {
      ctx.strokeStyle = c || '#2c2a26'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-10, 7); ctx.quadraticCurveTo(-8, -8, 9, -4); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4, -9); ctx.lineTo(10, -4); ctx.lineTo(4, 1); ctx.stroke();
    } },
    { id: 'speech', category: 'marks', name: 'Speech Bubble', draw: (ctx) => {
      ctx.beginPath(); ctx.roundRect(-11, -9, 22, 14, 6); fillAndStroke(ctx, '#fffdf9');
      pathPoly(ctx, [[-5, 5], [-9, 10], [-1, 5]]); fillAndStroke(ctx, '#fffdf9');
    } },
    { id: 'thought', category: 'marks', name: 'Thought Cloud', draw: (ctx) => {
      ctx.beginPath(); ctx.arc(-5, -2, 5.5, 0, Math.PI * 2); ctx.arc(2, -4, 6, 0, Math.PI * 2); ctx.arc(6, 1, 4.8, 0, Math.PI * 2);
      fillAndStroke(ctx, '#fffdf9');
      ctx.beginPath(); ctx.arc(-4, 7.5, 2.2, 0, Math.PI * 2); fillAndStroke(ctx, '#fffdf9', '#2c2a26', 1.1);
      ctx.beginPath(); ctx.arc(-8, 10.5, 1.3, 0, Math.PI * 2); fillAndStroke(ctx, '#fffdf9', '#2c2a26', 1.1);
    } },
    { id: 'tape', category: 'marks', name: 'Washi Tape', draw: (ctx, c) => {
      ctx.save(); ctx.rotate(-0.2);
      ctx.globalAlpha = 0.72;
      pathPoly(ctx, [[-12, -4], [12, -4], [10.5, 0], [12, 4], [-12, 4], [-10.5, 0]]);
      fillAndStroke(ctx, c || '#e8b93c', '#805d28', 1);
      ctx.restore();
    } },
    { id: 'frame-tag', category: 'marks', name: 'Label Tag', draw: (ctx) => {
      pathPoly(ctx, [[-11, -6], [6, -6], [12, 0], [6, 6], [-11, 6]]); fillAndStroke(ctx, '#f7f1e3');
      ctx.beginPath(); ctx.arc(5, 0, 1.8, 0, Math.PI * 2); fillAndStroke(ctx, '#fffdf9');
    } },
    { id: 'spiral', category: 'marks', name: 'Ink Spiral', draw: (ctx, c) => {
      ctx.strokeStyle = c || '#2c2a26'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 42; i += 1) {
        const a = i * 0.35;
        const r = i * 0.25;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } },
  ]);

  /** Render any built-in or custom 16x16 stamp onto a Canvas 2D context. */
  function renderStamp(ctx, stamp, cx, cy, { size = 44, rotationDeg = 0, color = '#e04f33', opacity = 1 } = {}) {
    if (!stamp) return;
    ctx.save();
    ctx.translate(cx, cy);
    if (rotationDeg) ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.globalAlpha = opacity;
    if (stamp.kind === 'custom' && Array.isArray(stamp.pixels)) {
      const grid = stamp.gridSize || 16;
      const cell = size / grid;
      const ox = -size / 2;
      const oy = -size / 2;
      for (let y = 0; y < grid; y += 1) {
        for (let x = 0; x < grid; x += 1) {
          const hex = stamp.pixels[y * grid + x];
          if (!hex) continue;
          ctx.fillStyle = hex;
          ctx.fillRect(ox + x * cell, oy + y * cell, Math.ceil(cell), Math.ceil(cell));
        }
      }
    } else if (typeof stamp.draw === 'function') {
      const scale = size / 28;
      ctx.scale(scale, scale);
      stamp.draw(ctx, color);
    }
    ctx.restore();
  }

  /** Pure 16x16 Custom Stamp Maker state machine (with Mirror H / Mirror V symmetry). */
  function createStampGrid(gridSize = 16, initialPixels = null) {
    const pixels = Array.isArray(initialPixels) && initialPixels.length === gridSize * gridSize
      ? [...initialPixels]
      : new Array(gridSize * gridSize).fill(null);

    function setPixel(x, y, hex, { mirrorH = false, mirrorV = false } = {}) {
      if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) return [];
      const coords = [[x, y]];
      if (mirrorH) coords.push([gridSize - 1 - x, y]);
      if (mirrorV) coords.push([x, gridSize - 1 - y]);
      if (mirrorH && mirrorV) coords.push([gridSize - 1 - x, gridSize - 1 - y]);
      const val = typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : null;
      for (const [cx, cy] of coords) pixels[cy * gridSize + cx] = val;
      return coords;
    }

    function clear() {
      pixels.fill(null);
    }

    function hasInk() {
      return pixels.some(Boolean);
    }

    function load(next) {
      for (let i = 0; i < pixels.length; i += 1) {
        const v = next?.[i];
        pixels[i] = typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null;
      }
    }

    return {
      gridSize,
      setPixel,
      clear,
      hasInk,
      load,
      getPixels: () => [...pixels],
    };
  }

  // --- 8 Original Closed-Region Coloring Book Templates -------------------
  // Drawn in normalized 1280x800 coordinates (automatically scaled for Pixel Crisp).
  const COLORING_PAGES = Object.freeze([
    {
      id: 'lighthouse',
      name: 'Coastal Lighthouse',
      draw(ctx, w, h) {
        const sx = w / 1280;
        const sy = h / 800;
        ctx.save();
        ctx.scale(sx, sy);
        ctx.strokeStyle = '#1d1a16';
        ctx.lineWidth = Math.max(2.5, 4.5 / Math.min(sx, sy) * 0.45);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // Horizon sea
        ctx.beginPath(); ctx.moveTo(0, 500); ctx.lineTo(1280, 500); ctx.stroke();
        // Rolling hills left
        ctx.beginPath(); ctx.moveTo(0, 560); ctx.quadraticCurveTo(220, 440, 480, 520); ctx.quadraticCurveTo(600, 560, 620, 800); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 640); ctx.quadraticCurveTo(260, 560, 470, 680); ctx.lineTo(490, 800); ctx.stroke();
        // Lighthouse tower
        ctx.beginPath(); ctx.moveTo(360, 515); ctx.lineTo(395, 220); ctx.lineTo(485, 220); ctx.lineTo(520, 515); ctx.closePath(); ctx.stroke();
        for (const y of [295, 370, 445]) {
          const t = (y - 220) / (515 - 220);
          const lx = 395 - 35 * t;
          const rx = 485 + 35 * t;
          ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(rx, y); ctx.stroke();
        }
        // Lantern room & dome
        ctx.strokeRect(390, 165, 100, 55);
        ctx.beginPath(); ctx.arc(440, 165, 50, Math.PI, 0); ctx.closePath(); ctx.stroke();
        // Keeper cottage
        ctx.strokeRect(235, 420, 130, 95);
        ctx.beginPath(); ctx.moveTo(220, 420); ctx.lineTo(300, 355); ctx.lineTo(380, 420); ctx.closePath(); ctx.stroke();
        ctx.strokeRect(275, 455, 45, 60);
        // Sun & clouds
        ctx.beginPath(); ctx.arc(920, 210, 75, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(170, 190, 42, Math.PI * 0.5, Math.PI * 1.5); ctx.arc(225, 160, 52, Math.PI, Math.PI * 2);
        ctx.arc(285, 190, 42, Math.PI * 1.5, Math.PI * 0.5); ctx.closePath(); ctx.stroke();
        // Sailboat
        ctx.beginPath(); ctx.moveTo(810, 555); ctx.lineTo(970, 555); ctx.lineTo(940, 600); ctx.lineTo(840, 600); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(885, 555); ctx.lineTo(885, 385); ctx.lineTo(960, 535); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(875, 555); ctx.lineTo(875, 425); ctx.lineTo(820, 535); ctx.closePath(); ctx.stroke();
        // Sea waves
        for (const [x, y] of [[680, 650], [920, 690], [1080, 610]]) {
          ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 45, y - 22, x + 90, y); ctx.quadraticCurveTo(x + 135, y + 22, x + 180, y); ctx.stroke();
        }
        ctx.restore();
      },
    },
    {
      id: 'observatory',
      name: 'Starry Observatory',
      draw(ctx, w, h) {
        ctx.save(); ctx.scale(w / 1280, h / 800);
        ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // Mountains & hill
        ctx.beginPath(); ctx.moveTo(0, 540); ctx.lineTo(240, 390); ctx.lineTo(470, 520); ctx.lineTo(760, 360); ctx.lineTo(1060, 520); ctx.lineTo(1280, 440); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 650); ctx.quadraticCurveTo(420, 510, 820, 610); ctx.quadraticCurveTo(1080, 665, 1280, 590); ctx.stroke();
        // Observatory dome
        ctx.beginPath(); ctx.arc(410, 430, 125, Math.PI, 0); ctx.lineTo(535, 580); ctx.lineTo(285, 580); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(285, 430); ctx.lineTo(535, 430); ctx.stroke();
        ctx.strokeRect(380, 495, 60, 85);
        // Telescope barrel
        ctx.beginPath(); ctx.moveTo(445, 345); ctx.lineTo(565, 255); ctx.lineTo(590, 288); ctx.lineTo(470, 378); ctx.closePath(); ctx.stroke();
        // Cabin right
        ctx.strokeRect(830, 520, 210, 145);
        ctx.beginPath(); ctx.moveTo(800, 520); ctx.lineTo(935, 420); ctx.lineTo(1070, 520); ctx.closePath(); ctx.stroke();
        ctx.strokeRect(865, 565, 52, 52); ctx.strokeRect(955, 565, 52, 100);
        // Crescent moon & stars
        ctx.beginPath(); ctx.arc(820, 175, 62, 0.4, Math.PI * 1.85); ctx.quadraticCurveTo(805, 170, 850, 228); ctx.closePath(); ctx.stroke();
        for (const [sx, sy, sr] of [[210, 150, 22], [620, 125, 18], [1080, 180, 24], [140, 290, 16]]) {
          drawStar(ctx, sx, sy, sr, sr * 0.42, 5); ctx.stroke();
        }
        ctx.restore();
      },
    },
    {
      id: 'greenhouse',
      name: 'Botanical Greenhouse',
      draw(ctx, w, h) {
        ctx.save(); ctx.scale(w / 1280, h / 800);
        ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // Arched glasshouse frame
        ctx.beginPath(); ctx.moveTo(180, 680); ctx.lineTo(180, 340); ctx.arc(640, 340, 460, Math.PI, 0); ctx.lineTo(1100, 680); ctx.closePath(); ctx.stroke();
        for (const x of [360, 540, 740, 920]) { ctx.beginPath(); ctx.moveTo(x, 680); ctx.lineTo(x, 120); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(180, 340); ctx.lineTo(1100, 340); ctx.stroke();
        // Three big potted botanicals
        for (const [px, py, pw] of [[310, 560, 120], [640, 520, 150], [970, 560, 120]]) {
          ctx.beginPath(); ctx.moveTo(px - pw / 2, py); ctx.lineTo(px + pw / 2, py); ctx.lineTo(px + pw * 0.36, 680); ctx.lineTo(px - pw * 0.36, 680); ctx.closePath(); ctx.stroke();
          for (const [dx, dy, rx, ry, rot] of [[-55, -70, 52, 24, -0.6], [55, -70, 52, 24, 0.6], [0, -110, 36, 66, 0]]) {
            ctx.beginPath(); ctx.ellipse(px + dx, py + dy, rx, ry, rot, 0, Math.PI * 2); ctx.stroke();
          }
        }
        ctx.restore();
      },
    },
    {
      id: 'desk',
      name: 'Cozy Studio Desk',
      draw(ctx, w, h) {
        ctx.save(); ctx.scale(w / 1280, h / 800);
        ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // Window behind desk
        ctx.strokeRect(310, 70, 660, 340);
        ctx.beginPath(); ctx.moveTo(640, 70); ctx.lineTo(640, 410); ctx.moveTo(310, 240); ctx.lineTo(970, 240); ctx.stroke();
        ctx.beginPath(); ctx.arc(475, 155, 42, 0, Math.PI * 2); ctx.stroke();
        // Desk tabletop
        ctx.strokeRect(80, 490, 1120, 44);
        ctx.strokeRect(130, 534, 46, 266); ctx.strokeRect(1104, 534, 46, 266);
        // Open sketchbook
        ctx.beginPath(); ctx.moveTo(410, 490); ctx.lineTo(450, 390); ctx.lineTo(640, 405); ctx.lineTo(830, 390); ctx.lineTo(870, 490); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(640, 405); ctx.lineTo(640, 490); ctx.stroke();
        // Teacup & brush jar
        ctx.strokeRect(210, 395, 95, 95);
        ctx.beginPath(); ctx.arc(305, 442, 26, -Math.PI / 2, Math.PI / 2); ctx.stroke();
        ctx.strokeRect(965, 370, 90, 120);
        ctx.beginPath(); ctx.moveTo(990, 370); ctx.lineTo(965, 250); ctx.lineTo(985, 245); ctx.lineTo(1010, 370); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(1030, 370); ctx.lineTo(1065, 260); ctx.lineTo(1082, 268); ctx.lineTo(1045, 370); ctx.stroke();
        ctx.restore();
      },
    },
    {
      id: 'dragon',
      name: 'Paper Dragon',
      draw(ctx, w, h) {
        ctx.save(); ctx.scale(w / 1280, h / 800);
        ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 4.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // Sweeping faceted origami dragon body
        pathPoly(ctx, [[160, 520], [320, 350], [490, 410], [640, 260], [820, 360], [990, 240], [1120, 380], [960, 520], [790, 470], [620, 590], [420, 540], [280, 620]]);
        ctx.stroke();
        // Facet fold lines creating bold colorable triangles
        for (const [a, b] of [[[320, 350], [420, 540]], [[490, 410], [620, 590]], [[640, 260], [620, 590]], [[640, 260], [790, 470]], [[820, 360], [960, 520]], [[490, 410], [790, 470]]]) {
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
        // Origami wings
        pathPoly(ctx, [[490, 410], [410, 140], [640, 260]]); ctx.stroke();
        pathPoly(ctx, [[640, 260], [750, 120], [820, 360]]); ctx.stroke();
        // Clouds below
        for (const [cx, cy] of [[240, 700], [680, 720], [1040, 680]]) {
          ctx.beginPath(); ctx.arc(cx - 45, cy, 38, Math.PI * 0.5, Math.PI * 1.5); ctx.arc(cx, cy - 22, 46, Math.PI, Math.PI * 2);
          ctx.arc(cx + 45, cy, 38, Math.PI * 1.5, Math.PI * 0.5); ctx.closePath(); ctx.stroke();
        }
        ctx.restore();
      },
    },
    {
      id: 'sunrise-valley',
      name: 'Sunrise Valley',
      draw(ctx, w, h) {
        ctx.save(); ctx.scale(w / 1280, h / 800);
        ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // Rising sun & geometric ray wedges
        ctx.beginPath(); ctx.arc(640, 410, 130, Math.PI, 0); ctx.closePath(); ctx.stroke();
        for (let i = 1; i < 8; i += 1) {
          const a = Math.PI + (i * Math.PI) / 8;
          ctx.beginPath(); ctx.moveTo(640 + Math.cos(a) * 130, 410 + Math.sin(a) * 130);
          ctx.lineTo(640 + Math.cos(a) * 760, 410 + Math.sin(a) * 760); ctx.stroke();
        }
        // Layered valley ridges
        ctx.beginPath(); ctx.moveTo(0, 430); ctx.quadraticCurveTo(320, 330, 640, 410); ctx.quadraticCurveTo(960, 490, 1280, 390); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 560); ctx.quadraticCurveTo(420, 450, 760, 560); ctx.quadraticCurveTo(1060, 645, 1280, 540); ctx.stroke();
        // Winding river
        ctx.beginPath(); ctx.moveTo(590, 495); ctx.quadraticCurveTo(510, 610, 660, 800); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(655, 498); ctx.quadraticCurveTo(615, 610, 810, 800); ctx.stroke();
        ctx.restore();
      },
    },
    {
      id: 'mandala',
      name: 'Geometric Tile Mandala',
      draw(ctx, w, h) {
        ctx.save(); ctx.scale(w / 1280, h / 800);
        ctx.translate(640, 400);
        ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 3.8;
        for (const r of [60, 145, 240, 330]) {
          ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        }
        for (let i = 0; i < 12; i += 1) {
          ctx.save(); ctx.rotate((i * Math.PI) / 6);
          ctx.beginPath(); ctx.ellipse(0, -102, 28, 42, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, -145); ctx.lineTo(36, -240); ctx.lineTo(0, -330); ctx.lineTo(-36, -240); ctx.closePath(); ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      },
    },
    {
      id: 'teacup-garden',
      name: 'Teacup & Origami Garden',
      draw(ctx, w, h) {
        ctx.save(); ctx.scale(w / 1280, h / 800);
        ctx.strokeStyle = '#1d1a16'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        // Big ceramic teacup planter
        ctx.beginPath(); ctx.roundRect(380, 370, 460, 270, [18, 18, 130, 130]); ctx.stroke();
        ctx.beginPath(); ctx.arc(840, 485, 76, -Math.PI / 2, Math.PI / 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(610, 650, 290, 42, 0, 0, Math.PI * 2); ctx.stroke();
        // Decorative band on cup
        ctx.beginPath(); ctx.moveTo(385, 455); ctx.lineTo(835, 455); ctx.moveTo(395, 515); ctx.lineTo(825, 515); ctx.stroke();
        // Big blossoms & origami dog peeking out
        for (const [bx, by] of [[470, 260], [610, 195], [750, 260]]) {
          for (let i = 0; i < 6; i += 1) {
            ctx.save(); ctx.translate(bx, by); ctx.rotate((i * Math.PI) / 3);
            ctx.beginPath(); ctx.ellipse(0, -48, 22, 34, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
          }
          ctx.beginPath(); ctx.arc(bx, by, 24, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.restore();
      },
    },
  ]);

  const exports = {
    STAMP_CATEGORIES,
    BUILTIN_STAMPS,
    COLORING_PAGES,
    renderStamp,
    createStampGrid,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintStamps = exports;
})();
