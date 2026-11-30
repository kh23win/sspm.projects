import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, qs, money, date, dateTime, num, pill, lbl, opts, formModal, confirmBox, modal, refreshLookups, L, today, addDays, tableHtml, pickFile, uploadDoc, uid, progressBar, ecat, printPage } from '../core.js';
import { head, btn, listView, finStrip, paymentCols, miniTable, bindRowLinks, docsPanel, historyPanel, kv, invoiceCols } from './common.js';

const vatDefault = () => (S.meta.finance.vat_enabled === false ? 0 : Number(S.meta.finance.vat_rate));
const entityOpts = (type, clientId) => {
  const m = { project: S.lookups.projects, service: S.lookups.services, subscription: S.lookups.subscriptions, tender: S.lookups.tenders };
  return (m[type] || []).filter((x) => !clientId || !x.client_id || String(x.client_id) === String(clientId)).map((x) => [x.id, `${x.ref} — ${x.name_ar || x.title || x.service_type || ''}`]);
};

/* ======================= CONTRACTS ======================= */
const contractFields = () => [
  { k: 'title', l: ['عنوان العقد', 'Contract title'], req: true, full: true }, { k: 'client_id', l: ['العميل', 'Client'], type: 'select', req: true, opts: L.clients },
  { k: 'entity_type', l: ['مرتبط بـ', 'Linked to'], type: 'select', opts: () => [['project', tt('مشروع', 'Project')], ['service', tt('خدمة مستقلة', 'Service')], ['subscription', tt('اشتراك', 'Subscription')]] },
  { k: 'entity_id', l: ['المشروع / الخدمة', 'Project / service'], type: 'select', opts: () => [...entityOpts('project').map(([i, l]) => [i, l]), ...[]], show: (v) => !!v.entity_type },
  { k: 'value', l: ['قيمة العقد (بدون ضريبة)', 'Contract value (excl. VAT)'], type: 'money', req: true }, { k: 'status', l: ['الحالة', 'Status'], type: 'select', req: true, opts: () => opts('contract_status'), dflt: 'active' },
  { k: 'signed_date', l: ['تاريخ التوقيع', 'Signed on'], type: 'date', dflt: today() }, { k: 'duration_text', l: ['مدة العقد', 'Duration'], hint: ['مثال: 9 أشهر', 'e.g. 9 months'] },
  { k: 'start_date', l: ['تاريخ البداية', 'Start'], type: 'date' }, { k: 'end_date', l: ['تاريخ النهاية', 'End'], type: 'date' },
  { k: 'payment_terms', l: ['شروط الدفع', 'Payment terms'], type: 'textarea', rows: 2 }, { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea', rows: 2 },
];
function bindEntitySelect(m, prefill) {
  const ct = $('[name="client_id"]', m), et = $('[name="entity_type"]', m), ei = $('[name="entity_id"]', m); if (!et || !ei) return;
  const fill = () => { const cur = ei.value || prefill?.entity_id; ei.innerHTML = `<option value="">—</option>` + entityOpts(et.value, ct && ct.value).map(([i, l]) => `<option value="${i}" ${String(i) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join(''); };
  et.addEventListener('change', fill); ct && ct.addEventListener('change', fill); fill();
}
export async function createContract(prefill = {}) {
  const fields = contractFields();
  const p = formModal({ title: tt('عقد جديد', 'New contract'), fields, values: prefill, submit: (v) => POST('/contracts', v) });
  setTimeout(() => { const m = $('.modal'); if (m) bindEntitySelect(m, prefill); }, 30);
  const r = await p; if (r) { await refreshLookups(); toast(t('saved')); location.hash = `#/contracts/${r.id}`; } return r;
}
export async function contracts({ el, query }) {
  await listView({ el, query, url: '/contracts', kicker: t('finance'), title: t('contracts'), actions: can('contracts', 'create') ? btn('new', tt('عقد جديد', 'New contract'), 'plus', 'btn-primary') : '',
    chips: { key: 'status', items: opts('contract_status') }, filters: [{ k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }], dates: true,
    cols: [{ k: 'title', l: ['العقد', 'Contract'], main: true, render: (r) => `<b>${esc(r.title)}</b><small>${esc(r.ref)} · ${esc(nm(r, 'client_name'))}</small>` },
      { k: 'entity_type', l: ['مرتبط بـ', 'Linked'], render: (r) => esc(lbl('entity_type', r.entity_type) || '—') }, { k: 'signed_date', l: ['التوقيع', 'Signed'], type: 'date' }, { k: 'end_date', l: ['النهاية', 'End'], type: 'date' },
      { k: 'value', l: ['القيمة', 'Value'], type: 'money' }, { k: 'collected', l: ['المحصل', 'Collected'], type: 'money' }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'contract_status' }],
    totals: (rows) => ({ value: rows.reduce((s, r) => s + r.value, 0), collected: rows.reduce((s, r) => s + r.collected, 0) }),
    onRow: (r) => (location.hash = `#/contracts/${r.id}`), bind: (root) => on(root, 'click', '[data-act="new"]', () => createContract()) });
}
export async function contractDetail({ el, params, isCurrent }) {
  const id = Number(params[0]); const o = await GET(`/contracts/${id}/summary`); if (!isCurrent()) return;
  const c = o.contract; const s = o.summary; const ed = can('contracts', 'edit');
  const link = c.entity_type && c.entity_id ? `#/${{ project: 'projects', service: 'services', subscription: 'subscriptions' }[c.entity_type]}/${c.entity_id}` : null;
  el.innerHTML = `${head({ crumbs: [['#/contracts', t('contracts')], [null, c.ref]], kicker: c.ref, title: esc(c.title), sub: `${pill('contract_status', c.status)} &nbsp; <a href="#/parties/${c.client_id}">${esc(nm(c, 'client_name'))}</a>${link ? ` &nbsp; <a class="tag" href="${link}">${esc(lbl('entity_type', c.entity_type))}</a>` : ''}`,
    actions: ed ? `${btn('schedule', tt('جدول الدفعات', 'Payment schedule'), 'calendar', 'btn-primary')}${btn('edit', t('edit'), 'edit')}` : '' })}
    ${finStrip([[tt('قيمة العقد', 'Contract value'), s.value], [tt('شامل الضريبة', 'Incl. VAT') + ` ${s.vat_rate}%`, s.total_amount], [tt('المجدول', 'Scheduled'), s.scheduled], [t('invoiced'), s.invoiced, 'brand'], [t('collected'), s.collected, 'good'], [t('outstanding'), s.outstanding], [tt('نسبة التحصيل', 'Collection rate'), `${s.collection_rate}%`, '', true]])}
    ${Math.round(s.scheduled * 100) !== Math.round(s.value * 100) && o.schedule.length ? `<div class="pill warn mt" style="height:auto;padding:8px 12px;border-radius:10px">${tt('مجموع جدول الدفعات لا يساوي قيمة العقد', 'Schedule total differs from contract value')}: ${money(s.scheduled)} ≠ ${money(s.value)}</div>` : ''}
    <div class="grid g-main mt"><div><div class="card"><div class="card-head"><h3>${ic('calendar')} ${tt('جدول الدفعات', 'Payment schedule')}</h3><span class="muted small" style="margin-inline-start:auto">${tt('المستحقة', 'Due')}: ${s.due_count} · ${tt('المتأخرة', 'Overdue')}: ${s.overdue_count}</span></div>
      ${tableHtml([{ k: 'seq', l: ['#', '#'], type: 'num' }, { k: 'description', l: ['الدفعة', 'Instalment'], main: true, render: (r) => `<b>${esc(r.description)}</b><small>${esc(lbl('schedule_kind', r.kind))}</small>` },
        { k: 'due_date', l: ['الاستحقاق', 'Due'], type: 'date' }, { k: 'amount', l: ['المبلغ', 'Amount'], type: 'money' }, { k: 'state', l: ['الحالة', 'State'], type: 'pill', en: 'schedule_state' },
        { k: 'invoice_number', l: ['الفاتورة', 'Invoice'], render: (r) => (r.invoice_id ? `<a class="ref" href="#/invoices/${r.invoice_id}">${esc(r.invoice_number)}</a><br><small class="muted">${money(r.invoice_paid, { bare: true })} / ${money(r.invoice_total, { bare: true })}</small>` : (can('invoices', 'create') ? `<button class="btn btn-sm" data-sinv="${r.id}">${ic('receipt')}${tt('فوترة', 'Invoice')}</button>` : '—')) }],
        o.schedule, { click: false, rowClass: (r) => (r.state === 'overdue' ? 'row-danger' : ''), empty: ['لا يوجد جدول دفعات — أنشئه يدويًا أو من شروط العقد', 'No schedule yet — build one manually or from the contract terms'] })}</div></div>
      <div><div class="card card-pad">${kv([[t('client'), esc(nm(c, 'client_name'))], [tt('تاريخ التوقيع', 'Signed'), date(c.signed_date)], [tt('المدة', 'Duration'), esc(c.duration_text)], [t('start_date'), date(c.start_date)], [t('end_date'), date(c.end_date)], [t('value'), money(c.value)]])}
        ${c.payment_terms ? `<h4 class="mt mb">${tt('شروط الدفع', 'Payment terms')}</h4><div class="note-box">${esc(c.payment_terms)}</div>` : ''}</div><div id="c-docs" class="mt"></div><div id="c-hist" class="mt"></div></div></div>`;
  if (can('documents')) docsPanel($('#c-docs', el), 'contract', id);
  historyPanel($('#c-hist', el), 'contracts', id);
  on(el, 'click', '[data-act="edit"]', async () => { const p = formModal({ title: t('edit'), fields: contractFields(), values: c, submit: (v) => PUT(`/contracts/${id}`, v) }); setTimeout(() => bindEntitySelect($('.modal'), c), 30); if (await p) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-sinv]', async (e, b) => { if (!(await confirmBox(tt('إصدار فاتورة لهذه الدفعة (مع ضريبة القيمة المضافة)؟', 'Issue an invoice for this instalment (plus VAT)?')))) return; try { const inv = await POST(`/payment_schedule/${b.dataset.sinv}/invoice`, {}); toast(`${t('saved')} — ${inv.number}`); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  on(el, 'click', '[data-act="schedule"]', () => scheduleEditor(c, o.schedule));
}
async function scheduleEditor(c, existing) {
  const rowsInit = existing.length ? existing.map((s) => ({ kind: s.kind, description: s.description, amount: s.amount, due_date: s.due_date || '' }))
    : [['advance', tt('دفعة مقدمة عند التعاقد', 'Advance on signing')], ['milestone', tt('عند تسليم المرحلة الأولى', 'On phase 1 delivery')], ['milestone', tt('عند تسليم المرحلة الثانية', 'On phase 2 delivery')], ['final', tt('عند الإغلاق النهائي', 'On final close-out')]]
      .map(([kind, description]) => ({ kind, description, amount: Math.round(c.value / 4 * 100) / 100, due_date: '' }));
  const row = (r) => `<tr><td><select data-k>${opts('schedule_kind').map(([v, l]) => `<option value="${v}" ${v === r.kind ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></td><td><input data-d value="${esc(r.description)}"></td>
    <td><input data-p type="number" step="0.01" style="width:80px" value="${c.value ? Math.round(r.amount / c.value * 10000) / 100 : ''}"></td><td><input data-a type="number" step="0.01" style="width:130px" value="${r.amount}"></td><td><input data-dt type="date" value="${esc(r.due_date)}"></td><td><button class="btn btn-sm btn-ghost btn-danger" data-rm>${ic('x')}</button></td></tr>`;
  await modal({ title: `${tt('جدول الدفعات', 'Payment schedule')} — ${esc(c.ref)} (${money(c.value)})`, size: 'wide',
    body: `<div class="row mb"><span class="muted small">${tt('توليد سريع:', 'Quick build:')}</span>${[2, 3, 4, 6, 12].map((n) => `<button class="btn btn-sm" data-eq="${n}">${n} ${tt('دفعات متساوية', 'equal')}</button>`).join('')}<button class="btn btn-sm" data-monthly>${tt('شهرية حسب مدة العقد', 'Monthly over contract term')}</button></div>
      <table class="t lines-table"><thead><tr><th>${tt('النوع', 'Type')}</th><th>${tt('الوصف', 'Description')}</th><th>%</th><th>${t('amount')}</th><th>${tt('الاستحقاق', 'Due')}</th><th></th></tr></thead><tbody data-rows>${rowsInit.map(row).join('')}</tbody></table>
      <div class="row mt"><button class="btn btn-sm" data-add>${ic('plus')}${t('add')}</button><span class="spacer"></span><b data-sum></b></div>`,
    foot: `<button class="btn" data-x>${t('cancel')}</button><button class="btn btn-primary" data-ssave>${t('save')}</button>`,
    onOpen: (m, close) => {
      const tb = $('[data-rows]', m);
      const sum = () => { const s = $$('[data-a]', m).reduce((a, i) => a + (Number(i.value) || 0), 0); const ok = Math.abs(s - c.value) < 0.01; $('[data-sum]', m).innerHTML = `${t('total')}: ${money(s)} ${ok ? '✓' : `<span style="color:hsl(var(--bad))">≠ ${money(c.value)}</span>`}`; };
      sum();
      on(m, 'input', '[data-p]', (e, i) => { const a = i.closest('tr').querySelector('[data-a]'); a.value = Math.round(c.value * Number(i.value || 0)) / 100; sum(); });
      on(m, 'input', '[data-a]', (e, i) => { i.closest('tr').querySelector('[data-p]').value = c.value ? Math.round(Number(i.value || 0) / c.value * 10000) / 100 : ''; sum(); });
      on(m, 'click', '[data-rm]', (e, b) => { b.closest('tr').remove(); sum(); });
      on(m, 'click', '[data-add]', () => { tb.insertAdjacentHTML('beforeend', row({ kind: 'milestone', description: '', amount: 0, due_date: '' })); sum(); });
      on(m, 'click', '[data-eq]', (e, b) => { const n = Number(b.dataset.eq); const base = Math.floor(c.value / n * 100) / 100; tb.innerHTML = Array.from({ length: n }, (_, i) => row({ kind: i === 0 ? 'advance' : i === n - 1 ? 'final' : 'milestone', description: `${tt('الدفعة', 'Instalment')} ${i + 1}/${n}`, amount: i === n - 1 ? Math.round((c.value - base * (n - 1)) * 100) / 100 : base, due_date: '' })).join(''); sum(); });
      on(m, 'click', '[data-monthly]', () => { if (!c.start_date || !c.end_date) { toast(tt('حدد تاريخ بداية ونهاية العقد أولًا', 'Set contract start & end dates first'), 'bad'); return; }
        const months = []; let d = c.start_date; while (d <= c.end_date) { months.push(d); const x = new Date(d + 'T00:00'); x.setMonth(x.getMonth() + 1); d = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
        const n = months.length; const base = Math.floor(c.value / n * 100) / 100;
        tb.innerHTML = months.map((due, i) => row({ kind: 'monthly', description: `${tt('دفعة شهرية', 'Monthly')} ${i + 1}/${n}`, amount: i === n - 1 ? Math.round((c.value - base * (n - 1)) * 100) / 100 : base, due_date: due })).join(''); sum(); });
      on(m, 'click', '[data-ssave]', async () => {
        const items = $$('tr', tb).map((tr) => ({ kind: $('[data-k]', tr).value, description: $('[data-d]', tr).value, amount: $('[data-a]', tr).value, due_date: $('[data-dt]', tr).value || null }));
        try { await POST(`/contracts/${c.id}/schedule`, { items }); toast(t('saved')); close(true); window.SSPM_RELOAD(); } catch (err) { fail(err); }
      });
    } });
}

/* ======================= INVOICES ======================= */
export async function createInvoice(prefill = {}, existing) {
  const inv = existing || {};
  const lines = (existing ? existing.lines : prefill.lines) || [{ description: '', qty: 1, unit_price: '' }];
  const lineRow = (l) => `<tr><td><input data-ld value="${esc(l.description)}" placeholder="${tt('وصف الخدمة', 'Service description')}"></td><td><input data-lq type="number" step="0.01" min="0" style="width:80px" value="${l.qty}"></td><td><input data-lp type="number" step="0.01" min="0" style="width:120px" value="${l.unit_price}"></td><td class="n" data-lt></td><td><button class="btn btn-sm btn-ghost btn-danger" data-lrm>${ic('x')}</button></td></tr>`;
  const v0 = { client_id: '', entity_type: 'project', entity_id: '', issue_date: today(), due_date: addDays(today(), Number(S.meta.finance.payment_terms_days || 30)), discount: 0, vat_rate: vatDefault(), notes: '', ...prefill, ...inv };
  return modal({ title: existing ? `${t('edit')} — ${esc(inv.number)}` : tt('فاتورة جديدة', 'New invoice'), size: 'wide',
    body: `<form class="form" onsubmit="return false">
      <div class="field"><label>${t('client')} <span class="req">*</span></label><select name="client_id" ${existing ? 'disabled' : ''}><option value="">—</option>${L.clients().map(([i, l]) => `<option value="${i}" ${String(i) === String(v0.client_id) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="field"><label>${tt('مرتبطة بـ', 'Linked to')} <span class="req">*</span></label><select name="entity_type" ${existing ? 'disabled' : ''}>${[['project', tt('مشروع', 'Project')], ['service', tt('خدمة مستقلة', 'Standalone service')], ['subscription', tt('اشتراك', 'Subscription')], ['tender', tt('مناقصة', 'Tender')], ['other', tt('أخرى', 'Other')]].map(([v, l]) => `<option value="${v}" ${v === v0.entity_type ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="field full" data-k="entity_id"><label>${tt('المشروع / الخدمة', 'Project / service')}</label><select name="entity_id" ${existing ? 'disabled' : ''}></select></div>
      <div class="field"><label>${tt('تاريخ الإصدار', 'Issue date')}</label><input type="date" name="issue_date" value="${v0.issue_date}"></div>
      <div class="field"><label>${t('due_date')}</label><input type="date" name="due_date" value="${v0.due_date}"></div>
      <div class="field full"><table class="t lines-table"><thead><tr><th>${tt('الوصف', 'Description')}</th><th>${tt('الكمية', 'Qty')}</th><th>${tt('السعر', 'Price')}</th><th class="n">${t('total')}</th><th></th></tr></thead><tbody data-lines>${lines.map(lineRow).join('')}</tbody></table>
        <button type="button" class="btn btn-sm mt" data-ladd>${ic('plus')}${tt('بند', 'Line')}</button></div>
      <div class="field"><label>${t('discount')}</label><input type="number" step="0.01" min="0" name="discount" value="${v0.discount}"></div>
      <div class="field"><label>${t('vat')} %</label><input type="number" step="0.01" min="0" name="vat_rate" value="${v0.vat_rate}"></div>
      <div class="field full"><label>${t('notes')}</label><textarea name="notes" rows="2">${esc(v0.notes || '')}</textarea></div>
      ${existing ? '' : `<div class="field full"><label class="check"><input type="checkbox" name="issue" checked> ${tt('إصدار الفاتورة مباشرة (يُخصص لها رقم تسلسلي نهائي)', 'Issue immediately (assigns the final sequential number)')}</label></div>`}
      <div class="field full"><div class="fin-strip" data-tot></div></div></form>`,
    foot: `<button class="btn" data-x>${t('cancel')}</button><button class="btn btn-primary" data-isave>${t('save')}</button>`,
    onOpen: (m, close) => {
      const f = $('form', m); const tb = $('[data-lines]', m);
      const fillEnt = () => { const et = f.entity_type.value; const sel = f.entity_id; $('[data-k="entity_id"]', m).hidden = et === 'other';
        sel.innerHTML = `<option value="">—</option>` + entityOpts(et, f.client_id.value).map(([i, l]) => `<option value="${i}" ${String(i) === String(v0.entity_id) ? 'selected' : ''}>${esc(l)}</option>`).join(''); };
      fillEnt(); f.client_id.addEventListener('change', fillEnt); f.entity_type.addEventListener('change', fillEnt);
      const calc = () => { let sub = 0; $$('tr', tb).forEach((tr) => { const v = (Number($('[data-lq]', tr).value) || 0) * (Number($('[data-lp]', tr).value) || 0); sub += v; $('[data-lt]', tr).innerHTML = money(v, { bare: true }); });
        const disc = Math.min(sub, Number(f.discount.value) || 0); const vat = Math.round((sub - disc) * (Number(f.vat_rate.value) || 0)) / 100;
        $('[data-tot]', m).innerHTML = `<div><span>${t('subtotal')}</span><b>${money(sub, { bare: true })}</b></div><div><span>${t('discount')}</span><b>${money(disc, { bare: true })}</b></div><div><span>${t('vat')}</span><b>${money(vat, { bare: true })}</b></div><div class="brand"><span>${t('grand_total')}</span><b>${money(sub - disc + vat)}</b></div>`; };
      calc(); m.addEventListener('input', calc);
      on(m, 'click', '[data-ladd]', () => { tb.insertAdjacentHTML('beforeend', lineRow({ description: '', qty: 1, unit_price: '' })); calc(); });
      on(m, 'click', '[data-lrm]', (e, b) => { if ($$('tr', tb).length > 1) { b.closest('tr').remove(); calc(); } });
      on(m, 'click', '[data-isave]', async (e, b) => {
        const body = { client_id: f.client_id.value, entity_type: f.entity_type.value, entity_id: f.entity_id.value || null, issue_date: f.issue_date.value, due_date: f.due_date.value, discount: f.discount.value, vat_rate: f.vat_rate.value, notes: f.notes.value,
          lines: $$('tr', tb).map((tr) => ({ description: $('[data-ld]', tr).value, qty: $('[data-lq]', tr).value, unit_price: $('[data-lp]', tr).value })).filter((l) => l.description.trim()), issue: f.issue ? f.issue.checked : undefined };
        b.disabled = true;
        try { const r = existing ? await PUT(`/invoices/${inv.id}`, body) : await POST('/invoices', body); toast(`${t('saved')} — ${r.number}`); close(r); if (!existing) location.hash = `#/invoices/${r.id}`; else window.SSPM_RELOAD(); } catch (err) { fail(err); } finally { b.disabled = false; }
      });
    } });
}
export async function invoices({ el, query }) {
  await listView({ el, query, url: '/invoices', kicker: t('finance'), title: t('invoices'), actions: can('invoices', 'create') ? btn('new', tt('فاتورة جديدة', 'New invoice'), 'plus', 'btn-primary') : '',
    chips: { key: 'status', items: [['open', tt('غير مسددة', 'Unpaid')], ['overdue', tt('متأخرة', 'Overdue')], ...opts('invoice_status').filter(([v]) => v !== 'overdue')] },
    filters: [{ k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }, { k: 'entity_type', l: ['النوع', 'Type'], opts: () => ['project', 'service', 'subscription', 'visit', 'tender', 'other'].map((v) => [v, lbl('entity_type', v)]) }], dates: true,
    cols: [{ k: 'number', l: ['الفاتورة', 'Invoice'], main: true, render: (r) => `<b class="ref">${esc(r.number)}</b><small>${esc(nm(r, 'client_name'))}</small>` },
      { k: 'entity_label', l: ['مرتبطة بـ', 'For'], render: (r) => `<small>${esc(lbl('entity_type', r.entity_type))}${r.entity_label ? ' · ' + esc(r.entity_label) : ''}</small>` },
      { k: 'issue_date', l: ['الإصدار', 'Issued'], type: 'date' }, { k: 'due_date', l: ['الاستحقاق', 'Due'], type: 'date' }, { k: 'total', l: ['الإجمالي', 'Total'], type: 'money' },
      { k: 'paid_amount', l: ['المدفوع', 'Paid'], type: 'money' }, { k: 'balance', l: ['المتبقي', 'Balance'], type: 'money' },
      { k: 'status', l: ['الحالة', 'Status'], render: (r) => (r.is_overdue ? pill('invoice_status', 'overdue') : pill('invoice_status', r.status)) }],
    totals: (rows, sums) => sums && { total: sums.total, paid_amount: sums.paid_amount, balance: sums.balance }, rowClass: (r) => (r.is_overdue ? 'row-danger' : ''),
    onRow: (r) => (location.hash = `#/invoices/${r.id}`), bind: (root) => on(root, 'click', '[data-act="new"]', () => createInvoice()) });
}
export async function invoiceDetail({ el, params, isCurrent }) {
  const id = Number(params[0]); const inv = await GET(`/invoices/${id}`); if (!isCurrent()) return;
  const ed = can('invoices', 'edit'); const st = inv.is_overdue ? 'overdue' : inv.status;
  const link = { project: 'projects', service: 'services', subscription: 'subscriptions', visit: 'visits', tender: 'tenders' }[inv.entity_type];
  el.innerHTML = `${head({ crumbs: [['#/invoices', t('invoices')], [null, inv.number]], kicker: tt('فاتورة ضريبية', 'Tax invoice'), title: `<span class="ref" style="font-size:24px;color:inherit">${esc(inv.number)}</span>`,
    sub: `${pill('invoice_status', st)} &nbsp; <a href="#/parties/${inv.client_id}">${esc(nm(inv, 'client_name'))}</a>${inv.entity_label ? ` &nbsp; <a class="tag" href="#/${link}/${inv.entity_id}">${esc(inv.entity_label)}</a>` : ''}`,
    actions: `${inv.status === 'draft' && ed ? btn('issue', t('issue_invoice'), 'check', 'btn-primary') : ''}${['issued', 'partially_paid'].includes(inv.status) && can('payments', 'create') ? btn('pay', t('record_payment'), 'wallet', 'btn-primary') : ''}
      <a class="btn" href="#/invoices/${id}/print">${ic('printer')}${t('export_pdf')}</a>${ed && inv.status !== 'void' && !inv.payments.some((p) => p.status === 'valid') ? btn('edit', t('edit'), 'edit') : ''}${can('invoices', 'delete') && inv.status !== 'void' ? btn('void', t('void'), 'x', 'btn-ghost btn-danger') : ''}` })}
    ${finStrip([[t('subtotal'), inv.subtotal], [t('discount'), inv.discount], [`${t('vat')} ${inv.vat_rate}%`, inv.vat_amount], [t('grand_total'), inv.total, 'brand'], [tt('المدفوع', 'Paid'), inv.paid_amount, 'good'], [t('balance'), inv.balance, inv.is_overdue ? 'bad' : '']])}
    ${inv.status === 'void' ? `<div class="pill muted mt" style="height:auto;padding:8px 12px;border-radius:10px">${tt('ملغاة', 'Void')}: ${esc(inv.void_reason || '')}</div>` : ''}
    <div class="grid g-main mt"><div>
      <div class="card"><div class="card-head"><h3>${tt('بنود الفاتورة', 'Invoice lines')}</h3></div>${tableHtml([{ k: 'description', l: ['الوصف', 'Description'], main: true }, { k: 'qty', l: ['الكمية', 'Qty'], type: 'num' }, { k: 'unit_price', l: ['السعر', 'Price'], type: 'money' }, { k: 'line_total', l: ['الإجمالي', 'Total'], type: 'money' }], inv.lines, { click: false })}</div>
      <div class="card mt"><div class="card-head"><h3>${ic('wallet')} ${tt('الدفعات المسجلة', 'Recorded payments')}</h3></div>
        ${tableHtml([...paymentCols.filter((c) => c.k !== 'invoice_number'), { k: 'x', l: ['', ''], sort: false, render: (p) => (p.status === 'valid' && can('payments', 'delete') ? `<button class="btn btn-sm btn-ghost btn-danger" data-vp="${p.id}">${t('void')}</button>` : p.void_reason ? `<small class="muted">${esc(p.void_reason)}</small>` : '') }], inv.payments, { click: false, empty: ['لا توجد دفعات — الفاتورة لا تعتبر مدفوعة إلا بعد تسجيل التحصيل الفعلي', 'No payments — an invoice is only paid once a real collection is recorded'] })}</div>
    </div><div>
      <div class="card card-pad">${kv([[tt('رقم الفاتورة', 'Invoice no.'), `<span class="ref">${esc(inv.number)}</span>`], [tt('تاريخ الإصدار', 'Issued'), date(inv.issue_date)], [t('due_date'), date(inv.due_date)], [t('client'), esc(nm(inv, 'client_name'))], [tt('العملة', 'Currency'), inv.currency], inv.client_trn && [tt('الرقم الضريبي للعميل', 'Client TRN'), esc(inv.client_trn)]])}
        ${inv.notes ? `<div class="note-box mt">${esc(inv.notes)}</div>` : ''}</div><div id="i-hist" class="mt"></div></div></div>`;
  historyPanel($('#i-hist', el), 'invoice', id);
  on(el, 'click', '[data-act="issue"]', async () => { if (!(await confirmBox(tt('إصدار الفاتورة؟ سيُخصص لها رقم تسلسلي نهائي.', 'Issue the invoice? A final sequential number will be assigned.')))) return; try { await POST(`/invoices/${id}/issue`); toast(t('saved')); window.SSPM_RELOAD(); } catch (e) { fail(e); } });
  on(el, 'click', '[data-act="pay"]', async () => { if (await recordPayment({ invoice_id: id, client_id: inv.client_id })) window.SSPM_RELOAD(); });
  on(el, 'click', '[data-act="edit"]', () => createInvoice({}, inv));
  on(el, 'click', '[data-act="void"]', async () => { const reason = await confirmBox(tt('إلغاء (إبطال) الفاتورة؟ تبقى محفوظة في السجل.', 'Void this invoice? It stays in the records.'), { danger: true, input: t('reason') }); if (!reason) return; try { await POST(`/invoices/${id}/void`, { reason }); toast(t('saved')); window.SSPM_RELOAD(); } catch (e) { fail(e); } });
  on(el, 'click', '[data-vp]', async (e, b) => { const reason = await confirmBox(tt('إلغاء هذه الدفعة؟ سيُعاد احتساب رصيد الفاتورة ويُحفظ السجل.', 'Void this payment? The balance is recalculated and history kept.'), { danger: true, input: t('reason') }); if (!reason) return; try { await POST(`/payments/${b.dataset.vp}/void`, { reason }); toast(t('saved')); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
}

/* printable A4 tax invoice → browser "Save as PDF" */
export async function invoicePrint({ el, params, isCurrent }) {
  const id = Number(params[0]); const inv = await GET(`/invoices/${id}`); if (!isCurrent()) return;
  const co = S.meta.company; const fin = S.meta.finance;
  const B = (ar, en) => `${ar} <span style="color:#888">|</span> ${en}`;
  el.innerHTML = `<div class="print-bar no-print"><a class="btn" href="#/invoices/${id}">${ic('back')}${t('close')}</a><button class="btn btn-primary" data-print>${ic('printer')}${t('export_pdf')}</button></div>
    <div class="invoice-sheet" dir="${S.lang === 'ar' ? 'rtl' : 'ltr'}">
      ${inv.status === 'paid' ? `<div class="stamp paid">${B('مدفوعة', 'PAID')}</div>` : inv.status === 'void' ? `<div class="stamp void">${B('ملغاة', 'VOID')}</div>` : ''}
      <div class="ih"><div class="row" style="gap:14px;align-items:flex-start"><img src="logo.png" alt="SSPM"><div class="co"><b>${esc(co.name_en)} <span style="color:#F07820">|</span> ${esc(co.name_ar)}</b>${esc(co.legal_name || '')}<br>${esc(co.address_ar)} — ${esc(co.address_en)}<br>
        ${co.phone ? `☎ <span dir="ltr">${esc(co.phone)}</span> · ` : ''}${esc(co.email || '')} · ${esc(co.website || '')}${co.trn ? `<br>${B('الرقم الضريبي', 'TRN')}: <b dir="ltr">${esc(co.trn)}</b>` : ''}</div></div>
        <div class="ttl"><h2>${inv.vat_rate > 0 ? B('فاتورة ضريبية', 'TAX <span>INVOICE</span>') : B('فاتورة', '<span>INVOICE</span>')}</h2><div style="margin-top:8px"><b dir="ltr" style="font-size:15px">${esc(inv.number)}</b></div></div></div>
      <div class="meta"><div class="box"><h4>${B('فاتورة إلى', 'Bill to')}</h4><b>${esc(inv.client_name_ar)}</b>${inv.client_name_en ? `<br><b>${esc(inv.client_name_en)}</b>` : ''}${inv.client_company ? `<br>${esc(inv.client_company)}` : ''}${inv.client_address ? `<br>${esc(inv.client_address)}` : ''}
          ${inv.client_phone ? `<br><span dir="ltr">${esc(inv.client_phone)}</span>` : ''}${inv.client_trn ? `<br>${B('الرقم الضريبي', 'TRN')}: <span dir="ltr">${esc(inv.client_trn)}</span>` : ''}</div>
        <div class="box"><h4>${B('تفاصيل الفاتورة', 'Invoice details')}</h4>
          <div class="row"><span>${B('تاريخ الإصدار', 'Issue date')}</span><span class="spacer"></span><b dir="ltr">${esc(inv.issue_date)}</b></div>
          <div class="row"><span>${B('تاريخ الاستحقاق', 'Due date')}</span><span class="spacer"></span><b dir="ltr">${esc(inv.due_date)}</b></div>
          ${inv.entity_label ? `<div class="row"><span>${B('المرجع', 'Reference')}</span><span class="spacer"></span><b>${esc(inv.entity_label)}</b></div>` : ''}
          <div class="row"><span>${B('العملة', 'Currency')}</span><span class="spacer"></span><b>${esc(inv.currency)}</b></div></div></div>
      <table><thead><tr><th>#</th><th>${B('الوصف', 'Description')}</th><th class="n">${B('الكمية', 'Qty')}</th><th class="n">${B('السعر', 'Unit price')}</th><th class="n">${B('الإجمالي', 'Amount')}</th></tr></thead>
        <tbody>${inv.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.description)}</td><td class="n">${num(l.qty, l.qty % 1 ? 2 : 0)}</td><td class="n">${money(l.unit_price, { bare: true })}</td><td class="n">${money(l.line_total, { bare: true })}</td></tr>`).join('')}</tbody></table>
      <div class="tot"><div><span>${B('المجموع', 'Subtotal')}</span><b>${money(inv.subtotal, { bare: true })}</b></div>${inv.discount ? `<div><span>${B('الخصم', 'Discount')}</span><b>- ${money(inv.discount, { bare: true })}</b></div>` : ''}
        <div><span>${B(`ضريبة القيمة المضافة ${inv.vat_rate}%`, `VAT ${inv.vat_rate}%`)}</span><b>${money(inv.vat_amount, { bare: true })}</b></div>
        <div class="grand"><span>${B('الإجمالي المستحق', 'Total')} (${esc(inv.currency)})</span><b>${money(inv.total, { bare: true })}</b></div>
        ${inv.paid_amount ? `<div><span>${B('المدفوع', 'Paid')}</span><b>${money(inv.paid_amount, { bare: true })}</b></div><div><span>${B('الرصيد المتبقي', 'Balance due')}</span><b>${money(inv.balance, { bare: true })}</b></div>` : ''}</div>
      ${inv.notes ? `<div class="box" style="margin-top:16px"><h4>${B('ملاحظات', 'Notes')}</h4>${esc(inv.notes)}</div>` : ''}
      ${co.bank_details ? `<div class="box" style="margin-top:12px"><h4>${B('بيانات التحويل البنكي', 'Bank details')}</h4><div style="white-space:pre-wrap">${esc(co.bank_details)}</div></div>` : ''}
      <div class="foot">${esc(fin.invoice_terms_ar || '')}<br>${esc(fin.invoice_terms_en || '')}<br><br><b>${esc(co.name_en)}</b> — ${esc(co.tagline || '')}</div>
      <div class="bar"></div></div>`;
  on(el, 'click', '[data-print]', () => printPage(document.title));
}

/* ======================= PAYMENTS ======================= */
export async function recordPayment(prefill = {}) {
  const key = uid();
  let invs = [];
  const loadInv = async (cid) => { invs = (await GET(`/invoices${qs({ status: 'open', client_id: cid, entity_type: prefill.entity_type, entity_id: prefill.entity_id, limit: 500 })}`)).rows; return invs; };
  if (prefill.invoice_id) { const one = await GET(`/invoices/${prefill.invoice_id}`); invs = [one]; prefill.client_id = one.client_id; } else if (prefill.client_id) await loadInv(prefill.client_id);
  let proof = null;
  return modal({ title: t('record_payment'), body: `<form class="form" onsubmit="return false">
      <div class="field"><label>${t('client')} <span class="req">*</span></label><select name="client_id">${prefill.invoice_id ? '' : '<option value="">—</option>'}${L.clients().filter(([i]) => !prefill.invoice_id || String(i) === String(prefill.client_id)).map(([i, l]) => `<option value="${i}" ${String(i) === String(prefill.client_id) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="field"><label>${tt('الفاتورة / الاستحقاق', 'Invoice / due')} <span class="req">*</span></label><select name="invoice_id"></select></div>
      <div class="field full" data-bal></div>
      <div class="field"><label>${tt('المبلغ المدفوع', 'Amount paid')} <span class="req">*</span></label><input name="amount" type="number" step="0.01" min="0.01"></div>
      <div class="field"><label>${tt('تاريخ الدفع', 'Payment date')} <span class="req">*</span></label><input name="paid_at" type="date" value="${today()}" max="${today()}"></div>
      <div class="field"><label>${tt('طريقة الدفع', 'Method')}</label><select name="method">${opts('method').map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></div>
      <div class="field"><label>${tt('رقم التحويل / الشيك / المرجع', 'Transfer / cheque / reference no.')}</label><input name="reference" dir="ltr"></div>
      <div class="field full"><label>${t('notes')}</label><textarea name="notes" rows="2"></textarea></div>
      <div class="field full"><label>${tt('إثبات الدفع (اختياري)', 'Proof of payment (optional)')}</label><div class="row"><button type="button" class="btn btn-sm" data-proof>${ic('upload')}${tt('إرفاق ملف', 'Attach file')}</button><span class="muted small" data-proofname></span></div></div>
    </form>`, foot: `<button class="btn" data-x>${t('cancel')}</button><button class="btn btn-primary" data-psave>${t('save')}</button>`,
  onOpen: (m, close) => {
    const f = $('form', m);
    const fillInv = () => { f.invoice_id.innerHTML = invs.length ? invs.map((i) => `<option value="${i.id}" data-bal="${i.balance}">${esc(i.number)} — ${tt('متبقي', 'balance')} ${money(i.balance, { bare: true })} — ${tt('استحقاق', 'due')} ${esc(i.due_date)}</option>`).join('') : `<option value="">${tt('لا توجد فواتير مفتوحة لهذا العميل', 'No open invoices for this client')}</option>`; upd(); };
    const upd = () => { const o = f.invoice_id.selectedOptions[0]; const bal = o ? Number(o.dataset.bal) : 0; $('[data-bal]', m).innerHTML = o && o.value ? `<div class="fin-strip"><div><span>${t('balance')}</span><b>${money(bal)}</b></div></div>` : ''; if (o && o.value) f.amount.value = bal; f.amount.max = bal; };
    fillInv(); f.invoice_id.addEventListener('change', upd);
    f.client_id.addEventListener('change', async () => { await loadInv(f.client_id.value); fillInv(); });
    on(m, 'click', '[data-proof]', async () => { proof = await pickFile('.pdf,.jpg,.jpeg,.png,.webp,.heic'); $('[data-proofname]', m).textContent = proof ? proof.name : ''; });
    on(m, 'click', '[data-psave]', async (e, b) => {
      if (!f.invoice_id.value || !(Number(f.amount.value) > 0)) { toast(errMsgReq(), 'bad'); return; }
      b.disabled = true;
      try {
        let proof_document_id = null;
        if (proof) { const d = await uploadDoc(proof, { entity_type: 'invoice', entity_id: f.invoice_id.value, category: 'payment_proof', title: `${tt('إثبات دفع', 'Payment proof')} ${f.reference.value || ''}` }); proof_document_id = d.id; }
        const r = await POST('/payments', { invoice_id: f.invoice_id.value, client_id: f.client_id.value, amount: f.amount.value, paid_at: f.paid_at.value, method: f.method.value, reference: f.reference.value, notes: f.notes.value, proof_document_id, idempotency_key: key });
        toast(r.duplicate ? tt('هذه الدفعة مسجلة مسبقًا — لم تُحتسب مرتين', 'Already recorded — not counted twice') : `${t('saved')} — ${r.payment.ref} · ${tt('المتبقي', 'Balance')} ${money(r.invoice.balance, { bare: true })}`);
        close(r);
      } catch (err) { fail(err); } finally { b.disabled = false; }
    });
  } });
}
const errMsgReq = () => tt('اختر الفاتورة وأدخل المبلغ', 'Select an invoice and enter the amount');
export async function payments({ el, query }) {
  await listView({ el, query, url: '/payments', kicker: t('finance'), title: t('payments'), sub: tt('كل دفعة مرتبطة بفاتورة أو استحقاق مالي، مع منع الاحتساب المزدوج وسجل كامل للتعديلات', 'Every payment is tied to an invoice/due, with double-count prevention and a full change log'),
    actions: can('payments', 'create') ? btn('new', t('record_payment'), 'plus', 'btn-primary') : '',
    chips: { key: 'status', items: opts('payment_status') }, filters: [{ k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }, { k: 'method', l: ['الطريقة', 'Method'], opts: () => opts('method') }], dates: true,
    cols: [{ k: 'ref', l: ['السند', 'Receipt'], main: true, render: (r) => `<b class="ref">${esc(r.ref)}</b><small>${esc(nm(r, 'client_name'))}</small>` }, ...paymentCols.slice(1), { k: 'created_by_name', l: ['سجّلها', 'By'] }],
    totals: (rows, sums) => sums && { amount: sums.amount }, rowClass: (r) => (r.status === 'void' ? 'muted' : ''),
    onRow: (r) => (location.hash = `#/invoices/${r.invoice_id}`), bind: (root, reload) => on(root, 'click', '[data-act="new"]', async () => { if (await recordPayment()) reload(); }) });
}

/* ======================= EXPENSES ======================= */
const expenseFields = () => [
  { k: 'spent_at', l: ['التاريخ', 'Date'], type: 'date', req: true, dflt: today() }, { k: 'category', l: ['التصنيف', 'Category'], type: 'select', req: true, opts: L.ecats, dflt: 'other' },
  { k: 'description', l: ['الوصف', 'Description'], req: true, full: true }, { k: 'amount', l: ['المبلغ', 'Amount'], type: 'money', req: true }, { k: 'vat_amount', l: ['ضريبة مدخلات', 'Input VAT'], type: 'money' },
  { k: 'entity_type', l: ['تحميل على', 'Charge to'], type: 'select', opts: () => [['project', tt('مشروع', 'Project')], ['service', tt('خدمة', 'Service')], ['subscription', tt('اشتراك', 'Subscription')]] },
  { k: 'entity_id', l: ['المشروع / الخدمة', 'Project / service'], type: 'select', opts: () => [], show: (v) => !!v.entity_type },
  { k: 'supplier_id', l: ['المورد', 'Supplier'], type: 'select', opts: () => [...L.suppliers(), ...L.contractors()] }, { k: 'method', l: ['طريقة الدفع', 'Method'], type: 'select', opts: () => opts('method') },
  { k: 'reference', l: ['المرجع', 'Reference'] }, { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea', rows: 2 },
];
export async function createExpense(prefill = {}, existing) {
  const p = formModal({ title: existing ? t('edit') : tt('مصروف جديد', 'New expense'), fields: expenseFields(), values: existing || prefill, submit: (v) => (existing ? PUT(`/expenses/${existing.id}`, v) : POST('/expenses', v)) });
  setTimeout(() => { const m = $('.modal'); if (m) bindEntitySelect(m, existing || prefill); }, 30);
  const r = await p; if (r) toast(t('saved')); return r;
}
export async function expenses({ el, query }) {
  await listView({ el, query, url: '/expenses', kicker: t('finance'), title: t('expenses'), sub: tt('تُستخدم في حساب الربحية والتدفقات النقدية', 'Used for profitability & cash-flow'),
    actions: can('expenses', 'create') ? btn('new', tt('مصروف جديد', 'New expense'), 'plus', 'btn-primary') : '',
    filters: [{ k: 'category', l: ['التصنيف', 'Category'], opts: L.ecats }, { k: 'entity_type', l: ['محمّل على', 'Charged to'], opts: () => [['project', tt('مشروع', 'Project')], ['service', tt('خدمة', 'Service')], ['subscription', tt('اشتراك', 'Subscription')]] }], dates: true,
    cols: [{ k: 'spent_at', l: ['التاريخ', 'Date'], type: 'date' }, { k: 'description', l: ['الوصف', 'Description'], main: true, render: (r) => `<b>${esc(r.description)}</b><small>${esc(r.ref)} · ${esc(ecat(r.category))}</small>` },
      { k: 'entity_ref', l: ['محمّل على', 'Charged to'], type: 'ref' }, { k: 'supplier_name', l: ['المورد', 'Supplier'] }, { k: 'amount', l: ['المبلغ', 'Amount'], type: 'money' }, { k: 'vat_amount', l: ['الضريبة', 'VAT'], type: 'money' }],
    totals: (rows) => ({ amount: rows.reduce((s, r) => s + r.amount, 0), vat_amount: rows.reduce((s, r) => s + r.vat_amount, 0) }),
    onRow: async (r) => { if (can('expenses', 'edit') && (await createExpense({}, r))) window.SSPM_RELOAD(); },
    bind: (root, reload) => on(root, 'click', '[data-act="new"]', async () => { if (await createExpense()) reload(); }) });
}
