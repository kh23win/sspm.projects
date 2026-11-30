/* =====================================================================
   Persistence & sync for the device edition.
   CLAUDE  – the web link inside Claude: the company data lives in the
             artifact's shared database; every device sees changes live.
   AGENT   – the same page running hidden inside the phone app: it also
             takes the phone's saved changes and hands back a full copy.
   LOCAL   – the phone / computer app: everything is saved on the device
             and works with no internet; changes wait in an outbox until
             the sync agent confirms them.
   ===================================================================== */
import { T, SYNCED, LOCAL_ONLY, onCommit, applyOp, loadTable, snapshot, rows, get, put, del, tx, nowIso, ver } from './store.js';
import { setGenerator } from './model.js';
import * as L from './logic.js';
import * as J from './jobs.js';
import { setFiles, setMaintainHook, seed, needsSetup, ensureOwner } from './router.js';

const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const jparse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export const state = { mode: null, ready: false, stale: false, pending: 0, error: null, lastSync: null, listeners: new Set() };
const emit = () => { for (const f of state.listeners) try { f(state); } catch {} window.dispatchEvent(new CustomEvent('sspm-sync')); };
let refreshTimer; const dataChanged = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => window.dispatchEvent(new CustomEvent('sspm:data')), 400); };
export const deviceId = (() => { let d = ls.get('sspm_device'); if (!d) { d = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); ls.set('sspm_device', d); } return d; })();

/* ---------- how rows map to documents (grouping keeps the document count low) ---------- */
const GROUP = {
  invoice_lines: (r) => `${r.invoice_id}`, document_versions: (r) => `${r.document_id}`, project_members: (r) => `${r.project_id}`, phases: (r) => `${r.project_id}`,
  subscription_periods: (r) => `${r.subscription_id}`, payment_schedule: (r) => `${r.contract_id}`, tender_invites: (r) => `${r.tender_id}`, communications: (r) => `${r.party_id}`,
  comments: (r) => `${r.entity_type}-${r.entity_id}`, review_items: (r) => `${r.service_id}`, tender_items: (r) => `${r.tender_id}-${Number(r.id) % 8}`, bid_items: (r) => `${r.bid_id}-${Number(r.item_id) % 8}`,
  audit_log: (r) => r._g || 'misc',
};
const coll = (t) => (GROUP[t] ? 'g_' : 't_') + t;
const keyId = (k) => (/^\d+$/.test(k) ? Number(k) : k);
const gmap = new Map(); /* `${t}:${id}` → group key of the stored copy */
const auditGroup = () => {
  const day = nowIso().slice(0, 10).replace(/-/g, ''); const s = jparse(ls.get('sspm_audit_g'), {});
  if (s.day !== day) { s.day = day; s.n = 0; s.bytes = 0; }
  if (s.bytes > 150000) { s.n++; s.bytes = 0; }
  ls.set('sspm_audit_g', JSON.stringify(s)); return { key: `${deviceId}-${day}-${s.n}`, add: (b) => { s.bytes += b; ls.set('sspm_audit_g', JSON.stringify(s)); } };
};

/* =====================================================================
   CLAUDE / AGENT: the artifact's shared database
   ===================================================================== */
let db = null;
const OUTBOX = 'sspm_outbox_v1';
let outbox = jparse(ls.get(OUTBOX), {}); /* path → { kind:'set'|'del'|'merge', body|rows, v } */
const saveOutbox = () => { ls.set(OUTBOX, JSON.stringify(outbox)); state.pending = Object.keys(outbox).length; emit(); };
const busyKeys = () => { const s = new Set(); for (const [p, e] of Object.entries(outbox)) { if (e.kind === 'merge') for (const id of Object.keys(e.rows)) s.add(e.t + ':' + id); else s.add(e.t + ':' + e.id); } return s; };

