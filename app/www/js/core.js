/* SSPM Management System — core: API client, i18n, formatting, UI kit (modal, form, table, charts) */
import * as O from './offline.js';

/* ===================== state ===================== */
export const S = { user: null, meta: null, lookups: null, lang: document.documentElement.lang || 'ar' };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
export { store };

/* ===================== API ===================== */
export class ApiError extends Error { constructor(code, status, data) { super(code); this.code = code; this.status = status; this.data = data; } }
/* changes that may be queued on the device while offline (not sign-in, backups or jobs) */
const QUEUEABLE = (url) => !/^\/(auth|backups|jobs)\b/.test(url);
/* device edition: the same API answered on this device (Claude link / phone / computer) */
export const ENG = { mode: null, mod: null };
export async function api(method, url, body, opts = {}) {
  if (ENG.mod) {
    try {
      const r = await ENG.mod.handle(method, url, body, opts.headers);
      return opts.raw ? { ok: true, __file: r.__file, filename: r.filename, blob: async () => r.__file } : r;
    } catch (e) {
      if (!e || !e.code) console.error(e);
      if (e && e.status === 401 && !/^\/auth\//.test(url)) location.hash = '#/login';
      throw new ApiError((e && e.code) || 'error', (e && e.status) || 500, { error: e && e.code, ...((e && e.extra) || {}) });
    }
  }
  const isRaw = body instanceof Blob || body instanceof ArrayBuffer;
  const key = method !== 'GET' ? (opts.key || uid()) : null;
  let r;
  try {
    if (method !== 'GET' && !navigator.onLine && QUEUEABLE(url)) throw new TypeError('offline');
    r = await fetch('/api/v1' + url, {
      method, credentials: 'same-origin',
      headers: { 'X-Requested-With': 'sspm', ...(key ? { 'X-Idempotency-Key': key } : {}), ...(body !== undefined && !isRaw ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
      body: body === undefined ? undefined : isRaw ? body : JSON.stringify(body),
    });
  } catch (netErr) {
    /* no connection → read from the device / queue the change for sync */
    if (method === 'GET' && !opts.raw) {
      const c = await O.cacheGet(url);
      if (c !== undefined) { setOffline(true); return c; }
      setOffline(true); throw new ApiError('offline_not_cached', 0);
    }
    if (method !== 'GET' && QUEUEABLE(url)) {
      await O.enqueue({ id: key, method, url, body: isRaw ? body : (body ?? {}), raw: isRaw, headers: opts.headers || null });
      setOffline(true);
      toast(S.lang === 'en' ? 'Saved on this device — it will sync when the connection returns' : 'حُفظ على الجهاز — سيُزامن تلقائيًا عند عودة الاتصال');
      return { __queued: true };
    }
    throw new ApiError('offline', 0);
  }
  setOffline(false);
  if (opts.raw) { if (!r.ok) throw new ApiError((await r.json().catch(() => ({}))).error || 'error', r.status); return r; }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && !url.startsWith('/auth/login')) { location.hash = '#/login'; }
    throw new ApiError(data.error || 'error', r.status, data);
  }
  if (method === 'GET' && !/^\/search/.test(url)) O.cachePut(url, data);
  return data;
}
export function setOffline(v) { if (S.offline !== v) { S.offline = v; document.documentElement.classList.toggle('is-offline', v); O.emit(); } }
export const GET = (u) => api('GET', u);
export const POST = (u, b) => api('POST', u, b ?? {});
export const PUT = (u, b) => api('PUT', u, b);
export const DEL = (u) => api('DELETE', u);
export const qs = (o) => { const p = Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''); return p.length ? '?' + new URLSearchParams(p).toString() : ''; };

/* ===================== permissions ===================== */
export const can = (module, action = 'view') => { const p = S.user?.permissions?.[module]; return !!(p && (p[action] === true || p[action] === 'own')); };

