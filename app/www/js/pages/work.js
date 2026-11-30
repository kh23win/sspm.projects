import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, qs, date, dateTime, pill, lbl, opts, formModal, confirmBox, modal, L, today, tableHtml, downloadUrl, fsize } from '../core.js';
import { head, btn, listView, commentsBox, openDocument } from './common.js';

const entOpts = (type) => ({ project: L.projects, service: L.services, tender: L.tenders, subscription: L.subscriptions }[type] || (() => []))();
export const taskFields = (phases) => [
  { k: 'title', l: ['عنوان المهمة', 'Task title'], req: true, full: true },
  { k: 'entity_type', l: ['مرتبطة بـ', 'Linked to'], type: 'select', opts: () => [['project', tt('مشروع', 'Project')], ['service', tt('خدمة', 'Service')], ['tender', tt('مناقصة', 'Tender')], ['subscription', tt('اشتراك', 'Subscription')]] },
  { k: 'entity_id', l: ['السجل', 'Record'], type: 'select', opts: () => [], show: (v) => !!v.entity_type },
  phases && phases.length ? { k: 'phase_id', l: ['المرحلة', 'Phase'], type: 'select', opts: () => phases.map((p) => [p.id, `${p.seq}. ${nm(p)}`]) } : null,
  { k: 'assignee_id', l: ['المسؤول', 'Assignee'], type: 'select', opts: L.users }, { k: 'priority', l: ['الأولوية', 'Priority'], type: 'select', req: true, opts: () => opts('priority'), dflt: 'normal' },
  { k: 'start_date', l: ['تاريخ البداية', 'Start'], type: 'date' }, { k: 'due_date', l: ['الموعد النهائي', 'Deadline'], type: 'date' },
  { k: 'status', l: ['الحالة', 'Status'], type: 'select', req: true, opts: () => opts('task_status'), dflt: 'todo' }, { k: 'rating', l: ['تقييم الإنجاز (1-5)', 'Completion rating (1-5)'], type: 'number', min: 1, max: 5, show: (v) => v.status === 'done' },
  { k: 'description', l: ['التفاصيل', 'Details'], type: 'textarea' },
].filter(Boolean);
function bindEnt(m, v) {
  const et = $('[name="entity_type"]', m), ei = $('[name="entity_id"]', m); if (!et || !ei) return;
  const fill = () => { ei.innerHTML = `<option value="">—</option>` + entOpts(et.value).map(([i, l]) => `<option value="${i}" ${String(i) === String(v.entity_id) ? 'selected' : ''}>${esc(l)}</option>`).join(''); };
  et.addEventListener('change', fill); fill();
}
export async function createTask(prefill = {}, phases) {
  const p = formModal({ title: tt('مهمة جديدة', 'New task'), fields: taskFields(phases), values: prefill, submit: (v) => POST('/tasks', v) });
  setTimeout(() => bindEnt($('.modal'), prefill), 30);
  const r = await p; if (r) toast(t('saved')); return r;
}
export async function openTask(id) {
  const k = await GET(`/tasks/${id}`);
  return modal({ title: `${ic('check')} ${esc(k.title)}`, size: 'wide', body: `<div class="grid g-main"><div>
      <div class="row mb">${pill('task_status', k.status)} ${pill('priority', k.priority)} ${k.is_overdue ? `<span class="pill bad">${tt('متأخرة', 'Overdue')}</span>` : ''}<span class="spacer"></span>
        ${can('tasks', 'edit') ? `<select class="btn btn-sm" data-ts>${opts('task_status').map(([v, l]) => `<option value="${v}" ${v === k.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><button class="btn btn-sm" data-te>${ic('edit')}${t('edit')}</button>` : ''}
        ${can('tasks', 'delete') ? `<button class="btn btn-sm btn-ghost btn-danger" data-td>${ic('trash')}</button>` : ''}</div>
      ${k.description ? `<div class="note-box mb">${esc(k.description)}</div>` : ''}<h4 class="mb">${t('comments')}</h4><div data-c></div></div>
      <div class="card card-pad"><div class="dl" style="grid-template-columns:1fr">${[[t('assignee'), esc(k.assignee_name || '—')], [tt('مرتبطة بـ', 'Linked to'), esc(k.entity_label || '—')], [t('phases'), esc(k.phase_name || '—')], [t('start_date'), date(k.start_date)], [tt('الموعد النهائي', 'Deadline'), date(k.due_date)],
        [tt('أُنجزت في', 'Completed'), k.completed_at ? dateTime(k.completed_at) : '—'], [tt('التقييم', 'Rating'), k.rating ? '★'.repeat(k.rating) : '—']].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div></div></div>`,
    onOpen: (m, close) => {
      commentsBox($('[data-c]', m), 'task', id);
      on(m, 'change', '[data-ts]', async (e, s) => { try { await PUT(`/tasks/${id}`, { status: s.value }); toast(t('saved')); } catch (err) { fail(err); } });
      on(m, 'click', '[data-te]', async () => { close(); const p = formModal({ title: t('edit'), fields: taskFields(), values: k, submit: (v) => PUT(`/tasks/${id}`, v) }); setTimeout(() => bindEnt($('.modal'), k), 30); if (await p) window.SSPM_RELOAD(); });
      on(m, 'click', '[data-td]', async () => { if (await confirmBox(t('are_you_sure'), { danger: true })) { try { await DEL(`/tasks/${id}`); close(); window.SSPM_RELOAD(); } catch (err) { fail(err); } } });
    } });
}
export const taskCols = (compact) => [
  { k: 'title', l: ['المهمة', 'Task'], main: true, render: (r) => `<b>${esc(r.title)}</b><small>${esc(r.entity_label || '')}${r.phase_name ? ' · ' + esc(r.phase_name) : ''}${r.comments_count ? ` · 💬 ${r.comments_count}` : ''}</small>` },
  { k: 'assignee_name', l: ['المسؤول', 'Assignee'] }, { k: 'priority', l: ['الأولوية', 'Priority'], type: 'pill', en: 'priority' },
  { k: 'due_date', l: ['الموعد النهائي', 'Deadline'], render: (r) => `${date(r.due_date)} ${r.is_overdue ? `<span class="pill bad">${tt('متأخرة', 'Late')}</span>` : ''}` },
  { k: 'status', l: ['الحالة', 'Status'], render: (r) => (can('tasks', 'edit') ? `<select class="btn btn-sm" data-tstatus="${r.id}">${opts('task_status').map(([v, l]) => `<option value="${v}" ${v === r.status ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : pill('task_status', r.status)) },
];
export async function tasks({ el, query }) {
  const view = sessionStorage.getItem('sspm_tview') || 'list';
  const toggle = `<div class="btn-group"><button data-tv="list" class="${view === 'list' ? 'on' : ''}">${ic('list')}</button><button data-tv="kanban" class="${view === 'kanban' ? 'on' : ''}">${ic('grid')}</button></div>`;
  const lv = await listView({ el, query, url: '/tasks', kicker: tt('توزيع المسؤوليات والمتابعة', 'Assignments & follow-up'), title: t('tasks'), limit: view === 'kanban' ? 500 : 50,
    actions: `${toggle}${can('tasks', 'create') ? btn('new', tt('مهمة جديدة', 'New task'), 'plus', 'btn-primary') : ''}`,
    chips: { key: 'x', items: [['open', tt('مفتوحة', 'Open')], ['overdue', tt('متأخرة', 'Overdue')], ['mine', tt('مهامي', 'Mine')], ['done', tt('منجزة', 'Done')]], map: (v) => (v === 'open' ? { open: 1 } : v === 'overdue' ? { overdue: 1 } : v === 'mine' ? { assignee_id: S.user.id } : { status: 'done' }) },
    filters: [{ k: 'assignee_id', l: ['المسؤول', 'Assignee'], opts: L.users }, { k: 'priority', l: ['الأولوية', 'Priority'], opts: () => opts('priority') }, { k: 'entity_type', l: ['النوع', 'Type'], opts: () => [['project', tt('مشروع', 'Project')], ['service', tt('خدمة', 'Service')], ['tender', tt('مناقصة', 'Tender')]] }], dates: true,
    cols: taskCols(), rowClass: (r) => (r.is_overdue ? 'row-danger' : ''), onRow: async (r) => { await openTask(r.id); lv.reload(); },
    afterDraw: (rows, body) => { if (sessionStorage.getItem('sspm_tview') === 'kanban') body.innerHTML = kanban(rows); },
    bind: (root, reload) => {
      on(root, 'click', '[data-act="new"]', async () => { if (await createTask()) reload(); });
      on(root, 'change', '[data-tstatus]', async (e, s) => { try { await PUT(`/tasks/${s.dataset.tstatus}`, { status: s.value }); toast(t('saved')); reload(); } catch (err) { fail(err); } });
      on(root, 'click', '[data-tv]', (e, b) => { sessionStorage.setItem('sspm_tview', b.dataset.tv); window.SSPM_RELOAD(); });
      on(root, 'click', '.kcard', async (e, c) => { await openTask(Number(c.dataset.kid)); reload(); });
      let drag = null;
      on(root, 'dragstart', '.kcard', (e, c) => { drag = c.dataset.kid; });
      on(root, 'dragover', '.kcol', (e, c) => { e.preventDefault(); c.classList.add('drop'); });
      on(root, 'dragleave', '.kcol', (e, c) => c.classList.remove('drop'));
      on(root, 'drop', '.kcol', async (e, c) => { e.preventDefault(); c.classList.remove('drop'); if (!drag) return; try { await PUT(`/tasks/${drag}`, { status: c.dataset.col }); reload(); } catch (err) { fail(err); } });
    } });
  if (query.open) { await openTask(Number(query.open)); lv.reload(); }
}
const kanban = (rows) => `<div class="kanban" style="padding:12px">${opts('task_status').filter(([s]) => s !== 'cancelled').map(([s]) => { const items = rows.filter((r) => r.status === s); return `<div class="kcol" data-col="${s}"><h4>${pill('task_status', s)}<span class="n">${items.length}</span></h4>
  ${items.map((r) => `<div class="kcard" draggable="${can('tasks', 'edit')}" data-kid="${r.id}"><b>${esc(r.title)}</b><div class="meta">${pill('priority', r.priority)} ${r.due_date ? `<span ${r.is_overdue ? 'style="color:hsl(var(--bad))"' : ''}>${date(r.due_date)}</span>` : ''}</div><div class="meta mt">${esc(r.assignee_name || '')}${r.entity_label ? ' · ' + esc(r.entity_label) : ''}</div></div>`).join('')}</div>`; }).join('')}</div>`;

/* ======================= DOCUMENTS LIBRARY ======================= */
export async function documents({ el, query }) {
  const hrefOf = (d) => ({ project: '#/projects/', service: '#/services/', tender: '#/tenders/', subscription: '#/subscriptions/', visit: '#/visits/', contract: '#/contracts/', invoice: '#/invoices/' }[d.entity_type] || '#') + d.entity_id;
  await listView({ el, query, url: '/documents', kicker: tt('BOQ · حصر الكميات · المخططات · عروض الأسعار · التغييرات', 'BOQ · QTO · drawings · quotations · variations'), title: t('documents'),
    sub: tt('كل ملف مرتبط بمشروع أو خدمة، مع سجل إصدارات كامل وملاحظات المراجعة ومن عدّل ومتى. (البنية جاهزة لإضافة قراءة BOQ/PDF بالذكاء الاصطناعي لاحقًا)', 'Every file is linked to a project or service, with full version history, review notes and who changed what. (Ready for AI-based BOQ/PDF reading later)'),
    chips: { key: 'category', items: opts('doc_category') }, filters: [{ k: 'entity_type', l: ['مرتبط بـ', 'Linked to'], opts: () => ['project', 'service', 'tender', 'subscription', 'visit', 'contract', 'invoice'].map((v) => [v, lbl('entity_type', v)]) }, { k: 'status', l: ['الحالة', 'Status'], opts: () => opts('doc_status') }],
    toolbarExtra: `<span class="muted small">${tt('للرفع: افتح المشروع أو الخدمة ← تبويب المستندات', 'To upload: open a project/service → Documents')}</span>`,
    cols: [{ k: 'title', l: ['المستند', 'Document'], main: true, render: (r) => `<b>${esc(r.title)}</b><small>${esc(r.filename || '')}${r.size ? ' · ' + fsize(r.size) : ''}</small>` },
      { k: 'category', l: ['التصنيف', 'Category'], render: (r) => esc(lbl('doc_category', r.category)) }, { k: 'entity_label', l: ['مرتبط بـ', 'Linked to'], render: (r) => `<a href="${hrefOf(r)}"><small>${esc(lbl('entity_type', r.entity_type))}</small> <span class="ref">${esc(r.entity_label || '#' + r.entity_id)}</span></a>` },
      { k: 'current_version', l: ['الإصدار', 'Version'], render: (r) => `<span class="tag">v${r.current_version}</span>` }, { k: 'status', l: ['الحالة', 'Status'], type: 'pill', en: 'doc_status' },
      { k: 'uploaded_at', l: ['آخر تعديل', 'Last change'], render: (r) => `<small>${dateTime(r.uploaded_at)}<br>${esc(r.uploaded_by_name || '')}</small>` },
      { k: 'x', l: ['', ''], sort: false, render: (r) => `<button class="btn btn-sm btn-ghost" data-dl="${r.version_id}" data-fn="${esc(r.filename)}">${ic('download')}</button>` }],
    onRow: (r) => openDocument(r.id, () => window.SSPM_RELOAD()),
    bind: (root) => on(root, 'click', '[data-dl]', (e, b) => { e.stopPropagation(); downloadUrl(`/documents/versions/${b.dataset.dl}/download`, b.dataset.fn).catch(fail); }) });
}
