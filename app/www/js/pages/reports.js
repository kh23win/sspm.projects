import { S, GET, t, tt, nm, ic, esc, $, on, fail, can, qs, money, date, num, lbl, opts, L, tableHtml, downloadUrl, sortRows, printPage } from '../core.js';
import { head } from './common.js';

const ICON = { projects_status: 'folder', phases_progress: 'layers', monthly_revenue: 'chart', payments: 'wallet', receivables: 'alert', services: 'service', subscriptions: 'repeat', visits: 'pin',
  staff_performance: 'users', tenders: 'gavel', bid_comparison: 'grid', project_profitability: 'money', service_profitability: 'expense' };
const FILTERS = {
  projects_status: ['dates', 'client', 'project_status'], phases_progress: ['client', 'project', 'phase_status'], monthly_revenue: ['dates'], payments: ['dates', 'client', 'payment_status'],
  receivables: ['client'], services: ['dates', 'client', 'service_type', 'service_status'], subscriptions: ['client', 'sub_status'], visits: ['dates', 'client', 'visit_status'], staff_performance: ['dates'],
  tenders: ['dates', 'client', 'tender_status'], bid_comparison: ['tender'], project_profitability: ['client', 'project_status'], service_profitability: ['dates', 'client', 'service_type'],
};

export async function list({ el }) {
  const reps = await GET('/reports');
  el.innerHTML = `${head({ kicker: tt('التقارير والإحصائيات', 'Reports & analytics'), title: t('reports'), sub: tt('تصفية حسب التاريخ والعميل والمشروع والخدمة والحالة، وتصدير Excel و PDF', 'Filter by date, client, project, service & status — export to Excel and PDF') })}
    <div class="kpis" style="grid-template-columns:repeat(auto-fill,minmax(260px,1fr))">${reps.map((r) => `<a class="card kpi" href="#/reports/${r.key}"><div class="row" style="gap:12px;align-items:flex-start"><span class="avatar" style="background:hsl(var(--brand)/.12);color:hsl(var(--brand))">${ic(ICON[r.key] || 'chart').replace('<svg', '<svg style="width:18px;height:18px"')}</span><div><b style="font:700 15px var(--font-display)">${esc(tt(r.ar, r.en))}</b><div class="foot">${esc(S.lang === 'ar' ? r.en : r.ar)}</div></div></div></a>`).join('')}</div>`;
}

const fmtCell = (c, v, r) => {
  if (c.type === 'money') return money(v);
  if (c.type === 'percent') return v === null || v === undefined ? '—' : `${num(v, 1)}%`;
  if (c.type === 'number') return num(v, v % 1 ? 1 : 0);
  if (c.type === 'date') return date(v);
  if (c.type === 'status') { for (const en of ['project_status', 'phase_status', 'service_status', 'sub_status', 'visit_status', 'tender_status', 'invoice_status', 'payment_status', 'billing_cycle', 'visit_kind']) if (opts(en).some(([x]) => x === v)) return esc(lbl(en, v)); return esc(v); }
  if (c.type === 'method') return esc(lbl('method', v));
  return esc(v ?? '—');
};

