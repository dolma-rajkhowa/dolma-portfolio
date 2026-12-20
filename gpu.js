// A small ray tracer for cut crystal lying on white paper.
// units: CSS pixels. x right, y down, z towards the eye. paper is z = 0
const MAXP = 47;

const VERT_FULL = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const COMMON = `
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPlanes;      // row = stone, column 0 = (count, top, -, -), then planes (n, d): inside where dot(n,p) <= d
uniform sampler2D uPage;        // what is printed on the paper
uniform sampler2D uLightMap;    // light arriving on the paper, with everything the stones did to it
uniform sampler2D uHello;       // hello, shining on the stones like a screen
uniform vec4 uBox;              // the visible part of the paper: x, y, w, h
uniform vec4 uMapBox;           // the part the light map covers
uniform vec3 uEye;              // where the eye is: x, y, distance
uniform float uWave;            // which slice of the spectrum this pass looks at
uniform float uIor, uFire;
uniform vec3 uAbsorb;
uniform float uHelloGain;
uniform mat3 uScreen;           // where the hello screen hangs
uniform vec4 uStudio;           // dome, flags, windows, how many hello screens
uniform float uEyeDark, uPageLod;

vec3 toLin(vec3 c){ return c * c * (c * 0.305306011 + 0.682171111) + c * 0.012522878; }

vec3 paperAt(vec2 q){
  vec2 uv = (q - uBox.xy) / uBox.zw;
  vec3 ink = any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) ? vec3(1.0) : toLin(textureLod(uPage, uv, uPageLod).rgb);
  vec2 lv = (q - uMapBox.xy) / uMapBox.zw;
  vec3 light = any(lessThan(lv, vec2(0.0))) || any(greaterThan(lv, vec2(1.0))) ? vec3(1.0) : textureLod(uLightMap, lv, 0.0).rgb;
  return ink * light;
}
float box(vec2 p, vec2 c, vec2 s, float soft){ vec2 d = abs(p - c) - s; return 1.0 - smoothstep(-soft, soft, max(d.x, d.y)); }

// the studio around the stones: the eye is dark, the tent is white, black flags cut the edges, hello hangs around as small screens
vec3 studio(vec3 d){
  float up = clamp(d.z, 0.0, 1.0);
  float az = atan(d.y, d.x), el = asin(up);           // az: 0 = right, pi/2 = down. el: 0 = horizon, pi/2 = straight up
  float c = mix(0.10, uStudio.x, smoothstep(0.10, 0.75, el)) * (1.0 - uEyeDark * smoothstep(1.22, 1.36, el));
  float flags = 0.0;
  for (int i = 0; i < 6; i++){ float a = -2.9 + float(i) * 1.047; float da = abs(mod(az - a + 3.14159265, 6.2831853) - 3.14159265); flags = max(flags, 1.0 - smoothstep(0.17, 0.20, da)); }
  c = mix(c, 0.01, flags * uStudio.y * (1.0 - smoothstep(1.0, 1.1, el)));
  float b = 0.0;
  b += 5.0 * box(vec2(az, el), vec2(-2.30, 0.78), vec2(0.26, 0.20), 0.012);
  b += 3.2 * box(vec2(az, el), vec2(-0.70, 0.62), vec2(0.07, 0.34), 0.010);
  b += 3.0 * box(vec2(az, el), vec2(1.20, 0.50), vec2(0.36, 0.045), 0.010);
  b += 3.0 * box(vec2(az, el), vec2(2.45, 0.70), vec2(0.045, 0.28), 0.010);
  b += 2.4 * box(vec2(az, el), vec2(0.25, 0.95), vec2(0.18, 0.05), 0.010);
  vec3 col = vec3(c + b * uStudio.z);
  vec2 g = vec2(az * 0.9549 + 0.35, el * 2.2 - 0.35), id = floor(g), f = fract(g);       // a ring of screens, some of them on
  float on = step(uStudio.w, 0.0) > 0.5 ? 0.0 : step(fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), uStudio.w);
  if (on > 0.5 && all(greaterThan(f, vec2(0.06))) && all(lessThan(f, vec2(0.94)))){ vec2 uv = vec2(fract(id.x * 0.37 + id.y * 0.21) * 0.8, 0.05) + f * vec2(0.20, 0.55); col = toLin(textureLod(uHello, uv, 0.0).rgb) * uHelloGain; }
  return col;
}
vec3 world(vec3 p, vec3 d){
  if (d.z < -0.0008){ vec2 q = p.xy - d.xy * (max(p.z, 0.0) / d.z); return paperAt(q); }
  return studio(d);
}
float fresnel(float ci, float ct, float n1, float n2){ float a = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct), b = (n1 * ct - n2 * ci) / (n1 * ct + n2 * ci); return 0.5 * (a * a + b * b); }

bool enter(int s, vec3 o, vec3 d, out float t, out vec3 n){
  int count = int(texelFetch(uPlanes, ivec2(0, s), 0).x);
  float tn = -1e9, tf = 1e9; n = vec3(0.0, 0.0, 1.0);
  for (int i = 1; i <= count; i++){
    vec4 p = texelFetch(uPlanes, ivec2(i, s), 0);
    float nd = dot(p.xyz, d), ds = p.w - dot(p.xyz, o);
    if (abs(nd) < 1e-7){ if (ds < 0.0) return false; continue; }
    float q = ds / nd;
    if (nd < 0.0){ if (q > tn){ tn = q; n = p.xyz; } } else tf = min(tf, q);
  }
  t = tn;
  return tn < tf && tf > 0.0;
}
void leave(int s, vec3 o, vec3 d, out float t, out vec3 n){
  int count = int(texelFetch(uPlanes, ivec2(0, s), 0).x);
  t = 1e9; n = vec3(0.0, 0.0, -1.0);
  for (int i = 1; i <= count; i++){
    vec4 p = texelFetch(uPlanes, ivec2(i, s), 0);
    float nd = dot(p.xyz, d);
    if (nd <= 1e-6) continue;
    float q = max(p.w - dot(p.xyz, o), 0.0) / nd;
    if (q < t){ t = q; n = p.xyz; }
  }
}
// wavelength slices: three at once, always adding up to white
vec3 hat(float s){ return max(vec3(0.0), 1.0 - 3.0 * abs(vec3(s) - vec3(1.0, 3.0, 5.0) / 6.0)); }
`;

