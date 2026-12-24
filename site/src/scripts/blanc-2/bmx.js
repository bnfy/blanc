import { createRider } from './rider.js';

const touchdown = 0.56;
const compressionTime = 0.145;

// The photo is a nose balance. The front contact patch is the pivot, not
// the centre of the image. Work in 1400 × 1050 artwork coordinates.
const vertex = `#version 300 es
precision highp float;
uniform float time;
uniform vec4 motion;
out vec2 pixel;

mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c,s,-s,c);
}

vec2 pose(vec2 p, float pitch, float load) {
  // Shoes stay on the pedals. Flex at the knees and transfer weight
  // forward without bending either the frame or the handlebars.
  if (p.y > 530.0) return p;
  float forward = 0.7 * load + 0.17 * sin(time * 2.55);
  load += 0.09 * sin(time * 2.55 - 0.45);
  float rearKnee = smoothstep(375.0,520.0,p.x) * (1.0 - smoothstep(555.0,685.0,p.x));
  float leg = rearKnee * (1.0 - smoothstep(380.0,493.0,p.y));
  vec2 lower = p + leg * vec2(10.0 * forward, 9.0 * load);
  float thigh = smoothstep(696.0,845.0,p.x) * (1.0 - smoothstep(870.0,959.0,p.x));
  lower += thigh * (1.0 - smoothstep(433.0,493.0,p.y)) * vec2(-6.0 * forward,6.0 * load);

  // Rotate the helmet, face and neck as one rigid piece around the
  // collar. The hand is immediately below it, so there is no room to
  // compress the neck. Leave a full mesh cell clear of the silhouette.
  const vec2 collar = vec2(735,300);
  float counter = -0.72 * pitch + 0.008 * load;
  // Let the head dip a beat after the front tire catches, then lift
  // her gaze. The collar is the pivot for the whole head and neck.
  float after = time - ${touchdown};
  float nod = smoothstep(-0.12,0.21,after) * (1.0 - smoothstep(0.21,0.67,after));
  float lift = smoothstep(0.34,0.91,after) * (1.0 - smoothstep(1.06,1.93,after));
  float tilt = 0.039 * nod - 0.034 * lift + 0.009 * sin(time * 2.8);
  float head = smoothstep(430.0,602.0,p.x) * (1.0 - smoothstep(826.0,948.0,p.x));
  vec2 upper = collar + turn(counter + tilt * head) * (p - collar);
  if (p.x >= 602.0 && p.x <= 826.0 && p.y <= 308.0) return upper;

  // Only the shoulders and sleeves take up the impact. Feather the
  // rotation out at the wrists, following the slope of the handlebars.
  float shoulder = 1.0 - smoothstep(476.0,602.0,p.x) + smoothstep(826.0,966.0,p.x);
  float edge = 1.0 - smoothstep(310.0,602.0,p.x);
  upper += shoulder * (1.0 - edge) * vec2(3.0 * forward, 10.0 * load);
  float chest = 1.0 - smoothstep(308.0,418.0,p.y);
  float bar = 334.0 - 0.38 * max(0.0,p.x - 826.0);
  float leftGrip = smoothstep(bar - 26.0,bar,p.y) * smoothstep(574.0,672.0,p.x);
  float rightGrip = smoothstep(923.0,1092.0,p.x);
  float arm = (1.0 - leftGrip) * (1.0 - rightGrip);

  // The hair and coat follow the same pose as the collar. Only the
  // loose ends lag the landing, by up to 80 ms, then settle with it.
  float lag = max(0.0, time - ${touchdown} - 0.08 * edge) / ${compressionTime};
  float hair = 1.0 - smoothstep(160.0,226.0,p.y);
  upper.y += edge * mix(1.8,2.6,hair) * lag * exp(1.0 - lag);
  float hem = edge * (1.0 - smoothstep(317.0,426.0,p.y));
  return mix(lower,upper,max(chest,hem) * arm);
}

void main() {
  int cell = gl_VertexID / 6;
  const vec2 corner[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
  pixel = (vec2(cell % 100,cell / 100) + corner[gl_VertexID % 6]) * 14.0;
  vec2 p = pose(pixel,motion.x,motion.y);
  gl_Position = vec4((p - vec2(700,525)) / vec2(840,-630),0,1);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D photo;
uniform float time;
uniform vec4 motion;
in vec2 pixel;
out vec4 color;

const vec2 size = vec2(1400,1050);
const float tau = 6.2831853;

// Follow each eye's own lid line in photo coordinates. Draw the blink
// from the real upper lid, leaving the iris and lower lid in place.
float blink(float t) {
  return smoothstep(0.0,0.072,t) * (1.0 - smoothstep(0.105,0.238,t));
}

float falloff(vec2 p, vec2 center, vec2 radius) {
  vec2 d = (p - center) / radius;
  return 1.0 - smoothstep(0.0,1.0,dot(d,d));
}

vec4 expression(vec2 p, vec2 dx, vec2 dy) {
  float close = blink(time - 0.91) + blink(time - 4.73);
  float relax = smoothstep(1.0,1.52,time) * (1.0 - smoothstep(1.8,2.61,time));
  vec2 pos = p;
  float brow = falloff(p,vec2(718,168),vec2(30,11))
             + falloff(p,vec2(770,160),vec2(18,10));
  pos.y += (2.1 * relax - 1.1 * motion.y) * brow;
  // A slight release at the corner of the mouth as she looks up.
  pos += vec2(1.6,2.5) * relax * falloff(p,vec2(731,235),vec2(22,19));
  pos.y += (1.4 * relax - 1.2 * motion.y) * falloff(p,vec2(750,242),vec2(23,13));

  bool nearEye = p.x < 746.0;
  float x = nearEye ? (p.x - 719.4) / 15.3 : (p.x - 768.9) / 11.9;
  float arch = max(0.0,1.0 - x*x);
  float corner = nearEye ? 183.6 - 0.55*x : 174.8 - 3.75*x;
  float lid = corner - (nearEye ? 8.3 + 1.9*x : 7.9 + 1.6*x) * arch;
  float drop = close * (nearEye ? 10.0 : 10.5) * arch;
  float y = p.y - lid;
  vec4 base = textureGrad(photo,pos / size,dx,dy);
  if (drop <= 0.0) return base;
  float cover = 1.0 - smoothstep(drop,drop + 1.5,y);
  pos.y -= drop * smoothstep(-10.0,drop,y);
  vec4 lidSkin = textureGrad(photo,pos / size,dx,dy);
  return mix(base,lidSkin,cover);
}

// Project each flange onto the wheel plane. For each pixel, follow the
// ray out from that flange to the rim and find its two crossing spokes.
float lacing(vec2 q, vec2 hub, float angle, vec2 radii, float scale) {
  vec2 v = q - hub;
  float b = dot(v,hub);
  float k = 1.0 - dot(hub,hub);
  float t = max(0.018,(b + sqrt(b*b + k*dot(v,v))) / k);
  vec2 rim = v / t + hub;
  float a = atan(rim.y,rim.x) - angle;
  float crossAngle = 0.084 * (1.0 - t) / t;
  vec2 pair = sin(3.5 * (a + vec2(crossAngle, -crossAngle + tau/14.0)));
  float distance = min(abs(pair.x),abs(pair.y)) * t * length(rim * radii.yx) / 3.5;
  return (1.0 - smoothstep(0.0,1.3 + scale, distance)) * min(1.0,2.0 / scale);
}

vec4 spokes(vec2 q, bool front, vec2 radii, float scale, float spin) {
  vec2 hub = front ? vec2(0.35,-0.015) : vec2(0.13,-0.15);
  float near = lacing(q,-hub,spin,radii,scale);
  float far = lacing(q,hub,spin + tau/28.0,radii,scale);
  float a = max(near,far * 0.85);
  vec3 metal = mix(vec3(0.20,0.18,0.17),vec3(0.54,0.51,0.49),near);
  return vec4(metal*a,a);
}

float segment(vec2 p, vec2 a, vec2 b) {
  vec2 dir = b-a;
  return length(p - a - dir * clamp(dot(p-a,dir)/dot(dir,dir),0.0,1.0));
}

void main() {
  vec2 p = pixel;
  vec2 uv = p / size;
  float scale = length(dFdx(p));
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  if (p.x > 686.0 && p.x < 790.0 && p.y > 149.0 && p.y < 256.0) {
    color = expression(p,dx,dy);
    return;
  }
  color = textureGrad(photo,uv,dx,dy);
  if (p.y < 400.0 || (p.x > 452.0 && p.x < 990.0)) return;

  // Preserve the actual fork, hub, shoe, chain and pedal in front of
  // the wheels. These masks live in bike space through the whole lean.
  bool front = p.x > 700.0;
  float spin = front ? motion.z : motion.w;
  float fixedPart;
  if (front) {
    float fork = segment(p,vec2(992,500),vec2(1063,711)) - 24.0;
    float farFork = segment(p,vec2(1077,501),vec2(1159,700)) - 16.0;
    float hub = segment(p,vec2(1082,714),vec2(1161,705)) - 26.0;
    fixedPart = min(fork,min(farFork,hub));
  } else {
    float axle = length(p - vec2(241,610)) - 31.0;
    float shoe = max(246.0 - p.x, max(584.0 - (p.x-246.0)*0.97 - p.y, p.y - 644.0 - 0.38*(p.x-280.0)));
    fixedPart = min(axle,shoe);
  }
  if (fixedPart <= 0.0) return;

  // Fit a separate oblique basis to each rim and each tire. The rim of
  // the turned front wheel is considerably offset from the tread.
  vec2 radii = front ? vec2(82,207) : vec2(141,103);
  vec2 d = p - (front ? vec2(1141,705) : vec2(241,609));
  d.x -= d.y * (front ? 0.127 : 0.41);
  vec2 q = d / radii;
  float r = length(q);
  float visible = smoothstep(0.0,3.0,fixedPart);
  if (r < 1.045) {
    color = mix(color,spokes(q,front,radii,scale,spin),visible * (1.0 - smoothstep(0.996,1.045,r)));
    return;
  }

  // A short double stripe on the rim makes the wheel speed legible even
  // when the spokes are smaller than a pixel. Keep it behind the fork.
  float rim = 1.0 - smoothstep(0.012,0.035,abs(r - 1.083));
  float a = mod(atan(q.y,q.x) - spin + (front ? 0.8 : 2.3),tau) - 0.3;
  float stripe = 1.0 - smoothstep(0.077,0.105,abs(a));
  stripe += 1.0 - smoothstep(0.009,0.034,abs(a-0.15));
  color.rgb = mix(color.rgb,vec3(0.87,0.70,0.49) * color.a,visible * rim * stripe * 0.5);

  vec2 outer = p - (front ? vec2(1166,700) : vec2(239,618));
  outer.x -= outer.y * (front ? 0.105 : 0.302);
  vec2 tire = outer / (front ? vec2(173,295) : vec2(202,155));
  float radius = length(tire);
  if (radius > 1.01 || color.a < 0.6) return;
  float angle = atan(tire.y,tire.x);
  // The fixed studio light stays on the tire. Move the tread blocks
  // around it, fading them into the smooth sidewall on the far side.
  float facing = dot(tire,front ? vec2(0.98,-0.16) : vec2(-0.44,0.90));
  float band = 0.11 + 0.18 * facing;
  float rubber = visible * smoothstep(0.04,0.38,facing)
    * smoothstep(1.0-band-0.035,1.0-band+0.045,radius) * (1.0-smoothstep(0.964,1.005,radius));
  float groove = abs(sin((angle-spin)*20.0));
  vec3 base = textureLod(photo,uv,2.65).rgb;
  vec3 tread = mix(color.rgb,base,0.69) * (0.46 + 0.62 * smoothstep(0.0,0.29,groove));
  color.rgb = mix(color.rgb,tread,rubber);
}`;

