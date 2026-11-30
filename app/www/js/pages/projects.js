import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, qs, money, date, num, pill, lbl, opts, progressBar, formModal, confirmBox, modal, refreshLookups, L, ptype, stype, tableHtml, today, addDays } from '../core.js';
import { head, btn, listView, tabs, finStrip, invoiceCols, paymentCols, miniTable, bindRowLinks, docsPanel, historyPanel, tasksPanel, kv } from './common.js';

export const projectFields = (isNew) => [
  { k: 'name_ar', l: ['اسم المشروع (عربي)', 'Project name (Arabic)'], req: true }, { k: 'name_en', l: ['اسم المشروع (إنجليزي)', 'Project name (English)'], dir: 'ltr' },
  { k: 'client_id', l: ['العميل', 'Client'], type: 'select', req: true, opts: L.clients }, { k: 'project_type', l: ['نوع المشروع', 'Project type'], type: 'select', opts: L.ptypes },
  { k: 'location', l: ['موقع المشروع', 'Location'] }, { k: 'status', l: ['حالة المشروع', 'Status'], type: 'select', req: true, opts: () => opts('project_status'), dflt: 'planning' },
  { k: 'start_date', l: ['تاريخ البداية', 'Start date'], type: 'date', dflt: today() }, { k: 'end_date', l: ['التاريخ المتوقع للانتهاء', 'Expected end date'], type: 'date' },
  { k: 'manager_id', l: ['مدير المشروع', 'Project manager'], type: 'select', opts: L.users }, { k: 'contract_value', l: ['قيمة العقد (بدون ضريبة)', 'Contract value (excl. VAT)'], type: 'money' },
  { k: 'member_ids', l: ['أعضاء فريق العمل', 'Team members'], type: 'multi', opts: L.users, full: true, hint: ['اضغط Ctrl/⌘ لاختيار أكثر من عضو', 'Hold Ctrl/⌘ to select several'] },
  isNew ? { k: 'template_id', l: ['قالب المراحل', 'Phase template'], type: 'select', opts: L.templates, full: true, hint: ['يمكنك تعديل/حذف/إضافة المراحل لاحقًا', 'Phases can be edited, removed or added later'] } : null,
  { k: 'description', l: ['وصف المشروع', 'Description'], type: 'textarea' },
].filter(Boolean);

export async function create(prefill = {}) {
  const r = await formModal({ title: tt('مشروع جديد', 'New project'), fields: projectFields(true), values: { template_id: S.lookups.phase_templates[0]?.id, ...prefill }, submit: (v) => POST('/projects', v) });
  if (r) { await refreshLookups(); toast(t('saved')); location.hash = `#/projects/${r.id}`; }
  return r;
}

export async function list({ el, query }) {
  await listView({ el, query, url: '/projects', kicker: tt('إدارة المشاريع', 'Project management'), title: t('projects'), sub: tt('المشاريع الهندسية ومشاريع الإشراف والإدارة', 'Engineering, supervision & management projects'),
    actions: can('projects', 'create') ? btn('new', tt('مشروع جديد', 'New project'), 'plus', 'btn-primary') : '',
    chips: { key: 'status', items: [...opts('project_status'), ['__delayed', tt('متأخرة', 'Delayed')]], map: (v) => (v === '__delayed' ? { delayed: 1 } : { status: v }) },
    filters: [{ k: 'client_id', l: ['العميل', 'Client'], opts: L.clients }, { k: 'manager_id', l: ['المدير', 'Manager'], opts: L.users }, { k: 'project_type', l: ['النوع', 'Type'], opts: L.ptypes }],
    defaults: query.delayed ? { delayed: 1 } : {}, dates: true,
    cols: [
      { k: 'name_ar', l: ['المشروع', 'Project'], main: true, render: (r) => `<b>${esc(nm(r))}</b><small>${esc(r.ref)} · ${esc(ptype(r.project_type))}${r.location ? ' · ' + esc(r.location) : ''}</small>` },
      { k: 'client_name_ar', l: ['العميل', 'Client'], render: (r) => esc(nm(r, 'client_name')) }, { k: 'manager_name', l: ['المدير', 'Manager'] },
      { k: 'status', l: ['الحالة', 'Status'], render: (r) => `${pill('project_status', r.status)} ${r.is_delayed ? `<span class="pill bad">${tt('متأخر', 'Late')}</span>` : ''}` },
      { k: 'progress', l: ['الإنجاز', 'Progress'], type: 'progress' }, { k: 'end_date', l: ['الانتهاء', 'End'], type: 'date' },
      { k: 'contract_value', l: ['قيمة العقد', 'Contract'], type: 'money' }, { k: 'collected', l: ['المحصل', 'Collected'], type: 'money' },
    ],
    rowClass: (r) => (r.is_delayed ? 'row-danger' : ''), onRow: (r) => (location.hash = `#/projects/${r.id}`),
    bind: (root) => on(root, 'click', '[data-act="new"]', () => create()) });
}

