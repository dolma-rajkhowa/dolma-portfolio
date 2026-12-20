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
const MAXP = 60;                       // most flat faces one stone can have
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
vec3 paperAt(vec2 q, out vec3 live){         // the page, and how much darker the living letter makes it
  vec2 uv = (q - uBox.xy) / uBox.zw, lv = (q - uMapBox.xy) / uMapBox.zw, tv = (q - uLiveBox.xy) / uLiveBox.zw;
  vec3 c = inside(uv) ? toLin(textureLod(uPage, uv, uLod).rgb) : vec3(1.0); live = vec3(0.0);
  if (inside(lv)) c *= textureLod(uLight, lv, 0.0).rgb;
  if (inside(tv)) live = toLin(min(vec3(1.0), textureLod(uLive, tv, 0.0).rgb * 1.03)) - 1.0;
  return c;
}
vec3 studio(vec3 d){ vec3 a = d / (abs(d.x) + abs(d.y) + max(d.z, 0.0001)); return textureLod(uStudio, vec2(a.x + a.y, a.x - a.y) * 0.5 + 0.5, 0.0).rgb; }
`;
const STONE_V = `#version 300 es
precision highp float; in vec2 aPos; uniform vec4 uBox;
void main(){ vec2 p = (aPos - uBox.xy) / uBox.zw; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); }`;
const SEE_STONE = `#version 300 es
${COMMON}${PAPER}
uniform vec2 uRes, uJitter; uniform vec3 uEye; uniform float uGain; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o2;
vec3 sumS = vec3(0.0), sumL = vec3(0.0);
void see(vec3 p, vec3 d, vec3 w){
  if (d.z < -0.0008){ vec3 live, c = paperAt(p.xy - d.xy * (max(p.z, 0.0) / d.z), live) * w; sumS += c; sumL += c * live; }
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
precision highp float; uniform sampler2D uTex; uniform vec2 uRes; out vec4 o; void main(){ o = textureLod(uTex, gl_FragCoord.xy / uRes, 0.0); }`;
// onto the screen, as a layer above the page: the stones cover it, their shadow darkens it, the light they throw brightens it
const SHOW = `#version 300 es
precision highp float; uniform sampler2D uTex, uTex2, uPage, uLive, uLight; uniform vec2 uRes; uniform vec4 uBox, uMapBox, uLiveBox; uniform float uLod; out vec4 o;
vec3 screen(vec3 c){ return mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 v = gl_FragCoord.xy / uRes, q = vec2(v.x, 1.0 - v.y); vec4 a = textureLod(uTex, v, 0.0); vec3 b = textureLod(uTex2, v, 0.0).rgb;
  float s = clamp(a.a, 0.0, 1.0); vec3 c = screen(clamp((a.rgb + b) / max(s, 1e-4), 0.0, 1.0)) * s;
  vec2 at = uBox.xy + q * uBox.zw, w = (at - uLiveBox.xy) / uLiveBox.zw; vec3 p = textureLod(uPage, q, uLod).rgb; if (w.x >= 0.0 && w.y >= 0.0 && w.x <= 1.0 && w.y <= 1.0) p *= textureLod(uLive, w, 0.0).rgb;
  vec3 l = pow(max(textureLod(uLight, (at - uMapBox.xy) / uMapBox.zw, 0.0).rgb, 0.0), vec3(1.0 / 2.2)); float m = min(1.0, min(l.r, min(l.g, l.b)));
  o = vec4(c + (1.0 - s) * clamp(p * (l - m), vec3(0.0), 1.0 - p * m), s + (1.0 - s) * (1.0 - m));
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
  const crown = o.crown || [], keel = o.keel || [];
  for (const s of sides) {
    add(s.x, s.y, 0, [s.p[0], s.p[1], 0]);
    let h = T, k = 0, inset = 0; for (const q of crown) h -= q[1]; for (const q of keel) k += q[1];
    for (const [deg, up] of crown) { const a = deg * Math.PI / 180; add(s.x * Math.sin(a), s.y * Math.sin(a), Math.cos(a), [s.p[0] - s.x * inset, s.p[1] - s.y * inset, h]); h += up; inset += up / Math.tan(a); }
    inset = 0;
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
  const levels = [0]; let z = 0; for (const q of keel.slice().reverse()) levels.push(z += q[1]); z = T; for (const q of crown.slice().reverse()) levels.push(z -= q[1]); levels.push(T);
  return stone(poly, faces, top, T, c, levels);
}
function stone(poly, faces, top, T, c, levels) {
  const n = Math.min(MAXP, faces.length), data = new Float32Array(MAXP * 4);
  for (let i = 0; i < n; i++) data.set(faces[i], i * 4);
  // its outline at every height where the cut changes: the shadow follows them exactly
  const rings = levels.map(z => { let p = poly; for (let i = 2; i < n && p.length > 2; i++) { const f = faces[i]; if (Math.abs(f[0]) + Math.abs(f[1]) > 0.02) p = clip(p, f[0], f[1], f[3] - f[2] * z + 0.01); } return [z, p]; }).filter(r => r[1].length > 2);
  return { poly, data, n, top, T, c, levels, rings };
}
function moved(s, dx, dy) {                            // the same stone, somewhere else
  const data = s.data.slice(); for (let i = 0; i < s.n; i++) data[i * 4 + 3] += data[i * 4] * dx + data[i * 4 + 1] * dy;
  const go = ps => ps.map(p => [p[0] + dx, p[1] + dy]); return { ...s, data, poly: go(s.poly), rings: s.rings.map(([z, r]) => [z, go(r)]), c: [s.c[0] + dx, s.c[1] + dy] };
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
// Breaks a stone along that crack. Every piece keeps the faces of the stone it came from, and gets clean new sides where it broke.
// Each one knows how it lies once it is loose: settle(0) = still whole, settle(1) = broken.
// o.all: the whole stone breaks, or only the part you hit. o.bevel, o.gap, o.slant, o.lean: its new edges, the space between, how far tops and pieces tilt
function crack(s, x, y, size, rnd, o) {
  const F = []; for (let i = 0; i < s.n; i++) F.push([...s.data.subarray(i * 4, i * 4 + 4)]);
  const rim = s.poly.map((p, i) => { const q = s.poly[(i + 1) % s.poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l; return [nx, ny, nx * p[0] + ny * p[1]]; });
  return shatter(s.poly, x, y, size, rnd, o.all).map(p => {
    const c = middle(p), a = Math.sqrt(Math.abs(area(p))), dx = c[0] - x, dy = c[1] - y, l = Math.hypot(dx, dy) || 1, r = () => (rnd() - 0.5) * 2;
    const mine = F.slice(1).filter(f => Math.max(...p.map(q => f[0] * q[0] + f[1] * q[1])) + Math.max(0, f[2] * s.top) > f[3] - 0.01), T = (F[0][3] - F[0][0] * c[0] - F[0][1] * c[1]) / F[0][2];
    const sides = p.map((v, i) => { const w = p[(i + 1) % p.length], m = Math.hypot(w[0] - v[0], w[1] - v[1]) || 1; return { v, w, x: (w[1] - v[1]) / m, y: -(w[0] - v[0]) / m }; }).filter(e => !rim.some(([nx, ny, d]) => Math.abs(nx * e.v[0] + ny * e.v[1] - d) < 0.6 && Math.abs(nx * e.w[0] + ny * e.w[1] - d) < 0.6));
    const away = o.gap * (0.4 + rnd()), bevel = Math.min(o.bevel, a * 0.16), slant = [r() * o.slant, r() * o.slant], lean = [r() * o.lean, r() * o.lean];
    return { far: l, settle: k => {
      const mx = dx / l * away * k, my = dy / l * away * k, b = bevel * k, faces = [], sn = Math.sin(0.84), cs = Math.cos(0.84);
      const t = norm([F[0][0] + slant[0] * k, F[0][1] + slant[1] * k, F[0][2]]); faces.push([...t, t[0] * c[0] + t[1] * c[1] + t[2] * T], ...mine);
      for (const e of sides) { faces.push([e.x, e.y, 0, e.x * e.v[0] + e.y * e.v[1] - 0.12 * k]); if (b > 0.15) faces.push([e.x * sn, e.y * sn, cs, sn * (e.x * e.v[0] + e.y * e.v[1]) + cs * (T - b)]); }
      const [ax, ay] = [lean[0] * k, lean[1] * k], up = Math.max(...p.map(q => Math.abs((q[0] - c[0]) * ay) + Math.abs((q[1] - c[1]) * ax))) * (k ? 1 : 0);
      const out = faces.map(([nx, ny, nz, d]) => { const n = [nx + nz * ay, ny - nz * ax, nz - nx * ay + ny * ax], m = Math.hypot(...n), at = d - nx * c[0] - ny * c[1]; return [n[0] / m, n[1] / m, n[2] / m, (at + n[0] * (c[0] + mx) + n[1] * (c[1] + my) + n[2] * up) / m]; });       // turned a little around its own middle
      return stone(p.map(q => [q[0] + mx, q[1] + my]), out, s.T + 2 * up + 1, s.T, [c[0] + mx, c[1] + my], s.levels);
    } };
  });
}
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// ---------------------------------------------------------------- drawing
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const SEQ = Array.from({ length: 64 }, (_, i) => [2, 3, 5, 7, 11].map(b => halton(i + 1, b)));

function Engine(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
  const parallel = gl.getExtension('KHR_parallel_shader_compile'), prog = {};
  const want = (name, v, f) => { const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, s]) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; }); gl.linkProgram(p); prog[name] = { p, parts, u: null }; };
  want('studio', FULL, STUDIO); want('stone', STONE_V, SEE_STONE); want('shade', SHADE_V, SHADE_F); want('drop', DROP_V, DROP_F); want('copy', FULL, COPY); want('show', FULL, SHOW);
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
  let studio = null, white = null, black = null, failed = false;

  const self = {
    gl, canvas, get ready() { return !failed && !gl.isContextLost() && built(); },
    prepare(eyeDark) {
      if (studio) return;
      const t = target(512, 512, 1, 0), q = use('studio'); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, 512, 512); set(q, { uRes: [512, 512], uEyeDark: eyeDark === undefined ? 1 : eyeDark }); gl.drawArrays(gl.TRIANGLES, 0, 3); studio = t.tex[0]; gl.deleteFramebuffer(t.fb);
      [white, black] = [255, 0].map(v => { const x = texture(1, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([v, v, v, 255])); return x; });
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
    page(s, source) { if (!s.page) s.page = texture(1, 1, false, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.page); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D); s.lod = Math.max(0, Math.log2(source.width / s.W) - 1); s.n = 0; },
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
        for (const z of stones) shape(q, hull(z.rings.flatMap(([h, ring]) => { const o = off(h); return ring.map(p => [p[0] + o[0], p[1] + o[1]]); })), gl.TRIANGLE_FAN);
        bare(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); q = use('drop');
        const drops = (s.drops || 1.6) * (moving ? s.coarse || 1 : 1), step = drops / s.k; set(q, { ...L, uSun: sn, uShift: [a, b], uPoint: 2 * drops, uEnergy: 1 - amb });
        for (const z of stones) {
          const o = off(z.top); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of z.poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
          x0 += Math.min(0, o[0]) - 2; y0 += Math.min(0, o[1]) - 2; x1 += Math.max(0, o[0]) + 2; y1 += Math.max(0, o[1]) + 2;
          const cols = Math.max(1, Math.ceil((x1 - x0) / step)), rows = Math.max(1, Math.ceil((y1 - y0) / step));
          set(q, { uP: z.data, uN: z.n, uTop: z.top + 2, uCols: cols, uFrom: [x0, y0, step, rows] }); gl.drawArrays(gl.POINTS, 0, cols * rows * 3);
        }
        gl.disable(gl.BLEND); s.ln++; accumulate(s.light, s.lightNow.tex[0], s.mw, s.mh, Math.max(1 / s.ln, moving ? 0.34 : 0.02));
      }
      const jit = moving && s.n < 2 ? [0, 0] : [a - 0.5, b - 0.5], look = { ...L, uPage: s.page || white, uLight: s.light.tex[0], uLive: s.live || white, uLiveBox: s.live ? s.liveBox : [0, 0, 1e-6, 1e-6], uStudio: studio, uLod: s.lod || 0, uRes: [s.W, s.H], uJitter: jit, uEye: eye, uGain: s.gain || 1 };
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.one.fb); gl.viewport(0, 0, s.W, s.H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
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
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, s.W, s.H);
      set(use('show'), { uTex: s.sum.tex[0], uTex2: s.two ? s.sum2.tex[0] : black, uPage: s.page || white, uLive: s.live || white, uLiveBox: s.live ? s.liveBox : [0, 0, 1e-6, 1e-6], uLight: s.light.tex[0], uRes: [s.W, s.H], uBox: [0, 0, s.w, s.h], uMapBox: s.map, uLod: s.lod || 0 }); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (ctx) { ctx.clearRect(0, 0, s.W, s.H); ctx.drawImage(canvas, 0, canvas.height - s.H, s.W, s.H, 0, 0, s.W, s.H); }
    },
  };
  return self;
}
// ---------------------------------------------------------------- the crystals on the page
const SUN = norm([-0.55, -0.62, 0.85]);                // the lamp: above, a little to the left
const LOOK = { pad: 10, soft: 0.05, ambient: 1 - CRYSTAL.shadow, slant: 0.02 };
const LETTER = 300;                                     // the opening is measured in letters this big, so it looks the same on every screen
const spring = t => t <= 0 ? 0 : 1 - Math.exp(-15 * t) * Math.cos(24 * t);
const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const inPoly = (p, x, y) => p.every((a, i) => { const b = p[(i + 1) % p.length]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; });
const density = most => Math.min(most, Math.max(1, window.devicePixelRatio || 1));