// The frame pivots around the front tire. Keep its rigid motion on
// the container so the photo fallback follows exactly the same path.
export function bmx(stage) {
  const motion = new Float32Array(4);
  const draw = createRider(stage, vertex, fragment, 75, motion);
  const rail = stage.parentElement.querySelector('.under');
  const speed = 112;
  const braking = 0.22;
  const stoppingDistance = speed * braking;
  return (time, still = false) => {
    const air = Math.min(time - touchdown, 0);
    const ground = Math.max(time - touchdown, 0);
    const distance = stoppingDistance * (1 - Math.exp(-ground / braking));
    const x = speed * air + distance - 9;
    const drop = 1 + air / touchdown;
    // Follow the fall with a short compression, then a slower recovery.
    const compression = ground / compressionTime;
    const load = compression * Math.exp(1 - compression);
    const y = -78 * (1 - drop * drop) + 2.8 * load;
    const balance = Math.sin(ground * 2.55) * (1 - Math.exp(-ground * 2));
    const pitch =
      -0.024 + 0.047 * drop * drop +
      0.060 * Math.sin(ground * 5.9) * Math.exp(-ground * 1.95) +
      0.006 * balance;
    // Percentage translations are relative to the 1400 × 1050 artwork.
    stage.style.transform = `translate(${-83.5 + x / 14}%, ${-94.76 + y / 10.5}%) rotate(${pitch * 180 / Math.PI - 9.5}deg)`;
    rail.style.setProperty('--contact', drop * drop);
    // Brake at touchdown. Only the airborne rear wheel keeps freewheeling.
    motion[0] = pitch;
    motion[1] = load;
    motion[2] = air * 2.6 + distance / 295 - pitch;
    motion[3] = 9.4 * (1 - Math.exp(-0.32 * time)) - pitch;
    if (!still || stage.querySelector('canvas')) draw(time);
  };
}
