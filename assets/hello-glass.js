/* hello, through glass
   The cover of dolma-rajkhowa.github.io/dolma-portfolio
   Artwork, video and look by Dolma Rajkhowa (Vodra).

   You never need to edit this file. The look lives in hello-look.js:
   tune it on the board in the p5 sketch, press "Copy P", paste it there.
   Page choices (opening crack, word size) are in PAGE just below.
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

// The word is kept small and exact: these 560 x 224 pixels are cut out of the 16:9 video at this place
// (left, top, right, bottom, 0 to 1). In the files their brightness and two colour layers sit on top of each other.
const TILE = { w: 560, h: 224, rim: [2, 4], at: [0.278219, 0.341787, 0.723370, 0.658213] };

// The look was tuned in the p5 preview pane, 839 x 704 at 1.5 pixels per pixel. Everything is measured
// from that, so the page looks the same as the pane on a phone, a laptop or a 4K screen.
const PANE = { w: 839, h: 704, density: 1.5 };

const COMP_OPS = ['Over','Under','Add','Subtract','Subtractive','Multiply','Divide','Screen','Overlay','Hard Light','Soft Light','Linear Light','Vivid Light','Pin Light','Hard Mix','Dodge','Burn Color','Burn Linear','Difference','Exclude','Chroma Difference','Luminance Difference','Maximum','Minimum','Average','Brightest','Dimmest','Lighter Color','Darker Color','Negate','Inverse','Reflect','Glow','Heat','Freeze','Atop','Inside','Outside','Xor','Inside Luminance','Outside Luminance','Stencil Luminance','Color','Hue'];
const EXTEND = ['Hold','Zero','Repeat','Mirror'];
const LIMIT_OP = ['Off','Clamp','Loop','Zig Zag'];
const QUANT_OP = ['Off','Floor','Round','Ceiling'];
const CHANNELS = ['Luminance','Red','Green','Blue','Alpha','RGB Avg','RGB Max'];
const DISP_CH = ['Red','Green','Blue','Alpha','None'];
const EMBOSS = ['Prev & Cur','Cur & Next','Prev & Next'];
const ASCII_SETS = ['Dense','Blocks','Binary','Glitch'];
const ASCII_COLOR = ['Original','Tint','Mono'];
const MAX_RAYS = 48, MAX_SEEDS = 48;

const idx = (list, v) => Math.max(0, list.indexOf(v));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rad = d => d * Math.PI / 180;
const rgb = h => { const n = parseInt((h || '#ffffff').slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const on = v => v ? 1 : 0;

// ---- Shaders: the same maths as in the p5 sketch ----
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
uniform float uText;
uniform float uAspect;
uniform float uTime;
uniform vec4 uPane;
uniform vec4 uMap;
uniform vec2 uPx;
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
  p.x *= uAspect;
  float ca = cos(uXform2.x), sa = sin(uXform2.x);
  p = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  p.x /= uAspect;
  p *= vec2(uXform2.y, uXform2.z);
  p /= max(abs(uXform.zw), vec2(0.01));
  vec2 suv = p + 0.5;
  float m = 1.0;
  suv = tdExtendUV(suv, uKey.w, m);
  vec4 c = texture2D(uSrc, (suv - uMap.xy) / uMap.zw + 0.5) * m;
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
    if (uDisp1.y < 0.5) dMap = texture2D(uDisp, (uv - 0.5) * uPane.zw + uPane.xy);
    else if (uDisp1.y < 1.5) dMap = sampleRaw(uv);
    else {
      float n1 = tdNoise(uv * 6.0 + uTime * 0.3);
      float n2 = tdNoise(uv * 6.0 + vec2(9.2, 4.1) - uTime * 0.25);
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
    if (uText < 0.5) {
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
  vec2 uv = (gl_FragCoord.xy / uRes - uPane.xy) / uPane.zw + 0.5;
  vec4 c = sampleStage(uv);

  if (uEdge1.x > 0.5) {
    vec2 s = uEdge2.x * uPx;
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
    vec2 dir = vec2(cos(uEmb2.z), sin(uEmb2.z)) * (uEmb2.y * uPx);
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
uniform vec4 uPane;
uniform vec4 uWall;
uniform vec4 uJoint;
uniform vec4 uComp1;
uniform vec4 uOvXform;
uniform float uOvRot;
uniform vec4 uMatte1;
uniform vec4 uMatte2;
` + TD_GLSL_COMMON + `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec4 bgC = texture2D(uBg, uv);

  vec2 p = (uv - uPane.xy) / uPane.zw - uOvXform.xy;
  float ca = cos(uOvRot), sa = sin(uOvRot);
  p = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
  p /= max(abs(uOvXform.zw), vec2(0.01));
  float om = 1.0;
  vec2 ouv = tdExtendUV(p * uPane.zw + uPane.xy, uComp1.w, om);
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
  vec3 page = clamp(res.rgb, 0.0, 1.0);
  if (uWall.z > 1.0) {                       // the white wall behind hello is tiled: thin lines, only where the page is white
    vec2 g = abs(fract((gl_FragCoord.xy - uWall.xy) / uWall.zw + 0.5) - 0.5) * uWall.zw;
    float line = 1.0 - smoothstep(uJoint.w * 0.5 - 0.25, uJoint.w * 0.5 + 0.75, min(g.x, g.y));
    page *= mix(vec3(1.0), uJoint.rgb, line * smoothstep(0.9, 1.0, min(page.r, min(page.g, page.b))));
  }
  gl_FragColor = vec4(page, 1.0);
}`;

const FIELD_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uPrev;
uniform vec4 uRays[48];
uniform vec4 uSeeds[48];
uniform vec3 uSlope;
uniform vec2 uCount;

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float m = min(uRes.x, uRes.y);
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

  vec3 col = vec3(0.0);
  if (broken < 0.002) col = pageAt(base);
  else {
${TAPS.map((w, k) => `    col += pageAt(base + vec2(shift * (1.0 + uLook.w * ${(k / 4 - 1).toFixed(2)}), 0.0)) * ${glsl(w)};`).join('\n')}
  }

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

// Puts brightness and the two colour layers of a frame back together into normal colour.
const UNPACK_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
uniform vec2 uRim;
void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 at = vec2(p.x / uRes.x, (uRes.y - p.y) / uRes.y / 3.0);
  float y = texture2D(uTex, at).r;
  float cb = texture2D(uTex, at + vec2(0.0, 1.0 / 3.0)).r - 0.501961;
  float cr = texture2D(uTex, at + vec2(0.0, 2.0 / 3.0)).r - 0.501961;
  float r = y + 1.5748 * cr, b = y + 1.8556 * cb;
  vec2 inside = step(uRim, p) * step(p, uRes - uRim);
  gl_FragColor = vec4(clamp(vec3(r, (y - 0.2126 * r - 0.0722 * b) / 0.7152, b), 0.0, 1.0) * inside.x * inside.y, 1.0);
}`;

// Shows the finished page in the lamp's light, where the glass is still whole.
const SHOW_FRAG = `
precision highp float;
uniform vec2 uRes;
uniform sampler2D uTex;
uniform vec3 uLit;
uniform vec3 uAdd;
void main() { gl_FragColor = vec4(clamp(texture2D(uTex, gl_FragCoord.xy / uRes).rgb * uLit + uAdd, 0.0, 1.0), 1.0); }`;

// ---------------------------------------------------------------------------------------------

const canvas = document.getElementById('glass');
const root = document.documentElement;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saving = !!(navigator.connection && navigator.connection.saveData);

let gl, progs = {}, parallel = null, fbo = {};
let W = 1, H = 1, pd = 1, glassRes = 1, drop = 0;       // page size in CSS px, pixel density, glass detail, quality steps dropped
let box = [0.5, 0.5, 1, 1], pane = [0.5, 0.5, 1, 1];    // where the 16:9 artwork and the preview pane sit on the page
let wall = [0, 0, 0, 0], joint = [1, 1, 1];              // the tiles of the white wall: one corner, width, height, and the line colour
let word = [0, 0, 1, 1];                                // the part of the page the word can touch, in CSS px
let frameTex, frameReady = false, frameNew = false;     // the picture or video frame being shown
let video = null, videoLive = false;
let bgTex = null, bgSize = [1, 1], bgReady = false;
let cracks = [], early = [], glassReady = false, glassFails = false, glassFrames = 99;
let live = [], runs = [];                               // the squares of the page a crack reaches
let lamp = [0.2, 0.15], lampGoal = [0.2, 0.15];
let fresh = {}, whole = true, shown = false;

// ---- small WebGL helpers ----
// The settings are written into the shaders as fixed numbers, so the graphics card only builds what this look uses.
const num = v => (Math.abs(+v) > 1e-9 ? +v : 0).toFixed(6);
function bake(frag, fixed) {
  for (const k in fixed) frag = frag.replace(new RegExp(`uniform (float|vec[234]) ${k};`), (_, t) => `const ${t} ${k} = ${t}(${[].concat(fixed[k]).map(num).join(', ')});`);
  return frag;
}

// All shaders start building together in the background, so the first tap never has to wait for one.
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
  if (!gl.getProgramParameter(q.p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(name + ' shader: ' + q.parts.map(s => gl.getShaderInfoLog(s)).join(' ') + gl.getProgramInfoLog(q.p));
  }
  q.u = {};
  for (let i = 0, unit = 0, n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) {
    const a = gl.getActiveUniform(q.p, i);
    q.u[a.name.replace('[0]', '')] = { at: gl.getUniformLocation(q.p, a.name), type: a.type, unit: a.type === gl.SAMPLER_2D ? unit++ : -1 };
  }
  return q;
}

function makeTex(w, h, filter) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return t;
}
function fillTex(tex, source, flip) {
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!flip);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
}

function layer(name, w, h) {
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  const old = fbo[name];
  if (old && old.w === w && old.h === h) return old;
  if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fb); }
  gl.activeTexture(gl.TEXTURE0);
  const tex = makeTex(w, h), fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  fbo[name] = { tex, fb, w, h };
  wipe(fbo[name], [0, 0, 0, 0]);
  return fbo[name];
}

const wide = t => t ? t.w : canvas.width, high = t => t ? t.h : canvas.height;
function wipe(target, c) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  gl.scissor(0, 0, wide(target), high(target));
  gl.clearColor(c[0], c[1], c[2], c[3]);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

// set() gets a shader ready, fill() runs it on one part of the target (CSS px, y down) or on all of it
let aim = null;
function set(prog, target, values) {
  aim = target;
  gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
  gl.viewport(0, 0, wide(target), high(target));
  gl.useProgram(prog.p);
  values.uRes = [wide(target), high(target)];
  for (const k in values) {
    const s = prog.u[k], v = values[k];
    if (!s) continue;
    if (s.type === gl.SAMPLER_2D) {
      gl.activeTexture(gl.TEXTURE0 + s.unit);
      gl.bindTexture(gl.TEXTURE_2D, v.tex || v);
      gl.uniform1i(s.at, s.unit);
    } else if (s.type === gl.FLOAT) gl.uniform1f(s.at, v);
    else if (s.type === gl.FLOAT_VEC2) gl.uniform2fv(s.at, v);
    else if (s.type === gl.FLOAT_VEC3) gl.uniform3fv(s.at, v);
    else gl.uniform4fv(s.at, v);
  }
}
function fill(part) {
  const tw = wide(aim), th = high(aim);
  if (part) {
    const x0 = clamp(Math.floor(part[0] / W * tw), 0, tw), x1 = clamp(Math.ceil(part[2] / W * tw), 0, tw);
    const y0 = clamp(Math.floor((1 - part[3] / H) * th), 0, th), y1 = clamp(Math.ceil((1 - part[1] / H) * th), 0, th);
    if (x1 <= x0 || y1 <= y0) return;
    gl.scissor(x0, y0, x1 - x0, y1 - y0);
  } else gl.scissor(0, 0, tw, th);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function draw(name, target, values, part) { set(use(name), target, values); fill(part); }

// ---- the TouchDesigner-style chain: Transform, Level, Limit, Edge, Emboss, Lens Distort, Displace ----
const chainSettings = (c, isText) => ({
  uBaseCol: rgb(c.baseColor || '#06060a'),
  uText: on(isText),
  uKey: [on(isText && c.lumaKeyOn), c.keyThresh || 0.03, c.keySoft || 0.08, idx(EXTEND, c.extend)],
  uXform: [c.tx, c.ty, c.sx, c.sy],
  uXform2: [rad(c.rot), c.flipH ? -1 : 1, c.flipV ? -1 : 1, 0],
  uLvl1: [on(c.lvlOn), c.bright, c.contrast, c.gamma],
  uLvl2: [c.blackLvl, c.opacity, c.sat, c.invert],
  uLim1: [on(c.limOn), idx(LIMIT_OP, c.minOp), idx(LIMIT_OP, c.maxOp), on(c.positive)],
  uLim2: [c.minVal, c.maxVal, idx(QUANT_OP, c.qValOp), c.qValStep],
  uLim3: [c.qValOff, idx(QUANT_OP, c.qPosOp), c.qPosStep, c.qPosOff],
  uEdge1: [on(c.edgeOn), idx(CHANNELS, c.edgeSel), c.edgeBlack, c.edgeStr],
  uEdge2: [c.edgeStep, on(c.edgeCombine), idx(COMP_OPS, c.edgeOp), 0],
  uEdgeCol: rgb(c.edgeCol),
  uEmb1: [on(c.embOn), idx(CHANNELS, c.embSel), idx(EMBOSS, c.embMeth), c.embMid],
  uEmb2: [c.embStr, c.embStep, rad(c.embDir), 0],
  uLens1: [on(c.lensOn), c.lensInv ? -1 : 1, c.k1, c.k2],
  uLens2: [c.k3, c.p1, c.p2, c.focal],
  uLens3: [c.cx, c.cy, idx(EXTEND, c.lensExt), 0],
  uDisp1: [on(c.dispOn), c.dispSrc === 'Self' ? 1 : c.dispSrc === 'Noise' ? 2 : 0, idx(DISP_CH, c.hSrc), idx(DISP_CH, c.vSrc)],
  uDisp2: [c.midX, c.midY, c.wX, c.wY],
  uDisp3: [c.uvW, c.offX, c.offY, c.offW],
  uDispExt: idx(EXTEND, c.dispExt),
});
const compSettings = c => ({
  uComp1: [idx(COMP_OPS, c.op), on(c.swapOrder), c.mix, idx(EXTEND, c.ovExt)],
  uOvXform: [c.ovTx, c.ovTy, c.ovSx, c.ovSy], uOvRot: rad(c.ovRot),
  uMatte1: [on(c.matteOn), on(c.matteSwitch), c.matteSrc === 'BG' ? 1 : c.matteSrc === 'Glass' ? 2 : 0, idx(CHANNELS, c.matteCh)],
  uMatte2: [on(c.matteInv), c.matteGain, 0, 0],
});

const postOn = { master: () => P.post.edgeOn || P.post.embOn || P.post.limOn || P.post.lensOn, extra: () => P.post.bloomOn || P.post.asciiOn };
const usesBg = () => P.bg.opacity > 0 || (P.txt.dispOn && P.txt.dispSrc === 'BG') || (P.comp.matteOn && P.comp.matteSrc === 'BG');
const bgStill = () => !P.bg.fbOn && !(P.bg.dispOn && P.bg.dispSrc !== 'Self');                // the background only needs making once
const wordOnly = () => bgStill() && !P.txt.lensOn && !P.txt.dispOn && !P.txt.fbOn && !(P.txt.limOn && P.txt.qPosOp !== 'Off') && !P.comp.matteOn
  && !P.comp.ovTx && !P.comp.ovTy && !P.comp.ovRot && P.comp.ovSx === 1 && P.comp.ovSy === 1;   // a new frame only changes the letters
const restless = () => P.txt.fbOn || P.bg.fbOn || P.post.fbOn || (P.txt.dispOn && P.txt.dispSrc === 'Noise') || (P.bg.dispOn && P.bg.dispSrc === 'Noise')
  || (P.post.asciiOn && P.post.asciiSet === 'Glitch');                                         // looks that move even without a new frame

function buildShaders() {
  progs = {};
  want('unpack', UNPACK_FRAG);
  want('bg', bake(TOP_FX_FRAG, chainSettings(P.bg, false)));
  want('txt', bake(TOP_FX_FRAG, chainSettings(P.txt, true)));
  want('combine', bake(COMBINE_FRAG, compSettings(P.comp)));
  want('show', SHOW_FRAG);
  if (P.bg.fbOn || P.txt.fbOn || P.post.fbOn) want('feedback', FEEDBACK_FRAG);
  if (postOn.master()) want('master', bake(TOP_FX_FRAG, chainSettings({ ...P.bg, tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, flipH: false, flipV: false, lvlOn: false, dispOn: false, ...P.post }, false)));
  if (postOn.extra()) want('post', POST_FX_FRAG);
  if (P.glass.on) { want('field', FIELD_FRAG); want('light', LIGHT_FRAG); want('glass', GLASS_MAIN_FRAG); }
}

function feedback(name, cur, c) {
  const a = layer(name + 'A', cur.w, cur.h), b = layer(name + 'B', cur.w, cur.h);
  draw('feedback', b, {
    uCur: cur, uPrev: a,
    uFb1: [fresh[name] ? c.fbDecay : 0, c.fbTx, c.fbTy, c.fbScale],
    uFb2: [rad(c.fbRot), idx(COMP_OPS, c.fbOp), 0, 0],
  });
  fbo[name + 'A'] = b; fbo[name + 'B'] = a;
  fresh[name] = true;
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

function addCrack(x, y, now, rnd = Math.random) {
  const g = P.glass;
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

// moves every crack on in time and lists its lines and shards (unit: the page's shorter side)
let rays = [], seeds = [];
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

  rays = []; seeds = [];
  for (const c of cracks) {
    for (const r of c.rays) {
      const dx = Math.cos(r.a), dy = Math.sin(r.a), f = Math.min(r.ahead, c.front), b = Math.min(r.behind, c.front);
      rays.push([c.x - dx * b, c.y - dy * b, c.x + dx * f, c.y + dy * f]);
    }
    for (const s of c.seeds) {
      if (s.whole) {
        if (!cracks.some(o => o !== c && Math.hypot(s.x - o.x, s.y - o.y) < o.front * 0.95)) seeds.push([s.x, s.y, 0, 1]);
        continue;
      }
      if (s.born === null && Math.hypot(s.x - c.x, s.y - c.y) <= c.front) s.born = now;
      const snap = s.born === null ? 0 : clamp((now - s.born) / 0.12, 0, 1);
      if (s.born !== null && snap < 1) glassFrames = 0;
      seeds.push([s.x, s.y, snap * c.life, 1]);
    }
  }
}

// Only the parts of the page a crack can reach are drawn. The page is split into squares, and each square
// gets just the few shards and lines that can touch it. The picture is exactly the same, with far less work.
const CELL = 1 / 12;
function findSquares() {
  const m = Math.min(W, H), cols = Math.ceil(W / m / CELL - 1e-6), rows = Math.ceil(H / m / CELL - 1e-6), span = CELL * Math.SQRT2;
  live = []; runs = [];
  if (!seeds.some(s => s[2] > 0)) return;
  for (let j = 0; j < rows; j++) {
    let run = null;
    for (let i = 0; i < cols; i++) {
      const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL;
      let d1 = 1e9, d2 = 1e9, cut = 1e9;
      const far = seeds.map(s => { const d = Math.hypot(s[0] - cx, s[1] - cy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; return d; });
      for (let k = 0; k < seeds.length; k++) if (seeds[k][2] > 0 && far[k] < cut) cut = far[k];
      if (cut > d1 + span) { run = null; continue; }                          // every pixel here belongs to whole glass
      const near = (list, dist, limit, max) => list.map((v, k) => [dist[k], v]).filter(e => e[0] <= limit).sort((a, b) => a[0] - b[0]).slice(0, max).map(e => e[1]);
      const away = rays.map(r => {
        const ax = r[2] - r[0], ay = r[3] - r[1], l = ax * ax + ay * ay;
        if (l <= 0) return 1e9;
        const t = clamp(((cx - r[0]) * ax + (cy - r[1]) * ay) / l, 0, 1);
        return Math.hypot(cx - r[0] - ax * t, cy - r[1] - ay * t);
      });
      live.push({
        part: [i * CELL * m, j * CELL * m, (i + 1) * CELL * m, (j + 1) * CELL * m],
        seeds: near(seeds, far, d2 + span, MAX_SEEDS).flat(), rays: near(rays, away, Math.min(...away) + span, MAX_RAYS).flat(),
      });
      if (run) run[2] = (i + 1) * CELL * m;
      else runs.push(run = [i * CELL * m, j * CELL * m, (i + 1) * CELL * m, (j + 1) * CELL * m]);
    }
  }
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

  const zoom = 1 + (PAGE.phoneZoom - 1) * clamp((1.1 - W / H) / 0.35, 0, 1);
  const aw = Math.min(W, H * 16 / 9) * zoom, ah = aw * 9 / 16;
  box = [0.5, 0.5 + PAGE.lift, aw / W, ah / H];
  pane = [box[0], box[1], box[2], aw * PANE.h / PANE.w / H];
  root.style.setProperty('--zoom', zoom.toFixed(3));
  wall = wallGrid();

  // the area the word covers after Transform, plus a little for the edge lines
  const c = P.txt, map = tilePlace(), asp = PANE.w / PANE.h, a = rad(c.rot), x = [], y = [];
  for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
    const px = (map[0] + u * map[2] - 0.5) * Math.max(0.01, Math.abs(c.sx)) * (c.flipH ? -1 : 1) * asp, py = (map[1] + v * map[3] - 0.5) * Math.max(0.01, Math.abs(c.sy)) * (c.flipV ? -1 : 1);
    x.push((pane[0] + ((px * Math.cos(a) + py * Math.sin(a)) / asp + c.tx) * pane[2]) * W);
    y.push((1 - pane[1] - (py * Math.cos(a) - px * Math.sin(a) + c.ty) * pane[3]) * H);
  }
  const extra = (Math.max(c.edgeOn ? c.edgeStep : 0, c.embOn ? c.embStep : 0) + 2) * Math.max(1, aw / (PANE.w * PANE.density)) + 2;
  word = [Math.min(...x) - extra, Math.min(...y) - extra, Math.max(...x) + extra, Math.max(...y) + extra];

  fresh = {}; whole = true; frameNew = frameReady;
  if (cracks.length) glassFrames = 0;
  costs = []; skip = 10;
}
// the wall's tiles are measured from the glass button in the corner (data-wall), so wall and buttons always line up
function wallGrid() {
  const el = document.querySelector('[data-wall]'), r = el && el.getBoundingClientRect();
  if (!r || !r.width) return [0, 0, 0, 0];
  joint = rgb(getComputedStyle(root).getPropertyValue('--joint').trim() || '#e6e8f2');
  return [r.right, H - r.bottom, r.width / Math.max(1, Math.round(r.width / (r.height * 4 / 9))), r.height].map(v => v * pd);
}
// where the stored word sits in the preview pane: middle x, middle y (up), width, height
function tilePlace() {
  const [l, t, r, b] = TILE.at, tall = 9 / 16 * PANE.w / PANE.h;
  return [(l + r) / 2, 0.5 + (0.5 - (t + b) / 2) * tall, r - l, (b - t) * tall];
}

// ---- one frame ----
function paintPage(now) {                  // everything under the glass, kept in the "page" layer
  const cw = canvas.width, ch = canvas.height, part = whole || !wordOnly() ? null : word;
  const place = { uPane: pane, uPx: [1 / (PANE.w * PANE.density), 1 / (PANE.h * PANE.density)], uAspect: PANE.w / PANE.h, uTime: now };
  const tile = layer('tile', TILE.w, TILE.h), bgOut = layer('bgOut', cw, ch), txtOut = layer('txtOut', cw, ch), page = layer('page', cw, ch);
  if (frameNew || whole) draw('unpack', tile, { uTex: frameTex, uRim: TILE.rim });

  if (whole || !bgStill()) {
    const k = Math.max(PANE.w / bgSize[0], PANE.h / bgSize[1]);
    draw('bg', bgOut, { ...place, uSrc: bgTex, uDisp: txtOut, uMap: [0.5, 0.5, bgSize[0] * k / PANE.w, bgSize[1] * k / PANE.h] });
  }
  const bg = P.bg.fbOn ? feedback('bg', bgOut, P.bg) : bgOut;
  draw('txt', txtOut, { ...place, uSrc: tile, uDisp: bg, uMap: tilePlace() }, part);
  const txt = P.txt.fbOn ? feedback('txt', txtOut, P.txt) : txtOut;
  draw('combine', page, { uBg: bg, uTxt: txt, uField: fbo.field || bg, uPane: pane, uWall: wall, uJoint: [...joint, Math.max(1, pd)] }, part);
  whole = false;
}

const FLAT = 142 / 255;                    // brightness of the lamp's light behind whole glass, as in the sketch
function makeGlass() {                     // the crack field, then the lamp's light through it
  const g = P.glass, unit = Math.min(W, H) / 1000;
  const field = layer('spare', W * glassRes, H * glassRes), before = layer('field', W * glassRes, H * glassRes);
  const light = layer('light', W * glassRes / 2, H * glassRes / 2);
  findSquares();
  wipe(field, [g.zeroPoint, 0.5, 0, 1]);
  wipe(light, [FLAT, FLAT, FLAT, 1]);
  fbo.field = field; fbo.spare = before;
  if (!live.length) return;
  const f = use('field');
  set(f, field, { uPrev: before, uSlope: [g.slopeStrength, g.zeroPoint, g.feedback] });
  for (const s of live) {
    gl.uniform4fv(f.u.uSeeds.at, s.seeds);
    if (s.rays.length) gl.uniform4fv(f.u.uRays.at, s.rays);
    gl.uniform2f(f.u.uCount.at, s.rays.length / 4, s.seeds.length / 4);
    fill(s.part);
  }
  const bend = g.lightBend * unit * light.w / W, side = Math.max(0.75 * 32, bend * (1 + g.lightRainbow) * 1.15) * W / light.w + 2 * unit;
  set(use('light'), light, { uField: field, uEdgeStep: [unit / W, unit / H], uBend: [bend, g.lightRainbow, g.crackShadow] });
  for (const r of joined(runs.map(r => [r[0] - side, r[1] - 2 * unit, r[2] + side, r[3] + 2 * unit]))) fill(r);
}
// strips in the same row that overlap become one
function joined(list) {
  const out = [];
  for (const r of list) { const p = out[out.length - 1]; if (p && p[1] === r[1] && r[0] <= p[2]) p[2] = Math.max(p[2], r[2]); else out.push(r.slice()); }
  return out;
}

// the finished page seen through the glass: plain where it is whole, bent and lit where it is cracked
function throughGlass(to, page) {
  const g = P.glass, ls = g.on ? Math.min(g.lampStrength, 0.85) : 0, tint = [1.1, 1, 0.8], more = 2 * FLAT - 1;
  draw('show', to, { uTex: page, uLit: tint.map(c => 1 + ls * c * more), uAdd: tint.map(c => g.on ? more * c * g.causticAdd : 0) });
  if (!live.length || !cracks.length) return;

  const unit = Math.min(W, H) / 1000, k = g.lightBend * unit / H / Math.max(0.08, g.lampHeight), soft = g.softShadows * unit + 3 / glassRes;
  const side = g.lightBend * unit * (1 + g.lightRainbow) * 1.2 + 24 / glassRes, lx = lamp[0] * W, ly = lamp[1] * H;
  set(use('glass'), to, {
    uField: fbo.field, uLight: fbo.light, uPage: page,
    uLook: [g.displaceWeight * PANE.w / PANE.h * Math.min(W, H) / W, g.zeroPoint, g.uvWeight, g.rainbow],
    uLamp: [lamp[0], lamp[1], k, ls], uSoft: g.softShadows * unit * wide(to) / W, uCausticAdd: g.causticAdd,
  });
  // the cracked squares themselves, and the places the lamp throws their light to
  const step = CELL * Math.min(W, H), far = v => v / (1 - Math.min(k, 0.9)), rows = {};
  const mark = (x0, x1, y0, y1) => { for (let j = Math.max(0, Math.floor(y0 / step)); j * step < Math.min(H, y1); j++) (rows[j] = rows[j] || []).push([x0, x1]); };
  for (const r of runs) {
    mark(r[0], r[2], r[1] + 0.01, r[3] - 0.01);
    mark(lx + far(r[0] - side - lx) - soft, lx + far(r[2] + side - lx) + soft, ly + far(r[1] - ly) - soft, ly + far(r[3] - ly) + soft);
  }
  for (const j in rows) {
    const list = rows[j].sort((a, b) => a[0] - b[0]).map(r => [r[0], j * step, r[1], (+j + 1) * step]);
    for (const r of joined(list)) fill(r);
  }
}

function render(now, pageChanged) {
  const cw = canvas.width, ch = canvas.height, post = P.post;
  if (pageChanged) paintPage(now);
  const page = fbo.page;
  const chain = [to => throughGlass(to, page)];
  let stage = page;
  if (post.fbOn) chain.push(null);
  if (postOn.master()) chain.push(to => draw('master', to, {
    uSrc: stage, uDisp: stage, uPane: [0.5, 0.5, 1, 1], uMap: [0.5, 0.5, 1, 1], uAspect: W / H, uTime: now,
    uPx: [box[2] / (PANE.w * PANE.density), box[2] * W / H / (PANE.w * PANE.density)],
  }));
  const size = box[2] * cw / PANE.w;                                   // how big one tuned pixel is here
  if (postOn.extra()) chain.push(to => draw('post', to, {
    uTex: stage,
    uBloom: [on(post.bloomOn), post.bloomThresh, post.bloomInt, post.bloomRad * size],
    uAscii1: [on(post.asciiOn), Math.max(4, post.asciiCell * size), idx(ASCII_SETS, post.asciiSet), idx(ASCII_COLOR, post.asciiColor)],
    uAscii2: [post.asciiContrast, post.asciiMix, now, 0], uAsciiTint: rgb(post.asciiTint),
  }));
  chain.forEach((step, i) => {
    const end = i === chain.length - 1;
    if (!step) { stage = feedback('post', stage, post); if (end) draw('show', null, { uTex: stage, uLit: [1, 1, 1], uAdd: [0, 0, 0] }); return; }
    const to = end ? null : layer('stage' + i, cw, ch);
    step(to);
    if (to) stage = to;
  });
}

// ---- the loop: only draws when something changed ----
let lastTime = 0, lastDraw = 0, hadCracks = false;
const pageShaders = () => ['unpack', 'bg', 'txt', 'combine', 'show', 'feedback', 'master', 'post'].every(n => !progs[n] || built(n));

function tick(ms) {
  requestAnimationFrame(tick);
  if (!gl || gl.isContextLost() || !frameReady || !bgReady) return;
  if (!shown && !pageShaders()) return;
  if (ms - lastDraw < 10) return;                     // 100 pictures a second is plenty, even on a 240 Hz screen
  const now = ms / 1000, dt = Math.min(0.1, now - lastTime);
  lastTime = now; lastDraw = ms;

  const pull = 1 - Math.pow(0.75, dt * 60), dx = lampGoal[0] - lamp[0], dy = lampGoal[1] - lamp[1], lampMoves = Math.abs(dx) + Math.abs(dy) > 0.0005;
  lamp[0] += dx * pull; lamp[1] += dy * pull;

  if (glassReady && early.length) { for (const [x, y, rnd] of early) addCrack(x, y, now, rnd); early = []; }
  if (cracks.length) growCracks(now);
  const glassMoves = cracks.length > 0 && glassFrames < 12, ended = hadCracks && !cracks.length;
  if (video && videoLive && frameNew && video.readyState >= 2) fillTex(frameTex, video);
  const pageChanged = whole || frameNew || restless() || (P.comp.matteOn && P.comp.matteSrc === 'Glass' && (glassMoves || ended));

  if (pageChanged || glassMoves || ended || (cracks.length && lampMoves)) {
    if (glassMoves) { makeGlass(); glassFrames++; }
    if (ended) live = runs = [];
    render(now, pageChanged);
    if (cracks.length) watchSpeed(ms);
  }
  frameNew = false;
  hadCracks = cracks.length > 0;

  if (!shown) {
    shown = true;
    root.classList.add('art-ready');
  } else if (!glassReady && P.glass.on && !glassFails) warmUp();
}

// Runs each glass shader once on a single pixel, one per frame, so nothing is left to prepare at the first tap.
let warm = 0, openAt = 0;
function warmUp() {
  const name = ['field', 'light', 'glass'][warm];
  if (!built(name)) return;
  try {
    const t = layer('warm', 2, 2), p = use(name);
    set(p, t, { uPrev: fbo.page, uField: fbo.page, uLight: fbo.page, uPage: fbo.page, uSlope: [1, 0, 0], uBend: [1, 0, 0], uLook: [0, 0, 1, 0], uLamp: [0, 0, 0, 0] });
    if (name === 'field') { gl.uniform4fv(p.u.uSeeds.at, [0, 0, 1, 1, 1, 1, 0, 1]); gl.uniform4fv(p.u.uRays.at, [0, 0, 1, 1]); gl.uniform2f(p.u.uCount.at, 1, 2); }
    fill();
  } catch (err) { glassFails = true; console.warn('Glass is off:', err.message); return; }
  if (++warm < 3) return;
  layer('spare', W * glassRes, H * glassRes); layer('field', W * glassRes, H * glassRes); layer('light', W * glassRes / 2, H * glassRes / 2);
  glassReady = true;
  if (PAGE.openingCrack && !calm && !openAt) { openAt = 1; setTimeout(openingCrack, PAGE.openingDelay * 1000); }
}

// Slow graphics card? Lower the detail a step instead of stuttering. This times the card itself, not the screen, so a
// laptop in battery saver (30 pictures a second) keeps full detail.
let costs = [], skip = 0, watching = false, lastDrawn = 0;
function watchSpeed(ms) {
  const gap = ms - lastDrawn;
  lastDrawn = ms;
  if (skip > 0) { skip--; return; }                             // the first moments after a tap or a resize do not count
  if (!gl.fenceSync) { if (gap < 250) judge(gap, 26); return; }
  if (watching) return;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), start = performance.now();
  let last = start;
  watching = true;
  gl.flush();
  const look = () => {
    const t = performance.now(), awake = t - last < 16;
    last = t;
    if (gl.isContextLost()) { watching = false; return; }
    if (awake && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) { setTimeout(look, 3); return; }
    gl.deleteSync(fence);
    watching = false;
    if (awake) judge(t - start, 20);                            // the browser put the page to sleep for a moment: does not count
  };
  setTimeout(look, 3);
}
function judge(cost, limit) {
  costs.push(cost);
  if (costs.length < 21) return;
  const usual = costs.sort((a, b) => a - b)[10];
  costs = [];
  if (usual > limit && drop < 3) { drop++; layout(); }
}

function pointOnHello(dx, dy) {            // 0,0 = middle of "hello"; 1 = artwork width / height; y up
  return [(box[0] + dx * box[2]) * W, (1 - box[1] - dy * box[3]) * H];
}
function crackAt(px, py, rnd) {
  if (!P.glass.on || glassFails) return;
  const m = Math.min(W, H);
  if (early.length < 3) early.push([px / m, py / m, rnd]);      // picked up by the very next frame
}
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
  play();
  follow(e);
  crackAt(e.clientX, e.clientY);
});

window.addEventListener('pointerup', play, { passive: true });      // phones only count a finished tap as permission to play

// ---- start ----
function startGL() {
  const opts = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
  gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
  if (!gl) return false;
  parallel = gl.getExtension('KHR_parallel_shader_compile');
  fbo = {}; live = []; runs = []; watching = false; glassReady = false; warm = 0; shown = false; whole = true;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.disable(gl.BLEND);
  gl.enable(gl.SCISSOR_TEST);
  frameTex = makeTex(1, 1, gl.NEAREST);
  bgTex = makeTex(1, 1);
  buildShaders();
  return true;
}

// the first frame comes as a small picture, so hello is there at once and stays there if the video cannot play
function loadFirst() {
  const img = new Image();
  img.onload = () => { if (!videoLive) { fillTex(frameTex, img); frameReady = frameNew = true; } };
  img.src = canvas.dataset.first;
}

// the texture behind the letters
function loadTexture() {
  const plain = () => {
    gl.bindTexture(gl.TEXTURE_2D, bgTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([...rgb(P.bg.baseColor).map(v => Math.round(v * 255)), 255]));
    bgSize = [1, 1]; bgReady = whole = true;
  };
  if (!usesBg() || !canvas.dataset.texture) { plain(); return; }
  const img = new Image();
  img.onload = () => { fillTex(bgTex, img, true); bgSize = [img.naturalWidth, img.naturalHeight]; bgReady = whole = true; };
  img.onerror = plain;
  img.src = canvas.dataset.texture;
}

function play() {
  if (!video || calm || saving || !video.paused) return;
  video.preload = 'auto';
  video.muted = true;
  video.defaultPlaybackRate = video.playbackRate = P.txt.vidSpeed || 1;
  const p = video.play();
  if (p) p.catch(() => {});                // not allowed yet (battery saver): hello stands still until the first tap
}
function startVideo() {
  video = document.getElementById('hello-video');
  if (!video) return;
  const seen = () => { if (video.readyState >= 2 && !video.paused) { videoLive = true; frameReady = frameNew = true; } };
  if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) {
    const next = () => { seen(); video.requestVideoFrameCallback(next); };
    video.requestVideoFrameCallback(next);
  } else {
    let t = -1;
    setInterval(() => { if (video.currentTime !== t) { t = video.currentTime; seen(); } }, 16);
  }
  play();
}

try {
  if (typeof P === 'undefined') throw new Error('hello-look.js did not load');
  if (!startGL()) throw new Error('WebGL is not available');
  layout();
  loadFirst();
  loadTexture();
  startVideo();
  new ResizeObserver(layout).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (video) video.pause(); } else play(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); root.classList.remove('art-ready'); cracks = []; frameReady = bgReady = false; });
  canvas.addEventListener('webglcontextrestored', () => { startGL(); layout(); loadFirst(); loadTexture(); });
  requestAnimationFrame(tick);
} catch (err) {
  console.warn('Showing the plain picture of hello instead:', err.message);   // the <img> underneath stays visible
}

})();
