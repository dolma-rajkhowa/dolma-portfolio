/* hello, through glass
   The cover of dolma-rajkhowa.github.io/dolma-portfolio
   Artwork, video and look by Dolma Rajkhowa (Vodra).

   You never need to edit this file. The look lives in hello-look.js:
   tune it on the board in the p5 sketch, press "Copy P", paste it there.
   Page choices (opening crack, word size, files) are in PAGE just below.
*/
(() => {
'use strict';

const PAGE = {
  openingCrack: true,       // crack the glass once by itself when the page opens. false = only when touched
  openingDelay: 1.1,        // seconds before that first crack
  openingAt: [-0.18, 0.2],  // where it lands: 0,0 is the middle of "hello", 1 = the artwork's full width / height
  openingSeed: 21,          // which crack shape opens the page. Any whole number gives a different one
  lift: 0.045,              // how far "hello" sits above the middle of the screen (share of screen height)
  phoneZoom: 1.34,          // how much bigger "hello" gets on tall, narrow screens
  maxPixels: 4.2e6,         // sharpness limit, so big screens stay smooth
};

// Where hello-still.webp sits inside the full 16:9 artwork: left, top, right, bottom (0 to 1)
const PICTURE = [193 / 1258.5, 190.95 / 707.9, 1065 / 1258.5, 518.95 / 707.9];

// The look was tuned in the p5 preview pane, 1263 x 1057 real pixels. Edge lines and glass are sized
// from that, so the page looks the same as the pane on a phone, a laptop or a 4K screen.
const REF = { w: 1263, aspect: 1263 / 1057, density: 1.5 };

const COMP_OPS = ['Over','Under','Add','Subtract','Subtractive','Multiply','Divide','Screen','Overlay','Hard Light','Soft Light','Linear Light','Vivid Light','Pin Light','Hard Mix','Dodge','Burn Color','Burn Linear','Difference','Exclude','Chroma Difference','Luminance Difference','Maximum','Minimum','Average','Brightest','Dimmest','Lighter Color','Darker Color','Negate','Inverse','Reflect','Glow','Heat','Freeze','Atop','Inside','Outside','Xor','Inside Luminance','Outside Luminance','Stencil Luminance','Color','Hue'];
const EXTEND = ['Hold','Zero','Repeat','Mirror'];
const LIMIT_OP = ['Off','Clamp','Loop','Zig Zag'];
const QUANT_OP = ['Off','Floor','Round','Ceiling'];
const CHANNELS = ['Luminance','Red','Green','Blue','Alpha','RGB Avg','RGB Max'];
const DISP_CH = ['Red','Green','Blue','Alpha','None'];
const EMBOSS = ['Prev & Cur','Cur & Next','Prev & Next'];
const ASCII_SETS = ['Dense','Blocks','Binary','Glitch'];
const ASCII_COLOR = ['Original','Tint','Mono'];
const MAX_RAYS = 64, MAX_SEEDS = 96;

const idx = (list, v) => Math.max(0, list.indexOf(v));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rad = d => d * Math.PI / 180;
const rgb = h => { const n = parseInt((h || '#ffffff').slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const on = v => v ? 1 : 0;

// ---- Shaders: the same ones as in the p5 sketch ----
const TD_GLSL_COMMON = `
float tdLuma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float tdChan(vec4 c, float sel) {
  if (sel < 0.5) return tdLuma(c.rgb);
  if (sel < 1.5) return c.r;
  if (sel < 2.5) return c.g;
  if (sel < 3.5) return c.b;
  if (sel < 4.5) return c.a;
  if (sel < 5.5) return (c.r + c.g + c.b) / 3.0;
  return max(c.r, max(c.g, c.b));
}

vec2 tdExtendUV(vec2 uv, float mode, out float mask) {
  mask = 1.0;
  if (mode < 0.5) return clamp(uv, 0.0, 1.0);
  if (mode < 1.5) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) mask = 0.0;
    return clamp(uv, 0.0, 1.0);
  }
  if (mode < 2.5) return fract(uv);
  return 1.0 - abs(1.0 - mod(uv, 2.0));
}

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float h = 0.0, s = 0.0, l = 0.5 * (mx + mn);
  float d = mx - mn;
  if (d > 0.0001) {
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  t = fract(t);
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  if (hsl.y < 0.0001) return vec3(hsl.z);
  float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
  float p = 2.0 * hsl.z - q;
  return vec3(hue2rgb(p, q, hsl.x + 1.0 / 3.0), hue2rgb(p, q, hsl.x), hue2rgb(p, q, hsl.x - 1.0 / 3.0));
}

vec4 tdComposite(vec4 A, vec4 B, float op) {
  vec3 a = A.rgb, b = B.rgb;
  float aa = clamp(A.a, 0.0, 1.0), ba = clamp(B.a, 0.0, 1.0);
  if (op < 0.5)  return vec4(a * aa + b * (1.0 - aa), aa + ba * (1.0 - aa));
  if (op < 1.5)  return vec4(b * ba + a * (1.0 - ba), ba + aa * (1.0 - ba));
  if (op < 2.5)  return vec4(clamp(a * aa + b, 0.0, 1.0), clamp(aa + ba, 0.0, 1.0));
  if (op < 3.5)  return vec4(clamp(a - b, 0.0, 1.0), 1.0);
  if (op < 4.5)  return vec4(clamp(b - a * aa, 0.0, 1.0), 1.0);
  if (op < 5.5)  return vec4(mix(b, a * b, aa), max(aa, ba));
  if (op < 6.5)  return vec4(mix(b, clamp(a / max(b, vec3(0.003)), 0.0, 1.0), aa), 1.0);
  if (op < 7.5)  return vec4(1.0 - (1.0 - a * aa) * (1.0 - b), max(aa, ba));
  if (op < 8.5)  return vec4(mix(b, mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, b)), aa), 1.0);
  if (op < 9.5)  return vec4(mix(b, mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a)), aa), 1.0);
  if (op < 10.5) return vec4(mix(b, (1.0 - 2.0 * a) * b * b + 2.0 * a * b, aa), 1.0);
  if (op < 11.5) return vec4(mix(b, clamp(b + 2.0 * a - 1.0, 0.0, 1.0), aa), 1.0);
  if (op < 12.5) {
    vec3 v = mix(1.0 - (1.0 - b) / max(2.0 * a, vec3(0.003)), b / max(2.0 * (1.0 - a), vec3(0.003)), step(0.5, a));
    return vec4(mix(b, clamp(v, 0.0, 1.0), aa), 1.0);
  }
  if (op < 13.5) return vec4(mix(b, mix(min(b, 2.0 * a), max(b, 2.0 * (a - 0.5)), step(0.5, a)), aa), 1.0);
  if (op < 14.5) return vec4(mix(b, step(1.0, a + b), aa), 1.0);
  if (op < 15.5) return vec4(mix(b, clamp(b / max(1.0 - a, vec3(0.003)), 0.0, 1.0), aa), 1.0);
  if (op < 16.5) return vec4(mix(b, clamp(1.0 - (1.0 - b) / max(a, vec3(0.003)), 0.0, 1.0), aa), 1.0);
  if (op < 17.5) return vec4(mix(b, clamp(a + b - 1.0, 0.0, 1.0), aa), 1.0);
  if (op < 18.5) return vec4(mix(b, abs(a - b), aa), 1.0);
  if (op < 19.5) return vec4(mix(b, a + b - 2.0 * a * b, aa), 1.0);
  if (op < 20.5) return vec4(mix(b, abs((a - tdLuma(a)) - (b - tdLuma(b))) + 0.5, aa), 1.0);
  if (op < 21.5) return vec4(mix(b, vec3(abs(tdLuma(a) - tdLuma(b))), aa), 1.0);
  if (op < 22.5) return vec4(max(a * aa, b), max(aa, ba));
  if (op < 23.5) return vec4(mix(b, min(a, b), aa), max(aa, ba));
  if (op < 24.5) return vec4(mix(b, 0.5 * (a + b), aa), 1.0);
  if (op < 25.5) return vec4(tdLuma(a * aa) > tdLuma(b) ? a : b, 1.0);
  if (op < 26.5) return vec4(mix(b, tdLuma(a) < tdLuma(b) ? a : b, aa), 1.0);
  if (op < 27.5) return vec4((a.r+a.g+a.b)*aa > (b.r+b.g+b.b) ? a : b, 1.0);
  if (op < 28.5) return vec4(mix(b, (a.r+a.g+a.b) < (b.r+b.g+b.b) ? a : b, aa), 1.0);
  if (op < 29.5) return vec4(mix(b, 1.0 - abs(1.0 - a - b), aa), 1.0);
  if (op < 30.5) return vec4(mix(b, 1.0 - a * b, aa), 1.0);
  if (op < 31.5) return vec4(mix(b, clamp((b * b) / max(1.0 - a, vec3(0.003)), 0.0, 1.0), aa), 1.0);
  if (op < 32.5) return vec4(mix(b, clamp((a * a) / max(1.0 - b, vec3(0.003)), 0.0, 1.0), aa), 1.0);
  if (op < 33.5) return vec4(mix(b, clamp(1.0 - ((1.0 - a) * (1.0 - a)) / max(b, vec3(0.003)), 0.0, 1.0), aa), 1.0);
  if (op < 34.5) return vec4(mix(b, clamp(1.0 - ((1.0 - b) * (1.0 - b)) / max(a, vec3(0.003)), 0.0, 1.0), aa), 1.0);
  if (op < 35.5) return vec4(a * ba + b * (1.0 - aa), ba);
  if (op < 36.5) return vec4(a * ba, aa * ba);
  if (op < 37.5) return vec4(a * (1.0 - ba), aa * (1.0 - ba));
  if (op < 38.5) return vec4(a * (1.0 - ba) + b * (1.0 - aa), aa * (1.0 - ba) + ba * (1.0 - aa));
  if (op < 39.5) return vec4(a * tdLuma(b), aa);
  if (op < 40.5) return vec4(a * (1.0 - tdLuma(b)), aa);
  if (op < 41.5) return vec4(b * (1.0 - tdLuma(a * aa)), ba);
  if (op < 42.5) {
    vec3 ha = rgb2hsl(a), hb = rgb2hsl(b);
    return vec4(mix(b, hsl2rgb(vec3(ha.x, ha.y, hb.z)), aa), 1.0);
  }
  vec3 ha = rgb2hsl(a), hb = rgb2hsl(b);
  return vec4(mix(b, hsl2rgb(vec3(ha.x, hb.y, hb.z)), aa), 1.0);
}
`;

const TOP_FX_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uSrc;
uniform sampler2D uDisp;
uniform vec3 uBaseCol;
uniform vec4 uFlags;
uniform vec4 uKey;
uniform vec4 uXform;
uniform vec4 uXform2;
uniform vec4 uLvl1;
uniform vec4 uLvl2;
uniform vec4 uLim1;
uniform vec4 uLim2;
uniform vec4 uLim3;
uniform vec4 uEdge1;
uniform vec4 uEdge2;
uniform vec3 uEdgeCol;
uniform vec4 uEmb1;
uniform vec4 uEmb2;
uniform vec4 uLens1;
uniform vec4 uLens2;
uniform vec4 uLens3;
uniform vec4 uDisp1;
uniform vec4 uDisp2;
uniform vec4 uDisp3;
uniform float uDispExt;
` + TD_GLSL_COMMON + `

float tdHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float tdNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(tdHash(i), tdHash(i + vec2(1.0, 0.0)), f.x),
             mix(tdHash(i + vec2(0.0, 1.0)), tdHash(i + vec2(1.0, 1.0)), f.x), f.y);
}

vec2 applyQuantPos(vec2 uv) {
  if (uLim1.x < 0.5 || uLim3.y < 0.5) return uv;
  float st = max(uLim3.z, 0.0005);
  vec2 q = (uv - uLim3.w) / st;
  if (uLim3.y < 1.5) q = floor(q);
  else if (uLim3.y < 2.5) q = floor(q + 0.5);
  else q = ceil(q);
  return q * st + uLim3.w;
}

vec2 applyLens(vec2 uv, out float m) {
  m = 1.0;
  if (uLens1.x < 0.5) return uv;
  vec2 d = (uv - uLens3.xy) / max(uLens2.w, 0.05);
  float r2 = dot(d, d), r4 = r2 * r2, r6 = r4 * r2;
  float rad = 1.0 + uLens1.y * (uLens1.z * r2 + uLens1.w * r4 + uLens2.x * r6);
  vec2 tang = uLens1.y * vec2(
    2.0 * uLens2.y * d.x * d.y + uLens2.z * (r2 + 2.0 * d.x * d.x),
    uLens2.y * (r2 + 2.0 * d.y * d.y) + 2.0 * uLens2.z * d.x * d.y
  );
  vec2 outUv = uLens3.xy + (d * rad + tang) * uLens2.w;
  return tdExtendUV(outUv, uLens3.z, m);
}

vec4 sampleRaw(vec2 uv) {
  vec2 p = uv - 0.5 - uXform.xy;
  p.x *= uFlags.w;
  float ca = cos(uXform2.x), sa = sin(uXform2.x);
  p = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  p.x /= uFlags.w;
  p *= vec2(uXform2.y, uXform2.z);
  p /= max(abs(uXform.zw), vec2(0.01));
  vec2 suv = p + 0.5;
  float m = 1.0;
  suv = tdExtendUV(suv, uKey.w, m);
  vec2 texUv = vec2(suv.x, uFlags.x > 0.5 ? (1.0 - suv.y) : suv.y);
  vec4 c = texture2D(uSrc, texUv) * m;
  if (uKey.x > 0.5) {
    float mx = max(c.r, max(c.g, c.b));
    c.a = smoothstep(uKey.y, uKey.y + max(uKey.z, 0.001), mx);
  }
  return c;
}

float pickDispCh(vec4 d, float ch) {
  if (ch < 0.5) return d.r;
  if (ch < 1.5) return d.g;
  if (ch < 2.5) return d.b;
  if (ch < 3.5) return d.a;
  return 0.5;
}

vec4 sampleStage(vec2 uv) {
  uv = applyQuantPos(uv);
  float lm = 1.0;
  uv = applyLens(uv, lm);

  float dm = 1.0;
  if (uDisp1.x > 0.5) {
    vec4 dMap;
    if (uDisp1.y < 0.5) dMap = texture2D(uDisp, uv);
    else if (uDisp1.y < 1.5) dMap = sampleRaw(uv);
    else {
      float n1 = tdNoise(uv * 6.0 + uFlags.z * 0.3);
      float n2 = tdNoise(uv * 6.0 + vec2(9.2, 4.1) - uFlags.z * 0.25);
      dMap = vec4(n1, n2, n1, 1.0);
    }
    float hx = uDisp1.z > 3.5 ? 0.0 : (pickDispCh(dMap, uDisp1.z) - uDisp2.x) * uDisp2.z;
    float vy = uDisp1.w > 3.5 ? 0.0 : (pickDispCh(dMap, uDisp1.w) - uDisp2.y) * uDisp2.w;
    vec2 duv = (uv - 0.5) * uDisp3.x + 0.5 + vec2(hx, vy) + uDisp3.yz * uDisp3.w;
    uv = tdExtendUV(duv, uDispExt, dm);
  }

  vec4 c = sampleRaw(uv) * lm * dm;

  if (uLvl1.x > 0.5) {
    vec3 rgb = c.rgb;
    float lum = tdLuma(rgb);
    rgb = mix(vec3(lum), rgb, uLvl2.z);
    rgb = (rgb - uLvl2.x) / max(1.0 - uLvl2.x, 0.001);
    rgb = (rgb - 0.5) * uLvl1.z + 0.5;
    rgb = max(rgb, vec3(0.0)) * uLvl1.y;
    rgb = pow(max(rgb, vec3(0.0001)), vec3(1.0 / max(uLvl1.w, 0.05)));
    rgb = mix(rgb, 1.0 - rgb, uLvl2.w);
    rgb = clamp(rgb, 0.0, 1.0);
    if (uFlags.y < 0.5) {
      // BG layer: blend opacity over Page Base Color so White-Page or Dark-Room both work
      c.rgb = mix(uBaseCol, rgb, uLvl2.y);
      c.a = 1.0;
    } else {
      c.rgb = rgb;
      c.a *= uLvl2.y;
    }
  }

  if (uLim1.x > 0.5) {
    vec3 v = c.rgb;
    float mn = uLim2.x, mx = max(uLim2.y, mn + 0.001), span = mx - mn;
    if (uLim1.y > 0.5 || uLim1.z > 0.5) {
      if (uLim1.y < 1.5 && uLim1.z < 1.5) v = clamp(v, mn, mx);
      else if (uLim1.y < 2.5 && uLim1.z < 2.5) v = mn + mod(v - mn, span);
      else v = mn + abs(mod(v - mn, 2.0 * span) - span);
    }
    if (uLim1.w > 0.5) v = abs(v);
    if (uLim2.z > 0.5) {
      float st = max(uLim2.w, 0.001);
      vec3 q = (v - uLim3.x) / st;
      if (uLim2.z < 1.5) q = floor(q);
      else if (uLim2.z < 2.5) q = floor(q + 0.5);
      else q = ceil(q);
      v = q * st + uLim3.x;
    }
    c.rgb = clamp(v, 0.0, 1.0);
  }
  return c;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 c = sampleStage(uv);

  if (uEdge1.x > 0.5) {
    vec2 s = vec2(uEdge2.x) / uRes;
    float tl = tdChan(sampleStage(uv + vec2(-s.x,  s.y)), uEdge1.y);
    float tc = tdChan(sampleStage(uv + vec2( 0.0,  s.y)), uEdge1.y);
    float tr = tdChan(sampleStage(uv + vec2( s.x,  s.y)), uEdge1.y);
    float ml = tdChan(sampleStage(uv + vec2(-s.x,  0.0)), uEdge1.y);
    float mr = tdChan(sampleStage(uv + vec2( s.x,  0.0)), uEdge1.y);
    float bl = tdChan(sampleStage(uv + vec2(-s.x, -s.y)), uEdge1.y);
    float bc = tdChan(sampleStage(uv + vec2( 0.0, -s.y)), uEdge1.y);
    float br = tdChan(sampleStage(uv + vec2( s.x, -s.y)), uEdge1.y);
    float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float e = clamp((sqrt(gx * gx + gy * gy) - uEdge1.z) * uEdge1.w, 0.0, 1.0);
    vec4 eRGBA = vec4(uEdgeCol * e, e);
    c = uEdge2.y > 0.5 ? tdComposite(eRGBA, c, uEdge2.z) : eRGBA;
  }

  if (uEmb1.x > 0.5) {
    vec2 dir = vec2(cos(uEmb2.z), sin(uEmb2.z)) * (uEmb2.y / uRes);
    float cur = tdChan(c, uEmb1.y);
    float prv = tdChan(sampleStage(uv - dir), uEmb1.y);
    float nxt = tdChan(sampleStage(uv + dir), uEmb1.y);
    float slope = (uEmb1.z < 0.5) ? (cur - prv) : ((uEmb1.z < 1.5) ? (nxt - cur) : (nxt - prv) * 0.5);
    c.rgb = vec3(clamp(uEmb1.w + slope * uEmb2.x, 0.0, 1.0));
  }

  gl_FragColor = c;
}`;

const FEEDBACK_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uCur;
uniform sampler2D uPrev;
uniform vec4 uFb1;
uniform vec4 uFb2;
` + TD_GLSL_COMMON + `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 cur = texture2D(uCur, uv);
  vec2 p = (uv - 0.5 - uFb1.yz) / max(uFb1.w, 0.1);
  float ca = cos(uFb2.x), sa = sin(uFb2.x);
  p = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca) + 0.5;
  vec4 prev = texture2D(uPrev, clamp(p, 0.0, 1.0));
  prev.rgb *= uFb1.x;
  prev.a *= uFb1.x;
  gl_FragColor = tdComposite(cur, prev, uFb2.y);
}`;

const COMBINE_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uBg;
uniform sampler2D uTxt;
uniform sampler2D uField;
uniform vec4 uComp1;
uniform vec4 uOvXform;
uniform float uOvRot;
uniform vec4 uMatte1;
uniform vec4 uMatte2;
` + TD_GLSL_COMMON + `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 bgC = texture2D(uBg, uv);

  vec2 p = uv - 0.5 - uOvXform.xy;
  float ca = cos(uOvRot), sa = sin(uOvRot);
  p = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  p /= max(abs(uOvXform.zw), vec2(0.01));
  float om = 1.0;
  vec2 ouv = tdExtendUV(p + 0.5, uComp1.w, om);
  vec4 txtC = texture2D(uTxt, ouv) * om;

  vec4 A = uComp1.y > 0.5 ? bgC : txtC;
  vec4 B = uComp1.y > 0.5 ? txtC : bgC;
  vec4 compC = tdComposite(A, B, uComp1.x);
  vec4 res = mix(B, compC, uComp1.z);

  if (uMatte1.x > 0.5) {
    vec4 mTex = uMatte1.z < 0.5 ? txtC : (uMatte1.z < 1.5 ? bgC : vec4(texture2D(uField, uv).bbb, 1.0));
    float mVal = clamp(tdChan(mTex, uMatte1.w) * uMatte2.y, 0.0, 1.0);
    if (uMatte2.x > 0.5) mVal = 1.0 - mVal;
    vec4 in1 = uMatte1.y > 0.5 ? txtC : bgC;
    vec4 in2 = uMatte1.y > 0.5 ? bgC : txtC;
    res = mix(in1, in2, mVal);
  }
  gl_FragColor = vec4(clamp(res.rgb, 0.0, 1.0), 1.0);
}`;

const FIELD_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uPrev;
uniform vec4 uRays[64];
uniform vec4 uSeeds[96];
uniform vec3 uSlope;
uniform vec2 uCount;

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float m = min(uRes.x, uRes.y);
  vec2 q = px / m;

  float d1 = 1e9, d2 = 1e9;
  vec4 a = vec4(0.0), b = vec4(0.0);
  for (int j = 0; j < 96; j++) {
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
  for (int i = 0; i < 64; i++) {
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

const LIGHT_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uField;
uniform vec2 uEdgeStep;
uniform vec3 uBend;
uniform int uWaves;

vec3 spectrum(float x) {
  x = clamp(x, 0.0, 1.0) * 0.8;
  return clamp(abs(mod(x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

void main() {
  vec2 here = gl_FragCoord.xy;
  float bend = uBend.x;
  float gap = max(0.75, bend * (1.0 + uBend.y) * 1.15 / 32.0);
  float reach = gap * 1.5;
  float waves = float(uWaves);
  vec3 light = vec3(0.0), total = vec3(0.0);
  for (int c = 0; c < 7; c++) {
    if (c >= uWaves) break;
    total += spectrum(float(c) / (waves - 1.0)) + 0.05;
  }
  for (int k = -32; k <= 32; k++) {
    vec2 from = here + vec2(float(k) * gap, 0.0);
    vec3 f = texture2D(uField, from / uRes).rgb;
    float throwBy = bend * (f.g - 0.5) * 2.0 * f.b;
    for (int c = 0; c < 7; c++) {
      if (c >= uWaves) break;
      float t = float(c) / (waves - 1.0);
      float land = from.x + throwBy * (1.0 + uBend.y * (t - 0.5) * 2.0);
      light += (spectrum(t) + 0.05) * max(0.0, 1.0 - abs(land - here.x) / reach);
    }
  }
  light /= total * (reach / gap);

  vec2 uv = here / uRes;
  float tiltJump = abs(texture2D(uField, uv + vec2(uEdgeStep.x, 0.0)).g - texture2D(uField, uv - vec2(uEdgeStep.x, 0.0)).g)
                 + abs(texture2D(uField, uv + vec2(0.0, uEdgeStep.y)).g - texture2D(uField, uv - vec2(0.0, uEdgeStep.y)).g);
  float broken = texture2D(uField, uv).b;
  light *= 1.0 - uBend.z * smoothstep(0.08, 0.5, tiltJump) * broken;

  gl_FragColor = vec4(light * 0.5, 1.0);
}`;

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
uniform int uTaps;

vec3 spectrum(float x) {
  x = clamp(x, 0.0, 1.0) * 0.8;
  return clamp(abs(mod(x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

// compFbo is bottom-up WebGL texture; convert from top-down uv after mirroring
vec3 pageAt(vec2 uv) {
  vec2 m = 1.0 - abs(1.0 - mod(uv, 2.0));
  return texture2D(uPage, vec2(m.x, 1.0 - m.y)).rgb;
}

vec3 sampleRawLight(vec2 uv) {
  vec2 landed = uv - (uv - uLamp.xy) * uLamp.z;
  vec2 t = vec2(landed.x, 1.0 - landed.y);
  vec2 o = vec2(uSoft) / uRes;
  return texture2D(uLight, t).rgb * 0.4
       + (texture2D(uLight, t + vec2(o.x, 0.0)).rgb + texture2D(uLight, t - vec2(o.x, 0.0)).rgb
        + texture2D(uLight, t + vec2(0.0, o.y)).rgb + texture2D(uLight, t - vec2(0.0, o.y)).rgb) * 0.15;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 uv = px / uRes;
  vec3 f = texture2D(uField, gl_FragCoord.xy / uRes).rgb;
  float broken = f.b;

  float shift = (f.r - uLook.y) * uLook.x * broken;
  vec2 base = mix(uv, (uv - 0.5) * uLook.z + 0.5, broken);

  float taps = float(uTaps);
  vec3 col = vec3(0.0), total = vec3(0.0);
  for (int k = 0; k < 9; k++) {
    if (k >= uTaps) break;
    float fk = float(k) / (taps - 1.0);
    vec3 w = spectrum(fk) + 0.05;
    col += pageAt(base + vec2(shift * (1.0 + uLook.w * (fk - 0.5) * 2.0), 0.0)) * w;
    total += w;
  }
  col /= total;

  // Exact hello-glass.jpg multiplicative warm-lamp / cool-room lighting
  vec3 l = sampleRawLight(base + vec2(shift, 0.0));
  vec3 lampColour = vec3(1.1, 1.0, 0.8);
  vec3 roomColour = (1.0 - uLamp.w * lampColour) / max(1.0 - uLamp.w, 0.05);
  vec3 litMult = roomColour * (1.0 - uLamp.w) + lampColour * uLamp.w * l * 2.0;

  // Optional additive crystal caustic lift so thick white/rainbow glass reads on dark/textured BGs too
  vec3 causticPeak = max(l * 2.0 - vec3(1.0), vec3(0.0)) * lampColour * uCausticAdd;
  vec3 outCol = col * litMult + causticPeak;

  gl_FragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
}`;

const POST_FX_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
uniform vec4 uBloom;
uniform vec4 uAscii1;
uniform vec4 uAscii2;
uniform vec3 uAsciiTint;

float glyphBit(float mask, vec2 gc) {
  float idx = floor(gc.y) * 4.0 + floor(gc.x);
  return mod(floor(mask / pow(2.0, idx)), 2.0);
}

float pickGlyph(float lum, float setMode, vec2 cellId, float t) {
  if (setMode < 0.5) {
    if (lum < 0.11) return 0.0;
    if (lum < 0.24) return 131072.0;
    if (lum < 0.36) return 8224.0;
    if (lum < 0.48) return 1792.0;
    if (lum < 0.62) return 10016.0;
    if (lum < 0.76) return 61680.0;
    if (lum < 0.90) return 719610.0;
    return 458230.0;
  } else if (setMode < 1.5) {
    if (lum < 0.14) return 0.0;
    if (lum < 0.36) return 10016.0;
    if (lum < 0.62) return 719610.0;
    if (lum < 0.84) return 458230.0;
    return 1048575.0;
  } else if (setMode < 2.5) {
    if (lum < 0.15) return 0.0;
    return lum < 0.55 ? 432534.0 : 467506.0;
  } else {
    float h = fract(sin(dot(cellId + floor(t * 6.0), vec2(12.9898, 78.233))) * 43758.5453);
    if (lum < 0.12) return 0.0;
    if (h < 0.33) return 61680.0;
    if (h < 0.66) return 719610.0;
    return 467506.0;
  }
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 col = texture2D(uTex, uv).rgb;

  if (uBloom.x > 0.5) {
    vec3 glow = vec3(0.0);
    float r = uBloom.w;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      vec2 dir = vec2(cos(a), sin(a)) / uRes;
      vec3 s1 = texture2D(uTex, clamp(uv + dir * r, 0.0, 1.0)).rgb;
      vec3 s2 = texture2D(uTex, clamp(uv + dir * r * 2.1, 0.0, 1.0)).rgb;
      float l1 = max(s1.r, max(s1.g, s1.b));
      float l2 = max(s2.r, max(s2.g, s2.b));
      glow += s1 * smoothstep(uBloom.y, uBloom.y + 0.3, l1) * 0.65;
      glow += s2 * smoothstep(uBloom.y, uBloom.y + 0.3, l2) * 0.35;
    }
    col = clamp(col + (glow / 8.0) * uBloom.z, 0.0, 1.0);
  }

  if (uAscii1.x > 0.5) {
    float cell = uAscii1.y;
    vec2 cellId = floor(gl_FragCoord.xy / cell);
    vec2 cellUv = (cellId + 0.5) * cell / uRes;
    vec3 samp = texture2D(uTex, clamp(cellUv, 0.0, 1.0)).rgb;
    float lum = clamp((dot(samp, vec3(0.299, 0.587, 0.114)) - 0.5) * uAscii2.x + 0.5, 0.0, 1.0);

    vec2 local = fract(gl_FragCoord.xy / cell);
    vec2 gc = vec2(local.x * 4.0, (1.0 - local.y) * 5.0);
    float mask = pickGlyph(lum, uAscii1.z, cellId, uAscii2.z);
    float pxOn = (gc.x >= 0.0 && gc.x < 4.0 && gc.y >= 0.0 && gc.y < 5.0) ? glyphBit(mask, gc) : 0.0;

    vec3 fg = uAscii1.w < 0.5 ? samp * 1.25 : (uAscii1.w < 1.5 ? uAsciiTint * max(lum, 0.25) : vec3(lum));
    col = mix(col, fg * pxOn, uAscii2.y);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const QUAD_VERT = 'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }';

// Puts a video frame or picture on the page at a given place, with a flat colour around it.
const PLACE_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
uniform vec4 uBox;
uniform vec3 uFill;
void main() {
  vec2 v = (gl_FragCoord.xy / uRes - uBox.xy) / uBox.zw + 0.5;
  float inside = step(0.0, v.x) * step(v.x, 1.0) * step(0.0, v.y) * step(v.y, 1.0);
  gl_FragColor = vec4(mix(uFill, texture2D(uTex, v).rgb, inside), 1.0);
}`;

// Enlarges the saved picture without blur: a smooth curve through 4 x 4 pixels, then every edge is
// pulled back to full contrast between the darkest and lightest pixel next to it.
const PICTURE_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
uniform vec2 uTexSize;
uniform vec4 uBox;
uniform float uCrisp;
vec4 cubic(float t) {
  return vec4(((-0.5 * t + 1.0) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1.0, ((-1.5 * t + 2.0) * t + 0.5) * t, (0.5 * t - 0.5) * t * t);
}
vec3 tx(vec2 p) { return texture2D(uTex, (clamp(p, vec2(0.0), uTexSize - 1.0) + 0.5) / uTexSize).rgb; }
void main() {
  vec2 v = (gl_FragCoord.xy / uRes - uBox.xy) / uBox.zw + 0.5;
  if (v.x < 0.0 || v.x > 1.0 || v.y < 0.0 || v.y > 1.0) { gl_FragColor = vec4(1.0); return; }
  if (uCrisp < 0.5) { gl_FragColor = vec4(texture2D(uTex, v).rgb, 1.0); return; }
  vec2 p = v * uTexSize - 0.5, i = floor(p), f = p - i;
  vec4 wx = cubic(f.x), wy = cubic(f.y);
  vec3 col = vec3(0.0), lo00 = vec3(1.0), lo10 = vec3(1.0), lo01 = vec3(1.0), lo11 = vec3(1.0), hi00 = vec3(0.0), hi10 = vec3(0.0), hi01 = vec3(0.0), hi11 = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec3 c = tx(i + vec2(float(x) - 1.0, float(y) - 1.0));
    float a = x == 0 ? wx.x : x == 1 ? wx.y : x == 2 ? wx.z : wx.w, b = y == 0 ? wy.x : y == 1 ? wy.y : y == 2 ? wy.z : wy.w;
    col += c * a * b;
    if (x < 3 && y < 3) { lo00 = min(lo00, c); hi00 = max(hi00, c); }
    if (x > 0 && y < 3) { lo10 = min(lo10, c); hi10 = max(hi10, c); }
    if (x < 3 && y > 0) { lo01 = min(lo01, c); hi01 = max(hi01, c); }
    if (x > 0 && y > 0) { lo11 = min(lo11, c); hi11 = max(hi11, c); }
  }
  vec3 lo = mix(mix(lo00, lo10, f.x), mix(lo01, lo11, f.x), f.y), hi = mix(mix(hi00, hi10, f.x), mix(hi01, hi11, f.x), f.y);
  vec3 t = clamp((col - lo) / max(hi - lo, vec3(0.001)), 0.0, 1.0);
  t = clamp((t - 0.5) * (1.0 + 0.6 * uCrisp) + 0.5, 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  gl_FragColor = vec4(mix(clamp(col, 0.0, 1.0), lo + (hi - lo) * t, clamp(uCrisp, 0.0, 1.0)), 1.0);
}`;

const COPY_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
void main() { gl_FragColor = vec4(texture2D(uTex, gl_FragCoord.xy / uRes).rgb, 1.0); }`;

// ---------------------------------------------------------------------------------------------

const canvas = document.getElementById('glass');
const root = document.documentElement;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let gl, progs, quad;
let W = 1, H = 1, pd = 1, glassRes = 1, drop = 0;   // page size in CSS px, pixel density, glass detail, quality steps dropped
let box = [0.5, 0.5, 1, 1], lineScale = 1;          // where the video sits, and how thick 1 tuned pixel is here
let fbo = {};
let video, videoTex, videoNew = false, videoReady = false;
let picTex = null, picSize = [1, 1], picBox = [0.5, 0.5, 1, 1], picNew = false, picCrisp = 0;
let bgTex = null, bgSize = [1, 1];
let cracks = [], glassFrames = 99, shown = false;
let lamp = [0.2, 0.15], lampGoal = [0.2, 0.15];
let fresh = { bg: true, txt: true, post: true };

// ---- small WebGL helpers ----
function build(frag) {
  const part = (type, text) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, part(gl.VERTEX_SHADER, QUAD_VERT));
  gl.attachShader(p, part(gl.FRAGMENT_SHADER, frag));
  gl.bindAttribLocation(p, 0, 'aPos');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  let unit = 0;
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
    const a = gl.getActiveUniform(p, i);
    u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(p, a.name), type: a.type, unit: a.type === gl.SAMPLER_2D ? unit++ : -1 };
  }
  return { p, u };
}

function use(name, frag) { return progs[name] || (progs[name] = build(frag)); }

function makeTex(w, h) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return t;
}

function layer(name, w, h) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  const old = fbo[name];
  if (old && old.w === w && old.h === h) return old;
  if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fb); }
  const tex = makeTex(w, h), fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return (fbo[name] = { tex, fb, w, h });
}