/* ===================== i18n ===================== */
const D = {
  app_name: ['نظام SSPM الإداري', 'SSPM Management System'], tagline: ['إدارة المشاريع والخدمات الهندسية', 'Engineering projects & services'],
  dashboard: ['لوحة التحكم', 'Dashboard'], notifications: ['الإشعارات', 'Notifications'], projects: ['المشاريع', 'Projects'], services: ['الخدمات المستقلة', 'Standalone services'],
  visits: ['الزيارات الميدانية', 'Site visits'], subscriptions: ['الاشتراكات المتكررة', 'Recurring subscriptions'], tenders: ['المناقصات', 'Tenders'], tasks: ['المهام', 'Tasks'],
  documents: ['المستندات الفنية', 'Technical documents'], contracts: ['العقود', 'Contracts'], invoices: ['الفواتير', 'Invoices'], payments: ['الدفعات المحصلة', 'Payments'], expenses: ['المصروفات', 'Expenses'],
  clients: ['العملاء', 'Clients'], contractors: ['المقاولون', 'Contractors'], suppliers: ['الموردون', 'Suppliers'], reports: ['مركز التقارير', 'Reports centre'], users: ['الموظفون والصلاحيات', 'Staff & roles'],
  settings: ['الإعدادات', 'Settings'], audit: ['سجل التدقيق', 'Audit log'],
  g_main: ['الرئيسية', 'Main'], g_review: ['خدمات المراجعة', 'Review services'], rv_drawings: ['مراجعة المخططات', 'Drawing reviews'], rv_contracts: ['مراجعة العقود', 'Contract reviews'], rv_quotes: ['مراجعة عروض الأسعار', 'Quotation reviews'], rv_tenders: ['المناقصات ومقارنة العروض', 'Tenders & bid comparison'], g_ops: ['العمليات', 'Operations'], g_fin: ['المالية', 'Finance'], g_crm: ['العلاقات', 'Relations'], g_admin: ['الإدارة', 'Administration'],
  search_ph: ['ابحث عن مشروع، عميل، فاتورة...', 'Search projects, clients, invoices…'], new: ['جديد', 'New'], save: ['حفظ', 'Save'], cancel: ['إلغاء', 'Cancel'], close: ['إغلاق', 'Close'],
  edit: ['تعديل', 'Edit'], delete: ['حذف', 'Delete'], archive: ['أرشفة', 'Archive'], view: ['عرض', 'View'], add: ['إضافة', 'Add'], all: ['الكل', 'All'], actions: ['إجراءات', 'Actions'],
  export_xlsx: ['تصدير Excel', 'Export Excel'], export_pdf: ['طباعة / PDF', 'Print / PDF'], print: ['طباعة', 'Print'], download: ['تنزيل', 'Download'], upload: ['رفع ملف', 'Upload'],
  confirm: ['تأكيد', 'Confirm'], are_you_sure: ['هل أنت متأكد؟', 'Are you sure?'], saved: ['تم الحفظ', 'Saved'], deleted: ['تم الحذف', 'Deleted'], loading: ['جارٍ التحميل…', 'Loading…'],
  no_data: ['لا توجد بيانات بعد', 'Nothing here yet'], no_data_hint: ['ابدأ بإضافة أول سجل', 'Start by adding the first record'], search: ['بحث', 'Search'], filter: ['تصفية', 'Filter'],
  from: ['من', 'From'], to: ['إلى', 'To'], total: ['الإجمالي', 'Total'], status: ['الحالة', 'Status'], client: ['العميل', 'Client'], date: ['التاريخ', 'Date'], amount: ['المبلغ', 'Amount'],
  notes: ['ملاحظات', 'Notes'], description: ['الوصف', 'Description'], name_ar: ['الاسم (عربي)', 'Name (Arabic)'], name_en: ['الاسم (إنجليزي)', 'Name (English)'], ref: ['المرجع', 'Ref'],
  logout: ['تسجيل الخروج', 'Sign out'], change_password: ['تغيير كلمة المرور', 'Change password'], theme: ['الهوية اللونية', 'Colour identity'], dark: ['الوضع الداكن', 'Dark mode'],
  login_title: ['تسجيل الدخول', 'Sign in'], email: ['البريد الإلكتروني', 'Email'], password: ['كلمة المرور', 'Password'], signin: ['دخول', 'Sign in'],
  login_hero: ['مركز التحكم <span>الإداري والتشغيلي والمالي</span> لـ SSPM', 'The <span>operational & financial</span> control centre of SSPM'],
  login_sub: ['كل مشروع وخدمة وعقد ومناقصة وزيارة ميدانية — من استلام طلب العميل حتى التسليم النهائي والتحصيل.', 'Every project, service, contract, tender and site visit — from the client\'s request to final handover and collection.'],
  mark_all_read: ['تحديد الكل كمقروء', 'Mark all read'], view_all: ['عرض الكل', 'View all'], details: ['التفاصيل', 'Details'], overview: ['نظرة عامة', 'Overview'],
  phases: ['المراحل', 'Phases'], timeline: ['المخطط الزمني', 'Timeline'], kanban: ['كانبان', 'Kanban'], gantt: ['مخطط جانت', 'Gantt'], finance: ['المالية', 'Finance'], history: ['السجل', 'History'],
  progress: ['نسبة الإنجاز', 'Progress'], start_date: ['تاريخ البداية', 'Start date'], end_date: ['تاريخ الانتهاء', 'End date'], due_date: ['تاريخ الاستحقاق', 'Due date'],
  manager: ['مدير المشروع', 'Project manager'], team: ['فريق العمل', 'Team'], location: ['الموقع', 'Location'], type: ['النوع', 'Type'], value: ['القيمة', 'Value'],
  contract_value: ['قيمة العقد', 'Contract value'], invoiced: ['المفوتر', 'Invoiced'], collected: ['المحصل', 'Collected'], outstanding: ['المتبقي', 'Outstanding'], overdue: ['متأخر', 'Overdue'],
  balance: ['الرصيد المتبقي', 'Balance'], vat: ['ضريبة القيمة المضافة', 'VAT'], subtotal: ['المجموع قبل الضريبة', 'Subtotal'], discount: ['الخصم', 'Discount'], grand_total: ['الإجمالي المستحق', 'Total due'],
  record_payment: ['تسجيل دفعة', 'Record payment'], issue_invoice: ['إصدار الفاتورة', 'Issue invoice'], void: ['إلغاء (إبطال)', 'Void'], reason: ['السبب', 'Reason'],
  owner: ['المسؤول', 'Owner'], assignee: ['المسند إليه', 'Assignee'], priority: ['الأولوية', 'Priority'], comments: ['التعليقات', 'Comments'], attachments: ['المرفقات', 'Attachments'],
  convert_to_project: ['تحويل إلى مشروع متكامل', 'Convert to full project'], create_invoice: ['إنشاء فاتورة', 'Create invoice'], aed: ['د.إ', 'AED'],
  required: ['مطلوب', 'required'], optional: ['اختياري', 'optional'], yes: ['نعم', 'Yes'], no: ['لا', 'No'], today: ['اليوم', 'Today'], days: ['يوم', 'days'],
  recent_activity: ['آخر الأنشطة', 'Recent activity'], alerts_actions: ['تنبيهات وإجراءات مطلوبة', 'Alerts & required actions'], upcoming_visits: ['الزيارات القادمة', 'Upcoming visits'], my_tasks: ['مهامي', 'My tasks'],
  phase_template: ['قالب المراحل', 'Phase template'], none: ['بدون', 'None'], members: ['أعضاء الفريق', 'Team members'], generate: ['توليد', 'Generate'], open: ['فتح', 'Open'],
};
export const t = (k) => (D[k] ? D[k][S.lang === 'en' ? 1 : 0] : k);
export const tt = (ar, en) => (S.lang === 'en' ? (en || ar) : (ar || en));
export const nm = (o, base = 'name') => (o ? (S.lang === 'en' ? (o[base + '_en'] || o[base + '_ar']) : (o[base + '_ar'] || o[base + '_en'])) || '' : '');

