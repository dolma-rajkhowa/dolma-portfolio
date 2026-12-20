/* glass buttons
   Every button and tab is a clean pane of glass. When you click it, it breaks with the same glass as "hello":
   the same maths and the same settings (the "glass" part of hello-look.js). Glass and look by Dolma Rajkhowa (Vodra).

   You never need to edit this file. The tints are at the top of gallery.css.
   To make anything a glass button, write it like this in the page:

     <a class="glass" data-tint="blue" href="portfolio.html"><span>portfolio</span></a>

   - At rest there is nothing to see but clean glass and the word.
   - The crack is painted on the button itself, so it can never leave its box.
   - The link opens as soon as the crack has run. Glass that stays on the page heals by itself.
*/
(() => {
'use strict';

const FEEL = {
  openAfter: 0.62,        // seconds between the click and the next page, so the crack can be seen
  reach: 1.35,            // how big the crack is. 1 = fills most of a button
  tint: 0.36,             // how much of the tint shows in the broken glass. 0 = clear like hello, 1 = strong
  healAfter: 1.4,         // seconds until a button that stays on the page is whole again, so its words are easy to read
  wordShift: 0.45,        // how far the pieces push the word apart. 1 = like hello, smaller = easier to read
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rad = d => d * Math.PI / 180;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FLAT = 142 / 255;   // brightness of the lamp's light behind whole glass, as in the sketch

// ---- shaders: the same maths as hello and as the p5 sketch ----
const FIELD_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uPrev;
uniform vec4 uRays[48];
uniform vec4 uSeeds[48];
uniform vec3 uSlope;
uniform vec2 uCount;
uniform float uSize;
uniform vec2 uPad;

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) - uPad;
  float m = uSize;
  vec2 q = px / m;

  float d1 = 1e9, d2 = 1e9;
  vec4 a = vec4(0.0), b = vec4(0.0);
  for (int j = 0; j < 48; j++) {
    if (float(j) >= uCount.y) break;
    vec4 S = uSeeds[j];
    if (S.w <= 0.0) continue;
    float dd = length(q - S.xy);
    if (dd < d1) { d2 = d1; b = a; d1 = dd; a = S; }
    else if (dd < d2) { d2 = dd; b = S; }
  }
  float broken = d1 < 1e8 ? a.z : 0.0;

  float best = 1e9;
  vec2 away = vec2(0.0, -1.0);
  for (int i = 0; i < 48; i++) {
    if (float(i) >= uCount.x) break;
    vec4 R = uRays[i];
    vec2 ab = R.zw - R.xy;
    float len2 = dot(ab, ab);
    if (len2 <= 0.0) continue;
    vec2 f = R.xy + ab * clamp(dot(q - R.xy, ab) / len2, 0.0, 1.0);
    vec2 v = q - f;
    float d = length(v);
    if (d < best) { best = d; away = v; }
  }

  if (d2 < 1e8 && max(a.z, b.z) > 0.0) {
    vec2 n = normalize(a.xy - b.xy);
    float e = dot(q - 0.5 * (a.xy + b.xy), n);
    if (e < best) { best = e; away = n * max(e, 0.00001); }
    broken = mix(0.5 * (a.z + b.z), a.z, clamp(e * m, 0.0, 1.0));
  }

  vec2 slope = away / max(length(away), 0.00001);
  float red = clamp(uSlope.y + uSlope.x * slope.x, 0.0, 1.0);
  vec3 col = vec3(red, 0.5 + 0.5 * slope.x, broken);
  vec3 prev = texture2D(uPrev, gl_FragCoord.xy / uRes).rgb;
  gl_FragColor = vec4(mix(col, prev, uSlope.z), 1.0);
}`;

// The seven colours of the rainbow are worked out once here and written into the shaders as plain numbers.
const spectrum = x => [0, 4, 2].map(o => clamp(Math.abs((clamp(x, 0, 1) * 0.8 * 6 + o) % 6 - 3) - 1, 0, 1) + 0.05);
const shares = n => { const c = Array.from({ length: n }, (_, k) => spectrum(k / (n - 1))), sum = [0, 1, 2].map(i => c.reduce((a, v) => a + v[i], 0)); return c.map(v => v.map((x, i) => x / sum[i])); };
const glsl = v => `vec${v.length}(${v.map(x => x.toFixed(6)).join(', ')})`;
const WAVES = shares(7), TAPS = shares(9);
const waveRow = (i, from) => glsl([0, 1, 2, 3].map(k => WAVES[from + k] ? WAVES[from + k][i] : 0));

const LIGHT_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uField;
uniform vec2 uEdgeStep;
uniform vec3 uBend;

void main() {
  vec2 here = gl_FragCoord.xy;
  float gap = max(0.75, uBend.x * (1.0 + uBend.y) * 1.15 / 32.0);
  float reach = gap * 1.5;
  vec4 waveA = 1.0 + uBend.y * vec4(-1.0, -0.666667, -0.333333, 0.0);
  vec4 waveB = 1.0 + uBend.y * vec4(0.333333, 0.666667, 1.0, 0.0);
  vec4 a = vec4(0.0), b = vec4(0.0);
  for (int k = -32; k <= 32; k++) {
    float off = float(k) * gap;
    vec3 f = texture2D(uField, vec2(here.x + off, here.y) / uRes).rgb;
    float throwBy = uBend.x * (f.g - 0.5) * 2.0 * f.b;
    a += max(vec4(0.0), 1.0 - abs(off + throwBy * waveA) / reach);
    b += max(vec4(0.0), 1.0 - abs(off + throwBy * waveB) / reach);
  }
  vec3 light = vec3(dot(a, ${waveRow(0, 0)}) + dot(b, ${waveRow(0, 4)}),
                    dot(a, ${waveRow(1, 0)}) + dot(b, ${waveRow(1, 4)}),
                    dot(a, ${waveRow(2, 0)}) + dot(b, ${waveRow(2, 4)})) * gap / reach;

  vec2 uv = here / uRes;
  float tiltJump = abs(texture2D(uField, uv + vec2(uEdgeStep.x, 0.0)).g - texture2D(uField, uv - vec2(uEdgeStep.x, 0.0)).g)
                 + abs(texture2D(uField, uv + vec2(0.0, uEdgeStep.y)).g - texture2D(uField, uv - vec2(0.0, uEdgeStep.y)).g);
  float broken = texture2D(uField, uv).b;
  light *= 1.0 - uBend.z * smoothstep(0.08, 0.5, tiltJump) * broken;

  gl_FragColor = vec4(light * 0.5, 1.0);
}`;

// The last step of hello's glass. Two things are added: the tint, and light that leaves whole glass exactly as clean as it was.
const GLASS_MAIN_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uField;
uniform sampler2D uLight;
uniform sampler2D uPage;
uniform vec4 uLook;
uniform vec4 uLamp;
uniform float uSoft;
uniform float uCausticAdd;
uniform float uWord;
uniform vec4 uTint;
uniform vec4 uMap;       // the crack is worked out a little past the box, so the light has no hard end there

vec3 pageAt(vec2 uv) {
  vec2 m = 1.0 - abs(1.0 - mod(uv, 2.0));
  return texture2D(uPage, vec2(m.x, 1.0 - m.y)).rgb;
}

vec3 sampleRawLight(vec2 uv) {
  vec2 landed = uv - (uv - uLamp.xy) * uLamp.z;
  vec2 t = uMap.xy + vec2(landed.x, 1.0 - landed.y) * uMap.zw;
  vec2 o = vec2(uSoft) / uRes * uMap.zw;
  return texture2D(uLight, t).rgb * 0.4
       + (texture2D(uLight, t + vec2(o.x, 0.0)).rgb + texture2D(uLight, t - vec2(o.x, 0.0)).rgb
        + texture2D(uLight, t + vec2(0.0, o.y)).rgb + texture2D(uLight, t - vec2(0.0, o.y)).rgb) * 0.15;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = px / uRes;
  vec3 f = texture2D(uField, uMap.xy + gl_FragCoord.xy / uRes * uMap.zw).rgb;
  float broken = f.b;

  float shift = (f.r - uLook.y) * uLook.x * broken;
  vec2 base = mix(uv, (uv - 0.5) * uLook.z + 0.5, broken);

  vec3 col = vec3(0.0);
  if (broken < 0.002) col = pageAt(base);
  else {
${TAPS.map((w, k) => `    col += pageAt(base + vec2(shift * uWord * (1.0 + uLook.w * ${(k / 4 - 1).toFixed(2)}), 0.0)) * ${glsl(w)};`).join('\n')}
  }

  vec3 lampColour = vec3(1.1, 1.0, 0.8);
  vec3 roomColour = (1.0 - uLamp.w * lampColour) / max(1.0 - uLamp.w, 0.05);
  vec3 l = sampleRawLight(base + vec2(shift, 0.0)), flat_ = vec3(${FLAT.toFixed(6)});
  vec3 litMult = roomColour * (1.0 - uLamp.w) + lampColour * uLamp.w * l * 2.0;
  vec3 litFlat = roomColour * (1.0 - uLamp.w) + lampColour * uLamp.w * flat_ * 2.0;
  vec3 caustic = (max(l * 2.0 - 1.0, 0.0) - (flat_ * 2.0 - 1.0)) * lampColour * uCausticAdd;

  vec3 glass = mix(vec3(1.0), uTint.rgb, uTint.a * broken);
  gl_FragColor = vec4(clamp(col * glass * litMult / litFlat + caustic, 0.0, 1.0), 1.0);
}`;

const QUAD_VERT = 'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }';
const PANE = { w: 839, h: 704 };                     // the p5 preview pane hello was tuned in
const screen = document.createElement('canvas');     // one hidden drawing surface, shared by all buttons
let gl = null, progs = {}, parallel = null, ready = false;

// ---- small WebGL helpers ----
function want(name, frag) {
  const p = gl.createProgram();
  const parts = [[gl.VERTEX_SHADER, QUAD_VERT], [gl.FRAGMENT_SHADER, frag]].map(([type, text]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return s;
  });
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  progs[name] = { p, parts, u: null };
}
const built = name => !!progs[name].u || !parallel || gl.getProgramParameter(progs[name].p, parallel.COMPLETION_STATUS_KHR);
function use(name) {
  const q = progs[name];
  if (q.u) return q;
  if (!gl.getProgramParameter(q.p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(name + ' shader: ' + q.parts.map(s => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(q.p));
  q.u = {};
  for (let i = 0, unit = 0, n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
    const a = gl.getActiveUniform(q.p, i);
    q.u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(q.p, a.name), type: a.type, unit: a.type === gl.SAMPLER_2D ? unit++ : -1 };
  }
  return q;
}
function texture(w, h) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, t);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return t;
}
function layer(w, h, c) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  const t = { tex: texture(w, h), fb: gl.createFramebuffer(), w, h };
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  gl.clearColor(c[0], c[1], c[2], c[3]);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return t;
}
function draw(name, target, size, values) {
  const q = use(name), w = target ? target.w : size[0], h = target ? target.h : size[1];
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  gl.viewport(0, 0, w, h);
  gl.useProgram(q.p);
  values.uRes = [w, h];
  for (const k in values) {
    const s = q.u[k], v = values[k];
    if (!s) continue;
    if (s.type === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + s.unit); gl.bindTexture(gl.TEXTURE_2D, v.tex || v); gl.uniform1i(s.at, s.unit); }
    else if (s.type === gl.FLOAT) gl.uniform1f(s.at, v);
    else if (s.type === gl.FLOAT_VEC2) gl.uniform2fv(s.at, v);
    else if (s.type === gl.FLOAT_VEC3) gl.uniform3fv(s.at, v);
    else if (v.length) gl.uniform4fv(s.at, v);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- the crack: copied from hello. Rays from the TD network (9 snapped noise points seen through its camera) + glass cells ----
const seeded = s => () => {
  s = s + 0x6D2B79F5 | 0;
  let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const table = (r => Float32Array.from({ length: 4096 }, r))(seeded(2002));
function smoothNoise(x, y) {
  const ease = t => 0.5 - 0.5 * Math.cos(t * Math.PI), mix = (a, b, t) => a + (b - a) * t;
  const at = (a, b) => table[a + b * 16 & 4095];
  let sum = 0;
  for (let o = 0, amp = 0.5; o < 4; o++, amp /= 2, x *= 2, y *= 2) {
    const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j);
    sum += amp * mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v);
  }
  return sum;
}
const camX = rad(-43.37), camY = rad(65.02);
const throughCamera = (x, y, z) => {
  const z1 = x * Math.sin(camY) + z * Math.cos(camY);
  return [x * Math.cos(camY) - z * Math.sin(camY), y * Math.cos(camX) + z1 * Math.sin(camX)];
};

function addCrack(pane, x, y, now, rnd = Math.random) {        // x, y in units of the crack's own page (pane.m)
  const g = P.glass, between = (a, b) => a + (b - a) * rnd();
  const alive = pane.cracks.filter(c => c.fadeStart === null);
  if (alive.length >= 2) alive[0].fadeStart = now;

  const c = { x, y, t0: now, size: g.crackSize * between(0.85, 1.15), front: 0, life: 1, fadeStart: null, rays: [], seeds: [] };
  const t = rnd() * 1000, pts = [];
  for (let i = 0; i < 9; i++) pts.push([0, 1, 2].map(k => clamp(Math.round((smoothNoise(i * 17.3 + k * 5.1, t) - 0.5) * 2.1 / g.snapStep) * g.snapStep, -1.2, 1.2)));
  const seen = new Set();
  for (let i = 0; i < 9; i++) for (let j = 0; j < i; j++) {
    const d = throughCamera(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]);
    if (Math.abs(d[0]) + Math.abs(d[1]) < 0.0001) continue;
    let a = Math.atan2(-d[1], d[0]);
    if (a < 0) a += Math.PI;
    const key = Math.round(a * 100);
    if (seen.has(key)) continue;
    seen.add(key);
    c.rays.push({ a, ahead: c.size * between(0.5, 1), behind: c.size * between(0.5, 1) });
  }
  for (let i = c.rays.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [c.rays[i], c.rays[j]] = [c.rays[j], c.rays[i]]; }
  c.rays.length = Math.min(c.rays.length, Math.round(g.raysPerCrack));

  for (const [far, n] of [[0.2, 4], [0.45, 5], [0.75, 5]]) {
    const count = Math.max(1, Math.round(n * g.webShards / 14)), turn = between(0, 2 * Math.PI);
    for (let i = 0; i < count; i++) {
      const a = turn + (i + between(-0.3, 0.3)) / count * 2 * Math.PI, d = c.size * (far + between(-0.06, 0.06));
      c.seeds.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, whole: false, born: null });
    }
  }
  const turn = between(0, 2 * Math.PI);
  for (let i = 0; i < 9; i++) {
    const a = turn + (i + between(-0.25, 0.25)) / 9 * 2 * Math.PI, d = c.size * between(1, 1.35);
    c.seeds.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, whole: true, born: null });
  }
  pane.cracks.push(c);
  if (pane.cracks.length > 2) pane.cracks.shift();
  pane.frames = 0;
}

function growCracks(pane, now) {
  const g = P.glass, cracks = pane.cracks;
  for (const c of cracks) {
    const k = clamp((now - c.t0) / Math.max(0.05, g.crackSeconds), 0, 1);
    c.front = c.size * (1 - Math.pow(1 - k, 3));
    if (c.fadeStart === null && now - c.t0 > (pane.stays ? FEEL.healAfter : g.healSeconds || 3)) c.fadeStart = now;
    c.life = c.fadeStart === null ? 1 : 1 - clamp((now - c.fadeStart) / 0.8, 0, 1);
    if (k < 1 || c.fadeStart !== null) pane.frames = 0;
  }
  pane.cracks = cracks.filter(c => c.life > 0);
  const rays = [], seeds = [];
  for (const c of pane.cracks) {
    for (const r of c.rays) {
      const dx = Math.cos(r.a), dy = Math.sin(r.a), f = Math.min(r.ahead, c.front), b = Math.min(r.behind, c.front);
      rays.push(c.x - dx * b, c.y - dy * b, c.x + dx * f, c.y + dy * f);
    }
    for (const s of c.seeds) {
      if (s.whole) {
        if (!pane.cracks.some(o => o !== c && Math.hypot(s.x - o.x, s.y - o.y) < o.front * 0.95)) seeds.push(s.x, s.y, 0, 1);
        continue;
      }
      if (s.born === null && Math.hypot(s.x - c.x, s.y - c.y) <= c.front) s.born = now;
      const snap = s.born === null ? 0 : clamp((now - s.born) / 0.12, 0, 1);
      if (s.born !== null && snap < 1) pane.frames = 0;
      seeds.push(s.x, s.y, snap * c.life, 1);
    }
  }
  return { rays, seeds };
}

// ---- panes ----
const panes = new Set();
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function colour(text) {                    // any CSS colour to three numbers
  probe.canvas.width = probe.canvas.height = 1;
  probe.fillStyle = '#ffffff'; probe.fillRect(0, 0, 1, 1);
  probe.fillStyle = text; probe.fillRect(0, 0, 1, 1);
  return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v / 255);
}

// What is behind the glass: the button's own colour and its words, exactly where the page shows them. Or the picture in the frame.
function behind(pane) {
  const c = pane.paper || (pane.paper = document.createElement('canvas')), x = c.getContext('2d');
  c.width = pane.cv.width; c.height = pane.cv.height;
  x.setTransform(c.width / pane.w, 0, 0, c.height / pane.h, 0, 0);
  const css = getComputedStyle(pane.el), box = pane.el.getBoundingClientRect();
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, pane.w, pane.h);
  if (pane.picture) {
    const m = pane.picture, w = m.videoWidth || m.naturalWidth, h = m.videoHeight || m.naturalHeight, k = Math.max(pane.w / w, pane.h / h);
    x.drawImage(m, (pane.w - w * k) / 2, (pane.h - h * k) / 2, w * k, h * k);
    return c;
  }
  x.fillStyle = css.backgroundColor; x.fillRect(0, 0, pane.w, pane.h);
  const walk = document.createTreeWalker(pane.el, NodeFilter.SHOW_TEXT), r = document.createRange();
  for (let n; (n = walk.nextNode());) {
    const s = getComputedStyle(n.parentNode), text = n.data;
    if (!text.trim() || s.display === 'none') continue;
    x.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    x.fillStyle = s.color;
    const up = x.measureText('x').fontBoundingBoxAscent || parseFloat(s.fontSize) * 0.8, say = t => s.textTransform === 'lowercase' ? t.toLowerCase() : t;
    let line = '', at = null;
    const flush = () => { if (line.trim()) x.fillText(say(line), at.left - box.left, at.top - box.top + up); line = ''; };
    for (let i = 0; i < text.length; i++) {
      r.setStart(n, i); r.setEnd(n, i + 1);
      const b = r.getClientRects()[0];
      if (!b) continue;
      if (!at || Math.abs(b.top - at.top) > 2) { if (at) flush(); at = { left: b.left, top: b.top }; }
      line += text[i];
    }
    if (at) flush();
  }
  return c;
}

function breakGlass(el, e, picture) {      // answers false if this browser cannot draw the glass
  if (!ready || gl.isContextLost() || calm) return false;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  let pane = el.glassPane;
  if (!pane) {
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.className = 'crack';
    el.append(cv);
    pane = el.glassPane = { el, cv, ctx: cv.getContext('2d'), cracks: [], frames: 99, lay: null };
  }
  if (!pane.cracks.length) {
    pane.picture = picture || null;
    pane.stays = !picture && !el.closest('a[href]');
    pane.w = el.clientWidth; pane.h = el.clientHeight;
    const d = Math.min(2, Math.sqrt(2.4e6 / (pane.w * pane.h)));                     // drawn twice as fine as the screen, so the cuts stay smooth
    pane.cv.width = Math.round(pane.w * d); pane.cv.height = Math.round(pane.h * d);
    pane.m = picture ? Math.sqrt(pane.w * pane.h) * 1.05 : (300 + 1.7 * pane.h) * FEEL.reach;      // hello's crack is measured from the page, this one from its box
    const size = parseFloat(getComputedStyle(el.querySelector('span') || el).fontSize);
    pane.word = picture ? 0.5 : clamp(size * 1.78 / pane.m, 0, 1) * FEEL.wordShift;   // and the letters move as far, for their size, as the letters of hello
    pane.tint = colour(getComputedStyle(el).getPropertyValue('--tint').trim() || '#ffffff');
    startLayers(pane);
  }
  const by = e && (e.clientX || e.clientY), x = by ? clamp(e.clientX - r.left, 0, r.width) : r.width * 0.5, y = by ? clamp(e.clientY - r.top, 0, r.height) : r.height * 0.5;
  pane.lamp = [x / r.width, y / r.height];                                         // the lamp follows the pointer, as on hello
  addCrack(pane, x / pane.m, y / pane.m, performance.now() / 1000);
  panes.add(pane);
  wake();
  return true;
}

function startLayers(pane) {
  pane.pad = [pane.m * 0.15, pane.m * 0.06];
  const d = pane.cv.width / pane.w, w = (pane.w + 2 * pane.pad[0]) * d, h = (pane.h + 2 * pane.pad[1]) * d, res = Math.min(1, Math.sqrt(1.2e6 / (w * h))), zero = P.glass.zeroPoint;
  pane.lay = { field: layer(w * res, h * res, [zero, 0.5, 0, 1]), spare: layer(w * res, h * res, [zero, 0.5, 0, 1]), light: layer(w * res * 0.5, h * res * 0.5, [FLAT, FLAT, FLAT, 1]), page: texture(1, 1) };
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, pane.lay.page);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, behind(pane));
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
}
function mend(pane) {                      // whole again: back to the clean button
  if (pane.lay) { for (const k of ['field', 'spare', 'light']) { gl.deleteTexture(pane.lay[k].tex); gl.deleteFramebuffer(pane.lay[k].fb); } gl.deleteTexture(pane.lay.page); }
  pane.lay = null; pane.cracks = [];
  pane.cv.classList.remove('on');
  panes.delete(pane);
}

function paint(pane, now) {
  const g = P.glass, L = pane.lay, size = [pane.cv.width, pane.cv.height], unit = pane.m / 1000, grown = growCracks(pane, now);
  if (!pane.cracks.length) { mend(pane); return; }
  if (pane.frames >= 12) return;                                                   // the crack stands still: nothing new to draw
  pane.frames++;
  if (screen.width < size[0] || screen.height < size[1]) { screen.width = Math.max(screen.width, size[0]); screen.height = Math.max(screen.height, size[1]); }
  const W = pane.w + 2 * pane.pad[0], H = pane.h + 2 * pane.pad[1], k = L.field.w / W;
  draw('field', L.spare, null, { uPrev: L.field, uRays: grown.rays, uSeeds: grown.seeds, uCount: [grown.rays.length / 4, grown.seeds.length / 4], uSize: pane.m * k, uPad: [pane.pad[0] * k, pane.pad[1] * k], uSlope: [g.slopeStrength, g.zeroPoint, g.feedback] });
  [L.field, L.spare] = [L.spare, L.field];
  const step = [Math.max(unit, W / L.light.w) / W, Math.max(unit, H / L.light.h) / H];
  draw('light', L.light, null, { uField: L.field, uEdgeStep: step, uBend: [g.lightBend * unit * L.light.w / W, g.lightRainbow, g.crackShadow] });
  draw('glass', null, size, {
    uField: L.field, uLight: L.light, uPage: L.page, uMap: [pane.pad[0] / W, pane.pad[1] / H, pane.w / W, pane.h / H],
    uLook: [g.displaceWeight * PANE.w / PANE.h * pane.m / pane.w, g.zeroPoint, g.uvWeight, g.rainbow],
    uLamp: [pane.lamp[0], pane.lamp[1], g.lightBend / 1000 / Math.max(0.08, g.lampHeight), Math.min(g.lampStrength, 0.85)],
    uSoft: g.softShadows * unit * size[0] / pane.w, uCausticAdd: g.causticAdd, uWord: pane.word, uTint: [...pane.tint, pane.picture ? 0 : FEEL.tint],
  });
  pane.ctx.drawImage(screen, 0, screen.height - size[1], size[0], size[1], 0, 0, size[0], size[1]);
  pane.cv.classList.add('on');
}

// ---- the loop: sleeps until something breaks ----
let awake = false, last = 0;
function wake() { if (!awake) { awake = true; requestAnimationFrame(tick); } }
function tick(ms) {
  if (!panes.size) { awake = false; return; }
  requestAnimationFrame(tick);
  if (gl.isContextLost() || ms - last < 10) return;
  last = ms;
  for (const pane of [...panes]) { try { paint(pane, performance.now() / 1000); } catch (err) { console.warn('Glass is off:', err.message); ready = false; mend(pane); } }
}

// ---- clicking ----
let pressed = null, pressedAt = 0;         // a mouse breaks the glass as it goes down, a finger when it lifts (so scrolling never cracks anything)
document.addEventListener('pointerdown', e => {
  const el = e.pointerType === 'mouse' && e.button === 0 && e.target.closest && e.target.closest('.glass');
  if (el && breakGlass(el, e)) { pressed = el; pressedAt = performance.now(); }
});
document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('.glass');
  if (!el) return;
  const since = pressed === el ? performance.now() - pressedAt : 1e9, broke = since < 1500 || breakGlass(el, e);
  pressed = null;
  const link = el.closest('a[href]');
  if (!link || !broke || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || link.target === '_blank') return;
  const to = new URL(link.href, location.href);
  if (!/^https?:$/.test(to.protocol)) return;                                      // mail links open at once
  e.preventDefault();
  const wait = Math.max(60, FEEL.openAfter * 1000 - (since < 1500 ? since : 0)), room = to.pathname === location.pathname && to.hash && document.getElementById(to.hash.slice(1));
  setTimeout(() => {
    if (room) { history.pushState(null, '', to.hash); room.scrollIntoView({ behavior: 'smooth' }); }       // a door on the same page: crack, then walk there
    else location.href = link.href;
  }, wait);
});
window.addEventListener('pageshow', e => { if (e.persisted) [...panes].forEach(mend); });

// ---- start ----
function start() {
  const opts = { alpha: false, antialias: false, depth: false, stencil: false };
  gl = screen.getContext('webgl2', opts) || screen.getContext('webgl', opts);
  if (!gl) return;
  parallel = gl.getExtension('KHR_parallel_shader_compile');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  progs = {};
  want('field', FIELD_FRAG); want('light', LIGHT_FRAG); want('glass', GLASS_MAIN_FRAG);
  const warm = () => {                     // runs every shader once on a tiny picture, so the first click never has to wait
    if (gl.isContextLost()) return;
    if (!['field', 'light', 'glass'].every(built)) { setTimeout(warm, 60); return; }
    try {
      const a = layer(2, 2, [0, 0, 0, 1]), b = layer(2, 2, [0, 0, 0, 1]);
      draw('field', a, null, { uPrev: b, uRays: [0, 0, 1, 1], uSeeds: [0, 0, 1, 1, 1, 1, 0, 1], uCount: [1, 2], uSize: 2, uPad: [0, 0], uSlope: [1, 0, 0] });
      draw('light', b, null, { uField: a, uEdgeStep: [0.5, 0.5], uBend: [1, 0, 0] });
      draw('glass', a, null, { uField: b, uLight: b, uPage: b, uLook: [0, 0, 1, 0], uLamp: [0, 0, 0, 0], uSoft: 1, uCausticAdd: 0, uWord: 1, uTint: [1, 1, 1, 0], uMap: [0, 0, 1, 1] });
      for (const t of [a, b]) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
      ready = true;
    } catch (err) { console.warn('Glass is off:', err.message); }
  };
  warm();
}
if (typeof P !== 'undefined' && P.glass && P.glass.on && !calm) {
  start();
  screen.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; for (const p of panes) { p.lay = null; p.cracks = []; p.cv.classList.remove('on'); } panes.clear(); });
  screen.addEventListener('webglcontextrestored', start);
}
window.glass = { break: breakGlass, get ready() { return ready; } };

})();