function queueOps(ops) {
  let n = 0;
  for (const op of ops) {
    if (!SYNCED.includes(op.t)) continue; n++;
    const g = GROUP[op.t];
    if (!g) { const path = `${coll(op.t)}/${op.id}`; outbox[path] = op.row ? { kind: 'set', t: op.t, id: String(op.id), body: op.row, v: Date.now() } : { kind: 'del', t: op.t, id: String(op.id), v: Date.now() }; continue; }
    let key;
    if (op.row) {
      if (op.t === 'audit_log' && !op.row._g) { const a = auditGroup(); op.row._g = a.key; a.add(JSON.stringify(op.row).length); }
      key = g(op.row); const old = gmap.get(op.t + ':' + op.id);
      if (old && old !== key) addMerge(op.t, old, op.id, null);
      gmap.set(op.t + ':' + op.id, key);
    } else { key = gmap.get(op.t + ':' + op.id); gmap.delete(op.t + ':' + op.id); if (!key) continue; }
    addMerge(op.t, key, op.id, op.row || null);
  }
  if (n) { saveOutbox(); flushSoon(); }
}
function addMerge(t, key, id, row) { const path = `${coll(t)}/${key}`; const e = outbox[path] || (outbox[path] = { kind: 'merge', t, key, rows: {}, v: 0 }); e.rows[String(id)] = row; e.v = Date.now(); }

let flushing = false, flushT = null, backoff = 2000;
const flushSoon = (ms = 150) => { clearTimeout(flushT); flushT = setTimeout(flush, ms); };
async function writeOne(path, e) {
  const ref = db.doc(path);
  if (e.kind === 'set') return ref.set(JSON.parse(JSON.stringify(e.body)));
  if (e.kind === 'del') return ref.delete();
  const rowsBody = JSON.parse(JSON.stringify(e.rows));
  try { await ref.update({ rows: rowsBody }); }
  catch (err) { if (err && err.code === 'invalid_argument') { const snap = await ref.get(); if (snap.exists) throw err; await ref.set({ rows: rowsBody }); } else throw err; }
}
async function flush() {
  if (!db || flushing) return; flushing = true;
  try {
    const paths = Object.keys(outbox);
    for (let i = 0; i < paths.length; i += 4) {
      await Promise.all(paths.slice(i, i + 4).map(async (path) => {
        const e = outbox[path]; if (!e) return; const v = e.v;
        try { await writeOne(path, e); if (outbox[path] && outbox[path].v === v) delete outbox[path]; backoff = 2000; state.error = null; }
        catch (err) {
          const code = err && err.code;
          if (code === 'quota_exceeded') state.error = 'quota';
          else if (code === 'invalid_argument') { console.error('sync rejected', path, err); delete outbox[path]; }
          else if (code === 'revoked' || code === 'not_granted') state.error = 'revoked';
          else throw err;
        }
      }));
    }
    state.lastSync = new Date().toISOString();
  } catch (err) { console.warn('sync will retry', err && err.code); flushT = setTimeout(flush, backoff); backoff = Math.min(backoff * 2, 60000); }
  finally { flushing = false; saveOutbox(); if (Object.keys(outbox).length && !flushT) flushSoon(3000); afterFlush.forEach((f) => f()); }
}
const afterFlush = new Set();

function subscribeAll(onFirst) {
  const tables = SYNCED; let waiting = tables.length; const firstSeen = new Set();
  for (const t of tables) {
    const grouped = !!GROUP[t]; const members = new Map(); /* group key → Set(ids) */
    db.collection(coll(t)).onSnapshot((snap) => {
      const busy = busyKeys(); let changed = false;
      for (const ch of snap.docChanges()) {
        const body = ch.doc.data() || {};
        if (!grouped) {
          const id = body.id !== undefined ? body.id : keyId(ch.doc.id);
          if (busy.has(t + ':' + String(id))) continue;
          applyOp({ t, id, row: ch.type === 'removed' ? null : structuredClone(body) }); changed = true; continue;
        }
        const key = ch.doc.id; const prev = members.get(key) || new Set(); const now = new Set();
        if (ch.type !== 'removed') for (const [k, r] of Object.entries(body.rows || {})) {
          const id = r && r.id !== undefined ? r.id : keyId(k); if (r) now.add(String(id));
          if (busy.has(t + ':' + String(id))) continue;
          applyOp({ t, id, row: r ? structuredClone(r) : null }); if (r) gmap.set(t + ':' + id, key); changed = true;
        }
        for (const id of prev) if (!now.has(id) && !busy.has(t + ':' + id)) { applyOp({ t, id: keyId(id), row: null }); changed = true; }
        members.set(key, now);
      }
      if (changed && state.ready) dataChanged();
      if (!snap.metadata.fromCache && !firstSeen.has(t)) { firstSeen.add(t); if (--waiting === 0) onFirst(false); }
    }, (err) => { console.error('subscription', t, err); state.error = err.code; emit(); });
  }
  setTimeout(() => { if (waiting > 0) { state.stale = true; onFirst(true); } }, 10000);
}

