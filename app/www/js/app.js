/* SSPM Management System — shell, router, auth, notifications, search */
import { S, api, GET, POST, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, store, refreshLookups, dateTime, formModal, modal, errMsg, confirmBox, ENG } from './core.js';
import * as O from './offline.js';
import * as Dash from './pages/dashboard.js';
import * as Proj from './pages/projects.js';
import * as Svc from './pages/services.js';
import * as Field from './pages/field.js';
import * as Tnd from './pages/tenders.js';
import * as Fin from './pages/finance.js';
import * as Crm from './pages/crm.js';
import * as Work from './pages/work.js';
import * as Rep from './pages/reports.js';
import * as Adm from './pages/admin.js';
import { themeReveal, skeleton } from './moments.js';

const NAV = [
  ['g_main', [['dashboard', 'dashboard', '#/dashboard', 'dashboard']]],
  ['g_review', [['rv_drawings', 'layers', '#/services?service_type=drawing_review', 'services'], ['rv_contracts', 'contract', '#/services?service_type=contract_review', 'services'],
    ['rv_quotes', 'receipt', '#/services?service_type=quote_review', 'services'], ['rv_tenders', 'gavel', '#/tenders', 'tenders']]],
  ['g_ops', [['projects', 'folder', '#/projects', 'projects'], ['services', 'service', '#/services', 'services'], ['visits', 'pin', '#/visits', 'visits'],
    ['subscriptions', 'repeat', '#/subscriptions', 'subscriptions'], ['tasks', 'check', '#/tasks', 'tasks'], ['documents', 'file', '#/documents', 'documents']]],
  ['g_fin', [['contracts', 'contract', '#/contracts', 'contracts'], ['invoices', 'receipt', '#/invoices', 'invoices'], ['payments', 'wallet', '#/payments', 'payments'], ['expenses', 'expense', '#/expenses', 'expenses']]],
  ['g_crm', [['clients', 'building', '#/parties?kind=client', 'parties'], ['contractors', 'helmet', '#/parties?kind=contractor', 'parties'], ['suppliers', 'truck', '#/parties?kind=supplier', 'parties']]],
  ['g_admin', [['reports', 'chart', '#/reports', 'reports'], ['users', 'users', '#/users', 'users'], ['settings', 'settings', '#/settings', 'settings'], ['audit', 'shield', '#/audit', 'audit']]],
];

const ROUTES = [
  [/^\/dashboard$/, Dash.render], [/^\/notifications$/, Adm.notificationsPage],
  [/^\/projects$/, Proj.list], [/^\/projects\/(\d+)(?:\/(\w+))?$/, Proj.detail],
  [/^\/services$/, Svc.list], [/^\/services\/(\d+)$/, Svc.detail], [/^\/services\/(\d+)\/report$/, (a) => import('./pages/workspace.js').then((W) => W.report(a))],
  [/^\/visits$/, Field.visits], [/^\/visits\/(\d+)$/, Field.visitDetail], [/^\/subscriptions$/, Field.subscriptions], [/^\/subscriptions\/(\d+)$/, Field.subscriptionDetail],
  [/^\/tenders$/, Tnd.list], [/^\/tenders\/(\d+)(?:\/(\w+))?$/, Tnd.detail],
  [/^\/contracts$/, Fin.contracts], [/^\/contracts\/(\d+)$/, Fin.contractDetail], [/^\/invoices$/, Fin.invoices], [/^\/invoices\/(\d+)$/, Fin.invoiceDetail],
  [/^\/invoices\/(\d+)\/print$/, Fin.invoicePrint], [/^\/payments$/, Fin.payments], [/^\/expenses$/, Fin.expenses],
  [/^\/parties$/, Crm.list], [/^\/parties\/(\d+)$/, Crm.detail],
  [/^\/tasks$/, Work.tasks], [/^\/documents$/, Work.documents],
  [/^\/reports$/, Rep.list], [/^\/reports\/(\w+)$/, Rep.view],
  [/^\/users$/, Adm.users], [/^\/settings(?:\/(\w+))?$/, Adm.settings], [/^\/audit$/, Adm.audit],
];

/* ---------------- theme / language ---------------- */
function setLang(l) { S.lang = l; store.set('sspm_lang', l); document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; document.title = t('app_name'); }
function setPalette(p) { document.documentElement.setAttribute('data-palette', p); store.set('sspm_app_palette', p); themeColor(); }
function themeColor() { const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = document.documentElement.classList.contains('dark') ? '#111a24' : '#eef0f2'; }
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; const b = document.querySelector('[data-act="install"]'); if (b) b.hidden = false; });
function toggleDark() { themeReveal(() => { const d = document.documentElement.classList.toggle('dark'); store.set('sspm_dark', d ? '1' : '0'); themeColor(); }); }

