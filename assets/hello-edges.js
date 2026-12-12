// "hello" with stripes growing out of its edges, like the TouchDesigner
// noise -> threshold -> blur -> feedback growth. The word stays crisp on top.
//
// The same idea as the TD network, one step per frame:
//   Feedback TOP   -> we keep last frame's picture (the array "S") and reuse it
//   Blur TOP x2    -> a small blur and a big blur of that picture
//   Threshold TOP  -> small blur minus big blur, pushed hard to black or white
//   Noise TOP      -> random specks at the start, to give the stripes somewhere to begin
// Change the numbers in SETTINGS to change the look.

const SETTINGS = {
  word: 'hello',
  wordColour: '#ff2e2e',
  stripeColour: [255, 255, 255], // white stripes, like the banana
  stripeWidth: 1.6,     // bigger = fatter, fewer stripes (it's the big blur's size)
  reach: 0.38,          // how far the stripes grow out from the letters (share of letter height)
  growSpeed: 0.06,      // how fast the growth edge moves outward. Smaller = slower, more radiating stripes
  autoStart: 1,         // seconds before it starts growing
  brush: 0.22,          // your cursor lets stripes grow this far past the edge (share of letter height)
};

let font, sim, W, H, S, T, A, B, mask, distField, opened;
let front = 0, sizePx = 100, t0 = 0, x0 = 0, y0 = 0, d = 2;

function preload() { font = loadFont('assets/font_pixlefy.ttf'); }

function setup() {
  const box = document.getElementById('hello-grow');
  createCanvas(box.clientWidth, box.clientHeight).parent(box);
  pixelDensity(Math.min(2, window.devicePixelRatio || 1));
  build();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) noLoop();
}

function build() {
  sizePx = height * 0.5;
  const b = font.textBounds(SETTINGS.word, 0, 0, sizePx);
  x0 = (width - b.w) / 2 - b.x; y0 = (height - b.h) / 2 - b.y;

  // simulation grid, smaller than the screen. Big screens use 1 grid pixel per 2 screen pixels,
  // phones use 1 per 1, so the stripes keep the same size compared to the letters
  d = Math.max(1, Math.round(sizePx / 85));
  W = Math.ceil(width / d); H = Math.ceil(height / d);
  const n = W * H;
  S = new Float32Array(n); T = new Float32Array(n); A = new Float32Array(n); B = new Float32Array(n);
  opened = new Uint8Array(n);

  // mask: where the letters are (like a Text TOP)
  const g = createGraphics(W, H); g.pixelDensity(1); g.background(0); g.noStroke(); g.fill(255);
  g.textFont(font); g.textSize(sizePx / d); g.text(SETTINGS.word, x0 / d, y0 / d);
  g.loadPixels(); mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = g.pixels[i * 4] > 127 ? 1 : 0;
  g.remove();

  // distance from the letters, in grid pixels (so growth can spread outward evenly)
  distField = new Float32Array(n).fill(1e9);
  for (let i = 0; i < n; i++) if (mask[i]) distField[i] = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) relax(x, y, [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.41], [1, -1, 1.41]]);
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) relax(x, y, [[1, 0, 1], [0, 1, 1], [1, 1, 1.41], [-1, 1, 1.41]]);

  // Noise TOP: random specks everywhere; only the ones inside the growth edge count
  for (let i = 0; i < n; i++) S[i] = mask[i] ? 1 : Math.random();
  front = 1; t0 = millis();
}

function relax(x, y, steps) {
  const i = y * W + x;
  for (const [dx, dy, c] of steps) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const v = distField[yy * W + xx] + c; if (v < distField[i]) distField[i] = v;
  }
}

// Blur TOP: three quick box blurs in a row look like one smooth, round blur
function blur(src, dst, r) {
  boxBlur(src, dst, r); boxBlur(dst, dst, r); boxBlur(dst, dst, r);
}

// one box blur, run across then down
function boxBlur(src, dst, r) {
  const k = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    let s = 0; const row = y * W;
    for (let x = -r; x <= r; x++) s += src[row + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) {
      T[row + x] = s / k;
      s += src[row + Math.min(W - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += T[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) {
      dst[y * W + x] = s / k;
      s += T[Math.min(H - 1, y + r + 1) * W + x] - T[Math.max(0, y - r) * W + x];
    }
  }
}

function draw() {
  clear();
  const reach = sizePx * SETTINGS.reach / d;
  if ((millis() - t0) / 1000 > SETTINGS.autoStart && front < reach) front += SETTINGS.growSpeed;

  // your cursor opens up space near the letters for stripes to grow into
  if (mouseX > 0 && mouseY > 0 && mouseX < width && mouseY < height) {
    const mx = mouseX / d, my = mouseY / d, rr = sizePx * 0.12 / d, extra = sizePx * SETTINGS.brush / d;
    for (let y = Math.max(0, Math.floor(my - rr)); y < Math.min(H, my + rr); y++)
      for (let x = Math.max(0, Math.floor(mx - rr)); x < Math.min(W, mx + rr); x++) {
        const i = y * W + x;
        if ((x - mx) ** 2 + (y - my) ** 2 < rr * rr && distField[i] < reach + extra) opened[i] = 1;
      }
  }

  // one round of the feedback loop: small blur minus big blur, then a hard threshold
  const big = Math.max(2, Math.round(SETTINGS.stripeWidth * 2));
  blur(S, A, 1); blur(S, B, big);
  for (let i = 0; i < S.length; i++) {
    if (mask[i]) { S[i] = 1; continue; }
    if (distField[i] > front && !opened[i]) { S[i] = 0.5; continue; }   // grey = undecided, so no outline forms
    const v = (A[i] - B[i]) * 12 + 0.5;            // Threshold, with a soft edge
    S[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }

  // show the stripes (Out TOP), then the crisp word on top (Over TOP)
  const img = createImage(W, H); img.loadPixels();
  const [r, gC, bC] = SETTINGS.stripeColour;
  for (let i = 0; i < S.length; i++) {
    // fade out near the growth edge, so the stripes end in open tips instead of an outline
    const edgeFade = opened[i] ? 1 : Math.min(1, Math.max(0, (front - distField[i]) / 2));
    const a = mask[i] ? 0 : S[i] * 255 * edgeFade;
    img.pixels[i * 4] = r; img.pixels[i * 4 + 1] = gC; img.pixels[i * 4 + 2] = bC; img.pixels[i * 4 + 3] = a;
  }
  img.updatePixels();
  image(img, 0, 0, W * d, H * d);
  noStroke(); fill(SETTINGS.wordColour); textFont(font); textSize(sizePx); text(SETTINGS.word, x0, y0);
}

function doubleClicked() { build(); }   // start again (like the Keyboard In CHOP reset)
function keyPressed() { if (key === 'r') build(); }
function windowResized() {
  const box = document.getElementById('hello-grow');
  resizeCanvas(box.clientWidth, box.clientHeight); build();
}
document.addEventListener('visibilitychange', () => document.hidden ? noLoop() : loop());
