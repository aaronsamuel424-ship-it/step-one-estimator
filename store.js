/* Step One Estimator: storage and sync.
   Every change is saved on this device first, then uploaded to Supabase when
   the app is set up for sync (config.js), signed in and online. */
{
const KEY = 'stepone-estimator-v1';
const PKEY = 'stepone-estimator-pending-v1';
const cfg = window.STEP_ONE_CONFIG || {};
const cloud = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);

const ests = {};          // id -> estimate (mutated in place, never replaced)
const tpl = {};           // default templates by type
let pending = {};         // id -> 'put' | 'del'
let tplPending = false;
let sb = null, session = null, recovering = false;
let hooks = { onData() {}, onStatus() {}, onAuth() {} };
let timer = null, busy = false, again = false, lastSync = 0, lastError = '';

function readLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    Object.assign(ests, d.ests || {}); Object.assign(tpl, d.tpl || {});
    const p = JSON.parse(localStorage.getItem(PKEY) || '{}');
    pending = p.items || {}; tplPending = !!p.tpl;
  } catch (e) {}
}
function writeLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ests, tpl }));
    localStorage.setItem(PKEY, JSON.stringify({ items: pending, tpl: tplPending }));
  } catch (e) { hooks.onStatus('Could not save on this device. Storage may be full.'); }
}
const status = t => hooks.onStatus(t);
const idle = () => {
  if (!cloud) return 'Saved on this device';
  if (!session) return 'Signed out';
  if (Object.keys(pending).length || tplPending) return navigator.onLine ? 'Waiting to sync' : 'Offline. Changes saved on this device';
  return 'All changes synced';
};

function schedule(ms = 800) { clearTimeout(timer); timer = setTimeout(push, ms); }

async function push() {
  if (!cloud || !session || !navigator.onLine) { status(idle()); return; }
  if (busy) { again = true; return; }
  busy = true; status('Syncing…');
  let failed = false;
  for (const [id, op] of Object.entries(pending)) {
    const e = ests[id];
    const q = op === 'del' || !e
      ? sb.from('estimates').delete().eq('id', id)
      : sb.from('estimates').upsert({ id, data: e, updated: e.updated || Date.now() });
    const { error } = await q;
    if (error) { failed = true; lastError = error.message || String(error); break; }
    if (pending[id] === op && (op === 'del' || ests[id] === e)) delete pending[id];
  }
  if (!failed && tplPending) {
    const { error } = await sb.from('app_settings').upsert({ id: 'templates', data: tpl });
    if (error) { failed = true; lastError = error.message || String(error); } else tplPending = false;
  }
  writeLocal();
  busy = false;
  if (again) { again = false; return push(); }
  status(failed ? (navigator.onLine ? 'Sync failed. Will retry' : 'Offline. Changes saved on this device') : idle());
  if (failed) schedule(15000);
}

async function sync() {
  if (!cloud || !session || !navigator.onLine || busy) return;
  busy = true; status('Syncing…');
  const { data, error } = await sb.from('estimates').select('id,data,updated');
  if (error) { lastError = error.message || String(error); busy = false; status('Sync failed. Will retry'); schedule(15000); return; }
  const seen = new Set();
  let changed = false;
  for (const r of data || []) {
    seen.add(r.id);
    const op = pending[r.id], mine = ests[r.id];
    if (op === 'del') continue;
    if (op === 'put' && mine && (mine.updated || 0) >= (r.updated || 0)) continue;
    if (!mine || (mine.updated || 0) !== (r.updated || 0)) { ests[r.id] = r.data; changed = true; }
    delete pending[r.id];
  }
  for (const id of Object.keys(ests)) if (!seen.has(id) && !pending[id]) { delete ests[id]; changed = true; }
  if (!tplPending) {
    const t = await sb.from('app_settings').select('data').eq('id', 'templates').maybeSingle();
    if (!t.error && t.data && t.data.data) {
      for (const k of Object.keys(tpl)) delete tpl[k];
      Object.assign(tpl, t.data.data); changed = true;
    }
  }
  writeLocal();
  busy = false; lastSync = Date.now();
  if (changed) hooks.onData();
  await push();
}

const Store = {
  cloud, ests, tpl,
  get session() { return session; },
  get lastError() { return lastError; },
  get email() { return session && session.user ? session.user.email : ''; },
  get recovering() { return recovering; },
  needsLogin() { return cloud && !session; },
  get hasPending() { return Object.keys(pending).length > 0 || tplPending; },

  async init(h) {
    hooks = { ...hooks, ...h };
    readLocal();
    if (!cloud) { status(idle()); return; }
    sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    sb.auth.onAuthStateChange((ev, s) => {
      const was = !!session; session = s;
      if (ev === 'PASSWORD_RECOVERY') recovering = true;
      if (!!session !== was || ev === 'PASSWORD_RECOVERY') hooks.onAuth(ev);
      if (session && !was) sync();
    });
    try { const { data } = await sb.auth.getSession(); session = data.session; } catch (e) {}
    addEventListener('online', () => sync());
    addEventListener('offline', () => status(idle()));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastSync > 20000) sync(); });
    setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 90000);
    status(idle());
    if (session) sync();
  },

  put(e) { ests[e.id] = e; pending[e.id] = 'put'; writeLocal(); schedule(); },
  remove(id) { delete ests[id]; pending[id] = 'del'; writeLocal(); schedule(200); },
  setTpl(t) { for (const k of Object.keys(tpl)) delete tpl[k]; Object.assign(tpl, t); tplPending = true; writeLocal(); schedule(200); return true; },
  sync,

  async signIn(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  },
  async resetPassword(email) {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    return error ? error.message : null;
  },
  async setPassword(password) {
    const { error } = await sb.auth.updateUser({ password });
    if (!error) recovering = false;
    return error ? error.message : null;
  },
  async signOut() {
    await push();
    await sb.auth.signOut();
    session = null;
    // Keep nothing from this account on a shared computer.
    for (const k of Object.keys(ests)) delete ests[k];
    for (const k of Object.keys(tpl)) delete tpl[k];
    pending = {}; tplPending = false; writeLocal();
  },

  backup() { return JSON.stringify({ app: 'step-one-estimator', version: 1, exported: new Date().toISOString(), ests, tpl }, null, 1); },
  // Adds estimates from a backup; an estimate already here is replaced only if the backup's copy is newer.
  restore(text) {
    const d = JSON.parse(text);
    if (!d || typeof d.ests !== 'object') throw new Error('Not an estimator backup file');
    let added = 0;
    for (const [id, e] of Object.entries(d.ests)) {
      if (!e || typeof e !== 'object' || !Array.isArray(e.sections)) continue;
      e.id = id;
      if (ests[id] && (ests[id].updated || 0) >= (e.updated || 0)) continue;
      ests[id] = e; pending[id] = 'put'; added++;
    }
    if (d.tpl && typeof d.tpl === 'object' && !Object.keys(tpl).length && Object.keys(d.tpl).length) { Object.assign(tpl, d.tpl); tplPending = true; }
    writeLocal(); schedule(200);
    return added;
  }
};
window.Store = Store;
}
