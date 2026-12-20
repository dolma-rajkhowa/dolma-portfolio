/* glass tiles
   Every button, tab and frame on the site is a pane of glass. Artwork by Dolma Rajkhowa (Vodra).

   You never need to edit this file. The colours live in gallery.css (look for "the tints").
   To make anything a glass button, write it like this in the page:

     <a class="glass" data-tint="blue" href="portfolio.html"><span>portfolio</span></a>

   What a pane does
     - Behind the glass are hello's own tiles: small squares cut out of the letters in the hello video, seen up close.
     - The words sit on one calm slab of the same glass, so they always read. The slab finds the words by itself.
     - A tap cracks the pane. The crack is drawn inside the pane's own box, so it can never leave it.
     - Links open right after the crack. The glass heals by itself.
*/
(() => {
'use strict';

const FEEL = {
  crackSeconds: 0.36,     // how fast a crack runs
  healSeconds: 2.6,       // how long the glass stays broken
  openAfter: 0.42,        // seconds between the tap and the next page
  reach: 0.62,            // how far a crack runs, as a share of the pane's longer side
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saving = !!(navigator.connection && navigator.connection.saveData);
const here = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, '') : 'assets/';

// ---- shaders --------------------------------------------------------------------------------

const QUAD_VERT = 'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }';

// hello's tiles come packed: brightness and two colour layers on top of each other. Eased over time, so they flow.
const UNPACK_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
uniform sampler2D uPrev;
uniform float uEase;
void main() {
  vec2 at = vec2(gl_FragCoord.x / uRes.x, (uRes.y - gl_FragCoord.y) / uRes.y / 3.0);
  float y = texture2D(uTex, at).r;
  float r = y + 1.5748 * (texture2D(uTex, at + vec2(0.0, 2.0 / 3.0)).r - 0.501961);
  float b = y + 1.8556 * (texture2D(uTex, at + vec2(0.0, 1.0 / 3.0)).r - 0.501961);
  vec3 c = clamp(vec3(r, (y - 0.2126 * r - 0.0722 * b) / 0.7152, b), 0.0, 1.0);
  gl_FragColor = vec4(mix(c, texture2D(uPrev, gl_FragCoord.xy / uRes).rgb, uEase), 1.0);
}`;

const COPY_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
void main() { gl_FragColor = vec4(texture2D(uTex, gl_FragCoord.xy / uRes).rgb, 1.0); }`;

// One pane: a row of glass tiles with hello's tiles behind them. Where the words sit, the glass is frosted and calm.
const TILE_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform vec2 uBox;       // pane size in CSS px
uniform sampler2D uTiles;
uniform sampler2D uMist;
uniform vec3 uGlass;     // the tint
uniform vec3 uSlab;      // colour of the calm glass behind the words
uniform vec3 uWall;
uniform vec4 uCut;       // tile width, seed, joint, tile height
uniform vec4 uWords;     // where the words are: left, top, right, bottom
uniform vec4 uFeel;      // touch 0..1, time, lamp x, lamp y
uniform vec2 uArt;       // how many tiles the picture holds, across and down

float hash(float n) { return fract(sin(n * 12.9898 + uCut.y * 78.233) * 43758.5453); }

// very smooth enlarging, so a 44 px tile looks like liquid colour and not like pixels
vec3 soft(sampler2D t, vec2 p, vec2 size) {
  p -= 0.5;
  vec2 i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, a = (i - 0.5 + w1 / g0) / size, b = (i + 1.5 + w3 / g1) / size;
  return (texture2D(t, a).rgb * g0.x + texture2D(t, vec2(b.x, a.y)).rgb * g1.x) * g0.y
       + (texture2D(t, vec2(a.x, b.y)).rgb * g0.x + texture2D(t, b).rgb * g1.x) * g1.y;
}

// hello sometimes blanks a tile out; behind coloured glass that gap is hello's own navy, never a black hole
vec3 whole(vec3 c) { return mix(vec3(0.235, 0.245, 0.525), c, smoothstep(0.12, 0.42, max(c.r, max(c.g, c.b)))); }

vec3 helloTile(float id, vec2 q, float mist) {
  float n = floor(hash(id) * uArt.x * uArt.y);
  vec2 cell = vec2(mod(n, uArt.x), floor(n / uArt.x));
  if (hash(id + 3.1) > 0.5) q.x = 1.0 - q.x;
  if (hash(id + 5.7) > 0.5) q.y = 1.0 - q.y;
  vec2 at = vec2(22.0 + (hash(id + 9.2) - 0.5) * 14.0 + (q.x - 0.5) * 22.0, 22.0 + (q.y - 0.5) * 38.0);
  vec3 sharp = soft(uTiles, cell * 44.0 + clamp(at, 2.5, 41.5), uArt * 44.0);
  vec3 foggy = soft(uMist, (cell * 44.0 + clamp(at, 6.0, 38.0)) / 4.0, uArt * 11.0);
  return mix(whole(sharp), whole(foggy), mist);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) * uBox / uRes;
  float tw = uCut.x, th = uCut.w, col_ = min(floor(p.x / tw), floor(uBox.x / tw + 0.5) - 1.0), row = min(floor(p.y / th), floor(uBox.y / th + 0.5) - 1.0);
  float id = col_ + row * 17.0, x0 = col_ * tw, x1 = x0 + tw, y0 = row * th, y1 = y0 + th;

  // is this tile one of the calm ones behind the words?
  float behind = uWords.z > uWords.x && x1 > uWords.x && x0 < uWords.z && y1 > uWords.y + 2.0 && y0 < uWords.w - 2.0 ? 1.0 : 0.0;
  float low = th < uBox.y - 1.0 ? 1.0 : smoothstep(uWords.y - uBox.y * 0.34, uWords.y - uBox.y * 0.02, p.y);      // one row of tiles: calm only towards the words
  float quiet = behind * mix(0.10, 1.0, low);

  // thick glass: near its edges a tile squeezes the picture behind it
  vec2 q = vec2((p.x - x0) / tw, (p.y - y0) / th), c = q * 2.0 - 1.0;
  vec2 bend = c * vec2(pow(abs(c.x), 5.0), pow(abs(c.y), 9.0)) * vec2(0.20, 0.10);
  q -= bend;
  q += (uFeel.zw / uBox - 0.5) * vec2(0.07, 0.05) * uFeel.x;

  float foggy = max(behind * low, step(0.76, hash(id + 7.7)));
  vec3 raw = helloTile(id, q, foggy);
  float lum = dot(raw, vec3(0.3, 0.5, 0.2));
  vec3 art = mix(raw * mix(vec3(1.0), uGlass, 0.78), uGlass * lum * 1.15, 0.2);
  art = mix(vec3(dot(art, vec3(0.3, 0.55, 0.15))), art, 1.16);                // a little more colour and depth
  art = mix(art, art * art * (3.0 - 2.0 * art), 0.45) * (1.04 + 0.10 * uFeel.x);

  vec3 slab = uSlab * (1.0 + (hash(id + 2.3) - 0.5) * 0.09 + (q.y - 0.5) * mix(-0.08, 0.08, step(0.5, hash(id + 4.4))));
  slab = mix(slab, slab * (0.9 + 0.2 * lum), 0.5);
  vec3 col = mix(art, slab, quiet);

  // light: a thin polished edge on every tile, and the lamp's soft reflection
  float l = p.x - x0, r = x1 - p.x, t = p.y - y0, b = y1 - p.y;
  float glow = exp(-dot((p - uFeel.zw) / max(70.0, uBox.y * 0.8), (p - uFeel.zw) / max(70.0, uBox.y * 0.8)) * 1.5) * uFeel.x;
  float shine = smoothstep(1.6, 0.4, min(l - uCut.z, t)) * 0.30 + smoothstep(1.6, 0.4, min(r - uCut.z, b)) * 0.10;
  col += shine * mix(1.0, 0.55, quiet) + glow * mix(0.18, 0.07, quiet);

  // joints between the tiles. behind the words they stay faint
  float joint = min(min(x0 > 0.5 ? l : 99.0, x1 < uBox.x - 0.5 ? r : 99.0), min(y0 > 0.5 ? t : 99.0, y1 < uBox.y - 0.5 ? b : 99.0));
  vec3 line = mix(uWall, mix(uSlab, uWall, 0.15), behind * low);
  vec2 g = floor(gl_FragCoord.xy);
  col += (fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * mix(0.055, 0.018, quiet);          // fine grain, like a print
  col = mix(line, col, smoothstep(uCut.z - 0.5, uCut.z + 0.25, joint));
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// The crack: which shard a pixel belongs to, how it tilts, how far it has snapped. (Same maths as the cover.)
const FIELD_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uPrev;
uniform vec4 uRays[40];
uniform vec4 uSeeds[64];
uniform vec4 uSlope;
uniform vec2 uCount;
void main() {
  vec2 q = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uSlope.w;
  float d1 = 1e9, d2 = 1e9;
  vec4 a = vec4(0.0), b = vec4(0.0);
  for (int j = 0; j < 64; j++) {
    if (float(j) >= uCount.y) break;
    vec4 S = uSeeds[j];
    float dd = length(q - S.xy);
    if (dd < d1) { d2 = d1; b = a; d1 = dd; a = S; }
    else if (dd < d2) { d2 = dd; b = S; }
  }
  float broken = a.z, best = 1e9;
  vec2 away = vec2(0.0, -1.0);
  for (int i = 0; i < 40; i++) {
    if (float(i) >= uCount.x) break;
    vec4 R = uRays[i];
    vec2 ab = R.zw - R.xy;
    float len2 = dot(ab, ab);
    if (len2 <= 0.0) continue;
    vec2 v = q - R.xy - ab * clamp(dot(q - R.xy, ab) / len2, 0.0, 1.0);
    float d = length(v);
    if (d < best) { best = d; away = v; }
  }
  if (max(a.z, b.z) > 0.0) {
    vec2 n = normalize(a.xy - b.xy);
    float e = dot(q - 0.5 * (a.xy + b.xy), n);
    if (e < best) { best = e; away = n * max(e, 0.00001); }
    broken = mix(0.5 * (a.z + b.z), a.z, clamp(e * uSlope.w, 0.0, 1.0));
  }
  vec2 slope = away / max(length(away), 0.00001);
  vec3 col = vec3(clamp(uSlope.y + uSlope.x * slope.x, 0.0, 1.0), 0.5 + 0.5 * slope.x, broken);
  gl_FragColor = vec4(mix(col, texture2D(uPrev, gl_FragCoord.xy / uRes).rgb, uSlope.z), 1.0);
}`;

// The rainbow is worked out once and written into the shaders as plain numbers.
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
  vec2 at = gl_FragCoord.xy;
  float gap = max(0.75, uBend.x * (1.0 + uBend.y) * 1.15 / 24.0), reach = gap * 1.5;
  vec4 waveA = 1.0 + uBend.y * vec4(-1.0, -0.666667, -0.333333, 0.0), waveB = 1.0 + uBend.y * vec4(0.333333, 0.666667, 1.0, 0.0);
  vec4 a = vec4(0.0), b = vec4(0.0);
  for (int k = -24; k <= 24; k++) {
    float off = float(k) * gap;
    vec3 f = texture2D(uField, vec2(at.x + off, at.y) / uRes).rgb;
    float throwBy = uBend.x * (f.g - 0.5) * 2.0 * f.b;
    a += max(vec4(0.0), 1.0 - abs(off + throwBy * waveA) / reach);
    b += max(vec4(0.0), 1.0 - abs(off + throwBy * waveB) / reach);
  }
  vec3 light = vec3(dot(a, ${waveRow(0, 0)}) + dot(b, ${waveRow(0, 4)}),
                    dot(a, ${waveRow(1, 0)}) + dot(b, ${waveRow(1, 4)}),
                    dot(a, ${waveRow(2, 0)}) + dot(b, ${waveRow(2, 4)})) * 0.6;
  vec2 uv = at / uRes;
  float jump = abs(texture2D(uField, uv + vec2(uEdgeStep.x, 0.0)).g - texture2D(uField, uv - vec2(uEdgeStep.x, 0.0)).g)
             + abs(texture2D(uField, uv + vec2(0.0, uEdgeStep.y)).g - texture2D(uField, uv - vec2(0.0, uEdgeStep.y)).g);
  light *= 1.0 - uBend.z * smoothstep(0.08, 0.5, jump) * texture2D(uField, uv).b;
  gl_FragColor = vec4(light * 0.5, 1.0);
}`;

const GLASS_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uField;
uniform sampler2D uLight;
uniform sampler2D uPage;
uniform vec4 uLook;      // shard shift, zero point, rainbow, sheen
uniform vec4 uLamp;      // lamp x, y, light slide, lamp strength
uniform vec3 uFine;      // soft shadow px, caustic, crack line
uniform vec2 uEdgeStep;
uniform vec4 uWords;      // left, bottom, right, top, 0..1
uniform vec3 uSlab;
uniform vec2 uBox;
vec3 pageAt(vec2 uv) { return texture2D(uPage, 1.0 - abs(1.0 - mod(uv, 2.0))).rgb; }
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 f = texture2D(uField, uv).rgb;
  float broken = f.b, shift = (f.r - uLook.y) * uLook.x * broken;
  vec3 col = vec3(0.0);
  if (broken < 0.002) col = pageAt(uv);
  else {
${TAPS.map((w, k) => `    col += pageAt(uv + vec2(shift * (1.0 + uLook.z * ${(k / 4 - 1).toFixed(2)}), 0.0)) * ${glsl(w)};`).join('\n')}
  }
  vec2 at = uv + vec2(shift, 0.0);
  at -= (at - vec2(uLamp.x, 1.0 - uLamp.y)) * uLamp.z;
  vec2 o = vec2(uFine.x) / uRes;
  vec3 l = texture2D(uLight, at).rgb * 0.4 + (texture2D(uLight, at + vec2(o.x, 0.0)).rgb + texture2D(uLight, at - vec2(o.x, 0.0)).rgb
         + texture2D(uLight, at + vec2(0.0, o.y)).rgb + texture2D(uLight, at - vec2(0.0, o.y)).rgb) * 0.15;
  vec3 lampColour = vec3(1.1, 1.0, 0.8);
  vec3 lit = 1.0 - uLamp.w * lampColour + lampColour * uLamp.w * l * 2.0;
  vec3 peak = max(l * 2.0 - vec3(1.0), vec3(0.0)) * lampColour * uFine.y;
  float jump = abs(texture2D(uField, uv + vec2(uEdgeStep.x, 0.0)).g - texture2D(uField, uv - vec2(uEdgeStep.x, 0.0)).g)
             + abs(texture2D(uField, uv + vec2(0.0, uEdgeStep.y)).g - texture2D(uField, uv - vec2(0.0, uEdgeStep.y)).g);
  col = col * lit + peak + broken * (f.g - 0.42) * uLook.w + smoothstep(0.15, 0.7, jump) * broken * uFine.z;
  if (uWords.z > uWords.x) {
    vec2 out_ = max(max(uWords.xy - uv, uv - uWords.zw), vec2(0.0)) * uBox;
    float keep = 1.0 - smoothstep(0.0, max(14.0, uBox.y * 0.16), length(out_));
    col = mix(col, uSlab + (clamp(col, 0.0, 1.0) - uSlab) * 0.26, keep * broken);
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ---- small WebGL helpers --------------------------------------------------------------------

const screen = document.createElement('canvas');     // one hidden drawing surface for all panes
let gl = null, progs = {}, parallel = null, aim = null;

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
    q.u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(q.p, a.name), type: a.type, list: a.size > 1, unit: a.type === gl.SAMPLER_2D ? unit++ : -1 };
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
function layer(w, h, colour) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  const t = { tex: texture(w, h), fb: gl.createFramebuffer(), w, h };
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  gl.clearColor(...(colour || [0, 0, 0, 1]));
  gl.clear(gl.COLOR_BUFFER_BIT);
  return t;
}
const drop = t => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };
function upload(tex, source, flip) {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!flip);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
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
    else gl.uniform4fv(s.at, v);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- panes ----------------------------------------------------------------------------------

const panes = [];
let wallColour = [1, 1, 1];

const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function colour(text) {                    // any CSS colour to three numbers
  probe.canvas.width = probe.canvas.height = 1;
  probe.fillStyle = '#ffffff'; probe.fillStyle = text; probe.fillRect(0, 0, 1, 1);
  return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v / 255);
}