/* enum labels */
export const ENUMS = {
  project_status: { planning: ['تخطيط', 'Planning', 'info'], active: ['نشط', 'Active', 'brand'], on_hold: ['متوقف', 'On hold', 'warn'], completed: ['مكتمل', 'Completed', 'ok'], cancelled: ['ملغى', 'Cancelled', 'muted'] },
  review_result: { pending: ['بانتظار التحقق', 'To check', 'muted'], ok: ['مطابق', 'Compliant', 'ok'], note: ['ملاحظة', 'Remark', 'warn'], nonconform: ['غير مطابق', 'Non-compliant', 'bad'], na: ['لا ينطبق', 'N/A', 'muted'] },
  severity: { high: ['عالية', 'High', 'bad'], medium: ['متوسطة', 'Medium', 'warn'], low: ['منخفضة', 'Low', 'info'] },
  phase_status: { pending: ['لم تبدأ', 'Pending', 'muted'], in_progress: ['قيد التنفيذ', 'In progress', 'brand'], done: ['منجزة', 'Done', 'ok'], blocked: ['متعثرة', 'Blocked', 'bad'] },
  service_status: { new: ['جديدة', 'New', 'info'], in_progress: ['قيد التنفيذ', 'In progress', 'brand'], delivered: ['تم التسليم', 'Delivered', 'violet'], closed: ['مغلقة', 'Closed', 'ok'], cancelled: ['ملغاة', 'Cancelled', 'muted'], converted: ['حُوّلت لمشروع', 'Converted', 'violet'] },
  sub_status: { active: ['نشط', 'Active', 'ok'], paused: ['موقوف مؤقتًا', 'Paused', 'warn'], cancelled: ['ملغى', 'Cancelled', 'muted'], expired: ['منتهي', 'Expired', 'muted'] },
  billing_cycle: { weekly: ['أسبوعي', 'Weekly'], monthly: ['شهري', 'Monthly'], yearly: ['سنوي', 'Yearly'] },
  term_type: { open: ['مستمر حتى الإلغاء', 'Until cancelled'], fixed: ['محدد المدة', 'Fixed term'], visit_count: ['بعدد زيارات محدد', 'Fixed number of visits'] },
  visit_status: { scheduled: ['مجدولة', 'Scheduled', 'info'], done: ['منفذة', 'Done', 'ok'], postponed: ['مؤجلة', 'Postponed', 'warn'], cancelled: ['ملغاة', 'Cancelled', 'muted'] },
  visit_kind: { one_time: ['لمرة واحدة', 'One-time', 'brand'], recurring: ['ضمن اشتراك', 'Recurring', 'violet'] },
  tender_status: { draft: ['مسودة', 'Draft', 'muted'], preparing: ['قيد التجهيز', 'Preparing', 'info'], sent: ['مرسلة للمقاولين', 'Sent', 'info'], awaiting: ['بانتظار العروض', 'Awaiting bids', 'warn'],
    analysis: ['قيد التحليل', 'Under analysis', 'violet'], completed: ['مكتملة', 'Completed', 'ok'], awarded: ['تمت الترسية', 'Awarded', 'brand'], cancelled: ['ملغاة', 'Cancelled', 'muted'] },
  invite_status: { invited: ['مدعو', 'Invited', 'info'], declined: ['اعتذر', 'Declined', 'muted'], submitted: ['قدّم عرضًا', 'Submitted', 'ok'] },
  contract_status: { draft: ['مسودة', 'Draft', 'muted'], active: ['ساري', 'Active', 'ok'], completed: ['منتهي', 'Completed', 'info'], terminated: ['مفسوخ', 'Terminated', 'bad'] },
  invoice_status: { draft: ['مسودة', 'Draft', 'muted'], issued: ['صادرة', 'Issued', 'info'], partially_paid: ['مدفوعة جزئيًا', 'Partially paid', 'warn'], paid: ['مدفوعة', 'Paid', 'ok'], void: ['ملغاة', 'Void', 'muted'], overdue: ['متأخرة', 'Overdue', 'bad'] },
  payment_status: { valid: ['معتمدة', 'Valid', 'ok'], void: ['ملغاة', 'Void', 'muted'] },
  method: { bank_transfer: ['تحويل بنكي', 'Bank transfer'], cheque: ['شيك', 'Cheque'], cash: ['نقدًا', 'Cash'], card: ['بطاقة', 'Card'], online: ['دفع إلكتروني', 'Online'], other: ['أخرى', 'Other'] },
  schedule_kind: { advance: ['دفعة مقدمة', 'Advance'], milestone: ['حسب مرحلة إنجاز', 'Milestone'], monthly: ['شهرية', 'Monthly'], recurring: ['دورية متكررة', 'Recurring'], final: ['دفعة نهائية', 'Final'], other: ['حسب الاتفاق', 'As agreed'] },
  schedule_state: { planned: ['مخططة', 'Planned', 'muted'], due: ['مستحقة قريبًا', 'Due soon', 'warn'], invoiced: ['مفوترة', 'Invoiced', 'info'], partial: ['مدفوعة جزئيًا', 'Partial', 'warn'], paid: ['محصلة', 'Paid', 'ok'], overdue: ['متأخرة', 'Overdue', 'bad'] },
  task_status: { todo: ['للتنفيذ', 'To do', 'muted'], in_progress: ['قيد التنفيذ', 'In progress', 'brand'], review: ['قيد المراجعة', 'In review', 'violet'], done: ['منجزة', 'Done', 'ok'], cancelled: ['ملغاة', 'Cancelled', 'muted'] },
  priority: { low: ['منخفضة', 'Low', 'muted'], normal: ['عادية', 'Normal', 'info'], high: ['عالية', 'High', 'warn'], urgent: ['عاجلة', 'Urgent', 'bad'] },
  party_kind: { client: ['عميل', 'Client', 'brand'], contractor: ['مقاول', 'Contractor', 'info'], supplier: ['مورد', 'Supplier', 'violet'] },
  doc_category: { drawing: ['مخططات', 'Drawings'], boq: ['جدول كميات BOQ', 'BOQ'], qto: ['حصر كميات', 'Quantity takeoff'], quote: ['عرض سعر', 'Quotation'], tender: ['مستندات مناقصة', 'Tender docs'],
    contract: ['عقد', 'Contract'], variation: ['تغيير نطاق العمل', 'Scope variation'], ipc: ['مستخلص', 'Payment certificate'], report: ['تقرير فني', 'Technical report'], photo: ['صور الموقع', 'Site photos'],
    payment_proof: ['إثبات دفع', 'Payment proof'], other: ['أخرى', 'Other'] },
  doc_status: { draft: ['مسودة', 'Draft', 'muted'], under_review: ['قيد المراجعة', 'Under review', 'warn'], approved: ['معتمد', 'Approved', 'ok'], superseded: ['ملغى بإصدار أحدث', 'Superseded', 'muted'] },
  entity_type: { project: ['مشروع', 'Project'], service: ['خدمة مستقلة', 'Service'], subscription: ['اشتراك', 'Subscription'], visit: ['زيارة', 'Visit'], tender: ['مناقصة', 'Tender'], other: ['أخرى', 'Other'], contract: ['عقد', 'Contract'], invoice: ['فاتورة', 'Invoice'], payment: ['دفعة', 'Payment'], task: ['مهمة', 'Task'], document: ['مستند', 'Document'] },
  channel: { call: ['اتصال', 'Call'], whatsapp: ['واتساب', 'WhatsApp'], email: ['بريد', 'Email'], meeting: ['اجتماع', 'Meeting'], site: ['زيارة موقع', 'Site'], other: ['أخرى', 'Other'] },
};
export const lbl = (en, v) => { const e = ENUMS[en]?.[v]; return e ? e[S.lang === 'en' ? 1 : 0] : (v ?? ''); };
export const opts = (en) => Object.entries(ENUMS[en]).map(([v, a]) => [v, a[S.lang === 'en' ? 1 : 0]]);
export const pill = (en, v) => { const e = ENUMS[en]?.[v]; return v ? `<span class="pill ${e?.[2] || 'muted'}">${esc(lbl(en, v))}</span>` : ''; };
export const stype = (code) => { const x = (S.meta?.service_types || []).find((s) => s.code === code); return x ? tt(x.ar, x.en) : (code || ''); };
export const ptype = (code) => { const x = (S.meta?.project_types || []).find((s) => s.code === code); return x ? tt(x.ar, x.en) : (code || ''); };
export const ecat = (code) => { const x = (S.meta?.expense_categories || []).find((s) => s.code === code); return x ? tt(x.ar, x.en) : (code || ''); };

