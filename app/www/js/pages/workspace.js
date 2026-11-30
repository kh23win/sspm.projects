/* Service workspace — do the work inside SSPM: review checklists & findings
   (drawings, contracts, quotations, site reports) with a printable report,
   or a linked tender for comparing contractors' quotations. */
import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, on, toast, fail, can, date, pill, opts, formModal, confirmBox, stype, today, saveBlob, lbl } from '../core.js';

const BID_TYPES = ['bid_analysis', 'tender_prep', 'tender_mgmt', 'tech_fin_eval'];
const I = (ar, en) => `${ar} | ${en}`;
/* standard checklists — the engineer marks each line, then adds what was found */
const CHECK = {
  drawing_review: [
    [I('معماري', 'Architectural'), [I('توافق المساقط مع الواجهات والمقاطع', 'Plans consistent with elevations & sections'), I('الأبعاد والمناسيب', 'Dimensions & levels'), I('جداول الأبواب والنوافذ', 'Door & window schedules'), I('مساحات الفراغات واشتراطات البلدية', 'Room areas & municipality requirements'), I('التشطيبات المحددة', 'Specified finishes')]],
    [I('إنشائي', 'Structural'), [I('توافق المحاور والأعمدة مع المعماري', 'Grids & columns match architectural'), I('تفاصيل القواعد والتسليح', 'Footing & reinforcement details'), I('البلاطات والجسور والفتحات', 'Slabs, beams & openings'), I('تقرير التربة ومنسوب التأسيس', 'Soil report & foundation level')]],
    [I('كهرباء', 'Electrical'), [I('الإنارة والمخارج', 'Lighting & power points'), I('اللوحات والأحمال', 'Boards & loads')]],
    [I('ميكانيكا وصحي', 'Mechanical & plumbing'), [I('التكييف والأحمال الحرارية', 'HVAC & thermal load'), I('الصرف الصحي وتغذية المياه', 'Drainage & water supply')]],
    [I('التنسيق', 'Coordination'), [I('التعارض بين الأنظمة والإنشائي', 'Clashes between services and structure'), I('اكتمال المخططات واعتمادها', 'Drawings complete & approved')]],
  ],
  contract_review: [
    [I('بنود العقد', 'Contract terms'), [I('نطاق العمل ووضوحه', 'Scope of work'), I('مدة التنفيذ والجدول الزمني', 'Duration & programme'), I('قيمة العقد وطريقة الدفع', 'Contract value & payment terms'), I('الدفعة المقدمة وضمانها', 'Advance payment & guarantee'),
      I('ضمان حسن التنفيذ', 'Performance bond'), I('المحتجزات', 'Retention'), I('غرامات التأخير', 'Delay penalties'), I('الأعمال الإضافية والتغييرات', 'Variations'), I('التأمين', 'Insurance'),
      I('فترة الضمان والصيانة', 'Defects liability period'), I('إنهاء العقد', 'Termination'), I('فض النزاعات', 'Dispute resolution')]],
    [I('المرفقات', 'Annexes'), [I('المخططات المعتمدة', 'Approved drawings'), I('المواصفات', 'Specifications'), I('جدول الكميات', 'Bill of quantities')]],
  ],
  quote_review: [
    [I('عرض السعر', 'Quotation'), [I('مطابقة البنود لجدول الكميات', 'Items match the BOQ'), I('الكميات', 'Quantities'), I('أسعار الوحدات مقارنة بالسوق', 'Unit rates vs market'), I('البنود المستثناة', 'Exclusions'),
      I('شروط الدفع', 'Payment terms'), I('مدة التنفيذ', 'Duration'), I('مبررات الزيادة إن وجدت', 'Justification of any increase')]],
  ],
  site: [
    [I('الموقع', 'Site'), [I('السلامة ونظافة الموقع', 'Safety & housekeeping'), I('مطابقة التنفيذ للمخططات', 'Works match the drawings'), I('جودة التنفيذ', 'Workmanship'), I('المواد المعتمدة', 'Approved materials'), I('سير الأعمال مقارنة بالجدول', 'Progress vs programme')]],
  ],
};
const checkFor = (type) => CHECK[type] || (['qto', 'boq'].includes(type) ? CHECK.quote_review : ['site_visit', 'site_assessment', 'supervision', 'execution_followup', 'tech_report', 'ipc_review'].includes(type) ? CHECK.site : CHECK.drawing_review);
const reportTitle = (type) => ({ drawing_review: I('تقرير مراجعة المخططات', 'Drawing review report'), contract_review: I('تقرير مراجعة العقد', 'Contract review report'), quote_review: I('تقرير مراجعة عرض السعر', 'Quotation review report'),
  site_visit: I('تقرير الزيارة الميدانية', 'Site visit report'), tech_report: I('تقرير فني', 'Technical report') }[type] || I('تقرير فني', 'Technical report'));