let E = null, off = calm, tries = 0;                   // off: no crystal here. Then the pictures in the stylesheet do the work alone
function engine() {
  if (E || off) return E;
  try { E = Engine(document.createElement('canvas')); } catch (err) { E = null; }
  if (!E) { off = true; return null; }
  E.canvas.addEventListener('webglcontextlost', () => { drop(); if (++tries < 3) setTimeout(() => { off = false; engine(); loose.forEach(wake); }, 1500); });
  return E;
}
const ready = () => !!(E && !off && E.ready);
function drop() { off = true; E = null; for (const t of [...alive]) t.end(true); alive.clear(); }

// one clock for everything that moves. It sleeps as soon as nothing does
const alive = new Set(); let ticking = false, last = 0;
function wake(thing) { alive.add(thing); if (!ticking) { ticking = true; requestAnimationFrame(tick); } }
function tick(ms) {
  if (!alive.size) { ticking = false; return; }
  requestAnimationFrame(tick);
  if (ms - last < 10) return;
  last = ms;
  for (const a of [...alive]) { try { if (!a.step(ms / 1000)) alive.delete(a); } catch (err) { console.warn('Crystal is off:', err.message); drop(); return; } }
}

// the words under a crystal, exactly where the page shows them
function words(el, at) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
  c.width = Math.round(at.w * at.d); c.height = Math.round(at.h * at.d); x.setTransform(at.d, 0, 0, at.d, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, at.w, at.h);
  for (let n; (n = walk.nextNode());) {
    const living = n.parentNode.closest('[data-living]'); if (!n.data.trim() || (living && living.dataset.living !== 'é')) continue;
    const s = getComputedStyle(n.parentNode), F = parseFloat(s.fontSize); x.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; x.fillStyle = living ? getComputedStyle(el).color : s.color;
    const up = x.measureText('x').fontBoundingBoxAscent || F * 0.9;
    if (living) { r.selectNodeContents(n); const b = r.getClientRects()[0]; x.save(); x.beginPath(); x.rect(b.left - at.x - F * 0.1, b.top - at.y + up - F, F * 1.2, F * 0.435); x.clip(); x.fillText('é', b.left - at.x, b.top - at.y + up); x.restore(); continue; }       // of the living é only the accent is black
    for (let i = 0; i < n.data.length; i++) { r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getClientRects()[0]; if (b) x.fillText(s.textTransform === 'lowercase' ? n.data[i].toLowerCase() : n.data[i], b.left - at.x, b.top - at.y + up); }
  }
  return c;
}
// a canvas over an element that starts exactly on a pixel of the screen, so everything in it stays sharp
function over(el, pad, d) {
  const r = el.getBoundingClientRect(), x = Math.floor((r.left - pad) * d) / d, y = Math.floor((r.top - pad) * d) / d, w = Math.ceil((r.right + pad - x) * d) / d, h = Math.ceil((r.bottom + pad - y) * d) / d, cv = document.createElement('canvas');
  cv.className = 'crystal'; cv.setAttribute('aria-hidden', 'true'); cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.cssText = `left:${x - r.left}px;top:${y - r.top}px;width:${w}px;height:${h}px`;
  return { cv, x, y, w, h, d, r };
}