function draw(prog, target, values) {
  const w = target ? target.w : canvas.width, h = target ? target.h : canvas.height;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  gl.viewport(0, 0, w, h);
  gl.useProgram(prog.p);
  values.uRes = [w, h];
  for (const k in values) {
    const s = prog.u[k], v = values[k];
    if (!s) continue;
    if (s.type === gl.SAMPLER_2D) {
      gl.activeTexture(gl.TEXTURE0 + s.unit);
      gl.bindTexture(gl.TEXTURE_2D, v.tex || v);
      gl.uniform1i(s.at, s.unit);
    } else if (s.type === gl.FLOAT) gl.uniform1f(s.at, v);
    else if (s.type === gl.INT) gl.uniform1i(s.at, v);
    else if (s.type === gl.FLOAT_VEC2) gl.uniform2fv(s.at, v);
    else if (s.type === gl.FLOAT_VEC3) gl.uniform3fv(s.at, v);
    else gl.uniform4fv(s.at, v);
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- the TouchDesigner-style chain: Transform, Level, Limit, Edge, Emboss, Lens Distort, Displace ----
function topChain(target, src, disp, c, isText, now) {
  draw(use('top', TOP_FX_FRAG), target, {
    uSrc: src, uDisp: disp,
    uBaseCol: rgb(c.baseColor || '#06060a'),
    uFlags: [0, on(isText), now, W / H],
    uKey: [on(isText && c.lumaKeyOn), c.keyThresh || 0.03, c.keySoft || 0.08, idx(EXTEND, c.extend)],
    uXform: [c.tx, c.ty, c.sx, c.sy],
    uXform2: [rad(c.rot), c.flipH ? -1 : 1, c.flipV ? -1 : 1, 0],
    uLvl1: [on(c.lvlOn), c.bright, c.contrast, c.gamma],
    uLvl2: [c.blackLvl, c.opacity, c.sat, c.invert],
    uLim1: [on(c.limOn), idx(LIMIT_OP, c.minOp), idx(LIMIT_OP, c.maxOp), on(c.positive)],
    uLim2: [c.minVal, c.maxVal, idx(QUANT_OP, c.qValOp), c.qValStep],
    uLim3: [c.qValOff, idx(QUANT_OP, c.qPosOp), c.qPosStep, c.qPosOff],
    uEdge1: [on(c.edgeOn), idx(CHANNELS, c.edgeSel), c.edgeBlack, c.edgeStr],
    uEdge2: [c.edgeStep * lineScale, on(c.edgeCombine), idx(COMP_OPS, c.edgeOp), 0],
    uEdgeCol: rgb(c.edgeCol),
    uEmb1: [on(c.embOn), idx(CHANNELS, c.embSel), idx(EMBOSS, c.embMeth), c.embMid],
    uEmb2: [c.embStr, c.embStep * lineScale, rad(c.embDir), 0],
    uLens1: [on(c.lensOn), c.lensInv ? -1 : 1, c.k1, c.k2],
    uLens2: [c.k3, c.p1, c.p2, c.focal],
    uLens3: [c.cx, c.cy, idx(EXTEND, c.lensExt), 0],
    uDisp1: [on(c.dispOn), c.dispSrc === 'Self' ? 1 : c.dispSrc === 'Noise' ? 2 : 0, idx(DISP_CH, c.hSrc), idx(DISP_CH, c.vSrc)],
    uDisp2: [c.midX, c.midY, c.wX, c.wY],
    uDisp3: [c.uvW, c.offX, c.offY, c.offW],
    uDispExt: idx(EXTEND, c.dispExt),
  });
}

function feedback(name, cur, c) {
  const a = layer(name + 'A', cur.w, cur.h), b = layer(name + 'B', cur.w, cur.h);
  draw(use('feedback', FEEDBACK_FRAG), b, {
    uCur: cur, uPrev: a,
    uFb1: [fresh[name] ? 0 : c.fbDecay, c.fbTx, c.fbTy, c.fbScale],
    uFb2: [rad(c.fbRot), idx(COMP_OPS, c.fbOp), 0, 0],
  });
  fbo[name + 'A'] = b; fbo[name + 'B'] = a;
  fresh[name] = false;
  return b;
}

// ---- cracks: rays from the TD network (9 snapped noise points seen through its camera) + glass cells ----
const seeded = s => () => {               // repeatable random numbers, so the opening crack always looks the same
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

function addCrack(x, y, rnd = Math.random) {
  const g = P.glass, now = performance.now() / 1000;
  const between = (a, b) => a + (b - a) * rnd();
  const alive = cracks.filter(c => c.fadeStart === null);
  if (alive.length >= g.maxCracks) alive[0].fadeStart = now;

  const c = { x, y, t0: now, size: g.crackSize * between(0.85, 1.15), front: 0, life: 1, fadeStart: null, rays: [], seeds: [] };
  const t = rnd() * 1000, pts = [];
  for (let i = 0; i < 9; i++) {
    pts.push([0, 1, 2].map(k => clamp(Math.round((smoothNoise(i * 17.3 + k * 5.1, t) - 0.5) * 2.1 / g.snapStep) * g.snapStep, -1.2, 1.2)));
  }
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
  cracks.push(c);
  if (cracks.length > 4) cracks.shift();
  glassFrames = 0;
}

const rayData = new Float32Array(MAX_RAYS * 4), seedData = new Float32Array(MAX_SEEDS * 4);

function growCracks(now) {
  const g = P.glass;
  for (const c of cracks) {
    const k = clamp((now - c.t0) / Math.max(0.05, g.crackSeconds), 0, 1);
    c.front = c.size * (1 - Math.pow(1 - k, 3));
    if (c.fadeStart === null && g.healSeconds > 0 && now - c.t0 > g.healSeconds) c.fadeStart = now;
    c.life = c.fadeStart === null ? 1 : 1 - clamp((now - c.fadeStart) / 0.8, 0, 1);
    if (k < 1 || c.fadeStart !== null) glassFrames = 0;
  }
  const before = cracks.length;
  cracks = cracks.filter(c => c.life > 0);
  if (cracks.length !== before) glassFrames = 0;

  let rays = 0, seeds = 0;
  for (const c of cracks) {
    for (const r of c.rays) {
      if (rays >= MAX_RAYS) break;
      const dx = Math.cos(r.a), dy = Math.sin(r.a), f = Math.min(r.ahead, c.front), b = Math.min(r.behind, c.front);
      rayData.set([c.x - dx * b, c.y - dy * b, c.x + dx * f, c.y + dy * f], rays++ * 4);
    }
    for (const s of c.seeds) {
      if (seeds >= MAX_SEEDS) break;
      if (s.whole) {
        if (!cracks.some(o => o !== c && Math.hypot(s.x - o.x, s.y - o.y) < o.front * 0.95)) seedData.set([s.x, s.y, 0, 1], seeds++ * 4);
        continue;
      }
      if (s.born === null && Math.hypot(s.x - c.x, s.y - c.y) <= c.front) s.born = now;
      const snap = s.born === null ? 0 : clamp((now - s.born) / 0.12, 0, 1);
      if (s.born !== null && snap < 1) glassFrames = 0;
      seedData.set([s.x, s.y, snap * c.life, 1], seeds++ * 4);
    }
  }
  return [rays, seeds];
}

// ---- layout ----
function layout() {
  W = Math.max(1, canvas.clientWidth); H = Math.max(1, canvas.clientHeight);
  const fine = Math.min(W, H) >= 600;
  pd = Math.min(window.devicePixelRatio || 1, fine ? 3 : 2, Math.sqrt(PAGE.maxPixels / (W * H)));
  pd *= [1, 1, 0.8, 0.65][drop];
  glassRes = pd * [1, 0.7, 0.7, 0.6][drop];
  const cw = Math.floor(W * pd), ch = Math.floor(H * pd);
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }

  const vw = (video && video.videoWidth) || 1920, vh = (video && video.videoHeight) || 1080;
  const zoom = 1 + (PAGE.phoneZoom - 1) * clamp((1.1 - W / H) / 0.35, 0, 1);
  const fit = Math.min(W / vw, H / vh) * zoom;
  box = [0.5, 0.5 + PAGE.lift, vw * fit / W, vh * fit / H];
  lineScale = vw * fit * pd / REF.w;
  const [l, t, r, bt] = PICTURE;
  picBox = [box[0] + ((l + r) / 2 - 0.5) * box[2], box[1] - ((t + bt) / 2 - 0.5) * box[3], (r - l) * box[2], (bt - t) * box[3]];
  picCrisp = clamp((picBox[2] * canvas.width / picSize[0] - 1) / 0.6, 0, 1);   // 0 at real size or smaller, 1 when enlarged
  picNew = true;
  root.style.setProperty('--zoom', zoom.toFixed(3));
  fresh = { bg: true, txt: true, post: true };
  glassFrames = Math.min(glassFrames, cracks.length ? 0 : 99);
  videoNew = true;
}

// ---- one frame ----
const needsBg = () => P.bg.opacity > 0 || (P.txt.dispOn && P.txt.dispSrc === 'BG') || (P.comp.matteOn && P.comp.matteSrc === 'BG');
const alwaysMoving = () => videoReady && (P.txt.fbOn || P.bg.fbOn || P.post.fbOn ||
  (P.txt.dispOn && P.txt.dispSrc === 'Noise') || (P.bg.dispOn && P.bg.dispSrc === 'Noise') || (P.post.asciiOn && P.post.asciiSet === 'Glitch'));

// the page under the glass, made from the saved picture
function picturePage(to) {
  draw(use('picture', PICTURE_FRAG), to, { uTex: picTex, uTexSize: picSize, uBox: picBox, uCrisp: picCrisp });
}

// the page under the glass, made live from the video through the whole chain
function videoPage(to, field, now) {
  const cw = canvas.width, ch = canvas.height;
  const src = layer('src', cw, ch);
  draw(use('place', PLACE_FRAG), src, { uTex: videoTex, uBox: box, uFill: [0, 0, 0] });

  const bgSrc = layer('bgSrc', bgTex ? cw : 2, bgTex ? ch : 2), bgOut = layer('bgOut', cw, ch), txtOut = layer('txtOut', cw, ch);
  const cover = Math.max(W / bgSize[0], H / bgSize[1]);
  draw(use('place', PLACE_FRAG), bgSrc, { uTex: bgTex || videoTex, uBox: bgTex ? [0.5, 0.5, bgSize[0] * cover / W, bgSize[1] * cover / H] : [9, 9, 1, 1], uFill: rgb(P.bg.baseColor) });
  topChain(bgOut, bgSrc, txtOut, P.bg, false, now);
  const bg = P.bg.fbOn ? feedback('bg', bgOut, P.bg) : bgOut;
  topChain(txtOut, src, bg, P.txt, true, now);
  const txt = P.txt.fbOn ? feedback('txt', txtOut, P.txt) : txtOut;

  draw(use('combine', COMBINE_FRAG), to, {
    uBg: bg, uTxt: txt, uField: field,
    uComp1: [idx(COMP_OPS, P.comp.op), on(P.comp.swapOrder), P.comp.mix, idx(EXTEND, P.comp.ovExt)],
    uOvXform: [P.comp.ovTx, P.comp.ovTy, P.comp.ovSx, P.comp.ovSy], uOvRot: rad(P.comp.ovRot),
    uMatte1: [on(P.comp.matteOn), on(P.comp.matteSwitch), P.comp.matteSrc === 'BG' ? 1 : P.comp.matteSrc === 'Glass' ? 2 : 0, idx(CHANNELS, P.comp.matteCh)],
    uMatte2: [on(P.comp.matteInv), P.comp.matteGain, 0, 0],
  });
}

function render(now, pageChanged = true) {
  const cw = canvas.width, ch = canvas.height, unit = Math.min(W, H) / 1000, fine = Math.min(W, H) >= 600;
  const g = P.glass, post = videoReady ? P.post : {};

  // glass: the crack field, then the lamp's light through it
  const glassOn = g.on && (cracks.length > 0 || glassFrames < 20);
  let field = layer('fieldA', W * glassRes, H * glassRes);
  const light = layer('light', W * glassRes / 2, H * glassRes / 2);
  if (glassOn) {
    const count = growCracks(now);
    if (glassFrames < 20) {
      const spare = layer('fieldB', field.w, field.h);
      draw(use('field', FIELD_FRAG), spare, { uPrev: field, uRays: rayData, uSeeds: seedData, uCount: count, uSlope: [g.slopeStrength, g.zeroPoint, g.feedback] });
      fbo.fieldA = spare; fbo.fieldB = field; field = spare;
      draw(use('light', LIGHT_FRAG), light, {
        uField: field, uEdgeStep: [unit / W, unit / H], uWaves: fine ? 7 : 5,
        uBend: [g.lightBend * unit * light.w / W, g.lightRainbow, g.crackShadow],
      });
      glassFrames++;
    }
  }

  const bloomOrAscii = post.bloomOn || post.asciiOn;
  const master = post.edgeOn || post.embOn || post.limOn || post.lensOn;
  const paint = to => videoReady ? videoPage(to, field, now) : picturePage(to);
  if (!glassOn && !post.fbOn && !master && !bloomOrAscii) { paint(null); return; }

  const page = layer('page', cw, ch);
  if (pageChanged || page.made !== pageMade) { paint(page); page.made = pageMade; }

  let stage = page;
  const chain = [];
  if (glassOn) chain.push(to => draw(use('glass', GLASS_MAIN_FRAG), to, {
    uField: field, uLight: light, uPage: stage,
    uLook: [g.displaceWeight * REF.aspect * Math.min(W, H) / W, g.zeroPoint, g.uvWeight, g.rainbow],
    uLamp: [lamp[0], lamp[1], g.lightBend * unit / H / Math.max(0.08, g.lampHeight), Math.min(g.lampStrength, 0.85)],
    uSoft: g.softShadows * unit * pd, uCausticAdd: g.causticAdd, uTaps: fine ? 9 : 7,
  }));
  if (post.fbOn) chain.push(null);
  if (master) chain.push(to => topChain(to, stage, stage, { ...P.bg, tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, flipH: false, flipV: false, lvlOn: false, dispOn: false, ...post }, false, now));
  if (bloomOrAscii) chain.push(to => draw(use('post', POST_FX_FRAG), to, {
    uTex: stage,
    uBloom: [on(post.bloomOn), post.bloomThresh, post.bloomInt, post.bloomRad * REF.density * lineScale],
    uAscii1: [on(post.asciiOn), Math.max(4, post.asciiCell * REF.density * lineScale), idx(ASCII_SETS, post.asciiSet), idx(ASCII_COLOR, post.asciiColor)],
    uAscii2: [post.asciiContrast, post.asciiMix, now, 0], uAsciiTint: rgb(post.asciiTint),
  }));
  chain.forEach((step, i) => {
    const end = i === chain.length - 1;
    if (!step) { stage = feedback('post', stage, post); if (end) draw(use('copy', COPY_FRAG), null, { uTex: stage }); return; }
    const to = end ? null : layer('stage' + i, cw, ch);
    step(to);
    if (to) stage = to;
  });
}

// ---- the loop: only draws when something changed ----
let lastTime = 0, slow = 0, counted = 0, pageMade = 0;
function tick(ms) {
  requestAnimationFrame(tick);
  if (!gl || gl.isContextLost() || !(videoReady || picTex)) return;
  const now = ms / 1000, dt = Math.min(0.1, now - lastTime);
  lastTime = now;

  const pull = 1 - Math.pow(0.75, dt * 60), dx = lampGoal[0] - lamp[0], dy = lampGoal[1] - lamp[1];
  lamp[0] += dx * pull; lamp[1] += dy * pull;
  const glassBusy = P.glass.on && (cracks.length > 0 || glassFrames < 20);

  const changed = videoReady ? videoNew : picNew;
  if (videoReady && videoNew) {
    gl.bindTexture(gl.TEXTURE_2D, videoTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
  } else if (!changed && !glassBusy && !alwaysMoving()) return;
  videoNew = picNew = false;
  if (changed) pageMade++;
  render(now, changed);

  if (!shown) { shown = true; root.classList.add('art-ready'); if (PAGE.openingCrack && !calm) setTimeout(openingCrack, PAGE.openingDelay * 1000); }

  // slow computer? lower the detail a step instead of stuttering
  if (glassBusy && document.visibilityState === 'visible') {
    counted++; if (dt > 0.03) slow++;
    if (counted >= 40) { if (slow > 24 && drop < 3) { drop++; layout(); } counted = slow = 0; }
  }
}

function pointOnHello(dx, dy) {            // 0,0 = middle of "hello"; 1 = video width / height; y up
  return [(box[0] + dx * box[2]) * W, (1 - box[1] - dy * box[3]) * H];
}
function crackAt(px, py, rnd) { const m = Math.min(W, H); addCrack(px / m, py / m, rnd); }
function openingCrack() {
  if (root.classList.contains('touched')) return;
  const [x, y] = pointOnHello(...PAGE.openingAt);
  crackAt(x, y, seeded(PAGE.openingSeed));
}

// ---- pointer: move = the lamp follows, tap = the glass cracks ----
function follow(e) {
  if (!P.glass.lampFollows) return;
  lampGoal = [clamp(e.clientX / W, 0, 1), clamp(e.clientY / H, 0, 1)];
}
window.addEventListener('pointermove', follow, { passive: true });
canvas.addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  root.classList.add('touched');
  if (video && video.paused && !calm) video.play().catch(() => {});
  follow(e);
  crackAt(e.clientX, e.clientY);
});

// ---- start ----
function startGL() {
  const opts = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
  gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
  if (!gl) return false;
  progs = {}; fbo = {}; bgTex = picTex = null;
  quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  videoTex = makeTex(1, 1);
  return true;
}

function loadBackground() {
  if (!needsBg() || !canvas.dataset.texture) return;
  const img = new Image();
  img.onload = () => {
    bgTex = makeTex(1, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    bgSize = [img.naturalWidth, img.naturalHeight];
    videoNew = videoReady;
  };
  img.src = canvas.dataset.texture;
}

function loadPicture() {
  const img = document.getElementById('hello-still');
  const ready = () => {
    if (!img.naturalWidth) return;
    const t = makeTex(1, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    picTex = t; picSize = [img.naturalWidth, img.naturalHeight];
    layout();
  };
  if (img.complete) ready(); else img.addEventListener('load', ready, { once: true });
}

function startVideo() {
  video = document.getElementById('hello-video');
  if (!video) return;                      // no video on the page: hello stays a still picture
  const firstFrame = () => {
    if (videoReady || video.readyState < 2) return;
    videoReady = true;
    layout();
  };
  ['loadeddata', 'canplay', 'playing', 'seeked'].forEach(ev => video.addEventListener(ev, () => { firstFrame(); videoNew = videoReady; }));
  if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
    const next = () => { videoNew = videoReady; video.requestVideoFrameCallback(next); };
    video.requestVideoFrameCallback(next);
  } else {
    let t = -1;
    setInterval(() => { if (video.currentTime !== t) { t = video.currentTime; videoNew = videoReady; } }, 16);
  }
  video.muted = true;
  video.playbackRate = video.defaultPlaybackRate = P.txt.vidSpeed || 1;
  if (calm) video.pause(); else video.play().catch(() => {});
  firstFrame();
}

try {
  if (typeof P === 'undefined') throw new Error('hello-look.js did not load');
  if (!startGL()) throw new Error('WebGL is not available');
  layout();
  loadPicture();
  startVideo();
  if (video) loadBackground();
  new ResizeObserver(layout).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (calm || !video) return;
    if (document.hidden) video.pause(); else video.play().catch(() => {});
  });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); root.classList.remove('art-ready'); shown = false; });
  canvas.addEventListener('webglcontextrestored', () => { startGL(); layout(); loadPicture(); if (video) loadBackground(); });
  requestAnimationFrame(tick);
} catch (err) {
  console.warn('Showing the plain picture of hello instead:', err.message);   // the <img> underneath stays visible
}

})();
