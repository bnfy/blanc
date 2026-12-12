// Blanc Canvas v2 — 4/6/9/12-Frame Flipbook Animation Studio, Onion-Skinning,
// Motion-Path Stage Theater, Pure-JS GIF89a LZW Encoder, and Synced WebM Export.
// Zero external dependencies; pure math & GIF encoder run deterministically in Node tests.
(() => {
  'use strict';

  const FRAME_COUNTS = Object.freeze([4, 6, 9, 12]);
  const SPRITE_W = 320;
  const SPRITE_H = 320;
  const STAGE_W = 960;
  const STAGE_H = 600;
  const MIN_FPS = 2;
  const MAX_FPS = 18;
  const DEFAULT_FPS = 8;
  const PAPER_COLOR = '#fffdf9';

  // --- Motion-Path Sampling & Compaction -----------------------------------
  function simplifyMotionPath(points, maxPoints = 480) {
    if (!Array.isArray(points) || !points.length) return [];
    const clean = [];
    const t0 = Number(points[0].t) || 0;
    for (const p of points) {
      const x = Math.max(0, Math.min(1, Number(p.x)));
      const y = Math.max(0, Math.min(1, Number(p.y)));
      const t = Math.max(0, (Number(p.t) || 0) - t0);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      clean.push({ x, y, t });
    }
    if (clean.length <= maxPoints) return clean;
    const out = [];
    const stride = (clean.length - 1) / (maxPoints - 1);
    for (let i = 0; i < maxPoints; i += 1) {
      out.push(clean[Math.round(i * stride)]);
    }
    return out;
  }

  function sampleMotionPath(points, elapsedMs) {
    if (!Array.isArray(points) || points.length === 0) {
      return { x: 0.5, y: 0.5, vx: 0, vy: 0, durationMs: 0 };
    }
    if (points.length === 1) {
      return { x: points[0].x, y: points[0].y, vx: 0, vy: 0, durationMs: 0 };
    }
    const durationMs = Math.max(100, points[points.length - 1].t - points[0].t);
    const t = ((elapsedMs % durationMs) + durationMs) % durationMs + points[0].t;

    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = points[lo];
    const b = points[hi];
    const span = Math.max(1, b.t - a.t);
    const f = Math.max(0, Math.min(1, (t - a.t) / span));
    return {
      x: a.x + (b.x - a.x) * f,
      y: a.y + (b.y - a.y) * f,
      vx: b.x - a.x,
      vy: b.y - a.y,
      durationMs,
    };
  }

  // --- Pure-JS GIF89a + Variable-Width LZW Encoder -------------------------
  // Fixed 256-color palette: 6x6x6 RGB cube (216) + 32 gray ramp + 8 Blanc studio accents.
  const GIF_PALETTE = (() => {
    const pal = new Uint8Array(256 * 3);
    let idx = 0;
    // 0..215: 6x6x6 uniform RGB cube
    for (let r = 0; r < 6; r += 1) {
      for (let g = 0; g < 6; g += 1) {
        for (let b = 0; b < 6; b += 1) {
          pal[idx * 3] = Math.round((r * 255) / 5);
          pal[idx * 3 + 1] = Math.round((g * 255) / 5);
          pal[idx * 3 + 2] = Math.round((b * 255) / 5);
          idx += 1;
        }
      }
    }
    // 216..247: 32 neutral warm grayscale steps
    for (let i = 0; i < 32; i += 1) {
      const v = Math.round((i * 255) / 31);
      pal[idx * 3] = v;
      pal[idx * 3 + 1] = v;
      pal[idx * 3 + 2] = Math.max(0, v - 3);
      idx += 1;
    }
    // 248..255: Blanc Sunrise studio paper & signature pigments
    const extras = [
      [255, 253, 249], [248, 242, 232], [224, 79, 51], [223, 155, 48],
      [132, 163, 123], [47, 129, 135], [47, 107, 151], [44, 42, 38],
    ];
    for (const [r, g, b] of extras) {
      pal[idx * 3] = r;
      pal[idx * 3 + 1] = g;
      pal[idx * 3 + 2] = b;
      idx += 1;
    }
    return pal;
  })();

  function quantizeRgbaToIndices(rgba, width, height) {
    const len = width * height;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      const o = i * 4;
      const a = rgba[o + 3];
      // Blend transparent pixels cleanly onto studio paper (#fffdf9)
      const r = a >= 250 ? rgba[o] : Math.round((rgba[o] * a + 255 * (255 - a)) / 255);
      const g = a >= 250 ? rgba[o + 1] : Math.round((rgba[o + 1] * a + 253 * (255 - a)) / 255);
      const b = a >= 250 ? rgba[o + 2] : Math.round((rgba[o + 2] * a + 249 * (255 - a)) / 255);

      // Exact paper shortcut
      if (r >= 250 && g >= 248 && b >= 244) {
        out[i] = 248;
        continue;
      }
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 5) / 255);
      const bi = Math.round((b * 5) / 255);
      let best = ri * 36 + gi * 6 + bi;
      let bestDist =
        (r - GIF_PALETTE[best * 3]) ** 2 +
        (g - GIF_PALETTE[best * 3 + 1]) ** 2 +
        (b - GIF_PALETTE[best * 3 + 2]) ** 2;

      // Also check near grayscale / studio extras (216..255)
      if (bestDist > 120) {
        for (let k = 216; k < 256; k += 1) {
          const dr = r - GIF_PALETTE[k * 3];
          const dg = g - GIF_PALETTE[k * 3 + 1];
          const db = b - GIF_PALETTE[k * 3 + 2];
          const d = dr * dr + dg * dg + db * db;
          if (d < bestDist) { bestDist = d; best = k; }
        }
      }
      out[i] = best;
    }
    return out;
  }

  function lzwEncode(indices, minCodeSize = 8) {
    const clearCode = 1 << minCodeSize;
    const eoiCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = eoiCode + 1;
    let dict = new Map();

    const outBytes = [];
    let bitBuf = 0;
    let bitCount = 0;

    function emit(code) {
      bitBuf |= (code << bitCount);
      bitCount += codeSize;
      while (bitCount >= 8) {
        outBytes.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCount -= 8;
      }
    }

    function reset() {
      dict = new Map();
      codeSize = minCodeSize + 1;
      nextCode = eoiCode + 1;
    }

    emit(clearCode);
    if (indices.length > 0) {
      let prefix = indices[0];
      for (let i = 1; i < indices.length; i += 1) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
          prefix = found;
        } else {
          emit(prefix);
          if (nextCode < 4096) {
            dict.set(key, nextCode);
            nextCode += 1;
            if (nextCode > (1 << codeSize) && codeSize < 12) codeSize += 1;
          } else {
            emit(clearCode);
            reset();
          }
          prefix = k;
        }
      }
      emit(prefix);
    }
    emit(eoiCode);
    if (bitCount > 0) outBytes.push(bitBuf & 0xff);
    return outBytes;
  }

  /**
   * Encode an array of RGBA Uint8ClampedArray frames into a valid looping GIF89a Uint8Array.
   */
  function encodeAnimatedGif({ width, height, frames, delayCs = 12, loop = 0 }) {
    if (!Array.isArray(frames) || frames.length === 0) {
      throw new Error('paint-anim: at least one frame is required');
    }
    const w = Math.max(1, Math.min(2048, Math.round(width)));
    const h = Math.max(1, Math.min(2048, Math.round(height)));
    const delay = Math.max(2, Math.min(600, Math.round(delayCs)));
    const chunks = [];

    const pushU16 = (arr, n) => { arr.push(n & 0xff, (n >> 8) & 0xff); };

    // Header + Logical Screen Descriptor (256-color Global Color Table, 8-bit)
    const head = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]; // GIF89a
    pushU16(head, w);
    pushU16(head, h);
    head.push(0xf7, 248, 0x00); // GCT flag=1, color res=7, sort=0, size=7 (256 entries), bg=248
    chunks.push(new Uint8Array(head));
    chunks.push(GIF_PALETTE);

    // NETSCAPE2.0 Application Extension for infinite looping
    chunks.push(new Uint8Array([
      0x21, 0xff, 0x0b,
      0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
      0x03, 0x01, loop & 0xff, (loop >> 8) & 0xff, 0x00,
    ]));

    for (const rgba of frames) {
      // Graphic Control Extension
      const gce = [0x21, 0xf9, 0x04, 0x04];
      pushU16(gce, delay);
      gce.push(0x00, 0x00);
      chunks.push(new Uint8Array(gce));

      // Image Descriptor
      const desc = [0x2c];
      pushU16(desc, 0); pushU16(desc, 0);
      pushU16(desc, w); pushU16(desc, h);
      desc.push(0x00); // no local color table
      chunks.push(new Uint8Array(desc));

      // LZW minimum code size + sub-blocks (<=255 bytes each)
      const indices = quantizeRgbaToIndices(rgba, w, h);
      const lzw = lzwEncode(indices, 8);
      const subBlocks = [0x08];
      for (let i = 0; i < lzw.length; i += 255) {
        const end = Math.min(lzw.length, i + 255);
        subBlocks.push(end - i);
        for (let j = i; j < end; j += 1) subBlocks.push(lzw[j]);
      }
      subBlocks.push(0x00); // block terminator
      chunks.push(new Uint8Array(subBlocks));
    }

    // GIF Trailer
    chunks.push(new Uint8Array([0x3b]));

    const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(totalLen);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }

  // --- Interactive Flipbook Editor & Motion-Path Theater Workspace ---------
  function createFlipbookWorkspace({
    editorCanvas,
    theaterCanvas,
    getToolState = () => ({ tool: 'brush', color: '#e04f33', size: 12 }),
    getSound = () => null,
    getMusicWorkspace = () => null,
    onFramesChange = () => {},
    onPlayStateChange = () => {},
    onPathChange = () => {},
  }) {
    const T = window.PaintTools;
    const editorCtx = editorCanvas.getContext('2d');
    const theaterCtx = theaterCanvas.getContext('2d');

    editorCanvas.width = SPRITE_W;
    editorCanvas.height = SPRITE_H;
    theaterCanvas.width = STAGE_W;
    theaterCanvas.height = STAGE_H;

    let frameCount = 6;
    let currentFrame = 0;
    let onionSkin = true;
    let fps = DEFAULT_FPS;
    let subMode = 'editor'; // 'editor' | 'theater'
    let playing = false;
    let spriteScale = 0.52;
    let syncMusic = true;
    let motionPath = []; // [{ x, y, t }]
    let recordingPath = false;
    let recordStartTime = 0;
    let playStartTime = 0;
    let rafId = 0;

    // Offscreen backdrop canvas for Theater mode
    const backdropCanvas = document.createElement('canvas');
    backdropCanvas.width = STAGE_W;
    backdropCanvas.height = STAGE_H;
    const backdropCtx = backdropCanvas.getContext('2d');
    backdropCtx.fillStyle = PAPER_COLOR;
    backdropCtx.fillRect(0, 0, STAGE_W, STAGE_H);
    let hasCustomBackdrop = false;

    // Offscreen onion tint scratch canvas
    const tintCanvas = document.createElement('canvas');
    tintCanvas.width = SPRITE_W;
    tintCanvas.height = SPRITE_H;
    const tintCtx = tintCanvas.getContext('2d');

    function makeBlankCel() {
      const c = document.createElement('canvas');
      c.width = SPRITE_W;
      c.height = SPRITE_H;
      return c;
    }

    // Seed with a tiny cheerful origami-bird bounce starter silhouette only if explicitly requested;
    // default starts clean paper ready to sketch!
    let frames = Array.from({ length: frameCount }, makeBlankCel);
    const frameUndo = [];

    function pushCelUndo(idx) {
      const c = frames[idx];
      const ctx = c.getContext('2d');
      frameUndo.push({ idx, data: ctx.getImageData(0, 0, SPRITE_W, SPRITE_H) });
      if (frameUndo.length > 40) frameUndo.shift();
    }

    function drawTintedCel(targetCtx, cel, tintHex, alpha) {
      tintCtx.clearRect(0, 0, SPRITE_W, SPRITE_H);
      tintCtx.globalCompositeOperation = 'source-over';
      tintCtx.drawImage(cel, 0, 0);
      tintCtx.globalCompositeOperation = 'source-in';
      tintCtx.fillStyle = tintHex;
      tintCtx.fillRect(0, 0, SPRITE_W, SPRITE_H);
      tintCtx.globalCompositeOperation = 'source-over';
      targetCtx.save();
      targetCtx.globalAlpha = alpha;
      targetCtx.drawImage(tintCanvas, 0, 0);
      targetCtx.restore();
    }

    function renderEditor(displayIdx = currentFrame) {
      editorCtx.fillStyle = PAPER_COLOR;
      editorCtx.fillRect(0, 0, SPRITE_W, SPRITE_H);

      // Subtle studio registration crosshair
      editorCtx.save();
      editorCtx.strokeStyle = 'rgba(128, 93, 40, 0.14)';
      editorCtx.lineWidth = 1;
      editorCtx.beginPath();
      editorCtx.moveTo(SPRITE_W / 2 - 12, SPRITE_H / 2);
      editorCtx.lineTo(SPRITE_W / 2 + 12, SPRITE_H / 2);
      editorCtx.moveTo(SPRITE_W / 2, SPRITE_H / 2 - 12);
      editorCtx.lineTo(SPRITE_W / 2, SPRITE_H / 2 + 12);
      editorCtx.stroke();
      editorCtx.restore();

      if (onionSkin && !playing && frameCount > 1) {
        const prevIdx = (displayIdx - 1 + frameCount) % frameCount;
        const nextIdx = (displayIdx + 1) % frameCount;
        drawTintedCel(editorCtx, frames[prevIdx], '#e04f33', 0.24);
        if (nextIdx !== prevIdx) drawTintedCel(editorCtx, frames[nextIdx], '#2f8187', 0.15);
      }

      editorCtx.drawImage(frames[displayIdx], 0, 0);
    }

    // `clean` draws the finished picture: exports never show the path guide.
    function renderTheater(elapsedMs = 0, livePoint = null, { clean = false } = {}) {
      theaterCtx.drawImage(backdropCanvas, 0, 0);

      // Draw faint dotted motion-path guide when not actively playing cleanly
      if (!clean && motionPath.length > 1 && (!playing || recordingPath)) {
        theaterCtx.save();
        theaterCtx.strokeStyle = recordingPath ? 'rgba(224, 79, 51, 0.7)' : 'rgba(128, 93, 40, 0.35)';
        theaterCtx.lineWidth = 2.5;
        theaterCtx.setLineDash([7, 7]);
        theaterCtx.beginPath();
        motionPath.forEach((p, i) => {
          const x = p.x * STAGE_W;
          const y = p.y * STAGE_H;
          if (i === 0) theaterCtx.moveTo(x, y); else theaterCtx.lineTo(x, y);
        });
        theaterCtx.stroke();
        theaterCtx.restore();
      }

      const frameIdx = Math.floor((elapsedMs / 1000) * fps) % frameCount;
      const sample = livePoint || sampleMotionPath(motionPath, elapsedMs);
      const drawW = SPRITE_W * spriteScale;
      const drawH = SPRITE_H * spriteScale;
      const cx = sample.x * STAGE_W;
      const cy = sample.y * STAGE_H;

      theaterCtx.save();
      theaterCtx.translate(cx, cy);
      if (Math.abs(sample.vx) > 0.002) {
        const tilt = Math.max(-0.22, Math.min(0.22, sample.vx * 8));
        theaterCtx.rotate(tilt);
      }
      theaterCtx.drawImage(frames[frameIdx], -drawW / 2, -drawH / 2, drawW, drawH);
      theaterCtx.restore();
    }

    // --- Editor Pointer Drawing --------------------------------------------
    let drawing = false;
    let lastPt = null;

    function editorCoords(e) {
      const rect = editorCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * SPRITE_W,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * SPRITE_H,
      };
    }

    function paintSegment(a, b, tool, color, size) {
      const c = frames[currentFrame].getContext('2d');
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      if (tool === 'eraser') {
        c.globalCompositeOperation = 'destination-out';
        c.strokeStyle = '#000';
        c.lineWidth = Math.max(4, size * 1.1);
      } else {
        c.globalCompositeOperation = 'source-over';
        c.strokeStyle = color;
        c.lineWidth = Math.max(2, tool === 'pen' ? size * 0.65 : size * 0.9);
      }
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      c.restore();
    }

    editorCanvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      e.preventDefault();
      if (playing) stop();
      try { editorCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const pt = editorCoords(e);
      const st = getToolState();
      const tool = (e.button === 5 || (e.buttons & 32) !== 0) ? 'eraser' : st.tool;

      pushCelUndo(currentFrame);

      if (tool === 'bucket' && T?.floodFill) {
        const c = frames[currentFrame].getContext('2d');
        const img = c.getImageData(0, 0, SPRITE_W, SPRITE_H);
        const res = T.floodFill(img, pt.x, pt.y, { color: st.color, patternId: st.patternId, tolerance: 28 });
        if (res) {
          c.putImageData(img, 0, 0);
          getSound()?.play?.('bucket');
          renderEditor();
          onFramesChange();
        }
        return;
      }

      if (tool === 'stamp' && st.stamp && window.PaintStamps) {
        const c = frames[currentFrame].getContext('2d');
        window.PaintStamps.renderStamp(c, st.stamp, pt.x, pt.y, {
          size: Math.max(20, (st.stampSize || 56) * 0.75),
          rotationDeg: st.stampRotation || 0,
          color: st.color,
        });
        getSound()?.play?.('stamp');
        renderEditor();
        onFramesChange();
        return;
      }

      drawing = true;
      lastPt = pt;
      paintSegment(pt, { x: pt.x + 0.1, y: pt.y + 0.1 }, tool, st.color, st.size);
      renderEditor();
    });

    editorCanvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const st = getToolState();
      const tool = (e.buttons & 32) !== 0 ? 'eraser' : st.tool;
      const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      for (const ev of events) {
        const pt = editorCoords(ev);
        paintSegment(lastPt, pt, tool, st.color, st.size);
        lastPt = pt;
      }
      renderEditor();
    });

    function endEditorDraw() {
      if (!drawing) return;
      drawing = false;
      lastPt = null;
      renderEditor();
      onFramesChange();
    }

    editorCanvas.addEventListener('pointerup', endEditorDraw);
    editorCanvas.addEventListener('pointercancel', endEditorDraw);
    editorCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    editorCanvas.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

    // --- Theater Motion-Path Recording -------------------------------------
    function theaterCoords(e) {
      const rect = theaterCanvas.getBoundingClientRect();
      return {
        x: Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / Math.max(1, rect.width))),
        y: Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / Math.max(1, rect.height))),
      };
    }

    theaterCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (playing && !recordingPath) stop();
      try { theaterCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      recordingPath = true;
      recordStartTime = performance.now();
      const pt = theaterCoords(e);
      motionPath = [{ x: pt.x, y: pt.y, t: 0 }];
      if (syncMusic) getMusicWorkspace()?.play?.({ fromStart: true });
      renderTheater(0, { ...pt, vx: 0, vy: 0 });
      onPathChange({ recording: true, count: motionPath.length });
    });

    theaterCanvas.addEventListener('pointermove', (e) => {
      if (!recordingPath) return;
      const elapsed = performance.now() - recordStartTime;
      const pt = theaterCoords(e);
      const prev = motionPath[motionPath.length - 1];
      motionPath.push({ x: pt.x, y: pt.y, t: elapsed });
      renderTheater(elapsed, { ...pt, vx: pt.x - prev.x, vy: pt.y - prev.y });
    });

    function finishPathRecord() {
      if (!recordingPath) return;
      recordingPath = false;
      motionPath = simplifyMotionPath(motionPath);
      if (syncMusic) getMusicWorkspace()?.stop?.({ keepScroll: true });
      onPathChange({ recording: false, count: motionPath.length });
      renderTheater(0);
    }

    theaterCanvas.addEventListener('pointerup', finishPathRecord);
    theaterCanvas.addEventListener('pointercancel', finishPathRecord);
    theaterCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
    theaterCanvas.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

    // --- Playback Loop -----------------------------------------------------
    function tick(now) {
      if (!playing) return;
      const elapsed = now - playStartTime;
      if (subMode === 'theater') {
        renderTheater(elapsed);
      } else {
        const idx = Math.floor((elapsed / 1000) * fps) % frameCount;
        renderEditor(idx);
      }
      rafId = requestAnimationFrame(tick);
    }

    function play() {
      if (playing) return;
      playing = true;
      playStartTime = performance.now();
      if (subMode === 'theater' && syncMusic) {
        getMusicWorkspace()?.play?.({ fromStart: true });
      }
      rafId = requestAnimationFrame(tick);
      onPlayStateChange(true);
    }

    function stop() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      const was = playing;
      playing = false;
      if (syncMusic) getMusicWorkspace()?.stop?.({ keepScroll: true });
      if (subMode === 'theater') renderTheater(0);
      else renderEditor(currentFrame);
      if (was) onPlayStateChange(false);
    }

    // --- Public Studio Controls --------------------------------------------
    let spareFrames = [];

    function setFrameCount(n) {
      if (!FRAME_COUNTS.includes(n)) return;
      if (playing) stop();
      // Frames past a smaller count are set aside, not dropped: choosing the
      // larger count again brings them back as they were.
      const all = frames.concat(spareFrames);
      while (all.length < n) all.push(makeBlankCel());
      frames = all.slice(0, n);
      spareFrames = all.slice(n);
      frameCount = n;
      currentFrame = Math.min(currentFrame, frameCount - 1);
      renderEditor();
      onFramesChange();
    }

    function selectFrame(idx) {
      if (idx < 0 || idx >= frameCount) return;
      currentFrame = idx;
      renderEditor();
      onFramesChange();
    }

    function duplicateFrame() {
      const next = (currentFrame + 1) % frameCount;
      pushCelUndo(next);
      const dst = frames[next].getContext('2d');
      dst.clearRect(0, 0, SPRITE_W, SPRITE_H);
      dst.drawImage(frames[currentFrame], 0, 0);
      currentFrame = next;
      renderEditor();
      onFramesChange();
    }

    function clearFrame() {
      pushCelUndo(currentFrame);
      frames[currentFrame].getContext('2d').clearRect(0, 0, SPRITE_W, SPRITE_H);
      renderEditor();
      onFramesChange();
    }

    function undoCel() {
      if (!frameUndo.length) return false;
      const entry = frameUndo.pop();
      if (entry.idx < frameCount) {
        frames[entry.idx].getContext('2d').putImageData(entry.data, 0, 0);
        currentFrame = entry.idx;
        renderEditor();
        onFramesChange();
        return true;
      }
      return false;
    }

    function importCanvasToFrame(sourceCanvas) {
      pushCelUndo(currentFrame);
      const dst = frames[currentFrame].getContext('2d');
      dst.clearRect(0, 0, SPRITE_W, SPRITE_H);
      // Center-fit source artwork and drop studio paper background to alpha for sprite layering!
      const scale = Math.min(SPRITE_W / sourceCanvas.width, SPRITE_H / sourceCanvas.height);
      const dw = sourceCanvas.width * scale;
      const dh = sourceCanvas.height * scale;
      dst.drawImage(sourceCanvas, (SPRITE_W - dw) / 2, (SPRITE_H - dh) / 2, dw, dh);
      const img = dst.getImageData(0, 0, SPRITE_W, SPRITE_H);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] >= 248 && d[i + 1] >= 246 && d[i + 2] >= 241) d[i + 3] = 0;
      }
      dst.putImageData(img, 0, 0);
      renderEditor();
      onFramesChange();
    }

    function setBackdropCanvas(sourceCanvas) {
      backdropCtx.fillStyle = PAPER_COLOR;
      backdropCtx.fillRect(0, 0, STAGE_W, STAGE_H);
      if (sourceCanvas) {
        backdropCtx.drawImage(sourceCanvas, 0, 0, STAGE_W, STAGE_H);
        hasCustomBackdrop = true;
      } else {
        hasCustomBackdrop = false;
      }
      if (subMode === 'theater') renderTheater(0);
    }

    function exportGifBlob() {
      if (subMode === 'theater') {
        // Sample the full Theater stage + motion path into a crisp 480x300 looping GIF!
        const outW = 480;
        const outH = 300;
        const tmp = document.createElement('canvas');
        tmp.width = outW;
        tmp.height = outH;
        const tctx = tmp.getContext('2d');
        const totalMs = motionPath.length > 1
          ? Math.min(5000, Math.max(800, motionPath[motionPath.length - 1].t))
          : Math.round((frameCount / fps) * 1000);
        const sampleFps = Math.min(12, Math.max(6, fps));
        const count = Math.max(frameCount, Math.min(48, Math.round((totalMs / 1000) * sampleFps)));
        const rgbaFrames = [];
        for (let i = 0; i < count; i += 1) {
          const t = (i / count) * totalMs;
          renderTheater(t, null, { clean: true });
          tctx.drawImage(theaterCanvas, 0, 0, outW, outH);
          rgbaFrames.push(tctx.getImageData(0, 0, outW, outH).data);
        }
        renderTheater(0);
        const bytes = encodeAnimatedGif({
          width: outW,
          height: outH,
          frames: rgbaFrames,
          // Each frame holds its share of the path's time, so the GIF lasts
          // as long as the preview even when the frame count is capped.
          delayCs: Math.max(2, Math.round(totalMs / 10 / count)),
        });
        return new Blob([bytes], { type: 'image/gif' });
      }

      // Editor view: export crisp 320x320 looping flipbook GIF
      const tmp = document.createElement('canvas');
      tmp.width = SPRITE_W;
      tmp.height = SPRITE_H;
      const tctx = tmp.getContext('2d');
      const rgbaFrames = frames.map((cel) => {
        tctx.fillStyle = PAPER_COLOR;
        tctx.fillRect(0, 0, SPRITE_W, SPRITE_H);
        tctx.drawImage(cel, 0, 0);
        return tctx.getImageData(0, 0, SPRITE_W, SPRITE_H).data;
      });
      const bytes = encodeAnimatedGif({
        width: SPRITE_W,
        height: SPRITE_H,
        frames: rgbaFrames,
        delayCs: Math.round(100 / fps),
      });
      return new Blob([bytes], { type: 'image/gif' });
    }

    async function exportWebmBlob() {
      if (typeof MediaRecorder === 'undefined' || typeof theaterCanvas.captureStream !== 'function') {
        return null;
      }
      const wasPlaying = playing;
      if (wasPlaying) stop();

      const stream = theaterCanvas.captureStream(24);
      const music = getMusicWorkspace();
      let audioDest = null;
      if (syncMusic && music) {
        const ac = music.getAudioContext();
        if (ac && typeof ac.createMediaStreamDestination === 'function') {
          audioDest = ac.createMediaStreamDestination();
          music.connectAudioDestination(audioDest);
          for (const track of audioDest.stream.getAudioTracks()) stream.addTrack(track);
        }
      }

      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : (MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : '');
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };

      const durationMs = motionPath.length > 1
        ? Math.min(8000, Math.max(1500, motionPath[motionPath.length - 1].t))
        : Math.max(2000, Math.round((frameCount / fps) * 2000));

      return new Promise((resolve) => {
        recorder.onstop = () => {
          if (audioDest && music) music.disconnectAudioDestination(audioDest);
          music?.stop?.({ keepScroll: true });
          renderTheater(0);
          resolve(new Blob(chunks, { type: 'video/webm' }));
        };
        recorder.start();
        if (syncMusic && music) music.play({ fromStart: true });
        const t0 = performance.now();
        function step(now) {
          const el = now - t0;
          renderTheater(el, null, { clean: true });
          if (el < durationMs) requestAnimationFrame(step);
          else recorder.stop();
        }
        requestAnimationFrame(step);
      });
    }

    renderEditor();
    renderTheater(0);

    return {
      renderEditor,
      renderTheater,
      play,
      stop,
      isPlaying: () => playing,
      setSubMode(mode) {
        if (playing) stop();
        subMode = mode === 'theater' ? 'theater' : 'editor';
        if (subMode === 'theater') renderTheater(0);
        else renderEditor(currentFrame);
      },
      getSubMode: () => subMode,
      setFrameCount,
      getFrameCount: () => frameCount,
      selectFrame,
      getCurrentFrame: () => currentFrame,
      getFrames: () => frames,
      setOnionSkin(on) { onionSkin = Boolean(on); renderEditor(); },
      getOnionSkin: () => onionSkin,
      setFps(val) { fps = Math.max(MIN_FPS, Math.min(MAX_FPS, Math.round(Number(val) || DEFAULT_FPS))); return fps; },
      getFps: () => fps,
      setSpriteScale(val) { spriteScale = Math.max(0.25, Math.min(1.0, Number(val) || 0.52)); if (subMode === 'theater') renderTheater(0); },
      setSyncMusic(on) {
        const next = Boolean(on);
        if (next === syncMusic) return;
        syncMusic = next;
        // Change the music with the switch while the Theater plays: off stops
        // it, on starts the song and the path together from the beginning.
        if (!playing || subMode !== 'theater') return;
        if (syncMusic) {
          playStartTime = performance.now();
          getMusicWorkspace()?.play?.({ fromStart: true });
        } else {
          getMusicWorkspace()?.stop?.({ keepScroll: true });
        }
      },
      getSyncMusic: () => syncMusic,
      clearMotionPath() { motionPath = []; renderTheater(0); onPathChange({ recording: false, count: 0 }); },
      getMotionPath: () => motionPath,
      duplicateFrame,
      clearFrame,
      undoCel,
      importCanvasToFrame,
      setBackdropCanvas,
      hasCustomBackdrop: () => hasCustomBackdrop,
      exportGifBlob,
      exportWebmBlob,
    };
  }

  const exports = {
    FRAME_COUNTS,
    SPRITE_W,
    SPRITE_H,
    STAGE_W,
    STAGE_H,
    MIN_FPS,
    MAX_FPS,
    DEFAULT_FPS,
    GIF_PALETTE,
    simplifyMotionPath,
    sampleMotionPath,
    quantizeRgbaToIndices,
    lzwEncode,
    encodeAnimatedGif,
    createFlipbookWorkspace,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintAnim = exports;
})();