/* ---------------- login ---------------- */
function renderLogin(msg) {
  document.body.innerHTML = `<div class="login">
    <div class="login-art"><div class="row" style="gap:14px"><img src="logo.png" alt="SSPM" style="width:58px;height:58px;border-radius:50%;background:#fff"><div><b style="font:800 22px var(--font-display)">SSPM <span style="color:hsl(var(--brand))">Projects</span></b><div style="color:hsl(0 0% 100%/.6);font-size:12px;letter-spacing:.4px">Sustainable Solutions Project Management</div></div></div>
      <div><h2>${t('login_hero')}</h2><p>${t('login_sub')}</p></div><small style="color:hsl(0 0% 100%/.45)">People. Process. Projects. A better tomorrow.</small></div>
    <div class="login-form"><form id="lf" autocomplete="on">
      <img class="logo" src="logo.png" alt="SSPM"><div><div class="page-head" style="margin:0"><div><div class="kicker">${t('app_name')}</div><h1>${t('login_title')}</h1></div></div></div>
      ${msg ? `<div class="pill bad" style="height:auto;padding:8px 12px;border-radius:10px">${esc(msg)}</div>` : ''}
      <div class="field"><label>${t('email')}</label><input name="email" type="email" required autocomplete="username" dir="ltr"></div>
      <div class="field"><label>${t('password')}</label><input name="password" type="password" required autocomplete="current-password" dir="ltr"></div>
      <button class="btn btn-primary" style="height:46px">${t('signin')} ${ic('arrow')}</button>
      <div class="row muted small"><button type="button" class="btn btn-ghost btn-sm" id="lg-lang">${S.lang === 'ar' ? 'English' : 'العربية'}</button><span class="spacer"></span><span>© SSPM Projects</span></div>
    </form></div></div>`;
  $('#lg-lang').onclick = () => { setLang(S.lang === 'ar' ? 'en' : 'ar'); renderLogin(); };
  $('#lf').onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await api('POST', '/auth/login', { email: f.get('email'), password: f.get('password') }); await boot(true); }
    catch (err) { renderLogin(errMsg(err)); }
  };
}

async function forcePasswordChange() {
  await formModal({ title: t('change_password'), size: 'narrow', saveText: t('save'),
    fields: [{ k: 'current_password', l: ['كلمة المرور الحالية', 'Current password'], type: 'password', req: true, full: true },
      { k: 'new_password', l: ['كلمة المرور الجديدة', 'New password'], type: 'password', req: true, full: true, hint: ['10 أحرف على الأقل، حروف وأرقام', 'At least 10 characters, letters and numbers'] }],
    submit: (v) => POST('/auth/change-password', v) });
}