// ---- 1. buttons and tabs: one long cut crystal each, the word under it
// The stylesheet shows a picture of one (plate-*.webp) until the real one is ready. Then every button gets its own, cut to the length of its word.
// Under the mouse the light moves over them, under a click they break.
const CUT = {
  small: { high: 28, crown: [[50, 4.5], [30, 2]], keel: [[58, 10], [40, 4]] },
  large: { high: 34, crown: [[38, 4], [22, 1.6]], keel: [[55, 14], [42, 6]] },
};
const bar = (x, y, w, h, k, kind) => {
  const c = 14 * k, X = x + w, Y = y + h, o = CUT[kind || 'small'], by = q => q.map(([deg, up]) => [deg, up * k]);
  return cut([[x + c, y], [X - c, y], [X, y + c], [X, Y - c], [X - c, Y], [x + c, Y], [x, Y - c], [x, y + c]], { high: o.high * k, crown: by(o.crown), keel: by(o.keel) });
};
const PLATE = { ...LOOK, mapScale: 2.4, gain: 1.12, coarse: 1.5, ambient: 0.6 };
const plates = new Map(), plate = el => { if (!plates.has(el)) plates.set(el, new Plate(el)); return plates.get(el); };
class Plate {
  constructor(el) { this.el = el; this.s = this.cv = null; this.goal = this.sun = SUN; this.held = false; this.hit = null; }
  lay() {
    if (this.s) return true;
    if (!ready()) return false;
    const el = this.el, k = this.k = parseFloat(getComputedStyle(el).getPropertyValue('--cut')) || 0.65, at = over(el, Math.ceil(36 * k), density(3));
    if (!at.r.width) return false;
    this.at = at; this.ctx = at.cv.getContext('2d'); this.s = E.open({ ...PLATE, w: at.w, h: at.h, d: at.d }); E.page(this.s, words(el, { ...at, d: at.d * 2 }));
    const x = at.r.left - at.x, y = at.r.top - at.y, w = at.r.width, h = at.r.height; this.whole = [bar(x, y, w, h, k, el.classList.contains('large') ? 'large' : 'small')];
    this.eye = [at.w / 2, at.h / 2, 6000]; this.sun = this.goal = SUN; this.first = true;
    return true;
  }
  hold(e) {
    if (!this.lay()) return;
    const r = this.el.getBoundingClientRect(), u = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1), v = clamp((e.clientY - r.top) / r.height * 2 - 1, -1, 1);
    this.held = true; this.goal = norm([-0.55 + 0.85 * u, -0.62 + 0.55 * v, 0.85]); wake(this);
  }
  free() { this.held = false; this.goal = SUN; }
  break(e) {
    if (!this.lay()) return false;
    if (this.hit) return true;
    const { at, k } = this, w = at.r.width, h = at.r.height, r = this.el.getBoundingClientRect(), by = e && (e.clientX || e.clientY);
    const x = by ? clamp(e.clientX - r.left, 2, w - 2) : w / 2, y = by ? clamp(e.clientY - r.top, 2, h - 2) : h / 2, size = 0.36 * w + 0.66 * h;
    this.hit = { t: 0, size, parts: crack(this.whole[0], x + at.r.left - at.x, y + at.r.top - at.y, size, dice(Math.random() * 1e9 | 0), { all: true, bevel: 2.4 * k, gap: 1.1 * k, slant: 0.16, lean: 0.05 }) }; wake(this);
    return true;
  }
  step(t) {
    const s = this.s; if (!s) return false;
    let stones = this.whole, moving = near(this.sun, this.goal) > 0.004, more = moving ? 2 : 1;
    if (moving) this.sun = norm(this.sun.map((v, i) => v + (this.goal[i] - v) * 0.16));
    if (this.hit) {
      const b = this.hit, age = (b.t = b.t || t, t - b.t), back = smooth((age - CRYSTAL.healAfter) / 0.35);
      if (back >= 1) { this.hit = null; moving = true; }
      else { stones = b.parts.map(p => p.settle(spring(age - p.far / b.size * 0.12) * (1 - back))); if (age < 0.8 || back > 0) { moving = true; more = 2; } }
    }
    if (this.first) { more = 8; moving = false; }
    if (moving || this.first || s.n < 48) { for (let i = 0; i < more; i++) E.frame(s, stones, this.sun, this.eye, moving); if (!this.quiet || s.n >= 40) { E.show(s, this.ctx); this.swap(); } }
    this.first = false;
    if (!this.held && !this.hit && !moving && s.n >= 48) { this.rest(); return false; }
    return true;
  }
  swap() { if (this.cv === this.at.cv) return; this.el.append(this.at.cv); if (this.cv) this.cv.remove(); this.cv = this.at.cv; this.el.classList.add('lit'); this.w = innerWidth; }
  rest() { if (this.s && E) E.close(this.s); this.s = this.hit = null; this.quiet = false; this.sun = this.goal = SUN; }       // the last picture stays
  end() { this.rest(); if (this.cv) this.cv.remove(); this.cv = null; this.el.classList.remove('lit'); }                          // back to the picture from the stylesheet
}
// polishes the buttons one after the other, the ones on the screen first
const polisher = { now: null, step() {
  if (this.now && this.now.s && this.now.quiet) { for (let i = 0; i < 5 && this.now.s; i++) this.now.step(0); return true; }
  const el = waiting.values().next().value; if (!el) return false;
  waiting.delete(el); const p = plate(el); if (!p.s && p.lay()) { p.quiet = true; this.now = p; } return true;
} };
const waiting = new Set(), nearby = new IntersectionObserver(l => { for (const { target, isIntersecting } of l) { const p = plate(target); if (isIntersecting && (!p.cv || p.w !== innerWidth)) { waiting.add(target); if (ready()) wake(polisher); } else waiting.delete(target); } }, { rootMargin: '200px' });

