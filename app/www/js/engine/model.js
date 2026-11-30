/* Entity registry — permission-aware CRUD with audit (port of the server edition) */
import { T, get, put, upd, del, rows, where, first, sum, tx, nextRef, out, toFils, AppError, today, nowIso } from './store.js';
import { audit, can, hashPassword, passwordProblem } from './auth.js';
import * as L from './logic.js';
import { notify } from './jobs.js';

const P = (id) => get('parties', id) || {};
const U = (id) => get('users', id) || {};
const nameOf = (o) => o.name_ar || null;
const projInv = (p) => L.invoicesAll().filter((i) => i.status !== 'void' && ((i.entity_type === 'project' && i.entity_id === p.id) || (i.entity_type === 'service' && p.converted_from_service_id && i.entity_id === p.converted_from_service_id)));
const svcInv = (s) => L.invoicesAll().filter((i) => i.status !== 'void' && i.entity_type === 'service' && i.entity_id === s.id);
const t0 = () => today();
const OPEN_P = ['planning', 'active', 'on_hold'];

export const E = {
  parties: {
    table: 'parties', module: 'parties', soft: true, ref: (d) => ({ client: 'CLT', contractor: 'CTR', supplier: 'SUP' }[d.kind] || 'PTY'),
    fields: { kind: 'text', name_ar: 'text', name_en: 'text', company: 'text', contact_person: 'text', email: 'text', phone: 'text', phone2: 'text', address: 'text', city: 'text', trn: 'text', notes: 'text', active: 'bool' },
    required: ['kind', 'name_ar'], immutable: ['kind'], defaults: { active: 1 },
    view: (t) => ({ ...t, projects_count: where('projects', (p) => p.client_id === t.id && !p.deleted_at).length, services_count: where('services', (s) => s.client_id === t.id && !s.deleted_at).length,
      balance: sum(L.invoicesAll().filter((i) => i.client_id === t.id && L.isOpen(i)), (i) => i.total - i.paid_amount) }),
    search: ['ref', 'name_ar', 'name_en', 'company', 'phone', 'email'], filters: ['kind', 'active', 'city'], order: (a, b) => String(a.name_ar).localeCompare(String(b.name_ar), 'ar'),
  },
  communications: {
    table: 'communications', module: 'parties', fields: { party_id: 'int', happened_at: 'datetime', channel: 'text', subject: 'text', notes: 'text' }, required: ['party_id', 'happened_at', 'subject'],
    view: (t) => ({ ...t, user_name: U(t.user_id).name_ar }), filters: ['party_id'], order: (a, b) => (a.happened_at < b.happened_at ? 1 : -1),
    defaults: { channel: 'call' }, beforeCreate: (d, u) => { d.user_id = u.id; },
  },
  projects: {
    table: 'projects', module: 'projects', soft: true, ref: () => 'PRJ',
    fields: { name_ar: 'text', name_en: 'text', client_id: 'int', location: 'text', project_type: 'text', description: 'text', start_date: 'date', end_date: 'date', actual_end_date: 'date', manager_id: 'int', contract_value: 'money', status: 'text' },
    required: ['name_ar', 'client_id'], defaults: { contract_value: 0, status: 'planning' },
    view: (t) => { const inv = projInv(t); return { ...t, progress: L.projectProgress(t.id), client_name_ar: P(t.client_id).name_ar, client_name_en: P(t.client_id).name_en, manager_name: nameOf(U(t.manager_id)),
      phases_count: where('phases', (p) => p.project_id === t.id).length, invoiced: sum(inv, (i) => i.total), collected: sum(inv, (i) => i.paid_amount),
      is_delayed: t.end_date && t.end_date < t0() && OPEN_P.includes(t.status) ? 1 : 0 }; },
    search: ['ref', 'name_ar', 'name_en', 'location', 'client_name_ar'], filters: ['status', 'client_id', 'manager_id', 'project_type'],
    computed: { delayed: (r) => r.is_delayed === 1 }, dateField: 'start_date',
    own: (u) => (r) => r.manager_id === u.id || !!get('project_members', `${r.id}_${u.id}`) || T.tasks.size && where('tasks', (k) => k.entity_type === 'project' && k.entity_id === r.id && k.assignee_id === u.id).length > 0,
    afterSave: (row, input, u, created) => {
      if (Array.isArray(input.member_ids)) {
        for (const m of where('project_members', (x) => x.project_id === row.id)) del('project_members', m.id);
        for (const m of input.member_ids) put('project_members', { id: `${row.id}_${Number(m)}`, project_id: row.id, user_id: Number(m), role: null });
      }
      if (created && input.template_id) L.applyTemplate(row.id, Number(input.template_id), row.start_date);
      if (row.status === 'completed' && !row.actual_end_date) upd('projects', row.id, { actual_end_date: today() });
    },
  },
  phases: {
    table: 'phases', module: 'projects', parent: { field: 'project_id', table: 'projects' },
    fields: { project_id: 'int', seq: 'int', name_ar: 'text', name_en: 'text', start_date: 'date', end_date: 'date', owner_id: 'int', progress: 'num', weight: 'num', cost: 'money', status: 'text', notes: 'text' },
    required: ['project_id', 'name_ar'],
    view: (t) => { const tk = where('tasks', (k) => k.phase_id === t.id); return { ...t, owner_name: nameOf(U(t.owner_id)), tasks_count: tk.length, tasks_done: tk.filter((k) => k.status === 'done').length }; },
    filters: ['project_id', 'status'], order: (a, b) => a.seq - b.seq || a.id - b.id,
    defaults: { progress: 0, weight: 1, cost: 0, status: 'pending' },
    beforeSave: (d, ex) => {
      const s = d.start_date ?? ex?.start_date, e = d.end_date ?? ex?.end_date; if (s && e && e < s) throw new AppError('end_before_start');
      if (d.progress !== undefined) d.progress = Math.max(0, Math.min(100, Number(d.progress) || 0));
      if (d.status === 'done') d.progress = 100; else if (d.progress === 100 && !d.status) d.status = 'done';
      if (!ex && (d.seq === undefined || d.seq === null)) d.seq = Math.max(0, ...where('phases', (p) => p.project_id === d.project_id).map((p) => p.seq)) + 1;
    },
  },
  phase_templates: { table: 'phase_templates', module: 'projects', fields: { name_ar: 'text', name_en: 'text', phases: 'json' }, required: ['name_ar'], view: (t) => ({ ...t, phases: typeof t.phases === 'string' ? t.phases : JSON.stringify(t.phases || []) }), order: (a, b) => a.id - b.id },
  services: {
    table: 'services', module: 'services', soft: true, ref: () => 'SRV',
    fields: { client_id: 'int', service_type: 'text', title: 'text', scope: 'text', location: 'text', request_date: 'date', due_date: 'date', owner_id: 'int', price: 'money', status: 'text', notes: 'text', summary: 'text', conclusion: 'text', report_date: 'date' },
    required: ['client_id', 'service_type'], defaults: { status: 'new', price: 0 }, beforeCreate: (d) => { if (!d.request_date) d.request_date = today(); },
    view: (t) => { const inv = svcInv(t); return { ...t, request_date: t.request_date || (t.created_at || '').slice(0, 10), client_name_ar: P(t.client_id).name_ar, client_name_en: P(t.client_id).name_en, owner_name: nameOf(U(t.owner_id)),
      project_ref: t.converted_project_id ? get('projects', t.converted_project_id)?.ref : null, invoiced: sum(inv, (i) => i.total), collected: sum(inv, (i) => i.paid_amount),
      is_delayed: t.due_date && t.due_date < t0() && ['new', 'in_progress'].includes(t.status) ? 1 : 0 }; },
    search: ['ref', 'title', 'scope', 'client_name_ar', 'client_name_en'], filters: ['status', 'client_id', 'service_type', 'owner_id'], computed: { delayed: (r) => r.is_delayed === 1 }, dateField: 'request_date',
    own: (u) => (r) => r.owner_id === u.id || where('tasks', (k) => k.entity_type === 'service' && k.entity_id === r.id && k.assignee_id === u.id).length > 0,
    beforeSave: (d, ex) => {
      if (ex && ex.status === 'converted' && d.status && d.status !== 'converted') throw new AppError('service_converted');
      if (!ex && !d.request_date) d.request_date = today();
      if (d.status === 'closed' && (!ex || ex.status !== 'closed')) d.closed_at = today();
    },
  },
  subscriptions: {
    table: 'subscriptions', module: 'subscriptions', ref: () => 'SUB',
    fields: { client_id: 'int', project_id: 'int', service_id: 'int', title: 'text', service_type: 'text', location: 'text', billing_cycle: 'text', amount: 'money', visits_per_cycle: 'int', term_type: 'text',
      total_visits: 'int', start_date: 'date', end_date: 'date', due_day: 'int', payment_terms_days: 'int', auto_renew: 'bool', auto_invoice: 'bool', engineer_id: 'int', notes: 'text' },
    required: ['client_id', 'title', 'start_date', 'amount'], immutable: ['client_id', 'start_date', 'billing_cycle'],
    defaults: { service_type: 'site_visits', billing_cycle: 'monthly', visits_per_cycle: 0, term_type: 'open', due_day: 1, payment_terms_days: 7, auto_renew: 0, auto_invoice: 1, status: 'active' },
    view: (t) => { const inv = L.invoicesAll().filter((i) => i.entity_type === 'subscription' && i.entity_id === t.id && L.isOpen(i));
      const nd = where('subscription_periods', (p) => p.subscription_id === t.id && p.due_date >= t0()).map((p) => p.due_date).sort()[0] || null;
      return { ...t, client_name_ar: P(t.client_id).name_ar, client_name_en: P(t.client_id).name_en, engineer_name: nameOf(U(t.engineer_id)),
        visits_done: where('site_visits', (v) => v.subscription_id === t.id && v.status === 'done').length, outstanding: sum(inv, (i) => i.total - i.paid_amount), next_due: nd }; },
    search: ['ref', 'title', 'client_name_ar', 'client_name_en', 'location'], filters: ['status', 'client_id', 'billing_cycle', 'term_type'], dateField: 'start_date',
    own: (u) => (r) => r.engineer_id === u.id,
    beforeSave: (d, ex) => {
      const term = d.term_type ?? ex?.term_type ?? 'open';
      if (term === 'fixed' && !(d.end_date ?? ex?.end_date)) throw new AppError('end_date_required_for_fixed');
      if (term === 'visit_count' && !(d.total_visits ?? ex?.total_visits)) throw new AppError('total_visits_required');
      if (d.due_day !== undefined && d.due_day !== null && (d.due_day < 1 || d.due_day > 31)) throw new AppError('invalid_due_day');
    },
    afterSave: (row, input, u, created) => { if (created && canGenerate()) L.generateSubscriptionPeriods(row.id, u); },
  },
  visits: {
    table: 'site_visits', module: 'visits', ref: () => 'VIS',
    fields: { client_id: 'int', subscription_id: 'int', project_id: 'int', service_id: 'int', visit_kind: 'text', location: 'text', scheduled_at: 'datetime', evaluation_type: 'text', engineer_id: 'int', price: 'money', status: 'text', report: 'text', recommendations: 'text', notes: 'text' },
    required: ['client_id', 'scheduled_at'], defaults: { visit_kind: 'one_time', price: 0, status: 'scheduled' },
    view: (t) => { const i = t.invoice_id ? L.invState(get('invoices', t.invoice_id)) : null;
      return { ...t, client_name_ar: P(t.client_id).name_ar, client_name_en: P(t.client_id).name_en, engineer_name: nameOf(U(t.engineer_id)), subscription_ref: get('subscriptions', t.subscription_id)?.ref || null,
        project_ref: get('projects', t.project_id)?.ref || null, invoice_number: i?.number || null, invoice_status: i?.status || null }; },
    search: ['ref', 'location', 'client_name_ar', 'client_name_en', 'evaluation_type'], filters: ['status', 'client_id', 'engineer_id', 'subscription_id', 'visit_kind', 'project_id'],
    dateField: (r) => String(r.scheduled_at).slice(0, 10), order: (a, b) => (a.scheduled_at < b.scheduled_at ? 1 : -1),
    own: (u) => (r) => r.engineer_id === u.id,
    beforeSave: (d, ex) => {
      if (d.status === 'done' && (!ex || ex.status !== 'done')) d.completed_at = new Date().toISOString();
      if (ex && ex.invoice_id && d.price !== undefined && d.price !== ex.price) throw new AppError('visit_invoiced_price_locked');
    },
    afterSave: (row, input, u, created) => { if (created && row.engineer_id) notify({ user_id: row.engineer_id, module: 'visits', type: 'visit_assigned', title_ar: `زيارة ميدانية جديدة ${row.ref} بتاريخ ${String(row.scheduled_at).slice(0, 10)}`, title_en: `New site visit ${row.ref} on ${String(row.scheduled_at).slice(0, 10)}`, entity_type: 'visit', entity_id: row.id }); },
  },
  tenders: {
    table: 'tenders', module: 'tenders', ref: () => 'TND',
    fields: { title: 'text', client_id: 'int', project_id: 'int', service_id: 'int', issue_date: 'date', closing_date: 'date', scope: 'text', estimated_value: 'money', status: 'text', tech_weight: 'num', recommendation: 'text', officer_id: 'int' },
    required: ['title'], defaults: { status: 'draft', tech_weight: 40, estimated_value: 0 },
    view: (t) => { const bids = where('bids', (b) => b.tender_id === t.id); const pr = get('projects', t.project_id); const aw = get('bids', t.awarded_bid_id);
      const lows = bids.map((b) => b.total_amount).filter((v) => v > 0);
      return { ...t, client_name_ar: P(t.client_id).name_ar || null, client_name_en: P(t.client_id).name_en || null, project_ref: pr?.ref || null, project_name: pr?.name_ar || null, officer_name: nameOf(U(t.officer_id)),
        invited_count: where('tender_invites', (x) => x.tender_id === t.id).length, bids_count: bids.length, lowest_bid: lows.length ? Math.min(...lows) : null, awarded_to: aw ? P(aw.contractor_id).name_ar : null }; },
    search: ['ref', 'title', 'client_name_ar', 'project_name'], filters: ['status', 'client_id', 'project_id'], dateField: 'issue_date',
    beforeSave: (d, ex) => { const s = d.issue_date ?? ex?.issue_date, e = d.closing_date ?? ex?.closing_date; if (s && e && e < s) throw new AppError('closing_before_issue'); if (d.tech_weight !== undefined && d.tech_weight !== null && (d.tech_weight < 0 || d.tech_weight > 100)) throw new AppError('invalid_weight'); },
  },
  review_items: {
    table: 'review_items', module: 'services', parent: { field: 'service_id', table: 'services' },
    fields: { service_id: 'int', seq: 'int', section: 'text', item: 'text', ref_no: 'text', result: 'text', severity: 'text', finding: 'text', recommendation: 'text', status: 'text' },
    required: ['service_id', 'item'], defaults: { result: 'pending', severity: 'medium', status: 'open' },
    filters: ['service_id', 'result', 'status'], order: (a, b) => a.seq - b.seq || a.id - b.id,
    beforeSave: (d, ex) => { if (!ex && (d.seq === undefined || d.seq === null)) d.seq = Math.max(0, ...where('review_items', (i) => i.service_id === d.service_id).map((i) => i.seq)) + 1; },
  },
  tender_items: {
    table: 'tender_items', module: 'tenders', parent: { field: 'tender_id', table: 'tenders' },
    fields: { tender_id: 'int', seq: 'int', code: 'text', section: 'text', description: 'text', unit: 'text', qty: 'num', unit_rate: 'money' }, required: ['tender_id', 'description'],
    filters: ['tender_id'], order: (a, b) => a.seq - b.seq || a.id - b.id, defaults: { qty: 0 },
    beforeSave: (d, ex) => { if (!ex && (d.seq === undefined || d.seq === null)) d.seq = Math.max(0, ...where('tender_items', (i) => i.tender_id === d.tender_id).map((i) => i.seq)) + 1; },
  },
  tender_invites: {
    table: 'tender_invites', module: 'tenders', parent: { field: 'tender_id', table: 'tenders' },
    fields: { tender_id: 'int', contractor_id: 'int', invited_at: 'date', status: 'text' }, required: ['tender_id', 'contractor_id'], defaults: { status: 'invited' },
    view: (t) => ({ ...t, contractor_name_ar: P(t.contractor_id).name_ar, contractor_name_en: P(t.contractor_id).name_en, phone: P(t.contractor_id).phone, email: P(t.contractor_id).email }),
    filters: ['tender_id'], order: (a, b) => a.id - b.id,
    beforeSave: (d, ex) => {
      if (d.contractor_id && !['contractor', 'supplier'].includes(P(d.contractor_id).kind)) throw new AppError('contractor_required');
      if (!ex && first('tender_invites', (x) => x.tender_id === d.tender_id && x.contractor_id === d.contractor_id)) throw new AppError('duplicate_record', 409);
      if (!ex && !d.invited_at) d.invited_at = today();
    },
  },
  bids: {
    table: 'bids', module: 'tenders', parent: { field: 'tender_id', table: 'tenders' },
    fields: { tender_id: 'int', contractor_id: 'int', received_at: 'date', total_amount: 'money', duration_days: 'int', payment_terms: 'text', warranties: 'text', exclusions: 'text', notes: 'text', technical_notes: 'text', tech_score: 'num', recommendation: 'text' },
    required: ['tender_id', 'contractor_id'], defaults: { total_amount: 0 },
    view: (t) => ({ ...t, contractor_name_ar: P(t.contractor_id).name_ar, contractor_name_en: P(t.contractor_id).name_en }), filters: ['tender_id'], order: (a, b) => a.total_amount - b.total_amount,
    beforeSave: (d, ex) => {
      if (d.tech_score !== undefined && d.tech_score !== null && (d.tech_score < 0 || d.tech_score > 100)) throw new AppError('invalid_score');
      if (!ex && first('bids', (b) => b.tender_id === d.tender_id && b.contractor_id === d.contractor_id)) throw new AppError('duplicate_record', 409);
      if (!ex && !d.received_at) d.received_at = today();
    },
    afterSave: (row, input, u, created) => {
      if (!created) return;
      const inv = first('tender_invites', (x) => x.tender_id === row.tender_id && x.contractor_id === row.contractor_id);
      if (inv) upd('tender_invites', inv.id, { status: 'submitted' }); else put('tender_invites', { tender_id: row.tender_id, contractor_id: row.contractor_id, status: 'submitted', invited_at: today() });
      const t = get('tenders', row.tender_id);
      notify({ module: 'tenders', type: 'new_bid', title_ar: `عرض سعر جديد على المناقصة ${t.ref} — ${t.title}`, title_en: `New bid received for tender ${t.ref} — ${t.title}`, entity_type: 'tender', entity_id: row.tender_id, dedupe_key: `bid:${row.id}` });
    },
    beforeDelete: (row) => { for (const b of where('bid_items', (x) => x.bid_id === row.id)) del('bid_items', b.id); },
  },
  contracts: {
    table: 'contracts', module: 'contracts', ref: () => 'CNT',
    fields: { title: 'text', client_id: 'int', entity_type: 'text', entity_id: 'int', value: 'money', signed_date: 'date', start_date: 'date', end_date: 'date', duration_text: 'text', payment_terms: 'text', status: 'text', notes: 'text' },
    required: ['title', 'client_id'], defaults: { value: 0, status: 'draft' },
    view: (t) => { const inv = L.invoicesAll().filter((i) => i.status !== 'void' && (i.contract_id === t.id || (t.entity_type && i.entity_type === t.entity_type && i.entity_id === t.entity_id)));
      return { ...t, client_name_ar: P(t.client_id).name_ar, client_name_en: P(t.client_id).name_en, collected: sum(inv, (i) => i.paid_amount) }; },
    search: ['ref', 'title', 'client_name_ar', 'client_name_en'], filters: ['status', 'client_id', 'entity_type', 'entity_id'], dateField: 'signed_date',
    beforeSave: (d, ex) => {
      const s = d.start_date ?? ex?.start_date, e = d.end_date ?? ex?.end_date; if (s && e && e < s) throw new AppError('end_before_start');
      const et = d.entity_type ?? ex?.entity_type, eid = d.entity_id ?? ex?.entity_id;
      if (et && eid) { const tbl = { project: 'projects', service: 'services', subscription: 'subscriptions' }[et]; const r = tbl && get(tbl, eid);
        if (!r) throw new AppError('linked_record_not_found'); if (r.client_id !== Number(d.client_id ?? ex?.client_id)) throw new AppError('client_mismatch'); }
    },
    afterSave: (row) => { if (row.entity_type === 'project' && row.entity_id) { const p = get('projects', row.entity_id); if (p && !p.contract_value) upd('projects', p.id, { contract_value: row.value }); } },
  },
  payment_schedule: {
    table: 'payment_schedule', module: 'contracts', parent: { field: 'contract_id', table: 'contracts' },
    fields: { contract_id: 'int', seq: 'int', kind: 'text', description: 'text', due_date: 'date', amount: 'money', phase_id: 'int' }, required: ['contract_id', 'description', 'amount'],
    filters: ['contract_id'], order: (a, b) => a.seq - b.seq, defaults: { kind: 'milestone' },
    beforeSave: (d, ex) => { if (ex && ex.invoice_id && d.amount !== undefined && d.amount !== ex.amount) throw new AppError('already_invoiced'); if (!ex && (d.seq === undefined || d.seq === null)) d.seq = Math.max(0, ...where('payment_schedule', (s) => s.contract_id === d.contract_id).map((s) => s.seq)) + 1; },
    beforeDelete: (row) => { if (row.invoice_id) throw new AppError('already_invoiced'); },
  },
  tasks: {
    table: 'tasks', module: 'tasks',
    fields: { title: 'text', description: 'text', entity_type: 'text', entity_id: 'int', phase_id: 'int', assignee_id: 'int', priority: 'text', start_date: 'date', due_date: 'date', status: 'text', rating: 'int' },
    required: ['title'], defaults: { priority: 'normal', status: 'todo' },
    view: (t) => { const ent = t.entity_type && t.entity_id ? L.entityLabel(t.entity_type, t.entity_id) : null;
      return { ...t, assignee_name: nameOf(U(t.assignee_id)), phase_name: get('phases', t.phase_id)?.name_ar || null, entity_label: ent,
        comments_count: where('comments', (c) => c.entity_type === 'task' && c.entity_id === t.id).length, is_overdue: t.due_date && t.due_date < t0() && !['done', 'cancelled'].includes(t.status) ? 1 : 0 }; },
    search: ['title', 'description'], filters: ['status', 'assignee_id', 'priority', 'entity_type', 'entity_id', 'phase_id'],
    computed: { overdue: (r) => r.is_overdue === 1, open: (r) => !['done', 'cancelled'].includes(r.status) }, dateField: 'due_date',
    order: (a, b) => { const w = (s) => (s === 'done' ? 1 : s === 'cancelled' ? 2 : 0); return w(a.status) - w(b.status) || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')) || b.id - a.id; },
    own: (u) => (r) => r.assignee_id === u.id || r.created_by === u.id,
    beforeSave: (d, ex) => {
      if (d.status === 'done' && (!ex || ex.status !== 'done')) d.completed_at = new Date().toISOString();
      if (d.status && d.status !== 'done') d.completed_at = null;
      if (d.rating !== undefined && d.rating !== null && (d.rating < 1 || d.rating > 5)) throw new AppError('invalid_rating');
    },
    afterSave: (row, input, u, created, ex) => {
      if (row.assignee_id && row.assignee_id !== u.id && (created || (ex && ex.assignee_id !== row.assignee_id)))
        notify({ user_id: row.assignee_id, module: 'tasks', type: 'task_assigned', title_ar: `مهمة جديدة مسندة إليك: ${row.title}`, title_en: `New task assigned to you: ${row.title}`, entity_type: 'task', entity_id: row.id });
    },
  },
  expenses: {
    table: 'expenses', module: 'expenses', ref: () => 'EXP',
    fields: { spent_at: 'date', category: 'text', description: 'text', amount: 'money', vat_amount: 'money', entity_type: 'text', entity_id: 'int', supplier_id: 'int', method: 'text', reference: 'text', notes: 'text' },
    required: ['spent_at', 'description', 'amount'], defaults: { category: 'other', vat_amount: 0 },
    view: (t) => ({ ...t, supplier_name: P(t.supplier_id).name_ar || null, entity_ref: t.entity_type && t.entity_id ? get({ project: 'projects', service: 'services', subscription: 'subscriptions' }[t.entity_type], t.entity_id)?.ref || null : null }),
    search: ['ref', 'description', 'reference'], filters: ['category', 'entity_type', 'entity_id', 'supplier_id'], dateField: 'spent_at', order: (a, b) => (a.spent_at < b.spent_at ? 1 : -1),
  },
  users: {
    table: 'users', module: 'users',
    fields: { name_ar: 'text', name_en: 'text', email: 'text', phone: 'text', job_title: 'text', role_id: 'int', active: 'bool' }, required: ['name_ar', 'role_id'], defaults: { active: 1 },
    view: (t) => { const r = get('roles', t.role_id) || {}; const { password_hash, ...s } = t;
      return { ...s, role_code: r.code, role_ar: r.name_ar, role_en: r.name_en, open_tasks: where('tasks', (k) => k.assignee_id === t.id && !['done', 'cancelled'].includes(k.status)).length }; },
    search: ['name_ar', 'name_en', 'email', 'job_title'], filters: ['role_id', 'active'], order: (a, b) => String(a.name_ar).localeCompare(String(b.name_ar), 'ar'),
    asyncPrep: async (input) => { if (input.password) { const prob = passwordProblem(input.password); if (prob) throw new AppError(prob); input.__hash = await hashPassword(input.password); } },
    beforeSave: (d, ex, u, input) => {
      if (d.email) { d.email = d.email.toLowerCase(); if (first('users', (x) => x.email === d.email && (!ex || x.id !== ex.id))) throw new AppError('duplicate_record', 409); }
      if (!ex) { d.password_hash = input.__hash || null; d.must_change_password = 0; }
      else if (input.__hash) { d.password_hash = input.__hash; }
      if (ex && ex.id === u.id && d.active === 0) throw new AppError('cannot_deactivate_self');
      const role = d.role_id && get('roles', d.role_id);
      if (role && role.code === 'super_admin' && u.role_code !== 'super_admin') throw new AppError('forbidden', 403);
    },
    beforeDelete: () => { throw new AppError('deactivate_instead'); },
  },
  roles: {
    table: 'roles', module: 'settings', fields: { code: 'text', name_ar: 'text', name_en: 'text', permissions: 'json' }, required: ['code', 'name_ar'], immutable: ['code'],
    view: (t) => ({ ...t, permissions: typeof t.permissions === 'string' ? t.permissions : JSON.stringify(t.permissions || {}), users_count: where('users', (u) => u.role_id === t.id).length }), order: (a, b) => a.id - b.id,
    beforeSave: (d, ex) => { if (ex && ex.code === 'super_admin' && d.permissions !== undefined) throw new AppError('super_admin_fixed'); },
    beforeDelete: (row) => { if (row.is_system) throw new AppError('system_role'); },
  },
};

/* generation of subscription dues runs only where the whole company's data is live (the Claude link / sync agent / server) */
let generator = false;
export const setGenerator = (v) => { generator = v; };
export const canGenerate = () => generator;

function coerce(type, v) {
  if (v === undefined) return undefined;
  if (v === '' || v === null) return null;
  switch (type) {
    case 'int': { const n = parseInt(v, 10); if (Number.isNaN(n)) throw new AppError('invalid_number'); return n; }
    case 'num': { const n = Number(v); if (Number.isNaN(n)) throw new AppError('invalid_number'); return n; }
    case 'money': { const n = Number(v); if (Number.isNaN(n)) throw new AppError('invalid_amount'); return Math.round(n * 100); }
    case 'bool': return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
    case 'date': if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v).slice(0, 10))) throw new AppError('invalid_date'); return String(v).slice(0, 10);
    case 'datetime': if (!/^\d{4}-\d{2}-\d{2}/.test(String(v))) throw new AppError('invalid_date'); return String(v).slice(0, 16);
    case 'json': return typeof v === 'string' ? v : JSON.stringify(v);
    default: return String(v).trim().slice(0, 20000);
  }
}
const viewOf = (cfg, r) => (cfg.view ? cfg.view(r) : { ...r });
function ownFilter(cfg, user, action) { const p = can(user, cfg.module, action); if (!p) throw new AppError('forbidden', 403); return p === 'own' && cfg.own ? cfg.own(user) : null; }