/* error messages */
const ERR = {
  invalid_credentials: ['البريد أو كلمة المرور غير صحيحة', 'Wrong email or password'], account_locked: ['تم قفل الحساب مؤقتًا بسبب محاولات فاشلة متكررة (15 دقيقة)', 'Account temporarily locked (15 min)'],
  too_many_attempts: ['محاولات كثيرة، حاول لاحقًا', 'Too many attempts, try later'], forbidden: ['ليست لديك صلاحية لهذا الإجراء', 'You do not have permission for this action'],
  not_found: ['السجل غير موجود أو لا تملك صلاحية الوصول', 'Record not found or not accessible'], required_field: ['يرجى تعبئة الحقول المطلوبة', 'Please fill the required fields'],
  amount_exceeds_balance: ['المبلغ أكبر من الرصيد المتبقي للفاتورة', 'Amount exceeds the invoice balance'], duplicate_payment_reference: ['رقم المرجع/التحويل مسجل مسبقًا — تم منع احتساب الدفعة مرتين', 'This reference is already recorded — duplicate prevented'],
  invoice_not_issued: ['يجب إصدار الفاتورة قبل تسجيل الدفعات', 'Issue the invoice before recording payments'], invoice_void: ['الفاتورة ملغاة', 'Invoice is void'],
  invoice_has_payments_void_first: ['للفاتورة دفعات مسجلة — ألغِ الدفعات أولًا', 'Invoice has payments — void them first'], amount_change_requires_void: ['لا يمكن تعديل مبلغ دفعة معتمدة — ألغِها وسجّل دفعة جديدة', 'Void and re-record to change an amount'],
  already_invoiced: ['تمت فوترة هذا البند مسبقًا', 'Already invoiced'], already_converted: ['تم تحويل الخدمة مسبقًا', 'Already converted'], client_mismatch: ['العميل لا يطابق السجل المرتبط', 'Client does not match the linked record'],
  end_before_start: ['تاريخ النهاية قبل تاريخ البداية', 'End date is before start date'], due_before_issue: ['تاريخ الاستحقاق قبل تاريخ الإصدار', 'Due date before issue date'],
  password_too_short: ['كلمة المرور يجب ألا تقل عن 10 أحرف', 'Password must be at least 10 characters'], password_too_weak: ['يجب أن تحتوي كلمة المرور على حروف وأرقام', 'Password needs letters and numbers'],
  wrong_password: ['كلمة المرور الحالية غير صحيحة', 'Current password is wrong'], password_same: ['كلمة المرور الجديدة مطابقة للقديمة', 'New password equals the old one'],
  duplicate_record: ['السجل موجود مسبقًا (قيمة مكررة)', 'Duplicate record'], record_in_use_or_invalid_link: ['لا يمكن الحذف لارتباط السجل بسجلات أخرى، أو أن الربط غير صحيح', 'Record is in use or link invalid'],
  file_type_not_allowed: ['نوع الملف غير مسموح', 'File type not allowed'], payload_too_large: ['حجم الملف أكبر من المسموح', 'File too large'], end_date_required_for_fixed: ['حدد تاريخ نهاية الاشتراك محدد المدة', 'Fixed term needs an end date'],
  total_visits_required: ['حدد عدد الزيارات الإجمالي', 'Set the total number of visits'], invalid_status: ['لا يمكن تنفيذ الإجراء في الحالة الحالية', 'Not allowed in the current status'],
  reason_required: ['يرجى كتابة السبب', 'Please give a reason'], schedule_has_invoices: ['جدول الدفعات مرتبط بفواتير', 'Schedule already has invoices'], nothing_to_invoice: ['لا يوجد مبلغ متبقٍ للفوترة', 'Nothing left to invoice'],
  visit_price_required: ['حدد سعر الزيارة أولًا', 'Set the visit price first'], visit_billed_by_subscription: ['الزيارة تُفوتر ضمن الاشتراك', 'Billed through the subscription'],
  no_boq_rows_found: ['لم يتم العثور على بنود في الملف', 'No BOQ rows found'], unreadable_spreadsheet: ['تعذرت قراءة الملف', 'Could not read the file'], no_matching_items: ['لم تتطابق أي بنود مع جدول المناقصة', 'No items matched the tender BOQ'],
  invoice_needs_project_or_service: ['يجب ربط الفاتورة بمشروع أو خدمة', 'Link the invoice to a project or service'], client_required: ['اختر العميل', 'Select a client'], invoice_needs_lines: ['أضف بندًا واحدًا على الأقل', 'Add at least one line'],
  payment_date_in_future: ['تاريخ الدفع في المستقبل', 'Payment date is in the future'], deactivate_instead: ['لا يُحذف الموظف — قم بتعطيل حسابه', 'Deactivate the user instead'], cannot_deactivate_self: ['لا يمكنك تعطيل حسابك', 'You cannot deactivate yourself'],
  password_change_required: ['يجب تغيير كلمة المرور أولًا', 'Password change required'], service_converted: ['الخدمة محوّلة لمشروع', 'Service was converted'], csrf_blocked: ['طلب مرفوض', 'Request blocked'],
  items_have_rates: ['بنود المناقصة مسعّرة من المقاولين — لا يمكن استبدالها', 'Items already priced by bidders'], document_needs_link: ['اربط المستند بمشروع أو خدمة', 'Link the document to a record'],
  invalid_value: ['قيمة غير صالحة', 'Invalid value'], unauthorized: ['يرجى تسجيل الدخول', 'Please sign in'], needs_setup: ['أنشئ حساب المدير أولًا', 'Create the admin account first'],
  already_set_up: ['تم إعداد النظام مسبقًا', 'Already set up'], must_change_password: ['يجب تغيير كلمة المرور أولًا', 'Password change required'], file_too_large: ['حجم الملف أكبر من المسموح (20MB)', 'File too large (20 MB max)'],
  files_unavailable: ['رفع الملفات متاح لمحرري الرابط فقط', 'File uploads need editor access to the link'], file_on_device: ['الملف ما زال على جهاز آخر ولم يُزامن بعد', 'The file is still on another device and has not synced yet'],
  file_not_synced: ['الملف غير محفوظ على هذا الجهاز بعد — افتح المزامنة ثم حاول مجددًا', 'File not on this device yet — open sync and try again'], file_missing: ['الملف غير موجود', 'File not found'], offline: ['لا يوجد اتصال بالإنترنت', 'No internet connection'],
  offline_not_cached: ['هذه الصفحة غير محفوظة على الجهاز بعد — افتحها مرة أثناء الاتصال أو اضغط «مزامنة الآن»', 'This page is not saved on the device yet — open it once while online or press “Sync now”'], invoice_total_zero: ['إجمالي الفاتورة صفر', 'Invoice total is zero'], invalid_date: ['تاريخ غير صالح', 'Invalid date'],
};
export const errMsg = (e) => { const c = e?.code || e?.message || 'error'; const m = ERR[c]; let s = m ? m[S.lang === 'en' ? 1 : 0] : (S.lang === 'en' ? `Error: ${c}` : `خطأ: ${c}`); if (c === 'amount_exceeds_balance' && e.data?.balance !== undefined) s += ` (${money(e.data.balance)})`; return s; };

