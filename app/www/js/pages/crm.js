import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, on, toast, fail, can, money, date, dateTime, pill, lbl, opts, formModal, confirmBox, refreshLookups, L, stype, today } from '../core.js';
import { head, btn, listView, tabs, finStrip, invoiceCols, paymentCols, miniTable, bindRowLinks, historyPanel, kv } from './common.js';

const KIND = { client: ['العملاء', 'Clients', 'عميل جديد', 'New client'], contractor: ['المقاولون', 'Contractors', 'مقاول جديد', 'New contractor'], supplier: ['الموردون', 'Suppliers', 'مورد جديد', 'New supplier'] };
const partyFields = (kind) => [
  { k: 'name_ar', l: ['الاسم (عربي)', 'Name (Arabic)'], req: true }, { k: 'name_en', l: ['الاسم (إنجليزي)', 'Name (English)'], dir: 'ltr' },
  { k: 'company', l: ['الشركة', 'Company'] }, { k: 'contact_person', l: ['الشخص المسؤول', 'Contact person'] },
  { k: 'phone', l: ['رقم الهاتف', 'Phone'], dir: 'ltr', hint: ['بالصيغة المحلية مثل 0501234567', 'Local format e.g. 0501234567'] }, { k: 'phone2', l: ['هاتف إضافي / واتساب', 'Other phone / WhatsApp'], dir: 'ltr' },
  { k: 'email', l: ['البريد الإلكتروني', 'Email'], type: 'email', dir: 'ltr' }, { k: 'city', l: ['المدينة / الإمارة', 'City / emirate'] },
  { k: 'address', l: ['العنوان', 'Address'], full: true }, { k: 'trn', l: ['الرقم الضريبي TRN', 'Tax registration no. (TRN)'], dir: 'ltr' },
  { k: 'active', l: ['نشط', 'Active'], type: 'bool', dflt: true }, { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea' },
];
export async function create(kind = 'client', go = true) {
  const r = await formModal({ title: tt(KIND[kind][2], KIND[kind][3]), fields: partyFields(kind), submit: (v) => POST('/parties', { ...v, kind }) });
  if (r) { await refreshLookups(); toast(t('saved')); if (go) location.hash = `#/parties/${r.id}`; }
  return r;
}
export async function list({ el, query }) {
  const kind = query.kind || 'client';
  await listView({ el, query, url: '/parties', defaults: { kind }, kicker: tt('قاعدة بيانات موحدة', 'Unified database'), title: tt(KIND[kind][0], KIND[kind][1]),
    actions: can('parties', 'create') ? btn('new', tt(KIND[kind][2], KIND[kind][3]), 'plus', 'btn-primary') : '',
    filters: [{ k: 'kind', l: ['النوع', 'Type'], opts: () => opts('party_kind') }],
    cols: [{ k: 'name_ar', l: ['الاسم', 'Name'], main: true, render: (r) => `<b>${esc(nm(r))}</b><small>${esc(r.ref)}${r.company ? ' · ' + esc(r.company) : ''}</small>` },
      { k: 'phone', l: ['الهاتف', 'Phone'], render: (r) => `<span class="ltr">${esc(r.phone || '—')}</span>` }, { k: 'email', l: ['البريد', 'Email'], render: (r) => `<span class="ltr small">${esc(r.email || '—')}</span>` }, { k: 'city', l: ['المدينة', 'City'] },
      kind === 'client' && { k: 'projects_count', l: ['مشاريع', 'Projects'], type: 'num' }, kind === 'client' && { k: 'services_count', l: ['خدمات', 'Services'], type: 'num' },
      kind === 'client' && { k: 'balance', l: ['مستحق عليه', 'Owes'], type: 'money' }, { k: 'active', l: ['الحالة', 'Status'], render: (r) => (r.active ? `<span class="pill ok">${tt('نشط', 'Active')}</span>` : `<span class="pill muted">${tt('موقوف', 'Inactive')}</span>`) }].filter(Boolean),
    onRow: (r) => (location.hash = `#/parties/${r.id}`), bind: (root) => on(root, 'click', '[data-act="new"]', () => create(kind)) });
}
export async function detail({ el, params, isCurrent }) {
  const id = Number(params[0]); const o = await GET(`/parties/${id}/overview`); if (!isCurrent()) return;
  const p = o.party; const f = o.financials; const ed = can('parties', 'edit');
  el.innerHTML = `${head({ crumbs: [[`#/parties?kind=${p.kind}`, tt(KIND[p.kind][0], KIND[p.kind][1])], [null, p.ref]], kicker: `${p.ref} · ${lbl('party_kind', p.kind)}`, title: esc(nm(p)),
    sub: `${p.name_en && S.lang === 'ar' ? esc(p.name_en) + ' · ' : ''}${p.company ? esc(p.company) : ''}`,
    actions: `${p.phone ? `<a class="btn" href="tel:${esc(p.phone)}">${ic('phone')}<span class="ltr">${esc(p.phone)}</span></a>` : ''}${p.email ? `<a class="btn" href="mailto:${esc(p.email)}">${ic('mail')}</a>` : ''}${ed ? btn('edit', t('edit'), 'edit') : ''}${ed ? btn('comm', tt('تسجيل تواصل', 'Log contact'), 'plus') : ''}
      ${p.kind === 'client' && can('projects', 'create') ? btn('nproj', tt('مشروع', 'Project'), 'folder', 'btn-primary') : ''}${p.kind === 'client' && can('services', 'create') ? btn('nsvc', tt('خدمة', 'Service'), 'service') : ''}` })}
    ${f && p.kind === 'client' ? finStrip([[t('invoiced'), f.invoiced, 'brand'], [t('collected'), f.collected, 'good'], [t('outstanding'), f.outstanding], [t('overdue'), f.overdue, f.overdue ? 'bad' : ''], [t('projects'), o.projects.length, '', true], [t('services'), o.services.length, '', true], [t('subscriptions'), o.subscriptions.length, '', true]]) : ''}
    <div class="grid g-main mt"><div>
      ${o.projects.length ? `<div class="card"><div class="card-head"><h3>${ic('folder')} ${t('projects')}</h3></div>${miniTable([{ k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'name_ar', l: ['المشروع', 'Project'], main: true, render: (r) => `<b>${esc(nm(r))}</b>` }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'project_status' }, { k: 'progress', l: ['الإنجاز', 'Progress'], type: 'progress' }, { k: 'contract_value', l: ['القيمة', 'Value'], type: 'money' }], o.projects, (r) => `#/projects/${r.id}`)}</div>` : ''}
      ${o.services.length ? `<div class="card mt"><div class="card-head"><h3>${ic('service')} ${tt('الخدمات السابقة والحالية', 'Services')}</h3></div>${miniTable([{ k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'service_type', l: ['الخدمة', 'Service'], main: true, render: (r) => `<b>${esc(r.title || stype(r.service_type))}</b><small>${esc(stype(r.service_type))}</small>` }, { k: 'request_date', l: ['الطلب', 'Requested'], type: 'date' }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'service_status' }, { k: 'price', l: ['السعر', 'Price'], type: 'money' }], o.services, (r) => `#/services/${r.id}`)}</div>` : ''}
      ${o.subscriptions.length ? `<div class="card mt"><div class="card-head"><h3>${ic('repeat')} ${t('subscriptions')}</h3></div>${miniTable([{ k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'title', l: ['الاشتراك', 'Subscription'], main: true }, { k: 'amount', l: ['القيمة', 'Amount'], type: 'money' }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'sub_status' }], o.subscriptions, (r) => `#/subscriptions/${r.id}`)}</div>` : ''}
      ${o.contracts.length ? `<div class="card mt"><div class="card-head"><h3>${ic('contract')} ${t('contracts')}</h3></div>${miniTable([{ k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'title', l: ['العقد', 'Contract'], main: true }, { k: 'value', l: ['القيمة', 'Value'], type: 'money' }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'contract_status' }], o.contracts, (r) => `#/contracts/${r.id}`)}</div>` : ''}
      ${o.invoices.length ? `<div class="card mt"><div class="card-head"><h3>${ic('receipt')} ${t('invoices')}</h3></div>${miniTable(invoiceCols, o.invoices, (r) => `#/invoices/${r.id}`)}</div>` : ''}
      ${o.payments.length ? `<div class="card mt"><div class="card-head"><h3>${ic('wallet')} ${tt('سجل المدفوعات', 'Payment history')}</h3></div>${miniTable(paymentCols, o.payments, null)}</div>` : ''}
      ${o.bids.length ? `<div class="card mt"><div class="card-head"><h3>${ic('gavel')} ${tt('العروض المقدمة في المناقصات', 'Tender bids')}</h3></div>${miniTable([{ k: 'tender_ref', l: ['المناقصة', 'Tender'], type: 'ref' }, { k: 'tender_title', l: ['العنوان', 'Title'], main: true }, { k: 'total_amount', l: ['قيمة العرض', 'Bid'], type: 'money' }, { k: 'x', l: ['النتيجة', 'Result'], render: (r) => (r.awarded_bid_id === r.id ? `<span class="pill brand">${tt('فاز بالترسية', 'Awarded')}</span>` : '') }], o.bids.map((b) => ({ ...b, id: b.tender_id })), (r) => `#/tenders/${r.id}`)}</div>` : ''}
      ${!o.projects.length && !o.services.length && !o.invoices.length && !o.bids.length ? `<div class="card empty">${ic('layers')}<b>${tt('لا توجد تعاملات بعد', 'No dealings yet')}</b></div>` : ''}
    </div><div>
      <div class="card card-pad">${kv([[tt('الرقم المرجعي', 'Reference'), `<span class="ref">${esc(p.ref)}</span>`], [tt('الشخص المسؤول', 'Contact'), esc(p.contact_person)], [tt('الهاتف', 'Phone'), `<span class="ltr">${esc(p.phone || '—')}</span>`], [tt('هاتف إضافي', 'Other phone'), `<span class="ltr">${esc(p.phone2 || '—')}</span>`],
        [t('email'), `<span class="ltr">${esc(p.email || '—')}</span>`], [tt('المدينة', 'City'), esc(p.city)], [tt('العنوان', 'Address'), esc(p.address)], [tt('الرقم الضريبي', 'TRN'), `<span class="ltr">${esc(p.trn || '—')}</span>`]])}
        ${p.notes ? `<div class="note-box mt">${esc(p.notes)}</div>` : ''}</div>
      <div class="card mt"><div class="card-head"><h3>${ic('phone')} ${tt('سجل التواصل', 'Communication log')}</h3></div>${o.communications.length ? o.communications.map((c) => `<div class="list-item"><span class="tag">${esc(lbl('channel', c.channel))}</span><div class="grow"><b>${esc(c.subject)}</b><small class="muted">${esc(c.notes || '')}</small></div><small class="muted nowrap">${dateTime(c.happened_at)}<br>${esc(c.user_name || '')}</small></div>`).join('') : `<div class="empty">${t('no_data')}</div>`}</div>
      <div id="p-hist" class="mt"></div></div></div>`;
  bindRowLinks(el);
  historyPanel($('#p-hist', el), 'parties', id);
  on(el, 'click', '[data-act="edit"]', async () => { if (await formModal({ title: t('edit'), fields: partyFields(p.kind), values: p, submit: (v) => PUT(`/parties/${id}`, v) })) { await refreshLookups(); toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-act="comm"]', async () => { if (await formModal({ title: tt('تسجيل تواصل', 'Log contact'), size: 'narrow', fields: [{ k: 'channel', l: ['الوسيلة', 'Channel'], type: 'select', req: true, opts: () => opts('channel'), full: true }, { k: 'happened_at', l: ['التاريخ', 'When'], type: 'datetime', req: true, full: true, dflt: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }, { k: 'subject', l: ['الموضوع', 'Subject'], req: true, full: true }, { k: 'notes', l: ['التفاصيل', 'Details'], type: 'textarea' }], submit: (v) => POST('/communications', { ...v, party_id: id }) })) window.SSPM_RELOAD(); });
  on(el, 'click', '[data-act="nproj"]', async () => (await import('./projects.js')).create({ client_id: id }));
  on(el, 'click', '[data-act="nsvc"]', async () => (await import('./services.js')).create({ client_id: id }));
}