const PAPER_FRAG = `#version 300 es
${COMMON}
uniform vec2 uRes, uJitter; out vec4 o;
void main(){ vec2 px = (vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) + uJitter) / uRes; o = vec4(paperAt(uBox.xy + px * uBox.zw), 1.0); }`;

const STONE_VERT = `#version 300 es
in vec3 aPos; uniform vec4 uBox; flat out int vS;
void main(){ vS = int(aPos.z + 0.5); vec2 p = (aPos.xy - uBox.xy) / uBox.zw; gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0); }`;

const STONE_FRAG = `#version 300 es
${COMMON}
uniform vec2 uRes, uJitter; uniform float uExpose; flat in int vS; out vec4 o;
void main(){
  vec2 px = uBox.xy + (vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) + uJitter) / uRes * uBox.zw;
  vec3 d = normalize(vec3((px - uEye.xy) / uEye.z, -1.0));
  float top = texelFetch(uPlanes, ivec2(0, vS), 0).y + 2.0;
  vec3 ro = vec3(px, 0.0) - d * (top / -d.z);
  float t; vec3 n;
  if (!enter(vS, ro, d, t, n)) discard;
  vec3 hit = ro + d * t, sum = vec3(0.0), weight = vec3(0.0);
  float ci = -dot(n, d);
  for (int k = 0; k < 3; k++){
    float s = (float(k) + uWave) / 3.0; vec3 w = hat(s); weight += w;
    float ior = uIor + (s - 0.5) * uFire;
    float e = 1.0 / ior, k2 = 1.0 - e * e * (1.0 - ci * ci), ct = sqrt(k2);
    float F = fresnel(ci, ct, 1.0, ior);
    vec3 got = F * studio(reflect(d, n)), thr = vec3(1.0 - F);
    vec3 rd = e * d + (e * ci - ct) * n, p = hit;
    for (int b = 0; b < 7; b++){
      float tt; vec3 m; leave(vS, p, rd, tt, m);
      p += rd * tt; thr *= exp(-uAbsorb * tt);
      float c1 = dot(m, rd), kk = 1.0 - ior * ior * (1.0 - c1 * c1);
      if (kk > 0.0){
        float c2 = sqrt(kk), f = fresnel(c1, c2, ior, 1.0);
        vec3 outd = ior * rd + (c2 - ior * c1) * m;
        got += thr * (1.0 - f) * world(p, outd);
        thr *= f;
      }
      if (max(thr.x, max(thr.y, thr.z)) < 0.012) break;
      rd = reflect(rd, m);
      if (b == 6) got += thr * 0.35;
    }
    sum += w * got;
  }
  o = vec4(sum / weight * uExpose, 1.0);
}`;

