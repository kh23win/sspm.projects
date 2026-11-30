/* The same /api/v1 contract as the server edition, answered on the device.
   handle(method, url, body, headers) → data | { __file: Blob, filename } */
import { T, get, put, upd, del, rows, where, first, sum, tx, out, outAll, getSetting, setSetting, AppError, nowIso, today, detId, snapshot } from './store.js';
import * as A from './auth.js';
import * as L from './logic.js';
import * as M from './model.js';
import * as R from './reports.js';
import * as J from './jobs.js';
import * as X from './xlsx.js';

/* file storage for documents is provided by the persistence layer (Claude assets / phone / computer) */
let FILES = { put: async () => { throw new AppError('files_unavailable'); }, get: async () => { throw new AppError('file_missing', 404); } };
export const setFiles = (f) => { FILES = f; };
let onMaintain = () => {};
export const setMaintainHook = (fn) => { onMaintain = fn; };

const ALLOWED_EXT = new Set(['pdf', 'xlsx', 'xls', 'xlsm', 'csv', 'doc', 'docx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'gif', 'dwg', 'dxf', 'zip', 'txt', 'mp4', 'mov']);
const MAX_UPLOAD = 20 * 1024 * 1024;
const need = (u, m, a) => { if (!A.can(u, m, a)) throw new AppError('forbidden', 403); };
const userName = (id) => get('users', id)?.name_ar || null;
const allPerms = () => Object.fromEntries(A.MODULES.map((m) => [m, Object.fromEntries(A.ACTIONS.map((a) => [a, true]))]));

/* ---------- first run on an empty company ---------- */
const SERVICE_TYPES = [['drawing_review', 'مراجعة المخططات', 'Drawing review'], ['qto', 'مراجعة وحصر الكميات', 'Quantity takeoff & review'], ['boq', 'إعداد جدول الكميات BOQ', 'BOQ preparation'],
  ['quote_review', 'مراجعة عروض الأسعار', 'Quotation review'], ['bid_analysis', 'تحليل عروض المقاولين', 'Contractor bid analysis'], ['tender_prep', 'إعداد المناقصات', 'Tender preparation'],
  ['tender_mgmt', 'إدارة المناقصات', 'Tender management'], ['tech_fin_eval', 'التقييم الفني والمالي', 'Technical & financial evaluation'], ['consultation', 'جلسة استشارية', 'Consultation session'],
  ['site_visit', 'زيارة ميدانية', 'Site visit'], ['site_assessment', 'التقييم الفني للموقع', 'Technical site assessment'], ['supervision', 'الإشراف على الأعمال', 'Works supervision'],
  ['execution_followup', 'متابعة التنفيذ', 'Execution follow-up'], ['ipc_review', 'مراجعة المستخلصات', 'Payment certificate review'], ['tech_report', 'إعداد التقارير الفنية', 'Technical report'], ['contract_review', 'مراجعة العقود', 'Contract review']].map(([code, ar, en]) => ({ code, ar, en }));
const PROJECT_TYPES = [['villa', 'فيلا سكنية', 'Residential villa'], ['building', 'مبنى سكني', 'Residential building'], ['commercial', 'تجاري', 'Commercial'], ['fitout', 'تشطيبات داخلية', 'Fit-out'],
  ['infrastructure', 'بنية تحتية', 'Infrastructure'], ['renovation', 'ترميم وصيانة', 'Renovation'], ['other', 'أخرى', 'Other']].map(([code, ar, en]) => ({ code, ar, en }));
const EXPENSE_CATEGORIES = [['salaries', 'رواتب', 'Salaries'], ['transport', 'مواصلات وتنقلات', 'Transport'], ['subcontract', 'أعمال مقاولي باطن', 'Subcontract'], ['printing', 'طباعة ومستندات', 'Printing'],
  ['software', 'برامج واشتراكات', 'Software'], ['office', 'مصاريف مكتبية', 'Office'], ['rent', 'إيجار', 'Rent'], ['fees', 'رسوم حكومية', 'Government fees'], ['other', 'أخرى', 'Other']].map(([code, ar, en]) => ({ code, ar, en }));
/* SSPM's full project-management path (the default for new projects) */
export const PM_STEPS = [['اختيار الاستشاري', 'Consultant selection', 7], ['مراجعة العقد مع الاستشاري', 'Consultant contract review', 5],
  ['مراجعة المخططات بعد التوقيع مع الاستشاري', 'Drawing review after signing with the consultant', 14], ['اقتراحات المقاولين', 'Contractor shortlist', 7],
  ['مراجعة عروض الأسعار والمناقصات', 'Quotations & tender review', 14], ['اختيار المقاول', 'Contractor selection', 5], ['مراجعة العقد والبنود', 'Contract & BOQ items review', 7],
  ['زيارات ميدانية دورية حسب حاجة المشروع وسير الأعمال', 'Periodic site visits per project needs & works progress', 180]].map(([name_ar, name_en, days]) => ({ name_ar, name_en, days }));
const STANDARD_PHASES = [['استلام طلب العميل', 'Client request intake'], ['دراسة المشروع', 'Project study'], ['مراجعة المخططات', 'Drawing review'], ['حصر الكميات', 'Quantity takeoff'],
  ['إعداد التكلفة التقديرية', 'Cost estimate'], ['إعداد المناقصة', 'Tender preparation'], ['مراجعة عروض المقاولين', 'Contractor bid review'], ['الترسية والتعاقد', 'Award & contracting'],
  ['بدء التنفيذ', 'Construction start'], ['الزيارات الميدانية', 'Site visits'], ['متابعة الأعمال', 'Works follow-up'], ['مراجعة المستخلصات', 'Payment certificate review'],
  ['الاستلام الابتدائي', 'Provisional handover'], ['معالجة الملاحظات', 'Snag rectification'], ['الاستلام النهائي', 'Final handover'], ['إغلاق المشروع', 'Project close-out']]
  .map(([name_ar, name_en], i) => ({ name_ar, name_en, days: [2, 7, 10, 10, 7, 10, 14, 7, 3, 90, 90, 14, 7, 21, 7, 5][i] }));
/* deterministic ids: two devices seeding at the same moment write identical rows */
export function seed() {
  tx(() => {
    if (!T.settings.has('company')) setSetting('company', { name_ar: 'SSPM للمشاريع', name_en: 'SSPM Projects', legal_name: 'Sustainable Solutions Project Management', tagline: 'People. Process. Projects. A better tomorrow.',
      address_ar: 'أبوظبي، الإمارات العربية المتحدة', address_en: 'Abu Dhabi, United Arab Emirates', phone: '0505180054', whatsapp: '0567639667', email: 'sspm.projects@gmail.com', website: 'sspm.ae', trn: '', bank_details: '' });
    if (!T.settings.has('finance')) setSetting('finance', { currency: 'AED', vat_enabled: true, vat_rate: 5, payment_terms_days: 30, invoice_terms_ar: 'يرجى السداد خلال المدة المحددة في تاريخ الاستحقاق.', invoice_terms_en: 'Payment is due by the due date shown.' });
    if (!T.settings.has('alerts')) setSetting('alerts', { payment_due_days: 3, visit_days: 1, contract_end_days: 30, subscription_end_days: 30, phase_due_days: 3, tender_close_days: 3, invoice_generate_days_ahead: 0 });
    if (!T.settings.has('service_types')) setSetting('service_types', SERVICE_TYPES);
    if (!T.settings.has('project_types')) setSetting('project_types', PROJECT_TYPES);
    if (!T.settings.has('expense_categories')) setSetting('expense_categories', EXPENSE_CATEGORIES);
    A.DEFAULT_ROLES.forEach((r, i) => { if (!first('roles', (x) => x.code === r.code)) put('roles', { id: detId('role:' + r.code), seq: i + 1, code: r.code, name_ar: r.name_ar, name_en: r.name_en, permissions: JSON.stringify(r.permissions), is_system: 1 }); });
    if (!get('phase_templates', detId('tpl:pm8'))) put('phase_templates', { id: detId('tpl:pm8'), seq: 0, name_ar: 'إدارة المشروع الكاملة (8 خطوات)', name_en: 'Full project management (8 steps)', phases: JSON.stringify(PM_STEPS) });
    const st = getSetting('service_types', null); if (st && !st.some((x) => x.code === 'contract_review')) setSetting('service_types', [...st, { code: 'contract_review', ar: 'مراجعة العقود', en: 'Contract review' }]);
    if (!T.phase_templates.size) {
      put('phase_templates', { id: detId('tpl:standard'), name_ar: 'القالب القياسي (16 مرحلة)', name_en: 'Standard template (16 phases)', phases: JSON.stringify(STANDARD_PHASES) });
      put('phase_templates', { id: detId('tpl:supervision'), name_ar: 'إشراف ومتابعة تنفيذ', name_en: 'Supervision & follow-up', phases: JSON.stringify(STANDARD_PHASES.slice(8)) });
    }
  });
}
export const needsSetup = () => false;
export function ensureOwner() {
  seed();
  if (get('users', A.OWNER_ID)) return;
  const role = first('roles', (r) => r.code === 'super_admin');
  tx(() => put('users', { id: A.OWNER_ID, name_ar: 'مدير النظام', name_en: 'Administrator', email: null, phone: null, password_hash: null, role_id: role.id, job_title: 'المدير | Manager', active: 1, must_change_password: 0, created_at: '2026-01-01 00:00:00' }));
}

/* ---------- routes ---------- */
const routes = [];
const route = (method, pattern, handler) => { const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$'); routes.push({ method, re, keys, handler }); };
const PUBLIC = new Set(['/auth/login', '/auth/setup', '/auth/status']);

route('GET', '/auth/status', () => ({ needs_setup: needsSetup(), signed_in: !!A.sessionUser() }));
route('POST', '/auth/setup', async ({ b }) => {
  if (!needsSetup()) throw new AppError('already_set_up', 409);
  const prob = A.passwordProblem(b.password); if (prob) throw new AppError(prob);
  if (!String(b.email || '').includes('@') || !String(b.name_ar || '').trim()) throw new AppError('required_field', 400, { field: 'email' });
  seed(); const hash = await A.hashPassword(b.password); const role = first('roles', (r) => r.code === 'super_admin');
  const u = tx(() => { const u = put('users', { name_ar: String(b.name_ar).trim(), name_en: String(b.name_en || '').trim() || null, email: String(b.email).trim().toLowerCase(), phone: b.phone || null,
    password_hash: hash, role_id: role.id, job_title: b.job_title || 'Super Admin', active: 1, must_change_password: 0, created_at: nowIso() }); A.audit(u, 'setup', 'user', u.id, null, u, u.email); return u; });
  A.startSession(u.id); return { ok: true };
});
route('POST', '/auth/login', async ({ b }) => { const r = await A.login(b.email, b.password); return { ok: true, must_change_password: r.mustChange }; });
route('POST', '/auth/logout', ({ user }) => { A.audit(user, 'logout', 'user', user.id); A.endSession(); return { ok: true }; });
route('GET', '/auth/me', ({ user }) => ({ user: { id: user.id, name_ar: user.name_ar, name_en: user.name_en, email: user.email, job_title: user.job_title, role_code: user.role_code, role_ar: user.role_ar, role_en: user.role_en,
  must_change_password: user.must_change_password, permissions: user.role_code === 'super_admin' ? allPerms() : user.perms } }));
route('POST', '/auth/change-password', async ({ b, user }) => {
  const u = get('users', user.id); if (!(await A.verifyPassword(b.current_password, u.password_hash))) throw new AppError('wrong_password');
  const prob = A.passwordProblem(b.new_password); if (prob) throw new AppError(prob); if (b.new_password === b.current_password) throw new AppError('password_same');
  const hash = await A.hashPassword(b.new_password);
  tx(() => { upd('users', u.id, { password_hash: hash, must_change_password: 0, updated_at: nowIso() }); A.audit(user, 'change_password', 'user', u.id); }); return { ok: true };
});

route('GET', '/meta', () => ({ company: getSetting('company'), finance: getSetting('finance'), service_types: getSetting('service_types', []), project_types: getSetting('project_types', []),
  expense_categories: getSetting('expense_categories', []), alerts: getSetting('alerts', {}), modules: A.MODULES, actions: A.ACTIONS, reports: R.reportList(), today: today() }));
route('GET', '/lookups', () => {
  const byName = (a, b) => String(a.name_ar).localeCompare(String(b.name_ar), 'ar'); const desc = (a, b) => b.id - a.id;
  const parties = where('parties', (p) => !p.deleted_at && p.active !== 0).sort(byName).map(({ id, ref, kind, name_ar, name_en, phone }) => ({ id, ref, kind, name_ar, name_en, phone }));
  return { clients: parties.filter((p) => p.kind === 'client'), contractors: parties.filter((p) => p.kind === 'contractor'), suppliers: parties.filter((p) => p.kind === 'supplier'),
    users: where('users', (u) => u.active).sort(byName).map((u) => ({ id: u.id, name_ar: u.name_ar, name_en: u.name_en, job_title: u.job_title, role_code: get('roles', u.role_id)?.code })),
    projects: where('projects', (p) => !p.deleted_at).sort(desc).map(({ id, ref, name_ar, name_en, client_id }) => ({ id, ref, name_ar, name_en, client_id })),
    services: where('services', (s) => !s.deleted_at).sort(desc).map(({ id, ref, title, service_type, client_id }) => ({ id, ref, title, service_type, client_id })),
    subscriptions: rows('subscriptions').sort(desc).map(({ id, ref, title, client_id }) => ({ id, ref, title, client_id })),
    tenders: rows('tenders').sort(desc).map(({ id, ref, title, client_id }) => ({ id, ref, title, client_id })),
    contracts: rows('contracts').sort(desc).map(({ id, ref, title, client_id }) => ({ id, ref, title, client_id })),
    roles: rows('roles').sort((a, b) => (a.seq || 99) - (b.seq || 99)).map(({ id, code, name_ar, name_en }) => ({ id, code, name_ar, name_en })),
    phase_templates: rows('phase_templates').sort((a, b) => (a.seq ?? 9) - (b.seq ?? 9)).map(({ id, name_ar, name_en, phases }) => ({ id, name_ar, name_en, phases })) };
});
route('GET', '/search', ({ q, user }) => {
  const s = String(q.q || '').trim().toLowerCase(); if (s.length < 2) return { results: [] };
  const res = []; const has = (...v) => v.some((x) => String(x ?? '').toLowerCase().includes(s));
  const add = (mod, type, list, map) => { if (A.can(user, mod, 'view') === true) for (const r of list.filter(map.f).slice(0, 6)) res.push({ type, id: r.id, ref: map.ref(r), label: map.label(r) }); };
  add('projects', 'project', where('projects', (p) => !p.deleted_at), { f: (p) => has(p.ref, p.name_ar, p.name_en), ref: (p) => p.ref, label: (p) => p.name_ar });
  add('services', 'service', where('services', (p) => !p.deleted_at), { f: (p) => has(p.ref, p.title, p.scope), ref: (p) => p.ref, label: (p) => p.title || p.service_type });
  add('parties', 'party', where('parties', (p) => !p.deleted_at), { f: (p) => has(p.ref, p.name_ar, p.name_en, p.phone), ref: (p) => p.ref, label: (p) => p.name_ar });
  add('invoices', 'invoice', L.invoicesAll(), { f: (p) => has(p.number, p.notes), ref: (p) => p.number, label: (p) => p.status });
  add('tenders', 'tender', rows('tenders'), { f: (p) => has(p.ref, p.title, p.scope), ref: (p) => p.ref, label: (p) => p.title });
  add('contracts', 'contract', rows('contracts'), { f: (p) => has(p.ref, p.title), ref: (p) => p.ref, label: (p) => p.title });
  add('subscriptions', 'subscription', rows('subscriptions'), { f: (p) => has(p.ref, p.title), ref: (p) => p.ref, label: (p) => p.title });
  return { results: res };
});

route('GET', '/dashboard', ({ user }) => { need(user, 'dashboard', 'view'); return R.dashboard(user); });
for (const k of ['projects', 'services', 'parties', 'subscriptions', 'tenders']) route('GET', `/${k}/:id/overview`, ({ p, user }) => R[{ projects: 'projectOverview', services: 'serviceOverview', parties: 'partyOverview', subscriptions: 'subscriptionOverview', tenders: 'tenderOverview' }[k]](Number(p.id), user));

route('POST', '/projects/:id/apply-template', ({ b, p, user }) => {
  need(user, 'projects', 'edit'); const pr = get('projects', p.id); if (!pr) throw new AppError('not_found', 404);
  tx(() => { L.applyTemplate(pr.id, Number(b.template_id), b.start_date || pr.start_date); A.audit(user, 'apply_template', 'project', pr.id, null, { template_id: b.template_id }, pr.ref); });
  return R.projectOverview(pr.id, user);
});
route('POST', '/projects/:id/phases/reorder', ({ b, p, user }) => { need(user, 'projects', 'edit'); tx(() => (b.order || []).forEach((id, i) => { const ph = get('phases', id); if (ph && ph.project_id === Number(p.id)) upd('phases', ph.id, { seq: i + 1 }); })); return { ok: true }; });
route('POST', '/services/:id/convert', ({ b, p, user }) => { need(user, 'projects', 'create'); need(user, 'services', 'edit'); return L.convertServiceToProject(Number(p.id), b, user); });
route('POST', '/subscriptions/:id/generate', ({ p, user }) => { need(user, 'subscriptions', 'edit'); return { created: L.generateSubscriptionPeriods(Number(p.id), user, { force: true }) }; });
route('POST', '/subscriptions/:id/:action', ({ b, p, user }) => { if (!['pause', 'resume', 'cancel', 'renew'].includes(p.action)) throw new AppError('not_found', 404); need(user, 'subscriptions', 'edit'); return L.subscriptionAction(Number(p.id), p.action, b, user); });
route('POST', '/visits/:id/invoice', ({ b, p, user }) => {
  need(user, 'invoices', 'create'); const v = get('site_visits', p.id); if (!v) throw new AppError('not_found', 404);
  if (v.invoice_id) throw new AppError('already_invoiced'); if (v.subscription_id) throw new AppError('visit_billed_by_subscription'); if (!(v.price > 0)) throw new AppError('visit_price_required');
  return tx(() => { const inv = L.createInvoice({ client_id: v.client_id, entity_type: 'visit', entity_id: v.id, issue: b.issue !== false, issue_date: b.issue_date, due_date: b.due_date,
    lines: [{ description: `زيارة ميدانية وتقييم فني | Site visit & technical assessment — ${v.ref}${v.location ? ' — ' + v.location : ''} (${v.scheduled_at.slice(0, 10)})`, qty: 1, unit_price: v.price / 100 }] }, user);
  upd('site_visits', v.id, { invoice_id: inv.id }); return inv; });
});
route('POST', '/services/:id/invoice', ({ b, p, user }) => {
  need(user, 'invoices', 'create'); const s = get('services', p.id); if (!s) throw new AppError('not_found', 404);
  const t = getSetting('service_types', []).find((x) => x.code === s.service_type) || { ar: s.service_type, en: s.service_type };
  const already = sum(where('invoices', (i) => i.entity_type === 'service' && i.entity_id === s.id && i.status !== 'void'), (i) => i.subtotal - i.discount);
  const amount = b.amount !== undefined ? Number(b.amount) : (s.price - already) / 100; if (!(amount > 0)) throw new AppError('nothing_to_invoice');
  return L.createInvoice({ client_id: s.client_id, entity_type: 'service', entity_id: s.id, issue: b.issue !== false, due_date: b.due_date, lines: [{ description: `${t.ar} | ${t.en} — ${s.ref}${s.title ? ' — ' + s.title : ''}`, qty: 1, unit_price: amount }] }, user);
});
route('GET', '/contracts/:id/summary', ({ p, user }) => { need(user, 'contracts', 'view'); return L.contractSummary(Number(p.id)); });
route('POST', '/contracts/:id/schedule', ({ b, p, user }) => { need(user, 'contracts', 'edit'); return L.generateSchedule(Number(p.id), b, user); });
route('POST', '/payment_schedule/:id/invoice', ({ b, p, user }) => { need(user, 'invoices', 'create'); return L.invoiceFromSchedule(Number(p.id), user, b); });

route('GET', '/invoices', ({ q, user }) => {
  need(user, 'invoices', 'view'); const t = today(); let R0 = L.invoicesAll();
  if (q.status === 'overdue') R0 = R0.filter((i) => L.isOpen(i) && i.due_date < t); else if (q.status === 'open') R0 = R0.filter(L.isOpen); else if (q.status) { const s = q.status.split(','); R0 = R0.filter((i) => s.includes(i.status)); }
  for (const k of ['client_id', 'entity_id', 'contract_id']) if (q[k]) R0 = R0.filter((i) => String(i[k]) === String(q[k]));
  if (q.entity_type) R0 = R0.filter((i) => i.entity_type === q.entity_type);
  if (q.from) R0 = R0.filter((i) => i.issue_date >= q.from); if (q.to) R0 = R0.filter((i) => i.issue_date <= q.to);
  const P = (id) => get('parties', id) || {};
  if (q.q) { const s = String(q.q).toLowerCase(); R0 = R0.filter((i) => [i.number, P(i.client_id).name_ar, P(i.client_id).name_en, i.notes].some((x) => String(x ?? '').toLowerCase().includes(s))); }
  R0.sort((a, b) => (a.issue_date === b.issue_date ? b.id - a.id : a.issue_date < b.issue_date ? 1 : -1));
  const lim = Math.min(Number(q.limit) || 100, 2000), off = Number(q.offset) || 0;
  return { rows: R0.slice(off, off + lim).map((i) => ({ ...out({ ...i, balance: i.total - i.paid_amount }), client_name_ar: P(i.client_id).name_ar, client_name_en: P(i.client_id).name_en, is_overdue: L.isOpen(i) && i.due_date < t ? 1 : 0, entity_label: L.entityLabel(i.entity_type, i.entity_id) })),
    total: R0.length, sums: out({ total: sum(R0, (i) => i.total), paid_amount: sum(R0, (i) => i.paid_amount), balance: sum(R0.filter((i) => i.status !== 'void'), (i) => i.total - i.paid_amount) }) };
});
route('GET', '/invoices/:id', ({ p, user }) => { need(user, 'invoices', 'view'); return L.getInvoice(Number(p.id)); });
route('POST', '/invoices', ({ b, user }) => { need(user, 'invoices', 'create'); return L.createInvoice(b, user); });
route('PUT', '/invoices/:id', ({ b, p, user }) => { need(user, 'invoices', 'edit'); return L.updateInvoice(Number(p.id), b, user); });
route('POST', '/invoices/:id/issue', ({ p, user }) => { need(user, 'invoices', 'edit'); return L.issueInvoice(Number(p.id), user); });
route('POST', '/invoices/:id/void', ({ b, p, user }) => { need(user, 'invoices', 'delete'); return L.voidInvoice(Number(p.id), b.reason, user); });

route('GET', '/payments', ({ q, user }) => {
  need(user, 'payments', 'view'); let R0 = rows('payments'); const P = (id) => get('parties', id) || {};
  for (const k of ['client_id', 'invoice_id', 'status', 'method']) if (q[k]) R0 = R0.filter((x) => String(x[k]) === String(q[k]));
  if (q.from) R0 = R0.filter((x) => x.paid_at >= q.from); if (q.to) R0 = R0.filter((x) => x.paid_at <= q.to);
  R0 = R0.map((x) => ({ ...x, invoice_number: get('invoices', x.invoice_id)?.number, client_name_ar: P(x.client_id).name_ar, client_name_en: P(x.client_id).name_en, created_by_name: userName(x.created_by) }));
  if (q.q) { const s = String(q.q).toLowerCase(); R0 = R0.filter((x) => [x.ref, x.reference, x.invoice_number, x.client_name_ar].some((v) => String(v ?? '').toLowerCase().includes(s))); }
  R0.sort((a, b) => (a.paid_at === b.paid_at ? b.id - a.id : a.paid_at < b.paid_at ? 1 : -1));
  const lim = Math.min(Number(q.limit) || 100, 2000), off = Number(q.offset) || 0;
  return { rows: outAll(R0.slice(off, off + lim)), total: R0.length, sums: out({ amount: sum(R0.filter((x) => x.status === 'valid'), (x) => x.amount) }) };
});
route('POST', '/payments', ({ b, user }) => { need(user, 'payments', 'create'); return L.recordPayment(b, user); });
route('PUT', '/payments/:id', ({ b, p, user }) => { need(user, 'payments', 'edit'); return L.updatePayment(Number(p.id), b, user); });
route('POST', '/payments/:id/void', ({ b, p, user }) => { need(user, 'payments', 'delete'); return L.voidPayment(Number(p.id), b.reason, user); });
const history = (type, id) => where('audit_log', (a) => a.entity_type === type && a.entity_id === Number(id)).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id - b.id));
route('GET', '/payments/:id/history', ({ p, user }) => { need(user, 'payments', 'view'); return history('payment', p.id); });

route('GET', '/tenders/:id/comparison', ({ p, user }) => { need(user, 'tenders', 'view'); return L.tenderComparison(Number(p.id)); });
route('PUT', '/bids/:id/items', ({ b, p, user }) => { need(user, 'tenders', 'edit'); return L.saveBidItems(Number(p.id), b.items, user); });
route('POST', '/tenders/:id/award', ({ b, p, user }) => { need(user, 'tenders', 'edit'); return L.awardTender(Number(p.id), Number(b.bid_id), b.recommendation, user); });
const readSheet = async (body, h) => { const u8 = new Uint8Array(await new Blob([body]).arrayBuffer()); if (u8.length > MAX_UPLOAD) throw new AppError('file_too_large'); try { return await X.parseSheet(u8, decodeURIComponent(h['x-filename'] || '')); } catch { throw new AppError('unreadable_spreadsheet'); } };
route('POST', '/tenders/:id/items/import', async ({ raw, h, p, user }) => {
  need(user, 'tenders', 'edit'); const items = X.mapBoq(await readSheet(raw, h)); if (!items.length) throw new AppError('no_boq_rows_found');
  const tid = Number(p.id); if (!get('tenders', tid)) throw new AppError('not_found', 404);
  tx(() => {
    if (h['x-replace'] === '1') { const ids = new Set(where('tender_items', (i) => i.tender_id === tid).map((i) => i.id)); if (first('bid_items', (x) => ids.has(x.item_id))) throw new AppError('items_have_rates'); for (const id of ids) del('tender_items', id); }
    let seq = Math.max(0, ...where('tender_items', (i) => i.tender_id === tid).map((i) => i.seq));
    for (const it of items) put('tender_items', { tender_id: tid, seq: ++seq, code: it.code, section: it.section, description: it.description, unit: it.unit, qty: it.qty, unit_rate: it.rate === null ? null : Math.round(it.rate * 100) });
    A.audit(user, 'import_boq', 'tender', tid, null, { items: items.length });
  });
  return { imported: items.length };
});
route('POST', '/bids/:id/import', async ({ raw, h, p, user }) => {
  need(user, 'tenders', 'edit'); const bid = get('bids', p.id); if (!bid) throw new AppError('not_found', 404);
  const R0 = X.mapBoq(await readSheet(raw, h)); const titems = where('tender_items', (i) => i.tender_id === bid.tender_id).sort((a, b) => a.seq - b.seq);
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); const o = []; let matched = 0;
  R0.forEach((r, i) => { const it = (r.code && titems.find((t) => t.code && norm(t.code) === norm(r.code))) || titems.find((t) => norm(t.description) === norm(r.description)) || (R0.length === titems.length ? titems[i] : null);
    if (it && r.rate !== null) { o.push({ item_id: it.id, unit_rate: r.rate, excluded: 0 }); matched++; } });
  if (!matched) throw new AppError('no_matching_items');
  return { matched, total: R0.length, comparison: L.saveBidItems(bid.id, o, user) };
});

