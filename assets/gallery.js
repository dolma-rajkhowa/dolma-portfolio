/* gallery.js
   1. Films play only while they are on the screen, in the sharpest version this computer can play easily.
   2. A tap on a work breaks the glass in front of it, then opens it big.
   You never need to edit this file. */
(() => {
'use strict';

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saving = !!(navigator.connection && navigator.connection.saveData);

// ---- 1. films ----
// The films that hang very large have a second, sharper copy (data-sharp, in a newer format) for computers that play it easily.
let sharp = false;
const asked = saving || innerWidth < 860 || !navigator.mediaCapabilities ? Promise.resolve() : navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: 'video/mp4; codecs="av01.0.08M.10"', width: 1920, height: 1080, bitrate: 5e6, framerate: 30 } })
  .then(a => { sharp = a.supported && a.smooth && a.powerEfficient; }, () => {});
const onScreen = new Set();
let viewing = false;
const run = v => asked.then(() => {
  if (!onScreen.has(v) || viewing) return;
  v.preload = 'auto'; v.play().then(() => {
    if (sharp && v.dataset.sharp) better(v, v.dataset.sharp);
    else if (v.dataset.full && v.getBoundingClientRect().width * devicePixelRatio > v.videoWidth * 1.1) better(v, v.dataset.full);     // a 4k or very big screen gets the full film on the wall too
  }, () => {});
});
const better = (v, src) => {                              // the sharper film loads behind the light one and takes its place once it can play through
  const full = document.createElement('video');
  Object.assign(full, { muted: true, loop: true, playsInline: true, preload: 'auto' });
  full.setAttribute('aria-hidden', 'true');
  full.addEventListener('canplaythrough', () => {
    full.addEventListener('seeked', () => { v.after(full); watch.unobserve(v); onScreen.delete(v); watch.observe(full); setTimeout(() => v.pause(), 400); }, { once: true });
    full.currentTime = v.currentTime % full.duration || 0.01;
  }, { once: true });
  full.src = src; delete v.dataset.sharp; delete v.dataset.full;
};
const watch = new IntersectionObserver(list => {
  for (const { target: v, isIntersecting } of list) {
    if (isIntersecting && !calm) { onScreen.add(v); if (!viewing) run(v); } else { onScreen.delete(v); v.pause(); hush(v); }
  }
}, { threshold: 0.1 });
document.querySelectorAll('.work video').forEach(v => watch.observe(v));
// films one screen below start loading early, so they are ready to play the moment they arrive: less waiting, no black boxes
const near = new IntersectionObserver(list => {
  for (const { target: v, isIntersecting } of list) if (isIntersecting && v.preload === 'none' && !saving) { v.preload = 'auto'; v.load(); near.unobserve(v); }
}, { rootMargin: '100% 0px' });
document.querySelectorAll('.work video').forEach(v => near.observe(v));

// films with music: the crystal under them turns the sound on and off. Only one film is loud at a time, and leaving the screen makes it quiet again
const loud = new Map();
const say = (b, on) => {
  b.setAttribute('aria-pressed', on); b.querySelector('span').textContent = on ? 'sound off' : 'sound on';
  if (window.crystal && window.crystal.renew) setTimeout(() => window.crystal.renew(b), 1500);      // after the crack has healed, the crystal shows the new word
};
function hush(v) { const b = loud.get(v); if (b && !v.muted) { v.muted = true; say(b, false); } }
document.querySelectorAll('.work .sound').forEach(b => {
  const v = b.closest('.work').querySelector('video'); if (!v) return;
  loud.set(v, b);
  b.addEventListener('click', () => {
    if (!v.muted) { hush(v); return; }
    loud.forEach((x, w) => { if (w !== v) hush(w); });
    v.muted = false; say(b, true);
    if (v.paused) v.play().catch(() => hush(v));
  });
});

// films that share a clock stay together: the two heat films show the same day at the same second
const mates = v => [...document.querySelectorAll(`.work video[data-together="${v.dataset.together}"]`)].filter(m => m !== v && !m.paused && m.readyState > 2);
document.querySelectorAll('.work video[data-together]').forEach(v => {
  v.addEventListener('playing', () => { const m = mates(v)[0]; if (m && Math.abs(m.currentTime - v.currentTime) > 0.12) v.currentTime = m.currentTime; });
  v.addEventListener('timeupdate', () => { if (v.muted) return; for (const m of mates(v)) if (Math.abs(m.currentTime - v.currentTime) > 0.25 && Math.abs(m.currentTime - v.currentTime) < v.duration - 1) m.currentTime = v.currentTime; });
});

// ---- 2. the big view ----
const works = [...document.querySelectorAll('.work > a')];
if (!works.length) return;
const view = document.createElement('dialog');
view.className = 'view';
view.tabIndex = -1;
view.setAttribute('aria-label', 'work, big');
view.innerHTML = '<div class="stage"></div><div class="view-bar"><p class="view-name" aria-live="polite"></p><nav>'
  + ['previous', 'next', 'close'].map(t => `<button class="plate"><span>${t}</span></button>`).join('') + '</nav></div>';