/* ===================== formatting ===================== */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const num = (v, d = 0) => (v === null || v === undefined || v === '' ? '—' : d ? nf2.format(v) : nf0.format(v));
export const money = (v, opt = {}) => { if (v === null || v === undefined || v === '') return '—'; const s = nf2.format(Number(v)); return opt.bare ? s : `<span class="money nowrap">${s} <small class="muted">${t('aed')}</small></span>`; };
export const moneyShort = (v) => { const n = Number(v) || 0; const a = Math.abs(n); const s = a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M' : a >= 1e3 ? (n / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : nf0.format(n); return s; };
const dfmt = () => new Intl.DateTimeFormat(S.lang === 'en' ? 'en-GB' : 'ar-AE-u-nu-latn', { day: '2-digit', month: 'short', year: 'numeric' });
export const date = (s) => { if (!s) return '—'; const d = new Date(String(s).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? esc(s) : dfmt().format(d); };
export const dateTime = (s) => { if (!s) return '—'; const iso = String(s).includes('T') ? s : String(s).replace(' ', 'T') + (String(s).length > 10 ? 'Z' : ''); const d = new Date(iso); if (isNaN(d)) return esc(s);
  return new Intl.DateTimeFormat(S.lang === 'en' ? 'en-GB' : 'ar-AE-u-nu-latn', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d); };
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const addDays = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const progressBar = (p) => `<div class="progress"><div class="track"><span style="width:${Math.max(0, Math.min(100, Number(p) || 0))}%"></span></div><b>${num(p, 0)}%</b></div>`;
export const refTag = (r) => (r ? `<span class="ref">${esc(r)}</span>` : '');
export const fsize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

/* ===================== icons ===================== */
const P = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  service: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  gavel: '<path d="M14 13l-7.5 7.5a2.1 2.1 0 0 1-3-3L11 10"/><path d="M16 16l6-6"/><path d="M8 8l6-6"/><path d="M9 7l8 8"/><path d="M21 11l-8-8"/>',
  check: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/>',
  contract: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 16c1.5-2 2.5 1 4-1s2 1 3.5 0"/>',
  receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M3 10h18"/><circle cx="16.5" cy="15" r="1.3"/><path d="M6 6l9-3 1.5 3"/>',
  expense: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14a5 5 0 0 1 3.5 6"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3"/>',
  helmet: '<path d="M4 15a8 8 0 0 1 16 0"/><path d="M2 15h20v3H2z"/><path d="M10 7V4h4v3"/>',
  truck: '<path d="M2 6h12v10H2z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 15H3a2 2 0 0 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 4.4V3a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', plus: '<path d="M12 5v14M5 12h14"/>', menu: '<path d="M3 6h18M3 12h18M3 18h18"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>', palette: '<circle cx="13.5" cy="6.5" r="1"/><circle cx="17.5" cy="10.5" r="1"/><circle cx="8.5" cy="7.5" r="1"/><circle cx="6.5" cy="12.5" r="1"/><path d="M12 2a10 10 0 0 0 0 20c1.7 0 2-1.3 1.3-2.4-.7-1.2-.2-2.6 1.3-2.6H17a5 5 0 0 0 5-5c0-5.5-4.5-10-10-10z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>', key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M16 7l3 3M18 5l2 2"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>', upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>', printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>', star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>', link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>', play: '<path d="M6 4l14 8-14 8z"/>', stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', back: '<path d="M19 12H5M11 6l-6 6 6 6"/>', alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>',
  layers: '<path d="M12 3l10 5-10 5L2 8z"/><path d="M2 13l10 5 10-5"/>', grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M22 6l-10 7L2 6"/>', award: '<circle cx="12" cy="9" r="6"/><path d="M8.2 13.9L7 22l5-3 5 3-1.2-8.1"/>', database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
};
export const ic = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;

/* ===================== DOM helpers ===================== */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function on(root, event, selector, fn) { root.addEventListener(event, (e) => { const el = e.target.closest(selector); if (el && root.contains(el)) fn(e, el); }); }

export function toast(msg, kind = 'ok') {
  let box = $('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
  const el = document.createElement('div'); el.className = `toast ${kind}`; el.textContent = msg; box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }, kind === 'bad' ? 5200 : 2800);
}
export const fail = (e) => { console.error(e); toast(errMsg(e), 'bad'); };

