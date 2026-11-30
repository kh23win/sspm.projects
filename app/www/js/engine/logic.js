/* Business rules — port of the server edition, running on the device.
   Derived values (invoice paid/status, project progress) are computed from
   source rows on read, so changes made on several devices never conflict. */
import { T, get, put, upd, del, rows, where, first, sum, tx, nextRef, getSetting, out, toFils, AppError, today, addDays, addMonths, parse, fmt, daysInMonth, nowIso, memoize, nid, detId } from './store.js';
import { audit } from './auth.js';

export { today, addDays, addMonths };

/* =================== derived invoice state =================== */
const payIndex = () => memoize('payIndex', () => {
  const m = new Map();
  for (const p of T.payments.values()) if (p.status === 'valid') m.set(p.invoice_id, (m.get(p.invoice_id) || 0) + p.amount);
  return m;
});
export function invState(i) {
  if (!i) return i;
  const paid = payIndex().get(i.id) || 0;
  let status = i.status;
  if (!['draft', 'void'].includes(status)) status = paid <= 0 ? 'issued' : paid >= i.total ? 'paid' : 'partially_paid';
  return { ...i, paid_amount: paid, status };
}
export const invoicesAll = () => memoize('invAll', () => rows('invoices').map(invState));
export const isOpen = (i) => i.status === 'issued' || i.status === 'partially_paid';

export function vatRate() { const f = getSetting('finance', {}); return f.vat_enabled === false ? 0 : Number(f.vat_rate ?? 5); }
function computeTotals(lines, discountFils, rate) {
  const subtotal = lines.reduce((s, l) => s + l.line_total, 0);
  const discount = Math.min(Math.max(0, discountFils || 0), subtotal);
  const vat_amount = Math.round((subtotal - discount) * (Number(rate) || 0) / 100);
  return { subtotal, discount, vat_amount, total: subtotal - discount + vat_amount };
}
function normLines(lines) {
  if (!Array.isArray(lines) || !lines.length) throw new AppError('invoice_needs_lines');
  return lines.map((l, i) => {
    const qty = Number(l.qty ?? 1); const unit = toFils(l.unit_price ?? 0);
    if (!String(l.description || '').trim()) throw new AppError('line_description_required');
    if (!(qty > 0) || unit < 0) throw new AppError('invalid_line_values');
    return { seq: i + 1, description: String(l.description).trim(), qty, unit_price: unit, line_total: Math.round(qty * unit) };
  });
}
const linesOf = (id) => where('invoice_lines', (l) => l.invoice_id === id).sort((a, b) => a.seq - b.seq);
function writeLines(invoiceId, lines, det) { for (const l of linesOf(invoiceId)) del('invoice_lines', l.id); for (const l of lines) put('invoice_lines', { ...l, id: det ? detId(invoiceId + ':' + l.seq) : undefined, invoice_id: invoiceId }); }

export function entityLabel(type, id) {
  if (!type || !id) return null;
  const tbl = { project: 'projects', service: 'services', subscription: 'subscriptions', visit: 'site_visits', tender: 'tenders' }[type]; if (!tbl) return null;
  const r = get(tbl, id); if (!r) return null;
  const label = { project: r.name_ar, service: r.title || r.service_type, subscription: r.title, visit: r.location, tender: r.title }[type];
  return `${r.ref} — ${label || ''}`;
}

export function getInvoice(id) {
  const raw = get('invoices', id); if (!raw) throw new AppError('not_found', 404);
  const i = invState(raw); const c = get('parties', i.client_id) || {};
  const inv = { ...i, client_name_ar: c.name_ar, client_name_en: c.name_en, client_ref: c.ref, client_trn: c.trn, client_address: c.address, client_phone: c.phone, client_email: c.email, client_company: c.company };
  inv.lines = linesOf(i.id).map(out);
  inv.payments = where('payments', (p) => p.invoice_id === i.id).sort((a, b) => (a.paid_at < b.paid_at ? -1 : 1)).map(out);
  inv.balance = inv.status === 'void' ? 0 : inv.total - inv.paid_amount;
  inv.is_overdue = isOpen(inv) && inv.due_date < today() ? 1 : 0;
  inv.entity_label = entityLabel(inv.entity_type, inv.entity_id);
  return out(inv);
}