document.body.append(view);
const stage = view.querySelector('.stage'), name = view.querySelector('.view-name'), buttons = [...view.querySelectorAll('button')], [back, on, shut] = buttons;
let now = 0, turn = 0, coming = null;

const stop = v => { if (v && v.tagName === 'VIDEO') { v.pause(); v.removeAttribute('src'); v.load(); } };      // also stops the download
const empty = () => { turn++; stop(coming); coming = null; [...stage.children].forEach(stop); stage.replaceChildren(); };

// The copy from the page shows at once, because it is already here. The full one takes its place when it has arrived.
const show = i => {
  empty();
  now = (i + works.length) % works.length;
  const me = turn, a = works[now], small = a.querySelector('img, video');
  const film = /\.mp4$/i.test(a.href), sound = 'sound' in a.dataset;          // works with sound open in full, with a control bar
  const shape = (w, h) => { if (w && h) stage.style.setProperty('--shape', w / h); };
  const make = src => {
    const m = document.createElement(film ? 'video' : 'img');
    if (film) {
      Object.assign(m, { loop: true, playsInline: true, muted: !sound, controls: sound, preload: 'auto' });
      m.setAttribute('playsinline', '');
      m.setAttribute('aria-label', small.getAttribute('aria-label') || '');
    } else m.alt = small.alt;
    m.src = src;
    return m;
  };
  shape(small.getAttribute('width'), small.getAttribute('height'));
  const first = make(sound ? a.href : small.currentSrc || small.src);
  if (film) { first.poster = small.poster; first.play().catch(() => {}); }
  if (sound) first.addEventListener('loadedmetadata', () => { if (me === turn) shape(first.videoWidth, first.videoHeight); }, { once: true });
  stage.append(first);

  if (!sound && !saving) {
    const full = coming = make(a.href);
    const swap = () => {
      if (me !== turn) return;
      coming = null;
      stage.append(full);
      setTimeout(() => { if (me === turn) { stop(first); first.remove(); } }, 160);
    };
    if (film) {
      full.addEventListener('canplaythrough', () => {
        if (me !== turn) return;
        full.addEventListener('seeked', () => { if (me === turn) full.play().then(swap, () => {}); }, { once: true });
        full.currentTime = first.currentTime % full.duration || 0.01;
      }, { once: true });
    } else full.decode().then(swap, () => {});
  }

  const here = a.closest('.room'), room = 'quiet' in here.dataset ? '' : here.querySelector('h2').textContent, note = a.parentNode.querySelector('figcaption');
  name.textContent = note ? note.firstChild.textContent.trim() + (note.querySelector(':scope > span') ? ', ' + note.querySelector(':scope > span').textContent : '') : room;
  name.replaceChildren(...[...name.textContent].map(c => { if (c === ' ') return ' '; const i = document.createElement('i'); i.textContent = c; return i; })); name.classList.add('say');      // the name, letter by letter in hello's colours
};
const open = a => {
  if (view.open) return;
  viewing = true;
  onScreen.forEach(v => v.pause());               // the page rests while one work is big
  show(works.indexOf(a));
  view.showModal();
  view.focus();
  document.documentElement.classList.add('viewing');
  history.pushState({ view: true }, '');          // so the phone's back button closes the big view
  if (window.crystal) buttons.forEach(window.crystal.look);
};
const closed = () => {
  empty();
  viewing = false;
  onScreen.forEach(run);
  document.documentElement.classList.remove('viewing');
  if (history.state && history.state.view) history.back();
};
view.addEventListener('close', closed);
window.addEventListener('popstate', () => { if (view.open) view.close(); });
back.addEventListener('click', () => show(now - 1));
on.addEventListener('click', () => show(now + 1));
shut.addEventListener('click', () => setTimeout(() => view.close(), calm ? 0 : 260));
view.addEventListener('click', e => { if (e.target === view || e.target === stage) view.close(); });
view.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(now - 1); if (e.key === 'ArrowRight') show(now + 1); });

// on a phone: swipe sideways for the next work
let from = null;
stage.addEventListener('touchstart', e => {
  const zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
  from = e.touches.length === 1 && !zoomed && !e.target.controls ? [e.touches[0].clientX, e.touches[0].clientY] : null;
}, { passive: true });
stage.addEventListener('touchend', e => {
  if (!from) return;
  const x = e.changedTouches[0].clientX - from[0], y = e.changedTouches[0].clientY - from[1];
  from = null;
  if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.5) show(now + (x < 0 ? 1 : -1));
}, { passive: true });

for (const a of works) a.addEventListener('click', e => {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const media = [...a.querySelectorAll('img, video')].pop(), here = media.tagName === 'IMG' ? media.complete && media.naturalWidth : media.readyState >= 2;
  let broke = false;
  try { broke = !calm && here && window.crystal && window.crystal.break(a, e, media); } catch (err) { broke = false; }
  if (broke && media.pause) media.pause();
  setTimeout(() => open(a), broke ? window.crystal.CRYSTAL.openAfter * 1000 : 0);
});
})();