/* ===================== modal ===================== */
export function modal({ title, body, foot, size = '', onOpen }) {
  return new Promise((resolve) => {
    const back = document.createElement('div'); back.className = 'modal-back';
    back.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true"><div class="modal-head"><h3>${title}</h3><button class="icon-btn x" data-x>${ic('x')}</button></div>
      <div class="modal-body">${body}</div>${foot !== null ? `<div class="modal-foot">${foot || `<button class="btn" data-x>${t('close')}</button>`}</div>` : ''}</div>`;
    document.body.appendChild(back);
    const close = (v) => { back.remove(); document.removeEventListener('keydown', key); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', key);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(null); });
    on(back, 'click', '[data-x]', () => close(null));
    if (onOpen) onOpen(back.querySelector('.modal'), close);
  });
}
export async function confirmBox(msg, { danger = false, okText, input } = {}) {
  return modal({ title: t('confirm'), size: 'narrow',
    body: `<p style="margin:0 0 ${input ? '12px' : 0}">${msg}</p>${input ? `<div class="field"><label>${input}</label><textarea id="cf-in" rows="3"></textarea></div>` : ''}`,
    foot: `<button class="btn" data-x>${t('cancel')}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${okText || t('confirm')}</button>`,
    onOpen: (m, close) => on(m, 'click', '[data-ok]', () => { if (input) { const v = $('#cf-in', m).value.trim(); if (!v) { $('#cf-in', m).focus(); return; } close(v); } else close(true); }) });
}

/* ===================== forms ===================== */
/* field: {k, l:[ar,en], type, req, opts:[[v,label]] | fn, full, hint, step, min, dflt, show:(vals)=>bool, sec} */
function fieldHtml(f, v) {
  if (f.sec) return `<div class="form-sec">${esc(tt(...f.sec))}</div>`;
  const id = `f_${f.k}`; const label = `${esc(tt(...f.l))}${f.req ? ' <span class="req">*</span>' : ''}`;
  const val = v ?? f.dflt ?? '';
  let input;
  const opsList = typeof f.opts === 'function' ? f.opts() : f.opts;
  switch (f.type) {
    case 'textarea': input = `<textarea id="${id}" name="${f.k}" rows="${f.rows || 3}">${esc(val)}</textarea>`; break;
    case 'select': input = `<select id="${id}" name="${f.k}">${f.req ? '' : `<option value="">— ${t('none')} —</option>`}${(opsList || []).map(([o, lb]) => `<option value="${esc(o)}" ${String(o) === String(val) ? 'selected' : ''}>${esc(lb)}</option>`).join('')}</select>`; break;
    case 'multi': input = `<select id="${id}" name="${f.k}" multiple size="${Math.min(6, (opsList || []).length || 3)}" style="height:auto">${(opsList || []).map(([o, lb]) => `<option value="${esc(o)}" ${(val || []).map(String).includes(String(o)) ? 'selected' : ''}>${esc(lb)}</option>`).join('')}</select>`; break;
    case 'bool': return `<div class="field ${f.full ? 'full' : ''}" data-k="${f.k}"><label class="check"><input type="checkbox" id="${id}" name="${f.k}" ${val === true || val === 1 || val === '1' ? 'checked' : ''}> ${esc(tt(...f.l))}</label>${f.hint ? `<span class="hint">${esc(tt(...f.hint))}</span>` : ''}</div>`;
    case 'money': input = `<input id="${id}" name="${f.k}" type="number" step="0.01" min="${f.min ?? 0}" inputmode="decimal" value="${esc(val)}">`; break;
    case 'number': input = `<input id="${id}" name="${f.k}" type="number" step="${f.step || 1}" ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''} value="${esc(val)}">`; break;
    case 'date': input = `<input id="${id}" name="${f.k}" type="date" value="${esc(String(val).slice(0, 10))}">`; break;
    case 'datetime': input = `<input id="${id}" name="${f.k}" type="datetime-local" value="${esc(String(val).slice(0, 16))}">`; break;
    case 'password': input = `<input id="${id}" name="${f.k}" type="password" autocomplete="new-password" value="">`; break;
    default: input = `<input id="${id}" name="${f.k}" type="${f.type || 'text'}" value="${esc(val)}" ${f.dir ? `dir="${f.dir}"` : ''}>`;
  }
  return `<div class="field ${f.full || f.type === 'textarea' ? 'full' : ''}" data-k="${f.k}"><label for="${id}">${label}</label>${input}${f.hint ? `<span class="hint">${esc(tt(...f.hint))}</span>` : ''}</div>`;
}
export function readForm(root, fields) {
  const o = {};
  for (const f of fields) {
    if (f.sec) continue;
    const el = root.querySelector(`[name="${f.k}"]`); if (!el) continue;
    if (f.type === 'bool') o[f.k] = el.checked;
    else if (f.type === 'multi') o[f.k] = [...el.selectedOptions].map((x) => x.value);
    else o[f.k] = el.value.trim() === '' ? (f.type === 'password' ? undefined : null) : el.value.trim();
  }
  return o;
}
export function formModal({ title, fields, values = {}, submit, size = '', extra = '', saveText }) {
  return modal({ title, size,
    body: `<form class="form" novalidate>${fields.map((f) => fieldHtml(f, values[f.k])).join('')}${extra}</form>`,
    foot: `<button class="btn" data-x>${t('cancel')}</button><button class="btn btn-primary" data-save>${saveText || t('save')}</button>`,
    onOpen: (m, close) => {
      const form = $('form', m);
      const applyShow = () => { const v = readForm(form, fields); for (const f of fields) if (f.show) { const el = form.querySelector(`[data-k="${f.k}"]`); if (el) el.hidden = !f.show(v); } };
      applyShow(); form.addEventListener('change', applyShow);
      const first = form.querySelector('input:not([type=checkbox]),select,textarea'); if (first) setTimeout(() => first.focus(), 50);
      form.addEventListener('submit', (e) => { e.preventDefault(); $('[data-save]', m).click(); });
      on(m, 'click', '[data-save]', async (e, btn) => {
        const v = readForm(form, fields);
        let bad = false;
        for (const f of fields) { const el = form.querySelector(`[data-k="${f.k}"]`); if (!el) continue; const miss = f.req && !el.hidden && (v[f.k] === null || v[f.k] === undefined || v[f.k] === '' || (Array.isArray(v[f.k]) && !v[f.k].length)); el.classList.toggle('err', miss); bad = bad || miss; }
        if (bad) { toast(errMsg({ code: 'required_field' }), 'bad'); return; }
        for (const f of fields) { const el = form.querySelector(`[data-k="${f.k}"]`); if (el && el.hidden) delete v[f.k]; }
        btn.disabled = true;
        try { const r = await submit(v, m); close(r ?? true); } catch (err) { fail(err); } finally { btn.disabled = false; }
      });
    } });
}

/* option helpers from lookups */
export const L = {
  clients: () => (S.lookups?.clients || []).map((c) => [c.id, `${nm(c)}${c.ref ? ' · ' + c.ref : ''}`]),
  contractors: () => (S.lookups?.contractors || []).map((c) => [c.id, nm(c)]),
  suppliers: () => (S.lookups?.suppliers || []).map((c) => [c.id, nm(c)]),
  users: () => (S.lookups?.users || []).map((u) => [u.id, nm(u) + (u.job_title ? ` — ${u.job_title}` : '')]),
  projects: () => (S.lookups?.projects || []).map((p) => [p.id, `${p.ref} — ${nm(p)}`]),
  services: () => (S.lookups?.services || []).map((p) => [p.id, `${p.ref} — ${p.title || stype(p.service_type)}`]),
  subscriptions: () => (S.lookups?.subscriptions || []).map((p) => [p.id, `${p.ref} — ${p.title}`]),
  tenders: () => (S.lookups?.tenders || []).map((p) => [p.id, `${p.ref} — ${p.title}`]),
  stypes: () => (S.meta?.service_types || []).map((x) => [x.code, tt(x.ar, x.en)]),
  ptypes: () => (S.meta?.project_types || []).map((x) => [x.code, tt(x.ar, x.en)]),
  ecats: () => (S.meta?.expense_categories || []).map((x) => [x.code, tt(x.ar, x.en)]),
  templates: () => (S.lookups?.phase_templates || []).map((x) => [x.id, nm(x)]),
};
export async function refreshLookups() { S.lookups = await GET('/lookups'); }

/* ===================== data table ===================== */
/* cols: [{k, l:[ar,en], type:'money'|'date'|'num'|'pill', en:'enum', render:(r)=>html, n:true, main:true, sort:false}] */
export function tableHtml(cols, rows, { click = true, totals, rowClass, empty } = {}) {
  if (!rows.length) return `<div class="empty">${ic('layers')}<b>${esc(empty?.[0] ? tt(...empty) : t('no_data'))}</b>${t('no_data_hint')}</div>`;
  const cell = (c, r) => {
    const v = r[c.k];
    if (c.render) return c.render(r);
    if (c.type === 'money') return money(v);
    if (c.type === 'date') return `<span class="nowrap">${date(v)}</span>`;
    if (c.type === 'num') return num(v);
    if (c.type === 'pill') return pill(c.en, v);
    if (c.type === 'progress') return progressBar(v);
    if (c.type === 'ref') return refTag(v);
    return esc(v ?? '—');
  };
  return `<div class="table-wrap"><table class="t cards"><thead><tr>${cols.map((c) => `<th class="${c.n || c.type === 'money' || c.type === 'num' ? 'n' : ''} ${c.sort !== false ? 'sortable' : ''}" data-sort="${c.k}">${esc(tt(...c.l))}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr class="${click ? 'click' : ''} ${rowClass ? rowClass(r) : ''}" data-id="${r.id}">${cols.map((c) => `<td class="${c.n || c.type === 'money' || c.type === 'num' ? 'n' : ''} ${c.main ? 'main-cell' : ''}" data-l="${esc(tt(...c.l))}">${cell(c, r)}</td>`).join('')}</tr>`).join('')}</tbody>
  ${totals ? `<tfoot><tr>${cols.map((c, i) => `<td class="${c.type === 'money' || c.n ? 'n' : ''}" data-l="${esc(tt(...c.l))}">${totals[c.k] !== undefined ? (c.type === 'money' ? money(totals[c.k]) : esc(totals[c.k])) : i === 0 ? t('total') : ''}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
}
export function sortRows(rows, key, dir) {
  return [...rows].sort((a, b) => { const x = a[key], y = b[key]; if (x === y) return 0; if (x === null || x === undefined) return 1; if (y === null || y === undefined) return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ar')) * dir; });
}

/* ===================== charts (SVG, theme-aware) ===================== */
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export const colors = () => [`hsl(${css('--brand')})`, `hsl(${css('--ink')})`, `hsl(${css('--info')})`, `hsl(${css('--ok')})`, `hsl(${css('--violet')})`, `hsl(${css('--warn')})`, `hsl(${css('--muted-foreground')})`, `hsl(${css('--bad')})`];
function tipBind(root) {
  let tip = null;
  root.addEventListener('mousemove', (e) => { const el = e.target.closest('[data-tip]'); if (!el) { tip && tip.remove(); tip = null; return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.appendChild(tip); }
    tip.innerHTML = el.getAttribute('data-tip'); tip.style.left = e.clientX + 12 + 'px'; tip.style.top = e.clientY - 34 + 'px'; });
  root.addEventListener('mouseleave', () => { tip && tip.remove(); tip = null; });
}
export function barChart(el, { labels, series, height = 240, stacked = false, line }) {
  const W = 640, H = height, pl = 46, pr = 10, pt = 14, pb = 30;
  const all = series.flatMap((s) => s.values).concat(line ? line.values : []);
  const max = Math.max(1, ...(stacked ? labels.map((_, i) => series.reduce((a, s) => a + Math.max(0, s.values[i]), 0)) : all)); const min = Math.min(0, ...all);
  const nice = (v) => { const p = Math.pow(10, Math.floor(Math.log10(Math.abs(v) || 1))); return Math.ceil(v / p) * p; };
  const top = nice(max), bot = min < 0 ? -nice(-min) : 0;
  const y = (v) => pt + (H - pt - pb) * (1 - (v - bot) / (top - bot || 1));
  const cw = (W - pl - pr) / labels.length; const n = stacked ? 1 : series.length; const bw = Math.min(26, (cw * 0.7) / n);
  const cl = colors();
  let g = ''; for (let i = 0; i <= 4; i++) { const v = bot + (top - bot) * i / 4; g += `<line class="grid-line" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 8}" y="${y(v) + 4}" text-anchor="end">${moneyShort(v)}</text>`; }
  let bars = '';
  labels.forEach((lb, i) => {
    const cx = pl + cw * i + cw / 2; let acc = 0;
    series.forEach((s, j) => {
      const v = s.values[i] || 0; const x = stacked ? cx - bw / 2 : cx - (n * bw) / 2 + j * bw;
      const y1 = stacked ? y(acc + Math.max(0, v)) : y(Math.max(0, v)); const y2 = stacked ? y(acc) : y(Math.min(0, v));
      bars += `<rect x="${x + 1}" y="${y1}" width="${bw - 2}" height="${Math.max(0, y2 - y1)}" rx="3" fill="${s.color || cl[j]}" data-tip="${esc(lb)} · ${esc(s.name)}: ${nf2.format(v)}"/>`;
      if (stacked) acc += Math.max(0, v);
    });
    bars += `<text x="${cx}" y="${H - 10}" text-anchor="middle">${esc(lb)}</text>`;
  });
  let ln = '';
  if (line) { const pts = line.values.map((v, i) => `${pl + cw * i + cw / 2},${y(v)}`); ln = `<polyline points="${pts.join(' ')}" fill="none" stroke="${line.color || cl[2]}" stroke-width="2.5" stroke-linejoin="round"/>` + line.values.map((v, i) => `<circle cx="${pl + cw * i + cw / 2}" cy="${y(v)}" r="3.5" fill="${line.color || cl[2]}" data-tip="${esc(labels[i])} · ${esc(line.name)}: ${nf2.format(v)}"/>`).join(''); }
  el.innerHTML = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${g}${bars}${ln}${bot < 0 ? `<line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" opacity=".3"/>` : ''}</svg>
    <div class="legend">${series.map((s, j) => `<span><i style="background:${s.color || cl[j]}"></i>${esc(s.name)}</span>`).join('')}${line ? `<span><i style="background:${line.color || cl[2]};height:3px"></i>${esc(line.name)}</span>` : ''}</div>`;
  tipBind(el);
}
export function donutChart(el, items, { center } = {}) {
  const total = items.reduce((s, x) => s + x.value, 0); const cl = colors();
  if (!total) { el.innerHTML = `<div class="empty" style="padding:30px">${t('no_data')}</div>`; return; }
  const R = 70, r = 46, C = 90; let a = -Math.PI / 2; let paths = '';
  items.forEach((it, i) => {
    const frac = it.value / total; const a2 = a + frac * Math.PI * 2 - (frac === 1 ? 0.0001 : 0); const large = frac > 0.5 ? 1 : 0;
    const p = (ang, rad) => `${C + rad * Math.cos(ang)},${C + rad * Math.sin(ang)}`;
    paths += `<path d="M${p(a, R)} A${R},${R} 0 ${large} 1 ${p(a2, R)} L${p(a2, r)} A${r},${r} 0 ${large} 0 ${p(a, r)} Z" fill="${it.color || cl[i % cl.length]}" data-tip="${esc(it.label)}: ${nf2.format(it.value)} (${Math.round(frac * 100)}%)"/>`;
    a = a2;
  });
  el.innerHTML = `<div class="donut-wrap"><svg viewBox="0 0 180 180" width="170" height="170">${paths}<text x="90" y="86" text-anchor="middle" style="font:800 17px var(--font-display);fill:hsl(var(--foreground))">${esc(center ?? moneyShort(total))}</text><text x="90" y="105" text-anchor="middle" style="font-size:11px;fill:hsl(var(--muted-foreground))">${t('total')}</text></svg>
    <div class="donut-legend">${items.map((it, i) => `<div><i style="background:${it.color || cl[i % cl.length]}"></i><span>${esc(it.label)}</span><b>${esc(it.display ?? moneyShort(it.value))}</b></div>`).join('')}</div></div>`;
  tipBind(el);
}

/* ===================== file helpers ===================== */
export function pickFile(accept) {
  return new Promise((resolve) => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.onchange = () => resolve(i.files[0] || null); i.click(); });
}
export async function uploadDoc(file, params) {
  return api('POST', '/documents/upload' + qs(params), file, { headers: { 'X-Filename': encodeURIComponent(file.name), 'Content-Type': file.type || 'application/octet-stream' } });
}
export async function saveBlob(blob, filename) {
  if (window.SSPMNative && window.SSPMNative.saveFile) { const b64 = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); }); window.SSPMNative.saveFile(filename, blob.type || 'application/octet-stream', b64); return; }
  if (ENG.mode === 'claude' || ENG.mode === 'agent') {
    const d = await window.claude.use('downloads');
    if (!d) { toast(S.lang === 'en' ? 'Downloads are not available in this view' : 'التنزيل غير متاح في هذا العرض', 'bad'); return; }
    try { await d.save({ filename, data: blob }); }
    catch (e) { if (e && e.code === 'declined') return; toast(e && e.code === 'rejected_extension' ? (S.lang === 'en' ? 'This file type can be downloaded from the phone or computer app' : 'هذا النوع من الملفات يُنزّل من تطبيق الهاتف أو الكمبيوتر') : errMsg(e), 'bad'); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function downloadUrl(url, filename) {
  if (ENG.mod) { const r = await api('GET', url); return saveBlob(r.__file, filename || r.filename); }
  /* SSPM Android app: let the native download manager fetch the file (with the session) into Downloads */
  if (/SSPMAndroid/.test(navigator.userAgent) && !window.SSPMAndroid) { if (!navigator.onLine) throw new ApiError('offline', 0); location.href = '/api/v1' + url; return; }
  const r = await api('GET', url, undefined, { raw: true });
  const blob = await r.blob();
  if (window.SSPMAndroid) { const b64 = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); }); window.SSPMAndroid.saveFile(filename, blob.type || 'application/octet-stream', b64); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const printPage = (name) => (window.SSPMNative && window.SSPMNative.print ? window.SSPMNative.print(name || 'SSPM')
  : ENG.mode === 'claude' || ENG.mode === 'agent' ? toast(S.lang === 'en' ? 'Printing is not available inside Claude — print or save PDF from the phone or computer app, or export Excel' : 'الطباعة غير متاحة داخل Claude — اطبع أو احفظ PDF من تطبيق الهاتف أو الكمبيوتر، أو صدّر Excel', 'bad')
  : window.SSPMAndroid ? window.SSPMAndroid.print(name || 'SSPM')
  : /SSPMAndroid/.test(navigator.userAgent) ? toast(S.lang === 'en' ? 'To print or save as PDF, open the system link in Chrome' : 'للطباعة أو الحفظ PDF افتح رابط النظام في متصفح Chrome', 'bad') : window.print());