/* documents with version history */
const curVer = (d) => first('document_versions', (v) => v.document_id === d.id && v.version === d.current_version);
route('GET', '/documents', ({ q, user }) => {
  need(user, 'documents', 'view'); let R0 = where('documents', (d) => !d.deleted_at);
  for (const k of ['entity_type', 'category', 'status']) if (q[k]) R0 = R0.filter((d) => d[k] === q[k]); if (q.entity_id) R0 = R0.filter((d) => d.entity_id === Number(q.entity_id));
  R0 = R0.map((d) => { const v = curVer(d) || {}; return { ...d, version_id: v.id, filename: v.filename, size: v.size, mime: v.mime, uploaded_at: v.uploaded_at, uploaded_by_name: userName(v.uploaded_by),
    comments_count: where('comments', (c) => c.entity_type === 'document' && c.entity_id === d.id).length, entity_label: L.entityLabel(d.entity_type, d.entity_id) }; });
  if (q.q) { const s = String(q.q).toLowerCase(); R0 = R0.filter((d) => String(d.title).toLowerCase().includes(s) || String(d.filename || '').toLowerCase().includes(s)); }
  R0.sort((a, b) => String(b.uploaded_at || b.created_at).localeCompare(String(a.uploaded_at || a.created_at)));
  return { rows: R0.slice(0, 1000) };
});
const comments = (type, id) => where('comments', (c) => c.entity_type === type && c.entity_id === Number(id)).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map((c) => ({ ...c, user_name: userName(c.user_id) }));
route('GET', '/documents/:id', ({ p, user }) => {
  need(user, 'documents', 'view'); const d = get('documents', p.id); if (!d) throw new AppError('not_found', 404);
  return { ...d, versions: where('document_versions', (v) => v.document_id === d.id).sort((a, b) => b.version - a.version).map((v) => ({ ...v, uploaded_by_name: userName(v.uploaded_by) })),
    comments: comments('document', d.id), history: history('document', d.id).map(({ at, user_name, action }) => ({ at, user_name, action })) };
});
async function sha256(blob) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())); return [...h].map((x) => x.toString(16).padStart(2, '0')).join(''); }
route('POST', '/documents/upload', async ({ raw, h, q, user }) => {
  need(user, 'documents', 'create');
  const filename = decodeURIComponent(String(h['x-filename'] || 'file')).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180); const ext = (filename.split('.').pop() || '').toLowerCase();
  if (!ALLOWED_EXT.has(ext)) throw new AppError('file_type_not_allowed');
  const blob = raw instanceof Blob ? raw : new Blob([raw]); if (!blob.size) throw new AppError('empty_file'); if (blob.size > MAX_UPLOAD) throw new AppError('file_too_large');
  let docId = q.document_id ? Number(q.document_id) : null;
  if (docId) { const d = get('documents', docId); if (!d || d.deleted_at) throw new AppError('not_found', 404); } else if (!q.entity_type || !q.entity_id) throw new AppError('document_needs_link');
  const sha = await sha256(blob); const mime = h['content-type'] || blob.type || 'application/octet-stream';
  const stored = await FILES.put(new Blob([blob], { type: mime }), filename);
  return tx(() => {
    if (!docId) docId = put('documents', { entity_type: q.entity_type, entity_id: Number(q.entity_id), category: q.category || 'other', title: q.title || filename, status: 'current', current_version: 0, created_by: user.id, created_at: nowIso() }).id;
    const v = Math.max(0, ...where('document_versions', (x) => x.document_id === docId).map((x) => x.version)) + 1;
    put('document_versions', { id: `${docId}_${v}`, document_id: docId, version: v, filename, stored_name: stored, mime, size: blob.size, sha256: sha, note: q.note || null, uploaded_by: user.id, uploaded_at: nowIso() });
    const d = upd('documents', docId, { current_version: v, updated_at: nowIso() });
    A.audit(user, v === 1 ? 'upload' : 'new_version', 'document', docId, null, { title: d.title, version: v, filename, sha256: sha });
    return { ...d, version: v };
  });
});
route('PUT', '/documents/:id', ({ b, p, user }) => {
  need(user, 'documents', 'edit'); const d = get('documents', p.id); if (!d) throw new AppError('not_found', 404);
  return tx(() => { const a = upd('documents', d.id, { title: b.title || d.title, category: b.category || d.category, status: b.status || d.status, updated_at: nowIso() }); A.audit(user, 'update', 'document', d.id, d, a); return a; });
});
route('DELETE', '/documents/:id', ({ p, user }) => {
  need(user, 'documents', 'delete'); const id = Number(p.id);
  if (first('payments', (x) => x.proof_document_id === id && x.status === 'valid')) throw new AppError('document_is_payment_proof');
  tx(() => { upd('documents', id, { deleted_at: nowIso() }); A.audit(user, 'archive', 'document', id); }); return { ok: true };
});
route('GET', '/documents/versions/:vid/download', async ({ p, user }) => {
  need(user, 'documents', 'view'); const v = get('document_versions', p.vid); if (!v) throw new AppError('not_found', 404);
  return { __file: await FILES.get(v.stored_name, v), filename: v.filename };
});