function assertEntity(clientId, type, id) {
  const c = get('parties', clientId); if (!c || c.kind !== 'client') throw new AppError('client_required');
  if (type === 'other' || !id) { if (type !== 'other') throw new AppError('invoice_needs_project_or_service'); return; }
  const tbl = { project: 'projects', service: 'services', subscription: 'subscriptions', visit: 'site_visits', tender: 'tenders' }[type];
  if (!tbl) throw new AppError('invalid_entity_type');
  const r = get(tbl, id); if (!r) throw new AppError('linked_record_not_found');
  if (r.client_id && r.client_id !== Number(clientId)) throw new AppError('client_mismatch');
}

export function createInvoice(data, user) {
  return tx(() => {
    const lines = normLines(data.lines);
    const rate = data.vat_rate === undefined || data.vat_rate === null || data.vat_rate === '' ? vatRate() : Number(data.vat_rate);
    const t = computeTotals(lines, toFils(data.discount), rate);
    assertEntity(Number(data.client_id), data.entity_type, data.entity_id ? Number(data.entity_id) : null);
    const issue = data.issue_date || today();
    const due = data.due_date || addDays(issue, Number(getSetting('finance', {}).payment_terms_days || 30));
    if (due < issue) throw new AppError('due_before_issue');
    const inv = put('invoices', { id: data.id || undefined, number: 'DRAFT-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), client_id: Number(data.client_id), entity_type: data.entity_type,
      entity_id: data.entity_id ? Number(data.entity_id) : null, contract_id: data.contract_id ? Number(data.contract_id) : null, schedule_id: data.schedule_id ? Number(data.schedule_id) : null,
      issue_date: issue, due_date: due, currency: 'AED', ...t, vat_rate: rate, paid_amount: 0, status: 'draft', notes: data.notes || null, created_by: user ? user.id : null, created_at: nowIso() });
    writeLines(inv.id, lines, !!data.id);
    if (data.schedule_id) upd('payment_schedule', Number(data.schedule_id), { invoice_id: inv.id });
    if (data.issue) issueInvoice(inv.id, user, true);
    const res = getInvoice(inv.id); audit(user, 'create', 'invoice', inv.id, null, res, res.number); return res;
  });
}
export function updateInvoice(id, data, user) {
  return tx(() => {
    const before = getInvoice(id);
    if (before.status === 'void') throw new AppError('invoice_void');
    const hasPayments = before.payments.some((p) => p.status === 'valid');
    if (before.status !== 'draft' && hasPayments && (data.lines || data.discount !== undefined || data.vat_rate !== undefined)) throw new AppError('invoice_has_payments_void_first');
    const lines = data.lines ? normLines(data.lines) : linesOf(id);
    const rate = data.vat_rate !== undefined && data.vat_rate !== '' ? Number(data.vat_rate) : before.vat_rate;
    const disc = data.discount !== undefined ? toFils(data.discount) : Math.round(before.discount * 100);
    const t = computeTotals(lines, disc, rate);
    if (t.total < Math.round(before.paid_amount * 100)) throw new AppError('total_below_paid');
    const issue = data.issue_date || before.issue_date, due = data.due_date || before.due_date;
    if (due < issue) throw new AppError('due_before_issue');
    upd('invoices', id, { issue_date: issue, due_date: due, ...t, vat_rate: rate, notes: data.notes !== undefined ? data.notes : before.notes, updated_at: nowIso() });
    if (data.lines) writeLines(id, lines);
    const after = getInvoice(id); audit(user, 'update', 'invoice', id, before, after, after.number); return after;
  });
}
export function issueInvoice(id, user, silent) {
  return tx(() => {
    const inv = get('invoices', id); if (!inv) throw new AppError('not_found', 404);
    if (inv.status !== 'draft') throw new AppError('invoice_not_draft');
    if (inv.total <= 0) throw new AppError('invoice_total_zero');
    const number = nextRef('INV', inv.issue_date);
    upd('invoices', id, { number, status: 'issued', updated_at: nowIso() });
    if (!silent) audit(user, 'issue', 'invoice', id, inv, { ...inv, number, status: 'issued' }, number);
    return getInvoice(id);
  });
}
export function voidInvoice(id, reason, user) {
  return tx(() => {
    const inv = getInvoice(id);
    if (inv.status === 'void') throw new AppError('invoice_void');
    if (inv.payments.some((p) => p.status === 'valid')) throw new AppError('invoice_has_payments_void_first');
    if (!String(reason || '').trim()) throw new AppError('reason_required');
    upd('invoices', id, { status: 'void', void_reason: reason, updated_at: nowIso() });
    for (const s of where('payment_schedule', (x) => x.invoice_id === id)) upd('payment_schedule', s.id, { invoice_id: null });
    for (const s of where('subscription_periods', (x) => x.invoice_id === id)) upd('subscription_periods', s.id, { invoice_id: null });
    for (const s of where('site_visits', (x) => x.invoice_id === id)) upd('site_visits', s.id, { invoice_id: null });
    const after = getInvoice(id); audit(user, 'void', 'invoice', id, inv, after, inv.number); return after;
  });
}

