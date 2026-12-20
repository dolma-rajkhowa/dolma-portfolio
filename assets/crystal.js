/* crystal.js
   Real cut crystal on white paper, for the portfolio and résumé of Dolma Rajkhowa (Vodra).

   It is a small ray tracer: light is followed through every stone, bent on the way in, bounced around inside,
   split into its colours and thrown onto the page. Three things are made of it:
     the tabs and buttons, the big word at the top of a page, and the glass that cracks in front of a work.
   Everything breaks with the crack of the "hello" patch: 10 rays and 10 web shards.
   The big word is woven from the living tiles of hello (letters/tiles.mp4) and gets the same look as hello.

   You never need to edit this file. The numbers you may want to play with are right here: */
const CRYSTAL = {
  bend: 1.6,            // how strongly the crystal bends light. window glass 1.5, crystal 1.6, diamond 2.4
  fire: 0.14,           // how far it splits the colours. 0 = none
  shadow: 0.52,         // how dark the shadows on the paper are. 0 = none, 1 = black
  openAfter: 0.62,      // seconds between a click and the next page, so the break can be seen
  healAfter: 1.5,       // seconds until a crystal that stays on the page is whole again
  openingCrack: true,   // the big word at the top cracks once by itself when its page opens, like hello. false = only when someone touches it
};