/* ================= detail ================= */
export async function detail({ el, params, isCurrent }) {
  const id = Number(params[0]); const tab = params[1] || 'overview';
  const o = await GET(`/projects/${id}/overview`); if (!isCurrent()) return;
  const p = o.project; const base = `#/projects/${id}`;
  const canEdit = can('projects', 'edit');
  el.innerHTML = `${head({ crumbs: [['#/projects', t('projects')], [null, p.ref]], kicker: `${p.ref} · ${ptype(p.project_type)}`, title: esc(nm(p)),
    sub: `${pill('project_status', p.status)} ${p.is_delayed ? `<span class="pill bad">${tt('متأخر عن الموعد', 'Behind schedule')}</span>` : ''} &nbsp; <a href="#/parties/${p.client_id}">${ic('building', '').replace('<svg', '<svg style="width:15px;height:15px;vertical-align:-3px"')} ${esc(nm(p, 'client_name'))}</a>${o.service ? ` &nbsp; <span class="tag">${tt('محوّل من خدمة', 'Converted from service')} <a class="ref" href="#/services/${o.service.id}">&nbsp;${esc(o.service.ref)}</a></span>` : ''}`,
    actions: `${canEdit ? btn('edit', t('edit'), 'edit') : ''}${can('invoices', 'create') ? btn('invoice', t('create_invoice'), 'receipt') : ''}${can('projects', 'delete') ? btn('archive', t('archive'), 'trash', 'btn-ghost btn-danger') : ''}` })}
    ${tabs(base, [['overview', t('overview')], ['phases', t('phases'), o.phases.length], can('tasks') && ['tasks', t('tasks'), o.tasks.length], o.financials && ['finance', t('finance')], can('documents') && ['documents', t('documents')], ['history', t('history')]], tab)}
    <div id="tab"></div>`;
  const T = $('#tab', el);
  on(el, 'click', '[data-act="edit"]', async () => { const r = await formModal({ title: t('edit'), fields: projectFields(false), values: { ...p, member_ids: o.members.map((m) => m.id) }, submit: (v) => PUT(`/projects/${id}`, v) }); if (r) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(el, 'click', '[data-act="archive"]', async () => { if (!(await confirmBox(tt('سيتم أرشفة المشروع. الفواتير والدفعات المرتبطة لن تُحذف أبدًا.', 'The project will be archived. Linked invoices & payments are never deleted.'), { danger: true }))) return; try { await DEL(`/projects/${id}`); location.hash = '#/projects'; } catch (e) { fail(e); } });
  on(el, 'click', '[data-act="invoice"]', async () => { const F = await import('./finance.js'); if (await F.createInvoice({ client_id: p.client_id, entity_type: 'project', entity_id: id })) window.SSPM_RELOAD(); });

  if (tab === 'overview') {
    const f = o.financials;
    const phasesDone = o.phases.filter((x) => x.status === 'done').length;
    const cur = o.phases.find((x) => x.status === 'in_progress') || o.phases.find((x) => x.status !== 'done');
    T.innerHTML = `<div class="grid g-main"><div>
        <div class="card card-pad"><div class="row mb"><h3>${t('progress')}</h3><span class="spacer"></span><b style="font:800 24px var(--font-display)">${num(p.progress, 0)}%</b></div>${progressBar(p.progress)}
          <div class="row mt muted small"><span>${phasesDone}/${o.phases.length} ${tt('مرحلة منجزة', 'phases done')}</span><span class="spacer"></span>${cur ? `<span>${tt('المرحلة الحالية', 'Current')}: <b>${esc(nm(cur))}</b></span>` : ''}</div></div>
        <div class="card card-pad mt">${kv([[tt('رقم المشروع', 'Project no.'), `<span class="ref">${esc(p.ref)}</span>`], [t('client'), esc(nm(p, 'client_name'))], [t('location'), esc(p.location)], [t('type'), esc(ptype(p.project_type))],
          [t('start_date'), date(p.start_date)], [tt('الانتهاء المتوقع', 'Expected end'), date(p.end_date)], p.actual_end_date && [tt('الانتهاء الفعلي', 'Actual end'), date(p.actual_end_date)], [t('manager'), esc(p.manager_name)],
          [t('contract_value'), money(p.contract_value)], [t('team'), o.members.map((m) => esc(nm(m))).join('، ') || '—']])}
          ${p.description ? `<div class="note-box mt">${esc(p.description)}</div>` : ''}</div>
        ${o.tenders.length ? `<div class="card mt"><div class="card-head"><h3>${ic('gavel')} ${t('tenders')}</h3></div>${miniTable([{ k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'title', l: ['المناقصة', 'Tender'], main: true }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'tender_status' }, { k: 'bids_count', l: ['العروض', 'Bids'], type: 'num' }], o.tenders, (r) => `#/tenders/${r.id}`)}</div>` : ''}
      </div><div>
        ${f ? `<div class="card"><div class="card-head"><h3>${ic('money')} ${t('finance')}</h3><a class="btn btn-ghost btn-sm" style="margin-inline-start:auto" href="${base}/finance">${t('details')}</a></div><div class="card-body">
          ${kv([[t('contract_value'), money(f.contract_value)], [tt('شامل الضريبة', 'Incl. VAT'), money(f.total_amount)], [t('invoiced'), money(f.invoiced)], [t('collected'), money(f.collected)], [t('outstanding'), money(f.outstanding)], [t('overdue'), f.overdue ? `<span style="color:hsl(var(--bad))">${money(f.overdue)}</span>` : money(0)]])}
          <div class="mt">${tt('نسبة التحصيل', 'Collection rate')}${progressBar(f.collection_rate)}</div></div></div>` : ''}
        <div class="card mt"><div class="card-head"><h3>${ic('pin')} ${t('visits')}</h3></div>${o.visits.length ? o.visits.slice(0, 6).map((v) => `<a class="list-item" href="#/visits/${v.id}">${pill('visit_status', v.status)}<div class="grow"><b>${date(v.scheduled_at)}</b><small class="muted">${esc(v.engineer_name || '')}</small></div></a>`).join('') : `<div class="empty">${t('no_data')}</div>`}</div>
      </div></div>`;
    on(T, 'click', 'tr[data-href]', (e, tr) => (location.hash = tr.dataset.href));
  }

  if (tab === 'phases') await phasesTab(T, p, o.phases, canEdit);
  if (tab === 'tasks') await tasksPanel(T, 'project', id, o.phases);
  if (tab === 'documents') await docsPanel(T, 'project', id);
  if (tab === 'history') await historyPanel(T, 'projects', id);
  if (tab === 'finance') {
    const f = o.financials;
    T.innerHTML = `${finStrip([[t('contract_value'), f.contract_value], [tt('شامل الضريبة', 'Incl. VAT'), f.total_amount], [t('invoiced'), f.invoiced, 'brand'], [t('collected'), f.collected, 'good'], [t('outstanding'), f.outstanding], [t('overdue'), f.overdue, f.overdue ? 'bad' : ''], [t('expenses'), f.expenses], [tt('صافي الربح', 'Net profit'), f.profit, f.profit >= 0 ? 'good' : 'bad']])}
      <div class="card mt"><div class="card-head"><h3>${ic('contract')} ${t('contracts')}</h3><div class="actions">${can('contracts', 'create') ? btn('ncontract', tt('عقد جديد', 'New contract'), 'plus', 'btn-sm') : ''}</div></div>
        ${miniTable([{ k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'title', l: ['العقد', 'Contract'], main: true }, { k: 'value', l: ['القيمة', 'Value'], type: 'money' }, { k: 'signed_date', l: ['التوقيع', 'Signed'], type: 'date' }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'contract_status' }], o.contracts, (r) => `#/contracts/${r.id}`)}</div>
      <div class="card mt"><div class="card-head"><h3>${ic('receipt')} ${t('invoices')}</h3><div class="actions">${can('invoices', 'create') ? btn('invoice', t('create_invoice'), 'plus', 'btn-sm') : ''}${can('payments', 'create') ? btn('pay', t('record_payment'), 'wallet', 'btn-sm btn-primary') : ''}</div></div>${miniTable(invoiceCols, o.invoices, (r) => `#/invoices/${r.id}`)}</div>
      <div class="card mt"><div class="card-head"><h3>${ic('wallet')} ${t('payments')}</h3></div>${miniTable(paymentCols, o.payments, null)}</div>
      ${can('expenses') ? `<div class="card mt"><div class="card-head"><h3>${ic('expense')} ${t('expenses')}</h3><div class="actions">${can('expenses', 'create') ? btn('nexp', tt('مصروف', 'Expense'), 'plus', 'btn-sm') : ''}</div></div>${miniTable([{ k: 'ref', l: ['المرجع', 'Ref'], type: 'ref' }, { k: 'spent_at', l: ['التاريخ', 'Date'], type: 'date' }, { k: 'description', l: ['الوصف', 'Description'], main: true }, { k: 'amount', l: ['المبلغ', 'Amount'], type: 'money' }], o.expenses, null)}</div>` : ''}`;
    bindRowLinks(T);
    const F = await import('./finance.js');
    on(T, 'click', '[data-act="ncontract"]', async () => { if (await F.createContract({ client_id: p.client_id, entity_type: 'project', entity_id: id, value: p.contract_value, title: tt('عقد ', 'Contract — ') + nm(p), start_date: p.start_date, end_date: p.end_date })) window.SSPM_RELOAD(); });
    on(T, 'click', '[data-act="pay"]', async () => { if (await F.recordPayment({ client_id: p.client_id, entity_type: 'project', entity_id: id })) window.SSPM_RELOAD(); });
    on(T, 'click', '[data-act="nexp"]', async () => { if (await F.createExpense({ entity_type: 'project', entity_id: id })) window.SSPM_RELOAD(); });
  }
}

/* ================= phases ================= */
const phaseFields = () => [
  { k: 'name_ar', l: ['اسم المرحلة (عربي)', 'Phase name (Arabic)'], req: true }, { k: 'name_en', l: ['اسم المرحلة (إنجليزي)', 'Phase name (English)'], dir: 'ltr' },
  { k: 'start_date', l: ['تاريخ البداية', 'Start'], type: 'date' }, { k: 'end_date', l: ['تاريخ النهاية', 'End'], type: 'date' },
  { k: 'owner_id', l: ['المسؤول عن التنفيذ', 'Owner'], type: 'select', opts: L.users }, { k: 'status', l: ['حالة المرحلة', 'Status'], type: 'select', req: true, opts: () => opts('phase_status'), dflt: 'pending' },
  { k: 'progress', l: ['نسبة الإنجاز %', 'Progress %'], type: 'number', min: 0, max: 100, dflt: 0 }, { k: 'weight', l: ['الوزن النسبي', 'Weight'], type: 'number', step: 0.5, min: 0, dflt: 1, hint: ['يُستخدم لحساب نسبة إنجاز المشروع', 'Used for weighted project progress'] },
  { k: 'cost', l: ['التكلفة المرتبطة', 'Related cost'], type: 'money' }, { k: 'notes', l: ['ملاحظات', 'Notes'], type: 'textarea' },
];
async function phasesTab(T, p, phases, canEdit) {
  const view = sessionStorage.getItem('sspm_phview') || 'timeline';
  T.innerHTML = `<div class="row mb"><div class="btn-group">${[['timeline', t('timeline'), 'list'], ['kanban', t('kanban'), 'grid'], ['gantt', t('gantt'), 'chart']].map(([k, l]) => `<button data-v="${k}" class="${k === view ? 'on' : ''}">${esc(l)}</button>`).join('')}</div><span class="spacer"></span>
    ${canEdit ? `${S.lookups.phase_templates.length ? btn('tpl', tt('إضافة من قالب', 'Add from template'), 'layers', 'btn-sm') : ''}${btn('nphase', tt('مرحلة جديدة', 'New phase'), 'plus', 'btn-sm btn-primary')}` : ''}</div><div id="pv"></div>`;
  const pv = $('#pv', T);
  const draw = (v) => {
    sessionStorage.setItem('sspm_phview', v); $$('[data-v]', T).forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    if (!phases.length) { pv.innerHTML = `<div class="card empty">${ic('layers')}<b>${tt('لا توجد مراحل', 'No phases yet')}</b>${tt('أضف مراحل مخصصة أو استخدم قالبًا جاهزًا', 'Add custom phases or use a template')}</div>`; return; }
    if (v === 'timeline') pv.innerHTML = `<div class="timeline">${phases.map((ph) => { const late = ph.end_date && ph.end_date < S.meta.today && ph.status !== 'done'; return `<div class="tl-item ${ph.status}"><div class="tl-card"><span class="tl-num">${String(ph.seq).padStart(2, '0')}</span>
        <div class="grow"><b>${esc(nm(ph))}</b><small class="muted">${date(ph.start_date)} → ${date(ph.end_date)} · ${esc(ph.owner_name || tt('بدون مسؤول', 'Unassigned'))}${ph.tasks_count ? ` · ${ph.tasks_done}/${ph.tasks_count} ${tt('مهام', 'tasks')}` : ''}${ph.cost ? ` · ${money(ph.cost)}` : ''}</small></div>
        ${late ? `<span class="pill bad">${tt('متأخرة', 'Late')}</span>` : ''}
        ${canEdit ? `<select data-pst="${ph.id}" class="btn btn-sm">${opts('phase_status').map(([s, l]) => `<option value="${s}" ${s === ph.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : pill('phase_status', ph.status)}
        <div style="width:150px">${progressBar(ph.progress)}</div>
        ${canEdit ? `<button class="btn btn-sm btn-ghost" data-ped="${ph.id}">${ic('edit')}</button><button class="btn btn-sm btn-ghost btn-danger" data-pdel="${ph.id}">${ic('trash')}</button>` : ''}</div>
        ${ph.notes ? `<div class="muted small" style="padding:6px 14px">${esc(ph.notes)}</div>` : ''}</div>`; }).join('')}</div>`;
    if (v === 'kanban') pv.innerHTML = `<div class="kanban">${opts('phase_status').map(([s, l]) => { const items = phases.filter((x) => x.status === s); return `<div class="kcol" data-col="${s}"><h4>${pill('phase_status', s)}<span class="n">${items.length}</span></h4>
        ${items.map((ph) => `<div class="kcard" draggable="${canEdit}" data-kid="${ph.id}"><b>${String(ph.seq).padStart(2, '0')} · ${esc(nm(ph))}</b>${progressBar(ph.progress)}<div class="meta mt">${ph.end_date ? `${ic('calendar').replace('<svg', '<svg style="width:13px;height:13px"')} ${date(ph.end_date)}` : ''} ${ph.owner_name ? `· ${esc(ph.owner_name)}` : ''}</div></div>`).join('')}</div>`; }).join('')}</div>`;
    if (v === 'gantt') pv.innerHTML = gantt(phases, p);
  };
  draw(view);
  on(T, 'click', '[data-v]', (e, b) => draw(b.dataset.v));
  on(T, 'change', '[data-pst]', async (e, s) => { try { await PUT(`/phases/${s.dataset.pst}`, { status: s.value }); toast(t('saved')); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  on(T, 'click', '[data-ped]', async (e, b) => { const ph = phases.find((x) => x.id === Number(b.dataset.ped)); if (await formModal({ title: `${t('edit')} — ${esc(nm(ph))}`, fields: phaseFields(), values: ph, submit: (v) => PUT(`/phases/${ph.id}`, v) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(T, 'click', '[data-pdel]', async (e, b) => { if (!(await confirmBox(t('are_you_sure'), { danger: true }))) return; try { await DEL(`/phases/${b.dataset.pdel}`); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  on(T, 'click', '[data-act="nphase"]', async () => { if (await formModal({ title: tt('مرحلة جديدة', 'New phase'), fields: phaseFields(), submit: (v) => POST('/phases', { ...v, project_id: p.id }) })) { toast(t('saved')); window.SSPM_RELOAD(); } });
  on(T, 'click', '[data-act="tpl"]', async () => {
    const r = await formModal({ title: tt('إضافة مراحل من قالب', 'Add phases from template'), size: 'narrow', fields: [{ k: 'template_id', l: ['القالب', 'Template'], type: 'select', req: true, opts: L.templates, full: true }, { k: 'start_date', l: ['تاريخ البداية', 'Start date'], type: 'date', full: true, dflt: p.start_date }],
      submit: (v) => POST(`/projects/${p.id}/apply-template`, v) });
    if (r) { toast(t('saved')); window.SSPM_RELOAD(); }
  });
  /* kanban drag & drop */
  let drag = null;
  on(T, 'dragstart', '.kcard', (e, c) => { drag = c.dataset.kid; e.dataTransfer.effectAllowed = 'move'; });
  on(T, 'dragover', '.kcol', (e, c) => { e.preventDefault(); c.classList.add('drop'); });
  on(T, 'dragleave', '.kcol', (e, c) => c.classList.remove('drop'));
  on(T, 'drop', '.kcol', async (e, c) => { e.preventDefault(); c.classList.remove('drop'); if (!drag) return; try { await PUT(`/phases/${drag}`, { status: c.dataset.col }); toast(t('saved')); window.SSPM_RELOAD(); } catch (err) { fail(err); } });
  on(T, 'click', '.kcard', (e, c) => { const ph = phases.find((x) => x.id === Number(c.dataset.kid)); if (canEdit) formModal({ title: esc(nm(ph)), fields: phaseFields(), values: ph, submit: (v) => PUT(`/phases/${ph.id}`, v) }).then((r) => r && window.SSPM_RELOAD()); });
}

function gantt(phases, p) {
  const ds = phases.flatMap((x) => [x.start_date, x.end_date]).concat([p.start_date, p.end_date]).filter(Boolean).sort();
  if (!ds.length) return `<div class="card empty">${tt('حدد تواريخ المراحل لعرض مخطط جانت', 'Set phase dates to see the Gantt chart')}</div>`;
  const start = new Date(ds[0].slice(0, 7) + '-01T00:00'); const endD = new Date(ds[ds.length - 1] + 'T00:00'); const end = new Date(endD.getFullYear(), endD.getMonth() + 1, 1);
  const span = (end - start) / 864e5; const pos = (s) => ((new Date(s + 'T00:00') - start) / 864e5 / span) * 100;
  const months = []; for (let d = new Date(start); d < end; d.setMonth(d.getMonth() + 1)) months.push(new Date(d));
  const side = S.lang === 'ar' ? 'right' : 'left';
  const todayPos = pos(S.meta.today);
  return `<div class="gantt"><div class="gantt-inner">
    <div class="g-row g-head"><div class="g-label">${t('phases')}</div><div class="g-track">${months.map((m) => `<span>${m.toLocaleString(S.lang === 'en' ? 'en' : 'ar', { month: 'short' })} ${String(m.getFullYear()).slice(2)}</span>`).join('')}</div></div>
    ${phases.map((ph) => { const s = ph.start_date || ph.end_date; const e = ph.end_date || ph.start_date; const late = e && e < S.meta.today && ph.status !== 'done';
      return `<div class="g-row"><div class="g-label" title="${esc(nm(ph))}">${String(ph.seq).padStart(2, '0')} · ${esc(nm(ph))}</div><div class="g-track">
      ${todayPos >= 0 && todayPos <= 100 ? `<div class="g-today" style="${side}:${todayPos}%"></div>` : ''}
      ${s ? `<div class="g-bar ${ph.status === 'done' ? 'done' : ''} ${late ? 'late' : ''}" style="${side}:${pos(s)}%;width:${Math.max(0.8, pos(addOne(e)) - pos(s))}%" title="${esc(nm(ph))}: ${date(s)} → ${date(e)} (${num(ph.progress)}%)"><span style="width:${ph.progress}%"></span></div>` : ''}</div></div>`; }).join('')}
  </div></div><div class="legend mt"><span><i style="background:hsl(var(--brand))"></i>${t('progress')}</span><span><i style="background:hsl(var(--ok))"></i>${lbl('phase_status', 'done')}</span><span><i style="background:hsl(var(--bad))"></i>${t('today')} / ${tt('متأخرة', 'Late')}</span></div>`;
}
const addOne = (s) => addDays(s, 1);
