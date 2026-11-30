/* =====================================================================
   SSPM local engine — in-memory relational store on the device.
   Every change runs inside tx(); the committed row changes ("ops") are
   handed to the persistence/sync layer (Claude link, phone, computer).
   Money is kept in fils (integers) exactly like the server edition.
   ===================================================================== */
export const SYNCED = ['settings', 'roles', 'users', 'parties', 'communications', 'projects', 'project_members', 'phase_templates', 'phases', 'services',
  'subscriptions', 'subscription_periods', 'site_visits', 'tenders', 'tender_invites', 'tender_items', 'bids', 'bid_items', 'documents', 'document_versions',
  'comments', 'review_items', 'tasks', 'contracts', 'payment_schedule', 'invoices', 'invoice_lines', 'payments', 'expenses', 'audit_log'];
export const LOCAL_ONLY = ['notifications', 'idempotency'];
export const T = {};
for (const t of [...SYNCED, ...LOCAL_ONLY]) T[t] = new Map();

export class AppError extends Error { constructor(code, status = 400, extra) { super(code); this.code = code; this.status = status; this.extra = extra; } }

/* ---------- money ---------- */
export const MONEY = new Set(['contract_value', 'cost', 'price', 'amount', 'value', 'subtotal', 'discount', 'vat_amount', 'total', 'paid_amount', 'balance', 'total_amount',
  'unit_rate', 'unit_price', 'invoiced', 'collected', 'outstanding', 'overdue', 'expenses', 'revenue', 'profit', 'line_total', 'scheduled', 'estimated_value',
  'invoice_total', 'invoice_paid', 'contracts_value', 'projects_value', 'collected_month', 'upcoming_30', 'expenses_month', 'lowest_bid', 'items_total', 'price_used',
  'uninvoiced', 'adjustment', 'normalized_price']);
export const toFils = (v) => (v === null || v === undefined || v === '' ? null : Math.round(Number(v) * 100));
export const toAed = (v) => (v === null || v === undefined ? v : Math.round(Number(v)) / 100);
export function out(row) { if (!row) return row; const o = {}; for (const k of Object.keys(row)) { if (k[0] === '_') continue; o[k] = MONEY.has(k) ? toAed(row[k]) : row[k]; } return o; }
export const outAll = (rows) => rows.map(out);

/* ---------- dates (device local time = UAE) ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => fmt(new Date());
export const parse = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
const dim = (y, m) => new Date(y, m + 1, 0).getDate();
export function addMonths(s, n, anchorDay) { const d = parse(s); const day = anchorDay || d.getDate(); const t = new Date(d.getFullYear(), d.getMonth() + n, 1); t.setDate(Math.min(day, dim(t.getFullYear(), t.getMonth()))); return fmt(t); }
export const daysInMonth = dim;
export const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

/* ---------- ids (unique across devices, sortable by creation time) ---------- */
let lastId = 0;
/* deterministic id from a key (52-bit): the same generated row gets the same id on every device */
export function detId(key) { let a = 0x811c9dc5, b = 0x01000193; for (const ch of String(key)) { const c = ch.charCodeAt(0); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b ^ c, 2246822519) >>> 0; } return (a % 2 ** 26) * 2 ** 26 + (b % 2 ** 26) + 1; }
export function nid() { const c = Date.now() * 1000 + Math.floor(Math.random() * 1000); lastId = Math.max(lastId + 1, c); return lastId; }

/* ---------- version counter for memoised indices ---------- */
let version = 0;
export const ver = () => version;
const memo = new Map();
export function memoize(key, fn) { const m = memo.get(key); if (m && m.v === version) return m.val; const val = fn(); memo.set(key, { v: version, val }); return val; }

/* ---------- reads ---------- */
export const get = (t, id) => (id === null || id === undefined ? undefined : T[t].get(typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id));
export const rows = (t) => [...T[t].values()];
export const where = (t, fn) => rows(t).filter(fn);
export const first = (t, fn) => { for (const r of T[t].values()) if (fn(r)) return r; return undefined; };
export const sum = (arr, fn) => arr.reduce((s, x) => s + (Number(fn(x)) || 0), 0);

/* ---------- writes inside a transaction ---------- */
let txDepth = 0, txPrev = null, txOps = null;
const listeners = [];
export const onCommit = (fn) => listeners.push(fn);
function track(t, id) { const k = t + '\u0000' + id; if (!txPrev.has(k)) txPrev.set(k, { t, id, row: T[t].get(id) }); }
export function put(t, row) {
  if (!txDepth) return tx(() => put(t, row));
  if (row.id === undefined || row.id === null) row.id = nid();
  track(t, row.id); T[t].set(row.id, row); version++; txOps.set(t + '\u0000' + row.id, { t, id: row.id, row });
  return row;
}
export function upd(t, id, patch) { const cur = get(t, id); if (!cur) throw new AppError('not_found', 404); return put(t, { ...cur, ...patch, id: cur.id }); }
export function del(t, id) {
  if (!txDepth) return tx(() => del(t, id));
  const r = get(t, id); if (!r) return; track(t, r.id); T[t].delete(r.id); version++; txOps.set(t + '\u0000' + r.id, { t, id: r.id, row: null });
}
export function tx(fn) {
  if (txDepth) return fn();
  txDepth = 1; txPrev = new Map(); txOps = new Map();
  try {
    const r = fn();
    const ops = [...txOps.values()];
    txDepth = 0; txPrev = null; txOps = null;
    if (ops.length) for (const l of listeners) l(ops);
    return r;
  } catch (e) {
    for (const p of txPrev.values()) { if (p.row === undefined) T[p.t].delete(p.id); else T[p.t].set(p.id, p.row); }
    version++; txDepth = 0; txPrev = null; txOps = null; throw e;
  }
}

/* ---------- bulk load (from Claude, the phone file or the computer) ---------- */
export function loadTable(t, list) { T[t] = new Map(list.map((r) => [r.id, r])); version++; refIndex = null; }
export function applyOp(op) { if (op.row) T[op.t].set(op.id, op.row); else T[op.t].delete(op.id); version++; refIndex = null; }
export function snapshot() { const o = {}; for (const t of SYNCED) o[t] = rows(t); return o; }

/* ---------- human references PRJ-2026-0001 (next free number on this device) ---------- */
let refIndex = null;
function buildRefIndex() {
  refIndex = new Map();
  for (const t of SYNCED) for (const r of T[t].values()) for (const f of ['ref', 'number']) {
    const m = typeof r[f] === 'string' && r[f].match(/^([A-Z]+)-(\d{4})-(\d+)$/);
    if (m) { const k = m[1] + '-' + m[2]; refIndex.set(k, Math.max(refIndex.get(k) || 0, Number(m[3]))); }
  }
}
export function nextRef(prefix, date) {
  if (!refIndex) buildRefIndex();
  const year = String(date || today()).slice(0, 4); const k = prefix + '-' + year; const n = (refIndex.get(k) || 0) + 1; refIndex.set(k, n);
  return `${k}-${String(n).padStart(4, '0')}`;
}

/* ---------- settings ---------- */
export function getSetting(key, fallback) { const r = T.settings.get(key); return r ? r.value : fallback; }
export function setSetting(key, value) { put('settings', { id: key, value }); }
