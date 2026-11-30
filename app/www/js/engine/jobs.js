/* Notifications (kept on each device) + alert engine */
import { T, put, rows, where, first, getSetting, nowIso, get, tx } from './store.js';
import * as L from './logic.js';

export function notify(n) {
  if (n.dedupe_key && first('notifications', (x) => x.dedupe_key === n.dedupe_key)) return;
  put('notifications', { user_id: n.user_id || null, module: n.module || null, type: n.type, severity: n.severity || 'info', title_ar: n.title_ar, title_en: n.title_en,
    entity_type: n.entity_type || null, entity_id: n.entity_id || null, dedupe_key: n.dedupe_key || null, read_at: null, created_at: nowIso() });
}

export function runAlerts() {
  const a = getSetting('alerts', {}); const t = L.today(); const soon = (d) => L.addDays(t, Number(d ?? 3));
  const P = (id) => get('parties', id) || {};
  tx(() => {
    for (const i of L.invoicesAll().filter(L.isOpen)) {
      const bal = ((i.total - i.paid_amount) / 100).toFixed(2); const c = P(i.client_id);
      if (i.due_date >= t && i.due_date <= soon(a.payment_due_days)) notify({ module: 'invoices', type: 'payment_due_soon', severity: 'warning', title_ar: `استحقاق دفعة قريب: الفاتورة ${i.number} (${c.name_ar}) بتاريخ ${i.due_date} — ${bal} درهم`, title_en: `Payment due soon: invoice ${i.number} (${c.name_en || c.name_ar}) on ${i.due_date} — AED ${bal}`, entity_type: 'invoice', entity_id: i.id, dedupe_key: `due:${i.id}:${i.due_date}` });
      if (i.due_date < t) notify({ module: 'invoices', type: 'payment_overdue', severity: 'danger', title_ar: `دفعة متأخرة: الفاتورة ${i.number} (${c.name_ar}) استحقت ${i.due_date} — متبقي ${bal} درهم`, title_en: `Overdue payment: invoice ${i.number} (${c.name_en || c.name_ar}) was due ${i.due_date} — AED ${bal} outstanding`, entity_type: 'invoice', entity_id: i.id, dedupe_key: `overdue:${i.id}:${i.due_date}` });
    }
    for (const v of where('site_visits', (v) => v.status === 'scheduled' && v.scheduled_at.slice(0, 10) >= t && v.scheduled_at.slice(0, 10) <= soon(a.visit_days ?? 1)))
      notify({ user_id: v.engineer_id, module: 'visits', type: 'visit_upcoming', title_ar: `زيارة ميدانية ${v.ref} — ${P(v.client_id).name_ar} — ${v.scheduled_at.replace('T', ' ')}`, title_en: `Site visit ${v.ref} — ${v.scheduled_at.replace('T', ' ')}`, entity_type: 'visit', entity_id: v.id, dedupe_key: `visit:${v.id}:${v.scheduled_at}` });
    for (const c of where('contracts', (c) => c.status === 'active' && c.end_date && c.end_date >= t && c.end_date <= soon(a.contract_end_days ?? 30)))
      notify({ module: 'contracts', type: 'contract_ending', severity: 'warning', title_ar: `العقد ${c.ref} — ${c.title} ينتهي في ${c.end_date}`, title_en: `Contract ${c.ref} — ${c.title} ends on ${c.end_date}`, entity_type: 'contract', entity_id: c.id, dedupe_key: `cend:${c.id}:${c.end_date}` });
    for (const s of where('subscriptions', (s) => s.status === 'active' && s.term_type === 'fixed' && s.end_date && s.end_date >= t && s.end_date <= soon(a.subscription_end_days ?? 30)))
      notify({ module: 'subscriptions', type: 'subscription_ending', severity: 'warning', title_ar: `الاشتراك ${s.ref} — ${s.title} ينتهي في ${s.end_date}`, title_en: `Subscription ${s.ref} — ${s.title} ends on ${s.end_date}`, entity_type: 'subscription', entity_id: s.id, dedupe_key: `send:${s.id}:${s.end_date}` });
    for (const ph of where('phases', (ph) => ph.status !== 'done' && ph.end_date && ph.end_date >= t && ph.end_date <= soon(a.phase_due_days))) {
      const p = get('projects', ph.project_id); if (!p || p.deleted_at) continue;
      notify({ user_id: ph.owner_id, module: 'projects', type: 'phase_due', title_ar: `موعد تسليم مرحلة «${ph.name_ar}» في المشروع ${p.ref}: ${ph.end_date}`, title_en: `Phase "${ph.name_en || ph.name_ar}" of ${p.ref} is due ${ph.end_date}`, entity_type: 'project', entity_id: p.id, dedupe_key: `phase:${ph.id}:${ph.end_date}` });
    }
    for (const p of where('projects', (p) => !p.deleted_at && ['planning', 'active', 'on_hold'].includes(p.status) && p.end_date && p.end_date < t))
      notify({ module: 'projects', type: 'project_delayed', severity: 'danger', title_ar: `المشروع ${p.ref} — ${p.name_ar} متأخر عن موعد الانتهاء (${p.end_date})`, title_en: `Project ${p.ref} — ${p.name_en || p.name_ar} is past its end date (${p.end_date})`, entity_type: 'project', entity_id: p.id, dedupe_key: `pdelay:${p.id}:${p.end_date}` });
    for (const x of where('tenders', (x) => ['sent', 'awaiting', 'preparing'].includes(x.status) && x.closing_date && x.closing_date >= t && x.closing_date <= soon(a.tender_close_days)))
      notify({ module: 'tenders', type: 'tender_closing', severity: 'warning', title_ar: `اقتراب إغلاق المناقصة ${x.ref} — ${x.title} (${x.closing_date})`, title_en: `Tender ${x.ref} — ${x.title} closes ${x.closing_date}`, entity_type: 'tender', entity_id: x.id, dedupe_key: `tclose:${x.id}:${x.closing_date}` });
    for (const k of where('tasks', (k) => !['done', 'cancelled'].includes(k.status) && k.due_date && k.due_date < t))
      notify({ user_id: k.assignee_id, module: 'tasks', type: 'task_overdue', severity: 'warning', title_ar: `مهمة متأخرة: ${k.title} (${k.due_date})`, title_en: `Overdue task: ${k.title} (${k.due_date})`, entity_type: 'task', entity_id: k.id, dedupe_key: `tover:${k.id}:${k.due_date}` });
  });
}