// ---- 2. the works: the glass over them is so clear that you only see it once it breaks
class Pane {
  constructor(el, e, picture) {
    const r = el.getBoundingClientRect(), by = e && (e.clientX || e.clientY), X = by ? clamp(e.clientX - r.left, 4, r.width - 4) : r.width / 2, Y = by ? clamp(e.clientY - r.top, 4, r.height - 4) : r.height / 2;
    const size = clamp(Math.min(r.width, r.height) * 0.46, 70, 300), far = size * 1.5, d = density(far > 300 ? 1.5 : 2), snap = v => Math.round(v * d) / d;
    const x0 = snap(Math.max(0, X - far)), y0 = snap(Math.max(0, Y - far)), x1 = snap(Math.min(r.width, X + far)), y1 = snap(Math.min(r.height, Y + far)), w = x1 - x0, h = y1 - y0;
    const cv = document.createElement('canvas'), c = document.createElement('canvas'), x = c.getContext('2d'), mw = picture.videoWidth || picture.naturalWidth, mh = picture.videoHeight || picture.naturalHeight, k = Math.max(r.width / mw, r.height / mh);
    cv.className = 'crystal'; cv.setAttribute('aria-hidden', 'true'); cv.width = Math.round(w * d); cv.height = Math.round(h * d); cv.style.cssText = `left:${x0}px;top:${y0}px;width:${w}px;height:${h}px`;
    c.width = cv.width; c.height = cv.height; x.setTransform(d, 0, 0, d, -x0 * d, -y0 * d); x.drawImage(picture, (r.width - mw * k) / 2, (r.height - mh * k) / 2, mw * k, mh * k);
    Object.assign(this, { cv, size, t: 0, el, ctx: cv.getContext('2d'), eye: [w / 2, h / 2, 6000], s: E.open({ ...LOOK, w, h, d, pad: 0, mapScale: 1, drops: 1.6, coarse: 1.9, ambient: 0.62 }) });
    E.page(this.s, c); const T = clamp(size * 0.07, 7, 18), out = 40;
    this.parts = crack(cut(rect(-x0 - out, -y0 - out, r.width + 2 * out, r.height + 2 * out), { high: T }), X - x0, Y - y0, size, dice(Math.random() * 1e9 | 0), { all: false, bevel: T * 0.4, gap: 1, slant: 0.17, lean: 0.06 });
    el.append(cv); wake(this);
  }
  step(t) {
    this.t = this.t || t; const age = t - this.t, moving = age < 0.7;
    if (age > 2.2) { this.end(); return false; }
    if (moving || this.s.n < 32) { const now = this.parts.map(p => p.settle(spring(age + 0.016 - p.far / this.size * 0.12))); E.frame(this.s, now, SUN, this.eye, moving); E.show(this.s, this.ctx); }
    return true;
  }
  end() { if (this.s) { if (E) E.close(this.s); this.s = null; this.cv.remove(); } }
}