route('GET', '/comments', ({ q }) => comments(q.entity_type, q.entity_id));
route('POST', '/comments', ({ b, user }) => {
  if (!String(b.body || '').trim()) throw new AppError('required_field', 400, { field: 'body' });
  return tx(() => {
    const c = put('comments', { entity_type: b.entity_type, entity_id: Number(b.entity_id), body: String(b.body).slice(0, 5000), user_id: user.id, created_at: nowIso() });
    A.audit(user, 'comment', b.entity_type, Number(b.entity_id), null, { body: b.body });
    if (b.entity_type === 'task') { const t = get('tasks', b.entity_id);
      for (const uid of [t && t.assignee_id, t && t.created_by].filter((x) => x && x !== user.id)) J.notify({ user_id: uid, module: 'tasks', type: 'task_comment', title_ar: `تعليق جديد على المهمة: ${t.title}`, title_en: `New comment on task: ${t.title}`, entity_type: 'task', entity_id: t.id, dedupe_key: `tc:${c.id}:${uid}` }); }
    return { ...c, user_name: user.name_ar };
  });
});

route('GET', '/notifications', ({ user, q }) => {
  const mods = new Set(A.MODULES.filter((m) => A.can(user, m, 'view')));
  const mine = where('notifications', (n) => n.user_id === user.id || (!n.user_id && (!n.module || mods.has(n.module))));
  const R0 = (q.unread === '1' ? mine.filter((n) => !n.read_at) : mine).sort((a, b) => b.id - a.id).slice(0, Math.min(Number(q.limit) || 50, 300));
  return { rows: R0, unread: mine.filter((n) => !n.read_at).length };
});
route('POST', '/notifications/read', ({ b, user }) => {
  tx(() => { for (const n of rows('notifications')) if (!n.read_at && (b.all ? (n.user_id === user.id || !n.user_id) : (b.ids || []).map(Number).includes(n.id))) put('notifications', { ...n, read_at: nowIso() }); });
  return { ok: true };
});
route('POST', '/jobs/run', ({ user }) => { need(user, 'settings', 'edit'); onMaintain(true); return { ok: true }; });

