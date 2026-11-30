import { S, GET, t, tt, nm, ic, esc, $, money, moneyShort, date, dateTime, num, can, barChart, donutChart, lbl, pill, ENUMS } from '../core.js';
import { head, actLabel, entLabel } from './common.js';

const kpi = (label, val, foot, href, cls = '', color) => `<${href ? `a href="${href}"` : 'div'} class="card kpi ${cls}" ${color ? `style="--c:hsl(var(${color}))"` : ''}><div class="lbl">${esc(label)}</div><div class="val">${val}</div>${foot ? `<div class="foot">${foot}</div>` : ''}</${href ? 'a' : 'div'}>`;
const mval = (v) => `${moneyShort(v)}<small>${t('aed')}</small>`;

export async function render({ el, isCurrent }) {
  const d = await GET('/dashboard'); if (!isCurrent()) return;
  const f = d.finance; const hour = new Date().getHours();
  const greet = hour < 12 ? tt('صباح الخير', 'Good morning') : tt('مساء الخير', 'Good evening');
  el.innerHTML = `${head({ kicker: tt('لوحة التحكم الرئيسية', 'Main dashboard'), title: `${greet}، ${esc(nm(S.user).split(' ')[0])}`, sub: `${tt('الوضع العام للشركة بتاريخ', 'Company status as of')} ${date(d.today)}`,
      actions: `${can('reports') ? `<a class="btn" href="#/reports">${ic('chart')}${t('reports')}</a>` : ''}` })}

    ${f ? `<div class="kpis k6">
      ${kpi(tt('إجمالي قيمة العقود', 'Total contract value'), mval(f.contracts_value || f.projects_value), `${tt('قيمة المشاريع', 'Projects value')}: ${moneyShort(f.projects_value)}`, '#/contracts', 'hero')}
      ${kpi(tt('الإيرادات المحصلة', 'Revenue collected'), mval(f.collected), `${tt('هذا الشهر', 'This month')}: ${moneyShort(f.collected_month)} · ${tt('نسبة التحصيل', 'Collection')} ${f.collection_rate}%`, '#/payments', '', '--ok')}
      ${kpi(tt('المبالغ المستحقة', 'Outstanding receivables'), mval(f.outstanding), `${tt('خلال 30 يومًا', 'Due in 30 days')}: ${moneyShort(f.upcoming_30)}`, '#/invoices?status=open', '', '--info')}
      ${kpi(tt('الدفعات المتأخرة', 'Overdue payments'), mval(f.overdue), `${num(f.overdue_count)} ${tt('فاتورة متأخرة', 'overdue invoices')}`, '#/invoices?status=overdue', '', '--bad')}
      ${kpi(tt('الفواتير الصادرة', 'Invoices issued'), num(f.invoices_issued), `${tt('هذا الشهر', 'This month')}: ${num(f.invoices_month)}`, '#/invoices')}
      ${kpi(tt('الاشتراكات المستمرة', 'Active subscriptions'), num(d.subscriptions.active), `${tt('دخل شهري متكرر', 'Monthly recurring')}: ${moneyShort(d.subscriptions.mrr)} ${t('aed')}`, '#/subscriptions', '', '--violet')}
    </div>` : ''}

    <div class="kpis k5 mt">
      ${kpi(tt('إجمالي المشاريع', 'Total projects'), num(d.projects.total), `${tt('تخطيط', 'Planning')}: ${num(d.projects.planning)}`, '#/projects')}
      ${kpi(tt('المشاريع النشطة', 'Active projects'), num(d.projects.active), null, '#/projects?status=active', '', '--brand')}
      ${kpi(tt('المشاريع المتوقفة', 'On-hold projects'), num(d.projects.on_hold), null, '#/projects?status=on_hold', '', '--warn')}
      ${kpi(tt('المشاريع المكتملة', 'Completed projects'), num(d.projects.completed), null, '#/projects?status=completed', '', '--ok')}
      ${kpi(tt('المشاريع المتأخرة', 'Delayed projects'), num(d.projects.delayed), null, '#/projects?delayed=1', '', '--bad')}
    </div><div class="kpis k4 mt">
      ${kpi(tt('الخدمات المستقلة', 'Standalone services'), num(d.services.total), `${tt('مفتوحة', 'Open')}: ${num(d.services.open)} · ${tt('منجزة', 'Done')}: ${num(d.services.done)}`, '#/services')}
      ${kpi(tt('الزيارات المجدولة', 'Scheduled visits'), num(d.visits.upcoming), `${tt('خلال 14 يومًا', 'Next 14 days')} · ${tt('منفذة هذا الشهر', 'Done this month')}: ${num(d.visits.done_month)}`, '#/visits', '', '--info')}
      ${kpi(tt('المناقصات المفتوحة', 'Open tenders'), num(d.tenders.open), `${tt('تُغلق خلال أسبوع', 'Closing this week')}: ${num(d.tenders.closing_soon)}`, '#/tenders', '', '--violet')}
      ${kpi(tt('المهام المطلوب إنجازها', 'Tasks to do'), num(d.tasks.open), `<span style="color:hsl(var(--bad))">${tt('متأخرة', 'Overdue')}: ${num(d.tasks.overdue)}</span> · ${tt('هذا الأسبوع', 'This week')}: ${num(d.tasks.due_week)}`, '#/tasks')}
    </div>

    ${d.charts ? `<div class="grid g-main mt2">
      <div class="card"><div class="card-head"><h3>${tt('الإيرادات والمصروفات والتدفق النقدي', 'Revenue, expenses & cash flow')}</h3><span class="muted small" style="margin-inline-start:auto">${tt('آخر 12 شهرًا', 'Last 12 months')}</span></div><div class="card-body" id="ch-rev"></div></div>
      <div class="card"><div class="card-head"><h3>${tt('توزيع الإيرادات حسب نوع الخدمة', 'Revenue by service type')}</h3></div><div class="card-body" id="ch-type"></div></div>
    </div>
    <div class="grid g-main mt">
      <div class="card"><div class="card-head"><h3>${tt('الدفعات المستحقة (المفوتر) مقابل المحصلة', 'Invoiced vs collected')}</h3></div><div class="card-body" id="ch-due"></div></div>
      <div class="card"><div class="card-head"><h3>${tt('قيمة المشاريع حسب الحالة', 'Project value by status')}</h3></div><div class="card-body" id="ch-status"></div></div>
    </div>` : ''}

    <div class="grid g3 mt2">
      ${f ? `<div class="card"><div class="card-head"><h3>${ic('alert')} ${t('alerts_actions')}</h3><a class="btn btn-ghost btn-sm" style="margin-inline-start:auto" href="#/invoices?status=overdue">${t('view_all')}</a></div>
        ${d.overdue_invoices.length || d.upcoming_dues.length ? [...d.overdue_invoices.map((i) => ['bad', i]), ...d.upcoming_dues.map((i) => ['warn', i])].slice(0, 9).map(([k, i]) => `<a class="list-item" href="#/invoices/${i.id}"><span class="pill ${k}">${k === 'bad' ? tt('متأخرة', 'Overdue') : tt('قريبة', 'Due soon')}</span><div class="grow"><b>${esc(nm(i, 'client_name'))}</b><small class="muted"><span class="ref">${esc(i.number)}</span> · ${date(i.due_date)}</small></div><b class="nowrap">${money(i.balance)}</b></a>`).join('')
        : `<div class="empty">${tt('لا توجد دفعات متأخرة أو مستحقة قريبًا', 'No overdue or upcoming dues')}</div>`}</div>` : ''}
      <div class="card"><div class="card-head"><h3>${ic('pin')} ${t('upcoming_visits')}</h3><a class="btn btn-ghost btn-sm" style="margin-inline-start:auto" href="#/visits">${t('view_all')}</a></div>
        ${d.upcoming_visits.length ? d.upcoming_visits.map((v) => { const dt = new Date(v.scheduled_at); return `<a class="list-item" href="#/visits/${v.id}"><div class="date-box"><b>${dt.getDate()}</b><small>${dt.toLocaleString(S.lang === 'en' ? 'en' : 'ar', { month: 'short' })}</small></div><div class="grow"><b>${esc(nm(v, 'client_name'))}</b><small class="muted">${esc(v.location || '')} · ${String(v.scheduled_at).slice(11, 16)} · ${esc(v.engineer_name || '')}</small></div></a>`; }).join('') : `<div class="empty">${tt('لا زيارات مجدولة خلال 14 يومًا', 'No visits in the next 14 days')}</div>`}</div>
      <div class="card"><div class="card-head"><h3>${ic('check')} ${t('my_tasks')}</h3><a class="btn btn-ghost btn-sm" style="margin-inline-start:auto" href="#/tasks">${t('view_all')}</a></div>
        ${d.my_tasks.length ? d.my_tasks.map((k) => `<a class="list-item" href="#/tasks?open=${k.id}">${pill('priority', k.priority)}<div class="grow"><b>${esc(k.title)}</b><small class="muted">${k.due_date ? date(k.due_date) : ''}</small></div>${k.due_date && k.due_date < d.today ? `<span class="pill bad">${tt('متأخرة', 'Late')}</span>` : ''}</a>`).join('') : `<div class="empty">${tt('لا مهام مفتوحة لك', 'No open tasks for you')}</div>`}</div>
    </div>

    ${d.recent_activity.length ? `<div class="card mt"><div class="card-head"><h3>${ic('clock')} ${t('recent_activity')}</h3>${can('audit') ? `<a class="btn btn-ghost btn-sm" style="margin-inline-start:auto" href="#/audit">${t('view_all')}</a>` : ''}</div>
      <div class="grid g2" style="gap:0">${d.recent_activity.map((a) => `<div class="list-item"><span class="tag">${esc(actLabel(a.action))}</span><div class="grow"><b>${esc(entLabel(a.entity_type))} ${a.entity_ref ? `<span class="ref">${esc(a.entity_ref)}</span>` : ''}</b><small class="muted">${esc(a.user_name || '')}</small></div><small class="muted nowrap">${dateTime(a.at)}</small></div>`).join('')}</div></div>` : ''}`;

  if (d.charts) {
    const c = d.charts; const ml = c.months.map((m) => new Date(m + '-01T00:00').toLocaleString(S.lang === 'en' ? 'en' : 'ar', { month: 'short' }));
    barChart($('#ch-rev'), { labels: ml, series: [{ name: tt('الإيرادات المحصلة', 'Collected revenue'), values: c.revenue }, { name: t('expenses'), values: c.expenses, color: `hsl(var(--muted-foreground) / .55)` }], line: { name: tt('صافي التدفق النقدي', 'Net cash flow'), values: c.net } });
    barChart($('#ch-due'), { labels: ml, series: [{ name: tt('المفوتر (المستحق)', 'Invoiced (due)'), values: c.invoiced, color: 'hsl(var(--ink))' }, { name: tt('المحصل', 'Collected'), values: c.revenue }], line: { name: tt('التدفق التراكمي', 'Cumulative cash'), values: c.cumulative, color: 'hsl(var(--ok))' } });
    donutChart($('#ch-type'), c.revenue_by_type.map((x) => ({ label: tt(x.ar, x.en), value: x.value })));
    const sc = { planning: 'hsl(var(--info))', active: 'hsl(var(--brand))', on_hold: 'hsl(var(--warn))', completed: 'hsl(var(--ok))', cancelled: 'hsl(var(--muted-foreground))' };
    donutChart($('#ch-status'), c.project_value_by_status.map((x) => ({ label: `${lbl('project_status', x.status)} (${x.count})`, value: x.value, color: sc[x.status] })));
  }
}
