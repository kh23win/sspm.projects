import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, on, toast, fail, can, money, date, pill, opts, formModal, confirmBox, refreshLookups, L, stype, today, progressBar } from '../core.js';
import { head, btn, listView, finStrip, invoiceCols, paymentCols, miniTable, bindRowLinks, docsPanel, historyPanel, tasksPanel, kv } from './common.js';

export const serviceFields = () => [
  { k: 'client_id', l: ['العميل', 'Client'], type: 'select', req: true, opts: L.clients }, { k: 'service_type', l: ['نوع الخدمة', 'Service type'], type: 'select', req: true, opts: L.stypes },
  { k: 'title', l: ['عنوان الخدمة', 'Title'], full: true }, { k: 'scope', l: ['وصف نطاق العمل', 'Scope of work'], type: 'textarea' },
  { k: 'location', l: ['الموقع', 'Location'] }, { k: 'owner_id', l: ['المسؤول', 'Owner'], type: 'select', opts: L.users },
  { k: 'request_date', l: ['تاريخ الطلب', 'Request date'], type: 'date', dflt: today() }, { k: 'due_date', l: ['موعد التسليم', 'Delivery date'], type: 'date' },
  { k: 'price', l: ['السعر المتفق عليه (بدون ضريبة)', 'Agreed price (excl. VAT)'], type: 'money' }, { k: 'status', l: ['حالة الخدمة', 'Status'], type: 'select', req: true, opts: () => opts('service_status').filter(([v]) => v !== 'converted'), dflt: 'new' },
  { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea' },
];
export async function create(prefill = {}) {
  const r = await formModal({ title: tt('فتح ملف خدمة مستقلة', 'Open a standalone service'), fields: serviceFields(), values: prefill, submit: (v) => POST('/services', v) });
  if (r) { await refreshLookups(); toast(t('saved')); location.hash = `#/services/${r.id}`; }
  return r;
}

export async function list({ el, query }) {
  const ty = query.service_type; const RV = { drawing_review: [tt('ملفات مراجعة المخططات للعملاء', 'Client drawing review files'), tt('مراجعة جديدة', 'New review')], contract_review: [tt('ملفات مراجعة العقود (الاستشاري والمقاول)', 'Contract review files (consultant & contractor)'), tt('مراجعة عقد جديدة', 'New contract review')], quote_review: [tt('مراجعة عروض الأسعار وطلبات زيادة الأسعار', 'Quotation & price-increase reviews'), tt('مراجعة عرض جديدة', 'New quotation review')] }[ty];
  await listView({ el, query, url: '/services', kicker: ty ? tt('خدمات المراجعة', 'Review services') : tt('خدمات بدون مشروع كامل', 'Services without a full project'), title: ty ? stype(ty) : t('services'),
    sub: RV ? `${RV[0]} — ${tt('افتح الملف، ارفع المستندات، راجع البنود، ثم أصدر التقرير.', 'Open the file, upload the documents, review the items, then issue the report.')}` : tt('مراجعة مخططات، حصر كميات، BOQ، تحليل عروض، استشارات، تقارير فنية…', 'Drawing reviews, QTO, BOQ, bid analysis, consultations, technical reports…'),
    actions: can('services', 'create') ? btn('new', RV ? RV[1] : tt('خدمة جديدة', 'New service'), 'plus', 'btn-primary') : '',
    chips: { key: 'status', items: opts('service_status') }, dates: true,
    filters: [{ k: 'service_type', l: ['نوع الخدمة', 'Service type'], opts: L.stypes }, { k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }, { k: 'owner_id', l: ['المسؤول', 'Owner'], opts: L.users }],
    cols: [
      { k: 'ref', l: ['الخدمة', 'Service'], main: true, render: (r) => `<b>${esc(r.title || stype(r.service_type))}</b><small>${esc(r.ref)} · ${esc(stype(r.service_type))}</small>` },
      { k: 'client_name_ar', l: ['العميل', 'Client'], render: (r) => esc(nm(r, 'client_name')) }, { k: 'owner_name', l: ['المسؤول', 'Owner'] },
      { k: 'request_date', l: ['الطلب', 'Requested'], type: 'date' }, { k: 'due_date', l: ['التسليم', 'Due'], render: (r) => `${date(r.due_date)} ${r.is_delayed ? `<span class="pill bad">${tt('متأخرة', 'Late')}</span>` : ''}` },
      { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'service_status' }, { k: 'price', l: ['السعر', 'Price'], type: 'money' }, { k: 'collected', l: ['المحصل', 'Collected'], type: 'money' },
    ],
    totals: (rows) => ({ price: rows.reduce((s, r) => s + r.price, 0), collected: rows.reduce((s, r) => s + r.collected, 0) }),
    onRow: (r) => (location.hash = `#/services/${r.id}`), bind: (root) => on(root, 'click', '[data-act="new"]', () => create(ty ? { service_type: ty, status: 'in_progress' } : {})) });
}

export async function detail({ el, params, isCurrent }) {
  const id = Number(params[0]);
  const o = await GET(`/services/${id}/overview`); if (!isCurrent()) return;
  const s = o.service; const f = o.financials;
  const converted = s.status === 'converted';
  el.innerHTML = `${head({ crumbs: [['#/services', t('services')], [null, s.ref]], kicker: `${s.ref} · ${stype(s.service_type)}`, title: esc(s.title || stype(s.service_type)),
    sub: `${pill('service_status', s.status)} &nbsp; <a href="#/parties/${s.client_id}">${esc(nm(s, 'client_name'))}</a>${converted ? ` &nbsp; <a class="tag" href="#/projects/${s.converted_project_id}">${ic('link').replace('<svg', '<svg style="width:13px;height:13px"')}&nbsp;${tt('أصبحت مشروعًا', 'Now a project')} ${esc(s.project_ref)}</a>` : ''}`,
    actions: `${can('services', 'edit') && !converted ? btn('edit', t('edit'), 'edit') : ''}${can('invoices', 'create') ? btn('invoice', t('create_invoice'), 'receipt') : ''}
      ${can('projects', 'create') && !converted ? btn('convert', t('convert_to_project'), 'layers', 'btn-primary') : ''}${can('services', 'delete') ? btn('archive', '', 'trash', 'btn-ghost btn-danger') : ''}` })}
    <div id="sv-work" class="mb"></div>
    <div class="grid g-main"><div>
      <div class="card card-pad">${kv([[tt('الرقم المرجعي', 'Reference'), `<span class="ref">${esc(s.ref)}</span>`], [tt('نوع الخدمة', 'Service type'), esc(stype(s.service_type))], [t('client'), esc(nm(s, 'client_name'))], [t('location'), esc(s.location)],
        [tt('تاريخ الطلب', 'Requested'), date(s.request_date)], [tt('موعد التسليم', 'Due'), `${date(s.due_date)} ${s.is_delayed ? `<span class="pill bad">${tt('متأخرة', 'Late')}</span>` : ''}`], [t('owner'), esc(s.owner_name)],
        [tt('السعر المتفق عليه', 'Agreed price'), money(s.price)], s.closed_at && [tt('تاريخ الإغلاق', 'Closed on'), date(s.closed_at)]])}
        ${s.scope ? `<h4 class="mt mb">${tt('نطاق العمل', 'Scope of work')}</h4><div class="note-box">${esc(s.scope)}</div>` : ''}${s.notes ? `<h4 class="mt mb">${t('notes')}</h4><div class="note-box">${esc(s.notes)}</div>` : ''}
        ${can('services', 'edit') && !converted ? `<div class="row mt"><span class="muted small">${tt('تحديث الحالة', 'Update status')}:</span>${opts('service_status').filter(([v]) => v !== 'converted' && v !== s.status).map(([v, l]) => `<button class="btn btn-sm" data-st="${v}">${esc(l)}</button>`).join('')}</div>` : ''}</div>
      <div id="sv-tasks" class="mt"></div><div id="sv-docs" class="mt"></div>
    </div><div>
      ${f ? `${finStrip([[tt('السعر', 'Price'), f.price], [t('invoiced'), f.invoiced, 'brand'], [t('collected'), f.collected, 'good'], [t('outstanding'), f.outstanding, f.overdue ? 'bad' : '']])}
        <div class="card mt"><div class="card-head"><h3>${ic('receipt')} ${t('invoices')}</h3><div class="actions">${can('payments', 'create') ? btn('pay', t('record_payment'), 'wallet', 'btn-sm btn-primary') : ''}</div></div>${miniTable(invoiceCols.slice(0, 1).concat(invoiceCols.slice(3)), o.invoices, (r) => `#/invoices/${r.id}`)}</div>
        <div class="card mt"><div class="card-head"><h3>${ic('wallet')} ${t('payments')}</h3></div>${miniTable(paymentCols.filter((c) => ['ref', 'paid_at', 'amount', 'status'].includes(c.k)), o.payments, null)}</div>` : ''}
      <div id="sv-hist" class="mt"></div>
    </div></div>`;
  bindRowLinks(el);
  if (!converted) import('./workspace.js').then((W) => W.workspace($('#sv-work', el), s)).catch((e) => { $('#sv-work', el).innerHTML = ''; console.error(e); });
  if (can('tasks')) tasksPanel($('#sv-tasks', el), 'service', id);
  if (can('documents')) docsPanel($('#sv-docs', el), 'service', id);
  historyPanel($('#sv-hist', el), 'services', id);
  on(el, 'click', '[data-act="edit"]', async () => { if (await formModal({ title: t('edit'), fields: serviceFields(), values: s, submit: (v) => PUT(`/services/${id}`, v) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-st]', async (e, b) => { try { await PUT(`/services/${id}`, { status: b.dataset.st }); toast(t('saved')); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  on(el, 'click', '[data-act="archive"]', async () => { if (!(await confirmBox(tt('أرشفة الخدمة؟ الفواتير والدفعات تبقى محفوظة.', 'Archive this service? Invoices & payments are kept.'), { danger: true }))) return; try { await DEL(`/services/${id}`); location.hash = '#/services'; } catch (err) { fail(err); } });
  on(el, 'click', '[data-act="invoice"]', async () => {
    const F = await import('./finance.js');
    const remaining = Math.max(0, s.price - (f ? (f.invoiced / (1 + S.meta.finance.vat_rate / 100)) : 0));
    if (await F.createInvoice({ client_id: s.client_id, entity_type: 'service', entity_id: id, lines: [{ description: `${stype(s.service_type)} — ${s.ref}${s.title ? ' — ' + s.title : ''}`, qty: 1, unit_price: Math.round(remaining * 100) / 100 }] })) window.SSPM_RELOAD();
  });
  on(el, 'click', '[data-act="pay"]', async () => { const F = await import('./finance.js'); if (await F.recordPayment({ client_id: s.client_id, entity_type: 'service', entity_id: id })) window.SSPM_RELOAD(); });
  on(el, 'click', '[data-act="convert"]', async () => {
    const r = await formModal({ title: t('convert_to_project'), size: 'narrow',
      extra: `<div class="field full"><div class="note-box small">${tt('سيتم إنشاء مشروع متكامل مرتبط بهذه الخدمة، مع الاحتفاظ بجميع فواتيرها ودفعاتها ومستنداتها وسجلها، وتظهر جميعها في ملف المشروع.', 'A full project will be created and linked to this service. All its invoices, payments, documents and history are kept and shown in the project file.')}</div></div>`,
      fields: [{ k: 'name_ar', l: ['اسم المشروع', 'Project name'], req: true, full: true, dflt: s.title || stype(s.service_type) }, { k: 'contract_value', l: ['قيمة العقد للمشروع', 'Project contract value'], type: 'money', full: true, dflt: s.price },
        { k: 'template_id', l: ['قالب المراحل', 'Phase template'], type: 'select', opts: L.templates, full: true }, { k: 'manager_id', l: ['مدير المشروع', 'Project manager'], type: 'select', opts: L.users, full: true, dflt: s.owner_id }],
      submit: (v) => POST(`/services/${id}/convert`, v) });
    if (r) { await refreshLookups(); toast(t('saved')); location.hash = `#/projects/${r.id}`; }
  });
}