// ---- 3. loose crystals lying on the big word at the top of a page. The last letter is the living one from hello
// Their places come from the page: data-crystals="x y size sides shape, ..." measured from the middle of the living letter, when a letter is 300 high.
// They can be pushed around, and a tap breaks them for a moment.
const gem = (x, y, r, n, seed) => {
  let s = seed; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, p = [], a0 = R() * 6.28, q = r / 172;
  for (let i = 0; i < n; i++) { const a = a0 + (i + (R() - 0.5) * 0.55) / n * 6.283, k = r * (0.82 + R() * 0.3); p.push([x + Math.cos(a) * k, y + Math.sin(a) * k]); }
  return cut(hull(p), { high: 140 * q, crown: [[42, 26 * q], [24, 10 * q]], keel: [[50, 50 * q], [36, 20 * q]], corners: [40, 10 * q, 0.8] });
};
// what all loose crystals share: the lamp follows the pointer a little, they can be pushed around, and they break and heal
const lamp = { goal: SUN, look: [0, 0] }, loose = [];
class Loose {
  constructor(box) { this.box = box; this.sun = SUN; this.gaze = [0, 0]; this.s = null; this.drag = null; this.gems = []; this.shift = []; this.hits = []; loose.push(this); new IntersectionObserver(l => { this.seen = l[l.length - 1].isIntersecting; if (this.seen) wake(this); }, { rootMargin: '60px' }).observe(box); }
  // pushing and tapping. el: what is touched. at(e): where that is, measured in the units of the picture
  touch(el) {
    el.addEventListener('pointerdown', e => {
      if (e.button) return; const p = this.at(e), i = this.find(p); if (i < 0) return;
      el.setPointerCapture(e.pointerId); this.drag = { i, p, from: this.shift[i], far: false }; e.preventDefault();
    });
    el.addEventListener('pointermove', e => {
      const p = this.at(e), g = this.drag; if (!g) { el.style.cursor = this.find(p) < 0 ? '' : 'grab'; return; }
      const dx = p[0] - g.p[0], dy = p[1] - g.p[1]; if (!g.far && Math.hypot(dx, dy) * this.u < 5) return;
      g.far = true; el.style.cursor = 'grabbing'; this.shift[g.i] = this.keep(g.i, [g.from[0] + dx, g.from[1] + dy]); this.pushed = true; wake(this);
    });
    const up = e => { const g = this.drag; this.drag = null; if (g) el.style.cursor = 'grab'; if (g && !g.far && e.type === 'pointerup') this.break(g.i, g.p); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
  }
  lie(i) { return this.shift[i]; }
  find(p) { if (!this.s) return -1; for (let i = this.gems.length - 1; i >= 0; i--) if (inPoly(this.gems[i].poly, p[0] - this.shift[i][0], p[1] - this.shift[i][1])) return i; return -1; }
  break(i, p) {
    if (!this.s || this.hits[i]) return; const g = moved(this.gems[i], ...this.lie(i)), r = Math.sqrt(area(g.poly) / Math.PI);
    this.hits[i] = { t: 0, size: r * 1.25, parts: crack(g, p[0], p[1], r * 1.25, dice(Math.random() * 1e9 | 0), { all: true, bevel: r * 0.014, gap: r * 0.012, slant: 0.1, lean: 0.035 }) }; wake(this);
  }
  follow() {                                           // true while the light is still on its way
    const turn = near(this.sun, lamp.goal) > 0.003, lean = Math.abs(this.gaze[0] - lamp.look[0]) + Math.abs(this.gaze[1] - lamp.look[1]) > 2, pushed = this.pushed || !!(this.drag && this.drag.far);
    if (turn) this.sun = norm(this.sun.map((a, i) => a + (lamp.goal[i] - a) * 0.09));
    if (lean) this.gaze = this.gaze.map((a, i) => a + (lamp.look[i] - a) * 0.09);
    this.pushed = false; return turn || lean || pushed;
  }
  now(t) {                                             // the crystals as they lie this moment, and whether any of them is breaking or healing
    let busy = false;
    const all = this.gems.flatMap((g, i) => {
      const b = this.hits[i], o = this.lie(i), still = () => o[0] || o[1] ? moved(g, ...o) : g; if (!b) return [still()];
      const age = (b.t = b.t || t, t - b.t), back = smooth((age - CRYSTAL.healAfter) / 0.45); if (back >= 1) { this.hits[i] = null; busy = true; return [still()]; }
      if (age < 0.9 || back > 0) busy = true; return b.parts.map(p => p.settle(spring(age - p.far / b.size * 0.14) * (1 - back)));
    });
    return [all, busy];
  }
  end() { if (this.s && E) E.close(this.s); this.s = null; this.on = false; this.hits = this.gems.map(() => null); this.box.classList.remove('lit'); }
}
class Table extends Loose {
  constructor(box) {
    super(box); this.letter = box.querySelector('[data-living]'); this.film = box.querySelector('video'); this.still = new Image(); this.still.src = this.film.poster;
    const cv = this.cv = document.createElement('canvas'); cv.className = 'crystal'; cv.setAttribute('aria-hidden', 'true'); this.ctx = cv.getContext('2d'); box.append(cv); this.touch(cv);
  }
  at(e) { const r = this.box.getBoundingClientRect(); return [(e.clientX - r.left) / (this.u || 1), (e.clientY - r.top) / (this.u || 1)]; }
  keep(i, [x, y]) { const c = this.gems[i].c; return [clamp(x, 20 - c[0], this.s.w - 20 - c[0]), clamp(y, 20 - c[1], this.s.h - 20 - c[1])]; }
  lay() {
    const b = this.box.getBoundingClientRect(), V = this.film.getBoundingClientRect(), word = this.box.querySelector('h1'), u = this.u = parseFloat(getComputedStyle(word).fontSize) / LETTER, d = Math.min(density(2), Math.sqrt(2.6e6 / (b.width * b.height)));
    const s = this.s = E.open({ ...LOOK, w: b.width / u, h: b.height / u, d: d * u, pad: 40, mapScale: 1, coarse: 1.6, slant: 0.28, liveBox: [(V.left - b.left) / u, (V.top - b.top) / u, V.width / u, V.height / u] });
    this.cv.width = s.W; this.cv.height = s.H; E.page(s, words(word, { x: b.left, y: b.top, w: b.width, h: b.height, d: Math.min(d * 1.5, 4096 / b.width) }));
    const cx = (V.left + V.width / 2 - b.left) / u, cy = (V.top + V.height / 2 - b.top) / u, list = (innerWidth <= 760 && this.box.dataset.crystalsSmall) || this.box.dataset.crystals;
    this.gems = list.split(',').map(t => { const [x, y, r, n, seed] = t.trim().split(/\s+/).map(Number); return gem(cx + x, cy + y, r, n, seed); }); if (this.shift.length !== this.gems.length) this.shift = this.gems.map(() => [0, 0]);
    this.hits = this.gems.map(() => null); this.time = -1; this.pushed = true;
  }
  step(t) {
    if (!this.seen || document.hidden) return false;
    if (!this.s) { if (!E || off) return false; if (!E.ready) return true; this.lay(); }
    const s = this.s, v = this.film, [stones, busy] = this.now(t), moving = this.follow() || busy;
    const fresh = v.readyState >= 2 ? v.currentTime !== this.time : this.time < 0 && this.still.complete && this.still.naturalWidth > 0;
    if (fresh) { E.film(s, v.readyState >= 2 ? v : this.still); this.time = v.readyState >= 2 ? v.currentTime : 0; }
    if (moving || fresh || s.n < 64) { E.frame(s, stones, this.sun, [s.w / 2 + this.gaze[0], s.h / 2 + this.gaze[1], 4200], moving); E.show(s, this.ctx); }
    if (!this.on && s.n >= 6) { this.on = true; this.box.classList.add('lit'); }
    return true;
  }
}

// ---- 4. a crystal lying on the works, like a paperweight
// data-weight="x y size sides shape": x and y are a place in the row (0 = left or top, 1 = right or bottom), size is its radius on a laptop screen
class Weight extends Loose {
  constructor(row) {
    super(row); this.spec = row.dataset.weight.trim().split(/\s+/).map(Number); this.shift = [[0, 0]]; this.u = 1;
    const cv = this.cv = document.createElement('canvas'), grip = this.grip = document.createElement('div'); cv.className = 'crystal'; grip.className = 'grip'; for (const x of [cv, grip]) x.setAttribute('aria-hidden', 'true');
    this.ctx = cv.getContext('2d'); this.paper = document.createElement('canvas'); row.append(cv, grip); this.touch(grip);
  }
  at(e) { const R = this.box.getBoundingClientRect(), h = this.home || [0, 0]; return [e.clientX - R.left - h[0], e.clientY - R.top - h[1]]; }
  lie() { return [0, 0]; }                             // it always lies in the middle of its own picture: the picture moves with it
  break(i, p) { super.break(i, [p[0] - this.shift[0][0], p[1] - this.shift[0][1]]); }
  lay() {
    const [fx, fy, size, sides, seed] = this.spec, d = this.d = density(2), r = this.r = size * clamp(innerWidth / 1612, 0.44, 1.7), far = Math.ceil(r * 1.2), w = Math.ceil(r * 3.3);
    this.s = E.open({ ...LOOK, w, h: w, d, pad: 10, mapScale: clamp(150 / r, 0.8, 2), coarse: 1.6, slant: 0.1, liveBox: [0, 0, w, w] }); this.cv.width = this.s.W; this.cv.height = this.s.H; this.paper.width = this.s.W; this.paper.height = this.s.H;
    const R = this.box.getBoundingClientRect(); this.home = [R.width * fx - far, R.height * fy - far]; this.gems = [gem(far, far, r, sides, seed)]; this.hits = [null]; this.place();
    this.grip.style.clipPath = `polygon(${this.gems[0].poly.map(p => p.map(v => v.toFixed(1) + 'px').join(' ')).join(',')})`;
  }
  keep(i, [x, y]) { const R = this.box.getBoundingClientRect(), m = this.r * 1.2; return [clamp(x, -this.home[0] - m * 0.5, R.width - this.home[0] - m * 1.5), clamp(y, -this.home[1] - m * 0.5, R.height - this.home[1] - m * 1.5)]; }
  place() {                                            // puts it where it lies, exactly on the pixels of the screen, and collects what is under it
    const R = this.box.getBoundingClientRect(), d = this.d, w = this.s.w, snap = (v, o) => Math.round((v + o) * d) / d - o, x = snap(this.home[0] + this.shift[0][0], R.left), y = snap(this.home[1] + this.shift[0][1], R.top);
    for (const el of [this.cv, this.grip]) el.style.cssText += `;left:${x}px;top:${y}px;width:${w}px;height:${w}px`;
    this.spot = [x, y]; this.base = words(this.box, { x: R.left + x, y: R.top + y, w, h: w, d }); this.times = null;
    this.under = [...this.box.querySelectorAll('.work img, .work video')].filter(m => { const b = m.getBoundingClientRect(); return b.right > R.left + x && b.left < R.left + x + w && b.bottom > R.top + y && b.top < R.top + y + w; });
  }
  collect() {
    const key = this.under.map(m => m.tagName === 'VIDEO' ? (m.readyState >= 2 ? m.currentTime : -1) : m.complete && m.naturalWidth ? 1 : 0).join(); if (key === this.times) return false; this.times = key;
    const x = this.paper.getContext('2d'), R = this.box.getBoundingClientRect(), d = this.d; x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this.base, 0, 0); x.setTransform(d, 0, 0, d, -(R.left + this.spot[0]) * d, -(R.top + this.spot[1]) * d);
    for (const m of this.under) {
      const b = m.getBoundingClientRect(), film = m.tagName === 'VIDEO', src = film && m.readyState < 2 ? this.poster(m) : m, mw = src && (src.videoWidth || src.naturalWidth), mh = src && (src.videoHeight || src.naturalHeight); if (!mw) { x.fillStyle = '#efefef'; x.fillRect(b.left, b.top, b.width, b.height); continue; }
      const k = Math.max(b.width / mw, b.height / mh), sw = b.width / k, sh = b.height / k; x.drawImage(src, (mw - sw) / 2, (mh - sh) / 2, sw, sh, b.left, b.top, b.width, b.height);
    }
    return true;
  }
  poster(m) { if (!m.firstPicture) { m.firstPicture = new Image(); m.firstPicture.onload = () => { this.times = null; wake(this); }; m.firstPicture.src = m.poster; } return m.firstPicture.complete ? m.firstPicture : null; }
  step(t) {
    if (!this.seen || document.hidden) return false;
    if (!this.s) { if (!E || off) return false; if (!E.ready) return true; this.lay(); }
    if (this.drag && this.drag.far) this.place();
    const s = this.s, busy = this.now(t), moving = this.follow() || busy[1], fresh = this.collect(); if (fresh) E.film(s, this.paper);
    if (moving || fresh || s.n < 64) { E.frame(s, busy[0], this.sun, [s.w / 2 + this.gaze[0], s.h / 2 + this.gaze[1], 4200], moving); E.show(s, this.ctx); }
    if (!this.on && s.n >= 6) { this.on = true; this.cv.classList.add('lit'); }
    return true;
  }
}