function addPane(el, picture) {
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  if (picture) el.append(cv); else el.prepend(cv);
  const pane = {
    el, cv, ctx: cv.getContext('2d'), w: 0, h: 0, dpr: 1, cut: [1, 0, 1, 1], words: [0, 0, 0, 0], glass: [1, 1, 1], slab: [1, 1, 1],
    seed: +(el.dataset.seed || (panes.length * 7 + 3) % 97), living: el.hasAttribute('data-living'),
    touch: 0, touchGoal: 0, lamp: [40, 10], seen: false, dirty: true, cracks: [], calm: 99, lay: null, picture: picture || null,
  };
  panes.push(pane);
  el.glassPane = pane;
  measure(pane);
  looking.observe(el);
  sizes.observe(el);
  el.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') pane.touchGoal = 1; aimLamp(pane, e); });
  el.addEventListener('pointermove', e => aimLamp(pane, e), { passive: true });
  el.addEventListener('pointerleave', () => { pane.touchGoal = el.matches(':focus-visible') ? 1 : 0; });
  el.addEventListener('focus', () => { if (el.matches(':focus-visible')) { pane.lamp = [pane.w * 0.8, pane.h * 0.3]; pane.touchGoal = 1; } });
  el.addEventListener('blur', () => { pane.touchGoal = 0; });
  return pane;
}
function aimLamp(pane, e) {
  const r = pane.el.getBoundingClientRect();
  pane.lamp = [e.clientX - r.left, e.clientY - r.top];
  if (pane.touch > 0) pane.dirty = true;
}

