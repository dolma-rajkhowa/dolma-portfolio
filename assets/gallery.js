/* gallery.js
   1. Videos play only while they are on the screen.
   2. A tap on a work breaks the glass in front of it, then opens it big.
   You never need to edit this file. */
(() => {
'use strict';

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const saving = !!(navigator.connection && navigator.connection.saveData);

// ---- 1. videos ----
const onScreen = new Set();
let viewing = false;
const run = v => { v.preload = 'auto'; v.play().catch(() => {}); };
const watch = new IntersectionObserver(list => {
  for (const { target: v, isIntersecting } of list) {
    if (isIntersecting && !calm) { onScreen.add(v); if (!viewing) run(v); } else { onScreen.delete(v); v.pause(); }
  }
}, { threshold: 0.1 });
document.querySelectorAll('.work video').forEach(v => watch.observe(v));

// ---- 2. the big view ----
const works = [...document.querySelectorAll('.work > a')];
if (works.length) {
  const view = document.createElement('dialog');
  view.className = 'view';
  view.tabIndex = -1;
  view.setAttribute('aria-label', 'work, big');
  view.innerHTML = '<div class="stage"></div><div class="view-bar"><p class="view-name" aria-live="polite"></p><div class="tabs">'
    + '<button class="glass tab" data-tint="blue" data-seed="11"><span>previous</span></button>'
    + '<button class="glass tab" data-tint="blue" data-seed="12"><span>next</span></button>'
    + '<button class="glass tab" data-tint="lilac" data-seed="13"><span>close</span></button></div></div>';
  document.body.append(view);
  const stage = view.querySelector('.stage'), name = view.querySelector('.view-name'), [back, on, shut] = view.querySelectorAll('button');
  let now = 0, turn = 0, coming = null;

  const stop = v => { if (v && v.tagName === 'VIDEO') { v.pause(); v.removeAttribute('src'); v.load(); } };      // also stops the download
  const empty = () => { turn++; stop(coming); coming = null; [...stage.children].forEach(stop); stage.replaceChildren(); };

  // The light copy from the wall shows at once, because it is already here. The full one takes its place when it has arrived.
  const show = i => {
    empty();
    now = (i + works.length) % works.length;
    const me = turn, a = works[now], small = a.querySelector('img, video');
    const film = /\.mp4$/i.test(a.href), sound = 'sound' in a.dataset;          // works with sound open in full, with a control bar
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
    stage.style.setProperty('--shape', small.getAttribute('width') / small.getAttribute('height'));
    const first = make(sound ? a.href : small.currentSrc || small.src);
    if (film) { first.poster = small.poster; first.play().catch(() => {}); }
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

    const room = a.closest('.room').querySelector('h2').textContent, note = a.parentNode.querySelector('figcaption');
    name.textContent = note ? room + ', ' + note.textContent : room;
  };
  const open = a => {
    if (view.open) return;
    viewing = true;
    onScreen.forEach(v => v.pause());               // the wall rests while one work is big
    show(works.indexOf(a));
    view.showModal();
    view.focus();
    document.documentElement.classList.add('viewing');
    if (window.glassTiles) view.querySelectorAll('.glass').forEach(window.glassTiles.add);
    history.pushState({ view: true }, '');          // so the phone's back button closes the big view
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
    const media = a.querySelector('img, video'), here = media.tagName === 'IMG' ? media.complete && media.naturalWidth : media.readyState >= 2;
    let broke = false;
    try { broke = !calm && here && window.glassTiles && window.glassTiles.breakPicture(a, media, e); } catch (err) { broke = false; }
    setTimeout(() => open(a), broke ? 520 : 0);
  });
}

// ---- 3. printing the résumé: open every part first ----
window.addEventListener('beforeprint', () => document.querySelectorAll('details').forEach(d => { d.open = true; }));
})();
