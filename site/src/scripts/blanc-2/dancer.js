import { animateRider } from './rider.js';

// Joint locations are in the unrotated 1400 × 933 dancer artwork.
const vertex = `#version 300 es
precision highp float;
uniform float time;
out vec2 pixel;
flat out float focus;

mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c,s,-s,c);
}

float accent(float t, float start, float peak, float hold, float end) {
  return smoothstep(start,peak,t) * (1.0 - smoothstep(hold,end,t));
}

vec3 balance(vec2 p) {
  vec3 v = vec3(p,0);
  float t = mod(time,6.4);
  float shift = sin(t * 1.9634954);
  float dip = accent(t,0.0,0.49,0.5,1.0);
  float kick = accent(t,0.46,1.25,1.46,2.52);
  float tuck = accent(t,2.04,3.04,3.25,4.2);
  float reach = accent(t,3.52,4.38,4.52,5.94);
  focus = kick - 0.55 * tuck;

  // Keep the whole hand fixed. Transfer the weight through the wrist
  // and a slightly flexed elbow before the legs change direction.
  if (p.y >= 875.0) return v;
  float lean = 0.009 * shift + 0.034 * dip - 0.055 * kick + 0.046 * tuck - 0.034 * reach;
  float bend = 0.022 * dip + 0.017 * kick - 0.025 * tuck + 0.012 * reach;
  vec2 hip = vec2(673,329);
  float legs = 1.0 - smoothstep(284.0,385.0,p.y - 0.62 * max(0.0,p.x - 668.0));

  // The long leg sweeps out of the screen plane as the other folds.
  // Rotate from ankle to knee to hip, preserving each segment's length.
  float right = smoothstep(675.0,820.0,p.x) * legs;
  float shin = smoothstep(918.0,1058.0,p.x) * right;
  float shoe = smoothstep(1190.0,1240.0,p.x) * right;
  vec2 ankle = vec2(1232,201);
  vec2 knee = vec2(987,271);
  v.xy = ankle + turn(shoe * (0.12 * kick - 0.14 * tuck + 0.07 * reach)) * (v.xy - ankle);
  v.xy = knee + turn(shin * (0.056 * dip - 0.046 * kick + 0.18 * tuck)) * (v.xy - knee);
  v.xz = vec2(knee.x,0) + turn(shin * 0.28 * tuck) * vec2(v.x - knee.x,v.z);
  v.xy = hip + turn(right * (0.08 * dip - 0.144 * kick + 0.123 * tuck - 0.066 * reach)) * (v.xy - hip);
  v.xz = vec2(hip.x,0) + turn(right * (0.21 * tuck - 0.14 * reach)) * vec2(v.x - hip.x,v.z);

  // The bent knee opens as the opposite foot comes down. Keep the
  // heel clear of the free hand, with a small follow-through at the toe.
  float left = (1.0 - smoothstep(570.0,710.0,p.x)) * legs
             * (1.0 - smoothstep(224.0,321.0,p.y - 0.43 * max(0.0,p.x - 450.0)));
  float calf = left * (1.0 - smoothstep(463.0,585.0,p.x));
  vec2 heel = vec2(403,153);
  vec2 joint = vec2(552,129);
  float toe = 1.0 - smoothstep(379.0,425.0,p.x);
  v.xy = heel + turn(calf * toe * (0.18 * kick - 0.12 * reach)) * (v.xy - heel);
  v.xy = joint + turn(calf * (0.13 * dip - 0.35 * kick + 0.18 * tuck + 0.38 * reach)) * (v.xy - joint);
  v.yz = vec2(joint.y,0) + turn(calf * 0.29 * reach) * vec2(v.y - joint.y,v.z);
  vec2 socket = vec2(628,290);
  v.xy = socket + turn(left * (-0.11 * dip + 0.105 * kick + 0.096 * tuck - 0.185 * reach)) * (v.xy - socket);

  // The free arm counters the leg sweep. Keep the hand and fingers
  // together as they rotate a little later than the forearm.
  float arm = (1.0 - smoothstep(300.0,364.0,p.x)) * smoothstep(238.0,322.0,p.y);
  float forearm = arm * (1.0 - smoothstep(220.0,305.0,p.x));
  float wrist = 1.0 - smoothstep(129.0,174.0,p.x);
  vec2 hand = vec2(147,414);
  vec2 elbow = vec2(273,374);
  vec2 shoulder = vec2(399,409);
  v.xy = hand + turn(wrist * (0.08 * shift - 0.1 * tuck)) * (v.xy - hand);
  v.xy = elbow + turn(forearm * (0.054 * shift - 0.08 * kick + 0.063 * reach)) * (v.xy - elbow);
  v.xy = shoulder + turn(arm * (0.071 * dip - 0.134 * kick + 0.086 * tuck - 0.08 * reach)) * (v.xy - shoulder);

  // The head turns as a unit around the collar, keeping the eyes level.
  vec2 neck = vec2(538,508);
  float head = smoothstep(323.0,378.0,p.x) * (1.0 - smoothstep(574.0,654.0,p.x))
             * smoothstep(320.0,389.0,p.y) * (1.0 - smoothstep(600.0,662.0,p.y));
  float look = -0.67 * (lean + bend) + 0.038 * kick - 0.034 * tuck + 0.012 * shift;
  v.xy = neck + turn(head * look) * (v.xy - neck);

  vec2 support = vec2(587,712);
  vec2 palm = vec2(581,882);
  v.xy = support + turn(bend * (1.0 - smoothstep(663.0,752.0,p.y))) * (v.xy - support);
  v.xy = palm + turn(lean * (1.0 - smoothstep(824.0,875.0,p.y))) * (v.xy - palm);
  return v;
}

void main() {
  int cell = gl_VertexID / 6;
  const vec2 corner[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
  const vec2 size = vec2(1400,933);
  pixel = (vec2(cell % 100,cell / 100) + corner[gl_VertexID % 6]) * size / vec2(100,67);
  vec3 pose = balance(pixel);
  vec2 projected = (pose.xy - size * 0.5) * (3400.0 / (3400.0 - pose.z));
  gl_Position = vec4(projected / (size * vec2(0.6,-0.6)),0,1);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D photo;
uniform float time;
in vec2 pixel;
flat in float focus;
out vec4 color;

float blink(float t) {
  return smoothstep(0.0,0.068,t) * (1.0 - smoothstep(0.098,0.224,t));
}

void main() {
  const vec2 size = vec2(1400,933);
  vec2 uv = pixel / size;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  color = textureGrad(photo,uv,dx,dy);
  if (pixel.x < 439.0 || pixel.x > 528.0 || pixel.y < 469.0 || pixel.y > 543.0) return;

  // Work in the tilted plane of his eyes and sample his own upper lids.
  float cycle = mod(time,7.8);
  float close = blink(cycle - 1.71) + blink(cycle - 5.12);
  bool nearEye = pixel.x > 484.0;
  vec2 eye = nearEye ? vec2(502.0,494.0) : vec2(466.0,524.0);
  vec2 across = nearEye ? vec2(0.72,-0.694) : vec2(0.88,-0.475);
  vec2 down = vec2(-across.y,across.x);
  float x = dot(pixel - eye,across) / 12.5;
  float y = dot(pixel - eye,down);
  float arch = max(0.0,1.0 - x*x);
  float lid = y + 4.8 * arch - 0.5;
  float drop = arch * (close * 9.4 + max(0.0,focus) * 1.2);
  if (drop <= 0.0) return;
  vec2 pos = pixel - down * drop * smoothstep(-11.0,drop,lid);
  vec4 skin = textureGrad(photo,pos / size,dx,dy);
  color = mix(color,skin,1.0 - smoothstep(drop,drop + 1.6,lid));
}`;

// The 6 × 6 sheet starts with Threads, Reddit and Notion, matching
// the static tiles. Advance one tile per beat. Shift the columns on
// each pass so each tile eventually shows all 36 sites.
function cyclePins(group) {
  const tiles = ['.t0', '.t1', '.t2'].map((selector) => group.querySelector(selector));
  const sheet = new Image();
  let step = 0, start;
  return (seconds) => {
    if (!sheet.src) sheet.src = '/blanc-2/pinned-sites.webp';
    if (!sheet.naturalWidth) return;
    start ??= seconds;
    if (seconds - start < (step + 2) * 0.24) return;
    const column = step % 3;
    const row = Math.floor(step / 3) + 1;
    const index = 3 * (row % 12) + (column + Math.floor(row / 12)) % 3;
    const tile = tiles[column];
    const side = row % 2 ? 'a' : 'b';
    tile.style.setProperty('--' + side, `${(index % 6) * 20}% ${Math.floor(index / 6) * 20}%`);
    tile.dataset.face = side;
    step++;
  };
}

export function dance(stage) {
  animateRider(stage, vertex, fragment, 67, cyclePins(stage.parentElement));
}