// finds the words and splits the pane into whole tiles
function measure(pane) {
  const r = pane.el.getBoundingClientRect(), words = pane.el.querySelector('[data-words], span'), css = getComputedStyle(pane.el);
  pane.w = r.width; pane.h = r.height;
  if (!pane.w || !pane.h) return;
  pane.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.2e6 / (pane.w * pane.h)));
  const w = Math.max(1, Math.round(pane.w * pane.dpr)), h = Math.max(1, Math.round(pane.h * pane.dpr));
  if (pane.cv.width !== w || pane.cv.height !== h) { pane.cv.width = w; pane.cv.height = h; freeGlass(pane); }
  const rows = Math.max(1, +pane.el.dataset.rows || 1), tileH = pane.h / rows, n = Math.max(1, Math.round(pane.w / (tileH * 4 / 9)));
  pane.cut = [pane.w / n, pane.seed, clamp(tileH * 0.006, 0.6, 1.1), tileH];
  if (words) {
    const t = words.getBoundingClientRect(), room = Math.max(6, pane.h * 0.05);
    pane.words = [t.left - r.left - room, t.top - r.top, t.right - r.left + room, t.bottom - r.top];
  } else pane.words = [0, 0, 0, 0];
  pane.glass = colour(css.getPropertyValue('--glass').trim() || '#5b6cff');
  pane.slab = colour(css.getPropertyValue('--slab').trim() || css.backgroundColor);
  pane.dirty = true;
}