route('GET', '/audit', ({ q, user }) => {
  need(user, 'audit', 'view'); let R0 = rows('audit_log');
  for (const k of ['entity_type', 'action']) if (q[k]) R0 = R0.filter((a) => a[k] === q[k]); for (const k of ['entity_id', 'user_id']) if (q[k]) R0 = R0.filter((a) => a[k] === Number(q[k]));
  if (q.from) R0 = R0.filter((a) => a.at >= q.from); if (q.to) R0 = R0.filter((a) => a.at <= q.to + ' 23:59:59');
  if (q.q) { const s = String(q.q).toLowerCase(); R0 = R0.filter((a) => [a.entity_ref, a.user_name, a.after_json].some((v) => String(v ?? '').toLowerCase().includes(s))); }
  R0.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id - a.id)); const lim = Math.min(Number(q.limit) || 100, 1000), off = Number(q.offset) || 0;
  return { rows: R0.slice(off, off + lim), total: R0.length };
});
route('GET', '/history/:type/:id', ({ p }) => history(p.type, p.id).reverse().slice(0, 200).map(({ id, at, user_name, action, before_json, after_json }) => ({ id, at, user_name, action, before_json, after_json })));

route('GET', '/reports', ({ user }) => { need(user, 'reports', 'view'); return R.reportList().filter((r) => A.can(user, r.module, 'view')); });
route('GET', '/reports/:type', ({ p, q, user }) => {
  const rep = R.runReport(p.type, q, user); if (q.format !== 'xlsx') return rep;
  need(user, 'reports', 'export'); const rtl = q.lang !== 'en';
  const mk = (cols) => cols.map((c) => ({ key: c.key, label: `${c.ar} | ${c.en}`, type: c.type === 'percent' || c.type === 'number' ? 'number' : c.type === 'money' ? 'money' : 'text', width: c.width }));
  const sheets = [{ name: rep.title_en, title: `SSPM Projects — ${rep.title_ar} | ${rep.title_en}${rep.title_suffix ? ' — ' + rep.title_suffix : ''}`, rtl, columns: mk(rep.columns), rows: rep.rows, totals: rep.totals }];
  if (rep.extra) sheets.push({ name: rep.extra.name, rtl, columns: mk(rep.extra.columns), rows: rep.extra.rows });
  tx(() => A.audit(user, 'export', 'report', null, null, { report: p.type, filters: rep.filters }, p.type));
  return { __file: X.writeXlsx(sheets), filename: `SSPM-${p.type}-${today()}.xlsx` };
});

