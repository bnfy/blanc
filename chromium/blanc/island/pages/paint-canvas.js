// Blanc Canvas v1 tri-modal (pen / touch / mouse) pointer router, low-latency
// dual-canvas ink engine, protected Coloring Book line-art overlay, pattern-aware
// scanline flood-fill, spray, shapes, stamps, marquee selection transforms,
// text stamping, 9 full-screen clear wipes, and wheel swipe shield.
(() => {
  'use strict';

  const T = typeof window !== 'undefined' && window.PaintTools
    ? window.PaintTools
    : require('./paint-tools.js');
  const Stamps = typeof window !== 'undefined' && window.PaintStamps
    ? window.PaintStamps
    : require('./paint-stamps.js');
  const Fx = typeof window !== 'undefined' && window.PaintFx
    ? window.PaintFx
    : require('./paint-fx.js');

  const PEN_PALM_LATCH_MS = 1500;
  const PALM_CONTACT_PX = 24;
  const TAP_MAX_DURATION_MS = 280;
  const TAP_MAX_MOVE_PX = 16;

  function createPointerRouter({
    now = () => Date.now(),
    isFingerDrawEnabled = () => true,
    isSpacePanning = () => false,
    onStrokeStart = () => {},
    onStrokeMove = () => {},
    onStrokeEnd = () => {},
    onStrokeCancel = () => {},
    onEyedrop = () => {},
    onHover = () => {},
    onHoverEnd = () => {},
    onPanZoomStart = () => {},
    onPanZoomMove = () => {},
    onPanZoomEnd = () => {},
    onUndoGesture = () => {},
    onRedoGesture = () => {},
  } = {}) {
    let penActiveUntil = -Infinity;
    let activeStroke = null;
    let spacePanPointerId = null;
    let spacePanPrev = null;

    const touches = new Map();
    let multiTouch = null;

    function isPenLatched(ts) {
      return ts < penActiveUntil;
    }

    function isLikelyPalm(event) {
      if (event.pointerType !== 'touch') return false;
      const w = Number(event.width) || 0;
      const h = Number(event.height) || 0;
      return w > PALM_CONTACT_PX || h > PALM_CONTACT_PX;
    }

    function computeTouchMetrics() {
      const list = [...touches.values()];
      if (list.length < 2) return null;
      let cx = 0;
      let cy = 0;
      for (const p of list) { cx += p.clientX; cy += p.clientY; }
      cx /= list.length;
      cy /= list.length;
      const a = list[0];
      const b = list[1];
      const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
      return { cx, cy, dist, count: list.length };
    }

    function cancelActiveStroke(reason) {
      if (!activeStroke) return;
      const cancelled = activeStroke;
      activeStroke = null;
      onStrokeCancel(cancelled, reason);
    }

    function handleDown(event) {
      const ts = now();
      const type = event.pointerType || 'mouse';

      if (type === 'pen') penActiveUntil = ts + PEN_PALM_LATCH_MS;

      if (type === 'touch') {
        if (isLikelyPalm(event)) return { action: 'palm-rejected' };

        touches.set(event.pointerId, {
          clientX: event.clientX,
          clientY: event.clientY,
          startX: event.clientX,
          startY: event.clientY,
        });

        if (touches.size >= 2) {
          cancelActiveStroke('multitouch');
          const metrics = computeTouchMetrics();
          if (!multiTouch) {
            multiTouch = {
              startedAt: ts,
              peakCount: touches.size,
              moved: false,
              prevCenter: { x: metrics.cx, y: metrics.cy },
              prevDist: metrics.dist,
            };
            onPanZoomStart(metrics);
          } else {
            multiTouch.peakCount = Math.max(multiTouch.peakCount, touches.size);
            multiTouch.prevCenter = { x: metrics.cx, y: metrics.cy };
            multiTouch.prevDist = metrics.dist;
          }
          return { action: 'multitouch' };
        }

        if (!isFingerDrawEnabled() || isPenLatched(ts)) {
          spacePanPointerId = event.pointerId;
          spacePanPrev = { x: event.clientX, y: event.clientY };
          onPanZoomStart({ cx: event.clientX, cy: event.clientY, dist: 0, count: 1 });
          return { action: 'touch-pan' };
        }
      }

      if (isSpacePanning() || (type === 'mouse' && event.button === 1)) {
        spacePanPointerId = event.pointerId;
        spacePanPrev = { x: event.clientX, y: event.clientY };
        onPanZoomStart({ cx: event.clientX, cy: event.clientY, dist: 0, count: 1 });
        return { action: 'pan' };
      }

      if ((type === 'mouse' && event.button === 2) || (type === 'pen' && ((event.buttons & 2) !== 0 || event.button === 2))) {
        onEyedrop(event);
        return { action: 'eyedrop' };
      }

      const isPenEraser = type === 'pen' && (event.button === 5 || (event.buttons & 32) !== 0);
      if (type === 'mouse' && event.button !== 0) return { action: 'ignored' };

      const overrideTool = isPenEraser ? 'eraser' : null;
      activeStroke = { pointerId: event.pointerId, pointerType: type, overrideTool };
      onStrokeStart(event, activeStroke);
      return { action: isPenEraser ? 'stroke-eraser' : 'stroke' };
    }

    function handleMove(event, samples) {
      const ts = now();
      const type = event.pointerType || 'mouse';
      if (type === 'pen') penActiveUntil = ts + PEN_PALM_LATCH_MS;

      if (type === 'touch' && touches.has(event.pointerId)) {
        const entry = touches.get(event.pointerId);
        entry.clientX = event.clientX;
        entry.clientY = event.clientY;
        if (multiTouch) {
          const travel = Math.hypot(entry.clientX - entry.startX, entry.clientY - entry.startY);
          if (travel > TAP_MAX_MOVE_PX) multiTouch.moved = true;
          const metrics = computeTouchMetrics();
          if (metrics) {
            const dx = metrics.cx - multiTouch.prevCenter.x;
            const dy = metrics.cy - multiTouch.prevCenter.y;
            const scaleFactor = multiTouch.prevDist > 12 && metrics.dist > 12
              ? metrics.dist / multiTouch.prevDist
              : 1;
            multiTouch.prevCenter = { x: metrics.cx, y: metrics.cy };
            multiTouch.prevDist = metrics.dist;
            onPanZoomMove({ dx, dy, scaleFactor, cx: metrics.cx, cy: metrics.cy });
          }
          return { action: 'multitouch-move' };
        }
      }

      if (spacePanPointerId === event.pointerId && spacePanPrev) {
        const dx = event.clientX - spacePanPrev.x;
        const dy = event.clientY - spacePanPrev.y;
        spacePanPrev = { x: event.clientX, y: event.clientY };
        onPanZoomMove({ dx, dy, scaleFactor: 1, cx: event.clientX, cy: event.clientY });
        return { action: 'pan-move' };
      }

      if (activeStroke && activeStroke.pointerId === event.pointerId) {
        if (type === 'touch' && isLikelyPalm(event)) {
          cancelActiveStroke('palm-mid-stroke');
          return { action: 'palm-cancelled' };
        }
        onStrokeMove(samples && samples.length ? samples : [event], activeStroke);
        return { action: 'stroke-move' };
      }

      if ((type === 'pen' || type === 'mouse') && (event.buttons ?? 0) === 0) {
        onHover(event);
        return { action: 'hover' };
      }

      return { action: 'idle' };
    }

    function handleUp(event) {
      const ts = now();
      const type = event.pointerType || 'mouse';

      if (type === 'touch' && touches.has(event.pointerId)) {
        const entry = touches.get(event.pointerId);
        const travel = Math.hypot(event.clientX - entry.startX, event.clientY - entry.startY);
        if (multiTouch && travel > TAP_MAX_MOVE_PX) multiTouch.moved = true;
        touches.delete(event.pointerId);

        if (multiTouch && touches.size === 0) {
          const gesture = multiTouch;
          multiTouch = null;
          onPanZoomEnd();
          const elapsed = ts - gesture.startedAt;
          if (!gesture.moved && elapsed <= TAP_MAX_DURATION_MS) {
            if (gesture.peakCount === 2) {
              onUndoGesture();
              return { action: 'undo-gesture' };
            }
            if (gesture.peakCount >= 3) {
              onRedoGesture();
              return { action: 'redo-gesture' };
            }
          }
          return { action: 'multitouch-end' };
        }
      }

      if (spacePanPointerId === event.pointerId) {
        spacePanPointerId = null;
        spacePanPrev = null;
        onPanZoomEnd();
        return { action: 'pan-end' };
      }

      if (activeStroke && activeStroke.pointerId === event.pointerId) {
        const finished = activeStroke;
        activeStroke = null;
        onStrokeEnd(event, finished);
        return { action: 'stroke-end' };
      }

      return { action: 'idle' };
    }

    function handleCancel(event) {
      const type = event.pointerType || 'mouse';
      if (type === 'touch') touches.delete(event.pointerId);
      if (multiTouch && touches.size === 0) {
        multiTouch = null;
        onPanZoomEnd();
      }
      if (spacePanPointerId === event.pointerId) {
        spacePanPointerId = null;
        spacePanPrev = null;
        onPanZoomEnd();
      }
      if (activeStroke && activeStroke.pointerId === event.pointerId) {
        cancelActiveStroke('pointercancel');
        return { action: 'stroke-cancelled' };
      }
      return { action: 'cancelled' };
    }

    function handleLeave() {
      onHoverEnd();
    }

    return {
      handleDown,
      handleMove,
      handleUp,
      handleCancel,
      handleLeave,
      isPenLatched: () => isPenLatched(now()),
      activeTouchCount: () => touches.size,
    };
  }

  function createPaintCanvas({
    stage,
    frame,
    docCanvas,
    lineArtCanvas,
    liveCanvas,
    cursorEl,
    loupeEl,
    loupeCanvas,
    getState,
    onColorPicked,
    onHistoryChanged,
    onViewChanged,
    onSelectionChanged,
    onTextRequest,
    onToolSound,
    onUndoGesture,
    onRedoGesture,
    onDirtyCommit,
  }) {
    const docCtx = docCanvas.getContext('2d', { willReadFrequently: true });
    const lineArtCtx = lineArtCanvas?.getContext('2d', { willReadFrequently: true }) ?? null;
    let liveCtx = null;
    try {
      liveCtx = liveCanvas.getContext('2d', { desynchronized: true, alpha: true });
    } catch { /* fallback below */ }
    if (!liveCtx) liveCtx = liveCanvas.getContext('2d', { alpha: true });
    const loupeCtx = loupeCanvas?.getContext('2d') ?? null;

    const modeState = {
      smooth: { buffer: null, undo: T.createUndoStack(), view: null, coloringId: null },
      pixel: { buffer: null, undo: T.createUndoStack(), view: null, coloringId: null },
    };

    let currentModeId = 'smooth';
    let fitted = true;
    let view = { scale: 1, tx: 0, ty: 0 };
    let spaceHeld = false;
    let shiftHeld = false;
    let strokeCtx = null;
    let cancelWipe = null;
    let patternCache = { key: '', pattern: null };

    // Floating marquee selection: { x, y, width, height, imageData, lifted, dragging, dragOffsetX, dragOffsetY, beforeFull }
    let selection = null;

    function modeConfig() {
      return T.CANVAS_MODES[currentModeId] || T.CANVAS_MODES.smooth;
    }

    // The stage's content box, where the frame is placed: its 1px border is
    // outside it, so pointer positions map to document pixels exactly.
    function stageBox() {
      const r = stage.getBoundingClientRect();
      return {
        left: r.left + stage.clientLeft,
        top: r.top + stage.clientTop,
        width: stage.clientWidth,
        height: stage.clientHeight,
      };
    }

    function activeUndo() {
      return modeState[currentModeId].undo;
    }

    function fillPaper(ctx, width, height) {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = T.PAPER_COLOR;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    function getFillStyle(ctx, color, patternId) {
      if (!patternId || patternId === 'solid') return color;
      const key = `${patternId}|${color}`;
      if (patternCache.key === key && patternCache.pattern) return patternCache.pattern;
      const meta = T.PATTERNS.find((p) => p.id === patternId);
      const tileSize = meta?.tile || 16;
      const tile = T.buildPatternTileData(patternId, color, tileSize);
      const off = document.createElement('canvas');
      off.width = tile.width;
      off.height = tile.height;
      off.getContext('2d').putImageData(new ImageData(tile.data, tile.width, tile.height), 0, 0);
      const pat = ctx.createPattern(off, 'repeat');
      patternCache = { key, pattern: pat };
      return pat || color;
    }

    function renderLineArtLayer() {
      if (!lineArtCanvas || !lineArtCtx) return;
      const cfg = modeConfig();
      lineArtCanvas.width = cfg.width;
      lineArtCanvas.height = cfg.height;
      lineArtCtx.clearRect(0, 0, cfg.width, cfg.height);
      const cid = modeState[currentModeId].coloringId;
      if (!cid) return;
      const page = Stamps.COLORING_PAGES.find((p) => p.id === cid);
      if (page) page.draw(lineArtCtx, cfg.width, cfg.height);
    }

    function applyColoring(coloringId) {
      modeState[currentModeId].coloringId = coloringId || null;
      renderLineArtLayer();
    }

    function setColoringPage(coloringId) {
      modeState[currentModeId].coloringId = coloringId || null;
      renderLineArtLayer();
      onDirtyCommit?.();
    }

    function getColoringPageId() {
      return modeState[currentModeId].coloringId;
    }

    function applyTransform() {
      const cfg = modeConfig();
      frame.style.width = `${cfg.width}px`;
      frame.style.height = `${cfg.height}px`;
      frame.style.transform = `translate3d(${view.tx}px, ${view.ty}px, 0) scale(${view.scale})`;
      frame.dataset.pixelated = cfg.pixelated ? '1' : '0';
      frame.dataset.showGrid = cfg.pixelated && view.scale >= 4 ? '1' : '0';
      onViewChanged?.({ scale: view.scale, mode: currentModeId });
    }

    function fitToStage() {
      fitted = true;
      const cfg = modeConfig();
      const rect = stageBox();
      if (rect.width < 10 || rect.height < 10) return;
      view = T.fitTransform(rect.width, rect.height, cfg.width, cfg.height, {
        padding: rect.width < 720 ? 18 : 34,
        pixelated: cfg.pixelated,
      });
      modeState[currentModeId].view = { ...view };
      applyTransform();
    }

    function saveCurrentBuffer() {
      const cfg = modeConfig();
      modeState[currentModeId].buffer = docCtx.getImageData(0, 0, cfg.width, cfg.height);
      modeState[currentModeId].view = { ...view };
    }

    function emitHistory() {
      const stack = activeUndo();
      onHistoryChanged?.({ canUndo: stack.canUndo(), canRedo: stack.canRedo() });
    }

    function renderSelectionOverlay() {
      const cfg = modeConfig();
      liveCtx.clearRect(0, 0, cfg.width, cfg.height);
      if (!selection) return;
      if (selection.imageData) {
        const tmp = document.createElement('canvas');
        tmp.width = selection.width;
        tmp.height = selection.height;
        tmp.getContext('2d').putImageData(selection.imageData, 0, 0);
        liveCtx.drawImage(tmp, Math.round(selection.x), Math.round(selection.y));
      }
      liveCtx.save();
      liveCtx.strokeStyle = '#805d28';
      liveCtx.lineWidth = Math.max(1, 1.5 / view.scale);
      liveCtx.setLineDash([Math.max(3, 6 / view.scale), Math.max(2, 4 / view.scale)]);
      liveCtx.strokeRect(
        Math.round(selection.x) + 0.5,
        Math.round(selection.y) + 0.5,
        Math.round(selection.width),
        Math.round(selection.height),
      );
      liveCtx.restore();
    }

    function commitSelection({ pushUndo = true } = {}) {
      if (!selection) return false;
      const cfg = modeConfig();
      if (selection.imageData) {
        const tmp = document.createElement('canvas');
        tmp.width = selection.width;
        tmp.height = selection.height;
        tmp.getContext('2d').putImageData(selection.imageData, 0, 0);
        docCtx.drawImage(tmp, Math.round(selection.x), Math.round(selection.y));
        if (pushUndo && selection.beforeFull) {
          const afterFull = docCtx.getImageData(0, 0, cfg.width, cfg.height);
          activeUndo().push({
            rect: { x: 0, y: 0, width: cfg.width, height: cfg.height },
            before: selection.beforeFull,
            after: afterFull,
          });
          emitHistory();
          onDirtyCommit?.();
        }
      }
      selection = null;
      liveCtx.clearRect(0, 0, cfg.width, cfg.height);
      onSelectionChanged?.(false);
      return true;
    }

    function transformSelection(kind) {
      if (!selection || !selection.imageData) return false;
      const { data, width, height } = selection.imageData;
      if (kind === 'flipH') {
        selection.imageData = new ImageData(T.flipRgbaH(data, width, height), width, height);
      } else if (kind === 'flipV') {
        selection.imageData = new ImageData(T.flipRgbaV(data, width, height), width, height);
      } else if (kind === 'rotate90') {
        const rot = T.rotateRgba90CW(data, width, height);
        const cx = selection.x + selection.width / 2;
        const cy = selection.y + selection.height / 2;
        selection.width = rot.width;
        selection.height = rot.height;
        selection.x = Math.round(cx - rot.width / 2);
        selection.y = Math.round(cy - rot.height / 2);
        selection.imageData = new ImageData(rot.data, rot.width, rot.height);
      } else if (kind === 'duplicate') {
        const tmp = document.createElement('canvas');
        tmp.width = width;
        tmp.height = height;
        tmp.getContext('2d').putImageData(selection.imageData, 0, 0);
        docCtx.drawImage(tmp, Math.round(selection.x), Math.round(selection.y));
        selection.x += Math.max(8, Math.round(width * 0.12));
        selection.y += Math.max(8, Math.round(height * 0.12));
      } else if (kind === 'delete') {
        const cfg = modeConfig();
        if (selection.beforeFull) {
          const afterFull = docCtx.getImageData(0, 0, cfg.width, cfg.height);
          activeUndo().push({
            rect: { x: 0, y: 0, width: cfg.width, height: cfg.height },
            before: selection.beforeFull,
            after: afterFull,
          });
          emitHistory();
          onDirtyCommit?.();
        }
        selection = null;
        liveCtx.clearRect(0, 0, cfg.width, cfg.height);
        onSelectionChanged?.(false);
        return true;
      }
      renderSelectionOverlay();
      return true;
    }

    function captureSelectionAsStampPixels() {
      if (!selection || !selection.imageData) return null;
      return T.captureBufferAsStamp(selection.imageData.data, selection.width, selection.height, 16);
    }

    function setMode(nextModeId, { fit = true } = {}) {
      if (!T.CANVAS_MODES[nextModeId]) return;
      commitSelection();
      if (cancelWipe) { cancelWipe(); cancelWipe = null; }
      if (nextModeId !== currentModeId && docCanvas.width > 0 && docCanvas.height > 0) {
        saveCurrentBuffer();
      }
      currentModeId = nextModeId;
      const cfg = modeConfig();
      docCanvas.width = cfg.width;
      docCanvas.height = cfg.height;
      liveCanvas.width = cfg.width;
      liveCanvas.height = cfg.height;
      docCtx.imageSmoothingEnabled = !cfg.pixelated;
      liveCtx.imageSmoothingEnabled = !cfg.pixelated;

      const saved = modeState[currentModeId].buffer;
      if (saved && saved.width === cfg.width && saved.height === cfg.height) {
        docCtx.putImageData(saved, 0, 0);
      } else {
        fillPaper(docCtx, cfg.width, cfg.height);
      }
      liveCtx.clearRect(0, 0, cfg.width, cfg.height);
      renderLineArtLayer();

      if (fit || !modeState[currentModeId].view) {
        fitToStage();
      } else {
        view = { ...modeState[currentModeId].view };
        applyTransform();
      }
      emitHistory();
    }

    function expandDirty(dirty, x, y, radius) {
      dirty.minX = Math.min(dirty.minX, x - radius);
      dirty.minY = Math.min(dirty.minY, y - radius);
      dirty.maxX = Math.max(dirty.maxX, x + radius);
      dirty.maxY = Math.max(dirty.maxY, y + radius);
    }

    function effectiveStrokeSize(tool, baseSize, mode) {
      if (mode.pixelated) {
        const scaled = Math.max(1, Math.min(8, Math.round(baseSize / 6)));
        return tool === 'eraser' ? Math.max(1, scaled + 1) : scaled;
      }
      return tool === 'pen' ? Math.max(1, Math.round(baseSize * 0.55)) : baseSize;
    }

    function stampPixelBlock(ctx, x, y, size, color, patternId) {
      const half = Math.floor(size / 2);
      const ix = Math.round(x) - half;
      const iy = Math.round(y) - half;
      if (!patternId || patternId === 'solid') {
        ctx.fillStyle = color;
        ctx.fillRect(ix, iy, size, size);
        return;
      }
      const fg = T.hexToRgb(color);
      for (let dy = 0; dy < size; dy += 1) {
        for (let dx = 0; dx < size; dx += 1) {
          const rgb = T.sampleFillRgb(patternId, ix + dx, iy + dy, fg);
          ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          ctx.fillRect(ix + dx, iy + dy, 1, 1);
        }
      }
    }

    function renderLiveSmoothStroke() {
      const cfg = modeConfig();
      liveCtx.clearRect(0, 0, cfg.width, cfg.height);
      if (!strokeCtx || strokeCtx.points.length === 0) return;

      const { tool, color, patternId, baseSize, opacity, points, pointerType } = strokeCtx;
      const style = tool === 'eraser' ? T.PAPER_COLOR : getFillStyle(liveCtx, color, patternId);
      const isDynamic = tool === 'brush';

      liveCtx.save();
      liveCtx.lineCap = 'round';
      liveCtx.lineJoin = 'round';
      liveCtx.strokeStyle = style;
      liveCtx.fillStyle = style;
      liveCtx.globalAlpha = tool === 'eraser' ? 1 : opacity;

      if (points.length === 1) {
        const p = points[0];
        const w = T.pressureWidth(baseSize, p.pressure, pointerType, { dynamic: isDynamic }) * (p.tiltRatio ?? 1);
        liveCtx.beginPath();
        liveCtx.arc(p.x, p.y, Math.max(0.5, w / 2), 0, Math.PI * 2);
        liveCtx.fill();
        liveCtx.restore();
        return;
      }

      // Every segment but the last ends at a midpoint that new points can't
      // move, so each is drawn once onto the stroke's own layer; only the
      // unfinished tail is drawn again on each move.
      if (!strokeCtx.layer) {
        const layer = document.createElement('canvas');
        layer.width = cfg.width;
        layer.height = cfg.height;
        const lctx = layer.getContext('2d');
        lctx.lineCap = 'round';
        lctx.lineJoin = 'round';
        lctx.strokeStyle = tool === 'eraser' ? T.PAPER_COLOR : getFillStyle(lctx, color, patternId);
        lctx.globalAlpha = tool === 'eraser' ? 1 : opacity;
        strokeCtx.layer = layer;
        strokeCtx.layerCtx = lctx;
        strokeCtx.drawnSegments = 0;
      }
      const strokeSegment = (ctx, seg) => {
        const pressure = seg.to.pressure ?? 0.5;
        ctx.lineWidth = T.pressureWidth(baseSize, pressure, pointerType, { dynamic: isDynamic }) * (seg.to.tiltRatio ?? 1);
        ctx.beginPath();
        ctx.moveTo(seg.from.x, seg.from.y);
        ctx.quadraticCurveTo(seg.control.x, seg.control.y, seg.to.x, seg.to.y);
        ctx.stroke();
      };
      const finished = points.length - 2;
      for (let i = strokeCtx.drawnSegments; i < finished; i += 1) {
        strokeSegment(strokeCtx.layerCtx, T.midpointSegmentAt(points, i));
      }
      strokeCtx.drawnSegments = Math.max(strokeCtx.drawnSegments, finished);
      liveCtx.globalAlpha = 1;
      liveCtx.drawImage(strokeCtx.layer, 0, 0);
      liveCtx.globalAlpha = tool === 'eraser' ? 1 : opacity;
      strokeSegment(liveCtx, T.midpointSegmentAt(points, points.length - 2));
      liveCtx.restore();
    }

    function renderLiveShape() {
      const cfg = modeConfig();
      liveCtx.clearRect(0, 0, cfg.width, cfg.height);
      if (!strokeCtx) return;
      const { shapeKind, shapeFill, startPt, endPt, color, patternId, baseSize, opacity } = strokeCtx;
      const box = T.constrainShape(startPt.x, startPt.y, endPt.x, endPt.y, shapeKind, shiftHeld);
      const x = Math.min(box.x0, box.x1);
      const y = Math.min(box.y0, box.y1);
      const w = Math.abs(box.x1 - box.x0);
      const h = Math.abs(box.y1 - box.y0);

      liveCtx.save();
      liveCtx.globalAlpha = opacity;
      liveCtx.lineWidth = Math.max(1, cfg.pixelated ? Math.max(1, Math.round(baseSize / 5)) : baseSize * 0.45);
      liveCtx.lineCap = 'round';
      liveCtx.lineJoin = 'round';
      liveCtx.strokeStyle = color;
      liveCtx.fillStyle = shapeFill === 'pattern'
        ? getFillStyle(liveCtx, color, patternId && patternId !== 'solid' ? patternId : T.PATTERNS[0].id)
        : color;

      if (cfg.pixelated) {
        // Whole pixels, like the brush; the canvas's own strokes anti-alias.
        const px = T.pixelShape(shapeKind, box.x0, box.y0, box.x1, box.y1, liveCtx.lineWidth);
        if (shapeFill !== 'outline') for (const [rx, ry, rw, rh] of px.fill) liveCtx.fillRect(rx, ry, rw, rh);
        liveCtx.fillStyle = color;
        for (const [rx, ry, rw, rh] of px.outline) liveCtx.fillRect(rx, ry, rw, rh);
      } else if (shapeKind === 'line') {
        liveCtx.beginPath();
        liveCtx.moveTo(box.x0, box.y0);
        liveCtx.lineTo(box.x1, box.y1);
        liveCtx.stroke();
      } else if (shapeKind === 'rect') {
        if (shapeFill !== 'outline') liveCtx.fillRect(x, y, w, h);
        liveCtx.strokeRect(x, y, w, h);
      } else if (shapeKind === 'ellipse') {
        liveCtx.beginPath();
        liveCtx.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
        if (shapeFill !== 'outline') liveCtx.fill();
        liveCtx.stroke();
      }
      liveCtx.restore();

      strokeCtx.dirty = {
        minX: Math.min(box.x0, box.x1) - baseSize - 6,
        minY: Math.min(box.y0, box.y1) - baseSize - 6,
        maxX: Math.max(box.x0, box.x1) + baseSize + 6,
        maxY: Math.max(box.y0, box.y1) + baseSize + 6,
      };
    }

    function drawSprayCluster(pt) {
      const cfg = modeConfig();
      const radius = cfg.pixelated ? Math.max(5, strokeCtx.baseSize * 2.2) : Math.max(10, strokeCtx.baseSize * 1.45);
      const dabs = T.sprayDabs(pt.x, pt.y, radius, strokeCtx.sprayDensity);
      liveCtx.save();
      liveCtx.fillStyle = strokeCtx.color;
      liveCtx.globalAlpha = strokeCtx.opacity * 0.85;
      for (const d of dabs) {
        if (cfg.pixelated) {
          liveCtx.fillRect(Math.round(d.x), Math.round(d.y), 1, 1);
        } else {
          liveCtx.beginPath();
          liveCtx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
          liveCtx.fill();
        }
      }
      liveCtx.restore();
      expandDirty(strokeCtx.dirty, pt.x, pt.y, radius + 4);
    }

    function placeStampAt(pt) {
      const cfg = modeConfig();
      const sz = cfg.pixelated ? Math.max(12, Math.round(strokeCtx.stampSize * 0.45)) : strokeCtx.stampSize;
      Stamps.renderStamp(liveCtx, strokeCtx.stamp, pt.x, pt.y, {
        size: sz,
        rotationDeg: strokeCtx.stampRotation,
        color: strokeCtx.color,
        opacity: strokeCtx.opacity,
      });
      expandDirty(strokeCtx.dirty, pt.x, pt.y, sz * 0.8 + 6);
    }

    function updateLoupe(docPoint, clientX, clientY, visible) {
      if (!loupeEl || !loupeCtx) return;
      const cfg = modeConfig();
      if (!visible || !cfg.pixelated) {
        loupeEl.hidden = true;
        return;
      }
      const stageRect = stageBox();
      const lx = Math.max(54, Math.min(stageRect.width - 54, clientX - stageRect.left));
      const ly = Math.max(54, clientY - stageRect.top - 78);
      loupeEl.hidden = false;
      loupeEl.style.transform = `translate3d(${lx}px, ${ly}px, 0)`;

      const sampleSpan = 15;
      const half = Math.floor(sampleSpan / 2);
      const sx = Math.round(docPoint.x) - half;
      const sy = Math.round(docPoint.y) - half;
      const lw = loupeCanvas.width;
      const lh = loupeCanvas.height;

      loupeCtx.imageSmoothingEnabled = false;
      loupeCtx.fillStyle = T.PAPER_COLOR;
      loupeCtx.fillRect(0, 0, lw, lh);
      loupeCtx.drawImage(docCanvas, sx, sy, sampleSpan, sampleSpan, 0, 0, lw, lh);
      if (lineArtCanvas) loupeCtx.drawImage(lineArtCanvas, sx, sy, sampleSpan, sampleSpan, 0, 0, lw, lh);
      loupeCtx.drawImage(liveCanvas, sx, sy, sampleSpan, sampleSpan, 0, 0, lw, lh);

      const cell = lw / sampleSpan;
      loupeCtx.strokeStyle = 'rgba(128, 93, 40, 0.85)';
      loupeCtx.lineWidth = 1.5;
      loupeCtx.strokeRect(half * cell + 0.75, half * cell + 0.75, cell - 1.5, cell - 1.5);
    }

    function updateCursor(event, visible) {
      if (!cursorEl) return;
      if (!visible) {
        cursorEl.hidden = true;
        return;
      }
      const state = getState();
      if (['select', 'bucket', 'text'].includes(state.tool)) {
        cursorEl.hidden = true;
        return;
      }
      const stageRect = stageBox();
      const cfg = modeConfig();
      const size = state.tool === 'stamp'
        ? (cfg.pixelated ? Math.max(12, Math.round(state.stampSize * 0.45)) : state.stampSize)
        : effectiveStrokeSize(state.tool, state.size, cfg);
      const px = Math.max(8, size * view.scale);
      cursorEl.hidden = false;
      cursorEl.style.width = `${px}px`;
      cursorEl.style.height = `${px}px`;
      cursorEl.style.transform = `translate3d(${event.clientX - stageRect.left}px, ${event.clientY - stageRect.top}px, 0)`;
      cursorEl.dataset.pixelated = cfg.pixelated ? '1' : '0';
    }

    function pickColorAt(event) {
      const cfg = modeConfig();
      const pt = T.clientToDoc(event.clientX, event.clientY, stageBox(), view);
      const x = Math.max(0, Math.min(cfg.width - 1, Math.floor(pt.x)));
      const y = Math.max(0, Math.min(cfg.height - 1, Math.floor(pt.y)));
      const pixel = docCtx.getImageData(x, y, 1, 1).data;
      onColorPicked?.(T.rgbToHex(pixel[0], pixel[1], pixel[2]));
    }

    function executeBucketFill(pt, state) {
      const cfg = modeConfig();
      const before = docCtx.getImageData(0, 0, cfg.width, cfg.height);
      const working = new ImageData(new Uint8ClampedArray(before.data), cfg.width, cfg.height);
      const barrierData = modeState[currentModeId].coloringId && lineArtCtx
        ? lineArtCtx.getImageData(0, 0, cfg.width, cfg.height).data
        : null;
      const filled = T.floodFill(working, pt.x, pt.y, {
        color: state.color,
        patternId: state.patternId,
        tolerance: cfg.pixelated ? 0 : 28,
        barrierData,
      });
      if (!filled) return;
      docCtx.putImageData(working, 0, 0);
      const rect = { x: filled.x, y: filled.y, width: filled.width, height: filled.height };
      // Slice compact dirty-rect patches for fast Undo/Redo.
      const beforePatch = new ImageData(rect.width, rect.height);
      const afterPatch = docCtx.getImageData(rect.x, rect.y, rect.width, rect.height);
      for (let row = 0; row < rect.height; row += 1) {
        const srcStart = ((rect.y + row) * cfg.width + rect.x) * 4;
        beforePatch.data.set(before.data.subarray(srcStart, srcStart + rect.width * 4), row * rect.width * 4);
      }
      activeUndo().push({ rect, before: beforePatch, after: afterPatch });
      emitHistory();
      onToolSound?.('bucket');
      onDirtyCommit?.();
    }

    function stampText({ text, x, y, font, size, color, opacity = 1 }) {
      const clean = String(text || '').trim();
      if (!clean) return false;
      const cfg = modeConfig();
      const before = docCtx.getImageData(0, 0, cfg.width, cfg.height);
      docCtx.save();
      docCtx.globalAlpha = opacity;
      docCtx.fillStyle = color;
      const px = cfg.pixelated ? Math.max(10, Math.round(size * 0.45)) : size;
      docCtx.font = `600 ${px}px ${font}`;
      docCtx.textBaseline = 'top';
      const lines = clean.split('\n');
      lines.forEach((line, idx) => docCtx.fillText(line, x, y + idx * Math.round(px * 1.25)));
      docCtx.restore();
      const after = docCtx.getImageData(0, 0, cfg.width, cfg.height);
      activeUndo().push({ rect: { x: 0, y: 0, width: cfg.width, height: cfg.height }, before, after });
      emitHistory();
      onToolSound?.('stamp');
      onDirtyCommit?.();
      return true;
    }

    function beginStroke(event, active) {
      if (cancelWipe) { cancelWipe(); cancelWipe = null; }
      const state = getState();
      const tool = active.overrideTool || state.tool;
      const cfg = modeConfig();
      const pt = T.clientToDoc(event.clientX, event.clientY, stageBox(), view);

      if (tool !== 'select' && selection) commitSelection();

      if (tool === 'eyedropper') {
        pickColorAt(event);
        return;
      }

      if (tool === 'bucket') {
        // A finger may turn out to be the first of a pinch, pan or two-finger
        // undo; fill only once the single-finger tap completes.
        if (active.pointerType === 'touch') {
          strokeCtx = { tool: 'bucket-pending', pt, state: { ...state } };
          return;
        }
        executeBucketFill(pt, state);
        return;
      }

      if (tool === 'text') {
        onTextRequest?.({ docX: pt.x, docY: pt.y, clientX: event.clientX, clientY: event.clientY });
        return;
      }

      if (tool === 'select') {
        // Clicking inside an active floating selection drags it; clicking outside commits & starts new marquee.
        if (selection && selection.imageData &&
            pt.x >= selection.x && pt.x <= selection.x + selection.width &&
            pt.y >= selection.y && pt.y <= selection.y + selection.height) {
          selection.dragging = true;
          selection.dragOffsetX = pt.x - selection.x;
          selection.dragOffsetY = pt.y - selection.y;
          strokeCtx = { tool: 'select-drag' };
          return;
        }
        commitSelection();
        strokeCtx = { tool: 'select-marquee', startPt: pt, endPt: pt };
        return;
      }

      const baseSize = effectiveStrokeSize(tool, state.size, cfg);
      const tiltRatio = tool === 'brush' && active.pointerType === 'pen'
        ? T.tiltScale(event.tiltX, event.tiltY)
        : 1;
      const sample = { x: pt.x, y: pt.y, pressure: event.pressure ?? 0.5, tiltRatio };

      if (tool === 'shape') {
        strokeCtx = {
          tool: 'shape',
          shapeKind: state.shapeKind || 'rect',
          shapeFill: state.shapeFill || 'outline',
          startPt: pt,
          endPt: pt,
          color: state.color,
          patternId: state.patternId,
          baseSize,
          opacity: state.opacity,
          dirty: { minX: pt.x, minY: pt.y, maxX: pt.x, maxY: pt.y },
        };
        renderLiveShape();
        return;
      }

      if (tool === 'stamp') {
        const stamp = state.activeStamp;
        if (!stamp) return;
        strokeCtx = {
          tool: 'stamp',
          stamp,
          stampSize: state.stampSize || 56,
          stampRotation: state.stampRotation || 0,
          stampTrail: state.stampTrail !== false,
          color: state.color,
          opacity: state.opacity,
          lastStampPt: pt,
          dirty: { minX: pt.x, minY: pt.y, maxX: pt.x, maxY: pt.y },
        };
        placeStampAt(pt);
        onToolSound?.('stamp');
        return;
      }

      if (tool === 'spray') {
        strokeCtx = {
          tool: 'spray',
          sprayDensity: state.sprayDensity || 'medium',
          color: state.color,
          baseSize,
          opacity: state.opacity,
          dirty: { minX: pt.x, minY: pt.y, maxX: pt.x, maxY: pt.y },
          lastSoundAt: performance.now(),
        };
        drawSprayCluster(pt);
        onToolSound?.('spray');
        return;
      }

      strokeCtx = {
        tool,
        color: state.color,
        patternId: tool === 'eraser' ? null : state.patternId,
        baseSize,
        opacity: state.opacity,
        pointerType: active.pointerType,
        points: [sample],
        dirty: {
          minX: pt.x - baseSize - 4,
          minY: pt.y - baseSize - 4,
          maxX: pt.x + baseSize + 4,
          maxY: pt.y + baseSize + 4,
        },
      };

      if (cfg.pixelated) {
        liveCtx.save();
        liveCtx.globalAlpha = tool === 'eraser' ? 1 : state.opacity;
        stampPixelBlock(liveCtx, pt.x, pt.y, baseSize, tool === 'eraser' ? T.PAPER_COLOR : state.color, strokeCtx.patternId);
        liveCtx.restore();
        if (active.pointerType === 'touch') updateLoupe(pt, event.clientX, event.clientY, true);
      } else {
        renderLiveSmoothStroke();
      }
    }

    function extendStroke(samples, active) {
      if (!strokeCtx) {
        const state = getState();
        if ((active.overrideTool || state.tool) === 'eyedropper') {
          pickColorAt(samples[samples.length - 1]);
        }
        return;
      }
      const cfg = modeConfig();
      const stageRect = stageBox();
      const lastEvent = samples[samples.length - 1];
      const latestPt = T.clientToDoc(lastEvent.clientX, lastEvent.clientY, stageRect, view);

      if (strokeCtx.tool === 'select-drag' && selection) {
        selection.x = latestPt.x - selection.dragOffsetX;
        selection.y = latestPt.y - selection.dragOffsetY;
        renderSelectionOverlay();
        return;
      }

      if (strokeCtx.tool === 'select-marquee') {
        strokeCtx.endPt = latestPt;
        const x = Math.min(strokeCtx.startPt.x, latestPt.x);
        const y = Math.min(strokeCtx.startPt.y, latestPt.y);
        const w = Math.abs(latestPt.x - strokeCtx.startPt.x);
        const h = Math.abs(latestPt.y - strokeCtx.startPt.y);
        liveCtx.clearRect(0, 0, cfg.width, cfg.height);
        liveCtx.save();
        liveCtx.strokeStyle = '#805d28';
        liveCtx.fillStyle = 'rgba(212, 173, 102, 0.14)';
        liveCtx.lineWidth = Math.max(1, 1.5 / view.scale);
        liveCtx.setLineDash([Math.max(3, 6 / view.scale), Math.max(2, 4 / view.scale)]);
        liveCtx.fillRect(x, y, w, h);
        liveCtx.strokeRect(x, y, w, h);
        liveCtx.restore();
        return;
      }

      if (strokeCtx.tool === 'shape') {
        strokeCtx.endPt = latestPt;
        renderLiveShape();
        return;
      }

      if (strokeCtx.tool === 'stamp') {
        if (!strokeCtx.stampTrail) return;
        const spacing = (cfg.pixelated ? strokeCtx.stampSize * 0.42 : strokeCtx.stampSize * 0.78);
        for (const s of samples) {
          const pt = T.clientToDoc(s.clientX, s.clientY, stageRect, view);
          if (Math.hypot(pt.x - strokeCtx.lastStampPt.x, pt.y - strokeCtx.lastStampPt.y) >= Math.max(10, spacing)) {
            placeStampAt(pt);
            strokeCtx.lastStampPt = pt;
            onToolSound?.('stamp');
          }
        }
        return;
      }

      if (strokeCtx.tool === 'spray') {
        for (const s of samples) {
          const pt = T.clientToDoc(s.clientX, s.clientY, stageRect, view);
          drawSprayCluster(pt);
        }
        const now = performance.now();
        if (now - strokeCtx.lastSoundAt > 90) {
          strokeCtx.lastSoundAt = now;
          onToolSound?.('spray');
        }
        return;
      }

      const strokeColor = strokeCtx.tool === 'eraser' ? T.PAPER_COLOR : strokeCtx.color;
      let lastPt = strokeCtx.points[strokeCtx.points.length - 1];

      for (const sample of samples) {
        const pt = T.clientToDoc(sample.clientX, sample.clientY, stageRect, view);
        const tiltRatio = strokeCtx.tool === 'brush' && strokeCtx.pointerType === 'pen'
          ? T.tiltScale(sample.tiltX, sample.tiltY)
          : 1;
        const point = { x: pt.x, y: pt.y, pressure: sample.pressure ?? 0.5, tiltRatio };
        const radius = strokeCtx.baseSize * 1.6 + 4;
        expandDirty(strokeCtx.dirty, pt.x, pt.y, radius);

        if (cfg.pixelated) {
          liveCtx.save();
          liveCtx.globalAlpha = strokeCtx.tool === 'eraser' ? 1 : strokeCtx.opacity;
          T.bresenhamLine(lastPt.x, lastPt.y, pt.x, pt.y, (px, py) => {
            stampPixelBlock(liveCtx, px, py, strokeCtx.baseSize, strokeColor, strokeCtx.patternId);
          });
          liveCtx.restore();
        }
        strokeCtx.points.push(point);
        lastPt = point;
      }

      if (!cfg.pixelated) {
        renderLiveSmoothStroke();
      } else if (strokeCtx.pointerType === 'touch') {
        updateLoupe(lastPt, lastEvent.clientX, lastEvent.clientY, true);
      }
    }

    function commitStroke() {
      if (!strokeCtx) return;
      const cfg = modeConfig();

      if (strokeCtx.tool === 'bucket-pending') {
        const { pt, state } = strokeCtx;
        strokeCtx = null;
        executeBucketFill(pt, state);
        return;
      }

      if (strokeCtx.tool === 'select-drag') {
        if (selection) selection.dragging = false;
        strokeCtx = null;
        return;
      }

      if (strokeCtx.tool === 'select-marquee') {
        const rect = T.clampDirtyRect({
          minX: Math.min(strokeCtx.startPt.x, strokeCtx.endPt.x),
          minY: Math.min(strokeCtx.startPt.y, strokeCtx.endPt.y),
          maxX: Math.max(strokeCtx.startPt.x, strokeCtx.endPt.x),
          maxY: Math.max(strokeCtx.startPt.y, strokeCtx.endPt.y),
        }, cfg.width, cfg.height, 0);
        strokeCtx = null;
        if (!rect || rect.width < 4 || rect.height < 4) {
          liveCtx.clearRect(0, 0, cfg.width, cfg.height);
          return;
        }
        const beforeFull = docCtx.getImageData(0, 0, cfg.width, cfg.height);
        const liftedData = docCtx.getImageData(rect.x, rect.y, rect.width, rect.height);
        docCtx.fillStyle = T.PAPER_COLOR;
        docCtx.fillRect(rect.x, rect.y, rect.width, rect.height);
        selection = {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          imageData: liftedData,
          beforeFull,
          dragging: false,
          dragOffsetX: 0,
          dragOffsetY: 0,
        };
        renderSelectionOverlay();
        onSelectionChanged?.(true);
        onToolSound?.('select');
        return;
      }

      const rect = T.clampDirtyRect(strokeCtx.dirty, cfg.width, cfg.height, 4);
      if (rect) {
        const before = docCtx.getImageData(rect.x, rect.y, rect.width, rect.height);
        docCtx.drawImage(liveCanvas, rect.x, rect.y, rect.width, rect.height, rect.x, rect.y, rect.width, rect.height);
        const after = docCtx.getImageData(rect.x, rect.y, rect.width, rect.height);
        activeUndo().push({ rect, before, after });
        emitHistory();
        if (strokeCtx.tool === 'shape') onToolSound?.('shape');
        onDirtyCommit?.();
      }
      liveCtx.clearRect(0, 0, cfg.width, cfg.height);
      strokeCtx = null;
      updateLoupe(null, 0, 0, false);
    }

    function cancelStroke() {
      const cfg = modeConfig();
      if (strokeCtx?.tool === 'select-drag') {
        if (selection) selection.dragging = false;
        strokeCtx = null;
        return;
      }
      liveCtx.clearRect(0, 0, cfg.width, cfg.height);
      strokeCtx = null;
      updateLoupe(null, 0, 0, false);
    }

    function undo() {
      if (selection) {
        // Undo while floating a selection cancels the uncommitted lift cleanly.
        const cfg = modeConfig();
        if (selection.beforeFull) docCtx.putImageData(selection.beforeFull, 0, 0);
        selection = null;
        liveCtx.clearRect(0, 0, cfg.width, cfg.height);
        onSelectionChanged?.(false);
        return true;
      }
      if (cancelWipe) { cancelWipe(); cancelWipe = null; }
      const entry = activeUndo().undo();
      if (!entry) return false;
      docCtx.putImageData(entry.before, entry.rect.x, entry.rect.y);
      if ('coloringBefore' in entry) applyColoring(entry.coloringBefore);
      emitHistory();
      onDirtyCommit?.();
      return true;
    }

    function redo() {
      commitSelection();
      if (cancelWipe) { cancelWipe(); cancelWipe = null; }
      const entry = activeUndo().redo();
      if (!entry) return false;
      docCtx.putImageData(entry.after, entry.rect.x, entry.rect.y);
      if ('coloringAfter' in entry) applyColoring(entry.coloringAfter);
      emitHistory();
      onDirtyCommit?.();
      return true;
    }

    function clearWithWipe(wipeId = 'rocket', { reducedMotion = false } = {}) {
      commitSelection();
      if (cancelWipe) { cancelWipe(); cancelWipe = null; }
      const cfg = modeConfig();
      const snapshot = document.createElement('canvas');
      snapshot.width = cfg.width;
      snapshot.height = cfg.height;
      snapshot.getContext('2d').drawImage(docCanvas, 0, 0);

      const rect = { x: 0, y: 0, width: cfg.width, height: cfg.height };
      const before = docCtx.getImageData(0, 0, cfg.width, cfg.height);
      fillPaper(docCtx, cfg.width, cfg.height);
      const after = docCtx.getImageData(0, 0, cfg.width, cfg.height);
      activeUndo().push({ rect, before, after });
      emitHistory();
      onDirtyCommit?.();

      const wipe = Fx.resolveWipe(wipeId, { reducedMotion });
      onToolSound?.(wipe.cue);
      cancelWipe = Fx.runClearWipe({
        wipeId: wipe.id,
        snapshotCanvas: snapshot,
        liveCanvas,
        reducedMotion,
        onComplete: () => { cancelWipe = null; },
      });
      return wipe;
    }

    function buildCompositeCanvas() {
      commitSelection();
      const cfg = modeConfig();
      const out = document.createElement('canvas');
      out.width = cfg.width;
      out.height = cfg.height;
      const octx = out.getContext('2d');
      octx.drawImage(docCanvas, 0, 0);
      if (modeState[currentModeId].coloringId && lineArtCanvas) {
        octx.save();
        octx.globalCompositeOperation = 'multiply';
        octx.drawImage(lineArtCanvas, 0, 0);
        octx.restore();
      }
      return out;
    }

    function exportPngBlob() {
      const out = buildCompositeCanvas();
      return new Promise((resolve) => out.toBlob((blob) => resolve(blob), 'image/png'));
    }

    function exportRawDataUrl() {
      commitSelection();
      return docCanvas.toDataURL('image/png');
    }

    // The picture as committing the selection would leave it, without
    // committing it: autosave must not end a selection being moved.
    function snapshotDataUrl() {
      if (!selection?.imageData) return docCanvas.toDataURL('image/png');
      const out = document.createElement('canvas');
      out.width = docCanvas.width;
      out.height = docCanvas.height;
      const octx = out.getContext('2d');
      octx.drawImage(docCanvas, 0, 0);
      const tmp = document.createElement('canvas');
      tmp.width = selection.width;
      tmp.height = selection.height;
      tmp.getContext('2d').putImageData(selection.imageData, 0, 0);
      octx.drawImage(tmp, Math.round(selection.x), Math.round(selection.y));
      return out.toDataURL('image/png');
    }

    function exportThumbDataUrl(maxW = 320, maxH = 200) {
      const comp = buildCompositeCanvas();
      const out = document.createElement('canvas');
      out.width = maxW;
      out.height = maxH;
      const octx = out.getContext('2d');
      octx.imageSmoothingEnabled = !modeConfig().pixelated;
      octx.drawImage(comp, 0, 0, maxW, maxH);
      return out.toDataURL('image/png');
    }

    function pngDataUrlToBlobUrl(dataUrl) {
      const prefix = 'data:image/png;base64,';
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith(prefix)) return null;
      try {
        const bin = atob(dataUrl.slice(prefix.length));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      } catch {
        return null;
      }
    }

    function decodePng(dataUrl) {
      return new Promise((resolve) => {
        const blobUrl = pngDataUrlToBlobUrl(dataUrl);
        if (!blobUrl) { resolve(null); return; }
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(blobUrl); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(blobUrl); resolve(null); };
        img.src = blobUrl;
      });
    }

    let loadGeneration = 0;

    // Resolves true once the picture is on the canvas. Nothing changes until
    // the image has decoded: a picture that won't decode changes no mode,
    // and one decoding when another load starts is dropped.
    async function loadDataUrl(dataUrl, { mode, coloringId = null, recordUndo = true, shouldApply = null } = {}) {
      const generation = ++loadGeneration;
      const target = mode && T.CANVAS_MODES[mode] ? mode : currentModeId;
      const img = await decodePng(dataUrl);
      if (!img || generation !== loadGeneration) return false;
      // The caller may withdraw a load that finished too late (startup's
      // draft restore once the person has started drawing).
      if (shouldApply && !shouldApply()) return false;
      if (target !== currentModeId) setMode(target, { fit: true });
      commitSelection();
      const cfg = modeConfig();
      const before = recordUndo ? docCtx.getImageData(0, 0, cfg.width, cfg.height) : null;
      const coloringBefore = modeState[currentModeId].coloringId;
      fillPaper(docCtx, cfg.width, cfg.height);
      docCtx.imageSmoothingEnabled = !cfg.pixelated;
      docCtx.drawImage(img, 0, 0, cfg.width, cfg.height);
      if (recordUndo && before) {
        const after = docCtx.getImageData(0, 0, cfg.width, cfg.height);
        activeUndo().push({
          rect: { x: 0, y: 0, width: cfg.width, height: cfg.height },
          before,
          after,
          coloringBefore,
          coloringAfter: coloringId || null,
        });
      }
      applyColoring(coloringId);
      emitHistory();
      return true;
    }

    const router = createPointerRouter({
      isFingerDrawEnabled: () => getState().fingerDraws,
      isSpacePanning: () => spaceHeld,
      onStrokeStart: (event, active) => beginStroke(event, active),
      onStrokeMove: (samples, active) => extendStroke(samples, active),
      onStrokeEnd: () => commitStroke(),
      onStrokeCancel: () => cancelStroke(),
      onEyedrop: (event) => pickColorAt(event),
      onHover: (event) => updateCursor(event, true),
      onHoverEnd: () => updateCursor(null, false),
      onPanZoomMove: ({ dx, dy, scaleFactor, cx, cy }) => {
        const cfg = modeConfig();
        const rect = stageBox();
        let next = { scale: view.scale, tx: view.tx + dx, ty: view.ty + dy };
        if (scaleFactor !== 1) {
          next = T.zoomAroundPoint(next, scaleFactor, cx - rect.left, cy - rect.top, rect.width, rect.height, cfg.width, cfg.height, cfg);
        } else {
          next = T.clampTransform(next, rect.width, rect.height, cfg.width, cfg.height, cfg);
        }
        fitted = false;
        view = next;
        modeState[currentModeId].view = { ...view };
        applyTransform();
      },
      onUndoGesture: () => onUndoGesture?.(),
      onRedoGesture: () => onRedoGesture?.(),
    });

    stage.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      try { stage.setPointerCapture(event.pointerId); } catch { /* synthetic events */ }
      updateCursor(event, false);
      router.handleDown(event);
    });

    stage.addEventListener('pointermove', (event) => {
      const coalesced = typeof event.getCoalescedEvents === 'function'
        ? event.getCoalescedEvents()
        : null;
      router.handleMove(event, coalesced && coalesced.length ? coalesced : [event]);
    });

    stage.addEventListener('pointerup', (event) => {
      try {
        if (stage.hasPointerCapture?.(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      } catch { /* already released */ }
      router.handleUp(event);
    });

    stage.addEventListener('pointercancel', (event) => router.handleCancel(event));
    stage.addEventListener('pointerleave', () => router.handleLeave());
    stage.addEventListener('contextmenu', (event) => event.preventDefault());

    // Overscroll / trackpad history-swipe shield: consumes horizontal & pinch
    // wheel events over the studio canvas so swiping never navigates Back.
    stage.addEventListener('wheel', (event) => {
      event.preventDefault();
      const cfg = modeConfig();
      const rect = stageBox();
      fitted = false;
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * 0.008);
        view = T.zoomAroundPoint(
          view,
          factor,
          event.clientX - rect.left,
          event.clientY - rect.top,
          rect.width,
          rect.height,
          cfg.width,
          cfg.height,
          cfg,
        );
      } else {
        view = T.clampTransform(
          { scale: view.scale, tx: view.tx - event.deltaX, ty: view.ty - event.deltaY },
          rect.width,
          rect.height,
          cfg.width,
          cfg.height,
          cfg,
        );
      }
      modeState[currentModeId].view = { ...view };
      applyTransform();
    }, { passive: false });

    const resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
        const cfg = modeConfig();
        const rect = stageBox();
        if (rect.width < 10 || rect.height < 10) return;
        if (fitted) { fitToStage(); return; }
        view = T.clampTransform(view, rect.width, rect.height, cfg.width, cfg.height, cfg);
        applyTransform();
      })
      : null;
    resizeObserver?.observe(stage);

    setMode('smooth', { fit: true });

    return {
      setMode,
      getMode: () => currentModeId,
      fitToStage,
      undo,
      redo,
      clearWithWipe,
      setColoringPage,
      getColoringPageId,
      commitSelection,
      transformSelection,
      hasSelection: () => Boolean(selection && selection.imageData),
      captureSelectionAsStampPixels,
      stampText,
      exportPngBlob,
      exportRawDataUrl,
      snapshotDataUrl,
      exportThumbDataUrl,
      loadDataUrl,
      setSpaceHeld: (held) => { spaceHeld = !!held; stage.dataset.pan = spaceHeld ? '1' : '0'; },
      setShiftHeld: (held) => { shiftHeld = !!held; },
      destroy: () => { if (cancelWipe) cancelWipe(); resizeObserver?.disconnect(); },
    };
  }

  const exports = {
    PEN_PALM_LATCH_MS,
    PALM_CONTACT_PX,
    TAP_MAX_DURATION_MS,
    TAP_MAX_MOVE_PX,
    createPointerRouter,
    createPaintCanvas,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = exports;
  else window.PaintCanvas = exports;
})();