const looking = new IntersectionObserver(list => { for (const e of list) { const p = e.target.glassPane; p.seen = e.isIntersecting; if (p.seen) p.dirty = true; } }, { rootMargin: '80px' });
const sizes = new ResizeObserver(list => { for (const e of list) measure(e.target.glassPane); });

// ---- cracks ---------------------------------------------------------------------------------

function addCrack(pane, x, y) {            // x, y in CSS px inside the pane
  const between = (a, b) => a + (b - a) * Math.random(), turn = () => between(0, 2 * Math.PI);
  const size = FEEL.reach * Math.max(pane.w, pane.h) * between(0.9, 1.1), flat = clamp(pane.h / pane.w * 1.5, 0.42, 1);
  const c = { x, y, size, flat, t0: performance.now() / 1000, front: 0, life: 1, fade: null, rays: [], seeds: [] };
  const full = clamp(Math.sqrt(pane.w * pane.h) / 260, 0.45, 1);      // small panes break into fewer pieces
  const first = turn(), n = Math.round(11 * full);
  for (let i = 0; i < n; i++) c.rays.push({ a: first + (i + between(-0.32, 0.32)) / n * 2 * Math.PI, long: size * between(0.45, 1) });
  for (const [far, most] of [[0.1, 4], [0.24, 6], [0.42, 7], [0.64, 7], [0.84, 6]]) {
    const t = turn(), count = Math.max(2, Math.round(most * full));
    for (let i = 0; i < count; i++) {
      const a = t + (i + between(-0.3, 0.3)) / count * 2 * Math.PI, d = size * (far + between(-0.05, 0.05));
      c.seeds.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * flat, d, whole: false, born: null });
    }
  }
  const t = turn();
  for (let i = 0; i < 12; i++) {
    const a = t + (i + between(-0.25, 0.25)) / 12 * 2 * Math.PI, d = size * between(1.02, 1.25);
    c.seeds.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * flat, d, whole: true });
  }
  pane.cracks = [c];                       // one crack per pane: a new tap breaks it afresh
  pane.calm = 0;
  if (!pane.lay) {
    const res = Math.min(1, Math.sqrt(7e5 / (pane.cv.width * pane.cv.height))), w = pane.cv.width * res, h = pane.cv.height * res;
    pane.lay = { page: layer(pane.cv.width, pane.cv.height), field: layer(w, h, [0.36, 0.5, 0, 1]), spare: layer(w, h, [0.36, 0.5, 0, 1]), light: layer(w / 2, h / 2) };
  }
}
function freeGlass(pane) {
  if (pane.lay) for (const k in pane.lay) drop(pane.lay[k]);
  pane.lay = null; pane.cracks = []; pane.calm = 99;
}

