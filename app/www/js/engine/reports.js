/* Dashboard, 360° overviews and the reporting centre (device edition) */
import { T, get, rows, where, first, sum, out, outAll, getSetting, AppError, memoize, parse } from './store.js';
import { can } from './auth.js';
import * as L from './logic.js';
import * as M from './model.js';

const stl = (code) => { const t = getSetting('service_types', []).find((x) => x.code === code); return t ? { ar: t.ar, en: t.en } : { ar: code, en: code }; };
const P = (id) => get('parties', id) || {};
const monthsBack = (n) => { const r = []; const d = new Date(); d.setDate(1); for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); r.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); } return r; };
const validPays = () => where('payments', (p) => p.status === 'valid');
const issuedInv = () => L.invoicesAll().filter((i) => !['draft', 'void'].includes(i.status));

export function dashboard(user) {
  const t = L.today(), in30 = L.addDays(t, 30), in14 = L.addDays(t, 14), month = t.slice(0, 7);
  const fin = can(user, 'invoices', 'view'); const d = { today: t, finance_visible: !!fin };
  const pr = where('projects', (p) => !p.deleted_at); const c = (arr, f) => arr.filter(f).length;
  d.projects = { total: pr.length, active: c(pr, (p) => p.status === 'active'), on_hold: c(pr, (p) => p.status === 'on_hold'), completed: c(pr, (p) => p.status === 'completed'),
    planning: c(pr, (p) => p.status === 'planning'), cancelled: c(pr, (p) => p.status === 'cancelled'), delayed: c(pr, (p) => p.end_date && p.end_date < t && ['planning', 'active', 'on_hold'].includes(p.status)) };
  const sv = where('services', (s) => !s.deleted_at);
  d.services = { total: sv.length, open: c(sv, (s) => ['new', 'in_progress'].includes(s.status)), done: c(sv, (s) => ['delivered', 'closed'].includes(s.status)), converted: c(sv, (s) => s.status === 'converted'), delayed: c(sv, (s) => s.due_date && s.due_date < t && ['new', 'in_progress'].includes(s.status)) };
  const subs = where('subscriptions', (s) => s.status === 'active');
  d.subscriptions = { active: subs.length, mrr: sum(subs, (s) => (s.billing_cycle === 'monthly' ? s.amount : s.billing_cycle === 'weekly' ? s.amount * 52 / 12 : s.amount / 12)) / 100 };
  const vs = rows('site_visits'); const vd = (v) => String(v.scheduled_at).slice(0, 10);
  d.visits = { upcoming: c(vs, (v) => v.status === 'scheduled' && vd(v) >= t && vd(v) <= in14), missed: c(vs, (v) => v.status === 'scheduled' && vd(v) < t), done_month: c(vs, (v) => v.status === 'done' && vd(v).slice(0, 7) === month) };
  const td = rows('tenders'); d.tenders = { open: c(td, (x) => !['completed', 'awarded', 'cancelled'].includes(x.status)), closing_soon: c(td, (x) => ['sent', 'awaiting'].includes(x.status) && x.closing_date >= t && x.closing_date <= L.addDays(t, 7)) };
  const own = can(user, 'tasks', 'view') === 'own'; const tk = rows('tasks').filter((k) => !own || k.assignee_id === user.id); const open = (k) => !['done', 'cancelled'].includes(k.status);
  d.tasks = { open: c(tk, open), overdue: c(tk, (k) => open(k) && k.due_date && k.due_date < t), due_week: c(tk, (k) => open(k) && k.due_date >= t && k.due_date <= L.addDays(t, 7)) };
  if (fin) {
    const inv = issuedInv(), openInv = inv.filter(L.isOpen), pays = validPays();
    d.finance = out({ contracts_value: sum(where('contracts', (k) => ['active', 'completed'].includes(k.status)), (k) => k.value), projects_value: sum(pr.filter((p) => p.status !== 'cancelled'), (p) => p.contract_value),
      collected: sum(pays, (p) => p.amount), collected_month: sum(pays.filter((p) => p.paid_at.slice(0, 7) === month), (p) => p.amount),
      outstanding: sum(openInv, (i) => i.total - i.paid_amount), overdue: sum(openInv.filter((i) => i.due_date < t), (i) => i.total - i.paid_amount), overdue_count: c(openInv, (i) => i.due_date < t),
      invoices_issued: inv.length, invoices_month: c(inv, (i) => i.issue_date.slice(0, 7) === month),
      upcoming_30: sum(openInv.filter((i) => i.due_date >= t && i.due_date <= in30), (i) => i.total - i.paid_amount) + sum(where('payment_schedule', (s) => !s.invoice_id && s.due_date >= t && s.due_date <= in30), (s) => s.amount),
      expenses_month: sum(where('expenses', (e) => e.spent_at.slice(0, 7) === month), (e) => e.amount) });
    const ti = sum(inv, (i) => i.total); d.finance.collection_rate = ti ? Math.round(sum(inv, (i) => i.paid_amount) / ti * 1000) / 10 : 0;
    const months = monthsBack(12);
    const bucket = (arr, dateF, valF) => months.map((m) => sum(arr.filter((x) => dateF(x).slice(0, 7) === m), valF) / 100);
    const revenue = bucket(pays, (p) => p.paid_at, (p) => p.amount), expenses = bucket(rows('expenses'), (e) => e.spent_at, (e) => e.amount), invoiced = bucket(inv, (i) => i.issue_date, (i) => i.total);
    let cum = 0;
    const byStatus = {}; for (const p of pr) { const b = byStatus[p.status] = byStatus[p.status] || { status: p.status, count: 0, value: 0 }; b.count++; b.value += p.contract_value / 100; }
    d.charts = { months, revenue, expenses, invoiced, net: revenue.map((r, i) => Math.round((r - expenses[i]) * 100) / 100), cumulative: revenue.map((r, i) => (cum = Math.round((cum + r - expenses[i]) * 100) / 100)),
      project_value_by_status: Object.values(byStatus), revenue_by_type: revenueByType() };
    const withC = (i) => ({ ...i, balance: i.total - i.paid_amount, client_name_ar: P(i.client_id).name_ar, client_name_en: P(i.client_id).name_en });
    d.overdue_invoices = outAll(openInv.filter((i) => i.due_date < t).sort((a, b) => (a.due_date < b.due_date ? -1 : 1)).slice(0, 8).map(withC));
    d.upcoming_dues = outAll(openInv.filter((i) => i.due_date >= t && i.due_date <= in30).sort((a, b) => (a.due_date < b.due_date ? -1 : 1)).slice(0, 8).map(withC));
  }
  const vOwn = can(user, 'visits', 'view') === 'own';
  d.upcoming_visits = can(user, 'visits', 'view') ? outAll(vs.filter((v) => v.status === 'scheduled' && vd(v) >= t && vd(v) <= in14 && (!vOwn || v.engineer_id === user.id)).sort((a, b) => (a.scheduled_at < b.scheduled_at ? -1 : 1)).slice(0, 8)
    .map((v) => ({ ...v, client_name_ar: P(v.client_id).name_ar, client_name_en: P(v.client_id).name_en, engineer_name: get('users', v.engineer_id)?.name_ar }))) : [];
  d.my_tasks = outAll(rows('tasks').filter((k) => k.assignee_id === user.id && open(k)).sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))).slice(0, 8));
  d.recent_activity = rows('audit_log').filter((a) => !['login', 'login_failed', 'logout'].includes(a.action)).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 12);
  return d;
}
function revenueByType() {
  const map = {};
  for (const p of validPays()) {
    const i = get('invoices', p.invoice_id); if (!i) continue; let key, ar, en;
    if (i.entity_type === 'project') { key = 'projects'; ar = 'مشاريع متكاملة'; en = 'Full projects'; }
    else if (i.entity_type === 'subscription') { key = 'subscriptions'; ar = 'اشتراكات وزيارات دورية'; en = 'Recurring subscriptions'; }
    else if (i.entity_type === 'visit') { key = 'site_visit'; ar = 'زيارات لمرة واحدة'; en = 'One-time visits'; }
    else if (i.entity_type === 'service' && get('services', i.entity_id)) { key = get('services', i.entity_id).service_type; ({ ar, en } = stl(key)); }
    else { key = 'other'; ar = 'أخرى'; en = 'Other'; }
    map[key] = map[key] || { key, ar, en, value: 0 }; map[key].value += p.amount / 100;
  }
  return Object.values(map).sort((a, b) => b.value - a.value);
}