const SETTING_KEYS = ['company', 'finance', 'alerts', 'service_types', 'project_types', 'expense_categories'];
route('GET', '/settings', ({ user }) => { need(user, 'settings', 'view'); return Object.fromEntries(rows('settings').map((r) => [r.id, r.value])); });
route('PUT', '/settings/:key', ({ b, p, user }) => {
  need(user, 'settings', 'edit'); if (!SETTING_KEYS.includes(p.key)) throw new AppError('not_found', 404);
  if (p.key === 'finance' && (Number(b.vat_rate) < 0 || Number(b.vat_rate) > 100)) throw new AppError('invalid_vat_rate');
  const before = getSetting(p.key); tx(() => { setSetting(p.key, b); A.audit(user, 'update', 'settings', null, { [p.key]: before }, { [p.key]: b }, p.key); }); return getSetting(p.key);
});
/* backups: a full JSON copy of the company data, saved by the user */
const backupName = () => `sspm-backup-${today()}.json`;
const backupBlob = () => { const s = snapshot(); s.users = s.users.map(({ password_hash, ...u }) => u); return new Blob([JSON.stringify({ app: 'SSPM', format: 1, exported_at: nowIso(), data: s })], { type: 'application/json' }); };
route('GET', '/backups', ({ user }) => { need(user, 'settings', 'edit'); return [{ name: backupName(), size: backupBlob().size, created_at: nowIso() }]; });
route('POST', '/backups', ({ user }) => { need(user, 'settings', 'edit'); return { name: backupName(), size: backupBlob().size, created_at: nowIso() }; });
route('GET', '/backups/:name', ({ user }) => { need(user, 'settings', 'edit'); tx(() => A.audit(user, 'download_backup', 'system', null, null, { name: backupName() }, backupName())); return { __file: backupBlob(), filename: backupName() }; });

