/* crystal.js
   Real cut crystal on white paper, for the portfolio and résumé of Dolma Rajkhowa (Vodra).

   It is a small ray tracer: light is followed through every stone, bent on the way in, bounced around inside,
   split into its colours and thrown onto the page. Broken glass uses the crack of the "hello" patch
   (10 rays and 10 web shards, from hello-look.js when it is there).

   You never need to edit this file. The numbers you may want to play with are right here: */
const CRYSTAL = {
  bend: 1.6,            // how strongly the crystal bends light. window glass 1.5, crystal 1.6, diamond 2.4
  fire: 0.10,           // how far it splits the colours. 0 = none
  shadow: 0.52,         // how dark the shadows on the paper are. 0 = none, 1 = black
  openAfter: 0.62,      // seconds between a click and the next page, so the break can be seen
  healAfter: 1.5,       // seconds until a button that stays on the page is whole again
};

(() => {
'use strict';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const MAXP = 48;                       // most flat faces one stone can have
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
// ---------------------------------------------------------------- shaders
// units are CSS pixels: x right, y down, z towards the eye. The paper is z = 0.
const FULL = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// the studio the stones are photographed in: a white tent, black flags, a few windows. The camera itself is dark.
const STUDIO = `#version 300 es
precision highp float; uniform vec2 uRes; uniform float uEyeDark; out vec4 o;
float box(vec2 p, vec2 c, vec2 s, float soft){ vec2 d = abs(p - c) - s; return 1.0 - smoothstep(-soft, soft, max(d.x, d.y)); }
void main(){
  vec2 e = (gl_FragCoord.xy / uRes - 0.5) * 2.0, t = vec2(e.x + e.y, e.x - e.y) * 0.5;
  vec3 d = normalize(vec3(t, max(0.0, 1.0 - abs(t.x) - abs(t.y))));
  float az = atan(d.y, d.x), el = asin(clamp(d.z, 0.0, 1.0));
  float c = mix(0.10, 1.1, smoothstep(0.10, 0.75, el)) * (1.0 - uEyeDark * smoothstep(1.22, 1.36, el)), flags = 0.0;
  for (int i = 0; i < 6; i++){ float a = -2.9 + float(i) * 1.047, da = abs(mod(az - a + 3.14159265, 6.2831853) - 3.14159265); flags = max(flags, 1.0 - smoothstep(0.17, 0.20, da)); }
  c = mix(c, 0.01, flags * (1.0 - smoothstep(1.0, 1.1, el)));
  c += 5.0 * box(vec2(az, el), vec2(-2.30, 0.78), vec2(0.26, 0.20), 0.012) + 3.2 * box(vec2(az, el), vec2(-0.70, 0.62), vec2(0.07, 0.34), 0.010)
     + 3.0 * box(vec2(az, el), vec2(1.20, 0.50), vec2(0.36, 0.045), 0.010) + 3.0 * box(vec2(az, el), vec2(2.45, 0.70), vec2(0.045, 0.28), 0.010)
     + 2.4 * box(vec2(az, el), vec2(0.25, 0.95), vec2(0.18, 0.05), 0.010);
  o = vec4(vec3(c), 1.0);
}`;

const COMMON = `
precision highp float; precision highp int; precision highp sampler2D;
uniform vec4 uP[${MAXP}];          // the faces of one stone: a point p is inside where dot(n, p) <= d
uniform int uN;
uniform float uTop, uWave, uBend, uFire;
uniform vec3 uAbsorb;
uniform vec4 uBox, uMapBox;        // the piece of paper we look at, and the piece the light map covers: x, y, w, h

// three slices of the spectrum at once. Whatever the slice, together they are white
vec3 hat(float s){ return max(vec3(0.0), 1.0 - 3.0 * abs(vec3(s) - vec3(1.0, 3.0, 5.0) / 6.0)); }
mat3 slices(){ mat3 m = mat3(hat(uWave / 3.0), hat((1.0 + uWave) / 3.0), hat((2.0 + uWave) / 3.0)); vec3 s = m[0] + m[1] + m[2]; m[0] /= s; m[1] /= s; m[2] /= s; return m; }
vec3 waves(){ return (vec3(0.0, 1.0, 2.0) + uWave) / 3.0; }

bool enter(vec3 o, vec3 d, out float t, out vec3 n){
  float tn = -1e9, tf = 1e9; int at = 0;
  for (int i = 0; i < uN; i++){
    vec4 p = uP[i]; float nd = dot(p.xyz, d), ds = p.w - dot(p.xyz, o);
    if (abs(nd) < 1e-7){ if (ds < 0.0){ tf = -1e9; } }
    else { float q = ds / nd; if (nd < 0.0){ if (q > tn){ tn = q; at = i; } } else tf = min(tf, q); }
  }
  t = tn; n = uP[at].xyz;
  return tn < tf && tf > 0.0;
}
int leave(vec3 o, vec3 d){
  float t = 1e9; int at = 0;
  for (int i = 0; i < uN; i++){ vec4 p = uP[i]; float nd = dot(p.xyz, d); if (nd > 1e-6){ float q = max(p.w - dot(p.xyz, o), 0.0) / nd; if (q < t){ t = q; at = i; } } }
  return at;
}
vec3 fresnel(vec3 ci, vec3 ct, vec3 n1, vec3 n2){ vec3 a = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct), b = (n1 * ct - n2 * ci) / (n1 * ct + n2 * ci); return 0.5 * (a * a + b * b); }
`;

const PAPER = `
uniform sampler2D uPage, uLight, uLive, uStudio;
uniform vec4 uLiveBox;             // where the living letter stands
uniform float uLod;
vec3 toLin(vec3 c){ return c * c * (c * 0.305306011 + 0.682171111) + c * 0.012522878; }
bool inside(vec2 v){ return v.x >= 0.0 && v.y >= 0.0 && v.x <= 1.0 && v.y <= 1.0; }
vec3 paperAt(vec2 q, out float live){
  vec2 uv = (q - uBox.xy) / uBox.zw, lv = (q - uMapBox.xy) / uMapBox.zw, tv = (q - uLiveBox.xy) / uLiveBox.zw;
  vec3 c = inside(uv) ? toLin(textureLod(uPage, uv, uLod).rgb) : vec3(1.0); live = 0.0;
  if (inside(lv)) c *= textureLod(uLight, lv, 0.0).rgb;
  if (inside(tv)){ c *= toLin(textureLod(uLive, tv, 0.0).rgb); live = 1.0; }
  return c;
}
vec3 studio(vec3 d){ vec3 a = d / (abs(d.x) + abs(d.y) + max(d.z, 0.0001)); return textureLod(uStudio, vec2(a.x + a.y, a.x - a.y) * 0.5 + 0.5, 0.0).rgb; }
`;
const SEE_PAPER = `#version 300 es
${COMMON}${PAPER}
uniform vec2 uRes, uJitter; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o2;
void main(){ float live; vec3 c = paperAt(uBox.xy + (vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) + uJitter) / uRes * uBox.zw, live); o = vec4(c * (1.0 - live), 1.0); o2 = vec4(c * live, 1.0); }`;

const STONE_V = `#version 300 es
precision highp float; in vec2 aPos; uniform vec4 uBox;
void main(){ vec2 p = (aPos - uBox.xy) / uBox.zw; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); }`;
const SEE_STONE = `#version 300 es
${COMMON}${PAPER}
uniform vec2 uRes, uJitter; uniform vec3 uEye; uniform float uGain; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o2;
vec3 sumS = vec3(0.0), sumL = vec3(0.0);
void see(vec3 p, vec3 d, vec3 w){
  if (d.z < -0.0008){ float live; vec3 c = paperAt(p.xy - d.xy * (max(p.z, 0.0) / d.z), live) * w; sumS += c * (1.0 - live); sumL += c * live; }
  else sumS += studio(d) * w;
}
void main(){
  vec2 px = uBox.xy + (vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) + uJitter) / uRes * uBox.zw;
  vec3 d = normalize(vec3((px - uEye.xy) / uEye.z, -1.0)), ro = vec3(px, 0.0) - d * (uTop / -d.z), n; float t;
  if (!enter(ro, d, t, n)) discard;
  vec3 hit = ro + d * t, ior = uBend + (waves() - 0.5) * uFire, e = 1.0 / ior; mat3 w = slices();
  float c0 = -dot(n, d); vec3 ci = vec3(c0), ct = sqrt(1.0 - e * e * (1.0 - ci * ci)), F = fresnel(ci, ct, vec3(1.0), ior);
  sumS += studio(reflect(d, n)) * (w * F);
  vec3 k0 = e * ci - ct, px3 = vec3(hit.x), py3 = vec3(hit.y), pz3 = vec3(hit.z), dx = e * d.x + k0 * n.x, dy = e * d.y + k0 * n.y, dz = e * d.z + k0 * n.z, power = 1.0 - F, way = vec3(0.0);
  for (int b = 0; b < 5; b++){
    vec4 f = uP[leave(vec3(px3.y, py3.y, pz3.y), vec3(dx.y, dy.y, dz.y))];      // the middle colour finds the face, the others follow it there
    vec3 c1 = max(f.x * dx + f.y * dy + f.z * dz, 0.02), tt = max(f.w - (f.x * px3 + f.y * py3 + f.z * pz3), 0.0) / c1;
    px3 += dx * tt; py3 += dy * tt; pz3 += dz * tt; way += tt;
    vec3 kk = 1.0 - ior * ior * (1.0 - c1 * c1), pass = step(vec3(0.0001), kk), c2 = sqrt(max(kk, 0.0001)), fr = mix(vec3(1.0), fresnel(c1, c2, ior, vec3(1.0)), pass), m = c2 - ior * c1, out3 = power * (1.0 - fr);
    vec3 ox = ior * dx + m * f.x, oy = ior * dy + m * f.y, oz = ior * dz + m * f.z;
    if (out3.x > 0.004) see(vec3(px3.x, py3.x, pz3.x), vec3(ox.x, oy.x, oz.x), w[0] * out3.x * exp(-uAbsorb * way.x));
    if (out3.y > 0.004) see(vec3(px3.y, py3.y, pz3.y), vec3(ox.y, oy.y, oz.y), w[1] * out3.y * exp(-uAbsorb * way.y));
    if (out3.z > 0.004) see(vec3(px3.z, py3.z, pz3.z), vec3(ox.z, oy.z, oz.z), w[2] * out3.z * exp(-uAbsorb * way.z));
    power *= fr;
    if (power.x + power.y + power.z < 0.03) break;
    dx -= 2.0 * c1 * f.x; dy -= 2.0 * c1 * f.y; dz -= 2.0 * c1 * f.z;
    if (b == 4) sumS += (w * power) * 0.3;
  }
  o = vec4(sumS * uGain, 1.0); o2 = vec4(sumL * uGain, 1.0);
}`;

// the light on the paper: first the shadow of every stone, then the light that came through it, drop by drop
const SHADE_V = `#version 300 es
precision highp float; in vec2 aPos; uniform vec4 uMapBox; void main(){ gl_Position = vec4((aPos - uMapBox.xy) / uMapBox.zw * 2.0 - 1.0, 0.0, 1.0); }`;
const SHADE_F = `#version 300 es
precision highp float; uniform float uC; out vec4 o; void main(){ o = vec4(vec3(uC), 1.0); }`;
const DROP_V = `#version 300 es
${COMMON}
uniform int uCols; uniform vec4 uFrom; uniform vec3 uSun; uniform vec2 uShift; uniform float uPoint, uEnergy; out vec3 vC;
void main(){
  int k = gl_VertexID % 3, c = gl_VertexID / 3;
  vec2 land = uFrom.xy + (vec2(float(c % uCols), float(c / uCols)) + uShift) * uFrom.z;
  gl_Position = vec4(9.0, 9.0, 0.0, 1.0); gl_PointSize = uPoint; vC = vec3(0.0);
  vec3 d = -uSun, o = vec3(land, 0.0) + uSun * (uTop / uSun.z), n; float t;
  if (enter(o, d, t, n)){
    float ior = uBend + (waves()[k] - 0.5) * uFire, e = 1.0 / ior, ci = -dot(n, d), ct = sqrt(1.0 - e * e * (1.0 - ci * ci)), way = 0.0, power = 1.0 - fresnel(vec3(ci), vec3(ct), vec3(1.0), vec3(ior)).x;
    vec3 p = o + d * t, rd = e * d + (e * ci - ct) * n;
    for (int b = 0; b < 4; b++){
      vec4 f = uP[leave(p, rd)]; float c1 = max(dot(f.xyz, rd), 0.0001), tt = max(f.w - dot(f.xyz, p), 0.0) / c1, kk = 1.0 - ior * ior * (1.0 - c1 * c1);
      p += rd * tt; way += tt;
      if (kk > 0.0){
        float c2 = sqrt(kk); vec3 od = ior * rd + (c2 - ior * c1) * f.xyz; power *= 1.0 - fresnel(vec3(c1), vec3(c2), vec3(ior), vec3(1.0)).x;
        if (od.z < -0.02){ vec2 v = (p.xy - od.xy * (max(p.z, 0.0) / od.z) - uMapBox.xy) / uMapBox.zw; gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0); vC = slices()[k] * exp(-uAbsorb * way) * power * uEnergy; }
        break;
      }
      rd -= 2.0 * c1 * f.xyz;
    }
  }
}`;
const DROP_F = `#version 300 es
precision highp float; in vec3 vC; out vec4 o; void main(){ vec2 k = max(vec2(0.0), 1.0 - abs(gl_PointCoord * 2.0 - 1.0)); o = vec4(vC * k.x * k.y, 1.0); }`;

const COPY = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uRes; out vec4 o; void main(){ o = vec4(textureLod(uTex, gl_FragCoord.xy / uRes, 0.0).rgb, 1.0); }`;
// onto the screen. Over white paper everything is drawn as "what is missing from white", so shadows lie softly over whatever is there
const SHOW = `#version 300 es
precision highp float; uniform sampler2D uTex, uTex2; uniform vec2 uRes; uniform float uSolid; out vec4 o;
void main(){
  vec2 v = gl_FragCoord.xy / uRes; vec3 c = clamp(textureLod(uTex, v, 0.0).rgb + textureLod(uTex2, v, 0.0).rgb, 0.0, 1.0);
  c = mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  float a = mix(1.0 - min(c.r, min(c.g, c.b)), 1.0, uSolid);
  o = vec4(c - (1.0 - a), a);
}`;
// ---------------------------------------------------------------- stones: flat faces only, like anything cut by hand
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
const middle = p => { let a = 0, x = 0, y = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length], c = p[i][0] * q[1] - q[0] * p[i][1]; a += c; x += (p[i][0] + q[0]) * c; y += (p[i][1] + q[1]) * c; } return Math.abs(a) < 1e-6 ? p[0] : [x / (3 * a), y / (3 * a)]; };
function hull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length > 1 && turn(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.reverse()) { while (up.length > 1 && turn(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function clip(poly, nx, ny, d) {                       // keeps the side where n.p <= d
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = nx * a[0] + ny * a[1] - d, db = nx * b[0] + ny * b[1] - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const tidy = p => { const o = []; for (const q of p) { const l = o[o.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 0.35) o.push(q); } while (o.length > 1 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 0.35) o.pop(); return o; };

// poly: its outline on the paper. o.high: thickness. o.crown: cuts around the top [degrees, height], from the rim up. o.keel: the same underneath.
// o.corners: small cuts where two sides meet. o.table: a slightly slanted top. o.tilt: lying a little crooked
function cut(poly, o) {
  if (area(poly) < 0) poly = poly.slice().reverse();
  const c = o.centre || middle(poly), T = o.high, faces = [], add = (x, y, z, at) => { const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; faces.push([x, y, z, x * at[0] + y * at[1] + z * at[2]]); };
  const sides = poly.map((p, i) => { const q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return { p, q, x: (q[1] - p[1]) / l, y: -(q[0] - p[0]) / l }; });
  add(o.table ? o.table[0] : 0, o.table ? o.table[1] : 0, 1, [c[0], c[1], T]);
  add(0, 0, -1, [c[0], c[1], 0]);
  const crown = o.crown || [], keel = o.keel || []; let rim = 0;
  for (const s of sides) {
    add(s.x, s.y, 0, [s.p[0], s.p[1], 0]);
    let h = T, k = 0, inset = 0; for (const q of crown) h -= q[1]; for (const q of keel) k += q[1];
    for (const [deg, up] of crown) { const a = deg * Math.PI / 180; add(s.x * Math.sin(a), s.y * Math.sin(a), Math.cos(a), [s.p[0] - s.x * inset, s.p[1] - s.y * inset, h]); h += up; inset += up / Math.tan(a); }
    rim = inset; inset = 0;
    for (const [deg, dn] of keel) { const a = deg * Math.PI / 180; add(s.x * Math.sin(a), s.y * Math.sin(a), -Math.cos(a), [s.p[0] - s.x * inset, s.p[1] - s.y * inset, k]); k -= dn; inset += dn / Math.tan(a); }
  }
  if (o.corners) for (let i = 0; i < sides.length; i++) {
    const a = sides[i], b = sides[(i + 1) % sides.length], [nx, ny] = norm([a.x + b.x, a.y + b.y]), w = o.corners[0] * Math.PI / 180, r = o.corners[1];
    add(nx * Math.sin(w), ny * Math.sin(w), Math.cos(w), [a.q[0] - nx * r, a.q[1] - ny * r, T * o.corners[2]]);
  }
  let top = T;
  if (o.tilt && (o.tilt[0] || o.tilt[1])) {
    const [ax, ay] = o.tilt, cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), up = Math.max(...poly.map(p => Math.abs((p[0] - c[0]) * sy) + Math.abs((p[1] - c[1]) * sx)));
    const R = (x, y, z) => { const y1 = y * cx - z * sx, z1 = y * sx + z * cx; return [x * cy + z1 * sy, y1, -x * sy + z1 * cy]; };
    for (const f of faces) { const n = R(f[0], f[1], f[2]), w = R(f[0] * f[3] - c[0], f[1] * f[3] - c[1], f[2] * f[3]); f[0] = n[0]; f[1] = n[1]; f[2] = n[2]; f[3] = n[0] * (w[0] + c[0]) + n[1] * (w[1] + c[1]) + n[2] * (w[2] + up); }
    top = T + 2 * up + 1;
  }
  return stone(poly, faces, top, T, c, rim);
}
function stone(poly, faces, top, T, c, rim) {
  const n = Math.min(MAXP, faces.length), data = new Float32Array(MAXP * 4);
  for (let i = 0; i < n; i++) data.set(faces[i], i * 4);
  return { poly, data, n, top, T, c, rim };
}
function moved(s, dx, dy) {                            // the same stone, somewhere else
  const data = s.data.slice(); for (let i = 0; i < s.n; i++) data[i * 4 + 3] += data[i * 4] * dx + data[i * 4 + 1] * dy;
  return { ...s, data, poly: s.poly.map(p => [p[0] + dx, p[1] + dy]), c: [s.c[0] + dx, s.c[1] + dy] };
}

// ---------------------------------------------------------------- the crack of the hello patch: rays through the point you hit, and a web around it
const dice = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function shatter(poly, x, y, size, rnd, all) {
  const g = typeof P !== 'undefined' && P.glass ? P.glass : { raysPerCrack: 10, webShards: 10 }, between = (a, b) => a + (b - a) * rnd(), seeds = [];
  for (const [far, n] of [[0.2, 4], [0.45, 5], [0.75, 5]]) {
    const count = Math.max(1, Math.round(n * g.webShards / 14)), turn = between(0, 6.283);
    for (let i = 0; i < count; i++) { const a = turn + (i + between(-0.3, 0.3)) / count * 6.283, d = size * (far + between(-0.06, 0.06)); seeds.push([x + Math.cos(a) * d, y + Math.sin(a) * d, 1]); }
  }
  const turn = between(0, 6.283);
  for (let i = 0; i < 9; i++) { const a = turn + (i + between(-0.25, 0.25)) / 9 * 6.283, d = size * between(1, 1.35); seeds.push([x + Math.cos(a) * d, y + Math.sin(a) * d, 0]); }
  let cells = [];
  for (const s of seeds) {
    if (!all && !s[2]) continue;
    let p = poly;
    for (const t of seeds) if (t !== s && p.length > 2) p = clip(p, t[0] - s[0], t[1] - s[1], (t[0] * t[0] + t[1] * t[1] - s[0] * s[0] - s[1] * s[1]) / 2);
    if (p.length > 2) cells.push(p);
  }
  const rays = Math.round(g.raysPerCrack);
  for (let i = 0; i < rays; i++) {
    const a = (i + between(-0.42, 0.42)) / rays * Math.PI, ahead = size * between(0.45, 1.15), behind = size * between(0.45, 1.15), dx = Math.cos(a), dy = Math.sin(a), d = -dy * x + dx * y, next = [];
    for (const c of cells) {
      const m = middle(c), along = (m[0] - x) * dx + (m[1] - y) * dy;
      if (along > ahead || along < -behind) { next.push(c); continue; }
      for (const half of [clip(c, -dy, dx, d), clip(c, dy, -dx, -d)]) if (half.length > 2) next.push(half);
    }
    cells = next;
  }
  return cells.map(tidy).filter(p => p.length > 2 && Math.abs(area(p)) > 4);
}
// every piece knows how it lies once it is loose. settle(k): 0 = still whole, 1 = broken
function pieces(poly, x, y, size, rnd, o) {
  return shatter(poly, x, y, size, rnd, o.all).map(p => {
    const c = middle(p), a = Math.sqrt(Math.abs(area(p))), dx = c[0] - x, dy = c[1] - y, l = Math.hypot(dx, dy) || 1, r = () => (rnd() - 0.5) * 2;
    const away = o.gap * (0.4 + rnd()), bevel = Math.min(o.bevel, a * 0.16), T = o.high * (0.88 + rnd() * 0.24), table = [r() * o.table, r() * o.table], tilt = [r() * o.lean, r() * o.lean];
    return { far: l, settle: k => cut(k ? p.map(v => [v[0] + dx / l * away * k, v[1] + dy / l * away * k]) : p, { high: mix(o.high, T, k), crown: bevel * k > 0.15 ? [[48, bevel * k]] : [], keel: bevel * k > 0.15 ? [[52, bevel * k * 0.7]] : [], table: [table[0] * k, table[1] * k], tilt: [tilt[0] * k, tilt[1] * k] }) };
  });
}
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// ---------------------------------------------------------------- drawing
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const SEQ = Array.from({ length: 64 }, (_, i) => [2, 3, 5, 7, 11].map(b => halton(i + 1, b)));

function Engine(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), prog = {};
  const want = (name, v, f) => { const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; }); gl.linkProgram(p); prog[name] = { p, parts, u: null }; };
  want('studio', FULL, STUDIO); want('paper', FULL, SEE_PAPER); want('stone', STONE_V, SEE_STONE); want('shade', SHADE_V, SHADE_F); want('drop', DROP_V, DROP_F); want('copy', FULL, COPY); want('show', FULL, SHOW);
  const built = () => Object.values(prog).every(q => !parallel || gl.getProgramParameter(q.p, parallel.COMPLETION_STATUS_KHR));
  const use = name => {
    const q = prog[name];
    if (!q.u) {
      if (!gl.getProgramParameter(q.p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ': ' + q.parts.map(s => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(q.p));
      q.u = {}; q.pos = gl.getAttribLocation(q.p, 'aPos');
      for (let i = 0, t = 0, n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const a = gl.getActiveUniform(q.p, i); q.u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(q.p, a.name), type: a.type, unit: a.type === gl.SAMPLER_2D ? t++ : -1 }; }
    }
    gl.useProgram(q.p); return q;
  };
  const set = (q, vals) => {
    for (const k in vals) {
      const s = q.u[k], v = vals[k]; if (!s) continue;
      if (s.type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + s.unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(s.at, s.unit); }
      else if (s.type === gl.FLOAT) gl.uniform1f(s.at, v); else if (s.type === gl.INT) gl.uniform1i(s.at, v); else if (s.type === gl.FLOAT_VEC2) gl.uniform2fv(s.at, v); else if (s.type === gl.FLOAT_VEC3) gl.uniform3fv(s.at, v); else gl.uniform4fv(s.at, v);
    }
  };
  const texture = (w, h, half, filter) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); return t;
  };
  const target = (w, h, n, c) => {
    const t = { w, h, tex: [], fb: gl.createFramebuffer() }; for (let i = 0; i < n; i++) t.tex.push(texture(w, h, true));
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); t.tex.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0)); gl.drawBuffers(t.tex.map((x, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.clearColor(c, c, c, 1); gl.clear(gl.COLOR_BUFFER_BIT); return t;
  };
  const drop = t => { if (!t) return; t.tex.forEach(x => gl.deleteTexture(x)); gl.deleteFramebuffer(t.fb); };
  const buffer = gl.createBuffer(); gl.bindVertexArray(gl.createVertexArray()); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const shape = (q, pts, mode) => { gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts.flat()), gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(q.pos); gl.vertexAttribPointer(q.pos, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(mode, 0, pts.length); };
  const bare = () => { for (let i = 0; i < 2; i++) gl.disableVertexAttribArray(i); };
  let studio = null, white = null, failed = false;

  const self = {
    gl, canvas, get ready() { return !failed && !gl.isContextLost() && built(); },
    prepare(eyeDark) {
      if (studio) return;
      const t = target(512, 512, 1, 0), q = use('studio'); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, 512, 512); set(q, { uRes: [512, 512], uEyeDark: eyeDark === undefined ? 1 : eyeDark }); gl.drawArrays(gl.TRIANGLES, 0, 3); studio = t.tex[0]; gl.deleteFramebuffer(t.fb);
      white = texture(1, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    },
    // a piece of paper to look at: w, h in CSS pixels, d = how many real pixels per CSS pixel, pad = how far the light is followed past its edges
    open(o) {
      self.prepare();
      const s = { ...o, W: Math.max(1, Math.round(o.w * o.d)), H: Math.max(1, Math.round(o.h * o.d)), map: [-o.pad, -o.pad, o.w + 2 * o.pad, o.h + 2 * o.pad], n: 0, ln: 0, page: null, live: null, liveBox: o.liveBox || [0, 0, 1e-6, 1e-6] };
      const k = Math.min(o.mapScale, Math.sqrt(1.2e6 / (s.map[2] * s.map[3]))); s.k = k; s.mw = Math.ceil(s.map[2] * k); s.mh = Math.ceil(s.map[3] * k);
      const many = o.liveBox ? 2 : 1; s.two = many === 2;
      s.one = target(s.W, s.H, 2, 0); s.sum = target(s.W, s.H, 1, 0); if (s.two) s.sum2 = target(s.W, s.H, 1, 0); s.light = target(s.mw, s.mh, 1, 1); s.lightNow = target(s.mw, s.mh, 1, 1);
      return s;
    },
    page(s, source) { if (!s.page) s.page = texture(1, 1, false, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.page); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D); s.lod = Math.max(0, Math.log2(source.width / s.W) - 0.35); s.n = 0; },
    film(s, source) { if (!s.live) s.live = texture(1, 1, false, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.live); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D); },
    close(s) { for (const t of [s.one, s.sum, s.sum2, s.light, s.lightNow]) drop(t); if (s.page) gl.deleteTexture(s.page); if (s.live) gl.deleteTexture(s.live); },

    // one more sample of the picture. moving: the stones, the light or the eye changed since the last one
    frame(s, stones, sun, eye, moving) {
      if (moving) { s.n = Math.min(s.n, 1); s.ln = Math.min(s.ln, 2); }
      const [a, b, wave, turn, r] = SEQ[(s.i = (s.i || 0) + 1) % 64], L = { uBend: CRYSTAL.bend, uFire: CRYSTAL.fire, uAbsorb: s.absorb || [0.0007, 0.0006, 0.0004], uWave: wave, uBox: [0, 0, s.w, s.h], uMapBox: s.map };
      const accumulate = (into, tex, w, h, n) => { gl.bindFramebuffer(gl.FRAMEBUFFER, into.fb); gl.viewport(0, 0, w, h); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, n); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); set(use('copy'), { uTex: tex, uRes: [w, h] }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); };
      gl.disable(gl.SCISSOR_TEST);
      if (s.ln < 48) {
        const soft = s.soft === undefined ? 0.05 : s.soft, rad = soft * Math.sqrt(r), sn = norm([sun[0] + Math.cos(turn * 6.283) * rad, sun[1] + Math.sin(turn * 6.283) * rad, sun[2]]), off = z => [-sn[0] / sn[2] * z, -sn[1] / sn[2] * z], amb = s.ambient === undefined ? 1 - CRYSTAL.shadow : s.ambient;
        gl.bindFramebuffer(gl.FRAMEBUFFER, s.lightNow.fb); gl.viewport(0, 0, s.mw, s.mh); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        let q = use('shade'); set(q, { uMapBox: s.map, uC: amb });
        for (const z of stones) {
          const ins = z.poly.map(p => { const k = Math.min(0.9, z.rim / (Math.hypot(p[0] - z.c[0], p[1] - z.c[1]) || 1)); return [p[0] + (z.c[0] - p[0]) * k, p[1] + (z.c[1] - p[1]) * k]; }), m = off(Math.max(0, z.top - z.rim)), hi = off(z.top);
          shape(q, hull([...z.poly, ...z.poly.map(p => [p[0] + m[0], p[1] + m[1]]), ...ins.map(p => [p[0] + hi[0], p[1] + hi[1]])]), gl.TRIANGLE_FAN);
        }
        bare(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); q = use('drop');
        const drops = s.drops || 1.6, step = drops / s.k; set(q, { ...L, uSun: sn, uShift: [a, b], uPoint: 2 * drops, uEnergy: 1 - amb });
        for (const z of stones) {
          const o = off(z.top); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of z.poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
          x0 += Math.min(0, o[0]) - 2; y0 += Math.min(0, o[1]) - 2; x1 += Math.max(0, o[0]) + 2; y1 += Math.max(0, o[1]) + 2;
          const cols = Math.max(1, Math.ceil((x1 - x0) / step)), rows = Math.max(1, Math.ceil((y1 - y0) / step));
          set(q, { uP: z.data, uN: z.n, uTop: z.top + 2, uCols: cols, uFrom: [x0, y0, step, rows] }); gl.drawArrays(gl.POINTS, 0, cols * rows * 3);
        }
        gl.disable(gl.BLEND); s.ln++; accumulate(s.light, s.lightNow.tex[0], s.mw, s.mh, Math.max(1 / s.ln, moving ? 0.34 : 0.02));
      }
      const jit = moving && s.n < 2 ? [0, 0] : [(a - 0.5) * 1.2, (b - 0.5) * 1.2], look = { ...L, uPage: s.page || white, uLight: s.light.tex[0], uLive: s.live || white, uLiveBox: s.live ? s.liveBox : [0, 0, 1e-6, 1e-6], uStudio: studio, uLod: s.lod || 0, uRes: [s.W, s.H], uJitter: jit, uEye: eye, uGain: s.gain || 1 };
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.one.fb); gl.viewport(0, 0, s.W, s.H);
      set(use('paper'), look); gl.drawArrays(gl.TRIANGLES, 0, 3);
      const q = use('stone'); set(q, look);
      for (const z of stones) {
        const grow = 2 + z.top * (s.slant || 0.02) * 1.6; set(q, { uP: z.data, uN: z.n, uTop: z.top + 2 });
        shape(q, z.poly.map(p => { const l = Math.hypot(p[0] - z.c[0], p[1] - z.c[1]) || 1; return [p[0] + (p[0] - z.c[0]) / l * grow, p[1] + (p[1] - z.c[1]) / l * grow]; }), gl.TRIANGLE_FAN);
      }
      bare(); s.n++;
      accumulate(s.sum, s.one.tex[0], s.W, s.H, Math.max(1 / s.n, moving ? 0.5 : 0.016)); if (s.two) accumulate(s.sum2, s.one.tex[1], s.W, s.H, s.n < 3 ? 1 / s.n : 0.5);
    },
    show(s, ctx) {
      if (canvas.width < s.W || canvas.height < s.H) { canvas.width = Math.max(canvas.width, s.W); canvas.height = Math.max(canvas.height, s.H); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, s.W, s.H); if (ctx) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, s.W, s.H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      set(use('show'), { uTex: s.sum.tex[0], uTex2: s.two ? s.sum2.tex[0] : (self.black || (self.black = (() => { const t = texture(1, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); return t; })())), uRes: [s.W, s.H], uSolid: s.solid ? 1 : 0 }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
      if (ctx) { ctx.clearRect(0, 0, s.W, s.H); ctx.drawImage(canvas, 0, canvas.height - s.H, s.W, s.H, 0, 0, s.W, s.H); }
    },
  };
  return self;
}
window.__X = { Engine, cut, pieces, rect, dice, hull, moved, middle, stone };
})();
// runs on her laptop: how long the shaders take to prepare, and how long one picture takes
window.gpuTest2 = async () => {
  const { Engine, cut, pieces, rect, dice, hull } = window.__X, out = {}, t0 = performance.now(), E = Engine(document.createElement('canvas')), gl = E.gl; out.create = +(performance.now() - t0).toFixed(1);
  while (!E.ready && performance.now() - t0 < 9000) await new Promise(r => setTimeout(r, 5)); out.ready = Math.round(performance.now() - t0);
  const blob = (cx, cy, r, n, seed) => { let s = seed; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const p = []; const a0 = R() * 6.28; for (let i = 0; i < n; i++) { const a = a0 + (i + (R() - .5) * .55) / n * 6.283, k = r * (.82 + R() * .3); p.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]); } return hull(p); };
  const px = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const l = Math.hypot(-.55, -.62, .85), sun = [-.55 / l, -.62 / l, .85 / l];
  const run = (name, o, stones, eye) => {
    const pg = document.createElement('canvas'); pg.width = o.w * o.d; pg.height = o.h * o.d; const x = pg.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 9e3, 9e3); x.fillStyle = '#000'; x.font = `400 ${o.h * .6 * o.d}px Arial`; x.fillText('portfolio', 20, o.h * .7 * o.d);
    let t = performance.now(); const s = E.open(o); E.page(s, pg); if (o.liveBox) E.film(s, pg); sync(); out[name + '_open'] = +(performance.now() - t).toFixed(1);
    const times = (n, moving) => { const a = []; for (let i = 0; i < n; i++) { const t = performance.now(); E.frame(s, stones, sun, eye, moving); E.show(s, null); sync(); a.push(performance.now() - t); } return a; };
    const a = times(1, true), b = times(9, true), c = times(52, false), d = times(9, false), md = v => +v.slice().sort((p, q) => p - q)[v.length >> 1].toFixed(1);
    out[name] = { first: md(a), moving: md(b), still: md(c.slice(0, 20)), lightDone: md(d) }; E.close(s);
  };
  const gem = [cut(blob(943, 232, 172, 8, 11), { high: 118, crown: [[54, 44], [30, 16]], keel: [[42, 40]], corners: [44, 10, .7], table: [.02, -.03] }), cut(blob(1213, 338, 74, 7, 23), { high: 60, crown: [[54, 22], [30, 9]], keel: [[42, 20]], corners: [44, 5, .7] })];
  for (const d of [1, 1.25, 1.5]) run('opening@' + d, { w: 1612, h: 500, d, pad: 60, mapScale: 1, liveBox: [800, 100, 160, 175], slant: .25 }, gem, [806, 250, 4200]);
  const B = pieces(rect(16, 16, 214, 64), 130, 46, 120, dice(3), { high: 7, bevel: 2.8, gap: .8, table: .2, lean: .08, all: true }).map(p => p.settle(1)); for (const d of [1.25, 1.5, 2]) run('button@' + d, { w: 246, h: 96, d, pad: 10, mapScale: 2 }, B, [0, 0, 1e6]);
  const A = pieces(rect(0, 0, 1100, 620), 600, 300, 420, dice(3), { high: 16, bevel: 6, gap: .8, table: .2, lean: .08 }).map(p => p.settle(1)); for (const d of [1, 1.25]) run('artwork@' + d, { w: 1100, h: 620, d, pad: 10, mapScale: 1, solid: true }, A, [0, 0, 1e6]);
  out.pieces = [B.length, A.length]; const e = gl.getExtension('WEBGL_debug_renderer_info'); out.gpu = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; out.err = gl.getError(); out.dpr = devicePixelRatio; out.screen = [screen.width, screen.height]; return out;
};