function growCracks(pane, now) {
  const rays = [], seeds = [];
  for (const c of pane.cracks) {
    const k = clamp((now - c.t0) / FEEL.crackSeconds, 0, 1);
    c.front = c.size * (1 - Math.pow(1 - k, 3));
    if (c.fade === null && now - c.t0 > FEEL.healSeconds) c.fade = now;
    c.life = c.fade === null ? 1 : 1 - clamp((now - c.fade) / 0.8, 0, 1);
    if (k < 1 || c.fade !== null) pane.calm = 0;
    for (const r of c.rays) { const d = Math.min(r.long, c.front); rays.push(c.x, c.y, c.x + Math.cos(r.a) * d, c.y + Math.sin(r.a) * d * c.flat); }
    for (const s of c.seeds) {
      if (!s.whole && s.born === null && s.d <= c.front) s.born = now;
      const snap = s.whole || s.born === null ? 0 : clamp((now - s.born) / 0.12, 0, 1);
      if (s.born !== null && !s.whole && snap < 1) pane.calm = 0;
      seeds.push(s.x, s.y, snap * c.life, 1);
    }
  }
  pane.cracks = pane.cracks.filter(c => c.life > 0);
  return { rays, seeds };
}

// ---- one pane, one picture ------------------------------------------------------------------