// light: shadows first (drawn as shapes), then photons that went through the stones land on the paper
const SHADE_VERT = `#version 300 es
in vec2 aPos; uniform vec4 uMapBox; void main(){ vec2 p = (aPos - uMapBox.xy) / uMapBox.zw; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const SHADE_FRAG = `#version 300 es
precision highp float; uniform vec3 uC; out vec4 o; void main(){ o = vec4(uC, 1.0); }`;

const PHOTON_VERT = `#version 300 es
${COMMON}
uniform int uStone, uCols; uniform vec4 uFrom; uniform vec3 uSun; uniform vec2 uShift; uniform float uPoint, uEnergy; out vec3 vC;
void main(){
  int id = gl_VertexID, k = id % 3, c = id / 3;
  vec2 g = vec2(float(c % uCols), float(c / uCols)) + uShift;
  int rows = int(uFrom.w); vec2 land = uFrom.xy + g * uFrom.z;
  gl_Position = vec4(9.0, 9.0, 0.0, 1.0); gl_PointSize = uPoint; vC = vec3(0.0);
  vec3 d = -uSun; float top = texelFetch(uPlanes, ivec2(0, uStone), 0).y + 2.0;
  vec3 o = vec3(land, 0.0) + uSun * (top / uSun.z);
  float t; vec3 n; if (!enter(uStone, o, d, t, n)) return;
  float s = (float(k) + uWave) / 3.0; vec3 w = hat(s) / (hat(uWave / 3.0) + hat((1.0 + uWave) / 3.0) + hat((2.0 + uWave) / 3.0));
  float ior = uIor + (s - 0.5) * uFire, e = 1.0 / ior, ci = -dot(n, d), ct = sqrt(1.0 - e * e * (1.0 - ci * ci));
  vec3 thr = vec3(1.0 - fresnel(ci, ct, 1.0, ior)), p = o + d * t, rd = e * d + (e * ci - ct) * n;
  for (int b = 0; b < 5; b++){
    float tt; vec3 m; leave(uStone, p, rd, tt, m); p += rd * tt; thr *= exp(-uAbsorb * tt);
    float c1 = dot(m, rd), kk = 1.0 - ior * ior * (1.0 - c1 * c1);
    if (kk > 0.0){
      float c2 = sqrt(kk); vec3 od = ior * rd + (c2 - ior * c1) * m; thr *= 1.0 - fresnel(c1, c2, ior, 1.0);
      if (od.z > -0.02) return;
      vec2 q = p.xy - od.xy * (max(p.z, 0.0) / od.z), v = (q - uMapBox.xy) / uMapBox.zw;
      gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0); vC = thr * w * uEnergy; return;
    }
    rd = reflect(rd, m);
  }
}`;
const PHOTON_FRAG = `#version 300 es
precision highp float; in vec3 vC; out vec4 o; void main(){ vec2 k = max(vec2(0.0), 1.0 - abs(gl_PointCoord * 2.0 - 1.0)); o = vec4(vC * k.x * k.y, 1.0); }`;

const MIX_FRAG = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uRes; uniform float uGain; out vec4 o; void main(){ o = vec4(texture(uTex, gl_FragCoord.xy / uRes).rgb * uGain, 1.0); }`;
const SHOW_FRAG = `#version 300 es
precision highp float; uniform sampler2D uTex; uniform vec2 uRes; out vec4 o;
vec3 toS(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){ o = vec4(toS(texture(uTex, gl_FragCoord.xy / uRes).rgb), 1.0); }`;