/* documents → the artifact's file store */
async function claudeFiles() {
  const assets = await window.claude.use('assets');
  setFiles({
    put: async (blob, filename) => { if (!assets) throw Object.assign(new Error('files_unavailable'), { code: 'files_unavailable' }); const a = await assets.upload(blob); return 'asset:' + a.id; },
    get: async (stored) => {
      if (String(stored).startsWith('asset:')) { const r = await fetch('/_blob/' + stored.slice(6)); if (!r.ok) throw Object.assign(new Error('file_missing'), { code: 'file_missing', status: 404 }); return r.blob(); }
      throw Object.assign(new Error('file_on_device'), { code: 'file_on_device', status: 404 });
    },
  });
  return assets;
}

/* only one open copy runs subscription billing at a time (rows are deterministic either way) */
async function maintain(force) {
  if (!state.ready || needsSetup()) return;
  try {
    let ok = true;
    if (db) { const r = await db.doc('sys/maint').acquire({ holder: deviceId, ttlMs: 120000 }).catch(() => ({ acquired: false })); ok = r.acquired || force; }
    if (ok) L.maintainSubscriptions(null);
  } catch (e) { console.error('maintenance', e); }
  try { J.runAlerts(); } catch (e) { console.error('alerts', e); }
  dataChanged();
}

/* notifications stay on this device */
function persistLocalOnly() {
  const save = () => ls.set('sspm_notifications', JSON.stringify(rows('notifications').sort((a, b) => b.id - a.id).slice(0, 300)));
  loadTable('notifications', jparse(ls.get('sspm_notifications'), []));
  onCommit((ops) => { if (ops.some((o) => o.t === 'notifications')) save(); });
}

export async function startClaude({ agent }) {
  state.mode = agent ? 'agent' : 'claude';
  db = await window.claude.use('db');
  if (!db) { state.error = 'no_db'; state.mode = 'claude-offline'; }
  persistLocalOnly();
  onCommit(queueOps);
  state.pending = Object.keys(outbox).length;
  await claudeFiles().catch(() => null);
  setGenerator(true); setMaintainHook(maintain);
  if (db) await new Promise((res) => subscribeAll(() => res()));
  /* replay this device's unsent edits over what the database delivered */
  for (const e of Object.values(outbox)) {
    if (e.kind === 'set') applyOp({ t: e.t, id: keyId(e.id), row: structuredClone(e.body) }); else if (e.kind === 'del') applyOp({ t: e.t, id: keyId(e.id), row: null });
    else for (const [id, r] of Object.entries(e.rows)) { applyOp({ t: e.t, id: r && r.id !== undefined ? r.id : keyId(id), row: r ? structuredClone(r) : null }); if (r) gmap.set(e.t + ':' + id, e.key); }
  }
  ensureOwner(); /* settings, roles and the built-in administrator (deterministic ids) */
  state.ready = true; emit(); flushSoon(0);
  setTimeout(() => maintain(false), 3000); setInterval(() => maintain(false), 60 * 60e3);
  window.addEventListener('online', () => flushSoon(0));
  if (agent) startAgentBridge();
}