// ---- touching things
const pick = e => e.target.closest && e.target.closest('.plate:not([aria-current])');
let held = null, pressed = null, pressedAt = 0;        // a mouse breaks a button as it goes down, a finger when it lifts, so scrolling never breaks anything
document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const el = pick(e); if (held && held !== el) { plate(held).free(); held = null; } if (el) { held = el; plate(el).hold(e); } });
document.addEventListener('pointermove', e => { if (held && e.pointerType !== 'touch') plate(held).hold(e); }, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { if (held) { plate(held).free(); held = null; } });
document.addEventListener('pointerdown', e => { const el = e.pointerType === 'mouse' && e.button === 0 && pick(e); if (el && plate(el).break(e)) { pressed = el; pressedAt = performance.now(); } });
document.addEventListener('click', e => {
  const el = pick(e); if (!el) return;
  const since = pressed === el ? performance.now() - pressedAt : 1e9, broke = since < 1500 || plate(el).break(e), link = el.closest('a[href]'); pressed = null;
  if (!link || !broke || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || link.target === '_blank') return;
  const to = new URL(link.href, location.href); if (!/^https?:$/.test(to.protocol)) return;        // mail links open at once
  e.preventDefault();
  const room = to.pathname === location.pathname && to.hash && document.getElementById(to.hash.slice(1));
  setTimeout(() => { if (room) { history.pushState(null, '', to.hash); room.scrollIntoView({ behavior: 'smooth' }); } else location.href = link.href; }, Math.max(60, CRYSTAL.openAfter * 1000 - (since < 1500 ? since : 0)));
});
addEventListener('pageshow', e => { if (e.persisted) for (const a of [...alive]) if (a instanceof Plate) { a.end(); alive.delete(a); waiting.add(a.el); wake(polisher); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) loose.forEach(wake); });
addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const u = e.clientX / innerWidth * 2 - 1, v = e.clientY / innerHeight * 2 - 1; lamp.goal = norm([-0.55 + 0.42 * u, -0.62 + 0.3 * v, 0.85]); lamp.look = [u * 420, v * 260]; for (const l of loose) if (l.seen) wake(l); }, { passive: true });