/* ---------------- shell ---------------- */
function renderShell() {
  const u = S.user;
  const navHtml = NAV.map(([g, items]) => {
    const vis = items.filter(([, , , mod]) => !mod || can(mod));
    if (!vis.length) return '';
    return `<div class="side-group"><p>${t(g)}</p>${vis.map(([k, icon, href]) => `<a class="nav-link" href="${href}" data-nav="${href}">${ic(icon)}<span>${t(k)}</span>${k === 'notifications' ? '<span class="count" id="nav-unread" hidden></span>' : ''}</a>`).join('')}</div>`;
  }).join('');
  const quick = [['services', 'rv:drawing_review', ['مراجعة مخططات', 'Drawing review'], 'layers'], ['services', 'rv:contract_review', ['مراجعة عقد', 'Contract review'], 'contract'], ['services', 'rv:quote_review', ['مراجعة عرض سعر', 'Quotation review'], 'receipt'],
    ['projects', 'project', ['مشروع جديد', 'New project'], 'folder'], ['services', 'service', ['خدمة مستقلة أخرى', 'Other service'], 'service'], ['visits', 'visit', ['زيارة ميدانية', 'Site visit'], 'pin'],
    ['subscriptions', 'subscription', ['اشتراك متكرر', 'Subscription'], 'repeat'], ['tenders', 'tender', ['مناقصة', 'Tender'], 'gavel'], ['invoices', 'invoice', ['فاتورة', 'Invoice'], 'receipt'],
    ['payments', 'payment', ['تسجيل دفعة', 'Record payment'], 'wallet'], ['tasks', 'task', ['مهمة', 'Task'], 'check'], ['parties', 'client', ['عميل', 'Client'], 'building']].filter(([m]) => can(m, 'create'));
  document.body.innerHTML = `<div class="app">
    <aside class="side" id="side"><div class="side-brand"><img src="logo.png" alt="SSPM"><div><b>SSPM <span>Projects</span></b><small>${t('tagline')}</small></div></div>${navHtml}
      <div class="side-foot">SSPM Projects · sspm.ae</div></aside>
    <div class="main">
      <header class="top">
        <button class="icon-btn burger" id="burger" aria-label="menu">${ic('menu')}</button>
        <button class="back-btn" id="backbtn" hidden title="${tt('رجوع', 'Back')}">${ic('back')}<span>${tt('رجوع', 'Back')}</span></button>
        <div class="top-title" id="toptitle"></div>
        <div class="search"><input id="gsearch" placeholder="${t('search_ph')}" autocomplete="off">${ic('search')}<kbd>/</kbd><div class="search-results" id="gresults" hidden></div></div>
        <div class="top-actions">
          ${quick.length ? `<div class="dd"><button class="btn btn-primary btn-sm" id="qbtn">${ic('plus')}<span class="hide-sm">${t('new')}</span></button><div class="dd-menu" id="qmenu" hidden>${quick.map(([, k, l, i]) => `<button data-q="${k}">${ic(i)}${esc(tt(...l))}</button>`).join('')}</div></div>` : ''}
          <button class="icon-btn" id="syncbtn" title="${tt('المزامنة والبيانات على الجهاز', 'Sync & on-device data')}">${ic('refresh')}<span class="dot" id="syncdot" hidden></span></button>
          <button class="icon-btn hide-sm" id="dbtn" title="${t('dark')}">${ic('moon')}</button>
          <button class="icon-btn lang-btn" id="lbtn">${S.lang === 'ar' ? 'EN' : 'ع'}</button>
          <div class="dd"><button class="icon-btn" id="nbtn">${ic('bell')}<span class="dot" id="ndot" hidden></span></button><div class="dd-menu notif-panel" id="nmenu" hidden></div></div>
          <div class="dd"><button class="user-chip" id="ubtn"><span class="avatar">${esc((nm(u) || '?').trim().charAt(0))}</span><span class="who"><b>${esc(nm(u))}</b><small>${esc(tt(u.role_ar, u.role_en))}</small></span></button>
            <div class="dd-menu" id="umenu" hidden><button data-act="dark">${ic('moon')}${tt('الوضع الداكن / الفاتح', 'Dark / light mode')}</button><button data-act="install" hidden>${ic('download')}${tt('تثبيت التطبيق على الجهاز', 'Install the app')}</button>${ENG.mod ? '' : `<button data-act="pw">${ic('key')}${t('change_password')}</button><hr><button data-act="logout">${ic('logout')}${t('logout')}</button>`}</div></div>
        </div>
      </header>
      <div class="offline-bar" id="offbar">${ic('alert')}<span>${tt('أنت تعمل بدون اتصال — تُعرض البيانات المحفوظة على الجهاز، وتُحفظ تعديلاتك محليًا وتُزامن تلقائيًا عند عودة الاتصال.', 'Working offline — showing data saved on this device; your changes are kept locally and sync automatically when the connection returns.')}</span></div>
      <main class="content" id="view"></main>
    </div></div>
    <nav class="bottom-nav" id="bnav">${[['#/dashboard', 'dashboard', 'dashboard', 'dashboard'], ['#/projects', 'folder', 'projects', 'projects'], ['#/visits', 'pin', 'visits', 'visits'], ['#/tasks', 'check', 'tasks', 'tasks']]
      .filter(([, , , m]) => can(m)).map(([h, i, k]) => `<a href="${h}" data-bn="${h}">${ic(i)}<span>${esc(tt(...{ dashboard: ['الرئيسية', 'Home'], projects: ['المشاريع', 'Projects'], visits: ['الزيارات', 'Visits'], tasks: ['المهام', 'Tasks'] }[k]))}</span></a>`).join('')}
      <button id="bmore">${ic('menu')}<span>${tt('المزيد', 'More')}</span></button></nav>`;
  $('#bmore').onclick = (e) => { e.stopPropagation(); document.body.classList.add('nav-open'); };
  if (installEvt) $('[data-act="install"]').hidden = false;
  themeColor();

  const dd = (btn, menu) => { $(btn).onclick = (e) => { e.stopPropagation(); const m = $(menu); const was = m.hidden; $$('.dd-menu').forEach((x) => (x.hidden = true)); m.hidden = !was; if (menu === '#nmenu' && !m.hidden) loadNotifs(); }; };
  if ($('#qbtn')) dd('#qbtn', '#qmenu'); dd('#nbtn', '#nmenu'); dd('#ubtn', '#umenu');
  $('#backbtn').onclick = goBack;
  if (!window.__sspmBound) document.addEventListener('click', (e) => { if (!e.target.closest('.dd')) $$('.dd-menu').forEach((x) => (x.hidden = true)); if (!e.target.closest('.search')) $('#gresults').hidden = true; });
  $('#burger').onclick = () => document.body.classList.toggle('nav-open');
  if (!window.__sspmBound) document.body.addEventListener('click', (e) => { if (document.body.classList.contains('nav-open') && (e.target.closest('.nav-link') || (!e.target.closest('.side') && !e.target.closest('#burger') && !e.target.closest('#bmore')))) document.body.classList.remove('nav-open'); });
  $('#dbtn').onclick = toggleDark;
  $('#syncbtn').onclick = () => (ENG.mod ? enginePanel() : syncPanel());
  updateSyncBadge();
  $('#lbtn').onclick = () => { setLang(S.lang === 'ar' ? 'en' : 'ar'); renderShell(); route(); };
  if (!window.__sspmBound) on(document.body, 'click', '[data-q]', (e, el) => quickCreate(el.dataset.q));
  window.__sspmBound = true; window.__sspmKeys = true;
  on($('#umenu'), 'click', '[data-act]', async (e, el) => {
    if (el.dataset.act === 'logout') {
      if (ENG.mod) { await POST('/auth/logout').catch(() => {}); S.user = null; location.hash = ''; renderLogin(); return; }
      const p = (await O.pending()).length;
      if (p && !(await confirmBox(tt(`لديك ${p} تعديل لم يُزامن بعد وسيُحذف من الجهاز عند الخروج. متابعة؟`, `${p} change(s) not synced yet will be removed from this device. Continue?`), { danger: true }))) return;
      await POST('/auth/logout').catch(() => {}); await O.clearAll(); location.hash = ''; renderLogin();
    }
    if (el.dataset.act === 'dark') { toggleDark(); $('#umenu').hidden = true; }
    if (el.dataset.act === 'install' && installEvt) { installEvt.prompt(); installEvt = null; el.hidden = true; }
    if (el.dataset.act === 'pw') { const ok = await forcePasswordChange(); if (ok) toast(t('saved')); }
  });
  /* global search */
  let timer; const gs = $('#gsearch');
  gs.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
    const q = gs.value.trim(); const box = $('#gresults'); if (q.length < 2) { box.hidden = true; return; }
    const r = await GET('/search?q=' + encodeURIComponent(q)).catch(() => ({ results: [] }));
    const href = { project: '#/projects/', service: '#/services/', party: '#/parties/', invoice: '#/invoices/', tender: '#/tenders/', contract: '#/contracts/', subscription: '#/subscriptions/' };
    const tl = { project: ['مشروع', 'Project'], service: ['خدمة', 'Service'], party: ['جهة', 'Party'], invoice: ['فاتورة', 'Invoice'], tender: ['مناقصة', 'Tender'], contract: ['عقد', 'Contract'], subscription: ['اشتراك', 'Subscription'] };
    box.innerHTML = r.results.length ? r.results.map((x) => `<a href="${href[x.type]}${x.id}"><span class="tag">${esc(tt(...tl[x.type]))}</span><b>${esc(x.label || '')}</b><span class="ref" style="margin-inline-start:auto">${esc(x.ref || '')}</span></a>`).join('') : `<div class="empty" style="padding:18px">${t('no_data')}</div>`;
    box.hidden = false;
  }, 220); });
  gs.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const a = $('#gresults a'); if (a) { location.hash = a.getAttribute('href'); $('#gresults').hidden = true; gs.blur(); } } });
  if (!window.__sspmKeys) document.addEventListener('keydown', (e) => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); gs.focus(); } });
  on($('#nmenu'), 'click', '[data-readall]', async (e) => { e.stopPropagation(); await POST('/notifications/read', { all: true }); loadNotifs(); pollUnread(); });
  on($('#nmenu'), 'click', '[data-nid]', async (e, el) => { await POST('/notifications/read', { ids: [el.dataset.nid] }); pollUnread(); });
}

