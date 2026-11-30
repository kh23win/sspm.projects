/* =====================================================================
   SSPM — Micro-interactions, inspired by UI Moments
   (github.com/guanmo-ai/ui-moments, MIT). Additive and self-contained:
   it only observes the DOM the app already renders.
   - Ripple on buttons / tab bar      - Sliding pill in the bottom tab bar
   - Count-up for dashboard numbers   - Badge pop on notification count
   - Staggered rise-in for new cards  - Circular reveal for dark mode
   ===================================================================== */
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---- Ripple ---- */
document.addEventListener('pointerdown', (e) => {
  if (reduce) return;
  const host = e.target.closest('.btn, .bottom-nav a, .bottom-nav button');
  if (!host || host.disabled) return;
  host.classList.add('m-ripple-host');
  const r = host.getBoundingClientRect(), size = Math.max(r.width, r.height) * 2.2;
  const s = document.createElement('span');
  s.className = 'm-ripple';
  s.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  host.appendChild(s);
  s.addEventListener('animationend', () => s.remove());
}, { passive: true });

/* ---- Tab bar pill ---- */
function placePill() {
  const nav = document.getElementById('bnav');
  if (!nav || getComputedStyle(nav).display === 'none') return;
  let pill = nav.querySelector('.m-pill');
  if (!pill) { pill = document.createElement('span'); pill.className = 'm-pill'; pill.setAttribute('aria-hidden', 'true'); nav.prepend(pill); }
  const on = nav.querySelector('.on');
  if (!on) { pill.classList.remove('show'); return; }
  const nr = nav.getBoundingClientRect(), or = on.getBoundingClientRect();
  pill.style.transform = `translateX(${or.left - nr.left + or.width / 2 - 27}px)`;
  pill.classList.add('show');
}

/* ---- Count-up ---- */
const fmt = new Intl.NumberFormat('en-US');
function countUp(el) {
  if (el.dataset.mCounted) return;
  el.dataset.mCounted = '1';
  const node = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.nodeValue));
  if (!node) return;
  const m = node.nodeValue.match(/^(\s*)([\d,]+)(\D*)$/);
  if (!m) return; // decimals, ranges, Arabic digits: leave as-is
  const target = +m[2].replace(/,/g, '');
  if (!target || reduce) return;
  const t0 = performance.now(), dur = Math.min(900, 400 + Math.log10(target + 1) * 120);
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur), v = Math.round(target * (1 - Math.pow(1 - p, 3)));
    node.nodeValue = m[1] + (m[2].includes(',') ? fmt.format(v) : v) + m[3];
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---- Rise-in for freshly rendered cards ---- */
function rise(root) {
  if (reduce) return;
  let i = 0;
  root.querySelectorAll(':scope > .card, :scope > .kpis, :scope > .grid > *, :scope > section, :scope > .tbl-wrap').forEach((el) => {
    if (el.dataset.mRise) return;
    el.dataset.mRise = '1';
    el.style.setProperty('--i', Math.min(i++, 8));
    el.classList.add('m-rise');
  });
}

/* ---- Badge pop ---- */
const badgeSeen = new WeakMap();
function badges() {
  document.querySelectorAll('.icon-btn .dot').forEach((d) => {
    const prev = badgeSeen.get(d), cur = d.textContent;
    if (prev !== undefined && prev !== cur && !reduce) {
      d.classList.remove('m-bump'); void d.offsetWidth; d.classList.add('m-bump');
    }
    badgeSeen.set(d, cur);
  });
}

/* ---- Observe the app ---- */
let queued = false;
function scan() {
  queued = false;
  const view = document.getElementById('view');
  if (view && !view.querySelector('.m-skel')) {
    view.querySelectorAll('.kpi .val').forEach(countUp);
    rise(view);
  }
  placePill();
  badges();
}
new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan); } })
  .observe(document.body, { childList: true, subtree: true, characterData: true });
window.addEventListener('resize', placePill);
window.addEventListener('hashchange', () => requestAnimationFrame(placePill));

/* ---- Theme switch with circular reveal (used by app.js) ---- */
let lastPoint = null;
document.addEventListener('pointerdown', (e) => { lastPoint = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });
export function themeReveal(apply) {
  if (reduce || !document.startViewTransition) { apply(); return; }
  const x = lastPoint ? lastPoint.x : innerWidth / 2, y = lastPoint ? lastPoint.y : 0;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const s = document.documentElement.style;
  s.setProperty('--m-x', x + 'px'); s.setProperty('--m-y', y + 'px'); s.setProperty('--m-r', r + 'px');
  document.startViewTransition(apply);
}

/* ---- Skeleton markup (used by app.js while a page loads) ---- */
export function skeleton(label) {
  return `<div class="m-skel" role="status"><span class="m-sr">${label}</span>
    <i class="m-h"></i><i class="m-t"></i>
    <div class="m-row"><i class="m-card"></i><i class="m-card"></i><i class="m-card"></i><i class="m-card"></i></div>
    <i class="m-wide"></i></div>`;
}
