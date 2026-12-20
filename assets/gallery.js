/* gallery.js
   1. Videos play only while they are on the screen.
   2. A tap on a work breaks the glass in front of it, then opens it big.
   You never need to edit this file. */
(() => {
'use strict';

const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- 1. videos ----
const watch = new IntersectionObserver(list => {
  for (const { target: v, isIntersecting } of list) {
    if (isIntersecting && !calm) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause();
  }
}, { threshold: 0.1 });
document.querySelectorAll('.work video').forEach(v => watch.observe(v));

// ---- 2. the big view ----
const works = [...document.querySelectorAll('.work > a')];
if (works.length) {
  const view = document.createElement('dialog');
  view.className = 'view';
  view.setAttribute('aria-label', 'work, big');
  view.innerHTML = '<div class="stage"></div><div class="view-bar"><p class="view-name" aria-live="polite"></p><div class="tabs">'
    + '<button class="glass tab" data-tint="blue" data-seed="11"><span>previous</span></button>'
    + '<button class="glass tab" data-tint="blue" data-seed="12"><span>next</span></button>'
    + '<button class="glass tab" data-tint="lilac" data-seed="13"><span>close</span></button></div></div>';
  document.body.append(view);
  const stage = view.querySelector('.stage'), name = view.querySelector('.view-name'), [back, on, shut] = view.querySelectorAll('button');
  let now = 0;

  const show = i => {
    now = (i + works.length) % works.length;
    const a = works[now], small = a.querySelector('img, video'), film = /\.mp4$/i.test(a.href);
    const big = document.createElement(film ? 'video' : 'img');
    if (film) {
      Object.assign(big, { loop: true, playsInline: true, autoplay: true, poster: small.poster || '' });
      big.setAttribute('playsinline', '');
      big.controls = 'sound' in a.dataset;          // only works with sound get a control bar
      big.muted = !big.controls;
    } else big.alt = small.alt;
    big.src = a.href;
    if (film) { big.setAttribute('aria-label', small.getAttribute('aria-label') || ''); big.play().catch(() => {}); }
    const [w, h] = [small.getAttribute('width'), small.getAttribute('height')];
    if (w && h) big.style.aspectRatio = w + ' / ' + h;
    stage.replaceChildren(big);
    const room = a.closest('.room').querySelector('h2').textContent, note = a.parentNode.querySelector('figcaption');
    name.textContent = note ? room + ', ' + note.textContent : room;
  };
  const open = a => {
    if (view.open) return;
    show(works.indexOf(a));
    view.showModal();
    document.documentElement.classList.add('viewing');
    if (window.glassTiles) view.querySelectorAll('.glass').forEach(window.glassTiles.add);
    history.pushState({ view: true }, '');          // so the phone's back button closes the big view
  };
  const closed = () => { stage.replaceChildren(); document.documentElement.classList.remove('viewing'); if (history.state && history.state.view) history.back(); };
  view.addEventListener('close', closed);
  window.addEventListener('popstate', () => { if (view.open) view.close(); });
  back.addEventListener('click', () => show(now - 1));
  on.addEventListener('click', () => show(now + 1));
  shut.addEventListener('click', () => setTimeout(() => view.close(), calm ? 0 : 260));
  view.addEventListener('click', e => { if (e.target === view || e.target === stage) view.close(); });
  view.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(now - 1); if (e.key === 'ArrowRight') show(now + 1); });

  for (const a of works) a.addEventListener('click', e => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const media = a.querySelector('img, video');
    let broke = false;
    try { broke = !calm && window.glassTiles && (media.naturalWidth || media.readyState >= 2) && window.glassTiles.breakPicture(a, media, e); } catch (err) { broke = false; }
    setTimeout(() => open(a), broke ? 520 : 0);
  });
}

// ---- 3. printing the résumé: open every part first ----
window.addEventListener('beforeprint', () => document.querySelectorAll('details').forEach(d => { d.open = true; }));
})();