export function list(name, q, user) {
  const cfg = E[name]; if (!cfg) throw new AppError('not_found', 404);
  const own = ownFilter(cfg, user, 'view');
  let R = rows(cfg.table);
  if (cfg.soft && q.deleted !== '1') R = R.filter((r) => !r.deleted_at);
  if (own) R = R.filter(own);
  R = R.map((r) => viewOf(cfg, r));
  if (q.q && cfg.search) { const s = String(q.q).toLowerCase(); R = R.filter((r) => cfg.search.some((k) => String(r[k] ?? '').toLowerCase().includes(s))); }
  for (const k of cfg.filters || []) { if (q[k] === undefined || q[k] === '') continue; const vals = String(q[k]).split(','); R = R.filter((r) => vals.includes(String(r[k] ?? ''))); }
  for (const [k, fn] of Object.entries(cfg.computed || {})) if (q[k] === '1' || q[k] === 1) R = R.filter(fn);
  const df = cfg.dateField ? (typeof cfg.dateField === 'function' ? cfg.dateField : (r) => r[cfg.dateField]) : null;
  if (df && q.from) R = R.filter((r) => (df(r) || '') >= q.from);
  if (df && q.to) R = R.filter((r) => (df(r) || '') && df(r) <= q.to);
  R.sort(cfg.order || ((a, b) => b.id - a.id));
  const limit = Math.min(Number(q.limit) || 100, 2000), offset = Math.max(0, Number(q.offset) || 0);
  return { rows: R.slice(offset, offset + limit).map(out), total: R.length };
}
export function getOne(name, id, user) {
  const cfg = E[name]; if (!cfg) throw new AppError('not_found', 404);
  const own = ownFilter(cfg, user, 'view');
  const r = get(cfg.table, Number(id)); if (!r || (own && !own(r))) throw new AppError('not_found', 404);
  return out(viewOf(cfg, r));
}
const STAMP = ['parties', 'projects', 'services', 'subscriptions', 'visits', 'tenders', 'contracts', 'tasks', 'expenses'];
export async function create(name, input, user) {
  const cfg = E[name]; if (!cfg) throw new AppError('not_found', 404);
  if (!can(user, cfg.module, 'create')) throw new AppError('forbidden', 403);
  if (cfg.asyncPrep) await cfg.asyncPrep(input);
  return tx(() => {
    const d = { ...(cfg.defaults || {}) };
    for (const [k, type] of Object.entries(cfg.fields)) if (input[k] !== undefined) { const v = coerce(type, input[k]); if (v !== null || !(k in (cfg.defaults || {}))) d[k] = v; }
    for (const r of cfg.required || []) if (d[r] === undefined || d[r] === null || d[r] === '') throw new AppError('required_field', 400, { field: r });
    if (cfg.parent && !get(cfg.parent.table, d[cfg.parent.field])) throw new AppError('parent_not_found');
    for (const k of ['client_id', 'contractor_id', 'party_id', 'supplier_id']) if (d[k] && !get('parties', d[k])) throw new AppError('record_in_use_or_invalid_link', 409);
    if (cfg.beforeCreate) cfg.beforeCreate(d, user, input);
    if (cfg.beforeSave) cfg.beforeSave(d, null, user, input);
    if (cfg.ref) d.ref = nextRef(cfg.ref(d), d.start_date || d.request_date || d.issue_date || d.spent_at || d.scheduled_at || undefined);
    if (STAMP.includes(name)) d.created_by = user.id;
    d.created_at = nowIso();
    const row = put(cfg.table, d);
    if (cfg.afterSave) cfg.afterSave(row, input, user, true, null);
    audit(user, 'create', name, row.id, null, row, row.ref);
    return out(viewOf(cfg, get(cfg.table, row.id)));
  });
}
export async function update(name, id, input, user) {
  const cfg = E[name]; if (!cfg) throw new AppError('not_found', 404);
  const own = ownFilter(cfg, user, 'edit');
  if (cfg.asyncPrep) await cfg.asyncPrep(input);
  return tx(() => {
    const ex = get(cfg.table, Number(id)); if (!ex || (cfg.soft && ex.deleted_at)) throw new AppError('not_found', 404);
    if (own && !own(ex)) throw new AppError('forbidden', 403);
    const d = {};
    for (const [k, type] of Object.entries(cfg.fields)) { if (input[k] === undefined || (cfg.immutable || []).includes(k)) continue; d[k] = coerce(type, input[k]); }
    for (const r of cfg.required || []) if (r in d && (d[r] === null || d[r] === '')) throw new AppError('required_field', 400, { field: r });
    if (cfg.beforeSave) cfg.beforeSave(d, ex, user, input);
    const row = upd(cfg.table, ex.id, { ...d, updated_at: nowIso() });
    if (cfg.afterSave) cfg.afterSave(row, input, user, false, ex);
    audit(user, 'update', name, ex.id, ex, row, row.ref || ex.ref);
    return out(viewOf(cfg, get(cfg.table, ex.id)));
  });
}
export function remove(name, id, user) {
  const cfg = E[name]; if (!cfg) throw new AppError('not_found', 404);
  if (!can(user, cfg.module, 'delete')) throw new AppError('forbidden', 403);
  return tx(() => {
    const ex = get(cfg.table, Number(id)); if (!ex) throw new AppError('not_found', 404);
    if (cfg.beforeDelete) cfg.beforeDelete(ex, user);
    if (!cfg.soft) guardRefs(cfg.table, ex.id);
    if (cfg.soft) upd(cfg.table, ex.id, { deleted_at: nowIso() }); else del(cfg.table, ex.id);
    audit(user, cfg.soft ? 'archive' : 'delete', name, ex.id, ex, null, ex.ref);
    return { ok: true };
  });
}
/* RESTRICT: records referenced by financial rows can't be hard-deleted */
function guardRefs(table, id) {
  const refs = { subscriptions: [['subscription_periods', 'subscription_id'], ['invoices', 'entity_id', 'subscription']], contracts: [['invoices', 'contract_id'], ['payment_schedule', 'contract_id']],
    site_visits: [['invoices', 'entity_id', 'visit']], payment_schedule: [], tender_items: [['bid_items', 'item_id']] }[table] || [];
  for (const [t, f, et] of refs) if (first(t, (r) => r[f] === id && (!et || r.entity_type === et))) throw new AppError('record_in_use_or_invalid_link', 409);
  if (table === 'phases') for (const k of where('tasks', (x) => x.phase_id === id)) upd('tasks', k.id, { phase_id: null });
}
export function restore(name, id, user) {
  const cfg = E[name]; if (!cfg || !cfg.soft) throw new AppError('not_found', 404);
  if (!can(user, cfg.module, 'delete')) throw new AppError('forbidden', 403);
  return tx(() => { upd(cfg.table, Number(id), { deleted_at: null }); audit(user, 'restore', name, Number(id)); return out(viewOf(cfg, get(cfg.table, Number(id)))); });
}
