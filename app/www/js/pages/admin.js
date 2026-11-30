import { S, GET, POST, PUT, DEL, t, tt, nm, ic, esc, $, $$, on, toast, fail, can, qs, date, dateTime, num, formModal, confirmBox, modal, refreshLookups, L, tableHtml, downloadUrl, fsize, ENG } from '../core.js';
import { head, btn, listView, tabs, actLabel, entLabel, diffText } from './common.js';
import { notifHref } from '../app.js';

const MOD = { dashboard: ['لوحة التحكم', 'Dashboard'], projects: ['المشاريع والمراحل', 'Projects & phases'], services: ['الخدمات المستقلة', 'Services'], visits: ['الزيارات الميدانية', 'Site visits'],
  subscriptions: ['الاشتراكات', 'Subscriptions'], tenders: ['المناقصات', 'Tenders'], documents: ['المستندات', 'Documents'], contracts: ['العقود', 'Contracts'], invoices: ['الفواتير', 'Invoices'],
  payments: ['الدفعات', 'Payments'], expenses: ['المصروفات', 'Expenses'], parties: ['العملاء والمقاولون', 'CRM'], tasks: ['المهام', 'Tasks'], users: ['الموظفون', 'Staff'], reports: ['التقارير', 'Reports'],
  settings: ['الإعدادات والأدوار', 'Settings & roles'], audit: ['سجل التدقيق', 'Audit log'] };
const ACTS = { view: ['عرض', 'View'], create: ['إضافة', 'Create'], edit: ['تعديل', 'Edit'], delete: ['حذف/إلغاء', 'Delete/void'], export: ['تصدير', 'Export'] };