/* =================== payments =================== */
export function recordPayment(data, user) {
  return tx(() => {
    if (data.idempotency_key) {
      const dup = first('payments', (p) => p.idempotency_key === String(data.idempotency_key));
      if (dup) return { duplicate: true, payment: out(dup), invoice: getInvoice(dup.invoice_id) };
    }
    const raw = get('invoices', Number(data.invoice_id)); if (!raw) throw new AppError('invoice_required');
    const inv = invState(raw);
    if (inv.status === 'draft') throw new AppError('invoice_not_issued');
    if (inv.status === 'void') throw new AppError('invoice_void');
    if (data.client_id && Number(data.client_id) !== inv.client_id) throw new AppError('client_mismatch');
    const amount = toFils(data.amount);
    if (!(amount > 0)) throw new AppError('amount_positive');
    const balance = inv.total - inv.paid_amount;
    if (amount > balance) throw new AppError('amount_exceeds_balance', 400, { balance: balance / 100 });
    const method = data.method || 'bank_transfer';
    const reference = String(data.reference || '').trim() || null;
    if (reference && first('payments', (p) => p.method === method && p.reference === reference && p.status === 'valid')) throw new AppError('duplicate_payment_reference');
    const paidAt = data.paid_at || today();
    if (paidAt > today()) throw new AppError('payment_date_in_future');
    const p = put('payments', { ref: nextRef('RCPT', paidAt), invoice_id: inv.id, client_id: inv.client_id, amount, paid_at: paidAt, method, reference, notes: data.notes || null,
      proof_document_id: data.proof_document_id || null, idempotency_key: data.idempotency_key || null, status: 'valid', created_by: user ? user.id : null, created_at: nowIso() });
    audit(user, 'create', 'payment', p.id, null, p, p.ref);
    return { payment: out(p), invoice: getInvoice(inv.id) };
  });
}
export function updatePayment(id, data, user) {
  return tx(() => {
    const before = get('payments', id); if (!before) throw new AppError('not_found', 404);
    if (before.status === 'void') throw new AppError('payment_void');
    if (data.amount !== undefined && toFils(data.amount) !== before.amount) throw new AppError('amount_change_requires_void');
    const method = data.method || before.method;
    const reference = data.reference !== undefined ? (String(data.reference).trim() || null) : before.reference;
    if (reference && first('payments', (p) => p.method === method && p.reference === reference && p.status === 'valid' && p.id !== id)) throw new AppError('duplicate_payment_reference');
    const after = upd('payments', id, { paid_at: data.paid_at || before.paid_at, method, reference, notes: data.notes !== undefined ? data.notes : before.notes,
      proof_document_id: data.proof_document_id !== undefined ? data.proof_document_id : before.proof_document_id });
    audit(user, 'update', 'payment', id, before, after, before.ref); return out(after);
  });
}
export function voidPayment(id, reason, user) {
  return tx(() => {
    const p = get('payments', id); if (!p) throw new AppError('not_found', 404);
    if (p.status === 'void') throw new AppError('payment_void');
    if (!String(reason || '').trim()) throw new AppError('reason_required');
    const after = upd('payments', id, { status: 'void', void_reason: reason, voided_at: nowIso(), voided_by: user ? user.id : null });
    audit(user, 'void', 'payment', id, p, after, p.ref);
    return { payment: out(after), invoice: getInvoice(p.invoice_id) };
  });
}

