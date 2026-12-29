import { animateRider } from './rider.js';

// Pose the existing transparent skater in the 1400 × 1120 artwork's coordinates.
// Positive y points down. The deck rolls along the -8.1° Island, with an
// implied tracking camera so the skater can keep cruising in the same space.
const vertex = `#version 300 es
precision highp float;
uniform float time;
flat out float spin;
out vec2 pixel;

mat2 turn(float angle) {
  float c = cos(angle), s = sin(angle);
  return mat2(c,s,-s,c);
}

vec3 pose(vec2 p) {
  // The ankles stay planted. Bend the shins toward the leading knee as
  // the hips settle and let the spine roll over the loaded foot.
  float phase = time * 1.72;
  float load = sin(phase);
  float compression = cos(2.0 * phase - 1.2);
  float landing = exp(-pow(abs(time - 0.52) * 5.2, 2.0));
  float dip = 8.0 * compression + 20.0 * landing - 6.0;
  float lead = smoothstep(610.0, 830.0, p.x);
  vec2 ankle = mix(vec2(441,824), vec2(931,742), lead);
  float knee = 1.0 - smoothstep(445.0, ankle.y, p.y);
  float hips = 1.0 - smoothstep(570.0, ankle.y, p.y);
  vec3 leg = vec3(p, 0);
  leg.xy = ankle + turn(knee * (0.023 * load + dip * 0.0006)) * (p - ankle);
  leg.y += hips * dip * 0.38;
  leg.z += knee * (32.0 + dip * 0.5) * (lead - 0.5);

  // Rotate each segment about its own joint. Let the trailing hand float
  // after the elbow, while the leading arm holds a steadier line.
  vec3 upper = vec3(p, 0);
  float side = step(750.0,p.x);
  float left = (1.0 - smoothstep(330.0,555.0,p.x)) * (1.0 - smoothstep(290.0,393.0,p.y));
  float sleeve = p.y - 90.0 * smoothstep(1060.0,1250.0,p.x);
  float right = smoothstep(956.0,1110.0,p.x) * (1.0 - smoothstep(414.0,519.0,sleeve));
  float arm = left + right;
  float forearm = (1.0 - smoothstep(265.0,365.0,p.x)) * left + smoothstep(1055.0,1160.0,p.x) * right;
  float wrist = (1.0 - smoothstep(165.0,250.0,p.x)) * left + smoothstep(1210.0,1300.0,p.x) * right;
  float balance = phase - 0.42 + 0.24 * sin(0.69 * time);
  float settle = 0.031 * landing * (left - right);
  float lift = left * (0.053 * sin(balance) - 0.015 * compression)
             + right * (0.034 * sin(balance - 0.78) + 0.018 * cos(time * 2.17));
  float bend = forearm * (0.026 * sin(balance - 0.37 + side) + 0.012 * sin(time * 2.8));
  vec2 hand = mix(vec2(192,160), vec2(1256,398), side);
  upper.xy = hand + turn(-wrist * 0.028 * sin(balance - 0.73 + side)) * (p - hand);
  vec2 elbow = mix(vec2(302,232), vec2(1107,356), side);
  upper.xy = elbow + turn(bend) * (upper.xy - elbow);
  vec2 shoulder = mix(vec2(514,229), vec2(905,295), side);
  upper.xy = shoulder + turn(lift + settle) * (upper.xy - shoulder);
  upper.xz = vec2(shoulder.x,0) + turn(0.085 * cos(balance) * arm) * vec2(upper.x - shoulder.x, 0);

  // The neck follows the weight transfer a beat late. Turn at the
  // collar, then nod at the base of the skull, keeping the face rigid.
  float head = smoothstep(577.0,701.0,p.x) * (1.0 - smoothstep(306.0,406.0,p.y)) * (1.0 - right);
  float nod = cos(phase * 2.0 - 1.74);
  float drift = sin(phase - 0.48);
  float cycle = mod(time,8.9);
  float glance = smoothstep(1.38,2.35,cycle) * (1.0 - smoothstep(3.15,4.60,cycle));
  float lean = 0.019 * drift + 0.007 * nod;
  float pitch = 0.019 * nod - 0.046 * glance + 0.012 * sin(time * 1.13);
  vec2 collar = vec2(734,322);
  vec2 skull = vec2(774,207);
  upper.xy = skull + turn(head * pitch) * (upper.xy - skull);
  upper.xy = collar + turn(head * lean) * (upper.xy - collar);
  upper.xy += head * vec2(3.0 * drift + 4.0 * glance, 2.5 * nod - 5.0 * glance + 3.0 * landing);
  vec2 hip = vec2(622,610);
  upper.xy = hip + turn(-0.028 * load) * (upper.xy - hip);
  upper.xz = vec2(hip.x,0) + turn(0.052 * load) * (upper.xz - vec2(hip.x,0));
  upper.xy += vec2(11.0 * load, dip);
  float jacket = 1.0 - smoothstep(310.0,516.0,p.x);
  float torso = 1.0 - smoothstep(300.0 + 265.0 * jacket, 520.0 + 220.0 * jacket, p.y);
  return mix(leg, upper, max(torso, right));
}

void main() {
  // Two triangles per cell. Overscan leaves room for the hands and cap.
  int cell = gl_VertexID / 6;
  const vec2 corner[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
  pixel = (vec2(cell % 100, cell / 100) + corner[gl_VertexID % 6]) * 14.0;
  vec3 rider = pose(pixel);
  vec2 center = vec2(700,560);
  vec2 projected = (rider.xy - center) * (3400.0 / (3400.0 - rider.z));
  float travel = 31.0 * sin(1.72 * time);
  spin = (315.0 * time + travel) / 36.0;
  vec2 rail = travel * vec2(1.0, -0.1423);
  gl_Position = vec4((mix(pixel - center, projected, smoothstep(0.0,0.38,time)) + rail) / vec2(840,-672), 0, 1);
}`;