let tiles = null, tilesBefore = null, mist = null, packed = null, tilesReady = false;
const ART = [8, 4];

function paint(pane, now) {
  const size = [pane.cv.width, pane.cv.height];
  if (screen.width < size[0] || screen.height < size[1]) { screen.width = Math.max(screen.width, size[0]); screen.height = Math.max(screen.height, size[1]); }
  const art = () => ({
    uBox: [pane.w, pane.h], uTiles: tiles, uMist: mist, uGlass: pane.glass, uSlab: pane.slab, uWall: wallColour, uCut: pane.cut, uWords: pane.words,
    uFeel: [pane.touch, now, pane.lamp[0], pane.lamp[1]], uArt: ART,
  });
  if (pane.cracks.length && pane.lay) {
    const L = pane.lay, grown = growCracks(pane, now);
    if (pane.picture) { if (!pane.still) { upload(L.page.tex, pane.picture, true); pane.still = true; } } else draw('tile', L.page, null, art());
    const unit = Math.max(Math.min(pane.w, pane.h), 320) / 1000, scale = L.field.w / pane.w;
    if (pane.calm < 12) {
      for (let i = 0; i < grown.rays.length; i++) grown.rays[i] *= scale / L.field.h;
      for (let i = 0; i < grown.seeds.length; i += 4) { grown.seeds[i] *= scale / L.field.h; grown.seeds[i + 1] *= scale / L.field.h; }
      draw('field', L.spare, null, { uPrev: L.field, uRays: grown.rays, uSeeds: grown.seeds, uCount: [grown.rays.length / 4, grown.seeds.length / 4], uSlope: [4, 0.36, 0.4, L.field.h] });
      [L.field, L.spare] = [L.spare, L.field];
      draw('light', L.light, null, { uField: L.field, uEdgeStep: [1 / L.light.w, 1 / L.light.h], uBend: [40 * unit * L.light.w / pane.w, 0.4, 0.5] });
      pane.calm++;
    }
    const g = pane.picture ? [0.10, 0.36, 0.4, 0.10] : [0.17, 0.36, 0.5, 0.34];
    draw('glass', null, size, {
      uField: L.field, uLight: L.light, uPage: L.page, uEdgeStep: [Math.max(unit, 0.7) / pane.w, Math.max(unit, 0.7) / pane.h],
      uLook: [g[0] * Math.max(Math.min(pane.w, pane.h), 260) * 1.19 / pane.w, g[1], g[2], g[3]],
      uLamp: [0.15, 0.1, 40 * unit / pane.h / 0.7 * 0.5, 0.42], uFine: [3 * unit * pane.dpr, 0.5, 0.3], uBox: [pane.w, pane.h], uSlab: pane.slab,
      uWords: pane.picture ? [0, 0, 0, 0] : [pane.words[0] / pane.w, 1 - pane.words[3] / pane.h, pane.words[2] / pane.w, 1 - pane.words[1] / pane.h],
    });
    if (!pane.cracks.length) { freeGlass(pane); pane.dirty = true; pane.still = false; if (pane.onHealed) pane.onHealed(); }
  } else if (!pane.picture) draw('tile', null, size, art());
  else { pane.ctx.clearRect(0, 0, size[0], size[1]); return; }
  pane.ctx.drawImage(screen, 0, screen.height - size[1], size[0], size[1], 0, 0, size[0], size[1]);
}

