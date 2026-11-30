import { S, GET, POST, PUT, DEL, api, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, qs, money, date, num, pill, lbl, opts, formModal, confirmBox, modal, refreshLookups, L, today, tableHtml, pickFile, downloadUrl } from '../core.js';
import { head, btn, listView, tabs, kv, docsPanel, historyPanel, miniTable, bindRowLinks } from './common.js';

const tenderFields = () => [
  { k: 'title', l: ['اسم المناقصة / المشروع', 'Tender / project name'], req: true, full: true },
  { k: 'client_id', l: ['العميل', 'Client'], type: 'select', opts: L.clients }, { k: 'project_id', l: ['المشروع المرتبط', 'Linked project'], type: 'select', opts: L.projects },
  { k: 'issue_date', l: ['تاريخ إصدار المناقصة', 'Issue date'], type: 'date', dflt: today() }, { k: 'closing_date', l: ['آخر موعد لاستلام العروض', 'Bid closing date'], type: 'date' },
  { k: 'status', l: ['حالة المناقصة', 'Status'], type: 'select', req: true, opts: () => opts('tender_status'), dflt: 'draft' }, { k: 'officer_id', l: ['مسؤول المناقصة', 'Tender officer'], type: 'select', opts: L.users },
  { k: 'estimated_value', l: ['القيمة التقديرية', 'Estimated value'], type: 'money' }, { k: 'tech_weight', l: ['وزن التقييم الفني %', 'Technical weight %'], type: 'number', min: 0, max: 100, dflt: 40, hint: ['الباقي للتقييم المالي', 'Remainder is financial'] },
  { k: 'scope', l: ['نطاق الأعمال', 'Scope of works'], type: 'textarea' },
];
export async function create(prefill = {}) {
  const r = await formModal({ title: tt('مناقصة جديدة', 'New tender'), fields: tenderFields(), values: prefill, submit: (v) => POST('/tenders', v) });
  if (r) { await refreshLookups(); toast(t('saved')); location.hash = `#/tenders/${r.id}/boq`; }
  return r;
}
export async function list({ el, query }) {
  await listView({ el, query, url: '/tenders', kicker: tt('إدارة المناقصات', 'Tender management'), title: t('tenders'), sub: tt('دعوة المقاولين، استلام العروض، المقارنة بندًا ببند والترسية', 'Invite contractors, receive bids, compare item-by-item and award'),
    actions: can('tenders', 'create') ? btn('new', tt('مناقصة جديدة', 'New tender'), 'plus', 'btn-primary') : '',
    chips: { key: 'status', items: opts('tender_status') }, filters: [{ k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }], dates: true,
    cols: [
      { k: 'title', l: ['المناقصة', 'Tender'], main: true, render: (r) => `<b>${esc(r.title)}</b><small>${esc(r.ref)}${r.client_name_ar ? ' · ' + esc(nm(r, 'client_name')) : ''}</small>` },
      { k: 'closing_date', l: ['الإغلاق', 'Closing'], render: (r) => `${date(r.closing_date)}${r.closing_date && r.closing_date >= S.meta.today && ['sent', 'awaiting'].includes(r.status) ? `<br><small class="muted">${Math.round((new Date(r.closing_date) - new Date(S.meta.today)) / 864e5)} ${t('days')}</small>` : ''}` },
      { k: 'invited_count', l: ['مدعوون', 'Invited'], type: 'num' }, { k: 'bids_count', l: ['عروض', 'Bids'], type: 'num' }, { k: 'lowest_bid', l: ['أقل عرض', 'Lowest bid'], type: 'money' },
      { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'tender_status' }, { k: 'awarded_to', l: ['الترسية', 'Awarded to'] },
    ], onRow: (r) => (location.hash = `#/tenders/${r.id}`), bind: (root) => on(root, 'click', '[data-act="new"]', () => create()) });
}