// ---- stones ----
const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
const turnRight = p => area(p) < 0 ? p.slice().reverse() : p;                 // y goes down, so positive area = clockwise on screen
const middle = p => { let x = 0, y = 0; for (const q of p) { x += q[0]; y += q[1]; } return [x / p.length, y / p.length]; };
function hull(pts) {
  pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.reverse()) { while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// poly: outline on the paper. high: thickness. crown: steps of [angle from flat, height] from the rim up. keel: the same underneath. tilt: [x, y]
function makeStone(poly, o) {
  poly = turnRight(poly);
  const c = o.centre || middle(poly), T = o.high, planes = [], lift = o.lift || 0, tilt = o.tilt || [0, 0];
  const edges = poly.map((p, i) => { const q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return { p, q, n: [(q[1] - p[1]) / l, -(q[0] - p[0]) / l], l }; });
  const add = (n, at) => { n = norm(n); planes.push([...n, n[0] * at[0] + n[1] * at[1] + n[2] * at[2]]); };
  add([o.table ? o.table[0] : 0, o.table ? o.table[1] : 0, 1], [c[0], c[1], T]);
  add([o.base ? o.base[0] : 0, o.base ? o.base[1] : 0, -1], [c[0], c[1], 0]);
  for (const e of edges) {
    add([e.n[0], e.n[1], 0], [...e.p, 0]);
    let h = T - (o.crown || []).reduce((s, k) => s + k[1], 0), inset = 0;
    for (const [deg, up] of o.crown || []) { const a = deg * Math.PI / 180; add([e.n[0] * Math.sin(a), e.n[1] * Math.sin(a), Math.cos(a)], [e.p[0] - e.n[0] * inset, e.p[1] - e.n[1] * inset, h]); h += up; inset += up / Math.tan(a); }
    let k = (o.keel || []).reduce((s, q) => s + q[1], 0), ins = 0;
    for (const [deg, dn] of o.keel || []) { const a = deg * Math.PI / 180; add([e.n[0] * Math.sin(a), e.n[1] * Math.sin(a), -Math.cos(a)], [e.p[0] - e.n[0] * ins, e.p[1] - e.n[1] * ins, k]); k -= dn; ins += dn / Math.tan(a); }
  }
  if (o.corners) for (let i = 0; i < edges.length; i++) {                      // small facets where two sides meet
    const a = edges[i], b = edges[(i + 1) % edges.length], n = norm([a.n[0] + b.n[0], a.n[1] + b.n[1]]), v = a.q, r = o.corners[1], w = o.corners[0] * Math.PI / 180;
    add([n[0] * Math.sin(w), n[1] * Math.sin(w), Math.cos(w)], [v[0] - n[0] * r, v[1] - n[1] * r, T * (o.corners[2] || 0.72)]);
  }
  for (const f of o.facets || []) add(f.n, f.at);
  // tilt and lift: turn every plane around the middle of the stone
  if (tilt[0] || tilt[1] || lift) {
    const [ax, ay] = tilt, cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), low = o.lift === undefined ? Math.max(...poly.map(p => Math.abs((p[0] - c[0]) * sy) + Math.abs((p[1] - c[1]) * sx))) : lift;
    const R = ([x, y, z]) => { const y1 = y * cx - z * sx, z1 = y * sx + z * cx; return [x * cy + z1 * sy, y1, -x * sy + z1 * cy]; };
    for (const p of planes) { const n = R(p), at = [p[0] * p[3], p[1] * p[3], p[2] * p[3]], rel = R([at[0] - c[0], at[1] - c[1], at[2]]), w = [rel[0] + c[0], rel[1] + c[1], rel[2] + low]; const d = n[0] * w[0] + n[1] * w[1] + n[2] * w[2]; p[0] = n[0]; p[1] = n[1]; p[2] = n[2]; p[3] = d; }
    return { poly, planes, top: T + 2 * low + 4, T, c, inset: insetOf(o) };
  }
  return { poly, planes, top: T, T, c, inset: insetOf(o) };
}
const insetOf = o => (o.crown || []).reduce((s, [d, h]) => s + h / Math.tan(d * Math.PI / 180), 0);

