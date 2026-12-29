function renderer(canvas, image, vertex, fragment, rows, motion) {
  const gl = canvas.getContext('webgl2', {
    depth: false,
    antialias: false,
    powerPreference: 'low-power',
  });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Using the still rider.', gl.getProgramInfoLog(program));
    return;
  }
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  let source;
  const time = gl.getUniformLocation(program, 'time');
  const pose = motion && gl.getUniformLocation(program, 'motion');
  return (seconds) => {
    if (image.complete && image.naturalWidth && source !== image.currentSrc) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      source = image.currentSrc;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(time, seconds);
    if (pose) gl.uniform4fv(pose, motion);
    gl.drawArrays(gl.TRIANGLES, 0, 100 * rows * 6);
  };
}

// The artwork uses a 100-column mesh with 10% extra
// space on all four sides. The caller owns the clock and visibility.
export function createRider(stage, vertex, fragment, rows, motion) {
  const image = stage.querySelector('img');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  let draw, seconds = 0;
  function resize(width) {
    canvas.width = Math.min(1680, Math.round(width * devicePixelRatio * 1.2));
    canvas.height = Math.round(canvas.width * rows / 100);
    draw(seconds);
  }
  const observer = new ResizeObserver(([entry]) => {
    if (draw) resize(entry.contentRect.width);
  });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    observer.disconnect();
    image.style.visibility = '';
    canvas.remove();
    draw = null;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    draw = undefined;
  });
  return (time) => {
    seconds = time;
    if (draw === undefined && image.complete && image.naturalWidth) {
      draw = renderer(canvas, image, vertex, fragment, rows, motion) ?? null;
      if (!draw) return;
      resize(stage.clientWidth);
      stage.append(canvas);
      image.style.visibility = 'hidden';
      observer.observe(stage);
    } else {
      draw?.(time);
    }
  };
}

// The BMX demo supplies its own clock. Standalone figures only advance
// while in view and while page motion is enabled.
export function animateRider(stage, vertex, fragment, rows, onFrame) {
  const draw = createRider(stage, vertex, fragment, rows);
  let frame, last;
  let seconds = 0;
  let visible = false;
  function tick(now) {
    if (last != null) seconds += Math.min(now - last, 64) / 1000;
    last = now;
    if (stage.style.opacity !== '0') {
      draw(seconds);
      onFrame?.(seconds);
    }
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = null;
    if (!visible || document.hidden || document.documentElement.classList.contains('still')) return;
    frame = requestAnimationFrame(tick);
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(stage);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('blanc-motion', sync);
}