/* =================== contracts & schedules =================== */
export function generateSchedule(contractId, spec, user) {
  return tx(() => {
    const c = get('contracts', contractId); if (!c) throw new AppError('not_found', 404);
    const existing = where('payment_schedule', (s) => s.contract_id === contractId);
    if (existing.some((s) => s.invoice_id)) throw new AppError('schedule_has_invoices');
    for (const s of existing) del('payment_schedule', s.id);
    const items = Array.isArray(spec.items) ? spec.items : []; if (!items.length) throw new AppError('schedule_items_required');
    let allocated = 0;
    items.forEach((it, i) => {
      let amt = it.percent !== undefined && it.percent !== '' && it.percent !== null ? Math.round(c.value * Number(it.percent) / 100) : toFils(it.amount);
      if (i === items.length - 1 && spec.balance_last && it.percent !== undefined) amt = c.value - allocated;
      allocated += amt;
      put('payment_schedule', { contract_id: contractId, seq: i + 1, kind: it.kind || 'milestone', description: it.description || `Payment ${i + 1}`, due_date: it.due_date || null, amount: amt, phase_id: it.phase_id || null, invoice_id: null, created_at: nowIso() });
    });
    audit(user, 'generate_schedule', 'contract', contractId, null, { items: items.length }, c.ref);
    return contractSummary(contractId);
  });
}
export function contractSummary(contractId) {
  const k = get('contracts', contractId); if (!k) throw new AppError('not_found', 404);
  const p = get('parties', k.client_id) || {}; const c = { ...k, client_name_ar: p.name_ar, client_name_en: p.name_en };
  const t = today();
  const sched = where('payment_schedule', (s) => s.contract_id === contractId).sort((a, b) => a.seq - b.seq).map((s) => {
    const i = s.invoice_id ? invState(get('invoices', s.invoice_id)) : null;
    const due = (i && i.due_date) || s.due_date; let state = 'planned';
    if (i) state = i.status === 'paid' ? 'paid' : i.status === 'partially_paid' ? 'partial' : 'invoiced';
    if (state !== 'paid' && due && due < t) state = 'overdue'; else if (state === 'planned' && due && due <= addDays(t, 7)) state = 'due';
    return out({ ...s, invoice_number: i && i.number, invoice_status: i && i.status, invoice_total: i && i.total, invoice_paid: i && i.paid_amount, invoice_due: i && i.due_date, state });
  });
  const invs = invoicesAll().filter((i) => i.status !== 'void' && (i.contract_id === contractId || (c.entity_type && i.entity_type === c.entity_type && i.entity_id === c.entity_id)));
  const invoiced = sum(invs, (i) => i.total), collected = sum(invs, (i) => i.paid_amount);
  const scheduled = sched.reduce((s, x) => s + Math.round(x.amount * 100), 0);
  const gross = Math.round(c.value * (1 + vatRate() / 100));
  return { contract: out(c), schedule: sched, summary: out({ value: c.value, total_amount: gross, scheduled, invoiced, collected, outstanding: Math.max(0, gross - collected),
    collection_rate: gross ? Math.round(collected / gross * 1000) / 10 : 0, vat_rate: vatRate(), overdue_count: sched.filter((s) => s.state === 'overdue').length, due_count: sched.filter((s) => s.state === 'due').length }) };
}
export function invoiceFromSchedule(scheduleId, user, opts = {}) {
  return tx(() => {
    const s = get('payment_schedule', scheduleId); if (!s) throw new AppError('not_found', 404);
    if (s.invoice_id) throw new AppError('already_invoiced');
    const c = get('contracts', s.contract_id);
    const issue = opts.issue_date || today();
    return createInvoice({ client_id: c.client_id, entity_type: c.entity_type || 'other', entity_id: c.entity_id, contract_id: c.id, schedule_id: s.id, issue_date: issue,
      due_date: s.due_date && s.due_date > issue ? s.due_date : undefined, vat_rate: vatRate(), issue: opts.issue !== false,
      lines: [{ description: `${c.ref} — ${s.description}`, qty: 1, unit_price: s.amount / 100 }] }, user);
  });
}

