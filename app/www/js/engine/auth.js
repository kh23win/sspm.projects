/* Users, roles (per module × per action), sign-in on the device, audit trail */
import { T, put, get, rows, first, AppError, nowIso, out, tx } from './store.js';

export const MODULES = ['dashboard', 'projects', 'services', 'visits', 'subscriptions', 'tenders', 'documents', 'contracts', 'invoices', 'payments', 'expenses', 'parties', 'tasks', 'users', 'reports', 'settings', 'audit'];
export const ACTIONS = ['view', 'create', 'edit', 'delete', 'export'];

function matrix(spec) {
  const p = {}; for (const m of MODULES) p[m] = {};
  for (const [mods, acts] of spec) for (const m of (mods === '*' ? MODULES : mods)) for (const [a, v] of Object.entries(acts)) p[m][a] = v;
  return p;
}
const ALL = { view: true, create: true, edit: true, delete: true, export: true };
const RW = { view: true, create: true, edit: true, export: true };
const RO = { view: true, export: true };
const OPS = ['projects', 'services', 'visits', 'subscriptions', 'tenders', 'documents', 'tasks', 'parties'];
const FIN = ['contracts', 'invoices', 'payments', 'expenses'];
export const DEFAULT_ROLES = [
  { code: 'super_admin', name_ar: 'مدير النظام', name_en: 'Super Admin', permissions: matrix([['*', ALL]]) },
  { code: 'company_manager', name_ar: 'مدير الشركة', name_en: 'Company Manager', permissions: matrix([['*', RO], [OPS, RW], [['contracts'], RW], [['dashboard', 'reports'], RO], [['users'], { view: true }]]) },
  { code: 'project_manager', name_ar: 'مدير مشروع', name_en: 'Project Manager', permissions: matrix([[['dashboard'], RO], [['projects', 'services', 'visits', 'tasks', 'documents'], { ...RW, delete: true }], [['parties'], { view: true, create: true, edit: true }], [['tenders', 'contracts', 'subscriptions', 'reports'], RO], [['users'], { view: true }]]) },
  { code: 'financial_officer', name_ar: 'المسؤول المالي', name_en: 'Financial Officer', permissions: matrix([[['dashboard', 'reports'], RO], [FIN, RW], [['subscriptions'], RW], [['parties'], RW], [['projects', 'services', 'visits', 'tenders', 'tasks'], RO], [['documents'], { view: true, create: true }], [['users'], { view: true }]]) },
  { code: 'engineer', name_ar: 'مهندس', name_en: 'Engineer', permissions: matrix([[['dashboard'], { view: true }], [['projects', 'services'], { view: 'own' }], [['visits'], { view: 'own', create: true, edit: 'own' }], [['tasks'], { view: 'own', edit: 'own', create: true }], [['documents'], { view: true, create: true }], [['parties'], { view: true }], [['users'], { view: true }]]) },
  { code: 'tender_officer', name_ar: 'مسؤول المناقصات', name_en: 'Tender Officer', permissions: matrix([[['dashboard'], { view: true }], [['tenders', 'documents'], ALL], [['parties'], RW], [['projects', 'services'], { view: true }], [['tasks'], { view: 'own', edit: 'own', create: true }], [['reports'], RO], [['users'], { view: true }]]) },
  { code: 'read_only', name_ar: 'اطلاع فقط', name_en: 'Read Only', permissions: matrix([[MODULES.filter((m) => !['users', 'settings', 'audit'].includes(m)), { view: true }]]) },
];

/* ---------- passwords: PBKDF2-SHA256 (WebCrypto) ---------- */
const b64 = (u8) => btoa(String.fromCharCode(...new Uint8Array(u8)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derive(pw, salt, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pw)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
export async function hashPassword(pw) { const salt = crypto.getRandomValues(new Uint8Array(16)); const it = 150000; return `pbkdf2$${it}$${b64(salt)}$${b64(await derive(pw, salt, it))}`; }
export async function verifyPassword(pw, stored) {
  const [alg, it, s, h] = String(stored || '').split('$'); if (alg !== 'pbkdf2') return false;
  const d = await derive(pw, unb64(s), Number(it)); const ref = unb64(h);
  if (d.length !== ref.length) return false; let diff = 0; for (let i = 0; i < d.length; i++) diff |= d[i] ^ ref[i]; return diff === 0;
}
export function passwordProblem(pw) { pw = String(pw || ''); if (pw.length < 10) return 'password_too_short'; if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'password_too_weak'; return null; }

/* ---------- session on this device ---------- */
const SKEY = 'sspm_engine_session';
export const OWNER_ID = 1000001; /* the built-in administrator — same id on every device */
let current = null;
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
export function sessionUser() {
  if (!current) { try { const s = JSON.parse(ls.get(SKEY) || 'null'); if (s && s.exp > Date.now()) current = s.uid; } catch {} }
  let u = current ? get('users', current) : null;
  if (!u || !u.active) u = get('users', OWNER_ID) || first('users', (x) => x.active && get('roles', x.role_id)?.code === 'super_admin');
  if (!u) return null;
  const r = get('roles', u.role_id) || {};
  let perms = {}; try { perms = typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}); } catch {}
  const { password_hash, ...safe } = u;
  return { ...safe, role_code: r.code, role_ar: r.name_ar, role_en: r.name_en, perms };
}
export function startSession(uid) { current = uid; ls.set(SKEY, JSON.stringify({ uid, exp: Date.now() + 30 * 24 * 3600e3 })); }
export function endSession() { current = null; ls.set(SKEY, null); }

const failures = new Map();
export async function login(email, password) {
  const u = first('users', (x) => String(x.email).toLowerCase() === String(email || '').trim().toLowerCase());
  const f = failures.get(String(email).toLowerCase()) || { n: 0, until: 0 };
  if (f.until > Date.now()) throw new AppError('account_locked', 401);
  if (!u || !u.active || !(await verifyPassword(password, u.password_hash))) {
    f.n += 1; if (f.n >= 5) { f.until = Date.now() + 15 * 60e3; f.n = 0; } failures.set(String(email).toLowerCase(), f);
    if (u) audit({ id: u.id, name_ar: u.name_ar }, 'login_failed', 'user', u.id);
    throw new AppError(f.until > Date.now() ? 'account_locked' : 'invalid_credentials', 401);
  }
  failures.delete(String(email).toLowerCase());
  tx(() => { put('users', { ...u, last_login_at: nowIso() }); audit({ id: u.id, name_ar: u.name_ar }, 'login', 'user', u.id); });
  startSession(u.id);
  return { mustChange: !!u.must_change_password };
}

export function can(user, module, action) {
  if (!user) return false;
  if (user.role_code === 'super_admin') return true;
  const v = user.perms?.[module]?.[action];
  return v === true || v === 'own' ? v : false;
}

/* ---------- audit (synced; packed per device per day) ---------- */
export function audit(user, action, entityType, entityId, before, after, ref) {
  const strip = (o) => { if (!o) return null; const c = { ...o }; delete c.password_hash; return JSON.stringify(out(c)); };
  put('audit_log', { at: nowIso(), user_id: user ? user.id : null, user_name: user ? (user.name_ar || user.name_en) : 'system', action, entity_type: entityType || null,
    entity_id: entityId || null, entity_ref: ref || (after && (after.ref || after.number)) || (before && (before.ref || before.number)) || null, before_json: strip(before), after_json: strip(after), ip: null });
}

export const roleRows = () => rows('roles');
