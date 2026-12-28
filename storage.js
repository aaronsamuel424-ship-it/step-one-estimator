/* Step One: storage and sync for estimates, the Deal Desk, projects, vendors and land.
   Every change is saved on this device first, then uploaded to Supabase when
   the app is set up for sync (config.js), signed in and online.
   All collections share one table: an estimate's row id is its own id, and any
   other document's row id is "collection:id".
   Collections added later have their own device storage keys. A copy of the app from
   before they existed, still open in another tab, rewrites the keys it knows with
   only the collections it knows, and would treat the rest as deleted. So give each
   new collection a new entry in EXTRA instead of adding it to an existing one. */
{
const KEY = 'stepone-estimator-v1';
const PKEY = 'stepone-estimator-pending-v1';
const BASE = ['deals', 'presets', 'comments'];
const EXTRA = [
  { key: 'stepone-manage-v1', pkey: 'stepone-manage-pending-v1', colls: ['projects', 'vendors'] },
  { key: 'stepone-land-v1', pkey: 'stepone-land-pending-v1', colls: ['lots'] },
  { key: 'stepone-reports-v1', pkey: 'stepone-reports-pending-v1', colls: ['reports'] }
];
const COLLS = ['estimates', ...BASE, ...EXTRA.flatMap(x => x.colls)];
const KEYS = [KEY, PKEY, ...EXTRA.flatMap(x => [x.key, x.pkey])];
const cfg = window.STEP_ONE_CONFIG || {};
const cloud = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);

const cols = {};          // collection -> { id -> doc } (maps mutated in place, never replaced)
for (const c of COLLS) cols[c] = {};
const ests = cols.estimates;
const tpl = {};           // default templates by type
let pending = {};         // row id -> 'put' | 'del'
let tplPending = false;
let sb = null, session = null, recovering = false;
let hooks = { onData() {}, onStatus() {}, onAuth() {} };
let timer = null, busy = false, again = false, lastSync = 0, lastError = '';

const rowId = (c, id) => c === 'estimates' ? id : c + ':' + id;
function parse(rid) {
  const i = rid.indexOf(':');
  if (i < 0) return ['estimates', rid];
  const c = rid.slice(0, i);
  return COLLS.includes(c) ? [c, rid.slice(i + 1)] : [null, rid];
}
const stamp = d => (d && (d.updated || d.updatedAt)) || 0;
const fill = (o, src) => { for (const k of Object.keys(o)) delete o[k]; Object.assign(o, src || {}); };

function readLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    fill(ests, d.ests); fill(tpl, d.tpl);
    for (const c of BASE) fill(cols[c], (d.cols || {})[c]);
    const p = JSON.parse(localStorage.getItem(PKEY) || '{}');
    pending = { ...(p.items || {}) }; tplPending = !!p.tpl;
    for (const x of EXTRA) {
      const dx = JSON.parse(localStorage.getItem(x.key) || '{}');
      for (const c of x.colls) fill(cols[c], dx[c]);
      Object.assign(pending, JSON.parse(localStorage.getItem(x.pkey) || '{}'));
    }
  } catch (e) {}
}
function writeLocal() {
  try {
    const pick = cs => Object.fromEntries(cs.map(c => [c, cols[c]]));
    const pend = cs => Object.fromEntries(Object.entries(pending).filter(([rid]) => cs.includes(parse(rid)[0])));
    const save = (k, v) => { const s = JSON.stringify(v); if (localStorage.getItem(k) !== s) localStorage.setItem(k, s); };
    save(KEY, { ests, tpl, cols: pick(BASE) }); save(PKEY, { items: pend(['estimates', ...BASE]), tpl: tplPending });
    for (const x of EXTRA) { save(x.key, pick(x.colls)); save(x.pkey, pend(x.colls)); }
  } catch (e) { hooks.onStatus('Could not save on this device. Storage may be full.'); }
}
const status = t => hooks.onStatus(t);
const idle = () => {
  if (!cloud) return 'Saved on this device';
  if (!session) return 'Signed out';
  if (Object.keys(pending).length || tplPending) return navigator.onLine ? 'Waiting to sync' : 'Offline. Changes saved on this device';
  return 'All changes synced';
};
const errText = e => (e && (e.message || String(e))) || 'Unknown error';

function schedule(ms = 800) { clearTimeout(timer); timer = setTimeout(push, ms); }