export async function view({ el, params, query, isCurrent }) {
  const type = params[0]; const f = FILTERS[type] || [];
  const st = { ...query }; let sort = null, dir = 1, data = null;
  const sel = (k, label, list) => `<select data-f="${k}"><option value="">${esc(label)}: ${t('all')}</option>${list.map(([v, l]) => `<option value="${v}" ${String(st[k] ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const draw = () => {
    if (!data) return;
    const rows = sort ? sortRows(data.rows, sort, dir) : data.rows;
    const cols = data.columns.map((c) => ({ k: c.key, l: [c.ar, c.en], type: c.type === 'money' ? 'money' : undefined, n: ['money', 'number', 'percent'].includes(c.type), render: (r) => fmtCell(c, r[c.key], r) }));
    $('#rep', el).innerHTML = `<div class="card">${tableHtml(cols, rows, { click: false, totals: data.totals ? Object.fromEntries(Object.entries(data.totals).map(([k, v]) => [k, data.columns.find((c) => c.key === k)?.type === 'money' ? v : num(v)])) : null })}</div>
      ${data.extra ? `<div class="card mt"><div class="card-head"><h3>${tt('المقارنة بندًا ببند', 'Item-by-item')}</h3></div>${tableHtml(data.extra.columns.map((c) => ({ k: c.key, l: [c.ar, c.en], n: c.type === 'money', render: (r) => fmtCell(c, r[c.key], r) })), data.extra.rows, { click: false })}</div>` : ''}`;
  };
  const load = async () => {
    try { data = await GET(`/reports/${type}${qs(st)}`); if (!isCurrent()) return;
      $('#rep-meta', el).innerHTML = `${num(data.rows.length)} ${tt('سجل', 'rows')} · ${tt('أُنشئ', 'Generated')} ${new Date(data.generated_at).toLocaleString(S.lang === 'en' ? 'en-GB' : 'ar-AE-u-nu-latn')}${data.title_suffix ? ' · ' + esc(data.title_suffix) : ''}`; draw(); }
    catch (e) { $('#rep', el).innerHTML = `<div class="card empty">${esc(e.code === 'tender_required' ? tt('اختر المناقصة', 'Select a tender') : e.message)}</div>`; if (e.code !== 'tender_required') fail(e); }
  };
  const meta = (await GET('/reports')).find((r) => r.key === type) || { ar: type, en: type };
  el.innerHTML = `<div class="report-print">${head({ crumbs: [['#/reports', t('reports')], [null, tt(meta.ar, meta.en)]], kicker: 'SSPM Projects', title: esc(tt(meta.ar, meta.en)), sub: `<span id="rep-meta"></span>`,
      actions: `<span class="no-print row">${can('reports', 'export') ? `<button class="btn" data-x="xlsx">${ic('download')}${t('export_xlsx')}</button>` : ''}<button class="btn btn-primary" data-x="pdf">${ic('printer')}${t('export_pdf')}</button></span>` })}
    <div class="card toolbar no-print mb" style="border-radius:14px">
      ${f.includes('dates') ? `<label class="muted small">${t('from')}</label><input type="date" data-f="from" value="${st.from || ''}"><label class="muted small">${t('to')}</label><input type="date" data-f="to" value="${st.to || ''}">` : ''}
      ${f.includes('client') ? sel('client_id', t('client'), L.clients()) : ''}${f.includes('project') ? sel('project_id', tt('المشروع', 'Project'), L.projects()) : ''}${f.includes('tender') ? sel('tender_id', tt('المناقصة', 'Tender'), L.tenders()) : ''}
      ${f.includes('service_type') ? sel('service_type', tt('نوع الخدمة', 'Service type'), L.stypes()) : ''}
      ${f.filter((x) => x.endsWith('_status')).map((en) => sel('status', t('status'), opts(en))).join('')}
      <span class="spacer"></span>${f.includes('dates') ? ['this_month', 'last_month', 'this_year'].map((p) => `<button class="chip" data-p="${p}">${esc({ this_month: tt('هذا الشهر', 'This month'), last_month: tt('الشهر الماضي', 'Last month'), this_year: tt('هذه السنة', 'This year') }[p])}</button>`).join('') : ''}
    </div><div id="rep"><div class="empty">${t('loading')}</div></div></div>`;
  on(el, 'change', '[data-f]', (e, s) => { st[s.dataset.f] = s.value; load(); });
  on(el, 'click', '[data-p]', (e, b) => { const d = new Date(); const y = d.getFullYear(), m = d.getMonth(); const f2 = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    if (b.dataset.p === 'this_month') { st.from = f2(new Date(y, m, 1)); st.to = f2(new Date(y, m + 1, 0)); } if (b.dataset.p === 'last_month') { st.from = f2(new Date(y, m - 1, 1)); st.to = f2(new Date(y, m, 0)); } if (b.dataset.p === 'this_year') { st.from = `${y}-01-01`; st.to = `${y}-12-31`; }
    $('[data-f="from"]', el).value = st.from; $('[data-f="to"]', el).value = st.to; load(); });
  on(el, 'click', 'th.sortable', (e, th) => { const k = th.dataset.sort; dir = sort === k ? -dir : 1; sort = k; draw(); });
  on(el, 'click', '[data-x]', (e, b) => { if (b.dataset.x === 'pdf') printPage(document.title); else downloadUrl(`/reports/${type}${qs({ ...st, format: 'xlsx', lang: S.lang })}`, `SSPM-${type}-${S.meta.today}.xlsx`).catch(fail); });
  await load();
}