const fragment = `#version 300 es
precision highp float;
uniform sampler2D photo;
flat in float spin;
uniform float time;
in vec2 pixel;
out vec4 color;
const vec2 size = vec2(1400,1120);

// Sample the same mip level on both sides of the face and wheel masks.
// Implicit derivatives are undefined inside non-uniform branches.
vec2 dx, dy;
vec4 sampleAt(vec2 p) {
  return textureGrad(photo, p / size, dx, dy);
}

// Work in face-local coordinates so eyelids and lips follow the head.
// Eyelids close quickly, then reopen more slowly. Stagger the two blinks
// within a longer cycle so they're independent of the skating cadence.
float blink(float t) {
  return smoothstep(0.0,0.075,t) * (1.0 - smoothstep(0.105,0.245,t));
}

float falloff(vec2 p, vec2 center, vec2 radii) {
  vec2 v = (p - center) / radii;
  return 1.0 - smoothstep(0.0,1.0,dot(v,v));
}

vec4 expression(vec2 p) {
  float cycle = mod(time,8.9);
  float close = blink(cycle - 1.31) + blink(cycle - 5.96);
  float ease = smoothstep(1.38,2.35,cycle) * (1.0 - smoothstep(3.15,4.60,cycle));
  float focus = smoothstep(5.5,6.18,cycle) * (1.0 - smoothstep(6.26,7.44,cycle));
  vec2 eye = p.x < 873.0 ? vec2(843.5,216.5) : vec2(894.5,219.5);
  float width = p.x < 873.0 ? 19.0 : 12.0;
  vec2 pos = p;
  // Lift the brows as he looks up, then settle back into concentration.
  float brow = falloff(p,vec2(850,196),vec2(39,18)) + falloff(p,vec2(899,201),vec2(21,15));
  pos.y += brow * (5.5 * ease - 2.0 * focus);
  float lid = falloff(p,eye,vec2(width,11));
  pos.y += lid * (2.6 * ease - 1.0 * focus);
  // The near cheek and lip corner rise together in a slight half-smile.
  float corner = falloff(p,vec2(829,276),vec2(31,28));
  pos += vec2(4.5,8.0) * ease * corner;
  pos.y += 2.8 * ease * falloff(p,vec2(820,250),vec2(33,24));
  pos.y += (2.4 * ease - 2.0 * focus) * falloff(p,vec2(853,289),vec2(23,15));
  vec4 skin = sampleAt(pos);
  // The still is downcast. Reveal the catchlight and iris under a curved
  // upper lid as his gaze moves from the deck to the path ahead.
  bool nearEye = p.x < 873.0;
  vec2 local = p - eye;
  float x = local.x / (nearEye ? 13.1 : 9.4);
  float arch = max(0.0,1.0 - x*x);
  float lower = 1.2 + 1.8 * arch + (nearEye ? 0.55 : 1.15) * x;
  float opening = (5.4 + 1.25 * ease - 0.65 * focus) * (1.0 - close);
  float upper = lower - opening * arch;
  float edge = 1.0 - smoothstep(0.78,1.06,abs(x));
  float cover = (1.0 - smoothstep(upper-1.0,upper+1.0,local.y)) * edge;
  vec4 lidSkin = sampleAt(pos + vec2(0,(opening - 4.4) * arch));
  skin = mix(skin,lidSkin,cover * smoothstep(-15.0,-7.0,local.y));
  float light = smoothstep(upper-1.2,upper+3.4,local.y);
  vec3 white = vec3(0.49,0.383,0.318) * (0.56 + 0.36 * light - 0.24 * min(x*x,1.0));
  vec2 iris = local - vec2((nearEye ? 1.75 : 1.05) + 1.05 * ease, 1.2 - 1.9 * ease);
  float radius = length(iris);
  vec3 brown = vec3(0.095,0.049,0.033) * (0.66 + 0.86 * light);
  vec3 gaze = mix(brown,white,smoothstep(5.45,7.15,radius));
  gaze += vec3(0.31) * (1.0 - smoothstep(0.3,1.6,length(iris + vec2(1.6,1.1))));
  float inside = smoothstep(upper-0.6,upper+0.6,local.y) * (1.0 - smoothstep(lower-0.7,lower+0.7,local.y));
  skin.rgb = mix(skin.rgb,gaze,inside * edge * (0.48 + 0.25 * ease));
  float lash = 1.0 - smoothstep(0.55,1.9,abs(local.y-upper));
  skin.rgb = mix(skin.rgb,vec3(0.10,0.049,0.04),lash * edge * 0.70);
  return skin;
}

void main() {
  dx = dFdx(pixel / size);
  dy = dFdy(pixel / size);
  if (pixel.x > 783.0 && pixel.x < 930.0 && pixel.y > 162.0 && pixel.y < 312.0) {
    color = expression(pixel);
    return;
  }
  color = sampleAt(pixel);
  if (pixel.y < 950.0) return;
  // The two visible wheel faces have slightly different perspectives.
  // Spin the urethane around the stationary axle nut, keeping its rim lit.
  bool front = pixel.x > 750.0;
  vec2 hub = front ? vec2(1048.5,989.0) : vec2(471.5,1067.5);
  vec2 face = front ? vec2(0.94,1.0) : vec2(0.92,1.0);
  vec2 offset = (pixel - hub) / face;
  float radius = length(offset);
  if (radius < 12.0 || radius > 29.0) return;
  float c = cos(spin), s = sin(spin);
  vec2 local = mat2(c,-s,s,c) * offset;
  vec4 wheel = sampleAt(hub + local * face);
  // Two worn, unequal arcs make the rotation readable at phone size.
  float band = smoothstep(16.0,18.0,radius) * (1.0 - smoothstep(22.0,24.0,radius));
  float mark = smoothstep(7.0,11.0,local.x) + smoothstep(15.0,18.0,-local.x);
  wheel.rgb *= mix(vec3(1), vec3(0.66,0.38,0.24), band * mark);
  color = mix(color,wheel,smoothstep(12.0,16.0,radius) * (1.0 - smoothstep(24.0,29.0,radius)));
}`;

export function ride(stage) {
  animateRider(stage, vertex, fragment, 80);
}