/* =================== projects =================== */
export function projectProgress(projectId) {
  const ph = where('phases', (p) => p.project_id === projectId);
  const w = sum(ph, (p) => p.weight ?? 1); if (!w) return 0;
  return Math.round(sum(ph, (p) => (p.progress || 0) * (p.weight ?? 1)) / w * 10) / 10;
}
export function applyTemplate(projectId, templateId, startDate) {
  const tpl = get('phase_templates', Number(templateId)); if (!tpl) throw new AppError('template_not_found');
  const phases = typeof tpl.phases === 'string' ? JSON.parse(tpl.phases || '[]') : (tpl.phases || []);
  let seq = Math.max(0, ...where('phases', (p) => p.project_id === projectId).map((p) => p.seq));
  let d = startDate || null;
  for (const ph of phases) {
    const days = Number(ph.days || 0); const end = d && days ? addDays(d, days - 1) : null;
    put('phases', { project_id: projectId, seq: ++seq, name_ar: ph.name_ar, name_en: ph.name_en || null, start_date: d, end_date: end, weight: Number(ph.weight || 1), owner_id: null,
      progress: 0, cost: 0, status: 'pending', notes: null, created_at: nowIso() });
    if (d && days) d = addDays(end, 1);
  }
}
export function convertServiceToProject(serviceId, data, user) {
  return tx(() => {
    const s = get('services', serviceId); if (!s || s.deleted_at) throw new AppError('not_found', 404);
    if (s.converted_project_id) throw new AppError('already_converted');
    const st = getSetting('service_types', []).find((x) => x.code === s.service_type);
    const pr = put('projects', { ref: nextRef('PRJ'), name_ar: data.name_ar || s.title || (st ? st.ar : s.service_type), name_en: data.name_en || null, client_id: s.client_id,
      location: data.location || s.location || null, project_type: data.project_type || 'other', description: s.scope, start_date: data.start_date || s.request_date,
      end_date: data.end_date || s.due_date || null, manager_id: data.manager_id ? Number(data.manager_id) : (s.owner_id || null),
      contract_value: data.contract_value !== undefined && data.contract_value !== null && data.contract_value !== '' ? toFils(data.contract_value) : s.price,
      status: 'active', progress: 0, converted_from_service_id: s.id, created_by: user ? user.id : null, created_at: nowIso() });
    if (data.template_id) applyTemplate(pr.id, Number(data.template_id), pr.start_date);
    upd('services', s.id, { status: 'converted', converted_project_id: pr.id, updated_at: nowIso() });
    for (const v of where('site_visits', (x) => x.service_id === s.id && !x.project_id)) upd('site_visits', v.id, { project_id: pr.id });
    for (const x of where('tenders', (x) => x.service_id === s.id && !x.project_id)) upd('tenders', x.id, { project_id: pr.id });
    if (s.owner_id) put('project_members', { id: `${pr.id}_${s.owner_id}`, project_id: pr.id, user_id: s.owner_id, role: 'owner' });
    audit(user, 'convert_to_project', 'service', s.id, s, { ...s, status: 'converted', converted_project_id: pr.id }, s.ref);
    audit(user, 'create', 'project', pr.id, null, pr, pr.ref);
    return out(pr);
  });
}

/* =================== subscriptions =================== */
function periodBounds(sub, k) {
  if (sub.billing_cycle === 'weekly') { const s = addDays(sub.start_date, 7 * k); return [s, addDays(s, 6)]; }
  if (sub.billing_cycle === 'yearly') { const s = addMonths(sub.start_date, 12 * k); return [s, addDays(addMonths(sub.start_date, 12 * (k + 1)), -1)]; }
  const anchor = parse(sub.start_date).getDate(); const s = addMonths(sub.start_date, k, anchor);
  return [s, addDays(addMonths(sub.start_date, k + 1, anchor), -1)];
}
function periodDue(sub, start) {
  if (sub.billing_cycle === 'monthly') {
    const d = parse(start); const day = Math.min(Math.max(1, sub.due_day || 1), daysInMonth(d.getFullYear(), d.getMonth()));
    let due = fmt(new Date(d.getFullYear(), d.getMonth(), day)); if (due < start) due = addMonths(due, 1, sub.due_day); return due;
  }
  return addDays(start, Number(sub.payment_terms_days || 7));
}
const periodsOf = (subId) => where('subscription_periods', (p) => p.subscription_id === subId);
const plannedTotal = (subId) => sum(periodsOf(subId), (p) => p.visits_planned);