// ---- start. For the gallery: crystal.break(work, event, picture) breaks the glass over a work and answers false where that is not possible
window.crystal = { get ready() { return ready(); }, loose, break: (el, e, picture) => { if (!ready()) return false; new Pane(el, e, picture); return true; }, look: el => { if (ready()) nearby.observe(el); }, PLATE, CRYSTAL, Engine, cut, crack, bar, gem, rect, dice, SUN, LOOK };
if (!off) {
  const start = () => {
    if (!engine()) return;
    document.querySelectorAll('.opening').forEach(b => new Table(b)); document.querySelectorAll('[data-weight]').forEach(b => new Weight(b));
    let wide = innerWidth, later; addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; loose.forEach(l => l.end()); clearTimeout(later); later = setTimeout(() => loose.forEach(wake), 200); for (const p of plates.values()) { p.end(); alive.delete(p); nearby.unobserve(p.el); nearby.observe(p.el); } });
    const warm = () => {                               // one tiny plate nobody sees, so the first touch never has to wait
      if (!E || off) return; if (!E.ready) { setTimeout(warm, 60); return; }
      try { const s = E.open({ ...LOOK, w: 40, h: 30, d: 1, mapScale: 1 }); for (let i = 0; i < 2; i++) E.frame(s, [bar(8, 8, 24, 14, 0.2)], SUN, [20, 15, 6000], false); E.show(s, null); E.close(s); document.querySelectorAll('.plate:not([aria-current])').forEach(el => nearby.observe(el)); } catch (err) { console.warn('Crystal is off:', err.message); drop(); }
    };
    setTimeout(warm, 60);
  };
  const fonts = document.fonts ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]) : Promise.resolve();
  if (document.querySelector('.opening')) fonts.then(start); else addEventListener('load', () => setTimeout(start, 900));
}
})();