route('GET', '/:entity', ({ p, q, user }) => M.list(p.entity, q, user));
route('GET', '/:entity/:id', ({ p, user }) => M.getOne(p.entity, Number(p.id), user));
route('POST', '/:entity', ({ b, p, user }) => M.create(p.entity, b, user));
route('PUT', '/:entity/:id', ({ b, p, user }) => M.update(p.entity, Number(p.id), b, user));
route('DELETE', '/:entity/:id', ({ p, user }) => M.remove(p.entity, Number(p.id), user));
route('POST', '/:entity/:id/restore', ({ p, user }) => M.restore(p.entity, Number(p.id), user));

export async function handle(method, url, body, headers = {}) {
  const [path, qs] = url.split('?'); const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const h = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  const raw = body instanceof Blob || body instanceof ArrayBuffer ? body : null;
  const b = raw ? {} : (body ?? {});
  const user = A.sessionUser();
  if (!PUBLIC.has(path) && !user) throw new AppError(needsSetup() ? 'needs_setup' : 'unauthorized', 401);
  if (user && user.must_change_password && !['/auth/change-password', '/auth/me', '/auth/logout', '/meta'].includes(path) && method !== 'GET') throw new AppError('must_change_password', 403);
  for (const r of routes) {
    if (r.method !== method) continue; const m = path.match(r.re); if (!m) continue;
    const p = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    return await r.handler({ p, q, b, raw, h, user });
  }
  throw new AppError('not_found', 404);
}