async function push() {
  if (!cloud || !session || !navigator.onLine) { status(idle()); return; }
  if (busy) { again = true; return; }
  busy = true; status('Syncing…');
  let failed = false;
  for (const [rid, op] of Object.entries(pending)) {
    const [c, id] = parse(rid);
    const d = c ? cols[c][id] : null;
    const sent = stamp(d);
    const q = op === 'del' || !d
      ? sb.from('estimates').delete().eq('id', rid)
      : sb.from('estimates').upsert({ id: rid, data: d, updated: stamp(d) || Date.now() });
    const { error } = await q;
    if (error) { failed = true; lastError = errText(error); break; }
    // Edits change a document in place, so compare its time too: an edit made while this upload ran still has to go.
    if (pending[rid] === op && (op === 'del' || (cols[c][id] === d && stamp(d) === sent))) delete pending[rid];
  }
  if (!failed && tplPending) {
    const { error } = await sb.from('app_settings').upsert({ id: 'templates', data: tpl });
    if (error) { failed = true; lastError = errText(error); } else tplPending = false;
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
  // Read in pages: Supabase returns at most 1,000 rows per request, and a row that
  // is missing from the result counts as deleted on another device.
  let data = [], error = null;
  for (let from = 0; ; from += 1000) {
    const q = await sb.from('estimates').select('id,data,updated').order('id').range(from, from + 999);
    if (q.error) { error = q.error; break; }
    data = data.concat(q.data || []);
    if ((q.data || []).length < 1000) break;
  }
  if (error) { lastError = errText(error); busy = false; status('Sync failed. Will retry'); schedule(15000); return; }
  const seen = new Set(), changed = new Set();
  for (const r of data || []) {
    seen.add(r.id);
    const [c, id] = parse(r.id);
    if (!c) continue;
    const op = pending[r.id], mine = cols[c][id];
    if (op === 'del') continue;
    if (op === 'put' && mine && stamp(mine) >= (r.updated || 0)) continue;
    if (!mine || stamp(mine) !== (r.updated || 0)) { cols[c][id] = r.data; changed.add(c); }
    delete pending[r.id];
  }
  for (const c of COLLS) for (const id of Object.keys(cols[c])) {
    const rid = rowId(c, id);
    if (!seen.has(rid) && !pending[rid]) { delete cols[c][id]; changed.add(c); }
  }
  if (!tplPending) {
    const t = await sb.from('app_settings').select('data').eq('id', 'templates').maybeSingle();
    if (!t.error && t.data && t.data.data && JSON.stringify(t.data.data) !== JSON.stringify(tpl)) {
      fill(tpl, t.data.data); changed.add('templates');
    }
  }
  writeLocal();
  busy = false; lastSync = Date.now();
  if (changed.size) hooks.onData(changed);
  await push();
}

const Store = {
  cloud, ests, tpl, COLLS,
  get session() { return session; },
  get lastError() { return lastError; },
  get email() { return session && session.user ? session.user.email : ''; },
  get userId() { return session && session.user ? session.user.id : 'local'; },
  get recovering() { return recovering; },
  needsLogin() { return cloud && !session; },
  get hasPending() { return Object.keys(pending).length > 0 || tplPending; },

  async init(h) {
    hooks = { ...hooks, ...h };
    readLocal();
    // The estimator and the Deal Desk are separate pages; pick up what the other one saved.
    addEventListener('storage', ev => {
      if (!KEYS.includes(ev.key)) return;
      readLocal(); hooks.onData(new Set(COLLS));
    });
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

  col(c) { return cols[c]; },
  putDoc(c, id, d) { cols[c][id] = d; pending[rowId(c, id)] = 'put'; writeLocal(); schedule(); },
  removeDoc(c, id) { delete cols[c][id]; pending[rowId(c, id)] = 'del'; writeLocal(); schedule(200); },
  put(e) { this.putDoc('estimates', e.id, e); },
  remove(id) { this.removeDoc('estimates', id); },
  setTpl(t) { fill(tpl, t); tplPending = true; writeLocal(); schedule(200); return true; },
  sync,

  async signIn(email, password) {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  },
  async resetPassword(email) {
    const dir = location.origin + location.pathname.replace(/[^/]*$/, '');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: dir });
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
    for (const c of COLLS) fill(cols[c], {});
    fill(tpl, {});
    pending = {}; tplPending = false; writeLocal();
  },

  backup() {
    const rest = {};
    for (const c of COLLS) if (c !== 'estimates') rest[c] = cols[c];
    return JSON.stringify({ app: 'step-one-estimator', version: 3, exported: new Date().toISOString(), ests, tpl, cols: rest }, null, 1);
  },
  // Adds documents from a backup (this app's, or a Deal Desk export with deals and presets).
  // A document already here is replaced only if the backup's copy is newer. Returns counts.
  restore(text) {
    const d = JSON.parse(text);
    if (!d || typeof d !== 'object') throw new Error('Not a backup file');
    const src = { estimates: d.ests, ...(d.cols || {}) };
    if (!d.cols && d.deals) { src.deals = d.deals; src.presets = d.presets; src.comments = d.comments; }
    if (!COLLS.some(c => src[c])) throw new Error('Not a backup file');
    const n = {}; for (const c of COLLS) n[c] = 0;
    for (const c of COLLS) {
      const m = src[c];
      if (!m || typeof m !== 'object') continue;
      for (const [id, doc] of Object.entries(m)) {
        if (!doc || typeof doc !== 'object') continue;
        if (c === 'estimates') { if (!Array.isArray(doc.sections)) continue; doc.id = id; }
        if (c === 'deals' && !doc.scenarios) continue;
        if (c === 'projects' && !Array.isArray(doc.tasks)) continue;
        if (c === 'lots' && !doc.name) continue;
        if (cols[c][id] && stamp(cols[c][id]) >= stamp(doc)) continue;
        cols[c][id] = doc; pending[rowId(c, id)] = 'put'; n[c]++;
      }
    }
    if (d.tpl && typeof d.tpl === 'object' && !Object.keys(tpl).length && Object.keys(d.tpl).length) { Object.assign(tpl, d.tpl); tplPending = true; }
    writeLocal(); schedule(200);
    return n;
  }
};
window.Store = Store;
}