const itemFields = () => [
  { k: 'section', l: ['القسم', 'Section'] }, { k: 'ref_no', l: ['المرجع (لوحة / بند / صفحة)', 'Reference (sheet / clause / page)'] },
  { k: 'item', l: ['البند', 'Item'], req: true, full: true }, { k: 'result', l: ['النتيجة', 'Result'], type: 'select', opts: () => opts('review_result'), dflt: 'note' },
  { k: 'severity', l: ['الأهمية', 'Importance'], type: 'select', opts: () => opts('severity'), dflt: 'medium' },
  { k: 'finding', l: ['الملاحظة', 'Finding'], type: 'textarea', full: true }, { k: 'recommendation', l: ['التوصية', 'Recommendation'], type: 'textarea', full: true },
];

export async function workspace(el, s) {
  if (BID_TYPES.includes(s.service_type)) return bidWorkspace(el, s);
  const { rows } = await GET(`/review_items?service_id=${s.id}&limit=2000`);
  const n = (r) => rows.filter((x) => x.result === r).length; const edit = can('services', 'edit');
  let sec = null;
  const docs = await GET(`/documents?entity_type=service&entity_id=${s.id}`).then((r) => r.rows.length).catch(() => 0);
  const steps = [[tt('رفع المستندات', 'Upload documents'), docs ? tt(`${docs} ملف`, `${docs} file(s)`) : tt('المخططات / العقد / العروض', 'Drawings / contract / quotations'), docs > 0, '#sv-docs'],
    [tt('مراجعة البنود', 'Review the items'), rows.length ? tt(`${rows.length - n('pending')} من ${rows.length}`, `${rows.length - n('pending')} of ${rows.length}`) : tt('قائمة تحقق وملاحظات', 'Checklist & findings'), rows.length > 0 && !n('pending'), null],
    [tt('التوصية والتقرير', 'Recommendation & report'), s.conclusion ? tt('جاهز للطباعة', 'Ready to print') : tt('اكتب التوصية ثم أصدر التقرير', 'Write it, then issue the report'), !!s.conclusion, `#/services/${s.id}/report`]];
  const cur = steps.findIndex((x) => !x[2]);
  const stepper = `<div class="steps">${steps.map(([h, sub, done, link], i) => `<${link && link[0] === '#' && link[1] === '/' ? `a href="${link}"` : link ? `a data-jump="${link}"` : 'div'} class="step${done ? ' done' : ''}${i === cur ? ' cur' : ''}"><i>${done ? '✓' : i + 1}</i><span><b>${h}</b><small>${sub}</small></span></${link ? 'a' : 'div'}>`).join('')}</div>`;
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('check')} ${esc(stype(s.service_type))} — ${tt('خطوات العمل', 'Workflow')}</h3><div class="actions">
      ${edit && !rows.length ? `<button class="btn btn-sm" data-w="template">${ic('layers')}${tt('قائمة تحقق قياسية', 'Standard checklist')}</button>` : ''}
      ${edit ? `<button class="btn btn-sm" data-w="add">${ic('plus')}${tt('إضافة بند', 'Add item')}</button>` : ''}
      <a class="btn btn-sm btn-primary" href="#/services/${s.id}/report">${ic('file')}${tt('التقرير', 'Report')}</a></div></div>
    ${stepper}
    <div class="fin-strip" style="border:0;border-bottom:1px solid hsl(var(--line));border-radius:0">
      <div><span>${tt('البنود', 'Items')}</span><b>${rows.length}</b></div><div class="good"><span>${lbl('review_result', 'ok')}</span><b>${n('ok')}</b></div>
      <div><span>${lbl('review_result', 'note')}</span><b style="color:hsl(var(--warn))">${n('note')}</b></div><div class="bad"><span>${lbl('review_result', 'nonconform')}</span><b>${n('nonconform')}</b></div>
      <div><span>${lbl('review_result', 'pending')}</span><b>${n('pending')}</b></div></div>
    ${rows.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>${tt('البند', 'Item')}</th><th>${tt('النتيجة', 'Result')}</th><th>${tt('الملاحظة والتوصية', 'Finding & recommendation')}</th><th></th></tr></thead><tbody>
      ${rows.map((r, i) => `${r.section !== sec ? `<tr><td colspan="5" style="background:hsl(var(--surface-2));font-weight:600">${esc((sec = r.section) || tt('عام', 'General'))}</td></tr>` : ''}
        <tr><td class="muted">${i + 1}</td><td><b style="font-weight:500">${esc(r.item)}</b>${r.ref_no ? `<br><small class="muted">${esc(r.ref_no)}</small>` : ''}</td>
        <td>${edit ? `<select data-res="${r.id}" style="height:30px;border:1px solid hsl(var(--line-2));border-radius:4px;background:hsl(var(--card))">${opts('review_result').map(([v, l]) => `<option value="${v}"${v === r.result ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : pill('review_result', r.result)}
          ${['note', 'nonconform'].includes(r.result) ? `<div style="margin-top:4px">${pill('severity', r.severity)}</div>` : ''}</td>
        <td class="small">${r.finding ? esc(r.finding) : '<span class="muted">—</span>'}${r.recommendation ? `<div class="muted" style="margin-top:3px">${tt('التوصية', 'Recommendation')}: ${esc(r.recommendation)}</div>` : ''}</td>
        <td class="n">${edit ? `<button class="btn btn-ghost btn-sm" data-ed="${r.id}">${ic('edit')}</button><button class="btn btn-ghost btn-sm btn-danger" data-del="${r.id}">${ic('trash')}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="empty"><b>${tt('ابدأ المراجعة', 'Start the review')}</b>${tt('ارفع الملفات في قسم المستندات، ثم أضف قائمة التحقق القياسية أو بنودك وسجّل نتيجة كل بند.', 'Upload the files under Documents, then add the standard checklist or your own items and record the result of each.')}</div>`}
    <div class="card-body" style="border-top:1px solid hsl(var(--line))"><div class="row"><b>${tt('الخلاصة والتوصية النهائية', 'Summary & final recommendation')}</b><span class="spacer"></span>${edit ? `<button class="btn btn-sm" data-w="sum">${ic('edit')}${t('edit')}</button>` : ''}</div>
      ${s.summary || s.conclusion ? `${s.summary ? `<div class="note-box mt">${esc(s.summary)}</div>` : ''}${s.conclusion ? `<div class="note-box mt" style="border-inline-start:3px solid hsl(var(--brand))">${esc(s.conclusion)}</div>` : ''}` : `<p class="muted small" style="margin:6px 0 0">${tt('لم تُكتب بعد.', 'Not written yet.')}</p>`}</div></div>`;
  const reload = () => window.SSPM_RELOAD();
  on(el, 'click', '[data-jump]', (e, a) => { const t2 = document.querySelector(a.dataset.jump); if (t2) t2.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  on(el, 'click', '[data-w="template"]', async () => {
    try { for (const [section, items] of checkFor(s.service_type)) for (const item of items) await POST('/review_items', { service_id: s.id, section, item, result: 'pending' }); reload(); } catch (e) { fail(e); }
  });
  on(el, 'click', '[data-w="add"]', async () => { if (await formModal({ title: tt('إضافة بند', 'Add item'), fields: itemFields(), values: { section: rows.length ? rows[rows.length - 1].section : '' }, submit: (v) => POST('/review_items', { ...v, service_id: s.id }) })) reload(); });
  on(el, 'click', '[data-ed]', async (e, b) => { const r = rows.find((x) => x.id === Number(b.dataset.ed)); if (await formModal({ title: t('edit'), fields: itemFields(), values: r, submit: (v) => PUT(`/review_items/${r.id}`, v) })) reload(); });
  on(el, 'click', '[data-del]', async (e, b) => { if (await confirmBox(t('are_you_sure'), { danger: true })) { try { await DEL(`/review_items/${b.dataset.del}`); reload(); } catch (err) { fail(err); } } });
  on(el, 'change', '[data-res]', async (e, sel) => { try { await PUT(`/review_items/${sel.dataset.res}`, { result: sel.value }); reload(); } catch (err) { fail(err); } });
  on(el, 'click', '[data-w="sum"]', async () => {
    if (await formModal({ title: tt('الخلاصة والتوصية النهائية', 'Summary & final recommendation'), values: s,
      fields: [{ k: 'summary', l: ['ملخص المراجعة', 'Review summary'], type: 'textarea', full: true }, { k: 'conclusion', l: ['التوصية النهائية', 'Final recommendation'], type: 'textarea', full: true }, { k: 'report_date', l: ['تاريخ التقرير', 'Report date'], type: 'date', dflt: today() }],
      submit: (v) => PUT(`/services/${s.id}`, v) })) reload();
  });
}

async function bidWorkspace(el, s) {
  const { rows } = await GET('/tenders?limit=500'); const tn = rows.filter((x) => x.service_id === s.id);
  el.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('gavel')} ${tt('مقارنة عروض الأسعار', 'Quotation comparison')}</h3><div class="actions">
      ${can('tenders', 'create') ? `<button class="btn btn-sm${tn.length ? '' : ' btn-primary'}" data-w="tender">${ic('plus')}${tt('بدء مقارنة جديدة', 'Start a comparison')}</button>` : ''}</div></div>
    ${tn.length ? tn.map((x) => `<a class="list-item" href="#/tenders/${x.id}"><div class="grow"><b>${esc(x.title)}</b><small class="muted">${esc(x.ref)} · ${x.bids_count || 0} ${tt('عروض', 'bids')}${x.lowest_bid ? ` · ${tt('الأقل', 'lowest')} ${x.lowest_bid}` : ''}</small></div>${pill('tender_status', x.status)}</a>`).join('')
      : `<div class="empty"><b>${tt('لا توجد مقارنة بعد', 'No comparison yet')}</b>${tt('ابدأ مقارنة: ارفع عروض المقاولين وجدول الكميات، ثم أدخل أسعار كل مقاول بندًا ببند لتظهر المقارنة والتوصية تلقائيًا.', "Start one: upload the contractors' quotations and the BOQ, then enter each contractor's rates item by item to get the comparison and recommendation.")}</div>`}</div>`;
  on(el, 'click', '[data-w="tender"]', async () => {
    try { const r = await POST('/tenders', { title: s.title || stype(s.service_type), client_id: s.client_id, service_id: s.id, issue_date: today(), status: 'preparing' }); location.hash = `#/tenders/${r.id}`; } catch (e) { fail(e); }
  });
}

/* printable report (print / PDF from the phone or computer app, Excel anywhere) */
export async function report({ el, params, isCurrent }) {
  const id = Number(params[0]);
  const [o, items] = await Promise.all([GET(`/services/${id}/overview`), GET(`/review_items?service_id=${id}&limit=2000`)]); if (!isCurrent()) return;
  const s = o.service; const c = S.meta.company || {}; const rows = items.rows; const title = reportTitle(s.service_type);
  let sec = null;
  el.innerHTML = `<div class="print-bar no-print"><a class="btn back-ico" href="#/services/${id}">${ic('back')}${tt('رجوع للخدمة', 'Back to service')}</a><button class="btn" data-x="xlsx">${ic('download')}Excel</button><button class="btn btn-primary" data-x="print">${ic('printer')}${tt('طباعة / PDF', 'Print / PDF')}</button></div>
    <div class="invoice-sheet report-sheet">
      <div class="ih"><div class="row" style="gap:12px;align-items:flex-start"><img src="logo.png" alt="SSPM"><div class="co"><b>${esc(c.name_ar || 'SSPM')} | ${esc(c.name_en || '')}</b>${esc(c.legal_name || '')}<br>${esc(c.address_ar || '')}<br>${esc(c.phone || '')} · ${esc(c.email || '')}</div></div>
        <div class="ttl"><h2>${esc(title.split(' | ')[0])}</h2><div class="muted">${esc(title.split(' | ')[1] || '')}</div><div class="ref" style="margin-top:6px">${esc(s.ref)}</div></div></div>
      <div class="meta"><div class="box"><h4>${tt('العميل', 'Client')}</h4><b>${esc(s.client_name_ar || '')}</b><br>${esc(s.client_name_en || '')}</div>
        <div class="box"><h4>${tt('الخدمة', 'Service')}</h4>${esc(s.title || stype(s.service_type))}<br>${tt('التاريخ', 'Date')}: ${date(s.report_date || today())}${s.location ? `<br>${esc(s.location)}` : ''}</div></div>
      ${s.summary ? `<h4 style="margin:6px 0">${tt('ملخص المراجعة', 'Review summary')}</h4><p style="white-space:pre-wrap;margin:0 0 10px">${esc(s.summary)}</p>` : ''}
      <table><thead><tr><th>#</th><th>${tt('البند', 'Item')}</th><th>${tt('النتيجة', 'Result')}</th><th>${tt('الملاحظة', 'Finding')}</th><th>${tt('التوصية', 'Recommendation')}</th></tr></thead><tbody>
        ${rows.filter((r) => r.result !== 'na').map((r, i) => `${r.section !== sec ? `<tr><td colspan="5" style="background:#f2f4f7;font-weight:600">${esc((sec = r.section) || tt('عام', 'General'))}</td></tr>` : ''}<tr><td>${i + 1}</td><td>${esc(r.item)}${r.ref_no ? `<br><small style="color:#6b7685">${esc(r.ref_no)}</small>` : ''}</td><td>${esc(lbl('review_result', r.result))}${['note', 'nonconform'].includes(r.result) ? `<br><small>${esc(lbl('severity', r.severity))}</small>` : ''}</td><td>${esc(r.finding || '')}</td><td>${esc(r.recommendation || '')}</td></tr>`).join('') || `<tr><td colspan="5" style="color:#6b7685">${tt('لا توجد بنود', 'No items')}</td></tr>`}
      </tbody></table>
      ${s.conclusion ? `<h4 style="margin:16px 0 6px">${tt('التوصية النهائية', 'Final recommendation')}</h4><p style="white-space:pre-wrap;margin:0">${esc(s.conclusion)}</p>` : ''}
      <div class="meta" style="margin-top:30px"><div class="box" style="min-height:70px"><h4>${tt('عن SSPM', 'For SSPM')}</h4>${tt('الاسم والتوقيع', 'Name & signature')}</div><div class="box" style="min-height:70px"><h4>${tt('اطلع العميل', 'Client acknowledgement')}</h4>${tt('الاسم والتوقيع', 'Name & signature')}</div></div>
      <div class="bar"></div></div>`;
  on(el, 'click', '[data-x="print"]', () => import('../core.js').then((m) => m.printPage(`${s.ref}`)));
  on(el, 'click', '[data-x="xlsx"]', async () => {
    try {
      const X = await import('../engine/xlsx.js');
      const cols = [{ key: 'n', label: '#', type: 'number', width: 6 }, { key: 'section', label: I('القسم', 'Section'), width: 22 }, { key: 'item', label: I('البند', 'Item'), width: 40 }, { key: 'ref_no', label: I('المرجع', 'Reference'), width: 16 },
        { key: 'result', label: I('النتيجة', 'Result'), width: 16 }, { key: 'severity', label: I('الأهمية', 'Importance'), width: 12 }, { key: 'finding', label: I('الملاحظة', 'Finding'), width: 44 }, { key: 'recommendation', label: I('التوصية', 'Recommendation'), width: 44 }];
      const data = rows.map((r, i) => ({ n: i + 1, section: r.section, item: r.item, ref_no: r.ref_no, result: lbl('review_result', r.result), severity: ['note', 'nonconform'].includes(r.result) ? lbl('severity', r.severity) : '', finding: r.finding, recommendation: r.recommendation }));
      await saveBlob(X.writeXlsx([{ name: 'Review', title: `SSPM — ${title} — ${s.ref} — ${s.client_name_ar || ''}`, rtl: S.lang !== 'en', columns: cols, rows: data }]), `SSPM-${s.ref}-review.xlsx`);
    } catch (e) { fail(e); }
  });
}