(() => {
'use strict';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const MAXP = 96;                       // most flat faces one stone can have
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
// ---------------------------------------------------------------- shaders
// units are CSS pixels: x right, y down, z towards the eye. The paper is z = 0.
const FULL = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// the studio the stones are photographed in: a white tent, black flags, a few windows. The camera itself is dark.
const STUDIO = `#version 300 es
precision highp float; uniform vec2 uRes; uniform float uEyeDark, uEnds; out vec4 o;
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
  if (uEnds > 0.5){                                    // for the two long crystals: a black card and a strip light straight to the left and to the right, or their ends stay grey
    float a = abs(az) < 1.5708 ? az : az - sign(az) * 3.14159265, low = 1.0 - smoothstep(0.98, 1.06, el);
    c = mix(c, 0.01, low * box(vec2(a, 0.0), vec2(0.10, 0.0), vec2(0.07, 1.0), 0.010)) + 3.2 * low * box(vec2(a, 0.0), vec2(-0.05, 0.0), vec2(0.05, 1.0), 0.010);
  }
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
const stoneShader = lens => `#version 300 es
${COMMON}${PAPER}
uniform vec2 uRes, uJitter; uniform vec3 uEye; uniform float uGain; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o2;
${lens ? `vec3 best = vec3(0.0), from = vec3(0.0), to = vec3(0.0);` : `vec3 sumS = vec3(0.0), sumL = vec3(0.0);
void see(vec3 p, vec3 d, vec3 w){
  if (d.z < -0.0008){ vec3 live, c = paperAt(p.xy - d.xy * (max(p.z, 0.0) / d.z), live) * w; sumS += c; sumL += c * live; }
  else sumS += studio(d) * w;
}`}
void main(){
  vec2 px = uBox.xy + (vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) + uJitter) / uRes * uBox.zw;
  vec3 d = normalize(vec3((px - uEye.xy) / uEye.z, -1.0)), ro = vec3(px, 0.0) - d * (uTop / -d.z), n; float t;
  if (!enter(ro, d, t, n)) discard;
  vec3 hit = ro + d * t, ior = uBend + (waves() - 0.5) * uFire, e = 1.0 / ior; mat3 w = slices();
  float c0 = -dot(n, d); vec3 ci = vec3(c0), ct = sqrt(1.0 - e * e * (1.0 - ci * ci)), F = fresnel(ci, ct, vec3(1.0), ior);
  ${lens ? '' : 'sumS += studio(reflect(d, n)) * (w * F);'}
  vec3 k0 = e * ci - ct, px3 = vec3(hit.x), py3 = vec3(hit.y), pz3 = vec3(hit.z), dx = e * d.x + k0 * n.x, dy = e * d.y + k0 * n.y, dz = e * d.z + k0 * n.z, power = 1.0 - F, way = vec3(0.0);
  for (int b = 0; b < 5; b++){
    vec4 f = uP[leave(vec3(px3.y, py3.y, pz3.y), vec3(dx.y, dy.y, dz.y))];      // the middle colour finds the face, the others follow it there
    vec3 c1 = max(f.x * dx + f.y * dy + f.z * dz, 0.02), tt = max(f.w - (f.x * px3 + f.y * py3 + f.z * pz3), 0.0) / c1;
    px3 += dx * tt; py3 += dy * tt; pz3 += dz * tt; way += tt;
    vec3 kk = 1.0 - ior * ior * (1.0 - c1 * c1), pass = step(vec3(0.0001), kk), c2 = sqrt(max(kk, 0.0001)), fr = mix(vec3(1.0), fresnel(c1, c2, ior, vec3(1.0)), pass), m = c2 - ior * c1, out3 = power * (1.0 - fr);
    vec3 ox = ior * dx + m * f.x, oy = ior * dy + m * f.y, oz = ior * dz + m * f.z;
${lens ? `    vec3 down = out3 * step(oz, vec3(-0.0008)) * exp(-uAbsorb * way);
    if (dot(down, vec3(1.0)) > dot(best, vec3(1.0))){ vec3 z = max(pz3, 0.0) / min(oz, vec3(-0.0008)); best = down; from = px3 - ox * z; to = py3 - oy * z; }` : `    if (out3.x > 0.004) see(vec3(px3.x, py3.x, pz3.x), vec3(ox.x, oy.x, oz.x), w[0] * out3.x * exp(-uAbsorb * way.x));
    if (out3.y > 0.004) see(vec3(px3.y, py3.y, pz3.y), vec3(ox.y, oy.y, oz.y), w[1] * out3.y * exp(-uAbsorb * way.y));
    if (out3.z > 0.004) see(vec3(px3.z, py3.z, pz3.z), vec3(ox.z, oy.z, oz.z), w[2] * out3.z * exp(-uAbsorb * way.z));`}
    power *= fr;
    if (power.x + power.y + power.z < 0.04) break;
    dx -= 2.0 * c1 * f.x; dy -= 2.0 * c1 * f.y; dz -= 2.0 * c1 * f.z;
    ${lens ? '' : 'if (b == 4) sumS += (w * power) * 0.3;'}
  }
${lens ? `  // where the strongest light of this point comes from (how far from here, and how far apart red and blue are), and how much it is
  vec2 mid = vec2(from.y, to.y); vec3 none, c = vec3(paperAt(vec2(from.x, to.x), none).r, paperAt(mid, none).g, paperAt(vec2(from.z, to.z), none).b);
  o = vec4(mid - px, vec2(from.x - from.z, to.x - to.z) * 0.5); o2 = vec4(best * c * uGain, 1.0);` : `  o = vec4(sumS * uGain, 1.0); o2 = vec4(sumL * uGain, 1.0);`}
}`;
const SEE_STONE = stoneShader(false), LENS = stoneShader(true);

// the light on the paper: first the shadow of every stone, then the light that came through it, drop by drop
const SHADE_V = `#version 300 es
precision highp float; in vec2 aPos; uniform vec4 uMapBox; void main(){ gl_Position = vec4((aPos - uMapBox.xy) / uMapBox.zw * 2.0 - 1.0, 0.0, 1.0); }`;
const SHADE_F = `#version 300 es
precision highp float; uniform vec3 uC; out vec4 o; void main(){ o = vec4(uC, 1.0); }`;
const DROP_V = `#version 300 es
${COMMON}
uniform int uCols; uniform vec4 uFrom; uniform vec3 uSun; uniform vec2 uShift; uniform float uPoint, uEnergy; out vec3 vC;
void main(){
  int k = gl_VertexID % 3, c = gl_VertexID / 3;
  vec2 land = uFrom.xy + (vec2(float(c % uCols), float(c / uCols)) + uShift) * uFrom.zw;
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

// the living word. 1. her tiles, laid side by side into new letters: 16 points each, two of them the dark line between
const WEAVE = `#version 300 es
precision highp float; precision highp int; uniform sampler2D uTiles, uMap, uMask; uniform vec2 uRes; out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), cell = p / 16, at = p - cell * 16, m = ivec2(texelFetch(uMap, cell, 0).rg * 255.0 + 0.5);
  if ((m.y & 1) > 0) at.x = 15 - at.x;
  if ((m.y & 2) > 0) at.y = 15 - at.y;
  at += ivec2(m.x & 7, m.x >> 3) * 16;
  float y = texelFetch(uTiles, at, 0).r, cb = texelFetch(uTiles, at + ivec2(0, 64), 0).r - 0.501961, cr = texelFetch(uTiles, at + ivec2(0, 128), 0).r - 0.501961, r = y + 1.5748 * cr, b = y + 1.8556 * cb, ink = 0.0, all = 0.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++){ float w = exp(-0.36 * float(i * i + j * j)); ink += w * (1.0 - textureLod(uMask, (gl_FragCoord.xy + vec2(i, j)) / uRes, 0.0).r); all += w; }
  o = vec4(clamp(vec3(r, (y - 0.2126 * r - 0.0722 * b) / 0.7152, b), 0.0, 1.0) * ink / all, 1.0);
}`;
// 2. the look of hello, with the numbers of hello-look.js: Level, then a blue Edge with Chroma Difference, then Dodge over the dark page
const LEVEL = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uRes; uniform vec4 uLevel; uniform float uInvert; out vec4 o;       // saturation, contrast, brightness, gamma
void main(){
  vec3 c = textureLod(uTex, gl_FragCoord.xy / uRes, 0.0).rgb, w = vec3(0.299, 0.587, 0.114);
  c = (mix(vec3(dot(c, w)), c, uLevel.x) - 0.5) * uLevel.y + 0.5; c = pow(max(max(c, 0.0) * uLevel.z, 0.0001), vec3(1.0 / uLevel.w)); c = clamp(mix(c, 1.0 - c, uInvert), 0.0, 1.0); o = vec4(c, dot(c, w));
}`;
const LINE = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uRes, uStep; uniform vec3 uBlue; uniform float uStrength; out vec4 o;
float at(vec2 v, float x, float y){ return textureLod(uTex, v + vec2(x, y) * uStep, 0.0).a; }
void main(){
  vec2 v = gl_FragCoord.xy / uRes; vec4 c = textureLod(uTex, v, 0.0);
  float a = at(v, -1.0, -1.0), b = at(v, 0.0, -1.0), d = at(v, 1.0, -1.0), e = at(v, -1.0, 0.0), f = at(v, 1.0, 0.0), g = at(v, -1.0, 1.0), h = at(v, 0.0, 1.0), i = at(v, 1.0, 1.0);
  float gx = d + 2.0 * f + i - a - 2.0 * e - g, gy = g + 2.0 * h + i - a - 2.0 * b - d, k = clamp(sqrt(gx * gx + gy * gy) * uStrength, 0.0, 1.0);
  vec3 line = uBlue * k, t = mix(c.rgb, abs((line - dot(line, vec3(0.299, 0.587, 0.114))) - (c.rgb - c.a)) + 0.5, k);
  o = vec4(clamp(vec3(0.0196, 0.0196, 0.0314) / max(1.0 - t, 0.003), 0.0, 1.0), 1.0);
}`;
// while things move, the picture is worked out in halves, like the white and the black squares of a very fine chessboard (2 x 2 points each).
// The squares whose turn it is not are filled from the four squares around them. Twice as fast, and nobody sees it
const BOARD = `#version 300 es
precision highp float; precision highp int; layout(location = 0) out vec4 o; layout(location = 1) out vec4 o2; void main(){ ivec2 p = ivec2(gl_FragCoord.xy) >> 1; if (((p.x + p.y) & 1) == 0) discard; o = o2 = vec4(0.0); }`;
const COPY = `#version 300 es
precision highp float; precision highp int; uniform sampler2D uTex; uniform int uTurn; out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), b = p >> 1;
  if (uTurn >= 0 && ((b.x + b.y) & 1) != uTurn) o = 0.25 * (texelFetch(uTex, p + ivec2(2, 0), 0) + texelFetch(uTex, p - ivec2(2, 0), 0) + texelFetch(uTex, p + ivec2(0, 2), 0) + texelFetch(uTex, p - ivec2(0, 2), 0));
  else o = texelFetch(uTex, p, 0);
}`;
// onto the screen, as a layer above the page: the stones cover it, their shadow darkens it, the light they throw brightens it
const SHOW = `#version 300 es
precision highp float; uniform sampler2D uTex, uTex2, uFar, uPage, uLive, uLight; uniform vec2 uRes; uniform vec4 uBox, uMapBox, uLiveBox; uniform float uLod, uStill; out vec4 o;
vec3 screen(vec3 c){ return mix(12.92 * c, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 ink(vec2 q){ vec2 w = (q - uLiveBox.xy) / uLiveBox.zw; vec3 c = min(vec3(1.0), textureLod(uLive, w, 0.0).rgb * 1.03); return w.x < 0.0 || w.y < 0.0 || w.x > 1.0 || w.y > 1.0 ? vec3(0.0) : c * c * (c * 0.305306011 + 0.682171111) + c * 0.012522878 - 1.0; }
void main(){
  vec2 v = gl_FragCoord.xy / uRes, q = vec2(v.x, 1.0 - v.y), at = uBox.xy + q * uBox.zw; vec4 a = textureLod(uTex, v, 0.0); vec3 b = textureLod(uTex2, v, 0.0).rgb;
  if (uStill > 0.5){ vec4 f = textureLod(uFar, v, 0.0); b *= vec3(ink(at + f.xy + f.zw).r, ink(at + f.xy).g, ink(at + f.xy - f.zw).b); }      // nothing moves but the word: then the way of the light is known already
  float s = clamp(a.a, 0.0, 1.0); vec3 c = screen(clamp((a.rgb + b) / max(s, 1e-4), 0.0, 1.0)) * s;
  vec2 w = (at - uLiveBox.xy) / uLiveBox.zw; vec3 p = textureLod(uPage, q, uLod).rgb; bool word = w.x >= 0.0 && w.y >= 0.0 && w.x <= 1.0 && w.y <= 1.0; if (word) p *= textureLod(uLive, w, 0.0).rgb;
  vec3 l = pow(max(textureLod(uLight, (at - uMapBox.xy) / uMapBox.zw, 0.0).rgb, 0.0), vec3(1.0 / 2.2)); float m = min(1.0, min(l.r, min(l.g, l.b)));
  o = word ? vec4(c + (1.0 - s) * min(p * l, 1.0), 1.0) : vec4(c + (1.0 - s) * clamp(p * (l - m), vec3(0.0), 1.0 - p * m), s + (1.0 - s) * (1.0 - m));       // where no crystal covers the living word, it is painted here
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
  for (const s of sides) {                             // o.ends: how many degrees steeper the steps are at the far left and the far right
    const steeper = (q, i) => (q || []).map(([deg, up]) => [deg + (o.ends ? o.ends[i] * Math.abs(s.x) : 0), up]), crown = steeper(o.crown, 0), keel = steeper(o.keel, 1);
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
  const levels = [0]; let z = 0; for (const q of (o.keel || []).slice().reverse()) levels.push(z += q[1]); z = T; for (const q of (o.crown || []).slice().reverse()) levels.push(z -= q[1]); levels.push(T);
  return stone(poly, faces, top, T, c, levels);
}
function stone(poly, faces, top, T, c, levels) {
  const n = Math.min(MAXP, faces.length), data = new Float32Array(MAXP * 4);
  for (let i = 0; i < n; i++) data.set(faces[i], i * 4);
  // its outline at every height where the cut changes: the shadow follows them exactly
  const rings = levels.map(z => { let p = poly; for (let i = 2; i < n && p.length > 2; i++) { const f = faces[i]; if (Math.abs(f[0]) + Math.abs(f[1]) > 0.02) p = clip(p, f[0], f[1], f[3] - f[2] * z + 0.01); } return [z, p]; }).filter(r => r[1].length > 2);
  return { poly, data, n, top, T, c, levels, rings };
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
  want('studio', FULL, STUDIO); want('stone', STONE_V, SEE_STONE); want('lens', STONE_V, LENS); want('shade', SHADE_V, SHADE_F); want('drop', DROP_V, DROP_F); want('weave', FULL, WEAVE); want('level', FULL, LEVEL); want('line', FULL, LINE); want('copy', FULL, COPY); want('board', FULL, BOARD); want('show', FULL, SHOW);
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
  const target = (w, h, n, c, plain) => {
    const t = { w, h, tex: [], fb: gl.createFramebuffer() }; for (let i = 0; i < n; i++) t.tex.push(texture(w, h, !plain));
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); t.tex.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0)); gl.drawBuffers(t.tex.map((x, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.clearColor(c, c, c, c); gl.clear(gl.COLOR_BUFFER_BIT); return t;
  };
  const drop = t => { if (!t) return; t.tex.forEach(x => gl.deleteTexture(x)); if (t.board) gl.deleteRenderbuffer(t.board); gl.deleteFramebuffer(t.fb); };
  const halves = t => {                                  // writes the chessboard into the stencil of a target
    t.board = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, t.board); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, t.w, t.h); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, t.board);
    gl.viewport(0, 0, t.w, t.h); gl.stencilMask(255); gl.clearStencil(0); gl.clear(gl.STENCIL_BUFFER_BIT); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.colorMask(false, false, false, false);
    bare(); use('board'); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.colorMask(true, true, true, true); gl.stencilMask(0); gl.disable(gl.STENCIL_TEST);
  };
  const buffer = gl.createBuffer(); gl.bindVertexArray(gl.createVertexArray()); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const shape = (q, pts, mode) => { gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts.flat()), gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(q.pos); gl.vertexAttribPointer(q.pos, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(mode, 0, pts.length); };
  const bare = () => { for (let i = 0; i < 2; i++) gl.disableVertexAttribArray(i); };
  let studio = null, studio2 = null, white = null, black = null, failed = false;

  const self = {
    gl, canvas, get ready() { return !failed && !gl.isContextLost() && built(); },
    prepare(eyeDark) {
      if (studio) return;
      const light = ends => { const t = target(512, 512, 1, 0), q = use('studio'); gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.viewport(0, 0, 512, 512); set(q, { uRes: [512, 512], uEyeDark: eyeDark === undefined ? 1 : eyeDark, uEnds: ends }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.deleteFramebuffer(t.fb); return t.tex[0]; };
      studio = light(0); studio2 = light(1);
      [white, black] = [255, 0].map(v => { const x = texture(1, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([v, v, v, 255])); return x; });
    },
    // a piece of paper to look at: w, h in CSS pixels, d = how many real pixels per CSS pixel, pad = how far the light is followed past its edges
    open(o) {
      self.prepare();
      const s = { ...o, W: Math.max(1, Math.round(o.w * o.d)), H: Math.max(1, Math.round(o.h * o.d)), map: [-o.pad, -o.pad, o.w + 2 * o.pad, o.h + 2 * o.pad], n: 0, ln: 0, page: null, live: null, liveBox: o.liveBox || [0, 0, 1e-6, 1e-6] };
      const k = Math.min(o.mapScale, Math.sqrt(1.2e6 / (s.map[2] * s.map[3]))); s.k = k; s.mw = Math.ceil(s.map[2] * k); s.mh = Math.ceil(s.map[3] * k);
      const many = o.liveBox ? 2 : 1; s.two = many === 2;
      s.one = target(s.W, s.H, 2, 0); s.sum = target(s.W, s.H, 1, 0); if (s.two) { s.sum2 = target(s.W, s.H, 1, 0); halves(s.one); } s.light = target(s.mw, s.mh, 1, 1); s.lightNow = target(s.mw, s.mh, 1, 1);
      return s;
    },
    page(s, source) { if (!s.page) s.page = texture(1, 1, false, gl.LINEAR_MIPMAP_LINEAR); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.page); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D); s.lod = Math.max(0, Math.log2(source.width / s.W) - 1); s.n = 0; },
    // the living word. w: { mask: the letters, map: which tile lies where, cols, rows, W, H: its size, look: the numbers of hello-look.js }, film: the tiles of this moment
    word(s, w, film) {
      const fill = (t, source) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); };
      const pass = (name, to, vals) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.w, to.h); set(use(name), { uRes: [to.w, to.h], ...vals }); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      if (!s.word) {
        const k = s.word = { tiles: texture(1, 1), mask: texture(1, 1), map: texture(w.cols, w.rows), woven: target(w.cols * 16, w.rows * 16, 1, 0, true), level: target(w.W, w.H, 1, 0, true), done: target(w.W, w.H, 1, 1, true) };
        gl.bindTexture(gl.TEXTURE_2D, k.map); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w.cols, w.rows, gl.RGBA, gl.UNSIGNED_BYTE, w.map); fill(k.mask, w.mask); s.live = k.done.tex[0];
      }
      const k = s.word, l = w.look, [tw, th] = [w.cols * 16, w.rows * 16]; fill(k.tiles, film); gl.disable(gl.BLEND); bare();
      pass('weave', k.woven, { uTiles: k.tiles, uMap: k.map, uMask: k.mask }); pass('level', k.level, { uTex: k.woven.tex[0], uLevel: l.level, uInvert: l.invert });
      pass('line', k.done, { uTex: k.level.tex[0], uStep: [l.step / tw, l.step / th], uBlue: l.blue, uStrength: l.strength });
    },
    close(s) { for (const t of [s.one, s.sum, s.sum2, s.light, s.lightNow]) drop(t); if (s.page) gl.deleteTexture(s.page); if (s.word) { for (const t of ['woven', 'level', 'done']) drop(s.word[t]); for (const t of ['tiles', 'mask', 'map']) gl.deleteTexture(s.word[t]); } },

    // all stones, seen from above
    draw(s, name, stones, more, turn = -1) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.one.fb); gl.viewport(0, 0, s.W, s.H); this.only(s); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (turn >= 0) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, turn, 255); }
      const q = use(name); set(q, { uBend: CRYSTAL.bend, uFire: CRYSTAL.fire, uAbsorb: s.absorb || [0.0007, 0.0006, 0.0004], uBox: [0, 0, s.w, s.h], uMapBox: s.map, uPage: s.page || white, uLight: s.light.tex[0], uLive: s.live || white, uLiveBox: s.live ? s.liveBox : [0, 0, 1e-6, 1e-6], uStudio: s.ends ? studio2 : studio, uLod: s.lod || 0, uRes: [s.W, s.H], uGain: s.gain || 1, ...more });
      for (const z of stones) {
        const grow = 2 + z.top * (s.slant || 0.02) * 1.6, out = z.poly.map(p => { const l = Math.hypot(p[0] - z.c[0], p[1] - z.c[1]) || 1; return [p[0] + (p[0] - z.c[0]) / l * grow, p[1] + (p[1] - z.c[1]) / l * grow]; });
        set(q, { uP: z.data, uN: z.n, uTop: z.top + 2 }); if (!z.core) { shape(q, out, gl.TRIANGLE_FAN); continue; }
        const [x0, y0, x1, y1] = z.core;
        for (const t of z.strips) { set(q, { uP: t.data, uN: t.n }); const p = clip(clip(out, 1, 0, t.b), -1, 0, -t.a); for (const part of t.a >= x0 && t.b <= x1 ? [clip(p, 0, 1, y0), clip(p, 0, -1, -y1)] : [p]) if (part.length > 2) shape(q, part, gl.TRIANGLE_FAN); }
        set(q, { uN: 2 }); shape(q, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], gl.TRIANGLE_FAN);       // the clear middle only needs its top and its floor
      }
      bare(); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
    },
    only(s) { if (s.part) { const [x, y, w, h] = s.part, d = s.d; gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(x * d), Math.floor(s.H - (y + h) * d), Math.ceil(w * d), Math.ceil(h * d)); } },      // the part of the picture where crystal can be
    // once everything lies still, the way of the light through the crystal is written down. From then on only the word has to be drawn anew
    rest(s, stones, eye) { if (!s.still) { this.draw(s, 'lens', stones, { uEye: eye, uJitter: [0, 0], uWave: 0.5 }); s.still = true; } },

    // one more sample of the picture. moving: the stones, the light or the eye changed since the last one
    frame(s, stones, sun, eye, moving) {
      if (moving) { s.n = Math.min(s.n, 1); s.ln = Math.min(s.ln, 2); }
      const [a, b, wave, turn, r] = SEQ[(s.i = (s.i || 0) + 1) % 64], L = { uBend: CRYSTAL.bend, uFire: CRYSTAL.fire, uAbsorb: s.absorb || [0.0007, 0.0006, 0.0004], uWave: wave, uBox: [0, 0, s.w, s.h], uMapBox: s.map };
      const turns = moving && s.one.board && s.n > 0 ? s.i % 2 : -1, accumulate = (into, tex, w, h, n, part) => { gl.bindFramebuffer(gl.FRAMEBUFFER, into.fb); gl.viewport(0, 0, w, h); if (part) this.only(s); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, n); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); set(use('copy'), { uTex: tex, uTurn: part ? turns : -1 }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); };
      if (s.ln < 48 && !(s.i % 2 && (moving ? s.ln > 1 && s.word : s.slow))) {
        const soft = s.soft === undefined ? 0.05 : s.soft, rad = soft * Math.sqrt(r), sn = norm([sun[0] + Math.cos(turn * 6.283) * rad, sun[1] + Math.sin(turn * 6.283) * rad, sun[2]]), off = z => [-sn[0] / sn[2] * z, -sn[1] / sn[2] * z], amb = s.ambient === undefined ? 1 - CRYSTAL.shadow : s.ambient;
        gl.bindFramebuffer(gl.FRAMEBUFFER, s.lightNow.fb); gl.viewport(0, 0, s.mw, s.mh); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        let q = use('shade'); set(q, { uMapBox: s.map, uC: [amb, amb, amb] });
        for (const z of stones) shape(q, hull(z.rings.flatMap(([h, ring]) => { const o = off(h); return ring.map(p => [p[0] + o[0], p[1] + o[1]]); })), gl.TRIANGLE_FAN);
        bare(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); q = use('drop');
        // larger drops while things move or lie in pieces, so it never stutters
        const flat = [], drops = (s.drops || 1.6) * (moving ? s.coarse || 1 : 1) * (stones.length > 12 ? s.crumbs || 1 : 1), step = drops / s.k; set(q, { ...L, uSun: sn, uShift: [a, b], uPoint: 2 * drops, uEnergy: 1 - amb });
        for (const z of stones) {
          const o = off(z.top); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of z.poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
          x0 += Math.min(0, o[0]) - 2; y0 += Math.min(0, o[1]) - 2; x1 += Math.max(0, o[0]) + 2; y1 += Math.max(0, o[1]) + 2;
          const fall = (ax, ay, bx, by) => {               // rain on this part of it
            if (bx <= ax || by <= ay) return; const cols = Math.max(1, Math.round((bx - ax) / step)), rows = Math.max(1, Math.round((by - ay) / step));
            set(q, { uCols: cols, uFrom: [ax, ay, (bx - ax) / cols, (by - ay) / rows], uEnergy: (1 - amb) * (bx - ax) / cols * (by - ay) / rows / (step * step) }); gl.drawArrays(gl.POINTS, 0, cols * rows * 3);
          };
          set(q, { uP: z.data, uN: z.n, uTop: z.top + 2 }); if (!z.core) { fall(x0, y0, x1, y1); continue; }
          // through the clear middle the light is even: that is one flat shape. Its edge wanders a little with every sample, so nobody can see where it ends
          const t = off(z.T), go = z.T / Math.sqrt(CRYSTAL.bend ** 2 - 1 + sn[2] ** 2), [gx, gy] = [-sn[0] * go, -sn[1] * go], [x2, y2, x3, y3] = z.core;
          const c = [x2 - Math.min(0, gx) + a * 20, y2 - Math.min(0, gy) + b * 20, x3 - Math.max(0, gx) - wave * 20, y3 - Math.max(0, gy) - r * 20], [hx0, hy0, hx1, hy1] = [c[0] + t[0], c[1] + t[1], c[2] + t[0], c[3] + t[1]]; flat.push([z, c, sn]);
          for (const k of z.strips) {
            const l = Math.max(k.a, x0), m = Math.min(k.b, x1); set(q, { uP: k.data, uN: k.n });
            fall(l, y0, Math.min(m, hx0), y1); fall(Math.max(l, hx1), y0, m, y1); fall(Math.max(l, hx0), y0, Math.min(m, hx1), hy0); fall(Math.max(l, hx0), hy1, Math.min(m, hx1), y1);
          }
        }
        if (flat.length) {
          const q2 = use('shade'), hat = (w, c) => Math.max(0, 1 - 3 * Math.abs(w - c)), raw = [0, 1, 2].map(k => [1 / 6, 3 / 6, 5 / 6].map(c => hat((k + wave) / 3, c))), all = [0, 1, 2].map(c => raw[0][c] + raw[1][c] + raw[2][c]), ab = L.uAbsorb;
          for (const [z, c, sn] of flat) for (let k = 0; k < 3; k++) {
            const n = CRYSTAL.bend + ((k + wave) / 3 - 0.5) * CRYSTAL.fire, ci = sn[2], ct = Math.sqrt(1 - (1 - ci * ci) / (n * n)), F = ((ci - n * ct) / (ci + n * ct)) ** 2 / 2 + ((ct - n * ci) / (ct + n * ci)) ** 2 / 2, go = z.T / (n * ct), way = z.T / ct, e = (1 - amb) * (1 - F) * (1 - F);
            set(q2, { uMapBox: s.map, uC: raw[k].map((v, i) => v / all[i] * e * Math.exp(-ab[i] * way)) });
            shape(q2, [[c[0], c[1]], [c[2], c[1]], [c[2], c[3]], [c[0], c[3]]].map(p => [p[0] - sn[0] * go, p[1] - sn[1] * go]), gl.TRIANGLE_FAN);
          }
          bare();
        }
        gl.disable(gl.BLEND); s.ln++; accumulate(s.light, s.lightNow.tex[0], s.mw, s.mh, Math.max(1 / s.ln, moving ? 0.34 : 0.02));
      }
      this.draw(s, 'stone', stones, { ...L, uEye: eye, uJitter: moving && s.n < 2 ? [0, 0] : [a - 0.5, b - 0.5] }, turns); s.still = false;
      s.n++;
      accumulate(s.sum, s.one.tex[0], s.W, s.H, Math.max(1 / s.n, moving ? (turns < 0 ? 0.5 : 0.7) : 0.016), true); if (s.two) accumulate(s.sum2, s.one.tex[1], s.W, s.H, s.n < 3 ? 1 / s.n : 0.5, true);
    },
    show(s, ctx) {
      if (canvas.width < s.W || canvas.height < s.H) { canvas.width = Math.max(canvas.width, s.W); canvas.height = Math.max(canvas.height, s.H); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, s.W, s.H);
      set(use('show'), { uTex: s.sum.tex[0], uTex2: s.still ? s.one.tex[1] : s.two ? s.sum2.tex[0] : black, uFar: s.still ? s.one.tex[0] : black, uStill: s.still ? 1 : 0, uPage: s.page || white, uLive: s.live || white, uLiveBox: s.live ? s.liveBox : [0, 0, 1e-6, 1e-6], uLight: s.light.tex[0], uRes: [s.W, s.H], uBox: [0, 0, s.w, s.h], uMapBox: s.map, uLod: s.lod || 0 }); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (ctx) { ctx.clearRect(0, 0, s.W, s.H); ctx.drawImage(canvas, 0, canvas.height - s.H, s.W, s.H, 0, 0, s.W, s.H); }
    },
  };
  return self;
}
// ---------------------------------------------------------------- the crystals on the page
const SUN = norm([-0.55, -0.62, 0.85]);                // the lamp: above, a little to the left
const LOOK = { pad: 10, soft: 0.05, ambient: 1 - CRYSTAL.shadow, slant: 0.02 };
const spring = t => t <= 0 ? 0 : 1 - Math.exp(-15 * t) * Math.cos(24 * t);
const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
let thrift = 1;                                         // gets smaller on a computer or phone that cannot keep up
const density = most => Math.min(most, Math.max(1, window.devicePixelRatio || 1));

let E = null, off = calm, tries = 0;                   // off: no crystal here. Then the pictures in the stylesheet do the work alone
function engine() {
  if (E || off) return E;
  try { E = Engine(document.createElement('canvas')); } catch (err) { E = null; }
  if (!E) { off = true; return null; }
  E.canvas.addEventListener('webglcontextlost', () => { drop(); if (++tries < 3) setTimeout(() => { off = false; engine(); slabs.forEach(wake); }, 1500); });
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
    if (!n.data.trim()) continue;
    const s = getComputedStyle(n.parentNode), F = parseFloat(s.fontSize); x.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; x.fillStyle = s.color;
    const up = x.measureText('x').fontBoundingBoxAscent || F * 0.9;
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
      else { stones = b.parts.map(p => p.settle(spring(age - p.far / b.size * 0.12) * (1 - back))); if (age < 0.8 || back > 0) { moving = true; more = this.k > 0.9 ? 1 : 2; } }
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
  if (slabs.some(b => b.hit)) return true;              // the big word is breaking: the tabs wait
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

// ---- 3. the big word at the top of a page: alive like hello, under one long crystal. It is cut like the buttons, and it breaks like them
// The word is measured in letters 300 high, so it looks the same on every screen. Her 32 tiles are in letters/tiles.mp4
const TILE = { size: 16, letter: 265 };
const look = () => { const t = typeof P !== 'undefined' && P.txt ? P.txt : { sat: 2.5, contrast: 3, bright: 1.74, gamma: 0.2, invert: 1, edgeStr: 0.7, edgeStep: 1, edgeCol: '#0040ff' }; return { level: [t.sat, t.contrast, t.bright, Math.max(0.05, t.gamma)], invert: t.invert, strength: t.edgeOn === false ? 0 : t.edgeStr, step: 0.6 * t.edgeStep, blue: [1, 3, 5].map(i => parseInt(t.edgeCol.substr(i, 2), 16) / 255) }; };
// which tile lies where: any of the 32, turned any way, but never the same one twice next to each other
function lay(cols, rows) {
  const map = new Uint8Array(cols * rows * 4), R = dice(11);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = (r * cols + c) * 4, near = [[-1, 0], [-2, 0], [-1, -1], [0, -1], [1, -1], [0, -2]].map(([x, y]) => c + x >= 0 && c + x < cols && r + y >= 0 ? map[((r + y) * cols + c + x) * 4] : -1); let n; do n = R() * 32 | 0; while (near.includes(n));
    map[i] = n; map[i + 1] = R() * 4 | 0; map[i + 3] = 255;
  }
  return map;
}
// the biggest upright rectangle inside a shape that stays that far away from its sides: there the crystal is perfectly clear
function clearing(poly, rim) {
  let p = poly; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; p = clip(p, nx, ny, nx * a[0] + ny * a[1] - rim); });
  if (p.length < 3) return null;
  const xs = p.map(q => q[0]), x0 = Math.min(...xs), x1 = Math.max(...xs), N = 40, at = Array.from({ length: N + 1 }, (_, i) => { const x = x0 + (x1 - x0) * clamp(i / N, 0.001, 0.999), y = []; p.forEach((a, j) => { const b = p[(j + 1) % p.length]; if ((a[0] - x) * (b[0] - x) < 0) y.push(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); }); return [x, Math.min(...y), Math.max(...y)]; });
  let best = null, most = 0; for (let i = 0; i < N; i++) for (let j = i + 1; j <= N; j++) { const a = at[i], b = at[j], y0 = Math.max(a[1], b[1]), y1 = Math.min(a[2], b[2]), size = (b[0] - a[0]) * (y1 - y0); if (y1 > y0 && size > most) { most = size; best = [a[0], y0, b[0], y1]; } }
  return best;
}
// its cut: thickness, the steps around the top, the steps underneath
const SLAB = { high: 96, crown: [[52, 16], [36, 10], [20, 5]], keel: [[56, 34], [42, 17], [28, 8]], ends: [0, 15] };
function slab(points, o) {
  const s = cut(points, o), wide = q => q.reduce((a, [deg, up]) => a + up / Math.tan(deg * Math.PI / 180), 0), core = s.core = clearing(s.poly, Math.max(wide(o.crown), wide(o.keel)) + 0.25 * o.high), each = 1 + o.crown.length + o.keel.length;
  if (!core) return s;
  // seen from above it is worked out in upright strips. Light in a strip never gets as far as the sides at the other end, so every strip only knows the sides near it
  const xs = s.poly.map(p => p[0]), lo = Math.min(...xs) - 1e3, hi = Math.max(...xs) + 1e3, [x0, , x1] = core, cuts = [lo, x0, ...[1, 2, 3].map(i => x0 + (x1 - x0) * i / 4), x1, hi], far = 2 * o.high;
  s.strips = cuts.slice(1).map((b, i) => {
    const a = cuts[i], data = new Float32Array(MAXP * 4); data.set(s.data.subarray(0, 8)); let n = 2;
    s.poly.forEach((p, j) => { const q = s.poly[(j + 1) % s.poly.length]; if (Math.max(p[0], q[0]) > a - far && Math.min(p[0], q[0]) < b + far) { data.set(s.data.subarray((2 + j * each) * 4, (2 + (j + 1) * each) * 4), n * 4); n += each; } });
    return { a, b, data, n };
  });
  return s;
}
const lamp = { goal: SUN, look: [0, 0] }, slabs = [];
class Slab {
  constructor(box) {
    this.box = box; this.word = box.querySelector('h1'); this.film = box.querySelector('video'); this.still = new Image(); this.still.src = this.film.poster; this.sun = SUN; this.gaze = [0, 0]; this.s = this.hit = null; slabs.push(this);
    new IntersectionObserver(l => { this.seen = l[l.length - 1].isIntersecting; if (this.seen) { const go = this.film.play(); if (go) go.catch(() => {}); wake(this); } else this.film.pause(); }, { rootMargin: '60px' }).observe(box);
    box.addEventListener('click', e => { const r = box.getBoundingClientRect(); this.break(e.clientX - r.left, e.clientY - r.top); });
  }
  lay() {
    const F = parseFloat(getComputedStyle(this.word).fontSize), u = this.u = F / 300, b = this.box.getBoundingClientRect(), side = Math.min(b.left, 90 * u), up = 24 * u, down = 130 * u, dpr = Math.max(1, devicePixelRatio || 1);
    const x = Math.floor((b.left - side) * dpr) / dpr, y = Math.floor((b.top - up) * dpr) / dpr, w = Math.ceil((Math.min(b.right + side, document.documentElement.clientWidth) - x) * dpr) / dpr, h = Math.ceil((b.bottom + down - y) * dpr) / dpr, d = Math.min(Math.min(dpr, 2), Math.sqrt(3.6e6 / (w * h))) * thrift, at = this.at = [(b.left - x) / u, (b.top - y) / u];
    const t = this.word.getBoundingClientRect(), k = TILE.letter / F, m = 0.05 * F, n = TILE.size, reach = name => parseFloat(getComputedStyle(this.box).getPropertyValue(name)) * F, base = t.top + 0.932 * F, cols = Math.ceil((t.width + 2 * m) * k / n), rows = Math.ceil((reach('--up') + reach('--down') + 2 * m) * k / n), L = { x: t.left - m, y: base - reach('--up') - m, w: cols * n / k, h: rows * n / k, d: k };
    const s = this.s = E.open({ ...LOOK, w: w / u, h: h / u, d: d * u, pad: 30, mapScale: 1, drops: 1.9, coarse: 2, crumbs: 1.3, slant: 0.28, gain: 1.1, ends: true, liveBox: [(L.x - x) / u, (L.y - y) / u, L.w / u, L.h / u] });
    const mask = words(this.word, L), sharp = Math.min(d * 1, 3); this.letters = { mask, cols, rows, map: lay(cols, rows), W: Math.round(L.w * sharp), H: Math.round(L.h * sharp), look: look() };
    const cv = document.createElement('canvas'); cv.className = 'crystal'; cv.setAttribute('aria-hidden', 'true'); cv.width = s.W; cv.height = s.H; cv.style.cssText = `left:${x - b.left}px;top:${y - b.top}px;width:${w}px;height:${h}px`; if (this.cv) this.cv.remove(); this.cv = cv; this.ctx = cv.getContext('2d'); this.box.append(cv);
    this.whole = [slab(this.box.dataset.cut.split(',').map(p => { const [px, py] = p.trim().split(/\s+/).map(Number); return [at[0] + px / 100 * b.width / u, at[1] + py / 100 * b.height / u]; }), SLAB)]; this.hit = null; this.frameNo = -1; this.pushed = true;
    const px = this.whole[0].poly.map(p => p[0]), py = this.whole[0].poly.map(p => p[1]); s.part = [Math.min(...px) - 34, Math.min(...py) - 34, Math.max(...px) - Math.min(...px) + 68, Math.max(...py) - Math.min(...py) + 68];
  }
  break(x, y) {
    if (!this.s || this.hit) return; this.opened = true; const r = this.box.getBoundingClientRect(), size = Math.min(0.5 * r.width, 1.05 * r.height) / this.u;
    this.hit = { t: 0, size, parts: crack(this.whole[0], x / this.u + this.at[0], y / this.u + this.at[1], size, dice(Math.random() * 1e9 | 0), { all: true, bevel: 3, gap: 2.4, slant: 0.09, lean: 0.03 }) }; wake(this);
  }
  follow() {                                           // true while the light is still on its way
    const turn = near(this.sun, lamp.goal) > 0.003, lean = Math.abs(this.gaze[0] - lamp.look[0]) + Math.abs(this.gaze[1] - lamp.look[1]) > 2, pushed = this.pushed;
    if (turn) this.sun = norm(this.sun.map((a, i) => a + (lamp.goal[i] - a) * 0.09));
    if (lean) this.gaze = this.gaze.map((a, i) => a + (lamp.look[i] - a) * 0.09);
    this.pushed = false; return turn || lean || pushed;
  }
  step(t) {
    if (!this.seen || document.hidden) return false;
    if (!this.s) { if (!E || off) return false; if (!E.ready) return true; this.lay(); }
    const s = this.s, v = this.film, dt = t - (this.then || t); this.then = t;
    if (dt > 0 && dt < 0.3) { this.pace = mix(this.pace || 0.016, dt, 0.08); s.slow = this.pace > 0.021; this.late = this.pace > 0.032 ? (this.late || 0) + 1 : 0; if (this.late > 50 && thrift > 0.6) { thrift *= 0.78; this.late = 0; this.pace = 0.016; this.end(); return true; } }
    let stones = this.whole, busy = false; const b = this.hit;
    if (b) {
      const age = (b.t = b.t || t, t - b.t), back = smooth((age - CRYSTAL.healAfter) / 0.45);
      if (back >= 1) { this.hit = null; busy = true; } else { stones = b.parts.map(p => p.settle(spring(age - p.far / b.size * 0.14) * (1 - back))); busy = age < 0.9 || back > 0; }
    }
    const moving = this.follow() || busy, film = v.readyState >= 2, no = film ? Math.floor(v.currentTime * 30) : 0, fresh = no !== this.frameNo && (film || this.still.complete && this.still.naturalWidth > 0);
    if (fresh) { E.word(s, this.letters, film ? v : this.still); this.frameNo = no; }
    const eye = [s.w / 2 + this.gaze[0], s.h / 2 + this.gaze[1], 2000];
    if (moving || s.n < 64) { E.frame(s, stones, this.sun, eye, moving); E.show(s, this.ctx); } else if (fresh || !s.still) { E.rest(s, stones, eye); E.show(s, this.ctx); }
    if (!this.on && s.n >= 6 && s.live) { this.on = true; this.since = t; this.box.classList.add('lit'); }
    // like hello: one crack by itself, a moment after the page has opened. Not on a slow computer, and not later, when somebody is already reading
    if (this.on && !this.opened && t - this.since > 1.1) { this.opened = true; const r = this.box.getBoundingClientRect(); if (CRYSTAL.openingCrack && thrift === 1 && this.pace < 0.035 && performance.now() < 9000 && r.top > -0.3 * r.height) this.break(r.width * 0.4, r.height * 0.45); }
    return true;
  }
  end() { if (this.s && E) E.close(this.s); this.s = this.hit = null; this.on = false; this.box.classList.remove('lit'); if (this.cv) this.cv.remove(); this.cv = null; }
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) slabs.forEach(wake); });
addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const u = e.clientX / innerWidth * 2 - 1, v = e.clientY / innerHeight * 2 - 1; lamp.goal = norm([-0.55 + 0.42 * u, -0.62 + 0.3 * v, 0.85]); lamp.look = [u * 200, v * 130]; for (const l of slabs) if (l.seen) wake(l); }, { passive: true });

// ---- start. For the gallery: crystal.break(work, event, picture) breaks the glass over a work and answers false where that is not possible
window.crystal = { get ready() { return ready(); }, slabs, break: (el, e, picture) => { if (!ready()) return false; new Pane(el, e, picture); return true; }, look: el => { if (ready()) nearby.observe(el); }, PLATE, CRYSTAL, Engine, cut, crack, bar, slab, SLAB, rect, dice, SUN, LOOK };
if (calm) document.querySelectorAll('.slab video, .home video').forEach(v => { v.autoplay = false; v.pause(); });       // people who asked their computer for less motion get a still letter
if (!off) {
  const start = () => {
    if (!engine()) return;
    document.querySelectorAll('.slab').forEach(b => new Slab(b));
    let wide = innerWidth, later; addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; slabs.forEach(l => l.end()); clearTimeout(later); later = setTimeout(() => slabs.forEach(wake), 200); for (const p of plates.values()) { p.end(); alive.delete(p); nearby.unobserve(p.el); nearby.observe(p.el); } });
    const warm = () => {                               // one tiny plate nobody sees, so the first touch never has to wait
      if (!E || off) return; if (!E.ready) { setTimeout(warm, 60); return; }
      try { const s = E.open({ ...LOOK, w: 40, h: 30, d: 1, mapScale: 1 }); for (let i = 0; i < 2; i++) E.frame(s, [bar(8, 8, 24, 14, 0.2)], SUN, [20, 15, 6000], false); E.show(s, null); E.close(s); document.querySelectorAll('.plate:not([aria-current])').forEach(el => nearby.observe(el)); } catch (err) { console.warn('Crystal is off:', err.message); drop(); }
    };
    setTimeout(warm, 60);
  };
  const fonts = document.fonts ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]) : Promise.resolve();
  if (document.querySelector('.slab')) fonts.then(start); else addEventListener('load', () => setTimeout(start, 900));
}
})();
