import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, qs, money, date, dateTime, num, pill, lbl, opts, formModal, confirmBox, refreshLookups, L, stype, today, progressBar, tableHtml } from '../core.js';
import { head, btn, listView, finStrip, miniTable, bindRowLinks, docsPanel, historyPanel, kv } from './common.js';

/* ======================= SITE VISITS ======================= */
const visitFields = (isNew) => [
  { k: 'client_id', l: ['العميل', 'Client'], type: 'select', req: true, opts: L.clients }, { k: 'location', l: ['موقع الزيارة', 'Visit location'] },
  { k: 'scheduled_at', l: ['تاريخ ووقت الزيارة', 'Date & time'], type: 'datetime', req: true, dflt: `${today()}T10:00` }, { k: 'evaluation_type', l: ['نوع التقييم', 'Evaluation type'] },
  { k: 'engineer_id', l: ['المهندس المسؤول', 'Engineer'], type: 'select', opts: L.users }, { k: 'price', l: ['سعر الزيارة (بدون ضريبة)', 'Visit price (excl. VAT)'], type: 'money', show: (v) => !v.subscription_id },
  { k: 'project_id', l: ['مرتبطة بمشروع', 'Linked project'], type: 'select', opts: L.projects }, { k: 'service_id', l: ['مرتبطة بخدمة', 'Linked service'], type: 'select', opts: L.services },
  !isNew && { k: 'status', l: ['الحالة', 'Status'], type: 'select', req: true, opts: () => opts('visit_status') },
  { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea' },
].filter(Boolean);
export async function createVisit(prefill = {}) {
  const r = await formModal({ title: tt('زيارة ميدانية لمرة واحدة', 'One-time site visit'), fields: visitFields(true), values: prefill, submit: (v) => POST('/visits', { ...v, visit_kind: 'one_time' }) });
  if (r) { toast(t('saved')); location.hash = `#/visits/${r.id}`; }
  return r;
}
const visitCols = [
  { k: 'scheduled_at', l: ['الموعد', 'When'], render: (r) => `<b class="nowrap">${date(r.scheduled_at)}</b><br><small class="muted">${String(r.scheduled_at).slice(11, 16)}</small>` },
  { k: 'client_name_ar', l: ['العميل / الموقع', 'Client / location'], main: true, render: (r) => `<b>${esc(nm(r, 'client_name'))}</b><small>${esc(r.ref)}${r.location ? ' · ' + esc(r.location) : ''}</small>` },
  { k: 'visit_kind', l: ['النوع', 'Kind'], render: (r) => `${pill('visit_kind', r.visit_kind)} ${r.subscription_ref ? `<span class="ref">${esc(r.subscription_ref)}</span>` : ''}` },
  { k: 'engineer_name', l: ['المهندس', 'Engineer'] }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'visit_status' },
  { k: 'price', l: ['السعر', 'Price'], render: (r) => (r.visit_kind === 'one_time' ? money(r.price) : `<small class="muted">${tt('ضمن الاشتراك', 'In subscription')}</small>`) },
  { k: 'invoice_status', l: ['الدفع', 'Payment'], render: (r) => (r.invoice_status ? pill('invoice_status', r.invoice_status) : r.visit_kind === 'one_time' && r.price ? `<span class="pill muted">${tt('غير مفوترة', 'Not invoiced')}</span>` : '') },
];
export async function visits({ el, query }) {
  await listView({ el, query, url: '/visits', kicker: tt('الزيارات الميدانية والتقييم الفني', 'Site visits & technical assessment'), title: t('visits'),
    actions: `${can('subscriptions', 'create') ? `<a class="btn" href="#/subscriptions">${ic('repeat')}${t('subscriptions')}</a>` : ''}${can('visits', 'create') ? btn('new', tt('زيارة لمرة واحدة', 'One-time visit'), 'plus', 'btn-primary') : ''}`,
    chips: { key: 'status', items: opts('visit_status') }, dates: true,
    filters: [{ k: 'visit_kind', l: ['النوع', 'Kind'], opts: () => opts('visit_kind') }, { k: 'engineer_id', l: ['المهندس', 'Engineer'], opts: L.users }, { k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }],
    cols: visitCols, onRow: (r) => (location.hash = `#/visits/${r.id}`), bind: (root) => on(root, 'click', '[data-act="new"]', () => createVisit()) });
}
export async function visitDetail({ el, params, isCurrent }) {
  const id = Number(params[0]); const v = await GET(`/visits/${id}`); if (!isCurrent()) return;
  const canEdit = can('visits', 'edit');
  el.innerHTML = `${head({ crumbs: [['#/visits', t('visits')], [null, v.ref]], kicker: `${v.ref} · ${lbl('visit_kind', v.visit_kind)}`, title: `${esc(nm(v, 'client_name'))}${v.location ? ' — ' + esc(v.location) : ''}`,
    sub: `${pill('visit_status', v.status)} &nbsp; ${ic('calendar').replace('<svg', '<svg style="width:15px;height:15px;vertical-align:-3px"')} ${date(v.scheduled_at)} ${String(v.scheduled_at).slice(11, 16)}${v.subscription_ref ? ` &nbsp; <a class="tag" href="#/subscriptions/${v.subscription_id}">${esc(v.subscription_ref)}</a>` : ''}`,
    actions: `${canEdit && v.status !== 'done' ? btn('report', tt('تسجيل تقرير الزيارة', 'Complete & report'), 'check', 'btn-primary') : canEdit ? btn('report', tt('تعديل التقرير', 'Edit report'), 'edit') : ''}${canEdit ? btn('edit', t('edit'), 'edit') : ''}
      ${v.visit_kind === 'one_time' && !v.invoice_id && v.price > 0 && can('invoices', 'create') ? btn('invoice', t('create_invoice'), 'receipt') : ''}${v.invoice_id ? `<a class="btn" href="#/invoices/${v.invoice_id}">${ic('receipt')}${esc(v.invoice_number)}</a>` : ''}` })}
    <div class="grid g-main"><div>
      <div class="card card-pad">${kv([[t('client'), `<a href="#/parties/${v.client_id}">${esc(nm(v, 'client_name'))}</a>`], [t('location'), esc(v.location)], [tt('نوع التقييم', 'Evaluation'), esc(v.evaluation_type)], [tt('المهندس المسؤول', 'Engineer'), esc(v.engineer_name)],
        v.visit_kind === 'one_time' && [tt('سعر الزيارة', 'Price'), money(v.price)], v.invoice_status && [tt('حالة الدفع', 'Payment status'), pill('invoice_status', v.invoice_status)], v.project_ref && [tt('المشروع', 'Project'), `<a href="#/projects/${v.project_id}" class="ref">${esc(v.project_ref)}</a>`], v.completed_at && [tt('تاريخ التنفيذ', 'Completed'), dateTime(v.completed_at)]])}</div>
      <div class="card mt"><div class="card-head"><h3>${ic('file')} ${tt('تقرير الزيارة', 'Visit report')}</h3></div><div class="card-body">
        <h4 class="mb">${tt('الملاحظات والمعاينة', 'Findings')}</h4><div class="note-box">${esc(v.report || tt('لم يُسجل التقرير بعد', 'No report yet'))}</div>
        <h4 class="mt mb">${tt('التوصيات الفنية', 'Technical recommendations')}</h4><div class="note-box">${esc(v.recommendations || '—')}</div>${v.notes ? `<h4 class="mt mb">${t('notes')}</h4><div class="note-box">${esc(v.notes)}</div>` : ''}</div></div>
      <div id="v-docs" class="mt"></div></div>
      <div id="v-hist"></div></div>`;
  if (can('documents')) docsPanel($('#v-docs', el), 'visit', id);
  historyPanel($('#v-hist', el), 'visits', id);
  on(el, 'click', '[data-act="edit"]', async () => { if (await formModal({ title: t('edit'), fields: visitFields(false), values: v, submit: (x) => PUT(`/visits/${id}`, x) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-act="report"]', async () => {
    if (await formModal({ title: tt('تقرير الزيارة الميدانية', 'Site visit report'), values: { ...v, status: 'done' }, fields: [
      { k: 'status', l: ['الحالة', 'Status'], type: 'select', req: true, opts: () => opts('visit_status'), full: true },
      { k: 'report', l: ['تقرير الزيارة والملاحظات', 'Report & findings'], type: 'textarea', rows: 6, req: true }, { k: 'recommendations', l: ['التوصيات الفنية', 'Technical recommendations'], type: 'textarea', rows: 4 }],
      submit: (x) => PUT(`/visits/${id}`, x) })) { toast(t('saved')); window.SSPM_RELOAD(); }
  });
  on(el, 'click', '[data-act="invoice"]', async () => { try { const inv = await POST(`/visits/${id}/invoice`, {}); toast(`${t('saved')} — ${inv.number}`); location.hash = `#/invoices/${inv.id}`; } catch (e) { fail(e); } });
}

/* ======================= SUBSCRIPTIONS ======================= */
const subFields = (isNew) => [
  { sec: ['بيانات الاتفاقية', 'Agreement'] },
  { k: 'client_id', l: ['العميل', 'Client'], type: 'select', req: true, opts: L.clients, show: () => isNew }, { k: 'title', l: ['عنوان الاتفاقية', 'Agreement title'], req: true },
  { k: 'service_type', l: ['نوع الخدمة', 'Service type'], type: 'select', req: true, opts: L.stypes, dflt: 'site_visit' }, { k: 'location', l: ['الموقع', 'Location'] },
  { k: 'project_id', l: ['مرتبط بمشروع (اختياري)', 'Linked project (optional)'], type: 'select', opts: L.projects }, { k: 'engineer_id', l: ['المهندس المسؤول', 'Engineer'], type: 'select', opts: L.users },
  { sec: ['الفوترة والزيارات', 'Billing & visits'] },
  { k: 'billing_cycle', l: ['دورة الاشتراك', 'Billing cycle'], type: 'select', req: true, opts: () => opts('billing_cycle'), dflt: 'monthly', show: () => isNew },
  { k: 'amount', l: ['قيمة الاشتراك لكل دورة (بدون ضريبة)', 'Amount per cycle (excl. VAT)'], type: 'money', req: true },
  { k: 'visits_per_cycle', l: ['عدد الزيارات في كل دورة', 'Visits per cycle'], type: 'number', min: 0, dflt: 4 },
  { k: 'due_day', l: ['يوم استحقاق الدفعة الشهرية', 'Monthly due day'], type: 'number', min: 1, max: 31, dflt: 1, show: (v) => (v.billing_cycle || 'monthly') === 'monthly' },
  { k: 'payment_terms_days', l: ['مهلة السداد (أيام)', 'Payment terms (days)'], type: 'number', min: 0, dflt: 7, show: (v) => v.billing_cycle && v.billing_cycle !== 'monthly' },
  { sec: ['المدة والتجديد', 'Term & renewal'] },
  { k: 'term_type', l: ['نوع المدة', 'Term type'], type: 'select', req: true, opts: () => opts('term_type'), dflt: 'open' },
  { k: 'start_date', l: ['تاريخ بداية الخدمة', 'Start date'], type: 'date', req: true, dflt: today(), show: () => isNew },
  { k: 'end_date', l: ['تاريخ نهاية العقد', 'End date'], type: 'date', show: (v) => v.term_type === 'fixed' },
  { k: 'total_visits', l: ['إجمالي عدد الزيارات المتفق عليها', 'Total visits agreed'], type: 'number', min: 1, show: (v) => v.term_type === 'visit_count' },
  { k: 'auto_renew', l: ['تجديد تلقائي عند انتهاء المدة', 'Auto-renew at end of term'], type: 'bool', show: (v) => v.term_type === 'fixed' },
  { k: 'auto_invoice', l: ['إصدار فاتورة تلقائيًا لكل دورة', 'Issue an invoice automatically each cycle'], type: 'bool', dflt: true, full: true, hint: ['يُنشئ النظام الاستحقاق والفاتورة وجدول الزيارات لكل دورة تلقائيًا. التحصيل يُسجَّل يدويًا (لا يوجد خصم بنكي تلقائي).', 'The system creates the due, invoice and visit schedule each cycle. Collections are recorded manually (no automatic bank debit).'] },
  { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea' },
];
export async function createSubscription(prefill = {}) {
  const r = await formModal({ title: tt('اتفاقية خدمة مستمرة (اشتراك)', 'Recurring service agreement'), fields: subFields(true), values: prefill, submit: (v) => POST('/subscriptions', v) });
  if (r) { await refreshLookups(); toast(t('saved')); location.hash = `#/subscriptions/${r.id}`; }
  return r;
}
export async function subscriptions({ el, query }) {
  await listView({ el, query, url: '/subscriptions', kicker: tt('الخدمات الشهرية والمتكررة', 'Monthly & recurring services'), title: t('subscriptions'),
    sub: tt('يولّد النظام الاستحقاقات والفواتير والزيارات تلقائيًا وفق كل اتفاقية', 'Dues, invoices and visits are generated automatically per agreement'),
    actions: can('subscriptions', 'create') ? btn('new', tt('اشتراك جديد', 'New subscription'), 'plus', 'btn-primary') : '',
    chips: { key: 'status', items: opts('sub_status') }, filters: [{ k: 'billing_cycle', l: ['الدورة', 'Cycle'], opts: () => opts('billing_cycle') }, { k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }],
    cols: [
      { k: 'title', l: ['الاتفاقية', 'Agreement'], main: true, render: (r) => `<b>${esc(r.title)}</b><small>${esc(r.ref)} · ${esc(nm(r, 'client_name'))}</small>` },
      { k: 'billing_cycle', l: ['الدورة', 'Cycle'], render: (r) => `${esc(lbl('billing_cycle', r.billing_cycle))}<br><small class="muted">${esc(lbl('term_type', r.term_type))}</small>` },
      { k: 'amount', l: ['القيمة/دورة', 'Per cycle'], type: 'money' }, { k: 'visits_per_cycle', l: ['زيارات/دورة', 'Visits/cycle'], type: 'num' }, { k: 'visits_done', l: ['منفذة', 'Done'], type: 'num' },
      { k: 'next_due', l: ['الاستحقاق القادم', 'Next due'], type: 'date' }, { k: 'outstanding', l: ['مستحق غير محصل', 'Unpaid'], type: 'money' }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'sub_status' },
    ],
    totals: (rows) => ({ amount: rows.filter((r) => r.status === 'active').reduce((s, r) => s + r.amount, 0), outstanding: rows.reduce((s, r) => s + r.outstanding, 0) }),
    onRow: (r) => (location.hash = `#/subscriptions/${r.id}`), bind: (root) => on(root, 'click', '[data-act="new"]', () => createSubscription()) });
}

export async function subscriptionDetail({ el, params, isCurrent }) {
  const id = Number(params[0]); const o = await GET(`/subscriptions/${id}/overview`); if (!isCurrent()) return;
  const s = o.subscription; const st = o.stats; const ed = can('subscriptions', 'edit');
  const vatMul = 1 + (S.meta.finance.vat_enabled === false ? 0 : S.meta.finance.vat_rate / 100);
  el.innerHTML = `${head({ crumbs: [['#/subscriptions', t('subscriptions')], [null, s.ref]], kicker: `${s.ref} · ${stype(s.service_type)}`, title: esc(s.title),
    sub: `${pill('sub_status', s.status)} &nbsp; <a href="#/parties/${s.client_id}">${esc(nm(s, 'client_name'))}</a> &nbsp; <span class="tag">${money(s.amount)} / ${esc(lbl('billing_cycle', s.billing_cycle))}</span> <span class="tag">${s.visits_per_cycle} ${tt('زيارات/دورة', 'visits/cycle')}</span>`,
    actions: ed ? `${s.status === 'active' ? btn('generate', tt('توليد الاستحقاق الآن', 'Generate due now'), 'refresh') + btn('pause', tt('إيقاف مؤقت', 'Pause'), 'pause') : ''}${s.status === 'paused' ? btn('resume', tt('استئناف', 'Resume'), 'play', 'btn-primary') : ''}
      ${s.term_type === 'fixed' && s.status !== 'cancelled' ? btn('renew', tt('تجديد يدوي', 'Renew'), 'repeat') : ''}${btn('edit', t('edit'), 'edit')}${['active', 'paused'].includes(s.status) ? btn('cancel', tt('إلغاء الاشتراك', 'Cancel'), 'stop', 'btn-ghost btn-danger') : ''}` : '' })}
    ${finStrip([[tt('المفوتر', 'Invoiced'), st.invoiced, 'brand'], [t('collected'), st.collected, 'good'], [tt('مستحق غير محصل', 'Unpaid'), st.outstanding], [t('overdue'), st.overdue, st.overdue ? 'bad' : ''],
      [tt('زيارات منفذة', 'Visits done'), `${st.visits_done} / ${st.visits_planned}`, '', true], [tt('زيارات متبقية', 'Visits remaining'), st.visits_remaining, '', true], [tt('مؤجلة / ملغاة', 'Postponed / cancelled'), `${st.visits_postponed} / ${st.visits_cancelled}`, '', true]])}
    <div class="grid g-main mt"><div>
      <div class="card"><div class="card-head"><h3>${ic('calendar')} ${tt('الاستحقاقات الدورية والفواتير', 'Billing periods & invoices')}</h3><span class="muted small" style="margin-inline-start:auto">${tt('لا تعتبر الفاتورة مدفوعة إلا بعد تسجيل التحصيل الفعلي', 'An invoice is paid only once the actual collection is recorded')}</span></div>
        ${tableHtml([
          { k: 'period_start', l: ['الفترة', 'Period'], main: true, render: (r) => `<b class="nowrap">${date(r.period_start)}</b><br><small class="muted nowrap">→ ${date(r.period_end)}</small>` },
          { k: 'due_date', l: ['الاستحقاق', 'Due'], type: 'date' }, { k: 'amount', l: ['القيمة', 'Amount'], render: (r) => `${money(r.amount)}<br><small class="muted">${tt('شامل الضريبة', 'incl. VAT')} ${money(r.invoice_total ?? r.amount * vatMul, { bare: true })}</small>` },
          { k: 'visits_done', l: ['الزيارات', 'Visits'], render: (r) => `${r.visits_done}/${r.visits_planned}` },
          { k: 'invoice_number', l: ['الفاتورة', 'Invoice'], render: (r) => (r.invoice_id ? `<a class="ref" href="#/invoices/${r.invoice_id}">${esc(r.invoice_number)}</a>` : '—') },
          { k: 'invoice_status', l: ['حالة الدفع', 'Payment'], render: (r) => (r.invoice_id ? (r.invoice_status !== 'paid' && r.due_date < S.meta.today ? pill('invoice_status', 'overdue') : pill('invoice_status', r.invoice_status)) : '—') },
          { k: 'x', l: ['', ''], sort: false, render: (r) => (r.invoice_id && ['issued', 'partially_paid'].includes(r.invoice_status) && can('payments', 'create') ? `<button class="btn btn-sm btn-primary" data-paypd="${r.invoice_id}">${ic('wallet')}${t('record_payment')}</button>` : '') },
        ], o.periods, { click: false, rowClass: (r) => (r.invoice_status && r.invoice_status !== 'paid' && r.due_date < S.meta.today ? 'row-danger' : '') })}</div>
      <div class="card mt" id="vlog"><div class="card-head"><h3>${ic('pin')} ${tt('سجل الزيارات', 'Visit log')}</h3><div class="actions">${can('visits', 'create') ? btn('addvisit', tt('زيارة إضافية', 'Extra visit'), 'plus', 'btn-sm') : ''}</div></div>
        ${tableHtml([{ k: 'scheduled_at', l: ['الموعد', 'When'], render: (r) => `${date(r.scheduled_at)} <small class="muted">${String(r.scheduled_at).slice(11, 16)}</small>` }, { k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'engineer_name', l: ['المهندس', 'Engineer'] },
          { k: 'status', l: ['الحالة', 'Status'], render: (r) => (can('visits', 'edit') ? `<select class="btn btn-sm" data-vst="${r.id}">${opts('visit_status').map(([v, l]) => `<option value="${v}" ${v === r.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : pill('visit_status', r.status)) },
          { k: 'report', l: ['التقرير', 'Report'], render: (r) => `<small>${esc((r.report || '').slice(0, 60))}</small>` }], o.visits.sort((a, b) => (a.scheduled_at < b.scheduled_at ? 1 : -1)))}</div>
    </div><div>
      <div class="card card-pad">${kv([[t('client'), esc(nm(s, 'client_name'))], [t('location'), esc(s.location)], [tt('المهندس المسؤول', 'Engineer'), esc(s.engineer_name)], [tt('الدورة', 'Cycle'), esc(lbl('billing_cycle', s.billing_cycle))],
        [tt('قيمة الاشتراك', 'Amount'), money(s.amount)], [tt('زيارات لكل دورة', 'Visits/cycle'), s.visits_per_cycle], s.billing_cycle === 'monthly' && [tt('يوم الاستحقاق', 'Due day'), s.due_day], [tt('نوع المدة', 'Term'), esc(lbl('term_type', s.term_type))],
        [t('start_date'), date(s.start_date)], [t('end_date'), s.term_type === 'fixed' ? date(s.end_date) : tt('مفتوح', 'Open-ended')], s.term_type === 'visit_count' && [tt('إجمالي الزيارات', 'Total visits'), s.total_visits],
        s.term_type === 'fixed' && [tt('التجديد', 'Renewal'), s.auto_renew ? tt('تلقائي', 'Automatic') : tt('يدوي', 'Manual')], [tt('الفوترة التلقائية', 'Auto-invoicing'), s.auto_invoice ? t('yes') : t('no')],
        s.project_id && [tt('المشروع', 'Project'), `<a href="#/projects/${s.project_id}">${tt('فتح', 'Open')}</a>`], s.cancel_reason && [tt('سبب الإلغاء', 'Cancel reason'), esc(s.cancel_reason)]])}
        ${s.notes ? `<div class="note-box mt">${esc(s.notes)}</div>` : ''}</div>
      ${o.contracts.length ? `<div class="card mt"><div class="card-head"><h3>${t('contracts')}</h3></div>${o.contracts.map((c) => `<a class="list-item" href="#/contracts/${c.id}"><span class="ref">${esc(c.ref)}</span><div class="grow"><b>${esc(c.title)}</b></div></a>`).join('')}</div>` : ''}
      <div id="s-docs" class="mt"></div><div id="s-hist" class="mt"></div>
    </div></div>`;
  if (can('documents')) docsPanel($('#s-docs', el), 'subscription', id);
  historyPanel($('#s-hist', el), 'subscription', id);
  const act = async (a, body = {}) => { try { await POST(`/subscriptions/${id}/${a}`, body); toast(t('saved')); window.SSPM_RELOAD(); } catch (e) { fail(e); } };
  on(el, 'click', '[data-act="pause"]', async () => { if (await confirmBox(tt('إيقاف مؤقت؟ لن تُولّد استحقاقات جديدة، وتُؤجل الزيارات المجدولة. السجلات المالية السابقة لا تتأثر.', 'Pause? No new dues are generated and upcoming visits are postponed. Past financial records are untouched.'))) act('pause'); });
  on(el, 'click', '[data-act="resume"]', () => act('resume'));
  on(el, 'click', '[data-act="generate"]', async () => { try { const r = await POST(`/subscriptions/${id}/generate`); toast(r.created.length ? `${tt('تم توليد', 'Generated')} ${r.created.length}` : tt('لا توجد استحقاقات جديدة حتى اليوم', 'Nothing new due as of today')); window.SSPM_RELOAD(); } catch (e) { fail(e); } });
  on(el, 'click', '[data-act="cancel"]', async () => { const reason = await confirmBox(tt('إلغاء الاشتراك؟ تُلغى الزيارات القادمة فقط، وتبقى جميع الفواتير والدفعات السابقة.', 'Cancel? Only upcoming visits are cancelled; all past invoices and payments remain.'), { danger: true, input: t('reason') }); if (reason) act('cancel', { reason }); });
  on(el, 'click', '[data-act="renew"]', async () => { const r = await formModal({ title: tt('تجديد الاشتراك', 'Renew'), size: 'narrow', fields: [{ k: 'months', l: ['مدة التجديد (أشهر)', 'Renewal (months)'], type: 'number', min: 1, dflt: 12, req: true, full: true }], submit: (v) => POST(`/subscriptions/${id}/renew`, v) }); if (r) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-act="edit"]', async () => { if (await formModal({ title: t('edit'), fields: subFields(false), values: s, submit: (v) => PUT(`/subscriptions/${id}`, v) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-paypd]', async (e, b) => { const F = await import('./finance.js'); if (await F.recordPayment({ invoice_id: Number(b.dataset.paypd), client_id: s.client_id })) window.SSPM_RELOAD(); });
  on(el, 'change', '[data-vst]', async (e, sel) => { try { await PUT(`/visits/${sel.dataset.vst}`, { status: sel.value }); toast(t('saved')); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  on(el, 'click', '[data-act="addvisit"]', async () => { if (await formModal({ title: tt('زيارة إضافية ضمن الاشتراك', 'Extra visit in subscription'), size: 'narrow', fields: [{ k: 'scheduled_at', l: ['الموعد', 'When'], type: 'datetime', req: true, full: true, dflt: `${today()}T10:00` }, { k: 'engineer_id', l: ['المهندس', 'Engineer'], type: 'select', opts: L.users, full: true, dflt: s.engineer_id }],
    submit: (v) => POST('/visits', { ...v, client_id: s.client_id, subscription_id: id, visit_kind: 'recurring', location: s.location, project_id: s.project_id }) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', 'tbody tr[data-id]', (e, tr) => { if (!e.target.closest('select,button,a') && tr.closest('#vlog')) location.hash = `#/visits/${tr.dataset.id}`; });
}
