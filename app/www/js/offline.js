/* =====================================================================
   SSPM — local data on the device + sync with the server (same link)
   - Every successful read is kept on the device (IndexedDB) → the app
     opens and browses without internet.
   - Changes made offline go to a local "outbox" and are sent in order
     when the connection returns. Each change carries an idempotency key,
     so the server applies it exactly once even if it is sent twice.
   - "Sync now" also downloads the working set (lists, open projects,
     upcoming visits, open tasks/invoices…) for offline use.
   This module talks to fetch directly (no imports) to avoid cycles.
   ===================================================================== */
const DBN = 'sspm-local', VER = 1;
let dbp = null;
function idb() {
  if (!dbp) dbp = new Promise((ok, ko) => {
    const r = indexedDB.open(DBN, VER);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('cache'); d.createObjectStore('outbox', { keyPath: 'id' }); d.createObjectStore('failed', { keyPath: 'id' }); d.createObjectStore('meta'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
  return dbp;
}
async function op(store, mode, fn) {
  const d = await idb();
  return new Promise((ok, ko) => { const tx = d.transaction(store, mode); const st = tx.objectStore(store); const req = fn(st); tx.oncomplete = () => ok(req && req.result); tx.onerror = () => ko(tx.error); });
}
const get = (s, k) => op(s, 'readonly', (st) => st.get(k)).catch(() => undefined);
const put = (s, v, k) => op(s, 'readwrite', (st) => (k === undefined ? st.put(v) : st.put(v, k))).catch(() => {});
const del = (s, k) => op(s, 'readwrite', (st) => st.delete(k)).catch(() => {});
const all = (s) => op(s, 'readonly', (st) => st.getAll()).catch(() => []);
const keys = (s) => op(s, 'readonly', (st) => st.getAllKeys()).catch(() => []);

export const emit = () => window.dispatchEvent(new CustomEvent('sspm-sync'));
export const cacheGet = (url) => get('cache', url);
export const cachePut = (url, data) => put('cache', data, url);
export const getMeta = (k) => get('meta', k);
export const setMeta = (k, v) => put('meta', v, k);
export const pending = () => all('outbox');
export const failed = () => all('failed');
export const discard = async (store, id) => { await del(store, id); emit(); };
export async function retryFailed(id) { const f = await get('failed', id); if (f) { delete f.error; await put('outbox', f); await del('failed', id); } emit(); }
export async function clearAll() { for (const s of ['cache', 'outbox', 'failed', 'meta']) await op(s, 'readwrite', (st) => st.clear()).catch(() => {}); emit(); }

/* queue a change made without connection; show it immediately in cached screens */
export async function enqueue(e) {
  await put('outbox', { ...e, at: Date.now() });
  const m = e.method === 'PUT' && !e.raw && e.url.match(/^\/(\w+)\/(\d+)$/);
  if (m) await patchCached(m[1], Number(m[2]), e.body);
  emit();
}
async function patchCached(entity, id, body) {
  const fields = Object.fromEntries(Object.entries(body || {}).filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v)));
  for (const k of await keys('cache')) {
    if (!k.startsWith('/' + entity)) continue;
    const v = await get('cache', k); if (!v) continue;
    let hit = false;
    if (k === `/${entity}/${id}` && typeof v === 'object') { Object.assign(v, fields); hit = true; }
    if (Array.isArray(v.rows)) for (const r of v.rows) if (r && r.id === id) { Object.assign(r, fields); hit = true; }
    if (hit) await put('cache', v, k);
  }
}

/* ---------------- sync engine ---------------- */
let running = false;
export const isSyncing = () => running;
const H = { 'X-Requested-With': 'sspm' };
async function getJson(url) {
  const r = await fetch('/api/v1' + url, { credentials: 'same-origin', headers: H });
  if (!r.ok) return null;
  const d = await r.json(); await cachePut(url, d); return d;
}
async function pool(urls, n = 4) {
  const q = [...new Set(urls)]; const res = [];
  await Promise.all(Array.from({ length: n }, async () => { while (q.length) { const u = q.shift(); try { res.push(await getJson(u)); } catch { /* offline mid-way */ } } }));
  return res;
}
export async function sync({ prefetch = true } = {}) {
  if (running || !navigator.onLine) return { skipped: true };
  running = true; emit();
  let sent = 0, errors = 0;
  try {
    /* 1) push local changes, oldest first */
    for (const e of (await pending()).sort((a, b) => a.at - b.at)) {
      let r;
      try {
        r = await fetch('/api/v1' + e.url, { method: e.method, credentials: 'same-origin',
          headers: { ...H, 'X-Idempotency-Key': e.id, ...(e.raw ? {} : { 'Content-Type': 'application/json' }), ...(e.headers || {}) },
          body: e.raw ? e.body : JSON.stringify(e.body ?? {}) });
      } catch { break; }                       /* connection dropped again: keep the rest for later */
      if (r.status === 401) break;              /* session expired: wait for sign-in */
      if (r.ok) { await del('outbox', e.id); sent++; }
      else { const d = await r.json().catch(() => ({})); await put('failed', { ...e, error: d.error || String(r.status), failed_at: Date.now() }); await del('outbox', e.id); errors++; }
      emit();
    }
    /* 2) pull the working set to the device */
    if (prefetch) {
      const L = (p) => `${p}${p.includes('?') ? '&' : '?'}limit=50&offset=0`;
      await pool(['/auth/me', '/meta', '/lookups', '/dashboard', '/notifications?limit=20', '/reports',
        L('/projects'), L('/services'), L('/visits'), L('/subscriptions'), L('/tenders'), L('/tasks'), '/tasks?limit=500&offset=0', L('/contracts'), L('/invoices'),
        L('/payments'), L('/expenses'), L('/parties?kind=client'), L('/parties?kind=contractor'), L('/parties?kind=supplier'), L('/documents'), L('/users')]);
      const list = async (u) => ((await cacheGet(u)) || {}).rows || [];
      const projects = (await list(L('/projects'))).filter((p) => !['completed', 'cancelled'].includes(p.status)).slice(0, 30);
      const visits = (await list(L('/visits'))).filter((v) => v.status === 'scheduled').slice(0, 40);
      const subs = (await list(L('/subscriptions'))).filter((s) => s.status === 'active').slice(0, 20);
      const tenders = (await list(L('/tenders'))).filter((x) => !['awarded', 'cancelled', 'completed'].includes(x.status)).slice(0, 15);
      const tasks = (await list('/tasks?limit=500&offset=0')).filter((k) => !['done', 'cancelled'].includes(k.status)).slice(0, 60);
      const invs = (await list(L('/invoices'))).filter((i) => ['issued', 'partially_paid'].includes(i.status)).slice(0, 40);
      const svcs = (await list(L('/services'))).filter((s) => ['new', 'in_progress'].includes(s.status)).slice(0, 30);
      await pool([...projects.map((p) => `/projects/${p.id}/overview`), ...projects.map((p) => `/projects/${p.id}`), ...visits.map((v) => `/visits/${v.id}`),
        ...subs.map((s) => `/subscriptions/${s.id}/overview`), ...tenders.map((x) => `/tenders/${x.id}/overview`), ...tasks.map((k) => `/tasks/${k.id}`),
        ...invs.map((i) => `/invoices/${i.id}`), ...svcs.map((s) => `/services/${s.id}/overview`)]);
    }
    await setMeta('last_sync', new Date().toISOString());
  } finally { running = false; emit(); }
  return { sent, errors };
}