export function notifHref(n) {
  const m = { invoice: '#/invoices/', project: '#/projects/', visit: '#/visits/', contract: '#/contracts/', subscription: '#/subscriptions/', tender: '#/tenders/', task: '#/tasks?open=' };
  return n.entity_type && m[n.entity_type] ? m[n.entity_type] + n.entity_id : '#/notifications';
}
async function loadNotifs() {
  const box = $('#nmenu');
  const r = await GET('/notifications?limit=20').catch(() => ({ rows: [] }));
  box.innerHTML = `<div class="card-head"><h3>${t('notifications')}</h3><div class="actions"><button class="btn btn-ghost btn-sm" data-readall>${t('mark_all_read')}</button></div></div>
    ${r.rows.length ? r.rows.map((n) => `<a class="notif ${n.severity} ${n.read_at ? '' : 'unread'}" href="${notifHref(n)}" data-nid="${n.id}"><i></i><div><p>${esc(tt(n.title_ar, n.title_en))}</p><small>${dateTime(n.created_at)}</small></div></a>`).join('') : `<div class="empty">${t('no_data')}</div>`}
    <div style="padding:8px"><a class="btn btn-ghost btn-sm" style="width:100%" href="#/notifications">${t('view_all')}</a></div>`;
}
async function pollUnread() {
  try { const r = await GET('/notifications?unread=1&limit=1'); const d = $('#ndot'), n = $('#nav-unread');
    if (d) { d.hidden = !r.unread; d.textContent = r.unread > 99 ? '99+' : r.unread; } if (n) { n.hidden = !r.unread; n.textContent = r.unread; } } catch {}
}