export function generateSubscriptionPeriods(subId, user, opts = {}) {
  return tx(() => {
    const sub = get('subscriptions', subId); if (!sub) throw new AppError('not_found', 404);
    if (sub.status !== 'active') return [];
    const alerts = getSetting('alerts', {}); const until = opts.until || addDays(today(), Number(alerts.invoice_generate_days_ahead || 0));
    const created = []; const tl = getSetting('service_types', []).find((t) => t.code === sub.service_type) || {};
    for (let k = 0; k < 600; k++) {
      const [ps, pe] = periodBounds(sub, k);
      if (ps > until) break;
      if (sub.term_type === 'fixed' && sub.end_date && ps > sub.end_date) break;
      if (sub.term_type === 'visit_count' && sub.total_visits && plannedTotal(sub.id) >= sub.total_visits) break;
      if (sub.generate_from && pe < sub.generate_from && !opts.force) continue;
      if (periodsOf(sub.id).some((p) => p.period_start === ps)) continue;
      let visits = sub.visits_per_cycle || 0;
      if (sub.term_type === 'visit_count' && sub.total_visits) visits = Math.min(visits || sub.total_visits, sub.total_visits - plannedTotal(sub.id));
      const due = periodDue(sub, ps);
      /* deterministic id per subscription+period: two devices generating the same month write the same row */
      const pid = detId(`period:${sub.id}:${ps}`);
      const period = put('subscription_periods', { id: pid, subscription_id: sub.id, period_start: ps, period_end: pe, due_date: due, amount: sub.amount, visits_planned: visits, invoice_id: null, created_at: nowIso() });
      let invoice = null;
      if (sub.auto_invoice && sub.amount > 0) {
        invoice = createInvoice({ id: detId(`pinv:${sub.id}:${ps}`), client_id: sub.client_id, entity_type: 'subscription', entity_id: sub.id, issue_date: ps > today() ? today() : ps, due_date: due, issue: true, notes: `${sub.ref} | ${ps} → ${pe}`,
          lines: [{ description: `${tl.ar || sub.title} | ${tl.en || ''} — ${sub.title} (${ps} → ${pe})${visits ? ` — ${visits} visits` : ''}`, qty: 1, unit_price: sub.amount / 100 }] }, user);
        upd('subscription_periods', period.id, { invoice_id: invoice.id });
      }
      if (visits > 0) {
        const span = Math.max(1, (parse(pe) - parse(ps)) / 864e5 + 1);
        for (let v = 0; v < visits; v++) {
          const day = addDays(ps, Math.floor((span / visits) * v + span / visits / 2));
          put('site_visits', { id: detId(`pvis:${sub.id}:${ps}:${v}`), ref: nextRef('VIS', day), client_id: sub.client_id, subscription_id: sub.id, period_id: period.id, project_id: sub.project_id || null, service_id: null,
            visit_kind: 'recurring', location: sub.location || null, scheduled_at: `${day}T10:00`, evaluation_type: 'متابعة دورية | Periodic follow-up', engineer_id: sub.engineer_id || null,
            price: 0, status: 'scheduled', created_by: user ? user.id : null, created_at: nowIso() });
        }
      }
      created.push({ period_id: period.id, period_start: ps, period_end: pe, due_date: due, invoice_number: invoice && invoice.number });
    }
    if (created.length) audit(user, 'generate_periods', 'subscription', sub.id, null, { periods: created.length }, sub.ref);
    return created;
  });
}
export function subscriptionStats(subId) {
  const vs = where('site_visits', (v) => v.subscription_id === subId);
  const c = (s) => vs.filter((v) => v.status === s).length;
  const inv = invoicesAll().filter((i) => i.entity_type === 'subscription' && i.entity_id === subId && i.status !== 'void');
  const t = today(); const sub = get('subscriptions', subId); const planned = plannedTotal(subId);
  const done = c('done'), cancelled = c('cancelled');
  return out({ visits_done: done, visits_scheduled: c('scheduled'), visits_postponed: c('postponed'), visits_cancelled: cancelled, visits_planned: planned,
    visits_remaining: sub.term_type === 'visit_count' && sub.total_visits ? sub.total_visits - done : Math.max(0, planned - done - cancelled),
    invoiced: sum(inv, (i) => i.total), collected: sum(inv, (i) => i.paid_amount), outstanding: sum(inv, (i) => i.total - i.paid_amount),
    overdue: sum(inv.filter((i) => isOpen(i) && i.due_date < t), (i) => i.total - i.paid_amount) });
}
export function subscriptionAction(subId, action, data, user) {
  return tx(() => {
    const sub = get('subscriptions', subId); if (!sub) throw new AppError('not_found', 404);
    const t = today(); const vs = where('site_visits', (v) => v.subscription_id === subId);
    if (action === 'pause') {
      if (sub.status !== 'active') throw new AppError('invalid_status');
      upd('subscriptions', subId, { status: 'paused', paused_at: t });
      for (const v of vs) if (v.status === 'scheduled' && v.scheduled_at.slice(0, 10) >= t) upd('site_visits', v.id, { status: 'postponed', notes: (v.notes || '') + ' [paused]' });
    } else if (action === 'resume') {
      if (sub.status !== 'paused') throw new AppError('invalid_status');
      upd('subscriptions', subId, { status: 'active', paused_at: null, generate_from: t });
    } else if (action === 'cancel') {
      if (sub.status === 'cancelled') throw new AppError('invalid_status');
      upd('subscriptions', subId, { status: 'cancelled', cancelled_at: t, cancel_reason: data.reason || null });
      for (const v of vs) if (['scheduled', 'postponed'].includes(v.status) && v.scheduled_at.slice(0, 10) >= t) upd('site_visits', v.id, { status: 'cancelled' });
    } else if (action === 'renew') {
      if (sub.term_type !== 'fixed' || !sub.end_date) throw new AppError('renew_fixed_only');
      upd('subscriptions', subId, { end_date: addMonths(sub.end_date, Number(data.months || 12)), status: 'active' });
    } else throw new AppError('unknown_action');
    const after = get('subscriptions', subId); audit(user, action, 'subscription', subId, sub, after, sub.ref);
    if (action === 'resume' || action === 'renew') generateSubscriptionPeriods(subId, user);
    return out(after);
  });
}
export function maintainSubscriptions(user) {
  const t = today();
  for (const s of where('subscriptions', (x) => x.status === 'active')) {
    try {
      tx(() => {
        if (s.term_type === 'fixed' && s.end_date && s.end_date < t) {
          if (s.auto_renew) { const months = Math.max(1, Math.round((parse(s.end_date) - parse(s.start_date)) / (30.44 * 864e5))); upd('subscriptions', s.id, { end_date: addMonths(s.end_date, months) }); audit(null, 'auto_renew', 'subscription', s.id, s, null, s.ref); }
          else { upd('subscriptions', s.id, { status: 'expired' }); audit(null, 'expire', 'subscription', s.id, s, null, s.ref); }
        }
        if (s.term_type === 'visit_count' && s.total_visits && where('site_visits', (v) => v.subscription_id === s.id && v.status === 'done').length >= s.total_visits) {
          upd('subscriptions', s.id, { status: 'expired' }); audit(null, 'complete', 'subscription', s.id, s, null, s.ref);
        }
      });
      if (get('subscriptions', s.id).status === 'active') generateSubscriptionPeriods(s.id, user || null);
    } catch (e) { console.error('subscription job', s.id, e); }
  }
}