// ---- drawing ----
function Crystal(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('no webgl2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float targets');
  gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_float_blend');
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), t = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = { at: gl.getUniformLocation(p, a.name), type: a.type, unit: a.type === gl.SAMPLER_2D ? t++ : -1 }; }
    return { p, u, pos: gl.getAttribLocation(p, 'aPos') };
  };
  const P = { paper: program(VERT_FULL, PAPER_FRAG), stone: program(STONE_VERT, STONE_FRAG), shade: program(SHADE_VERT, SHADE_FRAG), photon: program(PHOTON_VERT, PHOTON_FRAG), mix: program(VERT_FULL, MIX_FRAG), show: program(VERT_FULL, SHOW_FRAG) };
  const set = (q, vals) => { gl.useProgram(q.p); for (const k in vals) { const s = q.u[k], v = vals[k]; if (!s) continue; switch (s.type) { case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + s.unit); gl.bindTexture(gl.TEXTURE_2D, v.tex || v); gl.uniform1i(s.at, s.unit); break; case gl.FLOAT: gl.uniform1f(s.at, v); break; case gl.INT: gl.uniform1i(s.at, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(s.at, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(s.at, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(s.at, v); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(s.at, false, v); break; } } };
  const tex = (w, h, inner, fmt, type, data, filter) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, data); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const target = (w, h) => { const t = { tex: tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR), w, h, fb: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0); return t; };
  const picture = src => { const t = tex(1, 1, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); return t; };
  const buf = gl.createBuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const feed = (q, data, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(q.pos); gl.vertexAttribPointer(q.pos, n, gl.FLOAT, false, 0, 0); };
  const bare = () => { for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i); };
  return { gl, P, set, tex, target, picture, feed, bare };
}

