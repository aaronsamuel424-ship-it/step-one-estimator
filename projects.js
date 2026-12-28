/* Step One projects and vendors: screens and editing, and the page's shared helpers and routing.
   Depends on storage.js, calc.js, pm.js and land.js (the Land screens). */
{
const M = window.PM, n = M.n;
const app = document.getElementById('app');
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => (Math.round(v) < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
const day = (s, y) => { if (M.toDay(s) == null) return ''; const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(y || a !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
const span = t => !t.start && !t.end ? 'No dates' : t.start === t.end || !t.end ? day(t.start || t.end) : `${day(t.start)} – ${day(t.end)}`;
const pl = (k, w, many) => `${k} ${k === 1 ? w : many || w + 's'}`;
const slug = s => (s || 'file').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'file';
const pill = (text, cls = '') => `<span class="pill ${cls}">${esc(text)}</span>`;

const PSTATUS = ['Planning', 'Active', 'On hold', 'Complete'];
const CSTATUS = ['Bid requested', 'Bid received', 'Awarded', 'Complete', 'Declined'];
const TSTATUS = [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done']];
const METHODS = ['Check', 'ACH', 'Wire', 'Card', 'Zelle', 'Cash', 'Paid by lender'];
const TABS = [['overview', 'Overview'], ['schedule', 'Schedule'], ['budget', 'Budget'], ['contracts', 'Bids and contracts'], ['payments', 'Payments'], ['draws', 'Draws'], ['punch', 'Punch list'], ['log', 'Daily log']];

const projects = () => Object.values(Store.col('projects'));
const vendors = () => Object.values(Store.col('vendors')).sort((a, b) => (a.company || '').localeCompare(b.company || ''));
const vendor = id => Store.col('vendors')[id];
const vname = id => id ? (vendor(id) || { company: 'Deleted vendor' }).company : '';
let view = { page: 'projects' }, loaded = false;
const vf = { q: '', trade: '', attn: false };
const P = () => Store.col('projects')[view.id];
const save = p => { p.updated = Date.now(); Store.putDoc('projects', p.id, p); };
const saveV = v => { v.updated = Date.now(); Store.putDoc('vendors', v.id, v); };

/* ---------- start and routing ---------- */
function setSync(t) {
  const el = $('#sync'), bad = /failed|could not/i.test(t);
  el.textContent = t; el.classList.toggle('bad', bad); el.title = bad && Store.lastError ? 'Tap for details' : '';
}
$('#sync').addEventListener('click', () => { if ($('#sync').classList.contains('bad') && Store.lastError) ask('Sync problem', Store.lastError, 'Try again').then(y => y && Store.sync()); });
$('#acct').addEventListener('click', async () => {
  if (!await ask(`Signed in as ${Store.email}`, Store.hasPending ? 'Some changes have not synced yet. Sign out anyway? Unsynced changes on this device will be lost.' : 'Sign out on this device? Your work stays saved in your account.', 'Sign out')) return;
  await Store.signOut(); location.replace('index.html');
});
const out = () => { if (Store.needsLogin() || Store.recovering) { location.replace('index.html'); return true; } return false; };
async function boot() {
  await Store.init({
    onStatus: setSync,
    // Never redraw under someone's fingers; the open form saves into the latest copy.
    onData() { if (loaded && !Store.needsLogin()) land.applyReports(); if (loaded && !Store.needsLogin() && !$('#fdlg').open && !/^(INPUT|SELECT)$/.test((document.activeElement || {}).tagName) ) render(); else if (loaded) land.refresh(); },
    onAuth() { if (loaded) out(); }
  });
  if (out()) return;
  loaded = true;
  if (Store.cloud) { $('#acct').hidden = false; $('#acct').title = 'Signed in as ' + Store.email; }
  route();
}
function route() {
  if (!loaded) return;
  if ($('#fdlg').open) $('#fdlg').close();
  land.applyReports();
  const h = location.hash.slice(1);
  if (h.startsWith('p-')) { const [id, tab] = h.slice(2).split('/'); view = { page: 'project', id, tab: TABS.some(t => t[0] === tab) ? tab : 'overview' }; }
  else if (h.startsWith('v-')) view = { page: 'vendor', id: h.slice(2) };
  else if (h === 'vendors') view = { page: 'vendors' };
  else if (h.startsWith('l-')) view = { page: 'lot', id: h.slice(2) };
  else if (h === 'land') view = { page: 'land' };
  else view = { page: 'projects' };
  render();
  if (h.startsWith('new-est-')) { history.replaceState(null, '', '#projects'); newProject(h.slice(8)); }
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
function render() {
  const v = /^vendor/.test(view.page), l = /^(land|lot)$/.test(view.page);
  for (const id of ['#nav-l', '#nav-p', '#nav-v']) $(id).removeAttribute('aria-current');
  $(l ? '#nav-l' : v ? '#nav-v' : '#nav-p').setAttribute('aria-current', 'page');
  document.title = (l ? 'Land' : v ? 'Vendors' : 'Projects') + ' · Step One';
  $('#sub').textContent = l ? 'Land pipeline' : 'Projects and vendors';
  if (l) return land.render(view.id);
  land.leave();
  if (view.page === 'project') return P() ? renderProject() : gone('project', '#projects');
  if (view.page === 'vendor') return vendor(view.id) ? renderVendor() : gone('vendor', '#vendors');
  if (v) return renderVendors();
  renderProjects();
}
const gone = (what, href) => { app.innerHTML = `<div class="empty">This ${what} isn't on this device. It may have been deleted, or may still be syncing.<br><br><a class="btn" href="${href}">Go back</a></div>`; };

/* ---------- attention items ---------- */
function vendorFlags(v) { return M.compliance(v).filter(f => f.level !== 'miss'); }
// [link, label, text, pill class], most urgent first
function alerts(p, c) {
  const a = [], at = t => `#p-${p.id}/${t}`;
  for (const t of c.late) a.push([at('schedule'), 'Late', `${t.name}, due ${day(t.end)}`, 'bad']);
  for (const r of c.rows) if (r.over) a.push([at('budget'), 'Over budget', `${r.name}: ${money(r.known - r.budget)} over its ${money(r.budget)} budget`, 'bad']);
  const seen = new Set();
  for (const k of p.contracts) if (k.status === 'Awarded' && vendor(k.vendorId) && !seen.has(k.vendorId)) {
    seen.add(k.vendorId);
    const f = M.compliance(vendor(k.vendorId));
    if (f.length) a.push([`#v-${k.vendorId}`, f.some(x => x.level === 'bad') ? 'Expired' : 'Paperwork', `${vname(k.vendorId)}: ${f.map(x => x.text).join(', ')}`, f.some(x => x.level === 'bad') ? 'bad' : '']);
  }
  const soon = M.addDays(M.today(), 7);
  for (const t of c.next) if (t.insp && t.start && t.start <= soon) a.push([at('schedule'), 'Inspection', `${t.name}, ${span(t)}`, '']);
  for (const x of p.punch) if (!x.done && x.due && x.due < M.today()) a.push([at('punch'), 'Late', `Punch list: ${x.desc}`, 'bad']);
  if (c.noWaiver) a.push([at('payments'), 'Lien waivers', `${pl(c.noWaiver, 'payment')} without a lien waiver`, '']);
  return a;
}
const alertList = (list, max = 8) => `<ul class="alerts">${list.slice(0, max).map(([href, k, t, cls]) => `<li><a href="${esc(href)}">${pill(k, cls)}<span>${esc(t)}</span></a></li>`).join('')}</ul>${list.length > max ? `<p class="hint">And ${list.length - max} more.</p>` : ''}`;

/* ---------- project list ---------- */
function renderProjects() {
  const all = projects().sort((a, b) => (a.status === 'Complete') - (b.status === 'Complete') || (b.updated || 0) - (a.updated || 0));
  const calcs = new Map(all.map(p => [p.id, M.calc(p)]));
  const open = all.filter(p => p.status !== 'Complete'), cs = open.map(p => calcs.get(p.id));
  const al = open.filter(p => p.status !== 'On hold').flatMap(p => alerts(p, calcs.get(p.id)).map(([h, k, t, c]) => [h, k, `${p.name}: ${t}`, c])).sort((a, b) => (b[3] === 'bad') - (a[3] === 'bad'));
  const T = k => M.sum(cs, c => c[k]);
  app.innerHTML = `
  <div class="head"><h1>Projects</h1><div class="acts"><button class="pri" data-a="newp">New project</button></div></div>
  ${all.length ? `<div class="band">
    <div><span class="k">Open projects</span><b>${open.length}</b></div>
    <div><span class="k">Late tasks</span><b class="${cs.some(c => c.late.length) ? 'no' : ''}">${M.sum(cs, c => c.late.length)}</b></div>
    <div><span class="k">Budget</span><b>${money(T('budget'))}</b></div>
    <div><span class="k">Paid so far</span><b>${money(T('paid'))}</b></div>
    <div><span class="k">Still owed on contracts</span><b>${money(T('owed'))}</b></div>
  </div>` : ''}
  ${al.length ? `<section class="card"><h2>Needs attention</h2>${alertList(al)}</section>` : ''}
  <div class="list">${all.map(p => {
    const c = calcs.get(p.id);
    return `<a class="row prow" href="#p-${esc(p.id)}"><div><div class="nm">${esc(p.name || 'Untitled')}</div><div class="ad">${esc([p.address, p.status, p.homes > 1 ? `${p.homes} homes` : ''].filter(Boolean).join(' · '))}</div><div class="prog"><i style="width:${c.pct * 100}%"></i></div></div>
      <div><span class="k">Tasks done</span><span class="v">${c.done} of ${c.tasks}</span>${c.late.length ? ` ${pill(c.late.length + ' late', 'bad')}` : ''}</div>
      <div><span class="k">Finish</span><span class="v">${day(c.finish) || '–'}</span></div>
      <div><span class="k">Paid of budget</span><span class="v">${money(c.paid)}</span><div class="ad">of ${money(c.budget)}</div></div>
      <div><span class="k">${c.left < 0 ? 'Projected over' : 'Projected left'}</span><span class="v${c.left < -0.5 ? ' over' : ''}">${money(Math.abs(c.left))}</span></div></a>`;
  }).join('') || '<div class="empty">No projects yet. Start one from an estimate and its budget, draw schedule and a dated task list come with it.<br><br><button class="pri" data-a="newp">New project</button></div>'}</div>`;
}

function newProject(estId) {
  const ests = Object.values(Store.ests).filter(e => e && Array.isArray(e.sections)).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const has = ests.some(e => e.id === estId);
  form({
    title: 'New project', yes: 'Start project', note: 'Starting from an estimate brings in its budget, draws and a dated schedule you can edit.',
    fields: [
      { k: 'from', l: 'Start from', t: 'sel', full: 1, opts: ests.map(e => ['est:' + e.id, `Estimate: ${e.name || 'Untitled'}`]).concat([['dev', 'Blank new build'], ['flip', 'Blank fix and flip']]) },
      { k: 'name', l: 'Project name', full: 1, ph: 'Leave empty to use the estimate name' },
      { k: 'start', l: 'Start date', t: 'date', req: 1 }
    ],
    v: { from: has ? 'est:' + estId : ests[0] ? 'est:' + ests[0].id : 'dev', start: M.today() },
    save(v) {
      const e = v.from.startsWith('est:') ? Store.ests[v.from.slice(4)] : null;
      const p = e ? M.fromEstimate(e, v.start) : M.fromScratch(v.from === 'flip' ? 'flip' : 'dev', v.name, v.start);
      if (v.name) p.name = v.name;
      save(p); location.hash = 'p-' + p.id; return false;
    }
  });
}

/* ---------- project ---------- */
function renderProject() {
  const p = P(), c = M.calc(p), v = { overview, schedule, budget, contracts, payments, draws, punch, log }[view.tab];
  const est = Store.ests[p.estId], deal = Store.col('deals')[p.dealId];
  const links = [est && `<a href="index.html#e-${esc(est.id)}">Estimate</a>`, deal && `<a href="deals.html#deal-${esc(p.dealId)}">Deal</a>`].filter(Boolean);
  const keep = app.querySelector('.sub2'), sl = keep ? keep.scrollLeft : 0;
  app.innerHTML = `
  <div class="head"><a class="btn icon" style="justify-content:center" href="#projects" aria-label="All projects" title="All projects">←</a><h1>${esc(p.name || 'Untitled')}</h1>
    <select data-pstatus aria-label="Project status">${PSTATUS.map(s => `<option${s === p.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
    <button data-a="editp">Edit details</button></div>
  <p class="meta">${[esc(p.address), p.type === 'flip' ? 'Fix and flip' : p.homes > 1 ? `New build, ${n(p.homes)} single-family homes` : 'New single-family build', p.start ? `Started ${day(p.start)}`.replace('Started', p.start > M.today() ? 'Starts' : 'Started') : '', ...links].filter(Boolean).join(' · ')}</p>
  <nav class="sub2" aria-label="Project sections">${TABS.map(([k, t]) => `<a href="#p-${esc(p.id)}/${k}"${k === view.tab ? ' aria-current="page"' : ''}>${t}${k === 'punch' && c.punch ? ` (${c.punch})` : ''}</a>`).join('')}</nav>
  ${v(p, c)}`;
  const nav = app.querySelector('.sub2'), cur = nav.querySelector('[aria-current]');
  nav.scrollLeft = sl;
  if (cur.offsetLeft < nav.scrollLeft + nav.offsetLeft || cur.offsetLeft + cur.offsetWidth > nav.scrollLeft + nav.offsetLeft + nav.clientWidth) nav.scrollLeft = cur.offsetLeft - nav.offsetLeft - 20;
}

const leftCell = c => `<div><span class="k">${c.left < -0.5 ? 'Projected over budget' : 'Projected left in budget'}</span><b class="${c.left < -0.5 ? 'no' : ''}">${money(Math.abs(c.left))}</b><small>expected cost ${money(c.forecast)}</small></div>`;

function overview(p, c) {
  const al = alerts(p, c), soon = c.next.slice(0, 6);
  return `<div class="band">
    <div><span class="k">Tasks done</span><b>${c.done} of ${c.tasks}</b><small>${c.late.length ? `<span class="no">${c.late.length} late</span>` : 'none late'}</small></div>
    <div><span class="k">Scheduled finish</span><b>${day(c.finish) || '–'}</b></div>
    <div><span class="k">Budget</span><b>${money(c.budget)}</b><small>${money(c.committed)} under contract</small></div>
    <div><span class="k">Paid</span><b>${money(c.paid)}</b><small>${money(c.owed)} still owed on contracts</small></div>
    ${leftCell(c)}
    <div><span class="k">Draws funded</span><b>${money(c.funded)}</b><small>${c.cash >= 0 ? `${money(c.cash)} ahead of` : `${money(-c.cash)} behind`} payments</small></div>
  </div>
  <div class="cols">
    <section class="card"><h2>Needs attention</h2>${al.length ? alertList(al) : '<p class="note">Nothing late, over budget or missing.</p>'}</section>
    <section class="card"><h2>Coming up</h2>${soon.map(t => taskRow(p, t)).join('') || '<p class="note">No tasks left to do.</p>'}</section>
  </div>
  ${p.notes ? `<section class="card"><h2>Notes</h2><p class="logtext">${esc(p.notes)}</p></section>` : ''}
  <div class="acts"><button data-a="copyp">Copy status summary</button>${Store.ests[p.estId] ? '<button data-a="pullest">Update budget from the estimate</button>' : ''}<button class="danger" data-a="delp">Delete project</button></div>`;
}

function taskRow(p, t, lo, hi) {
  const late = t.status !== 'done' && t.end && t.end < M.today(), w = Math.max(1, M.diff(lo, hi) + 1);
  const x = d => Math.max(0, Math.min(100, M.diff(lo, d) / w * 100));
  const bar = lo && t.start ? `<div class="gwrap" aria-hidden="true"><div class="gantt"><i class="${t.status === 'done' ? 'dn' : late ? 'late' : ''}" style="left:${x(t.start)}%;width:${(M.diff(t.start, t.end || t.start) + 1) / w * 100}%"></i>${M.today() >= lo && M.today() <= hi ? `<u style="left:${x(M.today())}%"></u>` : ''}</div></div>` : '<div class="gwrap"></div>';
  return `<div class="item task${t.status === 'done' ? ' done' : ''}"><label class="tick"><input type="checkbox" data-tdone="${esc(t.id)}"${t.status === 'done' ? ' checked' : ''} aria-label="Mark ${esc(t.name)} done"></label>
    <button class="open" data-a="task" data-id="${esc(t.id)}"><span class="tn">${esc(t.name)}</span><small>${esc([span(t), vname(t.vendorId), t.note].filter(Boolean).join(' · '))}</small></button>${bar}
    <span class="side">${t.status === 'done' ? pill('Done', 'good') : late ? pill('Late', 'bad') : t.status === 'doing' ? pill('In progress') : t.insp ? pill('Inspection', 'mute') : ''}</span></div>`;
}
function schedule(p, c) {
  const ts = p.tasks.slice().sort(M.byStart), phases = [...new Set(ts.map(t => t.phase || 'Other'))];
  const ds = ts.flatMap(t => [t.start, t.end]).filter(Boolean).sort(), lo = ds[0], hi = ds[ds.length - 1];
  return `<section class="card"><h2>Schedule <small>${c.done} of ${c.tasks} done${lo ? ` · ${day(lo)} to ${day(hi)}` : ''}</small></h2>
    ${phases.map(ph => `<h3 class="phase">${esc(ph)}</h3>${ts.filter(t => (t.phase || 'Other') === ph).map(t => taskRow(p, t, lo, hi)).join('')}`).join('') || '<p class="note">No tasks yet.</p>'}
    <div class="acts" style="margin-top:14px"><button class="pri" data-a="task">Add task</button></div>
    <p class="hint">When you change a task's finish date, the app offers to move the tasks after it.</p></section>`;
}

function budget(p, c) {
  return `<section class="card"><h2>Budget and actual cost</h2>
  <table class="tbl"><thead><tr><th>Category</th><th>Budget</th><th>Under contract</th><th>Paid</th><th>Expected cost</th><th>Left</th></tr></thead><tbody>
  ${c.rows.map(r => `<tr><td>${r.id ? `<button data-a="cat" data-id="${esc(r.id)}">${esc(r.name)}</button>` : esc(r.name)} ${r.over ? pill('Over', 'bad') : r.closed ? pill('Closed', 'mute') : ''}</td>
    <td data-k="Budget">${money(r.budget)}</td><td data-k="Under contract">${money(r.committed)}</td><td data-k="Paid">${money(r.paid)}</td><td data-k="Expected cost">${r.cont && !r.known ? '–' : money(r.forecast)}</td><td data-k="Left" class="${r.budget - r.forecast < -0.5 ? 'over' : ''}">${money(r.budget - r.forecast)}</td></tr>`).join('')}
  <tr class="t"><td>Total</td><td data-k="Budget">${money(c.budget)}</td><td data-k="Under contract">${money(c.committed)}</td><td data-k="Paid">${money(c.paid)}</td><td data-k="Expected cost">${money(c.forecast)}</td><td data-k="Left" class="${c.left < -0.5 ? 'over' : ''}">${money(c.left)}</td></tr></tbody></table>
  <p class="hint">Expected cost is the larger of a category's budget and what it has cost or is under contract for. Close a category when it's finished to count its savings. Overruns come out of the contingency.</p>
  <div class="acts" style="margin-top:12px"><button data-a="cat">Add category</button>${Store.ests[p.estId] ? '<button data-a="pullest">Update from the estimate</button>' : ''}<button data-a="csvb">Export CSV</button></div></section>`;
}

const scopeKey = k => (k.catId || '') + '|' + (k.scope || '').trim().toLowerCase();
function contracts(p, c) {
  const cats = p.budget.concat([{ id: '', name: 'No category', items: [] }]), isBid = k => k.status === 'Bid received' && n(k.amt);
  const known = new Set(p.budget.map(x => x.id));
  const blocks = cats.map(cat => {
    const list = p.contracts.filter(k => (known.has(k.catId) ? k.catId : '') === cat.id);
    if (!list.length) return '';
    const scopes = [...new Set(list.map(scopeKey))];
    return `<h3 class="phase">${esc(cat.name)}</h3>` + scopes.map(sk => {
      const ks = list.filter(k => scopeKey(k) === sk).sort((a, b) => (n(a.amt) || 1e15) - (n(b.amt) || 1e15));
      const bids = ks.filter(isBid), low = bids.length > 1 ? n(bids[0].amt) : null, line = (cat.items || []).find(i => i.desc.toLowerCase() === (ks[0].scope || '').trim().toLowerCase());
      return ks.map(k => {
        const f = vendor(k.vendorId) ? vendorFlags(vendor(k.vendorId)) : [], paid = c.paidOn[k.id] || 0, aw = M.isAwarded(k), ln = line && line.amt ? ` · budget ${money(line.amt)}` : '';
        return `<div class="item money"><button class="open" data-a="con" data-id="${esc(k.id)}">${esc(vname(k.vendorId) || 'No vendor')}<small>${esc(k.scope || 'No scope')}${ln}${aw ? ` · paid ${money(paid)}` : ''}</small></button>
          <span class="amt">${k.amt === '' || k.amt == null ? '–' : money(M.contractTotal(k))}</span>
          <span class="side">${pill(k.status, aw ? 'good' : k.status === 'Declined' ? 'mute' : '')}${low != null && isBid(k) && n(k.amt) === low ? ' ' + pill('Lowest', 'good') : ''}${f.map(x => ' ' + pill(x.text, x.level === 'bad' ? 'bad' : '')).join('')}</span></div>
          ${(k.changes || []).map(x => `<div class="item money indent"><button class="open" data-a="chg" data-id="${esc(k.id)}" data-x="${esc(x.id)}"><small>Change order ${day(x.date)}: ${esc(x.desc)}</small></button><span class="amt">${n(x.amt) < 0 ? '' : '+'}${money(n(x.amt))}</span><span></span></div>`).join('')}
          <div class="acts" style="margin-bottom:6px">${aw ? `<button class="ghost" data-a="chg" data-id="${esc(k.id)}">+ Change order</button><button class="ghost" data-a="pay" data-con="${esc(k.id)}">+ Payment</button>` : k.status === 'Bid received' ? `<button data-a="award" data-id="${esc(k.id)}">Award</button>` : ''}</div>`;
      }).join('');
    }).join('');
  }).join('');
  return `<section class="card"><h2>Bids and contracts <small>${money(c.committed)} awarded</small></h2>${blocks || '<p class="note">Add each bid you request. When you award one, its price counts against the budget.</p>'}
  <div class="acts" style="margin-top:14px"><button class="pri" data-a="con">Add bid or contract</button></div></section>`;
}

function payments(p, c) {
  const list = p.payments.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return `<section class="card"><h2>Payments <small>${money(c.paid)} paid</small></h2>${list.map(x => {
    const cat = p.budget.find(b => b.id === c.catOf(x));
    return `<div class="item money pay"><button class="open" data-a="pay" data-id="${esc(x.id)}">${esc(vname(x.vendorId) || x.desc || 'Payment')}<small>${esc([day(x.date), x.vendorId ? x.desc : '', cat && cat.name, x.method, x.ref && '#' + x.ref].filter(Boolean).join(' · '))}</small></button><span class="amt">${money(n(x.amt))}</span>
    <span class="side">${x.vendorId ? (x.waiver ? pill('Lien waiver', 'good') : pill('No lien waiver')) : ''}</span></div>`;
  }).join('') || '<p class="note">No payments recorded.</p>'}
  <div class="acts" style="margin-top:14px"><button class="pri" data-a="pay">Record payment</button>${list.length ? '<button data-a="csvpay">Export CSV</button>' : ''}</div></section>`;
}

function draws(p, c) {
  return `<div class="band"><div><span class="k">Total draws</span><b>${money(c.drawTotal)}</b></div><div><span class="k">Funded</span><b>${money(c.funded)}</b></div><div><span class="k">Requested, not funded</span><b>${money(c.requested)}</b></div><div><span class="k">${c.cash >= 0 ? 'Funded ahead of payments' : 'Payments ahead of funding'}</span><b class="${c.cash < 0 ? 'no' : ''}">${money(Math.abs(c.cash))}</b></div></div>
  <section class="card"><h2>Draws</h2>${p.draws.map(d => `<div class="item money"><button class="open" data-a="draw" data-id="${esc(d.id)}">${esc(d.name)}<small>${esc([d.requested && `Requested ${day(d.requested)}`, d.funded && `Funded ${day(d.funded)}`, d.funded && d.got !== '' && d.got != null && n(d.got) !== n(d.amt) && `received ${money(n(d.got))}`].filter(Boolean).join(' · ') || 'Not requested yet')}</small></button><span class="amt">${money(n(d.amt))}</span><span class="side">${d.funded ? pill('Funded', 'good') : d.requested ? pill('Requested') : pill('Planned', 'mute')}</span></div>`).join('') || '<p class="note">No draws yet.</p>'}
  <div class="acts" style="margin-top:14px"><button class="pri" data-a="draw">Add draw</button></div></section>`;
}

function punch(p) {
  const list = p.punch.slice().sort((a, b) => !!a.done - !!b.done || (a.due || '9999').localeCompare(b.due || '9999'));
  return `<section class="card"><h2>Punch list</h2>${list.map(x => `<div class="item task${x.done ? ' done' : ''}"><label class="tick"><input type="checkbox" data-pdone="${esc(x.id)}"${x.done ? ' checked' : ''} aria-label="Mark ${esc(x.desc)} done"></label>
    <button class="open" data-a="pun" data-id="${esc(x.id)}"><span class="tn">${esc(x.desc)}</span><small>${esc([x.where, vname(x.vendorId), x.due && `due ${day(x.due)}`].filter(Boolean).join(' · ') || 'Unassigned')}</small></button><div class="gwrap"></div><span class="side">${x.done ? pill('Done', 'good') : x.due && x.due < M.today() ? pill('Late', 'bad') : ''}</span></div>`).join('') || '<p class="note">Nothing on the punch list.</p>'}
  <div class="acts" style="margin-top:14px"><button class="pri" data-a="pun">Add item</button></div></section>`;
}
function log(p) {
  const list = p.log.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || 0) - (a.at || 0));
  return `<section class="card"><h2>Daily log</h2>${list.map(x => `<div class="item" style="grid-template-columns:minmax(0,1fr)"><button class="open" data-a="logx" data-id="${esc(x.id)}">${day(x.date, 1)}<small>${esc([x.weather, x.crew, x.by].filter(Boolean).join(' · '))}</small><p class="logtext" style="font-weight:400">${esc(x.text)}</p></button></div>`).join('') || '<p class="note">Record who was on site, what got done and anything that held up work.</p>'}
  <div class="acts" style="margin-top:14px"><button class="pri" data-a="logx">Add entry</button></div></section>`;
}

/* ---------- vendors ---------- */
const flagPills = v => M.compliance(v).map(f => pill(f.text, f.level === 'bad' ? 'bad' : f.level === 'miss' ? 'mute' : '')).join(' ');
function vendorRows() {
  const q = vf.q.toLowerCase(), ps = projects(), y = new Date().getFullYear();
  const rows = vendors().filter(v => (!vf.trade || v.trade === vf.trade) && (!vf.attn || M.compliance(v).length) && (!q || [v.company, v.trade, v.contact, v.email, v.phone, v.notes].join(' ').toLowerCase().includes(q)));
  return rows.map(v => { const s = M.vendorStats(v.id, ps, y); return `<button class="row vrow" data-a="openv" data-id="${esc(v.id)}"><div><div class="nm">${esc(v.company)}</div><div class="ad">${esc([v.trade || v.kind, v.status, n(v.rating) ? `${n(v.rating)} of 5` : ''].filter(Boolean).join(' · '))}</div></div>
    <div><div>${esc(v.contact || '')}</div><div class="ad">${esc(v.phone || v.email || '')}</div></div><div>${v.status === 'Do not use' ? pill('Do not use', 'bad') : flagPills(v) || pill('Paperwork current', 'good')}</div>
    <div><span class="k">Paid in ${y}</span><span class="v">${money(s.paidYear)}</span></div></button>`; }).join('') || `<div class="empty">${vendors().length ? 'No vendors match.' : 'No vendors yet. Add your subcontractors and suppliers, or import a CSV with a Company column.'}</div>`;
}
function renderVendors() {
  const all = vendors(), trades = [...new Set(all.map(v => v.trade).filter(Boolean))].sort();
  if (!trades.includes(vf.trade)) vf.trade = '';
  const years = [...new Set(projects().flatMap(p => p.payments.map(x => (x.date || '').slice(0, 4))).filter(Boolean))].sort().reverse();
  app.innerHTML = `<div class="head"><h1>Vendors</h1><div class="acts"><button class="pri" data-a="vend">Add vendor</button></div></div>
  ${all.length ? `<div class="tools"><input id="vq" type="search" placeholder="Search vendors" aria-label="Search vendors" value="${esc(vf.q)}"><select id="vt" aria-label="Filter by trade"><option value="">All trades</option>${trades.map(t => `<option${t === vf.trade ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select><label class="chk"><input type="checkbox" id="va"${vf.attn ? ' checked' : ''}>Paperwork needs attention</label></div>` : ''}
  <div class="list" id="vlist">${vendorRows()}</div>
  <div class="foot"><label class="filebtn">Import from CSV<input id="vimp" type="file" accept=".csv,text/csv"></label>${all.length ? '<button data-a="csvv">Export vendors (CSV)</button>' : ''}
  ${years.length ? `<select id="yr" aria-label="Payment year" style="width:auto">${years.map(y => `<option>${esc(y)}</option>`).join('')}</select><button data-a="csvyr">Payments by vendor (CSV)</button>` : ''}</div>`;
}
function renderVendor() {
  const v = vendor(view.id), y = new Date().getFullYear(), s = M.vendorStats(v.id, projects(), y), open = s.tasks.filter(x => x.t.status !== 'done').sort((a, b) => M.byStart(a.t, b.t));
  const tel = (v.phone || '').replace(/[^\d+]/g, ''), exp = d => d ? day(d, 1) : 'Not recorded';
  app.innerHTML = `<div class="head"><a class="btn icon" style="justify-content:center" href="#vendors" aria-label="All vendors" title="All vendors">←</a><h1>${esc(v.company)}</h1><div class="acts"><button data-a="vend" data-id="${esc(v.id)}">Edit</button></div></div>
  <p class="meta">${[v.kind, v.trade, v.status, n(v.rating) ? `${n(v.rating)} of 5` : ''].filter(Boolean).map(esc).join(' · ')}</p>
  ${tel || v.email ? `<div class="contact">${tel ? `<a class="btn" href="tel:${esc(tel)}">Call</a><a class="btn" href="sms:${esc(tel)}">Text</a>` : ''}${v.email ? `<a class="btn" href="mailto:${esc(encodeURIComponent(v.email).replace('%40', '@'))}">Email</a>` : ''}</div>` : ''}
  <div class="band"><div><span class="k">Under contract</span><b>${money(s.committed)}</b></div><div><span class="k">Still owed</span><b>${money(s.owed)}</b></div><div><span class="k">Paid in ${y}</span><b>${money(s.paidYear)}</b></div><div><span class="k">Paid in total</span><b>${money(s.paid)}</b></div></div>
  <div class="cols"><section class="card"><h2>Contact</h2><dl>${[['Contact', v.contact], ['Phone', v.phone], ['Email', v.email], ['Address', v.address], ['Payment terms', v.terms], ['Notes', v.notes]].filter(x => x[1]).map(([k, t]) => `<dt>${k}</dt><dd>${esc(t)}</dd>`).join('') || '<dd class="note" style="grid-column:1/-1">No contact details yet.</dd>'}</dl></section>
  <section class="card"><h2>Paperwork</h2><p style="margin:0 0 12px">${flagPills(v) || pill('Current', 'good')}</p><dl><dt>Liability insurance</dt><dd>${exp(v.glExp)}</dd><dt>Workers' comp</dt><dd>${v.wcExempt ? 'Exempt' : exp(v.wcExp)}</dd><dt>License</dt><dd>${esc([v.lic, v.licExp && `expires ${day(v.licExp, 1)}`].filter(Boolean).join(', ') || 'Not recorded')}</dd><dt>W-9</dt><dd>${v.w9 ? 'On file' : 'Not on file'}</dd></dl></section></div>
  <section class="card"><h2>Bids and contracts</h2>${s.contracts.map(({ p, c }) => `<div class="item money"><a class="lk" href="#p-${esc(p.id)}/contracts">${esc(p.name)}<small>${esc(c.scope || 'No scope')}</small></a><span class="amt">${c.amt === '' || c.amt == null ? '–' : money(M.contractTotal(c))}</span><span class="side">${pill(c.status, M.isAwarded(c) ? 'good' : c.status === 'Declined' ? 'mute' : '')}</span></div>`).join('') || '<p class="note">None yet. Add bids from a project.</p>'}</section>
  <div class="cols"><section class="card"><h2>Open tasks</h2>${open.map(({ p, t }) => `<div class="item money"><a class="lk" href="#p-${esc(p.id)}/schedule">${esc(t.name)}<small>${esc(p.name)} · ${span(t)}</small></a><span></span><span>${t.end && t.end < M.today() ? pill('Late', 'bad') : ''}</span></div>`).join('') || '<p class="note">No open tasks.</p>'}</section>
  <section class="card"><h2>Payments</h2>${s.payments.slice(0, 20).map(({ p, x }) => `<div class="item money"><a class="lk" href="#p-${esc(p.id)}/payments">${day(x.date, 1) || 'No date'}<small>${esc([p.name, x.desc].filter(Boolean).join(' · '))}</small></a><span class="amt">${money(n(x.amt))}</span><span></span></div>`).join('') || '<p class="note">No payments yet.</p>'}</section></div>`;
}

/* ---------- forms ---------- */
let formOpts = null;
function fieldHtml(f, v) {
  const id = 'ff-' + f.k, val = v[f.k] ?? '', cls = f.full ? ' class="full"' : '';
  const sel = (opts, extra = '') => `<select id="${id}"${extra}>${opts.map(o => { const [k, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}"${String(k) === String(val) ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
  if (f.t === 'sel') return `<label${cls}>${f.l}${sel(f.opts)}</label>`;
  if (f.t === 'chk') return `<label class="chk full"><input type="checkbox" id="${id}"${val ? ' checked' : ''}>${f.l}</label>`;
  if (f.t === 'area') return `<label class="full">${f.l}<textarea id="${id}">${esc(val)}</textarea></label>`;
  if (f.t === 'vendor') {
    const list = vendors().filter(x => x.status !== 'Do not use' || x.id === val).map(x => [x.id, x.trade ? `${x.company} (${x.trade})` : x.company]);
    if (val && !vendor(val)) list.unshift([val, 'Deleted vendor']);
    return `<label class="full">${f.l}${sel([['', f.none || 'None'], ...list, ['+', 'Add a new vendor…']], ' data-vsel')}</label><label class="full" id="${id}-new" hidden>New vendor's company name<input id="${id}-name"></label>`;
  }
  const num = f.t === 'num';
  return `<label${cls}>${f.l}<input id="${id}" type="${num ? 'number' : f.t || 'text'}"${num ? ' inputmode="decimal" step="any"' : ''} value="${esc(val)}"${f.ph ? ` placeholder="${esc(f.ph)}"` : ''}${f.list ? ` list="${id}-l"` : ''}></label>${f.list ? `<datalist id="${id}-l">${f.list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
}
// save(values) stores the change; return false to skip the redraw, or a string to show as an error.
function form(o) {
  formOpts = o;
  $('#fT').textContent = o.title; $('#fN').textContent = o.note || ''; $('#fN').hidden = !o.note; $('#fE').textContent = '';
  $('#fYes').textContent = o.yes || 'Save'; $('#fDel').hidden = !o.del;
  $('#fG').innerHTML = o.fields.map(f => fieldHtml(f, o.v || {})).join('');
  if (!$('#fdlg').open) $('#fdlg').showModal();
  $('#fdlg').scrollTop = 0;
}
$('#fG').addEventListener('change', ev => {
  if (ev.target.matches('[data-vsel]')) { const b = $('#' + ev.target.id + '-new'); b.hidden = ev.target.value !== '+'; if (!b.hidden) b.querySelector('input').focus(); }
  if (formOpts.onChange) formOpts.onChange(ev.target.id.slice(3), ev.target.value);
});
const closeForm = () => { $('#fdlg').close(); formOpts = null; };
$('#fNo').onclick = closeForm;
$('#fDel').onclick = async () => { const o = formOpts; if (o && await o.del() !== false) { closeForm(); render(); } };
$('#fF').addEventListener('submit', async ev => {
  ev.preventDefault();
  const o = formOpts, v = {}, err = t => { $('#fE').textContent = t; };
  if (!o) return;
  for (const f of o.fields) {
    const el = $('#ff-' + f.k);
    v[f.k] = f.t === 'chk' ? el.checked : f.t === 'num' ? (el.value === '' ? '' : parseFloat(el.value)) : el.value.trim();
    if (el.validity.badInput) { el.focus(); return err(`${f.l}: enter a ${f.t === 'date' ? 'full date' : 'number'}.`); }
    if (f.req && v[f.k] === '') { el.focus(); return err(`${f.l} is needed.`); }
    if (f.t === 'vendor' && v[f.k] === '+' && !$('#ff-' + f.k + '-name').value.trim()) { $('#ff-' + f.k + '-name').focus(); return err("Enter the new vendor's name."); }
  }
  if (o.check) { const m = o.check(v); if (m) return err(m); }
  for (const f of o.fields) if (f.t === 'vendor' && v[f.k] === '+') {
    const name = $('#ff-' + f.k + '-name').value.trim(), old = vendors().find(x => x.company.toLowerCase() === name.toLowerCase());
    const nv = old || { id: M.uid('v'), company: name, kind: 'Subcontractor', status: 'Active', created: Date.now() };
    if (!old) saveV(nv);
    v[f.k] = nv.id;
  }
  closeForm();
  if (await o.save(v) !== false) render();
});

// Add or edit one entry in a list on the current project.
function entry(list, id, o) {
  const pid = view.id, cur = id && P()[list].find(x => x.id === id);
  form({
    ...o, title: (cur ? 'Edit ' : 'Add ') + o.what, v: cur || o.v,
    save: async v => {
      const p = Store.col('projects')[pid]; if (!p) return;
      let x = id && p[list].find(y => y.id === id), old = x ? { ...x } : null;
      if (x) Object.assign(x, v); else { x = { id: M.uid(list[0]), ...(o.base || {}), ...v }; p[list].push(x); }
      if (o.after) o.after(x, old, p);
      save(p);
      if (o.then) { render(); await o.then(x, old, p); }
    },
    del: cur ? async () => {
      if (!await ask(`Delete this ${o.what}?`, o.delNote ? o.delNote(cur) : 'This cannot be undone.', 'Delete')) return false;
      const p = Store.col('projects')[pid]; if (!p) return;
      p[list] = p[list].filter(y => y.id !== id); if (o.onDel) o.onDel(p, id); save(p);
    } : null
  });
}
const catOpts = p => [['', 'No category'], ...p.budget.map(c => [c.id, c.name])];
const noEnd = v => v.start && v.end && v.end < v.start ? 'The finish date is before the start date.' : '';

const forms = {
  task(id) {
    const p = P();
    entry('tasks', id, {
      what: 'task', v: { status: 'todo', start: M.today(), end: M.today() }, check: noEnd,
      fields: [{ k: 'name', l: 'Task', full: 1, req: 1 }, { k: 'phase', l: 'Phase', full: 1, list: [...new Set(p.tasks.map(t => t.phase).filter(Boolean))] }, { k: 'start', l: 'Start', t: 'date' }, { k: 'end', l: 'Finish', t: 'date' },
        { k: 'status', l: 'Status', t: 'sel', full: 1, opts: TSTATUS }, { k: 'vendorId', l: 'Assigned to', t: 'vendor', none: 'Nobody yet' }, { k: 'insp', l: 'This is an inspection', t: 'chk' }, { k: 'note', l: 'Notes', t: 'area' }],
      then: async (t, old, p) => {
        const d = old && old.end && t.end ? M.diff(old.end, t.end) : 0;
        if (!d) return;
        const later = M.laterTasks(p, old.end, t.id); if (!later.length) return;
        if (!await ask(`Move the later tasks too?`, `${t.name} now finishes ${pl(Math.abs(d), 'day')} ${d > 0 ? 'later' : 'earlier'}. ${pl(later.length, 'unfinished task')} after it can move by the same amount.`, `Move ${pl(later.length, 'task')}`)) return;
        const q = Store.col('projects')[p.id]; if (!q) return;
        M.shift(M.laterTasks(q, old.end, t.id), d); save(q); toast('Schedule updated.');
      }
    });
  },
  cat(id) {
    const p = P(), c = p.budget.find(x => x.id === id), used = p.contracts.concat(p.payments).some(x => x.catId === id);
    entry('budget', id, {
      what: 'category', base: { items: [] }, fields: [{ k: 'name', l: 'Category', full: 1, req: 1 }, { k: 'amt', l: 'Budget ($)', t: 'num' }, ...(c && c.cont ? [] : [{ k: 'closed', l: 'Finished: count any savings', t: 'chk' }])],
      note: c && c.items && c.items.some(i => i.amt) ? 'From the estimate: ' + c.items.filter(i => i.amt).map(i => `${i.desc} ${money(i.amt)}`).join(', ') : '',
      delNote: () => used ? 'Its contracts and payments stay, listed under No category.' : 'This cannot be undone.'
    });
  },
  con(id) {
    const p = P(), cur = p.contracts.find(x => x.id === id), pay = p.payments.some(x => x.contractId === id);
    const scopes = cid => { const c = p.budget.find(b => b.id === cid); return (c ? [c] : p.budget).flatMap(b => (b.items || []).map(i => i.desc)); };
    entry('contracts', id, {
      what: 'bid or contract', base: { changes: [] }, v: { status: 'Bid requested', date: M.today() },
      fields: [{ k: 'vendorId', l: 'Vendor', t: 'vendor', none: 'Choose a vendor', req: 1 }, { k: 'catId', l: 'Budget category', t: 'sel', full: 1, opts: catOpts(p) }, { k: 'scope', l: 'Scope of work', full: 1, list: scopes(cur && cur.catId), ph: 'Use the same wording to compare bids' },
        { k: 'amt', l: 'Price ($)', t: 'num' }, { k: 'status', l: 'Status', t: 'sel', opts: CSTATUS }, { k: 'date', l: 'Date', t: 'date' }, { k: 'note', l: 'Notes', t: 'area' }],
      onChange(k, val) { if (k === 'catId') $('#ff-scope-l').innerHTML = scopes(val).map(x => `<option value="${esc(x)}">`).join(''); },
      check: v => M.isAwarded(v) && v.amt === '' ? 'Enter the contract price before awarding it.' : '',
      delNote: () => pay ? 'Its payments stay on the project.' : 'This cannot be undone.',
      // Payments keep the category they were counted in.
      onDel: (q, cid) => { for (const x of q.payments) if (x.contractId === cid) { x.catId = cur.catId; x.contractId = ''; } },
      then: async (k, old) => { if (k.status === 'Awarded' && (!old || old.status !== 'Awarded')) awardNote(k); }
    });
  },
  chg(id, xid) {
    const pid = view.id, k = P().contracts.find(x => x.id === id), cur = (k.changes || []).find(x => x.id === xid);
    const put = fn => { const p = Store.col('projects')[pid], c = p && p.contracts.find(x => x.id === id); if (c) { c.changes = c.changes || []; fn(c); save(p); } };
    form({
      title: cur ? 'Edit change order' : 'Add change order', note: `${vname(k.vendorId)}: ${k.scope || 'contract'}, now ${money(M.contractTotal(k))}. Use a negative amount for a credit.`, v: cur || { date: M.today() },
      fields: [{ k: 'desc', l: 'What changed', full: 1, req: 1 }, { k: 'amt', l: 'Amount ($)', t: 'num', req: 1 }, { k: 'date', l: 'Date', t: 'date' }],
      save: v => put(c => { const x = c.changes.find(y => y.id === xid); if (x) Object.assign(x, v); else c.changes.push({ id: M.uid('x'), ...v }); }),
      del: cur ? async () => { if (!await ask('Delete this change order?', 'This cannot be undone.', 'Delete')) return false; put(c => { c.changes = c.changes.filter(y => y.id !== xid); }); } : null
    });
  },
  pay(id, conId) {
    const p = P(), k = p.contracts.find(x => x.id === conId);
    const cons = p.contracts.filter(M.isAwarded).map(c => [c.id, `${vname(c.vendorId)}: ${c.scope || 'contract'}`]);
    const cur = p.payments.find(x => x.id === id);
    if (cur && cur.contractId && !cons.some(c => c[0] === cur.contractId)) { const c = p.contracts.find(x => x.id === cur.contractId); if (c) cons.push([c.id, `${vname(c.vendorId)}: ${c.scope || 'contract'} (${c.status})`]); }
    entry('payments', id, {
      what: 'payment', v: { date: M.today(), contractId: conId || '', vendorId: k ? k.vendorId : '', catId: k ? k.catId : '', method: 'Check' },
      fields: [{ k: 'contractId', l: 'For contract', t: 'sel', full: 1, opts: [['', 'Not on a contract'], ...cons] }, { k: 'vendorId', l: 'Paid to', t: 'vendor', none: 'Not a vendor (permits, fees)' }, { k: 'catId', l: 'Budget category', t: 'sel', full: 1, opts: catOpts(p) },
        { k: 'amt', l: 'Amount ($)', t: 'num', req: 1 }, { k: 'date', l: 'Date paid', t: 'date', req: 1 }, { k: 'method', l: 'Method', t: 'sel', opts: METHODS }, { k: 'ref', l: 'Check or reference no.' }, { k: 'desc', l: 'What it was for', full: 1 }, { k: 'waiver', l: 'Lien waiver received', t: 'chk' }],
      onChange(key, val) { const c = key === 'contractId' && p.contracts.find(x => x.id === val); if (c) { $('#ff-vendorId').value = c.vendorId; $('#ff-vendorId-new').hidden = true; $('#ff-catId').value = c.catId || ''; } },
      check: v => { const c = p.contracts.find(x => x.id === v.contractId); return c && c.vendorId !== v.vendorId ? 'Paid to does not match the contract. Pick the same vendor, or choose Not on a contract.' : ''; },
      after: (x, old, q) => { const c = q.contracts.find(y => y.id === x.contractId); if (c) x.catId = c.catId || ''; }
    });
  },
  draw(id) { entry('draws', id, { what: 'draw', fields: [{ k: 'name', l: 'Draw', full: 1, req: 1 }, { k: 'amt', l: 'Amount ($)', t: 'num' }, { k: 'requested', l: 'Requested on', t: 'date' }, { k: 'funded', l: 'Funded on', t: 'date' }, { k: 'got', l: 'Amount received ($), if different', t: 'num' }] }); },
  pun(id) { entry('punch', id, { what: 'item', v: {}, fields: [{ k: 'desc', l: 'What needs fixing', full: 1, req: 1 }, { k: 'where', l: 'Where', ph: 'Room or home' }, { k: 'due', l: 'Due', t: 'date' }, { k: 'vendorId', l: 'Assigned to', t: 'vendor', none: 'Nobody yet' }] }); },
  logx(id) { entry('log', id, { what: 'entry', base: { at: Date.now(), by: Store.email }, v: { date: M.today() }, fields: [{ k: 'date', l: 'Date', t: 'date', req: 1 }, { k: 'weather', l: 'Weather' }, { k: 'crew', l: 'Who was on site', full: 1 }, { k: 'text', l: 'What happened', t: 'area', req: 1 }] }); }
};
function awardNote(k) {
  const v = vendor(k.vendorId), f = v ? M.compliance(v) : [];
  toast(f.length ? `Awarded. Check ${v.company}'s paperwork: ${f.map(x => x.text).join(', ')}.` : 'Awarded. It now counts against the budget.');
}

function vendorForm(id) {
  const cur = id && vendor(id);
  form({
    title: cur ? 'Edit vendor' : 'Add vendor', note: 'Record that a W-9 is on file, but keep tax ID and bank numbers out of the app.',
    v: cur || { kind: 'Subcontractor', status: 'Active' },
    fields: [{ k: 'company', l: 'Company', full: 1, req: 1 }, { k: 'kind', l: 'Type', t: 'sel', opts: M.KINDS }, { k: 'trade', l: 'Trade', list: M.TRADES }, { k: 'contact', l: 'Contact name' }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'email', l: 'Email', t: 'email', full: 1 }, { k: 'address', l: 'Address', full: 1 },
      { k: 'status', l: 'Status', t: 'sel', opts: M.VSTATUS }, { k: 'rating', l: 'Rating', t: 'sel', opts: [['', 'Not rated'], ...[5, 4, 3, 2, 1].map(x => [x, `${x} of 5`])] },
      { k: 'glExp', l: 'Liability insurance expires', t: 'date' }, { k: 'wcExp', l: "Workers' comp expires", t: 'date' }, { k: 'wcExempt', l: "Exempt from workers' comp", t: 'chk' }, { k: 'lic', l: 'License number' }, { k: 'licExp', l: 'License expires', t: 'date' }, { k: 'w9', l: 'W-9 on file', t: 'chk' }, { k: 'terms', l: 'Payment terms', full: 1, ph: 'For example, net 15' }, { k: 'notes', l: 'Notes', t: 'area' }],
    check: v => vendors().some(x => x.id !== id && x.company.toLowerCase() === v.company.toLowerCase()) ? 'You already have a vendor with that name.' : '',
    save(v) { const x = (id && vendor(id)) || { id: M.uid('v'), created: Date.now() }; Object.assign(x, v); saveV(x); if (!cur) { location.hash = 'v-' + x.id; return false; } },
    del: cur ? async () => {
      const s = M.vendorStats(id, projects(), 0);
      if (s.contracts.length || s.payments.length || s.tasks.length || s.punch.length) { await ask('This vendor is used on a project', 'Deleting it would leave its contracts, payments or tasks without a name. Set its status to Do not use instead.', 'OK'); return false; }
      if (!await ask(`Delete ${cur.company}?`, 'This removes the vendor from every device. This cannot be undone.', 'Delete')) return false;
      Store.removeDoc('vendors', id); location.hash = 'vendors';
    } : null
  });
}

/* ---------- events ---------- */
app.addEventListener('input', ev => { if (ev.target.id === 'vq') { vf.q = ev.target.value; $('#vlist').innerHTML = vendorRows(); } });
app.addEventListener('change', async ev => {
  const t = ev.target, p = P();
  if (t.id === 'vt') { vf.trade = t.value; $('#vlist').innerHTML = vendorRows(); }
  else if (t.id === 'va') { vf.attn = t.checked; $('#vlist').innerHTML = vendorRows(); }
  else if (t.id === 'vimp' && t.files[0]) importVendors(t);
  else if (!p) return;
  else if (t.matches('[data-pstatus]')) { p.status = t.value; save(p); t.blur(); }
  else if (t.dataset.tdone) { const x = p.tasks.find(y => y.id === t.dataset.tdone); x.status = t.checked ? 'done' : 'todo'; save(p); render(); }
  else if (t.dataset.pdone) { const x = p.punch.find(y => y.id === t.dataset.pdone); x.done = t.checked ? M.today() : ''; save(p); render(); }
});
app.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id, p = P();
  if (a === 'newp') return newProject();
  if (a === 'vend') return vendorForm(id);
  if (a === 'openv') { location.hash = 'v-' + id; return; }
  if (a === 'csvv') return saveFile('step-one-vendors.csv', M.vendorsToCsv(vendors()));
  if (a === 'csvyr') {
    const y = $('#yr').value, rows = vendors().map(v => [v.company, v.kind, v.contact, v.email, v.address, v.w9 ? 'Yes' : 'No', M.vendorStats(v.id, projects(), y).paidYear.toFixed(2)]).filter(r => +r[6]);
    return saveFile(`step-one-vendor-payments-${y}.csv`, M.csv([['Company', 'Type', 'Contact', 'Email', 'Address', 'W-9 on file', `Paid in ${y}`], ...rows]));
  }
  if (!p) return;
  if (a === 'chg') return forms.chg(id, b.dataset.x);
  if (a === 'pay') return forms.pay(id, b.dataset.con);
  if (forms[a]) return forms[a](id);
  if (a === 'editp') return editProject(p);
  if (a === 'award') {
    const k = p.contracts.find(x => x.id === id), rest = p.contracts.filter(x => x.id !== id && scopeKey(x) === scopeKey(k) && /^Bid/.test(x.status));
    if (rest.length && k.scope && !await ask(`Award to ${vname(k.vendorId)}?`, `The other ${pl(rest.length, 'bid')} for “${k.scope}” will be marked declined.`, 'Award')) return;
    const q = P(), kk = q && q.contracts.find(x => x.id === id); if (!kk) return;
    kk.status = 'Awarded';
    if (k.scope) for (const x of q.contracts) if (rest.some(r => r.id === x.id)) x.status = 'Declined';
    save(q); render(); return awardNote(kk);
  }
  if (a === 'pullest') {
    const e = Store.ests[p.estId]; if (!e) return;
    if (!await ask('Update the budget from the estimate?', 'Category budgets and draws that have not been requested change to match the estimate. Contracts, payments, the schedule and categories you added stay as they are.', 'Update')) return;
    const q = P(); if (!q) return; M.refreshFromEstimate(q, e); save(q); render(); return toast('Budget updated from the estimate.');
  }
  if (a === 'delp') {
    if (!await ask(`Delete “${p.name}”?`, 'Its schedule, contracts, payments and log are removed from every device. Vendors and the estimate stay. This cannot be undone.', 'Delete')) return;
    Store.removeDoc('projects', p.id); location.hash = 'projects'; return toast('Project deleted.');
  }
  const c = M.calc(p);
  if (a === 'csvb') return saveFile(`${slug(p.name)}-budget.csv`, M.csv([['Category', 'Budget', 'Under contract', 'Paid', 'Expected cost', 'Left'], ...c.rows.map(r => [r.name, r.budget, r.committed, r.paid, r.forecast, r.budget - r.forecast]), ['Total', c.budget, c.committed, c.paid, c.forecast, c.left]].map(r => r.map(v => typeof v === 'number' ? v.toFixed(2) : v))));
  if (a === 'csvpay') return saveFile(`${slug(p.name)}-payments.csv`, M.csv([['Date', 'Paid to', 'For', 'Category', 'Amount', 'Method', 'Reference', 'Lien waiver'], ...p.payments.slice().sort((x, y) => (x.date || '').localeCompare(y.date || '')).map(x => [x.date, vname(x.vendorId), x.desc, (p.budget.find(k => k.id === c.catOf(x)) || {}).name || '', n(x.amt).toFixed(2), x.method, x.ref, x.waiver ? 'Yes' : 'No'])]));
  if (a === 'copyp') {
    const L = [`${p.name}: ${p.status}`, p.address, `${c.done} of ${c.tasks} tasks done${c.late.length ? `, ${c.late.length} late` : ''}. Scheduled finish ${day(c.finish, 1) || 'not set'}.`,
      `Budget ${money(c.budget)}, ${money(c.committed)} under contract, ${money(c.paid)} paid. Expected cost ${money(c.forecast)} (${money(Math.abs(c.left))} ${c.left < -0.5 ? 'over' : 'left'}).`, `Draws funded: ${money(c.funded)} of ${money(c.drawTotal)}.`,
      c.next.length ? `Coming up: ${c.next.slice(0, 4).map(t => `${t.name} (${span(t)})`).join(', ')}.` : ''].filter(Boolean).join('\n');
    try { await navigator.clipboard.writeText(L); toast('Summary copied.'); } catch (e) { toast('Copy was blocked by the browser.'); }
  }
});
function editProject(p) {
  const pid = p.id;
  form({
    title: 'Project details', v: p, fields: [{ k: 'name', l: 'Project name', full: 1, req: 1 }, { k: 'address', l: 'Address', full: 1 }, { k: 'start', l: 'Start date', t: 'date' }, { k: 'homes', l: 'Number of homes', t: 'num' }, { k: 'notes', l: 'Notes', t: 'area' }],
    async save(v) {
      const q = Store.col('projects')[pid]; if (!q) return;
      const d = q.start && v.start ? M.diff(q.start, v.start) : 0;
      Object.assign(q, v, { homes: Math.max(1, Math.round(n(v.homes)) || 1) }); save(q); render();
      const open = q.tasks.filter(t => t.status !== 'done' && t.start);
      if (d && open.length && await ask('Move the schedule too?', `The start date moved ${pl(Math.abs(d), 'day')} ${d > 0 ? 'later' : 'earlier'}. ${pl(open.length, 'unfinished task')} can move by the same amount.`, 'Move tasks')) {
        const r = Store.col('projects')[pid]; if (!r) return;
        M.shift(r.tasks.filter(t => t.status !== 'done' && t.start), d); save(r); toast('Schedule updated.');
      }
    }
  });
}
async function importVendors(t) {
  const list = M.vendorsFromCsv(await t.files[0].text()); t.value = '';
  if (!list) return toast('That file needs a Company column in its first row.');
  const have = new Set(vendors().map(v => v.company.toLowerCase())); let add = 0;
  for (const v of list) { const k = v.company.toLowerCase(); if (have.has(k)) continue; have.add(k); saveV({ id: M.uid('v'), created: Date.now(), ...v }); add++; }
  render(); toast(`Imported ${pl(add, 'vendor')}.${list.length - add ? ` Skipped ${list.length - add} you already have.` : ''}`);
}

/* ---------- dialog, toast, files ---------- */
function ask(title, body, yes) {
  const d = $('#dlg');
  $('#dlgT').textContent = title; $('#dlgB').textContent = body; $('#dlgYes').textContent = yes;
  return new Promise(res => {
    const done = v => { d.close(); $('#dlgYes').onclick = $('#dlgNo').onclick = d.oncancel = null; res(v); };
    $('#dlgYes').onclick = () => done(true); $('#dlgNo').onclick = () => done(false); d.oncancel = ev => { ev.preventDefault(); done(false); };
    d.showModal();
  });
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), Math.max(2600, m.length * 55)); }
function saveFile(name, data) {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + data], { type: 'text/csv' })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000); toast('Saved to your downloads.');
}
const land = window.LandScreens({ $, app, esc, money, day, pill, pl, form, ask, toast, saveFile, render, gone });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
}
