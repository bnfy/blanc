// Play the skater's footage over his still. The clip carries its own matte:
// the picture fills the top half of every frame and its alpha, in grey, the
// bottom half. One H.264 file then has transparency in every browser.
// Both halves cover the still plus 10% extra room on all four sides.
const footage = '/blanc-2/skater-ride.mp4';
const turns = 8;

const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  uv = corner;
  gl_Position = vec4(corner.x * 2.0 - 1.0, 1.0 - corner.y * 2.0, 0, 1);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D film;
uniform float spin;
in vec2 uv;
out vec4 color;

// The wheels' plain urethane hides their turning. Two worn, unequal arcs
// make it readable. The hub and the light on the rim stay as filmed.
vec3 wear(vec2 pixel) {
  bool front = pixel.x > 750.0;
  vec2 hub = front ? vec2(1048.5, 989.0) : vec2(471.5, 1067.5);
  vec2 offset = (pixel - hub) / vec2(front ? 0.94 : 0.92, 1.0);
  float radius = length(offset);
  float band = smoothstep(16.0, 18.0, radius) * (1.0 - smoothstep(22.0, 24.0, radius));
  float along = dot(offset, vec2(cos(spin), sin(spin)));
  float mark = smoothstep(7.0, 11.0, along) + smoothstep(15.0, 18.0, -along);
  return mix(vec3(1), vec3(0.66, 0.38, 0.24), band * mark);
}

void main() {
  // Stay half a texel inside each half, so neither bleeds into the other.
  float inset = 0.5 / float(textureSize(film, 0).y);
  float y = clamp(uv.y * 0.5, inset, 0.5 - inset);
  // Compression leaves faint noise in the matte's flat black and white.
  float alpha = smoothstep(0.03, 0.97, texture(film, vec2(uv.x, y + 0.5)).g);
  vec3 rider = texture(film, vec2(uv.x, y)).rgb;
  // The still's 1400 x 1120 coordinates, inside the extra room.
  rider *= wear(uv * vec2(1680, 1344) - vec2(140, 112));
  color = vec4(rider * alpha, alpha);
}`;

function painter(canvas) {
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
    console.warn('Using the still skater.', gl.getProgramInfoLog(program));
    return;
  }
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const edge of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, edge, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const spin = gl.getUniformLocation(program, 'spin');
  return (video) => {
    // Whole turns per loop, so the marks don't jump when the clip restarts.
    gl.uniform1f(spin, (video.currentTime / video.duration) * turns * 2 * Math.PI);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}

// The still stays until the first frame is on screen, and comes back if the
// footage can't play. Reduced motion never downloads the clip.
export function ride(stage) {
  const image = stage.querySelector('img');
  let video, canvas, paint, frame;
  let visible = false;
  let failed = false;

  function giveUp() {
    failed = true;
    cancelAnimationFrame(frame);
    video?.pause();
    image.style.visibility = '';
    canvas?.remove();
  }

  function load() {
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    paint = painter(canvas);
    if (!paint) return giveUp();
    canvas.addEventListener('webglcontextlost', giveUp);
    video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.disableRemotePlayback = true;
    video.addEventListener('error', giveUp);
    video.src = footage;
  }

  let shown = -1;
  function tick() {
    frame = requestAnimationFrame(tick);
    if (video.readyState < 2 || video.currentTime === shown || stage.style.opacity === '0') return;
    shown = video.currentTime;
    if (!canvas.isConnected) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight / 2;
    }
    paint(video);
    if (!canvas.isConnected) {
      stage.append(canvas);
      image.style.visibility = 'hidden';
    }
  }

  function sync() {
    cancelAnimationFrame(frame);
    const still = document.documentElement.classList.contains('still');
    if (failed || !visible || document.hidden || still) return video?.pause();
    if (!video) load();
    if (failed) return;
    // Low Power Mode can refuse to play. The still or last frame remains.
    video.play().catch(() => {});
    frame = requestAnimationFrame(tick);
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(stage);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('blanc-motion', sync);
}