/* ---------- overviews ---------- */
const fin = (invs) => { const t = L.today(); const v = invs.filter((i) => !['void', 'draft'].includes(i.status));
  return { invoiced: sum(v, (i) => i.total), revenue: sum(v, (i) => i.subtotal - i.discount), collected: sum(v, (i) => i.paid_amount), overdue: sum(v.filter((i) => L.isOpen(i) && i.due_date < t), (i) => i.total - i.paid_amount) }; };
const invRow = (i) => out({ id: i.id, number: i.number, entity_type: i.entity_type, entity_id: i.entity_id, issue_date: i.issue_date, due_date: i.due_date, total: i.total, paid_amount: i.paid_amount, balance: i.total - i.paid_amount, status: i.status });
const payRows = (invIds) => outAll(rows('payments').filter((p) => invIds.has(p.invoice_id)).sort((a, b) => (a.paid_at < b.paid_at ? 1 : -1)).map((p) => ({ ...p, invoice_number: get('invoices', p.invoice_id)?.number })));

export function projectOverview(id, user) {
  const project = M.getOne('projects', id, user); const sid = project.converted_from_service_id || -1;
  const invs = L.invoicesAll().filter((i) => (i.entity_type === 'project' && i.entity_id === id) || (i.entity_type === 'service' && i.entity_id === sid));
  const f = fin(invs); const ex = sum(where('expenses', (e) => (e.entity_type === 'project' && e.entity_id === id) || (e.entity_type === 'service' && e.entity_id === sid)), (e) => e.amount);
  const cv = Math.round(project.contract_value * 100); const showFin = can(user, 'invoices', 'view'); const vr = L.vatRate();
  return {
    project,
    members: where('project_members', (m) => m.project_id === id).map((m) => { const u = get('users', m.user_id) || {}; return { id: u.id, name_ar: u.name_ar, name_en: u.name_en, job_title: u.job_title, role: m.role }; }),
    phases: M.list('phases', { project_id: id, limit: 500 }, { ...user, perms: { ...user.perms, projects: { view: true } } }).rows,
    tasks: can(user, 'tasks', 'view') ? M.list('tasks', { entity_type: 'project', entity_id: id, limit: 500 }, user).rows : [],
    visits: can(user, 'visits', 'view') ? M.list('visits', { project_id: id, limit: 200 }, user).rows : [],
    tenders: can(user, 'tenders', 'view') ? M.list('tenders', { project_id: id }, user).rows : [],
    contracts: can(user, 'contracts', 'view') ? outAll(where('contracts', (k) => (k.entity_type === 'project' && k.entity_id === id) || (k.entity_type === 'service' && k.entity_id === sid))) : [],
    invoices: showFin ? invs.sort((a, b) => (a.issue_date < b.issue_date ? 1 : -1)).map(invRow) : [],
    payments: showFin ? payRows(new Set(invs.map((i) => i.id))) : [],
    expenses: can(user, 'expenses', 'view') ? outAll(where('expenses', (e) => (e.entity_type === 'project' && e.entity_id === id) || (e.entity_type === 'service' && e.entity_id === sid))) : [],
    service: project.converted_from_service_id ? out((({ id, ref, service_type, title, price }) => ({ id, ref, service_type, title, price }))(get('services', sid) || {})) : null,
    financials: showFin ? out({ contract_value: cv, invoiced: f.invoiced, collected: f.collected, outstanding: f.invoiced - f.collected, overdue: f.overdue, uninvoiced: Math.max(0, cv - f.revenue),
      revenue: f.revenue, expenses: ex, cost: sum(where('phases', (p) => p.project_id === id), (p) => p.cost), profit: f.revenue - ex, total_amount: Math.round(cv * (1 + vr / 100)),
      collection_rate: cv ? Math.round(f.collected / (cv * (1 + vr / 100)) * 1000) / 10 : 0 }) : null,
  };
}
export function serviceOverview(id, user) {
  const service = M.getOne('services', id, user); const showFin = can(user, 'invoices', 'view');
  const invs = L.invoicesAll().filter((i) => i.entity_type === 'service' && i.entity_id === id); const f = fin(invs);
  const ex = sum(where('expenses', (e) => e.entity_type === 'service' && e.entity_id === id), (e) => e.amount);
  return { service, tasks: can(user, 'tasks', 'view') ? M.list('tasks', { entity_type: 'service', entity_id: id }, user).rows : [],
    visits: can(user, 'visits', 'view') ? M.list('visits', { limit: 500 }, user).rows.filter((v) => v.service_id === id) : [],
    invoices: showFin ? invs.map(invRow) : [], payments: showFin ? payRows(new Set(invs.map((i) => i.id))) : [],
    contracts: can(user, 'contracts', 'view') ? outAll(where('contracts', (k) => k.entity_type === 'service' && k.entity_id === id)) : [],
    financials: showFin ? out({ price: Math.round(service.price * 100), invoiced: f.invoiced, collected: f.collected, outstanding: f.invoiced - f.collected, overdue: f.overdue, revenue: f.revenue, expenses: ex, profit: f.revenue - ex }) : null };
}
export function partyOverview(id, user) {
  const party = M.getOne('parties', id, user); const showFin = can(user, 'invoices', 'view');
  const invs = L.invoicesAll().filter((i) => i.client_id === id); const f = fin(invs);
  return { party,
    projects: can(user, 'projects', 'view') ? M.list('projects', { client_id: id, limit: 500 }, user).rows : [],
    services: can(user, 'services', 'view') ? M.list('services', { client_id: id, limit: 500 }, user).rows : [],
    subscriptions: can(user, 'subscriptions', 'view') ? M.list('subscriptions', { client_id: id }, user).rows : [],
    visits: can(user, 'visits', 'view') ? M.list('visits', { client_id: id, limit: 200 }, user).rows : [],
    contracts: can(user, 'contracts', 'view') ? M.list('contracts', { client_id: id }, user).rows : [],
    invoices: showFin ? invs.sort((a, b) => (a.issue_date < b.issue_date ? 1 : -1)).map(invRow) : [],
    payments: showFin ? outAll(where('payments', (p) => p.client_id === id).sort((a, b) => (a.paid_at < b.paid_at ? 1 : -1)).map((p) => ({ ...p, invoice_number: get('invoices', p.invoice_id)?.number }))) : [],
    bids: party.kind !== 'client' && can(user, 'tenders', 'view') ? outAll(where('bids', (b) => b.contractor_id === id).map((b) => { const t = get('tenders', b.tender_id) || {}; return { ...b, tender_ref: t.ref, tender_title: t.title, awarded_bid_id: t.awarded_bid_id }; })) : [],
    communications: M.list('communications', { party_id: id }, user).rows,
    financials: showFin ? out({ invoiced: f.invoiced, collected: f.collected, outstanding: f.invoiced - f.collected, overdue: f.overdue }) : null };
}
export function subscriptionOverview(id, user) {
  const subscription = M.getOne('subscriptions', id, user);
  return { subscription, stats: L.subscriptionStats(id),
    periods: outAll(where('subscription_periods', (p) => p.subscription_id === id).sort((a, b) => (a.period_start < b.period_start ? 1 : -1)).map((p) => {
      const i = p.invoice_id ? L.invState(get('invoices', p.invoice_id)) : null;
      return { ...p, invoice_number: i?.number, invoice_status: i?.status, invoice_total: i?.total, invoice_paid: i?.paid_amount, visits_done: where('site_visits', (v) => v.period_id === p.id && v.status === 'done').length };
    })),
    visits: M.list('visits', { subscription_id: id, limit: 1000 }, user).rows,
    contracts: can(user, 'contracts', 'view') ? outAll(where('contracts', (k) => k.entity_type === 'subscription' && k.entity_id === id)) : [] };
}
export function tenderOverview(id, user) {
  return { tender: M.getOne('tenders', id, user), invites: M.list('tender_invites', { tender_id: id }, user).rows, items: M.list('tender_items', { tender_id: id, limit: 2000 }, user).rows,
    bids: M.list('bids', { tender_id: id }, user).rows, comparison: L.tenderComparison(id) };
}