/* =================== tenders =================== */
export function tenderComparison(tenderId) {
  const tender = get('tenders', tenderId); if (!tender) throw new AppError('not_found', 404);
  const items = where('tender_items', (i) => i.tender_id === tenderId).sort((a, b) => a.seq - b.seq || a.id - b.id);
  const bids = where('bids', (b) => b.tender_id === tenderId).map((b) => { const p = get('parties', b.contractor_id) || {}; return { ...b, contractor_name_ar: p.name_ar, contractor_name_en: p.name_en }; })
    .sort((a, b) => a.total_amount - b.total_amount);
  const rateMap = new Map(); for (const r of T.bid_items.values()) rateMap.set(`${r.bid_id}:${r.item_id}`, r);
  const R = items.map((it) => {
    const cells = bids.map((b) => {
      const r = rateMap.get(`${b.id}:${it.id}`);
      if (!r || r.excluded || r.unit_rate === null || r.unit_rate === undefined) return { bid_id: b.id, excluded: r ? !!r.excluded : false, missing: !r || r.unit_rate === null || r.unit_rate === undefined, unit_rate: null, amount: null, note: r ? r.note : null };
      return { bid_id: b.id, unit_rate: r.unit_rate, amount: Math.round(r.unit_rate * it.qty), note: r.note };
    });
    const priced = cells.filter((c) => c.amount !== null);
    const min = priced.length ? Math.min(...priced.map((c) => c.amount)) : null, max = priced.length ? Math.max(...priced.map((c) => c.amount)) : null;
    const avg = priced.length ? Math.round(sum(priced, (c) => c.amount) / priced.length) : null;
    const est = it.unit_rate !== null && it.unit_rate !== undefined ? Math.round(it.unit_rate * it.qty) : null;
    for (const c of cells) {
      if (c.amount === null) continue;
      c.is_min = c.amount === min; c.is_max = c.amount === max && priced.length > 1;
      c.diff_vs_min_pct = min ? Math.round((c.amount - min) / min * 1000) / 10 : 0; c.diff_vs_avg_pct = avg ? Math.round((c.amount - avg) / avg * 1000) / 10 : 0;
      c.diff_vs_est_pct = est ? Math.round((c.amount - est) / est * 1000) / 10 : null; c.unit_rate /= 100; c.amount /= 100;
    }
    return { item: out(it), cells, min: min === null ? null : min / 100, max: max === null ? null : max / 100, avg: avg === null ? null : avg / 100, estimate: est === null ? null : est / 100, spread_pct: min ? Math.round((max - min) / min * 1000) / 10 : null };
  });
  const totals = bids.map((b) => {
    const itemSum = R.reduce((s, r) => { const c = r.cells.find((x) => x.bid_id === b.id); return s + (c && c.amount !== null ? Math.round(c.amount * 100) : 0); }, 0);
    let adj = 0; for (const r of R) { const c = r.cells.find((x) => x.bid_id === b.id); if (c && c.amount === null) adj += r.avg !== null ? Math.round(r.avg * 100) : (r.estimate !== null ? Math.round(r.estimate * 100) : 0); }
    return { bid: b, itemSum, adjustment: adj, normalized: (b.total_amount || itemSum) + adj,
      excludedCount: R.filter((r) => r.cells.find((x) => x.bid_id === b.id && x.excluded)).length, missingCount: R.filter((r) => r.cells.find((x) => x.bid_id === b.id && x.missing && !x.excluded)).length };
  });
  const prices = totals.map((t) => t.normalized).filter((v) => v > 0); const low = prices.length ? Math.min(...prices) : 0;
  const tw = Number(tender.tech_weight ?? 40), fw = 100 - tw;
  const estTotal = sum(items, (it) => (it.unit_rate ? Math.round(it.unit_rate * it.qty) : 0));
  const summaries = totals.map(({ bid, itemSum, adjustment, normalized, excludedCount, missingCount }) => {
    const price = bid.total_amount || itemSum; const fin = normalized > 0 && low ? Math.round(low / normalized * 1000) / 10 : 0;
    const tech = bid.tech_score === null || bid.tech_score === undefined ? null : Number(bid.tech_score);
    const combined = tech === null ? null : Math.round((fin * fw + tech * tw) / 100 * 10) / 10;
    return out({ ...bid, items_total: itemSum, price_used: price, adjustment, normalized_price: normalized, fin_score: fin, tech_score: tech, combined_score: combined,
      diff_vs_lowest_pct: low ? Math.round((normalized - low) / low * 1000) / 10 : 0, diff_vs_estimate_pct: estTotal ? Math.round((normalized - estTotal) / estTotal * 1000) / 10 : null,
      total_mismatch: bid.total_amount && itemSum && Math.abs(bid.total_amount - itemSum) > 100 ? 1 : 0, excluded_items: excludedCount, missing_items: missingCount });
  });
  const ranked = summaries.filter((b) => b.combined_score !== null).sort((a, b) => b.combined_score - a.combined_score);
  return { tender: out(tender), items: R, bids: summaries, estimate_total: estTotal / 100,
    recommended_bid_id: ranked.length ? ranked[0].id : (summaries.length ? [...summaries].sort((a, b) => a.normalized_price - b.normalized_price)[0].id : null), weights: { technical: tw, financial: fw } };
}
export function saveBidItems(bidId, items, user) {
  return tx(() => {
    const bid = get('bids', bidId); if (!bid) throw new AppError('not_found', 404);
    for (const it of items || []) {
      const ti = get('tender_items', Number(it.item_id)); if (!ti || ti.tender_id !== bid.tender_id) throw new AppError('item_not_in_tender');
      put('bid_items', { id: `${bidId}_${ti.id}`, bid_id: bidId, item_id: ti.id, unit_rate: it.unit_rate === '' || it.unit_rate === null || it.unit_rate === undefined ? null : toFils(it.unit_rate), excluded: it.excluded ? 1 : 0, note: it.note || null });
    }
    if (!bid.total_amount) {
      const s = sum(where('bid_items', (b) => b.bid_id === bidId && !b.excluded && b.unit_rate !== null), (b) => Math.round(b.unit_rate * (get('tender_items', b.item_id)?.qty || 0)));
      upd('bids', bidId, { total_amount: s });
    }
    const inv = first('tender_invites', (x) => x.tender_id === bid.tender_id && x.contractor_id === bid.contractor_id); if (inv) upd('tender_invites', inv.id, { status: 'submitted' });
    audit(user, 'update_rates', 'bid', bidId, null, { items: (items || []).length });
    return tenderComparison(bid.tender_id);
  });
}
export function awardTender(tenderId, bidId, recommendation, user) {
  return tx(() => {
    const t = get('tenders', tenderId); const b = get('bids', bidId);
    if (!t || !b || b.tender_id !== tenderId) throw new AppError('not_found', 404);
    if (t.status === 'cancelled') throw new AppError('invalid_status');
    const after = upd('tenders', tenderId, { status: 'awarded', awarded_bid_id: bidId, recommendation: recommendation || t.recommendation, updated_at: nowIso() });
    audit(user, 'award', 'tender', tenderId, t, after, t.ref); return out(after);
  });
}
export { nid };