/* ======================= USERS & ROLES ======================= */
const userFields = (isNew) => (ENG.mod ? [
  { k: 'name_ar', l: ['الاسم (عربي)', 'Name (Arabic)'], req: true }, { k: 'name_en', l: ['الاسم (إنجليزي)', 'Name (English)'], dir: 'ltr' },
  { k: 'phone', l: ['الهاتف', 'Phone'], dir: 'ltr' }, { k: 'email', l: ['البريد الإلكتروني', 'Email'], type: 'email', dir: 'ltr' },
  { k: 'job_title', l: ['المسمى الوظيفي', 'Job title'] }, { k: 'role_id', l: ['الدور', 'Role'], type: 'select', req: true, opts: () => S.lookups.roles.map((r) => [r.id, nm(r)]) },
  !isNew && { k: 'active', l: ['نشط', 'Active'], type: 'bool' },
] : [
  { k: 'name_ar', l: ['الاسم (عربي)', 'Name (Arabic)'], req: true }, { k: 'name_en', l: ['الاسم (إنجليزي)', 'Name (English)'], dir: 'ltr' },
  { k: 'email', l: ['البريد الإلكتروني (اسم الدخول)', 'Email (login)'], type: 'email', req: true, dir: 'ltr' }, { k: 'phone', l: ['الهاتف', 'Phone'], dir: 'ltr' },
  { k: 'job_title', l: ['المسمى الوظيفي', 'Job title'] }, { k: 'role_id', l: ['الدور والصلاحيات', 'Role'], type: 'select', req: true, opts: () => S.lookups.roles.map((r) => [r.id, nm(r)]) },
  { k: 'password', l: [isNew ? 'كلمة مرور مؤقتة' : 'إعادة تعيين كلمة المرور (اختياري)', isNew ? 'Temporary password' : 'Reset password (optional)'], type: 'password', req: isNew, hint: ['10 أحرف على الأقل مع أرقام — سيُطلب من الموظف تغييرها عند أول دخول', 'Min 10 chars incl. numbers — user must change it on first login'] },
  !isNew && { k: 'active', l: ['الحساب نشط', 'Account active'], type: 'bool' },
]).filter(Boolean);
export async function users({ el, query }) {
  const tab = query.tab || 'users';
  if (tab === 'roles') return roles(el);
  await listView({ el, query, url: '/users', kicker: t('g_admin'), title: t('users'), sub: tt('الموظفون والمهندسون ومديرو المشاريع — مع صلاحيات لكل وحدة ولكل إجراء', 'Staff, engineers and PMs — with per-module, per-action permissions'),
    actions: `<a class="btn" href="#/users?tab=roles">${ic('shield')}${tt('الأدوار والصلاحيات', 'Roles & permissions')}</a>${can('users', 'create') ? btn('new', tt('موظف جديد', 'New user'), 'plus', 'btn-primary') : ''}`,
    filters: [{ k: 'role_id', l: ['الدور', 'Role'], opts: () => S.lookups.roles.map((r) => [r.id, nm(r)]) }, { k: 'active', l: ['الحالة', 'Status'], opts: () => [[1, tt('نشط', 'Active')], [0, tt('موقوف', 'Inactive')]] }],
    cols: [{ k: 'name_ar', l: ['الموظف', 'Employee'], main: true, render: (r) => `<b>${esc(nm(r))}</b><small class="ltr">${esc(r.email)}</small>` }, { k: 'job_title', l: ['المسمى', 'Title'] },
      { k: 'role_ar', l: ['الدور', 'Role'], render: (r) => `<span class="tag">${esc(S.lang === 'en' ? r.role_en : r.role_ar)}</span>` }, { k: 'open_tasks', l: ['مهام مفتوحة', 'Open tasks'], type: 'num' },
      { k: 'last_login_at', l: ['آخر دخول', 'Last login'], render: (r) => `<small>${r.last_login_at ? dateTime(r.last_login_at) : '—'}</small>` }, { k: 'active', l: ['الحالة', 'Status'], render: (r) => (r.active ? `<span class="pill ok">${tt('نشط', 'Active')}</span>` : `<span class="pill muted">${tt('موقوف', 'Inactive')}</span>`) }],
    onRow: async (r) => { if (!can('users', 'edit')) return; if (await formModal({ title: esc(nm(r)), fields: userFields(false), values: r, submit: (v) => PUT(`/users/${r.id}`, v) })) { await refreshLookups(); toast(t('saved')); window.SSPM_RELOAD(); } },
    bind: (root, reload) => on(root, 'click', '[data-act="new"]', async () => { if (await formModal({ title: tt('موظف جديد', 'New user'), fields: userFields(true), submit: (v) => POST('/users', v) })) { await refreshLookups(); toast(t('saved')); reload(); } }) });
}
async function roles(el) {
  const rows = (await GET('/roles')).rows; const ed = can('settings', 'edit');
  el.innerHTML = `${head({ crumbs: [['#/users', t('users')], [null, tt('الأدوار', 'Roles')]], kicker: t('g_admin'), title: tt('الأدوار والصلاحيات', 'Roles & permissions'),
    sub: tt('لكل دور صلاحيات منفصلة لكل وحدة ولكل إجراء. «الخاصة به فقط» = يرى ما أُسند إليه أو ما يديره فقط.', 'Each role has separate permissions per module and action. "Own only" = only records assigned to / managed by the user.'),
    actions: ed ? btn('newrole', tt('دور مخصص', 'Custom role'), 'plus', 'btn-primary') : '' })}
    <div class="chips mb">${rows.map((r, i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-role="${r.id}">${esc(nm(r))} <span class="n">${r.users_count}</span></button>`).join('')}</div><div id="mx"></div>`;
  const draw = (role) => {
    const P = JSON.parse(role.permissions || '{}'); const fixed = role.code === 'super_admin' || !ed;
    $('#mx', el).innerHTML = `<div class="card"><div class="card-head"><h3>${esc(nm(role))}</h3>${role.code === 'super_admin' ? `<span class="pill brand">${tt('تحكم كامل — غير قابل للتعديل', 'Full control — locked')}</span>` : ''}<div class="actions">${!fixed ? btn('saveperm', t('save'), 'check', 'btn-sm btn-primary') : ''}${!role.is_system && ed ? btn('delrole', '', 'trash', 'btn-sm btn-ghost btn-danger') : ''}</div></div>
      <div class="table-wrap"><table class="t matrix"><thead><tr><th>${tt('الوحدة', 'Module')}</th>${Object.values(ACTS).map((a) => `<th>${esc(tt(...a))}</th>`).join('')}</tr></thead><tbody>
      ${S.meta.modules.map((m) => `<tr><td>${esc(tt(...MOD[m]))}</td>${S.meta.actions.map((a) => { const v = role.code === 'super_admin' ? true : P[m]?.[a] || false; const val = v === true ? 'all' : v === 'own' ? 'own' : 'none';
        return `<td><select data-m="${m}" data-a="${a}" ${fixed ? 'disabled' : ''}><option value="none" ${val === 'none' ? 'selected' : ''}>✕</option><option value="all" ${val === 'all' ? 'selected' : ''}>✓ ${tt('الكل', 'All')}</option>${['view', 'edit'].includes(a) ? `<option value="own" ${val === 'own' ? 'selected' : ''}>◐ ${tt('الخاصة به فقط', 'Own only')}</option>` : ''}</select></td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>`;
    on($('#mx', el), 'click', '[data-act="saveperm"]', async () => {
      const np = {}; $$('select[data-m]', el).forEach((s) => { np[s.dataset.m] = np[s.dataset.m] || {}; if (s.value !== 'none') np[s.dataset.m][s.dataset.a] = s.value === 'all' ? true : 'own'; });
      try { await PUT(`/roles/${role.id}`, { permissions: np }); role.permissions = JSON.stringify(np); toast(t('saved')); } catch (e) { fail(e); }
    });
    on($('#mx', el), 'click', '[data-act="delrole"]', async () => { if (await confirmBox(t('are_you_sure'), { danger: true })) { try { await DEL(`/roles/${role.id}`); window.SSPM_RELOAD(); } catch (e) { fail(e); } } });
  };
  draw(rows[0]);
  on(el, 'click', '[data-role]', (e, b) => { $$('[data-role]', el).forEach((x) => x.classList.toggle('on', x === b)); draw(rows.find((r) => r.id === Number(b.dataset.role))); });
  on(el, 'click', '[data-act="newrole"]', async () => { if (await formModal({ title: tt('دور مخصص', 'Custom role'), size: 'narrow', fields: [{ k: 'code', l: ['الرمز (إنجليزي)', 'Code'], req: true, full: true, dir: 'ltr' }, { k: 'name_ar', l: ['الاسم (عربي)', 'Name (Arabic)'], req: true, full: true }, { k: 'name_en', l: ['الاسم (إنجليزي)', 'Name (English)'], full: true }], submit: (v) => POST('/roles', { ...v, permissions: { dashboard: { view: true } } }) })) { await refreshLookups(); window.SSPM_RELOAD(); } });
}

/* ======================= SETTINGS ======================= */
export async function settings({ el, params }) {
  const tab = params[0] || 'company'; const ed = can('settings', 'edit');
  const s = await GET('/settings');
  el.innerHTML = `${head({ kicker: t('g_admin'), title: t('settings') })}${tabs('#/settings', [['company', tt('بيانات الشركة', 'Company')], ['finance', tt('المالية والضريبة', 'Finance & VAT')], ['alerts', tt('التنبيهات', 'Alerts')],
    ['lists', tt('القوائم', 'Lists')], ['templates', tt('قوالب المراحل', 'Phase templates')], ed && ['backup', tt('النسخ الاحتياطي', 'Backups')], ['integrations', tt('التكاملات المستقبلية', 'Integrations')]], tab)}<div id="st"></div>`;
  const T = $('#st', el);
  const form = (key, fields) => {
    T.innerHTML = `<div class="card card-pad"><form class="form">${fields.map((f) => `<div class="field ${f.full ? 'full' : ''}"><label>${esc(tt(...f.l))}</label>${f.type === 'textarea' ? `<textarea name="${f.k}" rows="3" ${ed ? '' : 'disabled'}>${esc(s[key][f.k] ?? '')}</textarea>` : f.type === 'bool' ? `<label class="check"><input type="checkbox" name="${f.k}" ${s[key][f.k] !== false ? 'checked' : ''} ${ed ? '' : 'disabled'}> ${t('yes')}</label>` : `<input name="${f.k}" type="${f.type || 'text'}" value="${esc(s[key][f.k] ?? '')}" ${f.dir ? `dir="${f.dir}"` : ''} ${ed ? '' : 'disabled'}>`}${f.hint ? `<span class="hint">${esc(tt(...f.hint))}</span>` : ''}</div>`).join('')}</form>
      ${ed ? `<div class="row mt"><span class="spacer"></span><button class="btn btn-primary" data-save>${t('save')}</button></div>` : ''}</div>`;
    on(T, 'click', '[data-save]', async () => {
      const o = { ...s[key] }; for (const f of fields) { const i = $(`[name="${f.k}"]`, T); o[f.k] = f.type === 'bool' ? i.checked : f.type === 'number' ? Number(i.value) : i.value; }
      try { await PUT(`/settings/${key}`, o); S.meta = await GET('/meta'); toast(t('saved')); } catch (e) { fail(e); }
    });
  };
  if (tab === 'company') form('company', [{ k: 'name_ar', l: ['اسم الشركة (عربي)', 'Company name (Arabic)'] }, { k: 'name_en', l: ['اسم الشركة (إنجليزي)', 'Company name (English)'], dir: 'ltr' }, { k: 'legal_name', l: ['الاسم القانوني', 'Legal name'], dir: 'ltr' },
    { k: 'trn', l: ['الرقم الضريبي TRN', 'Tax registration no. (TRN)'], dir: 'ltr', hint: ['يظهر على الفواتير الضريبية', 'Shown on tax invoices'] }, { k: 'address_ar', l: ['العنوان (عربي)', 'Address (Arabic)'] }, { k: 'address_en', l: ['العنوان (إنجليزي)', 'Address (English)'], dir: 'ltr' },
    { k: 'phone', l: ['الهاتف', 'Phone'], dir: 'ltr' }, { k: 'whatsapp', l: ['واتساب', 'WhatsApp'], dir: 'ltr' }, { k: 'email', l: ['البريد', 'Email'], dir: 'ltr' }, { k: 'website', l: ['الموقع الإلكتروني', 'Website'], dir: 'ltr' },
    { k: 'tagline', l: ['الشعار النصي', 'Tagline'], full: true, dir: 'ltr' }, { k: 'bank_details', l: ['بيانات الحساب البنكي (تظهر على الفاتورة)', 'Bank details (printed on invoices)'], type: 'textarea', full: true }]);
  if (tab === 'finance') form('finance', [{ k: 'currency', l: ['العملة الافتراضية', 'Default currency'], dir: 'ltr', hint: ['AED — مهيأ لإضافة عملات أخرى مستقبلًا', 'AED — ready for more currencies later'] },
    { k: 'vat_enabled', l: ['تفعيل ضريبة القيمة المضافة', 'VAT enabled'], type: 'bool' }, { k: 'vat_rate', l: ['نسبة ضريبة القيمة المضافة %', 'VAT rate %'], type: 'number', hint: ['5% في الإمارات — قابلة للتعديل حسب المتطلبات الضريبية المعتمدة', '5% in the UAE — adjustable per applicable tax rules'] },
    { k: 'payment_terms_days', l: ['مهلة السداد الافتراضية (يوم)', 'Default payment terms (days)'], type: 'number' },
    { k: 'invoice_terms_ar', l: ['شروط الفاتورة (عربي)', 'Invoice terms (Arabic)'], type: 'textarea', full: true }, { k: 'invoice_terms_en', l: ['شروط الفاتورة (إنجليزي)', 'Invoice terms (English)'], type: 'textarea', full: true }]);
  if (tab === 'alerts') form('alerts', [{ k: 'payment_due_days', l: ['التنبيه قبل استحقاق الدفعة (أيام)', 'Alert before payment due (days)'], type: 'number' }, { k: 'visit_days', l: ['التنبيه قبل الزيارة (أيام)', 'Alert before a visit (days)'], type: 'number' },
    { k: 'contract_end_days', l: ['التنبيه قبل انتهاء العقد (أيام)', 'Before contract end (days)'], type: 'number' }, { k: 'subscription_end_days', l: ['قبل انتهاء الاشتراك (أيام)', 'Before subscription end (days)'], type: 'number' },
    { k: 'phase_due_days', l: ['قبل موعد تسليم مرحلة (أيام)', 'Before phase due (days)'], type: 'number' }, { k: 'tender_close_days', l: ['قبل إغلاق المناقصة (أيام)', 'Before tender closing (days)'], type: 'number' },
    { k: 'invoice_generate_days_ahead', l: ['توليد فاتورة الاشتراك قبل بداية الدورة بـ (أيام)', 'Generate subscription invoice N days before the cycle'], type: 'number' }]);
  if (tab === 'lists') {
    const keys = [['service_types', tt('أنواع الخدمات', 'Service types')], ['project_types', tt('أنواع المشاريع', 'Project types')], ['expense_categories', tt('تصنيفات المصروفات', 'Expense categories')]];
    T.innerHTML = keys.map(([k, l]) => `<div class="card mb"><div class="card-head"><h3>${esc(l)}</h3><div class="actions">${ed ? `<button class="btn btn-sm" data-addl="${k}">${ic('plus')}${t('add')}</button><button class="btn btn-sm btn-primary" data-savel="${k}">${t('save')}</button>` : ''}</div></div>
      <table class="t lines-table" data-list="${k}"><thead><tr><th>${tt('الرمز', 'Code')}</th><th>${tt('عربي', 'Arabic')}</th><th>${tt('إنجليزي', 'English')}</th></tr></thead><tbody>${s[k].map((x) => `<tr><td><input value="${esc(x.code)}" dir="ltr" ${ed ? '' : 'disabled'}></td><td><input value="${esc(x.ar)}" ${ed ? '' : 'disabled'}></td><td><input value="${esc(x.en)}" dir="ltr" ${ed ? '' : 'disabled'}></td></tr>`).join('')}</tbody></table></div>`).join('');
    on(T, 'click', '[data-addl]', (e, b) => $(`[data-list="${b.dataset.addl}"] tbody`, T).insertAdjacentHTML('beforeend', '<tr><td><input dir="ltr"></td><td><input></td><td><input dir="ltr"></td></tr>'));
    on(T, 'click', '[data-savel]', async (e, b) => { const k = b.dataset.savel; const rows = $$(`[data-list="${k}"] tbody tr`, T).map((tr) => { const i = $$('input', tr); return { code: i[0].value.trim(), ar: i[1].value.trim(), en: i[2].value.trim() }; }).filter((x) => x.code && x.ar);
      try { await PUT(`/settings/${k}`, rows); S.meta = await GET('/meta'); toast(t('saved')); } catch (err) { fail(err); } });
  }
  if (tab === 'templates') {
    const tpls = (await GET('/phase_templates')).rows;
    T.innerHTML = `<div class="row mb"><span class="muted">${tt('القوالب تُستخدم عند إنشاء مشروع؛ يمكن تعديل المراحل لكل مشروع بعد ذلك.', 'Templates seed new projects; phases stay editable per project.')}</span><span class="spacer"></span>${can('projects', 'create') ? btn('ntpl', tt('قالب جديد', 'New template'), 'plus', 'btn-primary') : ''}</div>
      ${tpls.map((tp) => { const ph = JSON.parse(tp.phases || '[]'); return `<div class="card mb"><div class="card-head"><h3>${esc(nm(tp))}</h3><span class="tag">${ph.length} ${t('phases')}</span><div class="actions">${can('projects', 'edit') ? `<button class="btn btn-sm" data-etpl="${tp.id}">${ic('edit')}</button>` : ''}</div></div>
        <div class="card-body"><ol style="margin:0;padding-inline-start:20px;columns:2">${ph.map((p) => `<li>${esc(nm(p))}${p.days ? ` <small class="muted">(${p.days} ${t('days')})</small>` : ''}</li>`).join('')}</ol></div></div>`; }).join('')}`;
    const editTpl = async (tp) => {
      const ph = tp ? JSON.parse(tp.phases || '[]') : [];
      const r = await formModal({ title: tp ? esc(nm(tp)) : tt('قالب جديد', 'New template'), fields: [{ k: 'name_ar', l: ['اسم القالب', 'Template name'], req: true }, { k: 'name_en', l: ['الاسم (إنجليزي)', 'Name (English)'], dir: 'ltr' },
        { k: 'phases', l: ['المراحل — سطر لكل مرحلة: الاسم العربي | الاسم الإنجليزي | عدد الأيام (اختياري)', 'Phases — one per line: Arabic | English | days (optional)'], type: 'textarea', rows: 12, req: true }],
        values: { name_ar: tp?.name_ar, name_en: tp?.name_en, phases: ph.map((p) => [p.name_ar, p.name_en || '', p.days || ''].join(' | ')).join('\n') },
        submit: (v) => { const phases = v.phases.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((x) => x[0]).map(([a, e, d]) => ({ name_ar: a, name_en: e || null, days: d ? Number(d) : undefined }));
          return tp ? PUT(`/phase_templates/${tp.id}`, { ...v, phases }) : POST('/phase_templates', { ...v, phases }); } });
      if (r) { await refreshLookups(); toast(t('saved')); window.SSPM_RELOAD(); }
    };
    on(T, 'click', '[data-act="ntpl"]', () => editTpl(null));
    on(T, 'click', '[data-etpl]', (e, b) => editTpl(tpls.find((x) => x.id === Number(b.dataset.etpl))));
  }
  if (tab === 'backup') {
    const list = await GET('/backups');
    T.innerHTML = `<div class="card"><div class="card-head"><h3>${ic('database')} ${tt('النسخ الاحتياطية', 'Backups')}</h3><div class="actions">${btn('bk', tt('إنشاء نسخة الآن', 'Back up now'), 'database', 'btn-sm btn-primary')}${btn('jobs', tt('تشغيل المهام المجدولة الآن', 'Run scheduled jobs now'), 'refresh', 'btn-sm')}</div></div>
      <div class="card-body muted small">${tt('يُنشئ النظام نسخة احتياطية يومية تلقائيًا ويحتفظ بآخر 30 نسخة. نزّل نسخة دورية واحفظها خارج الخادم (مثلًا Google Drive).', 'A daily backup is taken automatically (last 30 kept). Download one regularly and keep it off-server (e.g. Google Drive).')}</div>
      ${tableHtml([{ k: 'name', l: ['الملف', 'File'], main: true, render: (r) => `<span class="ref">${esc(r.name)}</span>` }, { k: 'size', l: ['الحجم', 'Size'], render: (r) => fsize(r.size) }, { k: 'at', l: ['التاريخ', 'Date'], render: (r) => dateTime(r.at) },
        { k: 'x', l: ['', ''], render: (r) => `<button class="btn btn-sm" data-bdl="${esc(r.name)}">${ic('download')}</button>` }], list.map((x, i) => ({ ...x, id: i })), { click: false })}</div>`;
    on(T, 'click', '[data-act="bk"]', async () => { try { await POST('/backups'); toast(t('saved')); window.SSPM_RELOAD(); } catch (e) { fail(e); } });
    on(T, 'click', '[data-act="jobs"]', async () => { try { await POST('/jobs/run'); toast(t('saved')); } catch (e) { fail(e); } });
    on(T, 'click', '[data-bdl]', (e, b) => downloadUrl(`/backups/${b.dataset.bdl}`, b.dataset.bdl).catch(fail));
  }
  if (tab === 'integrations') {
    const items = [['mail', tt('البريد الإلكتروني', 'Email notifications'), tt('جدول الإشعارات يحتوي حقل email_status — يكفي ربط خادم SMTP لإرسال التنبيهات.', 'Notifications carry email_status — plug in an SMTP worker to send them.')],
      ['phone', 'WhatsApp Business', tt('حقل whatsapp_status جاهز للربط مع WhatsApp Business API لإرسال تذكير الدفعات والزيارات.', 'whatsapp_status is ready for WhatsApp Business API reminders.')],
      ['wallet', tt('بوابة الدفع الإلكتروني', 'Payment gateway'), tt('التحصيل حاليًا يُسجّل يدويًا. طريقة الدفع «دفع إلكتروني» ومفتاح idempotency جاهزان لاستقبال إشعارات بوابة دفع (Webhook) دون احتساب مزدوج.', 'Collections are recorded manually today. The "online" method and idempotency keys are ready for gateway webhooks without double counting.')],
      ['layers', tt('قراءة BOQ و PDF بالذكاء الاصطناعي', 'AI reading of BOQ & PDF'), tt('المستندات مخزنة بإصداراتها وبصمة SHA-256؛ يمكن إضافة خدمة تحليل تستخرج البنود مباشرة إلى جدول كميات المناقصة.', 'Documents are versioned with SHA-256; an AI parser can push extracted items straight into the tender BOQ.')],
      ['link', tt('واجهة API لتطبيق الموبايل', 'API for a mobile app'), tt('جميع العمليات متاحة عبر REST API تحت /api/v1 بنفس الصلاحيات.', 'Every operation is available via the REST API under /api/v1 with the same permissions.')]];
    T.innerHTML = `<div class="grid g2">${items.map(([i, a, b]) => `<div class="card card-pad"><div class="row" style="align-items:flex-start;gap:12px"><span class="avatar" style="background:hsl(var(--brand)/.12);color:hsl(var(--brand))">${ic(i).replace('<svg', '<svg style="width:18px;height:18px"')}</span><div><b style="font:700 15px var(--font-display)">${esc(a)}</b><p class="muted small" style="margin-top:4px">${esc(b)}</p><span class="pill muted">${tt('جاهز للتطوير', 'Ready to extend')}</span></div></div></div>`).join('')}</div>`;
  }
}

/* ======================= AUDIT ======================= */
export async function audit({ el, query }) {
  await listView({ el, query, url: '/audit', kicker: tt('الأمان', 'Security'), title: t('audit'), sub: tt('تسجيل جميع العمليات الحساسة: من قام بالتعديل ومتى وما الذي تغيّر', 'Every sensitive operation: who changed what and when'), limit: 100, dates: true,
    filters: [{ k: 'action', l: ['الإجراء', 'Action'], opts: () => ['create', 'update', 'archive', 'delete', 'void', 'issue', 'login', 'login_failed', 'export', 'convert_to_project', 'award'].map((a) => [a, actLabel(a)]) },
      { k: 'user_id', l: ['المستخدم', 'User'], opts: L.users }],
    cols: [{ k: 'at', l: ['الوقت', 'Time'], render: (r) => `<small class="nowrap">${dateTime(r.at)}</small>` }, { k: 'user_name', l: ['المستخدم', 'User'] }, { k: 'action', l: ['الإجراء', 'Action'], render: (r) => `<span class="tag">${esc(actLabel(r.action))}</span>` },
      { k: 'entity_type', l: ['السجل', 'Record'], main: true, render: (r) => `<b>${esc(entLabel(r.entity_type))}</b> <span class="ref">${esc(r.entity_ref || (r.entity_id ? '#' + r.entity_id : ''))}</span>` },
      { k: 'after_json', l: ['التغييرات', 'Changes'], render: (r) => `<small>${diffText(r.before_json, r.after_json)}</small>` }, { k: 'ip', l: ['IP', 'IP'], render: (r) => `<small class="ref">${esc(r.ip || '')}</small>` }] });
}

/* ======================= NOTIFICATIONS PAGE ======================= */
export async function notificationsPage({ el }) {
  const r = await GET('/notifications?limit=300');
  el.innerHTML = `${head({ kicker: tt('مركز الإشعارات', 'Notification centre'), title: t('notifications'), sub: tt('تنبيهات الاستحقاقات والتأخير والزيارات والعقود والاشتراكات والمراحل والمناقصات والمهام — قابلة للربط بالبريد وWhatsApp لاحقًا', 'Dues, delays, visits, contracts, subscriptions, phases, tenders & tasks — email/WhatsApp-ready'),
      actions: btn('readall', t('mark_all_read'), 'check') })}
    <div class="card">${r.rows.length ? r.rows.map((n) => `<a class="notif ${n.severity} ${n.read_at ? '' : 'unread'}" href="${notifHref(n)}" data-nid="${n.id}"><i></i><div style="flex:1"><p>${esc(tt(n.title_ar, n.title_en))}</p><small>${dateTime(n.created_at)}</small></div></a>`).join('') : `<div class="empty">${t('no_data')}</div>`}</div>`;
  on(el, 'click', '[data-act="readall"]', async () => { await POST('/notifications/read', { all: true }); window.SSPM_RELOAD(); });
  on(el, 'click', '[data-nid]', (e, a) => POST('/notifications/read', { ids: [a.dataset.nid] }));
}
