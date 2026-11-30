/* Shared page building blocks */
import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, qs, tableHtml, sortRows, money, date, dateTime, pill, lbl, opts, modal, formModal, confirmBox, pickFile, uploadDoc, downloadUrl, fsize, L, refTag, num } from '../core.js';
import { errMsg } from '../core.js';

export function head({ crumbs = [], kicker, title, sub, actions = '' }) {
  return `<div class="page-head"><div>${crumbs.length ? `<div class="crumbs">${crumbs.map(([h, l]) => (h ? `<a href="${h}">${esc(l)}</a>` : `<span>${esc(l)}</span>`)).join('<span>/</span>')}</div>` : ''}
    ${kicker ? `<div class="kicker">${esc(kicker)}</div>` : ''}<h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="actions">${actions}</div></div>`;
}
export const btn = (act, label, icon, cls = '', extra = '') => `<button class="btn ${cls}" data-act="${act}" ${extra}>${icon ? ic(icon) : ''}<span>${esc(label)}</span></button>`;
export const linkBtn = (href, label, icon, cls = '') => `<a class="btn ${cls}" href="${href}">${icon ? ic(icon) : ''}<span>${esc(label)}</span></a>`;

/* ---------- generic list view ---------- */
export async function listView(o) {
  const st = { q: o.query?.q || '', chip: o.chips ? (o.query?.[o.chips.key] ?? '') : '', filters: { ...(o.defaults || {}) }, from: '', to: '', offset: 0, limit: o.limit || 50, sort: null, dir: 1, rows: [], total: 0, sums: null };
  for (const f of o.filters || []) if (o.query?.[f.k]) st.filters[f.k] = o.query[f.k];
  o.el.innerHTML = `${head({ kicker: o.kicker, title: o.title, sub: o.sub, actions: o.actions || '' })}${o.top || ''}
    <div class="card"><div class="toolbar">
      <div class="q">${ic('search')}<input data-q placeholder="${t('search')}…" value="${esc(st.q)}"></div>
      ${(o.filters || []).map((f) => `<select data-f="${f.k}" title="${esc(tt(...f.l))}"><option value="">${esc(tt(...f.l))}: ${t('all')}</option>${(typeof f.opts === 'function' ? f.opts() : f.opts).map(([v, l]) => `<option value="${esc(v)}" ${String(st.filters[f.k] ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`).join('')}
      ${o.dates ? `<input type="date" data-from title="${t('from')}"><input type="date" data-to title="${t('to')}">` : ''}
      <span class="spacer"></span>${o.toolbarExtra || ''}
    </div>
    ${o.chips ? `<div class="toolbar chips" data-chips>${[['', t('all')], ...o.chips.items].map(([v, l]) => `<button class="chip ${String(st.chip) === String(v) ? 'on' : ''}" data-chip="${esc(v)}">${esc(l)}</button>`).join('')}</div>` : ''}
    <div data-body><div class="empty">${t('loading')}</div></div><div class="pager" data-pager></div></div>${o.bottom || ''}`;
  const body = $('[data-body]', o.el);
  const load = async () => {
    const q = { ...st.filters, q: st.q, from: st.from, to: st.to, limit: st.limit, offset: st.offset };
    if (o.chips && st.chip !== '') { if (o.chips.map) Object.assign(q, o.chips.map(st.chip)); else q[o.chips.key] = st.chip; }
    try {
      const r = await GET(o.url + qs(q));
      st.rows = r.rows; st.total = r.total ?? r.rows.length; st.sums = r.sums || null;
      draw();
    } catch (e) { body.innerHTML = `<div class="empty">${esc(e.message)}</div>`; fail(e); }
  };
  const draw = () => {
    const rows = st.sort ? sortRows(st.rows, st.sort, st.dir) : st.rows;
    body.innerHTML = tableHtml(o.cols, rows, { totals: o.totals ? o.totals(rows, st.sums) : null, rowClass: o.rowClass, click: !!o.onRow, empty: o.empty });
    const pg = $('[data-pager]', o.el);
    pg.innerHTML = st.total > st.limit ? `<span>${st.offset + 1}–${Math.min(st.offset + st.limit, st.total)} / ${st.total}</span><span class="spacer"></span><button class="btn btn-sm" data-pg="-1" ${st.offset === 0 ? 'disabled' : ''}>‹</button><button class="btn btn-sm" data-pg="1" ${st.offset + st.limit >= st.total ? 'disabled' : ''}>›</button>` : `<span>${num(st.total)} ${tt('سجل', 'records')}</span>`;
    if (o.afterDraw) o.afterDraw(st.rows, body);
  };
  let tmr;
  $('[data-q]', o.el).addEventListener('input', (e) => { clearTimeout(tmr); tmr = setTimeout(() => { st.q = e.target.value.trim(); st.offset = 0; load(); }, 250); });
  on(o.el, 'change', '[data-f]', (e, el) => { st.filters[el.dataset.f] = el.value; st.offset = 0; load(); });
  on(o.el, 'change', '[data-from],[data-to]', () => { st.from = $('[data-from]', o.el).value; st.to = $('[data-to]', o.el).value; st.offset = 0; load(); });
  on(o.el, 'click', '[data-chip]', (e, el) => { $$('[data-chip]', o.el).forEach((c) => c.classList.toggle('on', c === el)); st.chip = el.dataset.chip; st.offset = 0; load(); });
  on(o.el, 'click', '[data-pg]', (e, el) => { st.offset = Math.max(0, st.offset + Number(el.dataset.pg) * st.limit); load(); });
  on(o.el, 'click', 'th.sortable', (e, el) => { const k = el.dataset.sort; st.dir = st.sort === k ? -st.dir : 1; st.sort = k; draw(); });
  if (o.onRow) on(body, 'click', 'tbody tr[data-id]', (e, el) => { if (e.target.closest('a,button')) return; o.onRow(st.rows.find((r) => String(r.id) === el.dataset.id)); });
  if (o.bind) o.bind(o.el, load);
  await load();
  return { reload: load, state: st };
}

/* ---------- tabs ---------- */
export const tabs = (base, items, active) => `<div class="tabs">${items.filter(Boolean).map(([k, l, n]) => `<a href="${base}/${k}" class="${k === active ? 'on' : ''}">${esc(l)}${n !== undefined && n !== null ? `<span class="n">${n}</span>` : ''}</a>`).join('')}</div>`;

/* ---------- financial strip ---------- */
export const finStrip = (items) => `<div class="fin-strip">${items.filter(Boolean).map(([l, v, cls, isNum]) => `<div class="${cls || ''}"><span>${esc(l)}</span><b>${isNum ? esc(v) : money(v)}</b></div>`).join('')}</div>`;

/* ---------- small tables reused across modules ---------- */
export const invoiceCols = [
  { k: 'number', l: ['رقم الفاتورة', 'Invoice #'], render: (r) => `<b class="ref">${esc(r.number)}</b>`, main: true },
  { k: 'issue_date', l: ['الإصدار', 'Issued'], type: 'date' }, { k: 'due_date', l: ['الاستحقاق', 'Due'], type: 'date' },
  { k: 'total', l: ['الإجمالي', 'Total'], type: 'money' }, { k: 'paid_amount', l: ['المدفوع', 'Paid'], type: 'money' }, { k: 'balance', l: ['المتبقي', 'Balance'], type: 'money' },
  { k: 'status', l: ['الحالة', 'Status'], render: (r) => (r.status !== 'void' && r.status !== 'paid' && r.status !== 'draft' && r.due_date < S.meta.today ? pill('invoice_status', 'overdue') : pill('invoice_status', r.status)) },
];
export const paymentCols = [
  { k: 'ref', l: ['رقم السند', 'Receipt'], type: 'ref' }, { k: 'paid_at', l: ['التاريخ', 'Date'], type: 'date' }, { k: 'invoice_number', l: ['الفاتورة', 'Invoice'], type: 'ref' },
  { k: 'method', l: ['الطريقة', 'Method'], render: (r) => esc(lbl('method', r.method)) }, { k: 'reference', l: ['المرجع', 'Reference'], render: (r) => `<span class="ref">${esc(r.reference || '—')}</span>` },
  { k: 'amount', l: ['المبلغ', 'Amount'], type: 'money' }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'payment_status' },
];
export function miniTable(cols, rows, hrefFn, opt = {}) {
  const html = tableHtml(cols, rows, { click: !!hrefFn, ...opt });
  return hrefFn ? html.replace(/<tr class="click ([^"]*)" data-id="(\d+)">/g, (m, c, id) => `<tr class="click ${c}" data-id="${id}" data-href="${hrefFn(rows.find((r) => String(r.id) === id))}">`) : html;
}
export function bindRowLinks(el) { on(el, 'click', 'tr[data-href]', (e, tr) => { if (!e.target.closest('a,button,input,select')) location.hash = tr.dataset.href; }); }

/* ---------- documents panel ---------- */
export async function docsPanel(el, entity_type, entity_id) {
  const draw = async () => {
    const r = await GET(`/documents${qs({ entity_type, entity_id })}`).catch((e) => ({ err: e }));
    if (r.err) { el.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('file')} ${t('documents')}</h3></div><div class="empty">${esc(errMsg(r.err))}</div></div>`; return; }
    el.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('file')} ${t('documents')}</h3><div class="actions">${can('documents', 'create') ? `<button class="btn btn-sm btn-primary" data-up>${ic('upload')}${t('upload')}</button>` : ''}</div></div>
      ${r.rows.length ? `<div class="table-wrap"><table class="t cards"><thead><tr><th>${tt('المستند', 'Document')}</th><th>${tt('التصنيف', 'Category')}</th><th>${tt('الإصدار', 'Version')}</th><th>${tt('الحالة', 'Status')}</th><th>${tt('آخر رفع', 'Last upload')}</th><th></th></tr></thead><tbody>
      ${r.rows.map((d) => `<tr data-doc="${d.id}"><td class="main-cell"><b>${esc(d.title)}</b><small>${esc(d.filename || '')} · ${d.size ? fsize(d.size) : ''}</small></td><td data-l="${tt('التصنيف', 'Category')}">${esc(lbl('doc_category', d.category))}</td>
        <td data-l="${tt('الإصدار', 'Version')}"><span class="tag">v${d.current_version}</span></td><td data-l="${tt('الحالة', 'Status')}">${pill('doc_status', d.status)}</td><td data-l="${tt('آخر رفع', 'Last upload')}"><small>${dateTime(d.uploaded_at)} · ${esc(d.uploaded_by_name || '')}</small></td>
        <td class="n"><button class="btn btn-sm btn-ghost" data-dl="${d.version_id}" data-fn="${esc(d.filename)}">${ic('download')}</button><button class="btn btn-sm" data-open="${d.id}">${ic('eye')}</button></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${ic('file')}<b>${tt('لا توجد مستندات', 'No documents')}</b>${tt('ارفع المخططات وجداول الكميات وعروض الأسعار والتقارير (PDF, Excel, صور...)', 'Upload drawings, BOQs, quotations, reports (PDF, Excel, images…)')}</div>`}</div>`;
  };
  on(el, 'click', '[data-up]', async () => {
    const f = await pickFile(); if (!f) return;
    const meta = await formModal({ title: t('upload') + ' — ' + esc(f.name), size: 'narrow', fields: [
      { k: 'title', l: ['عنوان المستند', 'Document title'], req: true, full: true, dflt: f.name.replace(/\.[^.]+$/, '') },
      { k: 'category', l: ['التصنيف', 'Category'], type: 'select', req: true, opts: opts('doc_category'), full: true }], submit: async (v) => v });
    if (!meta) return;
    try { await uploadDoc(f, { entity_type, entity_id, category: meta.category, title: meta.title }); toast(t('saved')); draw(); } catch (e) { fail(e); }
  });
  on(el, 'click', '[data-dl]', (e, b) => downloadUrl(`/documents/versions/${b.dataset.dl}/download`, b.dataset.fn).catch(fail));
  on(el, 'click', '[data-open]', (e, b) => openDocument(Number(b.dataset.open), draw));
  await draw();
}
export async function openDocument(id, after) {
  const d = await GET(`/documents/${id}`);
  await modal({ title: `${ic('file')} ${esc(d.title)}`, size: 'wide', body: `
    <div class="row mb"><span class="tag">${esc(lbl('doc_category', d.category))}</span>${pill('doc_status', d.status)}<span class="spacer"></span>
      ${can('documents', 'create') ? `<button class="btn btn-sm btn-primary" data-newv>${ic('upload')}${tt('رفع إصدار جديد', 'Upload new version')}</button>` : ''}
      ${can('documents', 'edit') ? `<select data-dstatus class="btn btn-sm">${opts('doc_status').map(([v, l]) => `<option value="${v}" ${v === d.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}
      ${can('documents', 'delete') ? `<button class="btn btn-sm btn-danger" data-darch>${ic('trash')}</button>` : ''}</div>
    <div class="grid g-main"><div><h4 class="mb">${tt('سجل الإصدارات (Version History)', 'Version history')}</h4>
      <table class="t"><thead><tr><th>#</th><th>${tt('الملف', 'File')}</th><th>${tt('بواسطة', 'By')}</th><th>${tt('التاريخ', 'Date')}</th><th>${tt('ملاحظة', 'Note')}</th><th></th></tr></thead><tbody>
      ${d.versions.map((v) => `<tr><td><span class="tag">v${v.version}</span></td><td>${esc(v.filename)}<br><small class="muted">${fsize(v.size)} · <span class="ref">${esc(v.sha256.slice(0, 12))}</span></small></td><td>${esc(v.uploaded_by_name || '')}</td><td><small>${dateTime(v.uploaded_at)}</small></td><td><small>${esc(v.note || '')}</small></td>
        <td><button class="btn btn-sm btn-ghost" data-vdl="${v.id}" data-fn="${esc(v.filename)}">${ic('download')}</button></td></tr>`).join('')}</tbody></table></div>
      <div><h4 class="mb">${tt('الملاحظات والمراجعات', 'Review notes')}</h4><div data-comments></div></div></div>`,
    onOpen: (m, close) => {
      commentsBox($('[data-comments]', m), 'document', id, d.comments);
      on(m, 'click', '[data-vdl]', (e, b) => downloadUrl(`/documents/versions/${b.dataset.vdl}/download`, b.dataset.fn).catch(fail));
      on(m, 'click', '[data-newv]', async () => { const f = await pickFile(); if (!f) return; const note = await confirmBox(tt('ما الذي تغيّر في هذا الإصدار؟', 'What changed in this version?'), { input: t('notes') }); if (!note) return;
        try { await uploadDoc(f, { document_id: id, note }); toast(t('saved')); close(); after && after(); openDocument(id, after); } catch (e) { fail(e); } });
      on(m, 'change', '[data-dstatus]', async (e, s) => { try { await PUT(`/documents/${id}`, { status: s.value }); toast(t('saved')); after && after(); } catch (err) { fail(err); } });
      on(m, 'click', '[data-darch]', async () => { if (!(await confirmBox(t('are_you_sure'), { danger: true }))) return; try { await DEL(`/documents/${id}`); close(); after && after(); } catch (e) { fail(e); } });
    } });
}

/* ---------- comments ---------- */
export function commentsBox(el, entity_type, entity_id, initial) {
  const draw = (rows) => {
    el.innerHTML = `<div style="display:flex;flex-direction:column;gap:8px;max-height:320px;overflow:auto" data-list>${rows.length ? rows.map((c) => `<div class="note-box"><div class="row small"><b>${esc(c.user_name || '')}</b><span class="spacer"></span><span class="muted">${dateTime(c.created_at)}</span></div><div>${esc(c.body)}</div></div>`).join('') : `<div class="muted small">${tt('لا توجد تعليقات بعد', 'No comments yet')}</div>`}</div>
      <div class="row mt"><input class="spacer" data-cin placeholder="${tt('أضف تعليقًا أو ملاحظة مراجعة…', 'Add a comment or review note…')}" style="height:38px;border-radius:9px;border:1px solid hsl(var(--foreground)/.14);background:hsl(var(--background));padding:0 10px"><button class="btn btn-sm btn-dark" data-csend>${t('add')}</button></div>`;
  };
  const load = async () => draw(await GET(`/comments${qs({ entity_type, entity_id })}`));
  on(el, 'click', '[data-csend]', async () => { const i = $('[data-cin]', el); const body = i.value.trim(); if (!body) return; try { await POST('/comments', { entity_type, entity_id, body }); load(); } catch (e) { fail(e); } });
  on(el, 'keydown', '[data-cin]', (e) => { if (e.key === 'Enter') $('[data-csend]', el).click(); });
  if (initial) draw(initial); else load();
}

/* ---------- history (audit) ---------- */
const ACT = { create: ['إنشاء', 'Created'], update: ['تعديل', 'Updated'], archive: ['أرشفة', 'Archived'], delete: ['حذف', 'Deleted'], restore: ['استعادة', 'Restored'], void: ['إلغاء', 'Voided'], issue: ['إصدار', 'Issued'],
  convert_to_project: ['تحويل لمشروع', 'Converted to project'], generate_periods: ['توليد استحقاقات', 'Generated dues'], pause: ['إيقاف مؤقت', 'Paused'], resume: ['استئناف', 'Resumed'], cancel: ['إلغاء', 'Cancelled'], renew: ['تجديد', 'Renewed'],
  award: ['ترسية', 'Awarded'], update_rates: ['تحديث أسعار', 'Rates updated'], import_boq: ['استيراد BOQ', 'BOQ imported'], upload: ['رفع ملف', 'Uploaded'], new_version: ['إصدار جديد', 'New version'], comment: ['تعليق', 'Comment'],
  generate_schedule: ['توليد جدول دفعات', 'Schedule generated'], apply_template: ['تطبيق قالب', 'Template applied'], login: ['دخول', 'Login'], logout: ['خروج', 'Logout'], login_failed: ['دخول فاشل', 'Failed login'], export: ['تصدير', 'Export'],
  change_password: ['تغيير كلمة المرور', 'Password changed'], backup: ['نسخ احتياطي', 'Backup'], expire: ['انتهاء', 'Expired'], auto_renew: ['تجديد تلقائي', 'Auto-renewed'] };
export const actLabel = (a) => (ACT[a] ? tt(...ACT[a]) : a);
const ENT = { projects: ['مشروع', 'Project'], project: ['مشروع', 'Project'], services: ['خدمة', 'Service'], service: ['خدمة', 'Service'], visits: ['زيارة', 'Visit'], visit: ['زيارة', 'Visit'],
  parties: ['جهة', 'Party'], subscriptions: ['اشتراك', 'Subscription'], subscription: ['اشتراك', 'Subscription'], tenders: ['مناقصة', 'Tender'], tender: ['مناقصة', 'Tender'], contracts: ['عقد', 'Contract'], contract: ['عقد', 'Contract'],
  tasks: ['مهمة', 'Task'], task: ['مهمة', 'Task'], phases: ['مرحلة', 'Phase'], invoice: ['فاتورة', 'Invoice'], payment: ['دفعة', 'Payment'], expenses: ['مصروف', 'Expense'], document: ['مستند', 'Document'],
  users: ['موظف', 'User'], user: ['موظف', 'User'], roles: ['دور', 'Role'], bids: ['عرض مقاول', 'Bid'], bid: ['عرض مقاول', 'Bid'], tender_items: ['بند BOQ', 'BOQ item'], tender_invites: ['دعوة', 'Invite'],
  payment_schedule: ['جدول دفعات', 'Payment schedule'], communications: ['تواصل', 'Communication'], settings: ['إعدادات', 'Settings'], system: ['النظام', 'System'], report: ['تقرير', 'Report'], phase_templates: ['قالب مراحل', 'Phase template'] };
export const entLabel = (e) => (ENT[e] ? tt(...ENT[e]) : (e || ''));
export function diffText(b, a) {
  try {
    const x = b ? JSON.parse(b) : {}; const y = a ? JSON.parse(a) : {};
    const keys = Object.keys(y).filter((k) => !['updated_at', 'created_at', 'id', 'password_hash'].includes(k) && JSON.stringify(x[k]) !== JSON.stringify(y[k]) && b);
    return keys.slice(0, 6).map((k) => `<span class="tag">${esc(k)}</span> ${esc(String(x[k] ?? '∅')).slice(0, 40)} → <b>${esc(String(y[k] ?? '∅')).slice(0, 40)}</b>`).join('<br>');
  } catch { return ''; }
}
export async function historyPanel(el, type, id) {
  const rows = await GET(`/history/${type}/${id}`).catch(() => []);
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('clock')} ${t('history')}</h3></div>${rows.length ? rows.map((r) => `<div class="list-item"><span class="tag">${esc(actLabel(r.action))}</span><div class="grow"><small>${diffText(r.before_json, r.after_json)}</small></div><small class="muted nowrap">${esc(r.user_name || '')} · ${dateTime(r.at)}</small></div>`).join('') : `<div class="empty">${t('no_data')}</div>`}</div>`;
}

/* ---------- tasks panel ---------- */
export async function tasksPanel(el, entity_type, entity_id, phases) {
  const W = await import('./work.js');
  const draw = async () => {
    const r = await GET(`/tasks${qs({ entity_type, entity_id, limit: 500 })}`).catch(() => ({ rows: [] }));
    el.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('check')} ${t('tasks')}</h3><div class="actions">${can('tasks', 'create') ? `<button class="btn btn-sm btn-primary" data-nt>${ic('plus')}${t('add')}</button>` : ''}</div></div>
      ${tableHtml(W.taskCols(true), r.rows, { rowClass: (x) => (x.is_overdue ? 'row-danger' : '') })}</div>`;
  };
  on(el, 'click', '[data-nt]', async () => { if (await W.createTask({ entity_type, entity_id }, phases)) draw(); });
  on(el, 'click', 'tbody tr[data-id]', async (e, tr) => { if (e.target.closest('button,a,select')) return; await W.openTask(Number(tr.dataset.id)); draw(); });
  on(el, 'change', '[data-tstatus]', async (e, s) => { try { await PUT(`/tasks/${s.dataset.tstatus}`, { status: s.value }); toast(t('saved')); draw(); } catch (err) { fail(err); } });
  await draw();
}

export const kv = (pairs) => `<div class="dl">${pairs.filter(Boolean).map(([k, v]) => `<div><span>${esc(k)}</span><b>${v === null || v === undefined || v === '' ? '—' : v}</b></div>`).join('')}</div>`;
export { L };