const bidFields = (tender) => [
  { k: 'contractor_id', l: ['المقاول', 'Contractor'], type: 'select', req: true, opts: L.contractors }, { k: 'received_at', l: ['تاريخ الاستلام', 'Received'], type: 'date', dflt: today() },
  { k: 'total_amount', l: ['قيمة العرض الإجمالية', 'Total bid amount'], type: 'money', hint: ['اتركه فارغًا ليُحسب من أسعار البنود', 'Leave empty to compute from item rates'] }, { k: 'duration_days', l: ['مدة التنفيذ (يوم)', 'Duration (days)'], type: 'number', min: 0 },
  { k: 'payment_terms', l: ['شروط الدفع', 'Payment terms'] }, { k: 'warranties', l: ['الضمانات', 'Warranties'] },
  { k: 'exclusions', l: ['البنود المستثناة', 'Exclusions'], type: 'textarea', rows: 2 }, { k: 'technical_notes', l: ['الملاحظات الفنية', 'Technical notes'], type: 'textarea', rows: 2 },
  { k: 'tech_score', l: ['التقييم الفني (0–100)', 'Technical score (0–100)'], type: 'number', min: 0, max: 100, step: 0.5 }, { k: 'recommendation', l: ['التوصية', 'Recommendation'] },
  { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea', rows: 2 },
];

export async function detail({ el, params, isCurrent }) {
  const id = Number(params[0]); const tab = params[1] || 'overview';
  const o = await GET(`/tenders/${id}/overview`); if (!isCurrent()) return;
  const T0 = o.tender; const cmp = o.comparison; const ed = can('tenders', 'edit'); const base = `#/tenders/${id}`;
  el.innerHTML = `${head({ crumbs: [['#/tenders', t('tenders')], [null, T0.ref]], kicker: T0.ref, title: esc(T0.title),
    sub: `${pill('tender_status', T0.status)} ${T0.client_name_ar ? `&nbsp; <a href="#/parties/${T0.client_id}">${esc(nm(T0, 'client_name'))}</a>` : ''} ${T0.project_ref ? `&nbsp; <a class="tag" href="#/projects/${T0.project_id}">${esc(T0.project_ref)}</a>` : ''} &nbsp; ${tt('الإغلاق', 'Closes')}: ${date(T0.closing_date)}`,
    actions: `${ed ? `<select class="btn" data-tst>${opts('tender_status').map(([v, l]) => `<option value="${v}" ${v === T0.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${btn('edit', t('edit'), 'edit')}` : ''}${can('reports', 'export') ? btn('xlsx', t('export_xlsx'), 'download') : ''}` })}
    ${tabs(base, [['overview', t('overview')], ['boq', tt('جدول الكميات BOQ', 'BOQ'), o.items.length], ['bids', tt('عروض المقاولين', 'Contractor bids'), o.bids.length], ['comparison', tt('جدول المقارنة', 'Comparison sheet')], can('documents') && ['documents', t('documents')], ['history', t('history')]], tab)}
    <div id="tab"></div>`;
  const T = $('#tab', el);
  on(el, 'change', '[data-tst]', async (e, s) => { try { await PUT(`/tenders/${id}`, { status: s.value }); toast(t('saved')); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  on(el, 'click', '[data-act="edit"]', async () => { if (await formModal({ title: t('edit'), fields: tenderFields(), values: T0, submit: (v) => PUT(`/tenders/${id}`, v) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-act="xlsx"]', () => downloadUrl(`/reports/bid_comparison?tender_id=${id}&format=xlsx&lang=${S.lang}`, `${T0.ref}-comparison.xlsx`).catch(fail));

  if (tab === 'overview') {
    const awarded = o.bids.find((b) => b.id === T0.awarded_bid_id);
    T.innerHTML = `<div class="grid g-main"><div><div class="card card-pad">${kv([[tt('رقم المناقصة', 'Tender no.'), `<span class="ref">${esc(T0.ref)}</span>`], [t('client'), esc(nm(T0, 'client_name'))], [tt('المشروع', 'Project'), esc(T0.project_name)],
        [tt('تاريخ الإصدار', 'Issued'), date(T0.issue_date)], [tt('آخر موعد للعروض', 'Closing'), date(T0.closing_date)], [tt('القيمة التقديرية', 'Estimate'), money(T0.estimated_value || cmp.estimate_total)],
        [tt('مسؤول المناقصة', 'Officer'), esc(T0.officer_name)], [tt('أوزان التقييم', 'Weights'), `${tt('فني', 'Tech')} ${cmp.weights.technical}% · ${tt('مالي', 'Fin')} ${cmp.weights.financial}%`], [tt('أقل عرض', 'Lowest bid'), money(T0.lowest_bid)],
        awarded && [tt('تمت الترسية على', 'Awarded to'), `<b style="color:hsl(var(--brand))">${esc(nm(awarded, 'contractor_name'))}</b>`]])}
        ${T0.scope ? `<h4 class="mt mb">${tt('نطاق الأعمال', 'Scope')}</h4><div class="note-box">${esc(T0.scope)}</div>` : ''}${T0.recommendation ? `<h4 class="mt mb">${tt('التوصية النهائية', 'Final recommendation')}</h4><div class="note-box">${esc(T0.recommendation)}</div>` : ''}</div></div>
      <div><div class="card"><div class="card-head"><h3>${ic('helmet')} ${tt('المقاولون المدعوون', 'Invited contractors')}</h3><div class="actions">${ed ? btn('invite', tt('دعوة', 'Invite'), 'plus', 'btn-sm btn-primary') : ''}</div></div>
        ${o.invites.length ? o.invites.map((x) => `<div class="list-item"><div class="grow"><b>${esc(nm(x, 'contractor_name'))}</b><small class="muted">${esc(x.phone || '')} ${esc(x.email || '')}</small></div>${pill('invite_status', x.status)}${ed ? `<button class="btn btn-sm btn-ghost btn-danger" data-uninv="${x.id}">${ic('x')}</button>` : ''}</div>`).join('') : `<div class="empty">${tt('لم تتم دعوة أي مقاول بعد', 'No contractors invited yet')}</div>`}</div></div></div>`;
    on(T, 'click', '[data-act="invite"]', async () => {
      const r = await formModal({ title: tt('دعوة مقاولين', 'Invite contractors'), size: 'narrow', fields: [{ k: 'ids', l: ['المقاولون', 'Contractors'], type: 'multi', req: true, full: true, opts: () => L.contractors().filter(([cid]) => !o.invites.some((x) => x.contractor_id === cid)) }],
        submit: async (v) => { for (const c of v.ids) await POST('/tender_invites', { tender_id: id, contractor_id: c }); return true; } });
      if (r) { toast(t('saved')); window.SSPM_RELOAD(); }
    });
    on(T, 'click', '[data-uninv]', async (e, b) => { try { await DEL(`/tender_invites/${b.dataset.uninv}`); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  }

  if (tab === 'boq') {
    const itemFields = [{ k: 'code', l: ['رقم البند', 'Item code'] }, { k: 'section', l: ['القسم', 'Section'] }, { k: 'description', l: ['وصف البند', 'Description'], req: true, full: true },
      { k: 'unit', l: ['الوحدة', 'Unit'] }, { k: 'qty', l: ['الكمية', 'Quantity'], type: 'number', step: 0.001, req: true }, { k: 'unit_rate', l: ['السعر التقديري للوحدة', 'Estimated unit rate'], type: 'money' }];
    T.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('list')} ${tt('جدول الكميات (BOQ)', 'Bill of quantities')}</h3><span class="muted small">${tt('التقديري', 'Estimate')}: ${money(cmp.estimate_total)}</span>
      <div class="actions">${ed ? `${btn('import', tt('استيراد Excel / CSV', 'Import Excel / CSV'), 'upload', 'btn-sm')}${btn('additem', tt('بند', 'Item'), 'plus', 'btn-sm btn-primary')}` : ''}</div></div>
      <div class="card-body muted small" style="padding-bottom:0">${tt('الأعمدة المتعرف عليها تلقائيًا: البند/Code، الوصف/Description، الوحدة/Unit، الكمية/Qty، السعر/Rate. الأسطر بلا كمية تُعامل كعناوين أقسام.', 'Auto-detected columns: Code, Description, Unit, Qty, Rate. Rows without quantity become section headers.')}</div>
      ${tableHtml([{ k: 'code', l: ['البند', 'Code'], render: (r) => `<span class="ref">${esc(r.code || r.seq)}</span>` }, { k: 'section', l: ['القسم', 'Section'] }, { k: 'description', l: ['الوصف', 'Description'], main: true, render: (r) => `<b>${esc(r.description)}</b>` },
        { k: 'unit', l: ['الوحدة', 'Unit'] }, { k: 'qty', l: ['الكمية', 'Qty'], n: true, render: (r) => num(r.qty, r.qty % 1 ? 2 : 0) }, { k: 'unit_rate', l: ['سعر تقديري', 'Est. rate'], type: 'money' },
        { k: 'x', l: ['الإجمالي التقديري', 'Est. total'], n: true, render: (r) => (r.unit_rate ? money(r.unit_rate * r.qty) : '—') },
        { k: 'y', l: ['', ''], sort: false, render: (r) => (ed ? `<button class="btn btn-sm btn-ghost" data-ei="${r.id}">${ic('edit')}</button><button class="btn btn-sm btn-ghost btn-danger" data-di="${r.id}">${ic('trash')}</button>` : '') }], o.items, { click: false })}</div>`;
    on(T, 'click', '[data-act="additem"]', async () => { if (await formModal({ title: tt('بند جديد', 'New item'), fields: itemFields, submit: (v) => POST('/tender_items', { ...v, tender_id: id }) })) window.SSPM_RELOAD(); });
    on(T, 'click', '[data-ei]', async (e, b) => { const it = o.items.find((x) => x.id === Number(b.dataset.ei)); if (await formModal({ title: t('edit'), fields: itemFields, values: it, submit: (v) => PUT(`/tender_items/${it.id}`, v) })) window.SSPM_RELOAD(); });
    on(T, 'click', '[data-di]', async (e, b) => { if (await confirmBox(t('are_you_sure'), { danger: true })) { try { await DEL(`/tender_items/${b.dataset.di}`); window.SSPM_RELOAD(); } catch (err) { fail(err); } } });
    on(T, 'click', '[data-act="import"]', async () => {
      const f = await pickFile('.xlsx,.csv'); if (!f) return;
      const replace = o.items.length ? await confirmBox(tt('هل تريد استبدال البنود الحالية؟ (إلغاء = إضافة إليها)', 'Replace existing items? (Cancel = append)')) : false;
      try { const r = await api('POST', `/tenders/${id}/items/import`, f, { headers: { 'X-Filename': encodeURIComponent(f.name), 'X-Replace': replace ? '1' : '0', 'Content-Type': 'application/octet-stream' } });
        toast(`${tt('تم استيراد', 'Imported')} ${r.imported} ${tt('بند', 'items')}`); window.SSPM_RELOAD(); } catch (e) { fail(e); }
    });
  }

  if (tab === 'bids') {
    T.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('receipt')} ${tt('عروض الأسعار المستلمة', 'Received bids')}</h3><div class="actions">${ed ? btn('addbid', tt('تسجيل عرض مقاول', 'Record a bid'), 'plus', 'btn-sm btn-primary') : ''}</div></div>
      ${tableHtml([{ k: 'contractor_name_ar', l: ['المقاول', 'Contractor'], main: true, render: (r) => `<b>${esc(nm(r, 'contractor_name'))}</b><small>${date(r.received_at)}</small>` },
        { k: 'total_amount', l: ['قيمة العرض', 'Bid total'], type: 'money' }, { k: 'duration_days', l: ['المدة (يوم)', 'Days'], type: 'num' }, { k: 'payment_terms', l: ['شروط الدفع', 'Payment terms'] },
        { k: 'tech_score', l: ['التقييم الفني', 'Tech score'], type: 'num' }, { k: 'exclusions', l: ['المستثنى', 'Exclusions'], render: (r) => `<small>${esc(r.exclusions || '—')}</small>` },
        { k: 'x', l: ['', ''], sort: false, render: (r) => (ed ? `<button class="btn btn-sm btn-primary" data-rates="${r.id}">${ic('edit')}${tt('أسعار البنود', 'Item rates')}</button> <button class="btn btn-sm" data-bimp="${r.id}" title="${tt('استيراد عرض Excel', 'Import Excel quote')}">${ic('upload')}</button> <button class="btn btn-sm btn-ghost" data-eb="${r.id}">${ic('settings')}</button> <button class="btn btn-sm btn-ghost btn-danger" data-db="${r.id}">${ic('trash')}</button>` : '') }], o.bids, { click: false })}</div>
      <p class="muted small mt">${tt('ارفع ملفات عروض الأسعار (PDF / Excel) في تبويب المستندات، أو استورد أسعار البنود مباشرة من ملف Excel للمقاول.', 'Attach quotation files (PDF / Excel) in Documents, or import item rates directly from the contractor\'s Excel.')}</p>`;
    on(T, 'click', '[data-act="addbid"]', async () => { if (await formModal({ title: tt('عرض مقاول', 'Contractor bid'), fields: bidFields(T0), submit: (v) => POST('/bids', { ...v, tender_id: id }) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
    on(T, 'click', '[data-eb]', async (e, b) => { const bid = o.bids.find((x) => x.id === Number(b.dataset.eb)); if (await formModal({ title: esc(nm(bid, 'contractor_name')), fields: bidFields(T0).slice(1), values: bid, submit: (v) => PUT(`/bids/${bid.id}`, v) })) window.SSPM_RELOAD(); });
    on(T, 'click', '[data-db]', async (e, b) => { if (await confirmBox(t('are_you_sure'), { danger: true })) { try { await DEL(`/bids/${b.dataset.db}`); window.SSPM_RELOAD(); } catch (err) { fail(err); } } });
    on(T, 'click', '[data-bimp]', async (e, b) => { const f = await pickFile('.xlsx,.csv'); if (!f) return; try { const r = await api('POST', `/bids/${b.dataset.bimp}/import`, f, { headers: { 'X-Filename': encodeURIComponent(f.name), 'Content-Type': 'application/octet-stream' } }); toast(`${tt('تمت مطابقة', 'Matched')} ${r.matched}/${r.total}`); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
    on(T, 'click', '[data-rates]', async (e, b) => {
      const bid = o.bids.find((x) => x.id === Number(b.dataset.rates)); const rateMap = {};
      cmp.items.forEach((row) => { const c = row.cells.find((x) => x.bid_id === bid.id); rateMap[row.item.id] = c; });
      await modal({ title: `${tt('أسعار البنود', 'Item rates')} — ${esc(nm(bid, 'contractor_name'))}`, size: 'wide',
        body: `<table class="t lines-table"><thead><tr><th>${tt('البند', 'Item')}</th><th>${tt('الوصف', 'Description')}</th><th class="n">${tt('الكمية', 'Qty')}</th><th>${tt('سعر الوحدة', 'Unit rate')}</th><th>${tt('مستثنى', 'Excl.')}</th><th>${tt('ملاحظة', 'Note')}</th></tr></thead><tbody>
          ${o.items.map((it) => { const c = rateMap[it.id] || {}; return `<tr data-item="${it.id}"><td><span class="ref">${esc(it.code || it.seq)}</span></td><td>${esc(it.description)}<br><small class="muted">${esc(it.unit || '')}</small></td><td class="n">${num(it.qty, it.qty % 1 ? 2 : 0)}</td>
            <td><input type="number" step="0.01" min="0" data-r value="${c.unit_rate ?? ''}" style="width:120px"></td><td><input type="checkbox" data-x ${c.excluded ? 'checked' : ''}></td><td><input data-n value="${esc(c.note || '')}"></td></tr>`; }).join('')}</tbody></table>`,
        foot: `<button class="btn" data-x>${t('cancel')}</button><button class="btn btn-primary" data-saverates>${t('save')}</button>`,
        onOpen: (m, close) => on(m, 'click', '[data-saverates]', async () => {
          const items = $$('tr[data-item]', m).map((tr) => ({ item_id: Number(tr.dataset.item), unit_rate: $('[data-r]', tr).value, excluded: $('[data-x]', tr).checked, note: $('[data-n]', tr).value }));
          try { await PUT(`/bids/${bid.id}/items`, { items }); toast(t('saved')); close(true); window.SSPM_RELOAD(); } catch (err) { fail(err); }
        }) });
    });
  }

  if (tab === 'comparison') renderComparison(T, cmp, o, ed);
  if (tab === 'documents') await docsPanel(T, 'tender', id);
  if (tab === 'history') await historyPanel(T, 'tenders', id);
}

function renderComparison(T, cmp, o, ed) {
  if (!cmp.bids.length) { T.innerHTML = `<div class="card empty">${ic('chart')}<b>${tt('لا توجد عروض للمقارنة', 'No bids to compare')}</b>${tt('سجّل عروض المقاولين وأسعار البنود أولًا', 'Record contractor bids and item rates first')}</div>`; return; }
  const bids = cmp.bids; const rec = cmp.recommended_bid_id;
  const pc = (v) => (v === null || v === undefined ? '' : `${v > 0 ? '+' : ''}${v}%`);
  let section = null;
  const rows = cmp.items.map((r) => {
    let pre = '';
    if (r.item.section && r.item.section !== section) { section = r.item.section; pre = `<tr class="section"><td colspan="${5 + bids.length + 2}">${esc(section)}</td></tr>`; }
    return pre + `<tr><td><span class="ref">${esc(r.item.code || r.item.seq)}</span></td><td style="min-width:220px">${esc(r.item.description)}</td><td>${esc(r.item.unit || '')}</td><td class="n">${num(r.item.qty, r.item.qty % 1 ? 2 : 0)}</td><td class="n muted">${r.estimate !== null ? money(r.estimate, { bare: true }) : '—'}</td>
      ${r.cells.map((c) => (c.excluded ? `<td class="n excl">${tt('مستثنى', 'Excluded')}</td>` : c.amount === null ? `<td class="n muted">—</td>` : `<td class="n ${c.is_min ? 'best' : c.is_max ? 'worst' : ''}" title="${tt('سعر الوحدة', 'Rate')}: ${money(c.unit_rate, { bare: true })}">${money(c.amount, { bare: true })}<span class="diff">${c.is_min ? tt('الأقل', 'Lowest') : pc(c.diff_vs_min_pct)}</span></td>`)).join('')}
      <td class="n">${r.spread_pct !== null ? r.spread_pct + '%' : '—'}</td></tr>`;
  }).join('');
  T.innerHTML = `<div class="kpis mb">${bids.map((b) => `<div class="card kpi ${b.id === rec ? 'hero' : ''}"><div class="lbl">${esc(nm(b, 'contractor_name'))} ${b.id === o.tender.awarded_bid_id ? '🏆' : b.id === rec ? '★' : ''}</div>
      <div class="val">${money(b.price_used, { bare: true })}<small>${t('aed')}</small></div>${b.adjustment ? `<div class="foot" style="color:hsl(var(--warn))">${tt('بعد تسوية المستثنى', 'Normalised')}: ${money(b.normalized_price, { bare: true })}</div>` : ''}<div class="foot">${b.diff_vs_lowest_pct ? `+${b.diff_vs_lowest_pct}% ${tt('عن الأقل', 'vs lowest')}` : tt('أقل سعر مُسوّى', 'Lowest normalised')} · ${b.duration_days ? `${b.duration_days} ${t('days')}` : ''}</div>
      <div class="foot">${tt('مالي', 'Fin')} ${num(b.fin_score, 1)} · ${tt('فني', 'Tech')} ${b.tech_score ?? '—'} · <b>${tt('نهائي', 'Score')} ${b.combined_score ?? '—'}</b></div><div class="score-bar"><span style="width:${b.combined_score || b.fin_score || 0}%"></span></div>
      ${ed && o.tender.status !== 'awarded' ? `<button class="btn btn-sm mt" style="width:100%" data-award="${b.id}">${ic('award')}${tt('ترسية', 'Award')}</button>` : ''}</div>`).join('')}</div>
    <div class="card"><div class="card-head"><h3>${ic('grid')} ${tt('جدول مقارنة العروض (Tender Comparison Sheet)', 'Tender comparison sheet')}</h3><span class="muted small" style="margin-inline-start:auto">${tt('الأخضر = الأقل، الأحمر = الأعلى، النسبة = الفرق عن الأقل', 'Green = lowest, red = highest, % = vs lowest')}</span></div>
      <div class="table-wrap"><table class="t cmp"><thead><tr><th>${tt('البند', 'Item')}</th><th>${tt('الوصف', 'Description')}</th><th>${tt('الوحدة', 'Unit')}</th><th class="n">${tt('الكمية', 'Qty')}</th><th class="n">${tt('التقديري', 'Estimate')}</th>
        ${bids.map((b) => `<th class="bidder ${b.id === rec ? 'rec' : ''}">${esc(nm(b, 'contractor_name'))}</th>`).join('')}<th class="n">${tt('الفارق', 'Spread')}</th></tr></thead>
        <tbody>${rows}</tbody><tfoot>
          <tr><td colspan="4">${tt('إجمالي البنود', 'Items total')}</td><td class="n">${money(cmp.estimate_total, { bare: true })}</td>${bids.map((b) => `<td class="n">${money(b.items_total, { bare: true })}</td>`).join('')}<td></td></tr>
          <tr><td colspan="5">${tt('قيمة العرض المعتمدة', 'Bid price used')}</td>${bids.map((b) => `<td class="n">${money(b.price_used, { bare: true })}${b.total_mismatch ? `<span class="diff" style="color:hsl(var(--warn))">${tt('≠ مجموع البنود', '≠ items sum')}</span>` : ''}</td>`).join('')}<td></td></tr>
          <tr><td colspan="5">${tt('السعر بعد تسوية البنود المستثناة (بمتوسط باقي العروض)', 'Normalised price (excluded items at others\' average)')}</td>${bids.map((b) => `<td class="n">${money(b.normalized_price, { bare: true })}</td>`).join('')}<td></td></tr>
          <tr><td colspan="5">${tt('الفرق عن التقديري', 'vs estimate')}</td>${bids.map((b) => `<td class="n">${pc(b.diff_vs_estimate_pct) || '—'}</td>`).join('')}<td></td></tr>
          <tr><td colspan="5">${tt('بنود مستثناة / غير مسعرة', 'Excluded / unpriced items')}</td>${bids.map((b) => `<td class="n">${b.excluded_items} / ${b.missing_items}</td>`).join('')}<td></td></tr>
        </tfoot></table></div></div>
    <div class="card mt"><div class="card-head"><h3>${tt('المقارنة النوعية', 'Qualitative comparison')}</h3></div><div class="table-wrap"><table class="t"><thead><tr><th></th>${bids.map((b) => `<th>${esc(nm(b, 'contractor_name'))}</th>`).join('')}</tr></thead><tbody>
      ${[['duration_days', tt('مدة التنفيذ (يوم)', 'Duration (days)')], ['payment_terms', tt('شروط الدفع', 'Payment terms')], ['warranties', tt('الضمانات', 'Warranties')], ['exclusions', tt('البنود المستثناة', 'Exclusions')], ['technical_notes', tt('الملاحظات الفنية', 'Technical notes')], ['notes', t('notes')],
        ['fin_score', tt('التقييم المالي', 'Financial score')], ['tech_score', tt('التقييم الفني', 'Technical score')], ['combined_score', tt('التقييم النهائي', 'Combined score')], ['recommendation', tt('التوصية', 'Recommendation')]]
        .map(([k, l]) => `<tr><td><b>${esc(l)}</b></td>${bids.map((b) => `<td>${esc(b[k] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  on(T, 'click', '[data-award]', async (e, b) => {
    const bid = bids.find((x) => x.id === Number(b.dataset.award));
    const rec2 = await confirmBox(`${tt('ترسية المناقصة على', 'Award the tender to')} <b>${esc(nm(bid, 'contractor_name'))}</b> ${tt('بقيمة', 'for')} ${money(bid.price_used)}؟`, { input: tt('التوصية النهائية / مبررات الترسية', 'Final recommendation / justification') });
    if (!rec2) return;
    try { await POST(`/tenders/${o.tender.id}/award`, { bid_id: bid.id, recommendation: rec2 }); toast(t('saved')); window.SSPM_RELOAD(); } catch (err) { fail(err); }
  });
}