// One finished picture of a scene. s: { w, h, d (sharpness), stones, page (canvas), hello (image), sun, eye, samples, look }
function render(C, s) {
  const { gl, P, set } = C, L = Object.assign({ ior: 1.6, fire: 0.05, absorb: [0.0006, 0.0003, 0.0002], helloGain: 1.2, screen: null, studio: [0.95, 1, 1, 0], soft: 0.05, mapScale: 1, density: 0.5 }, s.look);
  const W = Math.round(s.w * s.d), H = Math.round(s.h * s.d), pad = s.pad || 60, map = [-pad, -pad, s.w + 2 * pad, s.h + 2 * pad], mw = Math.round(map[2] * L.mapScale), mh = Math.round(map[3] * L.mapScale);
  const rows = s.stones.length, data = new Float32Array((MAXP + 1) * 4 * Math.max(1, rows));
  s.stones.forEach((q, i) => { const n = Math.min(MAXP, q.planes.length); data.set([n, q.top, 0, 0], i * (MAXP + 1) * 4); for (let k = 0; k < n; k++) data.set(q.planes[k], (i * (MAXP + 1) + k + 1) * 4); });
  const planes = C.tex(MAXP + 1, Math.max(1, rows), gl.RGBA32F, gl.RGBA, gl.FLOAT, data, gl.NEAREST);
  const page = C.picture(s.page), hello = C.picture(s.hello), light = C.target(mw, mh), one = C.target(W, H), all = C.target(W, H), all2 = C.target(mw, mh);
  const eye = s.eye || [s.w / 2, s.h / 2, 4200], base = norm(s.sun || [-0.55, -0.62, 0.85]);
  const common = { uPlanes: planes, uPage: page, uHello: hello, uBox: [0, 0, s.w, s.h], uMapBox: map, uEye: eye, uIor: L.ior, uFire: L.fire, uAbsorb: L.absorb, uHelloGain: L.helloGain, uScreen: L.screen || [1, 0, 0, 0, 1, 0, 0, 0, 1], uStudio: L.studio, uEyeDark: L.eyeDark === undefined ? 1 : L.eyeDark, uExpose: L.expose || 1 };
  const rnd = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  for (let n = 0; n < s.samples; n++) {
    const a = rnd(n + 1, 2), b = rnd(n + 1, 3), wave = rnd(n + 1, 5), ang = 2 * Math.PI * rnd(n + 1, 7), rad = L.soft * Math.sqrt(rnd(n + 1, 11)), sun = norm([base[0] + Math.cos(ang) * rad, base[1] + Math.sin(ang) * rad, base[2]]);
    // light on the paper
    gl.bindFramebuffer(gl.FRAMEBUFFER, light.fb); gl.viewport(0, 0, mw, mh); gl.disable(gl.BLEND); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const amb = L.ambient === undefined ? 0.42 : L.ambient; set(P.shade, { uMapBox: map, uC: [amb, amb, amb] });
    for (const q of s.stones) {
      const off = z => [-sun[0] / sun[2] * z, -sun[1] / sun[2] * z], ins = q.poly.map(p => { const k = Math.min(0.9, q.inset / (Math.hypot(p[0] - q.c[0], p[1] - q.c[1]) || 1)); return [p[0] + (q.c[0] - p[0]) * k, p[1] + (q.c[1] - p[1]) * k]; });
      const lo = off(q.top - q.T), mid = off(q.top - q.inset), hi = off(q.top), h = hull([...q.poly, ...q.poly.map(p => [p[0] + mid[0], p[1] + mid[1]]), ...ins.map(p => [p[0] + hi[0], p[1] + hi[1]])]);
      C.feed(P.shade, h.flat(), 2); gl.drawArrays(gl.TRIANGLE_FAN, 0, h.length);
    }
    C.bare(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    s.stones.forEach((q, i) => {
      const off = [-sun[0] / sun[2] * q.top, -sun[1] / sun[2] * q.top], xs = q.poly.map(p => p[0]), ys = q.poly.map(p => p[1]);
      const x0 = Math.min(...xs) + Math.min(0, off[0]) - 2, y0 = Math.min(...ys) + Math.min(0, off[1]) - 2, x1 = Math.max(...xs) + Math.max(0, off[0]) + 2, y1 = Math.max(...ys) + Math.max(0, off[1]) + 2;
      const drop = L.drop || 1.6, step = drop / L.mapScale, cols = Math.max(1, Math.ceil((x1 - x0) / step)), rws = Math.max(1, Math.ceil((y1 - y0) / step)), pt = 2 * drop;
      set(P.photon, { ...common, uLightMap: page, uStone: i, uCols: cols, uFrom: [x0, y0, step, rws], uSun: sun, uShift: [a, b], uWave: wave, uPoint: pt, uEnergy: 1 - amb });
      gl.drawArrays(gl.POINTS, 0, cols * rws * 3);
    });
    gl.disable(gl.BLEND);
    let lit = light;
    if (L.settle) { gl.bindFramebuffer(gl.FRAMEBUFFER, all2.fb); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (n + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); set(P.mix, { uTex: light, uRes: [mw, mh], uGain: 1 }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); lit = all2; }
    // the picture
    const jit = [(a - 0.5) * 1.1, (b - 0.5) * 1.1], view = { ...common, uLightMap: lit, uRes: [W, H], uJitter: jit, uWave: wave };
    gl.bindFramebuffer(gl.FRAMEBUFFER, one.fb); gl.viewport(0, 0, W, H);
    set(P.paper, view); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const tri = []; s.stones.forEach((q, i) => { const m = 3 + q.top * 0.25, c = q.c, o = q.poly.map(p => { const l = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1; return [p[0] + (p[0] - c[0]) / l * m * 1.6, p[1] + (p[1] - c[1]) / l * m * 1.6]; }); for (let k = 1; k < o.length - 1; k++) tri.push(...o[0], i, ...o[k], i, ...o[k + 1], i); });
    if (tri.length) { set(P.stone, view); C.feed(P.stone, tri, 3); gl.drawArrays(gl.TRIANGLES, 0, tri.length / 3); C.bare(); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, all.fb); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / (n + 1)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    set(P.mix, { uTex: one, uRes: [W, H], uGain: 1 }); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
  }
  gl.canvas.width = W; gl.canvas.height = H; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); set(P.show, { uTex: all, uRes: [W, H] }); gl.drawArrays(gl.TRIANGLES, 0, 3);
  for (const t of [light, one, all, all2]) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } for (const t of [planes, page, hello]) gl.deleteTexture(t);
  return gl.getError();
}