async function quickCreate(k) {
  if (k.startsWith('rv:')) return Svc.create({ service_type: k.slice(3), request_date: new Date().toISOString().slice(0, 10), status: 'in_progress' });
  const go = { project: Proj.create, service: Svc.create, visit: Field.createVisit, subscription: Field.createSubscription, tender: Tnd.create, invoice: Fin.createInvoice, payment: Fin.recordPayment, task: Work.createTask, client: () => Crm.create('client') }[k];
  if (go) await go();
}

/* ---------------- router ---------------- */
let current = 0;
export async function route(opts = {}) {
  if (!S.user) return;
  const raw = location.hash.slice(1) || '/dashboard';
  const [path, q] = raw.split('?'); const query = Object.fromEntries(new URLSearchParams(q || ''));
  $$('[data-bn]').forEach((a) => a.classList.toggle('on', path.startsWith(a.dataset.bn.slice(1))));
  $$('.nav-link').forEach((a) => { const h = a.dataset.nav.slice(1); const [hp, hq] = h.split('?'); a.classList.toggle('active', (path === hp || path.startsWith(hp + '/')) && (hq ? raw.includes(hq) : !(hp === '/services' && raw.includes('service_type=')))); });
  /* fresh container on every screen: listeners from the previous screen must not stack (duplicate dialogs) */
  const old = $('#view'); if (!old) return; const keepY = opts.keep ? window.scrollY : null; const keepH = opts.keep ? old.offsetHeight : 0;
  const view = old.cloneNode(false); old.replaceWith(view); if (opts.keep) view.style.minHeight = keepH + 'px';
  const r = ROUTES.find(([re]) => re.test(path));
  if (!r) { if (/undefined|null/.test(path)) { history.back(); return; } location.hash = '#/dashboard'; return; }
  const token = ++current;
  if (!opts.keep) { view.innerHTML = skeleton(t('loading')); window.scrollTo(0, 0); }
  const bb = $('#backbtn'); if (bb) bb.hidden = path === '/dashboard';
  try { await r[1]({ el: view, params: path.match(r[0]).slice(1), query, isCurrent: () => token === current });
    if (token === current && $('#toptitle')) $('#toptitle').textContent = (view.querySelector('.page-head h1') || {}).textContent || '';
    if (keepY !== null) { window.scrollTo(0, keepY); setTimeout(() => { view.style.minHeight = ''; }, 300); } }
  catch (e) { if (token === current) view.innerHTML = `<div class="card empty">${ic('alert')}<b>${esc(errMsg(e))}</b><a class="btn mt" href="#/dashboard">${t('dashboard')}</a></div>`; console.error(e); }
}
let navDepth = 0;
window.addEventListener('hashchange', () => { navDepth++; route(); });
/* back: previous screen inside the app, or the parent list when opened directly */
function goBack() {
  if (navDepth > 0) { navDepth -= 2; history.back(); return; }
  const path = (location.hash.slice(1) || '/dashboard').split('?')[0]; const parts = path.split('/').filter(Boolean);
  location.hash = parts.length > 1 ? '#/' + parts.slice(0, parts.length - 1).join('/').replace(/\/\d+$/, '') : '#/dashboard';
}
window.addEventListener('keydown', (e) => { if (e.altKey && e.key === (document.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft') && S.user) { e.preventDefault(); goBack(); } });
window.SSPM_BACK = goBack;
export const reload = () => route();
window.SSPM_RELOAD = reload;

/* ---------------- boot ---------------- */
async function boot(afterLogin) {
  setLang(S.lang);
  try { const me = await GET('/auth/me'); S.user = me.user; } catch (e) { S.user = null; if (ENG.mod) { document.body.innerHTML = `<div class="card empty">${esc(errMsg(e))}</div>`; return; } renderLogin(); return; }
  if (!ENG.mod) {
    /* a different person signed in on this device → wipe the previous person's local data */
    const owner = await O.getMeta('user_id');
    if (owner && owner !== S.user.id) await O.clearAll();
    await O.setMeta('user_id', S.user.id);
  }
  if (S.user.must_change_password && !ENG.mod) {
    S.meta = await GET('/meta').catch(() => null);
    document.body.innerHTML = '<div class="login"><div class="login-art"></div><div class="login-form"></div></div>';
    const ok = await forcePasswordChange();
    if (!ok) { await POST('/auth/logout').catch(() => {}); renderLogin(); return; }
    toast(t('saved')); return boot();
  }
  [S.meta] = await Promise.all([GET('/meta'), refreshLookups()]);
  renderShell(); route(); pollUnread();
  clearInterval(window.__poll); window.__poll = setInterval(pollUnread, 60000);
  if (afterLogin && location.hash === '#/login') location.hash = '#/dashboard';
  if (ENG.mod) return;
  runSync(!(await O.getMeta('last_sync')) || afterLogin);
  clearInterval(window.__sync); window.__sync = setInterval(() => runSync(true), 10 * 60e3);
}

/* ---------------- device data & sync ---------------- */
async function runSync(prefetch = true) {
  if (!navigator.onLine) { document.documentElement.classList.add('is-offline'); return; }
  const r = await O.sync({ prefetch });
  if (r && r.sent) { toast(tt(`تمت مزامنة ${r.sent} تعديل مع الخادم`, `${r.sent} change(s) synced`)); route(); }
  if (r && r.errors) toast(tt(`تعذرت مزامنة ${r.errors} تعديل — راجعها من زر المزامنة`, `${r.errors} change(s) were rejected — see the sync panel`), 'bad');
}
async function updateSyncBadge() {
  if (ENG.mod) { const st = ENG.mod.Sync.state; const d = $('#syncdot'); if (!d) return; const n = st.pending; d.hidden = !n && !st.error; d.textContent = n || '!';
    document.documentElement.classList.toggle('is-offline', st.mode === 'local' ? false : !!st.error); return; }
  const n = (await O.pending()).length + (await O.failed()).length; const d = $('#syncdot'); if (!d) return;
  d.hidden = !n; d.textContent = n; const b = $('#syncbtn'); if (b) b.classList.toggle('spin', O.isSyncing());
}
window.addEventListener('sspm-sync', updateSyncBadge);
window.addEventListener('online', () => { if (ENG.mod) return; document.documentElement.classList.remove('is-offline'); runSync(true); });
window.addEventListener('offline', () => { if (!ENG.mod) document.documentElement.classList.add('is-offline'); });
async function syncPanel() {
  const draw = async (m) => {
    const p = await O.pending(); const f = await O.failed(); const last = await O.getMeta('last_sync');
    const row = (e, store) => `<div class="list-item"><span class="tag">${e.method === 'POST' ? tt('إضافة', 'Add') : e.method === 'PUT' ? tt('تعديل', 'Edit') : tt('حذف', 'Delete')}</span><div class="grow"><b class="ref">${esc(e.url)}</b><small class="muted">${dateTime(new Date(e.at).toISOString())}${e.error ? ` · <span style="color:hsl(var(--bad))">${esc(errMsg({ code: e.error }))}</span>` : ''}</small></div>
      ${store === 'failed' ? `<button class="btn btn-sm" data-retry="${e.id}">${tt('إعادة', 'Retry')}</button>` : ''}<button class="btn btn-sm btn-ghost btn-danger" data-discard="${store}:${e.id}">${ic('trash')}</button></div>`;
    $('.modal-body', m).innerHTML = `<div class="fin-strip"><div><span>${tt('الحالة', 'Status')}</span><b style="font-size:15px">${navigator.onLine ? `<span class="pill ok">${tt('متصل', 'Online')}</span>` : `<span class="pill warn">${tt('غير متصل', 'Offline')}</span>`}</b></div>
        <div><span>${tt('آخر مزامنة', 'Last sync')}</span><b style="font-size:15px">${last ? dateTime(last) : '—'}</b></div><div><span>${tt('بانتظار الإرسال', 'Waiting to send')}</span><b>${p.length}</b></div><div class="${f.length ? 'bad' : ''}"><span>${tt('مرفوضة', 'Rejected')}</span><b>${f.length}</b></div></div>
      <p class="muted small mt">${tt('يحفظ التطبيق نسخة من بياناتك على هذا الجهاز ليعمل بدون إنترنت. أي إضافة أو تعديل بدون اتصال يُحفظ محليًا ويُرسل للخادم على نفس الرابط فور عودة الاتصال — ولا يُحتسب مرتين حتى لو أُرسل أكثر من مرة. عند تسجيل الخروج تُحذف البيانات من الجهاز.', 'The app keeps a copy of your data on this device so it works without internet. Anything added or edited offline is stored locally and sent to the server (same link) as soon as you are back online — never applied twice. Signing out removes the data from this device.')}</p>
      ${p.length ? `<h4 class="mt mb">${tt('تعديلات بانتظار المزامنة', 'Pending changes')}</h4>${p.sort((a, b) => a.at - b.at).map((e) => row(e, 'outbox')).join('')}` : ''}
      ${f.length ? `<h4 class="mt mb" style="color:hsl(var(--bad))">${tt('تعديلات رفضها الخادم', 'Rejected by the server')}</h4>${f.map((e) => row(e, 'failed')).join('')}` : ''}`;
  };
  await modal({ title: `${ic('refresh')} ${tt('المزامنة والبيانات على الجهاز', 'Sync & on-device data')}`, body: '',
    foot: `<button class="btn" data-x>${t('close')}</button><button class="btn btn-primary" data-syncnow>${ic('refresh')}${tt('مزامنة الآن', 'Sync now')}</button>`,
    onOpen: (m) => {
      draw(m);
      on(m, 'click', '[data-syncnow]', async (e, b) => { if (!navigator.onLine) { toast(errMsg({ code: 'offline' }), 'bad'); return; } b.disabled = true; await runSync(true); b.disabled = false; toast(tt('تمت المزامنة', 'Synced')); draw(m); });
      on(m, 'click', '[data-retry]', async (e, b) => { await O.retryFailed(b.dataset.retry); draw(m); });
      on(m, 'click', '[data-discard]', async (e, b) => { const [st, id] = b.dataset.discard.split(':'); if (await confirmBox(t('are_you_sure'), { danger: true })) { await O.discard(st, id); draw(m); } });
    } });
}
/* ---------------- device edition: first run, live refresh, sync panel ---------------- */
function renderSetup(msg) {
  document.body.innerHTML = `<div class="login"><div class="login-art"><div class="row" style="gap:14px"><img src="logo.png" alt="SSPM" style="width:58px;height:58px;border-radius:50%;background:#fff"><div><b style="font:800 22px var(--font-display)">SSPM <span style="color:hsl(var(--brand))">Projects</span></b></div></div>
    <div><h2>${t('login_hero')}</h2><p>${tt('أول تشغيل: أنشئ حساب مدير النظام. بعدها تضيف الموظفين وصلاحياتهم من «الموظفون والصلاحيات».', 'First run: create the system administrator. You then add staff and their permissions from “Staff & roles”.')}</p></div><small style="color:hsl(0 0% 100%/.45)">People. Process. Projects. A better tomorrow.</small></div>
    <div class="login-form"><form id="sf"><img class="logo" src="logo.png" alt="SSPM"><div class="page-head" style="margin:0"><div><div class="kicker">${t('app_name')}</div><h1>${tt('إعداد النظام', 'Set up SSPM')}</h1></div></div>
      ${msg ? `<div class="pill bad" style="height:auto;padding:8px 12px;border-radius:10px">${esc(msg)}</div>` : ''}
      <div class="field"><label>${t('name_ar')}</label><input name="name_ar" required></div><div class="field"><label>${t('name_en')}</label><input name="name_en" dir="ltr"></div>
      <div class="field"><label>${t('email')}</label><input name="email" type="email" required autocomplete="username" dir="ltr"></div>
      <div class="field"><label>${t('password')}</label><input name="password" type="password" required autocomplete="new-password" dir="ltr"><small class="muted">${tt('10 أحرف على الأقل، حروف وأرقام', 'At least 10 characters, letters and numbers')}</small></div>
      ${ENG.mode === 'local' && window.SSPMNative && window.SSPMNative.openSync ? `<button type="button" class="btn" id="lnk" style="height:46px">${ic('link')}${tt('لديك حساب؟ اربط حساب Claude لتنزيل بيانات الشركة (موصى به)', 'Already set up? Link your Claude account to download the company data (recommended)')}</button>` : ''}
      <button class="btn btn-primary" style="height:46px">${tt('إنشاء الحساب والبدء', 'Create account & start')} ${ic('arrow')}</button>
      <div class="row muted small"><button type="button" class="btn btn-ghost btn-sm" id="lg-lang">${S.lang === 'ar' ? 'English' : 'العربية'}</button></div></form></div></div>`;
  $('#lg-lang').onclick = () => { setLang(S.lang === 'ar' ? 'en' : 'ar'); renderSetup(); };
  if ($('#lnk')) $('#lnk').onclick = () => ENG.mod.Sync.openSyncView();
  $('#sf').onsubmit = async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await POST('/auth/setup', f); await boot(true); } catch (err) { renderSetup(errMsg(err)); } };
}
let dataPending = false;
async function onRemoteData() {
  if (!S.user) { if (ENG.mod && $('#sf')) { const st = await GET('/auth/status'); if (!st.needs_setup) renderLogin(); } return; }
  const busy = document.querySelector('.modal-back, .modal') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  if (busy) { dataPending = true; return; }
  dataPending = false; await refreshLookups().catch(() => {}); route({ keep: true }); pollUnread();
}
window.addEventListener('sspm:data', onRemoteData);
document.addEventListener('focusout', () => { if (dataPending) setTimeout(onRemoteData, 300); });
window.addEventListener('sspm-sync', updateSyncBadge);
async function enginePanel() {
  const st = ENG.mod.Sync.state; const local = st.mode === 'local';
  const modeTxt = { claude: tt('رابط Claude — قاعدة البيانات المركزية', 'Claude link — central database'), agent: tt('وكيل المزامنة', 'Sync agent'), local: tt('تطبيق الجهاز — قاعدة بيانات محلية', 'Device app — local database'), 'claude-offline': tt('غير متصل بقاعدة البيانات', 'Database not reachable') }[st.mode] || st.mode;
  await modal({ title: `${ic('refresh')} ${tt('المزامنة والبيانات', 'Sync & data')}`,
    body: `<div class="fin-strip"><div><span>${tt('مكان الحفظ', 'Stored in')}</span><b style="font-size:14px">${esc(modeTxt)}</b></div>
      <div><span>${tt('بانتظار المزامنة', 'Waiting to sync')}</span><b>${st.pending}</b></div><div><span>${tt('آخر مزامنة', 'Last sync')}</span><b style="font-size:14px">${st.lastSync ? dateTime(st.lastSync) : '—'}</b></div>
      ${st.error ? `<div class="bad"><span>${tt('تنبيه', 'Notice')}</span><b style="font-size:14px">${esc(st.error === 'quota' ? tt('امتلأت سعة قاعدة البيانات', 'Database is full') : st.error === 'revoked' ? tt('لا تملك صلاحية الكتابة على الرابط', 'No write access to the link') : st.error)}</b></div>` : ''}</div>
      <p class="muted small mt">${local ? tt('كل بياناتك محفوظة على هذا الجهاز وتعمل بدون إنترنت. التعديلات تنتظر في صندوق الإرسال حتى يرسلها وكيل المزامنة إلى رابط SSPM في Claude، ثم تصل كل الأجهزة.', 'All your data is saved on this device and works offline. Changes wait in the outbox until the sync agent sends them to the SSPM link in Claude, then every device gets them.')
        : tt('هذا الرابط هو قاعدة البيانات المركزية: أي تعديل يُحفظ فورًا ويظهر مباشرة على كل الأجهزة وتطبيقات الهاتف والكمبيوتر المرتبطة.', 'This link is the central database: every change is saved at once and appears live on every linked device, phone and computer app.')}</p>`,
    foot: `<button class="btn" data-x>${t('close')}</button>${local && window.SSPMNative && window.SSPMNative.openSync ? `<button class="btn" data-open>${ic('link')}${tt('ربط حساب Claude', 'Link Claude account')}</button>` : ''}<button class="btn btn-primary" data-now>${ic('refresh')}${tt('مزامنة الآن', 'Sync now')}</button>`,
    onOpen: (m, close) => { on(m, 'click', '[data-now]', () => { ENG.mod.Sync.syncNow(); toast(tt('بدأت المزامنة', 'Sync started')); close(); }); on(m, 'click', '[data-open]', () => { ENG.mod.Sync.openSyncView(); close(); }); } });
}
async function start() {
  /* the Claude link and the device apps set SSPM_TARGET in their start page */
  const target = window.SSPM_TARGET;
  if (target === 'claude') for (let i = 0; i < 50 && !(window.claude && window.claude.use); i++) await new Promise((r) => setTimeout(r, 100));
  const mode = window.SSPMNative ? 'local' : window.claude && typeof window.claude.use === 'function' ? (window.SSPMSync ? 'agent' : 'claude') : target === 'local' || location.protocol === 'file:' ? 'local' : null;
  if (!mode) { if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); return boot(); }
  ENG.mode = mode; ENG.mod = await import('./engine/index.js');
  document.body.innerHTML = `<div class="empty" style="min-height:100vh;display:grid;place-items:center;gap:12px"><img src="logo.png" alt="SSPM" width="72" height="72" style="border-radius:50%"><span class="muted">${tt('جارٍ تحميل بيانات SSPM…', 'Loading SSPM data…')}</span></div>`;
  await ENG.mod.start(mode);
  return boot();
}
start();