// ---- the loop: draws a pane only when something in it changed -------------------------------

let last = 0, video = null, frameNew = false, frameSource = null, ease = 0;
function tick(ms) {
  requestAnimationFrame(tick);
  if (!gl || gl.isContextLost() || ms - last < 12) return;
  const now = performance.now() / 1000, dt = Math.min(0.1, (ms - last) / 1000);
  last = ms;
  if (!['unpack', 'copy', 'tile'].every(built)) return;
  if (frameNew && frameSource) {
    upload(packed, frameSource);
    draw('unpack', tilesBefore, null, { uTex: packed, uPrev: tiles, uEase: ease });
    [tiles, tilesBefore] = [tilesBefore, tiles];
    draw('copy', mist, null, { uTex: tiles });
    frameNew = false; ease = 0.55;
    if (!tilesReady) { tilesReady = true; for (const p of panes) p.dirty = true; document.documentElement.classList.add('glass-ready'); }
    for (const p of panes) if (p.seen && (p.living || p.touch > 0.02)) p.dirty = true;
  }
  if (!tilesReady) return;
  for (const p of panes) {
    if (Math.abs(p.touchGoal - p.touch) > 0.004) { p.touch += (p.touchGoal - p.touch) * (1 - Math.pow(0.8, dt * 60)); p.dirty = true; }
    if (!p.seen || !(p.dirty || p.cracks.length) || !p.w) continue;
    p.dirty = false;
    paint(p, now);
  }
}

// ---- tapping --------------------------------------------------------------------------------