// her crack: rays through the point of impact and a web of cells around it (same numbers as the hello patch), as real pieces of glass
const seededR = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function clip(poly, nx, ny, d) {                 // keeps the side where n.p <= d
  const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = nx * a[0] + ny * a[1] - d, db = nx * b[0] + ny * b[1] - d; if (da <= 0) out.push(a); if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out;
}
const tidy = p => { const o = []; for (const q of p) { const l = o[o.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 0.35) o.push(q); } while (o.length > 1 && Math.hypot(o[0][0] - o[o.length - 1][0], o[0][1] - o[o.length - 1][1]) < 0.35) o.pop(); return o; };
function shatter(poly, x, y, size, rnd, g = { raysPerCrack: 10, webShards: 10 }) {
  const between = (a, b) => a + (b - a) * rnd(), seeds = [];
  for (const [far, n] of [[0.2, 4], [0.45, 5], [0.75, 5]]) { const count = Math.max(1, Math.round(n * g.webShards / 14)), turn = between(0, 6.283); for (let i = 0; i < count; i++) { const a = turn + (i + between(-0.3, 0.3)) / count * 6.283, d = size * (far + between(-0.06, 0.06)); seeds.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); } }
  const turn = between(0, 6.283); for (let i = 0; i < 9; i++) { const a = turn + (i + between(-0.25, 0.25)) / 9 * 6.283, d = size * between(1, 1.35); seeds.push([x + Math.cos(a) * d, y + Math.sin(a) * d]); }
  const rays = []; for (let i = 0; i < g.raysPerCrack; i++) rays.push({ a: (i + between(-0.42, 0.42)) / g.raysPerCrack * Math.PI, ahead: size * between(0.45, 1.15), behind: size * between(0.45, 1.15) });
  let cells = seeds.map(s => { let p = poly; for (const t of seeds) if (t !== s && p.length > 2) { const nx = t[0] - s[0], ny = t[1] - s[1]; p = clip(p, nx, ny, (t[0] * t[0] + t[1] * t[1] - s[0] * s[0] - s[1] * s[1]) / 2); } return p; }).filter(p => p.length > 2);
  for (const r of rays) { const dx = Math.cos(r.a), dy = Math.sin(r.a), nx = -dy, ny = dx, d = nx * x + ny * y, next = []; for (const c of cells) { const m = middle(c), along = (m[0] - x) * dx + (m[1] - y) * dy; if (along > r.ahead || along < -r.behind) { next.push(c); continue; } const a = clip(c, nx, ny, d), b = clip(c, -nx, -ny, -d); if (a.length > 2) next.push(a); if (b.length > 2) next.push(b); } cells = next; }
  return cells.map(tidy).filter(p => p.length > 2 && Math.abs(area(p)) > 5);
}
function pieces(poly, x, y, size, rnd, o) {
  const T = o.high, k = o.k === undefined ? 1 : o.k;
  return shatter(poly, x, y, size, rnd).map(p => {
    const c = middle(p), a = Math.sqrt(Math.abs(area(p))), b = Math.min(o.bevel || T * 0.45, a * 0.16) * k, dx = c[0] - x, dy = c[1] - y, l = Math.hypot(dx, dy) || 1, away = (o.gap || 0.8) * k * (0.4 + rnd());
    const q = p.map(v => [v[0] + dx / l * away, v[1] + dy / l * away]), tl = (o.lean || 0.09) * k;
    return makeStone(q, { high: T * (0.86 + rnd() * 0.28), crown: b > 0.15 ? [[o.angle || 48, b]] : [], keel: b > 0.15 ? [[o.angle2 || 52, b * 0.7]] : [], table: [(rnd() - 0.5) * 2 * (o.table || 0.22) * k, (rnd() - 0.5) * 2 * (o.table || 0.22) * k], tilt: [(rnd() - 0.5) * 2 * tl, (rnd() - 0.5) * 2 * tl] });
  });
}
const rect = (x, y, w, h, r = 0) => r ? [[x + r, y], [x + w - r, y], [x + w, y + r], [x + w, y + h - r], [x + w - r, y + h], [x + r, y + h], [x, y + h - r], [x, y + r]] : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// runs on her laptop: how long the shaders take to prepare, and how long one picture takes
window.gpuTest = async () => {
  const out = {}, cv = document.createElement('canvas'), t0 = performance.now(); const C = Crystal(cv); const gl = C.gl; out.prepareMs = Math.round(performance.now() - t0);
  const w = 1612, h = 500, page = document.createElement('canvas'); page.width = w * 1.5; page.height = h * 1.5; const x = page.getContext('2d'); x.scale(1.5, 1.5); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = '#000'; x.font = '400 300px Arial'; x.fillText('portfolio', 40, 320);
  const blob = (cx, cy, r, n, seed) => { let s = seed; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; const p = []; const a0 = R() * 6.28; for (let i = 0; i < n; i++) { const a = a0 + (i + (R() - .5) * .55) / n * 6.283, k = r * (.82 + R() * .3); p.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]); } return hull(p); };
  const gem = [makeStone(blob(943, 232, 172, 8, 11), { high: 118, crown: [[54, 44], [30, 16]], keel: [[42, 40]], corners: [44, 10, .7], table: [.02, -.03] }), makeStone(blob(1213, 338, 74, 7, 23), { high: 60, crown: [[54, 22], [30, 9]], keel: [[42, 20]], corners: [44, 5, .7] })];
  const look = { fire: .1, ambient: .48, soft: .05, mapScale: 1, absorb: [.0007, .0006, .0004], studio: [1.1, 1, 1, 0] };
  const run = (name, s) => { const px = new Uint8Array(4); const a = []; for (let i = 0; i < 7; i++) { const t = performance.now(); render(C, s); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); } out[name + 'First'] = +a[0].toFixed(1); out[name] = +a.slice(2).sort((p, q) => p - q)[2].toFixed(1); };
  run('opening1', { w, h, d: 1.5, stones: gem, page, hello: page, samples: 1, look, pad: 120 }); run('opening5', { w, h, d: 1.5, stones: gem, page, hello: page, samples: 5, look, pad: 120 });
  const rnd = seededR(3), P = pieces(rect(0, 0, 214, 64), 130, 30, 120, rnd, { high: 7 }); const bp = document.createElement('canvas'); bp.width = 428; bp.height = 128; run('button4', { w: 214, h: 64, d: 1.5, stones: P, page: bp, hello: bp, samples: 4, look, pad: 30 });
  const Q = pieces(rect(0, 0, 1100, 620), 600, 300, 420, rnd, { high: 16 }); const wp = document.createElement('canvas'); wp.width = 1650; wp.height = 930; run('artwork1', { w: 1100, h: 620, d: 1.5, stones: Q, page: wp, hello: bp, samples: 1, look, pad: 40 }); out.pieces = [P.length, Q.length];
  const e = gl.getExtension('WEBGL_debug_renderer_info'); out.gpu = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''; out.err = gl.getError(); return out;
};