/* ---------------- AGENT: bridge between the phone's files and the database ---------------- */
function startAgentBridge() {
  const S = window.SSPMSync; const rd = (n) => { try { return S.readFile(n); } catch { return null; } }; const wr = (n, s) => { try { return S.writeFile(n, s); } catch { return false; } };
  let applied = new Set(jparse(ls.get('sspm_agent_applied'), []));
  let lastVer = -1, lastApplied = '';
  const writeServer = () => {
    if (Object.keys(outbox).length) return; /* wait until everything is confirmed */
    const ap = [...applied].sort().join(','); if (ver() === lastVer && ap === lastApplied) return; lastVer = ver(); lastApplied = ap;
    const stamp = Date.now(); wr('server.json', JSON.stringify({ stamp, at: nowIso(), tables: snapshot() }));
    wr('done.json', JSON.stringify({ stamp, ids: [...applied] })); wr('server.stamp', String(stamp));
    try { S.status(JSON.stringify({ ok: true, at: nowIso(), pending: 0 })); } catch {}
  };
  let wt; const writeSoon = () => { clearTimeout(wt); wt = setTimeout(writeServer, 2500); };
  window.addEventListener('sspm:data', writeSoon); afterFlush.add(writeSoon);
  const pump = async () => {
    const pend = jparse(rd('pending.json'), []); const fresh = pend.filter((o) => !applied.has(o.op_id));
    if (fresh.length) {
      tx(() => { for (const o of fresh) { if (!SYNCED.includes(o.t)) continue; if (o.row) put(o.t, structuredClone(o.row)); else del(o.t, o.id); } });
      for (const o of fresh) applied.add(o.op_id);
      const live = new Set(pend.map((o) => o.op_id)); applied = new Set([...applied].filter((id) => live.has(id) || fresh.some((f) => f.op_id === id)));
      ls.set('sspm_agent_applied', JSON.stringify([...applied])); dataChanged();
    }
    await uploadDeviceFiles(rd);
    const reqs = jparse(rd('requests.json'), []);
    for (const r of reqs) { if (!r.stored || !String(r.stored).startsWith('asset:') || rd('files/' + r.stored.replace(':', '-') + '.ok')) continue;
      try { const resp = await fetch('/_blob/' + r.stored.slice(6)); const b64 = await blobToB64(await resp.blob()); wr('files/' + r.stored.replace(':', '-'), b64); wr('files/' + r.stored.replace(':', '-') + '.ok', '1'); } catch {} }
    writeSoon();
  };
  setInterval(pump, 5000); pump();
}
async function uploadDeviceFiles(rd) {
  const assets = await window.claude.use('assets'); if (!assets) return;
  for (const v of rows('document_versions').filter((x) => String(x.stored_name).startsWith('local:'))) {
    const b64 = rd('files/' + v.stored_name.replace(':', '-')); if (!b64) continue;
    try { const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const a = await assets.upload(new Blob([bin], { type: v.mime || 'application/octet-stream' }));
      tx(() => put('document_versions', { ...v, stored_name: 'asset:' + a.id })); } catch (e) { console.warn('file upload', e); }
  }
}
const blobToB64 = (blob) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(blob); });

/* =====================================================================
   LOCAL: phone / computer app — everything saved on the device
   ===================================================================== */