/* ---------- reports ---------- */
const C = (key, ar, en, type = 'text', width) => ({ key, ar, en, type, width });
const inRange = (q, v) => (!q.from || (v || '') >= q.from) && (!q.to || ((v || '') && v <= q.to));
const sumCols = (R, keys) => Object.fromEntries(keys.map((k) => [k, Math.round(R.reduce((s, r) => s + (Number(r[k]) || 0), 0) * 100) / 100]));
const REPORTS = {
  projects_status: { ar: 'تقرير حالة المشاريع', en: 'Project status report', module: 'projects', run(q, u) {
    const R = M.list('projects', { ...q, limit: 2000 }, u).rows.map((r) => ({ ...r, client: r.client_name_ar, outstanding: Math.round((r.invoiced - r.collected) * 100) / 100, delayed: r.is_delayed ? 'نعم | Yes' : '' }));
    return { columns: [C('ref', 'المرجع', 'Ref'), C('name_ar', 'المشروع', 'Project', 'text', 30), C('client', 'العميل', 'Client'), C('status', 'الحالة', 'Status', 'status'), C('progress', 'الإنجاز', 'Progress', 'percent'),
      C('start_date', 'البداية', 'Start', 'date'), C('end_date', 'الانتهاء', 'End', 'date'), C('delayed', 'متأخر', 'Delayed'), C('contract_value', 'قيمة العقد', 'Contract value', 'money'), C('invoiced', 'المفوتر', 'Invoiced', 'money'),
      C('collected', 'المحصل', 'Collected', 'money'), C('outstanding', 'المتبقي', 'Outstanding', 'money')], rows: R, totals: sumCols(R, ['contract_value', 'invoiced', 'collected', 'outstanding']) };
  } },
  phases_progress: { ar: 'تقرير إنجاز المراحل', en: 'Phase progress report', module: 'projects', run(q) {
    const t = L.today();
    const R = rows('phases').map((ph) => ({ ph, p: get('projects', ph.project_id) })).filter(({ p, ph }) => p && !p.deleted_at && (!q.project_id || p.id === Number(q.project_id)) && (!q.client_id || p.client_id === Number(q.client_id)) && (!q.status || ph.status === q.status))
      .sort((a, b) => String(a.p.ref).localeCompare(b.p.ref) || a.ph.seq - b.ph.seq)
      .map(({ ph, p }) => out({ project_ref: p.ref, project: p.name_ar, seq: ph.seq, phase: ph.name_ar, owner: get('users', ph.owner_id)?.name_ar, start_date: ph.start_date, end_date: ph.end_date, status: ph.status, progress: ph.progress, cost: ph.cost,
        delayed: ph.end_date && ph.end_date < t && ph.status !== 'done' ? 'نعم | Yes' : '' }));
    return { columns: [C('project_ref', 'المشروع', 'Project'), C('project', 'اسم المشروع', 'Project name', 'text', 28), C('seq', '#', '#', 'number', 6), C('phase', 'المرحلة', 'Phase', 'text', 28), C('owner', 'المسؤول', 'Owner'),
      C('start_date', 'البداية', 'Start', 'date'), C('end_date', 'النهاية', 'End', 'date'), C('status', 'الحالة', 'Status', 'status'), C('progress', 'الإنجاز', 'Progress', 'percent'), C('delayed', 'متأخرة', 'Late'), C('cost', 'التكلفة', 'Cost', 'money')], rows: R, totals: sumCols(R, ['cost']) };
  } },
  monthly_revenue: { ar: 'تقرير الإيرادات الشهرية', en: 'Monthly revenue report', module: 'invoices', run(q) {
    const from = q.from || L.addMonths(L.today(), -11).slice(0, 7) + '-01', to = q.to || L.today();
    const months = []; let d = from.slice(0, 7); while (d <= to.slice(0, 7)) { months.push(d); d = L.addMonths(d + '-01', 1).slice(0, 7); }
    const inv = issuedInv().filter((i) => i.issue_date >= from && i.issue_date <= to), pays = validPays().filter((p) => p.paid_at >= from && p.paid_at <= to), ex = rows('expenses').filter((e) => e.spent_at >= from && e.spent_at <= to);
    const R = months.map((m) => { const I = inv.filter((i) => i.issue_date.slice(0, 7) === m); const col = sum(pays.filter((p) => p.paid_at.slice(0, 7) === m), (p) => p.amount); const e = sum(ex.filter((x) => x.spent_at.slice(0, 7) === m), (x) => x.amount);
      return { month: m, net: sum(I, (i) => i.subtotal - i.discount) / 100, vat: sum(I, (i) => i.vat_amount) / 100, total: sum(I, (i) => i.total) / 100, collected: col / 100, expenses: e / 100, cash_net: (col - e) / 100 }; });
    return { columns: [C('month', 'الشهر', 'Month'), C('net', 'الإيراد قبل الضريبة', 'Revenue excl. VAT', 'money'), C('vat', 'الضريبة', 'VAT', 'money'), C('total', 'إجمالي المفوتر', 'Invoiced total', 'money'),
      C('collected', 'المحصل', 'Collected', 'money'), C('expenses', 'المصروفات', 'Expenses', 'money'), C('cash_net', 'صافي التدفق النقدي', 'Net cash flow', 'money')], rows: R, totals: sumCols(R, ['net', 'vat', 'total', 'collected', 'expenses', 'cash_net']) };
  } },
  payments: { ar: 'تقرير المدفوعات', en: 'Payments report', module: 'payments', run(q) {
    const R = rows('payments').filter((p) => inRange(q, p.paid_at) && (!q.client_id || p.client_id === Number(q.client_id)) && (!q.status || p.status === q.status)).sort((a, b) => (a.paid_at < b.paid_at ? 1 : -1))
      .map((p) => out({ ref: p.ref, paid_at: p.paid_at, client: P(p.client_id).name_ar, invoice: get('invoices', p.invoice_id)?.number, method: p.method, reference: p.reference, amount: p.amount, status: p.status }));
    return { columns: [C('ref', 'رقم السند', 'Receipt'), C('paid_at', 'التاريخ', 'Date', 'date'), C('client', 'العميل', 'Client', 'text', 26), C('invoice', 'الفاتورة', 'Invoice'), C('method', 'الطريقة', 'Method', 'method'),
      C('reference', 'المرجع', 'Reference'), C('amount', 'المبلغ', 'Amount', 'money'), C('status', 'الحالة', 'Status', 'status')], rows: R, totals: sumCols(R.filter((r) => r.status === 'valid'), ['amount']) };
  } },
  receivables: { ar: 'تقرير الديون والمستحقات (أعمار الديون)', en: 'Receivables & aging report', module: 'invoices', run(q) {
    const t = L.today();
    const R = L.invoicesAll().filter((i) => L.isOpen(i) && (!q.client_id || i.client_id === Number(q.client_id))).sort((a, b) => (a.due_date < b.due_date ? -1 : 1)).map((i) => {
      const b = (i.total - i.paid_amount) / 100; const d = Math.round((parse(t) - parse(i.due_date)) / 864e5);
      return { ...out({ number: i.number, client: P(i.client_id).name_ar, issue_date: i.issue_date, due_date: i.due_date, total: i.total, paid_amount: i.paid_amount, balance: i.total - i.paid_amount }),
        days_overdue: Math.max(0, d), current: d <= 0 ? b : 0, d1_30: d > 0 && d <= 30 ? b : 0, d31_60: d > 30 && d <= 60 ? b : 0, d61_90: d > 60 && d <= 90 ? b : 0, d90: d > 90 ? b : 0 };
    });
    return { columns: [C('number', 'الفاتورة', 'Invoice'), C('client', 'العميل', 'Client', 'text', 26), C('issue_date', 'الإصدار', 'Issued', 'date'), C('due_date', 'الاستحقاق', 'Due', 'date'), C('total', 'الإجمالي', 'Total', 'money'),
      C('paid_amount', 'المدفوع', 'Paid', 'money'), C('balance', 'المتبقي', 'Balance', 'money'), C('days_overdue', 'أيام التأخير', 'Days late', 'number'), C('current', 'غير مستحق', 'Current', 'money'), C('d1_30', '1-30', '1-30', 'money'),
      C('d31_60', '31-60', '31-60', 'money'), C('d61_90', '61-90', '61-90', 'money'), C('d90', '+90', '90+', 'money')], rows: R, totals: sumCols(R, ['total', 'paid_amount', 'balance', 'current', 'd1_30', 'd31_60', 'd61_90', 'd90']) };
  } },
  services: { ar: 'تقرير الخدمات المستقلة', en: 'Standalone services report', module: 'services', run(q, u) {
    const R = M.list('services', { ...q, limit: 2000 }, u).rows.map((r) => ({ ...r, client: r.client_name_ar, type: stl(r.service_type).ar + ' | ' + stl(r.service_type).en, outstanding: Math.round((r.invoiced - r.collected) * 100) / 100 }));
    return { columns: [C('ref', 'المرجع', 'Ref'), C('type', 'نوع الخدمة', 'Service type', 'text', 30), C('client', 'العميل', 'Client', 'text', 24), C('request_date', 'تاريخ الطلب', 'Requested', 'date'), C('due_date', 'التسليم', 'Due', 'date'),
      C('owner_name', 'المسؤول', 'Owner'), C('status', 'الحالة', 'Status', 'status'), C('price', 'السعر', 'Price', 'money'), C('invoiced', 'المفوتر', 'Invoiced', 'money'), C('collected', 'المحصل', 'Collected', 'money'), C('outstanding', 'المتبقي', 'Outstanding', 'money')],
    rows: R, totals: sumCols(R, ['price', 'invoiced', 'collected', 'outstanding']) };
  } },
  subscriptions: { ar: 'تقرير الاشتراكات المتكررة', en: 'Recurring subscriptions report', module: 'subscriptions', run(q, u) {
    const R = M.list('subscriptions', { ...q, limit: 2000 }, u).rows.map((r) => ({ ...r, client: r.client_name_ar, ...L.subscriptionStats(r.id) }));
    return { columns: [C('ref', 'المرجع', 'Ref'), C('title', 'الاشتراك', 'Subscription', 'text', 26), C('client', 'العميل', 'Client', 'text', 22), C('billing_cycle', 'الدورة', 'Cycle', 'status'), C('amount', 'القيمة/الدورة', 'Amount/cycle', 'money'),
      C('status', 'الحالة', 'Status', 'status'), C('visits_planned', 'زيارات مخططة', 'Visits planned', 'number'), C('visits_done', 'منفذة', 'Done', 'number'), C('visits_remaining', 'متبقية', 'Remaining', 'number'), C('invoiced', 'المفوتر', 'Invoiced', 'money'),
      C('collected', 'المحصل', 'Collected', 'money'), C('outstanding', 'المتبقي', 'Outstanding', 'money'), C('overdue', 'متأخر', 'Overdue', 'money')], rows: R, totals: sumCols(R, ['amount', 'visits_planned', 'visits_done', 'invoiced', 'collected', 'outstanding', 'overdue']) };
  } },
  visits: { ar: 'تقرير الزيارات الميدانية', en: 'Site visits report', module: 'visits', run(q, u) {
    const R = M.list('visits', { ...q, limit: 2000 }, u).rows.map((r) => ({ ...r, client: r.client_name_ar, date: String(r.scheduled_at).replace('T', ' ') }));
    return { columns: [C('ref', 'المرجع', 'Ref'), C('date', 'الموعد', 'Date'), C('client', 'العميل', 'Client', 'text', 24), C('location', 'الموقع', 'Location', 'text', 24), C('visit_kind', 'النوع', 'Kind', 'status'), C('subscription_ref', 'الاشتراك', 'Subscription'),
      C('engineer_name', 'المهندس', 'Engineer'), C('status', 'الحالة', 'Status', 'status'), C('price', 'السعر', 'Price', 'money'), C('invoice_number', 'الفاتورة', 'Invoice')], rows: R, totals: sumCols(R, ['price']) };
  } },
  staff_performance: { ar: 'تقرير أداء الموظفين', en: 'Staff performance report', module: 'users', run(q) {
    const t = L.today();
    const R = where('users', (u) => u.active).map((u) => {
      const tk = where('tasks', (k) => k.assignee_id === u.id && inRange(q, k.due_date || String(k.created_at || '').slice(0, 10)));
      const done = tk.filter((k) => k.status === 'done'); const onTime = done.filter((k) => !k.due_date || String(k.completed_at || '').slice(0, 10) <= k.due_date);
      const rated = tk.filter((k) => k.rating); const r = get('roles', u.role_id) || {};
      return { name: u.name_ar, job_title: u.job_title, role: r.name_ar, assigned: tk.length, done: done.length, on_time: onTime.length, overdue: tk.filter((k) => !['done', 'cancelled'].includes(k.status) && k.due_date && k.due_date < t).length,
        rating: rated.length ? Math.round(sum(rated, (k) => k.rating) / rated.length * 10) / 10 : null, visits_done: where('site_visits', (v) => v.engineer_id === u.id && v.status === 'done').length,
        active_projects: where('projects', (p) => p.manager_id === u.id && !p.deleted_at && ['planning', 'active'].includes(p.status)).length,
        on_time_pct: done.length ? Math.round(onTime.length / done.length * 1000) / 10 : null, completion_pct: tk.length ? Math.round(done.length / tk.length * 1000) / 10 : null };
    }).sort((a, b) => b.done - a.done);
    return { columns: [C('name', 'الموظف', 'Employee', 'text', 24), C('job_title', 'المسمى', 'Title'), C('role', 'الدور', 'Role'), C('assigned', 'مهام مسندة', 'Assigned', 'number'), C('done', 'منجزة', 'Done', 'number'), C('completion_pct', 'نسبة الإنجاز', 'Completion', 'percent'),
      C('on_time_pct', 'في الموعد', 'On time', 'percent'), C('overdue', 'متأخرة', 'Overdue', 'number'), C('rating', 'التقييم /5', 'Rating /5', 'number'), C('visits_done', 'زيارات منفذة', 'Visits done', 'number'), C('active_projects', 'مشاريع نشطة', 'Active projects', 'number')], rows: R };
  } },
  tenders: { ar: 'تقرير المناقصات', en: 'Tenders report', module: 'tenders', run(q, u) {
    const R = M.list('tenders', { ...q, limit: 2000 }, u).rows.map((r) => ({ ...r, client: r.client_name_ar }));
    return { columns: [C('ref', 'المرجع', 'Ref'), C('title', 'المناقصة', 'Tender', 'text', 28), C('client', 'العميل', 'Client'), C('status', 'الحالة', 'Status', 'status'), C('issue_date', 'الإصدار', 'Issued', 'date'), C('closing_date', 'الإغلاق', 'Closing', 'date'),
      C('invited_count', 'مدعوون', 'Invited', 'number'), C('bids_count', 'عروض', 'Bids', 'number'), C('estimated_value', 'التقديري', 'Estimate', 'money'), C('lowest_bid', 'أقل عرض', 'Lowest bid', 'money'), C('awarded_to', 'الترسية على', 'Awarded to')], rows: R };
  } },
  bid_comparison: { ar: 'تقرير مقارنة المقاولين', en: 'Contractor comparison report', module: 'tenders', run(q) {
    if (!q.tender_id) throw new AppError('tender_required');
    const cmp = L.tenderComparison(Number(q.tender_id));
    const R = cmp.bids.map((b) => ({ contractor: b.contractor_name_ar, price: b.price_used, normalized: b.normalized_price, items_total: b.items_total, diff: b.diff_vs_lowest_pct, est: b.diff_vs_estimate_pct, duration_days: b.duration_days,
      fin_score: b.fin_score, tech_score: b.tech_score, combined_score: b.combined_score, excluded_items: b.excluded_items, payment_terms: b.payment_terms, warranties: b.warranties, recommended: b.id === cmp.recommended_bid_id ? '★' : '' }));
    const items = cmp.items.map((r) => { const o = { code: r.item.code, description: r.item.description, unit: r.item.unit, qty: r.item.qty, estimate: r.estimate, min: r.min, max: r.max, spread: r.spread_pct };
      r.cells.forEach((c, i) => { o['b' + i] = c.excluded ? 'مستثنى | Excl.' : c.amount; }); return o; });
    return { title_suffix: `${cmp.tender.ref} — ${cmp.tender.title}`,
      columns: [C('contractor', 'المقاول', 'Contractor', 'text', 26), C('price', 'قيمة العرض', 'Bid price', 'money'), C('items_total', 'مجموع البنود', 'Items total', 'money'), C('normalized', 'السعر بعد تسوية المستثنى', 'Normalised price', 'money'),
        C('diff', 'فرق عن الأقل', 'vs lowest', 'percent'), C('est', 'فرق عن التقديري', 'vs estimate', 'percent'), C('duration_days', 'المدة (يوم)', 'Duration (d)', 'number'), C('fin_score', 'التقييم المالي', 'Financial', 'number'),
        C('tech_score', 'التقييم الفني', 'Technical', 'number'), C('combined_score', 'النهائي', 'Combined', 'number'), C('excluded_items', 'بنود مستثناة', 'Excluded', 'number'), C('payment_terms', 'شروط الدفع', 'Payment terms', 'text', 24),
        C('warranties', 'الضمانات', 'Warranties', 'text', 24), C('recommended', 'التوصية', 'Recommended')], rows: R,
      extra: { name: 'Items', columns: [C('code', 'البند', 'Item'), C('description', 'الوصف', 'Description', 'text', 36), C('unit', 'الوحدة', 'Unit'), C('qty', 'الكمية', 'Qty', 'number'), C('estimate', 'التقديري', 'Estimate', 'money'),
        ...cmp.bids.map((b, i) => C('b' + i, b.contractor_name_ar, b.contractor_name_en || b.contractor_name_ar, 'money')), C('min', 'الأقل', 'Min', 'money'), C('max', 'الأعلى', 'Max', 'money'), C('spread', 'الفارق %', 'Spread %', 'percent')], rows: items } };
  } },
  project_profitability: { ar: 'تقرير ربحية المشاريع', en: 'Project profitability report', module: 'invoices', run(q) {
    const R = where('projects', (p) => !p.deleted_at && (!q.client_id || p.client_id === Number(q.client_id)) && (!q.status || p.status === q.status)).sort((a, b) => String(a.ref).localeCompare(b.ref)).map((p) => {
      const sid = p.converted_from_service_id || -1;
      const invs = issuedInv().filter((i) => (i.entity_type === 'project' && i.entity_id === p.id) || (i.entity_type === 'service' && i.entity_id === sid));
      const revenue = sum(invs, (i) => i.subtotal - i.discount), collected = sum(invs, (i) => i.paid_amount);
      const ex = sum(where('expenses', (e) => (e.entity_type === 'project' && e.entity_id === p.id) || (e.entity_type === 'service' && e.entity_id === sid)), (e) => e.amount);
      const o = out({ ref: p.ref, project: p.name_ar, client: P(p.client_id).name_ar, status: p.status, contract_value: p.contract_value, revenue, collected, expenses: ex, cost: sum(where('phases', (x) => x.project_id === p.id), (x) => x.cost), profit: revenue - ex });
      o.margin = revenue ? Math.round((revenue - ex) / revenue * 1000) / 10 : null; return o;
    });
    return { columns: [C('ref', 'المرجع', 'Ref'), C('project', 'المشروع', 'Project', 'text', 28), C('client', 'العميل', 'Client'), C('status', 'الحالة', 'Status', 'status'), C('contract_value', 'قيمة العقد', 'Contract', 'money'),
      C('revenue', 'الإيراد (بدون ضريبة)', 'Revenue (excl. VAT)', 'money'), C('collected', 'المحصل', 'Collected', 'money'), C('cost', 'التكلفة المخططة', 'Planned cost', 'money'), C('expenses', 'المصروفات الفعلية', 'Actual expenses', 'money'),
      C('profit', 'الربح', 'Profit', 'money'), C('margin', 'هامش الربح', 'Margin', 'percent')], rows: R, totals: sumCols(R, ['contract_value', 'revenue', 'collected', 'cost', 'expenses', 'profit']) };
  } },
  service_profitability: { ar: 'تقرير ربحية الخدمات', en: 'Service profitability report', module: 'invoices', run(q) {
    const mk = (r, et, price) => { const invs = issuedInv().filter((i) => i.entity_type === et && i.entity_id === r.id); const revenue = sum(invs, (i) => i.subtotal - i.discount);
      const ex = sum(where('expenses', (e) => e.entity_type === et && e.entity_id === r.id), (e) => e.amount); const t = stl(r.service_type);
      const o = out({ ref: r.ref, type: `${t.ar} | ${t.en}`, title: r.title, client: P(r.client_id).name_ar, status: r.status, price, revenue, expenses: ex, profit: revenue - ex }); o.margin = revenue ? Math.round((revenue - ex) / revenue * 1000) / 10 : null; return o; };
    const R = [...where('services', (s) => !s.deleted_at && inRange(q, s.request_date) && (!q.client_id || s.client_id === Number(q.client_id)) && (!q.service_type || s.service_type === q.service_type)).map((s) => mk(s, 'service', s.price)),
      ...where('subscriptions', (s) => !q.client_id || s.client_id === Number(q.client_id)).map((s) => mk(s, 'subscription', s.amount))];
    return { columns: [C('ref', 'المرجع', 'Ref'), C('type', 'نوع الخدمة', 'Service type', 'text', 30), C('title', 'العنوان', 'Title', 'text', 24), C('client', 'العميل', 'Client'), C('status', 'الحالة', 'Status', 'status'),
      C('price', 'السعر', 'Price', 'money'), C('revenue', 'الإيراد (بدون ضريبة)', 'Revenue (excl. VAT)', 'money'), C('expenses', 'المصروفات', 'Expenses', 'money'), C('profit', 'الربح', 'Profit', 'money'), C('margin', 'الهامش', 'Margin', 'percent')],
    rows: R, totals: sumCols(R, ['price', 'revenue', 'expenses', 'profit']) };
  } },
};
export function runReport(type, q, user) {
  const r = REPORTS[type]; if (!r) throw new AppError('not_found', 404);
  if (!can(user, 'reports', 'view') || !can(user, r.module, 'view')) throw new AppError('forbidden', 403);
  const res = r.run(q, user);
  return { type, title_ar: r.ar, title_en: r.en, generated_at: new Date().toISOString(), filters: Object.fromEntries(Object.entries(q).filter(([k]) => k !== 'format' && k !== 'lang')), ...res };
}
export const reportList = () => Object.entries(REPORTS).map(([k, v]) => ({ key: k, ar: v.ar, en: v.en, module: v.module }));
