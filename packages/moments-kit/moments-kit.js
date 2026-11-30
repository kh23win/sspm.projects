/* =====================================================================
   Moments Kit — framework-agnostic micro-interactions (ES module)
   Inspired by the open-source UI Moments gallery
   (github.com/guanmo-ai/ui-moments, MIT). Rewritten, no code copied.

   Zero dependencies. Works with plain HTML, React, Vue, Svelte, etc.
   It observes the DOM and activates behaviour from `data-mk` attributes,
   so it keeps working as a framework re-renders.

   Usage:
     import { toast, skeleton, themeReveal } from './moments-kit.js';
   or just include the script — auto-init runs on load.

   Opt-in attributes:
     data-mk="press"  → press-scale + ripple
     data-mk="count"  → count-up the integer inside the element
     data-mk="rise"   → stagger direct children into view
     data-mk="pill"   → sliding pill tracks the active child
                        (child with [aria-current], .is-active, or .on)
     data-mk="badge"  → pop when the element's number text changes
   ===================================================================== */
const mm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const reduced = () => mm.matches;

/* ---------- Ripple + press ---------- */
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => {
    if (reduced()) return;
    const host = e.target.closest('[data-mk~="press"]');
    if (!host || host.disabled) return;
    host.classList.add('mk-ripple-host');
    const r = host.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const s = document.createElement('span');
    s.className = 'mk-ripple';
    s.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
    host.appendChild(s);
    s.addEventListener('animationend', () => s.remove());
  }, { passive: true });

  /* remember pointer for theme reveal */
  document.addEventListener('pointerdown', (e) => { lastPoint = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });
}

/* ---------- Count-up ---------- */
const nf = new Intl.NumberFormat();
function countUp(el) {
  if (el.dataset.mkCounted) return;
  const node = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.nodeValue));
  if (!node) return;
  const m = node.nodeValue.match(/^(\s*)([\d,]+)(\D*)$/);
  if (!m) return;                       // decimals / ranges / non-Latin digits: leave as-is
  el.dataset.mkCounted = '1';
  const target = +m[2].replace(/,/g, '');
  if (!target || reduced()) return;
  const grouped = m[2].includes(',');
  const t0 = performance.now();
  const dur = Math.min(900, 400 + Math.log10(target + 1) * 120);
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const v = Math.round(target * (1 - Math.pow(1 - p, 3)));
    node.nodeValue = m[1] + (grouped ? nf.format(v) : v) + m[3];
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Rise-in ---------- */
function rise(root) {
  if (reduced()) return;
  let i = 0;
  [...root.children].forEach((el) => {
    if (el.dataset.mkRise) return;
    el.dataset.mkRise = '1';
    el.style.setProperty('--mk-i', Math.min(i++, 10));
    el.classList.add('mk-rise');
  });
}

/* ---------- Sliding pill ---------- */
const ACTIVE = '[aria-current]:not([aria-current="false"]), .is-active, .on, .active';
function placePill(nav) {
  if (getComputedStyle(nav).display === 'none') return;
  let pill = nav.querySelector(':scope > .mk-pill');
  if (!pill) { pill = document.createElement('span'); pill.className = 'mk-pill'; pill.setAttribute('aria-hidden', 'true'); nav.prepend(pill); }
  const on = nav.querySelector(ACTIVE);
  if (!on) { pill.classList.remove('mk-show'); return; }
  const nr = nav.getBoundingClientRect();
  const or = on.getBoundingClientRect();
  pill.style.width = or.width + 'px';
  pill.style.height = or.height + 'px';
  pill.style.transform = `translate(${or.left - nr.left}px, ${or.top - nr.top}px)`;
  pill.classList.add('mk-show');
}
function allPills() { document.querySelectorAll('[data-mk~="pill"]').forEach(placePill); }

/* ---------- Badge pop ---------- */
const seen = new WeakMap();
function badges() {
  document.querySelectorAll('[data-mk~="badge"]').forEach((d) => {
    const prev = seen.get(d);
    const cur = d.textContent.trim();
    if (prev !== undefined && prev !== cur && !reduced()) {
      d.classList.remove('mk-bump'); void d.offsetWidth; d.classList.add('mk-bump');
    }
    seen.set(d, cur);
  });
}

/* ---------- Public helpers ---------- */
let toastBox = null;
export function toast(msg, kind = 'ok', ms) {
  if (typeof document === 'undefined') return;
  if (!toastBox) { toastBox = document.createElement('div'); toastBox.className = 'mk-toasts'; document.body.appendChild(toastBox); }
  const life = ms ?? (kind === 'bad' ? 5200 : 2800);
  const el = document.createElement('div');
  el.className = 'mk-toast' + (kind === 'bad' ? ' mk-bad' : '');
  el.style.setProperty('--mk-life', life + 'ms');
  el.setAttribute('role', 'status');
  el.textContent = msg;
  toastBox.appendChild(el);
  setTimeout(() => { el.classList.add('mk-out'); setTimeout(() => el.remove(), 300); }, life);
  return el;
}

export function skeleton(label = 'Loading…') {
  return `<div class="mk-skel" role="status"><span class="mk-sr">${label}</span>` +
    `<i class="mk-h"></i><i class="mk-t"></i>` +
    `<div class="mk-row"><i class="mk-c"></i><i class="mk-c"></i><i class="mk-c"></i><i class="mk-c"></i></div>` +
    `<i class="mk-w"></i></div>`;
}

let lastPoint = null;
export function themeReveal(apply) {
  if (reduced() || typeof document === 'undefined' || !document.startViewTransition) { apply(); return; }
  const x = lastPoint ? lastPoint.x : innerWidth / 2;
  const y = lastPoint ? lastPoint.y : 0;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const s = document.documentElement.style;
  s.setProperty('--mk-x', x + 'px'); s.setProperty('--mk-y', y + 'px'); s.setProperty('--mk-r', r + 'px');
  document.startViewTransition(apply);
}

/* ---------- Scan + observe ---------- */
function scan() {
  document.querySelectorAll('[data-mk~="count"]').forEach(countUp);
  document.querySelectorAll('[data-mk~="rise"]').forEach(rise);
  allPills();
  badges();
}

let started = false;
export function init() {
  if (started || typeof document === 'undefined') return;
  started = true;
  let queued = false;
  const run = () => { queued = false; scan(); };
  new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ['class', 'aria-current'] });
  window.addEventListener('resize', allPills);
  window.addEventListener('hashchange', () => requestAnimationFrame(allPills));
  if (mm.addEventListener) mm.addEventListener('change', scan);
  scan();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}

export default { toast, skeleton, themeReveal, init };