window.gpuTest3 = async () => {
  const { Engine, cut, crack, bar, gem, rect, dice, SUN, LOOK, PLATE } = window.crystal, out = {}, t0 = performance.now(), E = Engine(document.createElement('canvas')), gl = E.gl;
  while (!E.ready && performance.now() - t0 < 9000) await new Promise(r => setTimeout(r, 5)); out.ready = Math.round(performance.now() - t0);
  const px = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }, md = v => +v.slice().sort((p, q) => p - q)[v.length >> 1].toFixed(1);
  const run = (name, o, stones, eye, film) => {
    const pg = document.createElement('canvas'); pg.width = Math.round(o.w * o.d); pg.height = Math.round(o.h * o.d); const x = pg.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 9e3, 9e3); x.fillStyle = '#000'; x.font = `400 ${o.h * .6 * o.d}px Arial`; x.fillText('portfolio', 20, o.h * .7 * o.d);
    const t = performance.now(), s = E.open(o); E.page(s, pg); if (o.liveBox) E.film(s, pg); sync(); const open = +(performance.now() - t).toFixed(1);
    const times = (n, moving, f) => { const a = []; for (let i = 0; i < n; i++) { const t = performance.now(); if (f) E.film(s, pg); E.frame(s, stones, SUN, eye, moving); E.show(s, null); sync(); a.push(performance.now() - t); } return a; };
    const a = times(1, true), b = times(11, true), c = times(50, false), d = times(11, false, film); out[name] = { open, first: md(a), moving: md(b), still: md(c.slice(0, 20)), lightDone: md(d) }; E.close(s);
  };
  const g = [gem(977, 224, 172, 8, 11), gem(1259, 324, 76, 7, 23)], T = { ...LOOK, w: 1612, h: 500, pad: 40, mapScale: 1, coarse: 1.6, slant: .28, liveBox: [860, 130, 154, 168] };
  for (const d of [1, 1.5]) run('opening@' + d, { ...T, d }, g, [806, 250, 4200], true);
  run('openingBroken@1.5', { ...T, d: 1.5 }, [...crack(g[0], 1000, 210, 215, dice(5), { all: true, bevel: 2.4, gap: 2, slant: .1, lean: .035 }).map(p => p.settle(1)), g[1]], [806, 250, 4200], true);
  run('tab@1.5', { ...PLATE, w: 170, h: 92, d: 1.5, mapScale: 2.4, coarse: 1.5 }, [bar(24, 24, 122, 44, .65)], [85, 46, 6000]);
  run('tabBroken@1.5', { ...PLATE, w: 170, h: 92, d: 1.5, mapScale: 2.4, coarse: 1.5 }, crack(bar(24, 24, 122, 44, .65), 90, 40, 73, dice(5), { all: true, bevel: 1.6, gap: .7, slant: .16, lean: .05 }).map(p => p.settle(1)), [85, 46, 6000]);
  run('big@1.5', { ...PLATE, w: 266, h: 148, d: 1.5, mapScale: 2.4, coarse: 1.5 }, crack(bar(38, 38, 190, 72, 1.06, 'large'), 130, 60, 116, dice(5), { all: true, bevel: 2.5, gap: 1.1, slant: .16, lean: .05 }).map(p => p.settle(1)), [133, 74, 6000]);
  run('weight@1.5', { ...LOOK, w: 555, h: 555, d: 1.5, pad: 10, mapScale: 1, coarse: 1.6, slant: .1, liveBox: [0, 0, 555, 555] }, [gem(202, 202, 168, 8, 3)], [277, 277, 4200], true);
  const P = crack(cut(rect(-40, -40, 980, 980), { high: 18 }), 450, 450, 300, dice(5), { all: false, bevel: 7, gap: 1, slant: .17, lean: .06 }).map(p => p.settle(1)); out.pieces = P.length;
  run('work@1.5', { ...LOOK, w: 900, h: 900, d: 1.5, pad: 0, mapScale: 1, drops: 1.6, coarse: 1.9, ambient: .62 }, P, [450, 450, 6000]);
  run('work small@1.5', { ...LOOK, w: 560, h: 560, d: 1.5, pad: 0, mapScale: 1, drops: 1.6, coarse: 1.9, ambient: .62 }, crack(cut(rect(-40, -40, 640, 640), { high: 14 }), 280, 280, 190, dice(5), { all: false, bevel: 5, gap: 1, slant: .17, lean: .06 }).map(p => p.settle(1)), [280, 280, 6000]);
  out.err = gl.getError(); return out;
};