function crack(el, e) {
  const pane = el.glassPane;
  if (!pane || !gl || !tilesReady || !['field', 'light', 'glass'].every(built)) return false;
  const r = el.getBoundingClientRect(), by = e && (e.clientX || e.clientY);
  addCrack(pane, by ? clamp(e.clientX - r.left, 0, r.width) : pane.w * 0.5, by ? clamp(e.clientY - r.top, 0, r.height) : pane.h * 0.5);
  return true;
}

document.addEventListener('click', e => {
  const el = e.target.closest('.glass');
  if (!el) return;
  const broke = crack(el, e);
  const link = el.closest('a[href]');
  if (!link || !broke || calm || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || link.target === '_blank') return;
  const to = new URL(link.href, location.href);
  if (!/^https?:$/.test(to.protocol)) return;                              // mail links open at once
  e.preventDefault();
  const room = to.pathname === location.pathname && to.hash && document.getElementById(to.hash.slice(1));
  if (room) {                                                              // a door on the same page: crack, then walk there
    setTimeout(() => { history.pushState(null, '', to.hash); room.scrollIntoView({ behavior: 'smooth' }); }, FEEL.openAfter * 700);
    return;
  }
  setTimeout(() => { location.href = link.href; }, FEEL.openAfter * 1000);
});
window.addEventListener('pageshow', e => { if (e.persisted) for (const p of panes) { freeGlass(p); p.touchGoal = 0; p.dirty = true; } });

// ---- start ----------------------------------------------------------------------------------

function startGL() {
  const opts = { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false };
  gl = screen.getContext('webgl2', opts) || screen.getContext('webgl', opts);
  if (!gl) return false;
  parallel = gl.getExtension('KHR_parallel_shader_compile');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  for (const [k, f] of [['unpack', UNPACK_FRAG], ['copy', COPY_FRAG], ['tile', TILE_FRAG], ['field', FIELD_FRAG], ['light', LIGHT_FRAG], ['glass', GLASS_FRAG]]) want(k, f);
  packed = texture(1, 1);
  tiles = layer(ART[0] * 44, ART[1] * 44); tilesBefore = layer(ART[0] * 44, ART[1] * 44); mist = layer(ART[0] * 11, ART[1] * 11);
  tilesReady = false; ease = 0;
  return true;
}
function loadTiles() {
  const img = new Image();
  img.onload = () => { if (!(video && frameSource === video)) { frameSource = img; frameNew = true; } };
  img.src = here + 'tiles-first.webp';
  if (calm || saving) return;
  video = document.createElement('video');
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: 'auto', src: here + 'tiles-loop.mp4' });
  video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
  const seen = () => { if (video.readyState >= 2 && !video.paused) { frameSource = video; frameNew = true; } };
  if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) { const next = () => { seen(); video.requestVideoFrameCallback(next); }; video.requestVideoFrameCallback(next); }
  else { let t = -1; setInterval(() => { if (video.currentTime !== t) { t = video.currentTime; seen(); } }, 33); }
  const play = () => { if (video.paused && !document.hidden) video.play().catch(() => {}); };
  play();
  window.addEventListener('pointerup', play, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) video.pause(); else play(); });
}

if (startGL()) {
  wallColour = colour(getComputedStyle(document.documentElement).getPropertyValue('--wall').trim() || '#ffffff');
  document.querySelectorAll('.glass').forEach(el => addPane(el));
  loadTiles();
  if (document.fonts) document.fonts.ready.then(() => panes.forEach(measure));
  screen.addEventListener('webglcontextlost', e => { e.preventDefault(); for (const p of panes) { p.lay = null; p.cracks = []; } });
  screen.addEventListener('webglcontextrestored', () => { startGL(); loadTiles(); });
  requestAnimationFrame(tick);
  window.glassTiles = {
    add: el => el.glassPane || addPane(el),
    // breaks the glass in front of a picture or video. answers false if this browser cannot draw glass
    breakPicture(el, picture, e) { if (!el.glassPane) addPane(el, picture).seen = true; el.glassPane.still = false; return crack(el, e); },
  };
}

})();