function deviceStore() {
  const N = window.SSPMNative;
  if (N) return { read: async (n) => { try { return N.readFile(n); } catch { return null; } }, write: async (n, s) => { try { return N.writeFile(n, s); } catch { return false; } } };
  /* desktop browser: IndexedDB */
  const open = () => new Promise((ok, no) => { const r = indexedDB.open('sspm-device', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let dbp = null; const idb = () => (dbp = dbp || open());
  const op = async (mode, fn) => { const d = await idb(); return new Promise((ok, no) => { const t = d.transaction('kv', mode); const r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); }); };
  return { read: async (n) => (await op('readonly', (s) => s.get(n))) ?? null, write: async (n, s) => { await op('readwrite', (st) => st.put(s, n)); return true; } };
}

export async function startLocal() {
  state.mode = 'local'; const D = deviceStore(); const N = window.SSPMNative;
  let pending = jparse(await D.read('pending.json'), []);
  let serverStamp = 0, lastBody = '';
  const loadAll = async () => {
    const server = jparse(await D.read('server.json'), null); const local = jparse(await D.read('local.json'), null);
    const done = new Set((jparse(await D.read('done.json'), {}).ids) || []);
    const base = server && (!local || (server.stamp || 0) >= (local.server_stamp || 0)) ? server.tables : local ? local.tables : null;
    serverStamp = server ? server.stamp || 0 : 0;
    if (base) for (const t of SYNCED) loadTable(t, base[t] || []);
    const before = pending.length; pending = pending.filter((o) => !done.has(o.op_id) || !server);
    if (pending.length !== before) await D.write('pending.json', JSON.stringify(pending));
    if (base === (server && server.tables)) for (const o of pending) applyOp({ t: o.t, id: o.id, row: o.row ? structuredClone(o.row) : null });
    state.pending = pending.length; state.lastSync = server ? server.at : null;
  };
  await loadAll();
  loadTable('notifications', jparse(await D.read('notifications.json'), []));
  let saveT; const saveLocal = () => { clearTimeout(saveT); saveT = setTimeout(() => D.write('local.json', JSON.stringify({ server_stamp: serverStamp, at: nowIso(), tables: snapshot() })), 400); };
  onCommit(async (ops) => {
    const syncOps = ops.filter((o) => SYNCED.includes(o.t));
    if (syncOps.length) {
      for (const o of syncOps) pending.push({ op_id: deviceId + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), t: o.t, id: o.id, row: o.row, at: Date.now() });
      await D.write('pending.json', JSON.stringify(pending)); state.pending = pending.length; emit(); saveLocal();
      try { N && N.syncNow && N.syncNow(); } catch {}
    }
    if (ops.some((o) => o.t === 'notifications')) D.write('notifications.json', JSON.stringify(rows('notifications').sort((a, b) => b.id - a.id).slice(0, 300)));
  });
  /* files: kept on the device until the sync agent uploads them */
  setFiles({
    put: async (blob, filename) => { const b64 = await blobToB64(blob); const name = 'local:' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.' + (filename.split('.').pop() || 'bin'); await D.write('files/' + name.replace(':', '-'), b64); return name; },
    get: async (stored) => {
      const key = 'files/' + String(stored).replace(':', '-'); let b64 = await D.read(key);
      if (!b64 && String(stored).startsWith('asset:')) {
        const reqs = jparse(await D.read('requests.json'), []); if (!reqs.some((r) => r.stored === stored)) { reqs.push({ stored, at: Date.now() }); await D.write('requests.json', JSON.stringify(reqs.slice(-50))); }
        try { N && N.syncNow && N.syncNow(); } catch {}
        for (let i = 0; i < 20 && !b64; i++) { await new Promise((r) => setTimeout(r, 1000)); b64 = await D.read(key); }
      }
      if (!b64) throw Object.assign(new Error('file_not_synced'), { code: 'file_not_synced', status: 404 });
      return new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]);
    },
  });
  setGenerator(false); setMaintainHook(() => { try { J.runAlerts(); } catch {} dataChanged(); });
  ensureOwner();
  state.ready = true; emit();
  try { J.runAlerts(); } catch {}
  /* pick up a newer copy written by the sync agent */
  const check = async () => {
    const s = Number(await D.read('server.stamp')) || 0;
    if (s && s !== serverStamp) {
      const raw = await D.read('server.json'); const body = raw ? raw.slice(raw.indexOf('"tables"')) : '';
      if (body && body === lastBody) { serverStamp = s; return; }
      lastBody = body; await loadAll(); saveLocal(); dataChanged(); emit();
    }
    try { if (N && N.status) { const st = jparse(N.status(), {}); state.agent = st; } } catch {}
  };
  setInterval(check, 8000); document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.SSPM_onServer = check;
}

export const openSyncView = () => { try { window.SSPMNative && window.SSPMNative.openSync(); } catch {} };
export const syncNow = () => { if (state.mode === 'local') { try { window.SSPMNative && window.SSPMNative.syncNow(); } catch {} } else flushSoon(0); };
