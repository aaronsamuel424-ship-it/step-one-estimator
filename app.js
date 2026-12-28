/* Step One Estimator: UI, storage and export. Depends on calc.js (window.Est). */
{
const E = window.Est, n = E.n;
const app = document.getElementById('app');
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
const money2 = v => (v < 0 ? '−$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = v => (v * 100).toFixed(1) + '%';
const num = v => (+v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const clone = o => JSON.parse(JSON.stringify(o));
const TYPES = { flip: 'Fix and flip', dev: 'New build' };
const STATUSES = ['Draft', 'Bidding', 'Under contract', 'In progress', 'Sold', 'Passed'];

const ests = Store.ests, tpl = Store.tpl;
let cur = null, loaded = false;
let filter = { q: '', t: '' };

/* ---------- storage ---------- */
function setSync(t) {
  const el = $('#sync'); el.textContent = t;
  const bad = /failed/i.test(t); el.classList.toggle('bad', bad);
  el.title = bad && Store.lastError ? 'Tap for details' : '';
}
$('#sync').addEventListener('click', () => { if (/failed/i.test($('#sync').textContent) && Store.lastError) ask('Sync problem', Store.lastError, 'Try again').then(y => y && Store.sync()); });
function persist(id) { if (ests[id]) Store.put(ests[id]); else Store.remove(id); }

async function boot() {
  await Store.init({
    onStatus: setSync,
    onData() {
      if (Store.needsLogin()) return;
      if (cur) {
        const fresh = ests[cur.id];
        if (!fresh) { cur = null; return go(); }
        if (fresh !== cur && (fresh.updated || 0) > (cur.updated || 0) && !app.contains(document.activeElement)) { cur = fresh; E.ensureDraws(cur); renderEditor(); }
        return;
      }
      route();
    },
    onAuth() { cur = null; route(); }
  });
  loaded = true;
  route();
}

/* ---------- sign in ---------- */
function renderLogin() {
  const rec = Store.recovering;
  $('#acct').hidden = true;
  app.innerHTML = `<section class="login card">
    <img src="logo-pdf.jpg" alt="Step One Development Group" class="loginlogo">
    <h1>${rec ? 'Choose a new password' : 'Sign in to your estimates'}</h1>
    <form id="lf" novalidate>
      ${rec ? '' : '<label>Email<input id="le" type="email" autocomplete="username" required></label>'}
      <label>${rec ? 'New password' : 'Password'}<input id="lp" type="password" autocomplete="${rec ? 'new-password' : 'current-password'}" required minlength="6"></label>
      <p id="lerr" class="lerr" role="alert"></p>
      <button class="pri" type="submit">${rec ? 'Save password' : 'Sign in'}</button>
      ${rec ? '' : '<button type="button" class="ghost" id="lforgot">Forgot password?</button>'}
    </form>
  </section>`;
  const err = t => { $('#lerr').textContent = t || ''; };
  $('#lf').addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = ev.target.querySelector('.pri'); btn.disabled = true; err('');
    const pw = $('#lp').value;
    const m = rec ? await Store.setPassword(pw) : await Store.signIn($('#le').value.trim(), pw);
    btn.disabled = false;
    if (m) return err(m);
    if (rec) { toast('Password saved.'); history.replaceState(null, '', location.pathname + '#list'); route(); }
  });
  const f = $('#lforgot');
  if (f) f.onclick = async () => {
    const em = $('#le').value.trim();
    if (!em) return err('Type your email first, then tap Forgot password.');
    const m = await Store.resetPassword(em);
    err(m || 'Check your email for a link to choose a new password.');
  };
}

/* ---------- routing ---------- */
function route() {
  if (!loaded) return;
  if (Store.needsLogin() || Store.recovering) { cur = null; return renderLogin(); }
  const a = $('#acct');
  if (Store.cloud) { a.hidden = false; a.title = 'Signed in as ' + Store.email; }
  const h = location.hash.slice(1);
  if (h.startsWith('e-')) {
    const id = h.slice(2);
    const e = ests[id];
    if (e) { if (!cur || cur.id !== id) { if (E.ensureDraws(e)) persist(id); cur = e; renderEditor(); } return; }
  }
  cur = null;
  renderList();
}
addEventListener('hashchange', route);
const go = id => { location.hash = id ? 'e-' + id : 'list'; };

/* ---------- create ---------- */
function blank(type) {
  const base = type === 'dev' ? E.devTemplate() : E.flipTemplate();
  const t = tpl[type];
  if (t && t.sections) { base.sections = E.reid(t.sections); if (t.fin) base.fin = { ...base.fin, ...t.fin }; if (t.draws) base.draws = t.draws.slice(); }
  const now = Date.now();
  const e = {
    id: E.uid('e'), type, name: type === 'dev' ? 'New single-family build' : 'New fix and flip',
    address: '', status: 'Draft', notes: '', created: now, updated: now, ...base
  };
  E.ensureDraws(e);
  return e;
}
function create(type) { const e = blank(type); ests[e.id] = e; persist(e.id); cur = null; go(e.id); }

/* ---------- list view ---------- */
function renderList() {
  const qf = document.activeElement && document.activeElement.id === 'q';
  const all = Object.values(ests).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const q = filter.q.toLowerCase();
  const rows = all.filter(e => (!filter.t || e.type === filter.t) && (!q || (e.name + ' ' + e.address + ' ' + e.status).toLowerCase().includes(q)));
  app.innerHTML = `
  <section class="hero">
    <div><h1>Construction estimates</h1>
    <p>Price a rehab or a new single-family build line by line, then see cost per square foot, loan costs, profit and your maximum offer as you type. Estimates save automatically${Store.cloud ? ' and sync to every device you sign in on' : ' on this device'}.</p></div>
    <div class="new">
      <button class="newbtn" data-a="new" data-t="flip"><b>New fix and flip</b><span>Purchase, rehab scope, hard money, ARV</span></button>
      <button class="newbtn" data-a="new" data-t="dev"><b>New build</b><span>Land, site work, vertical build, 75% ABV loan</span></button>
    </div>
  </section>
  ${all.length ? `<div class="tools">
    <input id="q" type="search" placeholder="Search by name, address or status" value="${esc(filter.q)}" aria-label="Search estimates">
    <select id="tf" aria-label="Filter by type"><option value="">All types</option><option value="flip"${filter.t === 'flip' ? ' selected' : ''}>Fix and flip</option><option value="dev"${filter.t === 'dev' ? ' selected' : ''}>New build</option></select>
  </div>` : ''}
  <div class="list">${rows.map(rowHtml).join('') || (all.length ? '<div class="empty">No estimates match.</div>' : `<div class="empty">${loaded ? 'No estimates yet. Start one above; each comes filled with starting line items you can price over.' : 'Loading your estimates…'}</div>`)}</div>
  <div class="foot">
    <span>New estimates start from ${tpl.flip || tpl.dev ? 'your saved defaults where you set them' : 'built-in starting figures. Replace them with your bids and save your own defaults from any estimate'}.</span>
    ${tpl.flip || tpl.dev ? '<button class="ghost" data-a="resettpl">Go back to built-in starting figures</button>' : ''}
  </div>
  <div class="foot">
    <button data-a="backup">Back up everything</button>
    <label class="filebtn">Restore from backup<input id="rf" type="file" accept=".json,application/json"></label>
    ${Store.cloud ? '' : '<span>Sync is not set up, so estimates are saved only in this browser. Back up regularly.</span>'}
  </div>`;
  if (qf) { const q = $('#q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
}
function rowHtml(e) {
  let r; try { r = E.calc(e); } catch (x) { r = null; }
  const d = new Date(e.updated || Date.now());
  return `<button class="row" data-a="open" data-id="${esc(e.id)}">
    <div><div class="nm"><span class="tag">${esc(TYPES[e.type] || '')}</span>${esc(e.name || 'Untitled')}</div>
      <div class="ad">${esc(e.address || 'No address')} · ${esc(e.status || 'Draft')} · ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div></div>
    <div><span class="k">${e.type === 'dev' ? 'Build cost' : 'Rehab cost'}</span><span class="v">${r ? money(r.hard) : '–'}</span></div>
    <div><span class="k">${e.type === 'dev' ? 'Sales' : 'ARV'}</span><span class="v">${r ? money(r.sale) : '–'}</span></div>
    <div><span class="k">Profit</span><span class="v">${r ? money(r.profit) : '–'}</span></div>
    <div><span class="k">Margin</span><span class="v">${r ? pct(r.margin) : '–'}</span></div>
  </button>`;
}

/* ---------- editor ---------- */
const fld = (label, path, o = {}) => {
  const v = path.split('.').reduce((a, k) => a == null ? a : a[k], cur);
  const cls = o.w2 ? ' class="w2"' : (o.full ? ' class="full"' : '');
  if (o.opts) return `<label${cls}>${label}<select data-f="${path}"${o.re ? ' data-re="1"' : ''}>${o.opts.map(([k, t]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  if (o.area) return `<label${cls}>${label}<textarea id="f-${path}" data-f="${path}">${esc(v)}</textarea></label>`;
  const type = o.text ? 'text' : 'number';
  return `<label${cls}>${label}<input id="f-${path}" type="${type}" ${type === 'number' ? 'inputmode="decimal" step="any"' : ''} data-f="${path}" value="${esc(v)}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}></label>`;
};

// Opens the project already started from this estimate, or starts one.
function projectBtn(e) {
  const p = Object.values(Store.col('projects') || {}).find(x => x.estId === e.id);
  return p ? `<a class="btn" href="projects.html#p-${esc(p.id)}">Open project</a>` : `<a class="btn" href="projects.html#new-est-${esc(e.id)}">Start project</a>`;
}

function renderEditor() {
  const e = cur, dev = e.type === 'dev', F = e.fin;
  app.innerHTML = `
  <div class="top">
    <button class="icon ghost" data-a="back" aria-label="Back to all estimates" title="All estimates">←</button>
    <input class="nameinp" id="f-name" data-f="name" value="${esc(e.name)}" aria-label="Estimate name">
    <span class="tag">${TYPES[e.type]}</span>
    <select data-f="status" aria-label="Status">${STATUSES.map(s => `<option${s === e.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
  </div>
  <div class="ed">
    <div>
      <section class="card"><h2>Property</h2>
        <div class="grid">
          ${fld('Address', 'address', { text: true, w2: true, ph: 'Street, city, state' })}
          ${dev ? fld('House plan', 'plan', { text: true, w2: true }) : ''}
          ${fld('Living area (sq ft)', 'sf')}
          ${fld('Garage (sq ft)', 'garageSf')}
          ${fld('Beds', 'beds')}
          ${fld('Baths', 'baths')}
          ${dev ? fld('Number of homes', 'homes') : ''}
          ${fld('Notes', 'notes', { area: true, full: true })}
        </div>
      </section>

      <section class="card"><h2>${dev ? 'Construction costs' : 'Rehab scope'} <small id="hardHdr"></small></h2>
        <div id="secs"></div>
        <div class="acts"><button data-a="addsec">Add category</button></div>
        <div class="cont">
          ${fld('Contingency (%)', 'fin.contPct')}
          <p class="hint" style="flex:1 1 220px">Lines priced "× living sf" take their quantity from the living area above${dev ? '; lines in a shared category are split across all homes' : ''}.</p>
        </div>
      </section>

      <section class="card" id="drawcard"><h2>Draw schedule <small id="drawHdr"></small></h2>
        <p class="hint" style="margin:0 0 12px">Set each line's draw in the Draw column above. Rename draws here. Contingency is spread across draws in proportion to their cost.</p>
        <div id="draws"></div>
        <div class="acts" style="margin-top:10px"><button data-a="adddraw">Add draw</button><button class="ghost" data-a="deldraw">Remove last draw</button></div>
        <div class="export">
          <div><b>Send to your lender</b><span>Itemized scope and cost with the draw schedule${dev ? ', per home' : ''}. No profit figures are included.</span></div>
          <div class="acts"><button class="pri" data-a="lpdf">Lender budget (PDF)</button><button class="pri" data-a="lxlsx">Lender budget (Excel)</button></div>
        </div>
      </section>

      <section class="card"><h2>Deal and financing</h2>
        <fieldset><legend>${dev ? 'Land and sale' : 'Purchase and resale'}</legend><div class="grid">
          ${fld(dev ? 'Land price, all lots ($)' : 'Purchase price ($)', 'fin.price')}
          ${fld('Buying closing costs (%)', 'fin.closePct')}
          ${fld(dev ? 'Sale price per home ($)' : 'After-repair value ($)', 'fin.sale')}
          ${fld('Selling costs (%)', 'fin.sellPct')}
          ${fld(dev ? 'Build time (months)' : 'Rehab time (months)', 'fin.buildMo')}
          ${fld('Time to sell (months)', 'fin.holdMo')}
          ${fld(dev ? 'Holding cost per home per month ($)' : 'Holding cost per month ($)', 'fin.holdCost')}
          ${fld('Target margin (%)', 'fin.targetMargin')}
          ${dev ? fld('Target build cost ($/sq ft)', 'fin.targetPsf') : ''}
        </div></fieldset>
        <fieldset><legend>${dev ? 'Construction loan' : 'Rehab loan'}</legend><div class="grid">
          ${fld('Loan sized on', 'fin.loanBasis', { w2: true, re: true, opts: [['arv', dev ? '% of after-build value' : '% of after-repair value'], ['cost', dev ? '% of land + % of build cost' : '% of purchase + % of rehab']] })}
          ${F.loanBasis === 'cost' ? fld(dev ? '% of land' : '% of purchase', 'fin.loanPurchPct') + fld(dev ? '% of build cost' : '% of rehab', 'fin.loanRehabPct') : fld('Loan-to-value (%)', 'fin.loanArvPct')}
          ${fld('Interest rate (%)', 'fin.rate')}
          ${fld('Points (%)', 'fin.points')}
          ${fld('Average drawn (%)', 'fin.drawPct')}
        </div><p class="hint">Average drawn: 100% means interest on the full loan for the whole term. ${F.loanBasis === 'cost' ? 'The purchase portion always counts as fully drawn.' : ''}</p></fieldset>
        <fieldset><legend>${dev ? 'Land loan (private lender)' : 'Purchase gap loan (private lender)'}</legend><div class="grid">
          ${fld('% of purchase + closing', 'fin.gapPct')}
          ${fld('Interest rate (%)', 'fin.gapRate')}
          ${fld('Points (%)', 'fin.gapPoints')}
          ${fld('Term (months)', 'fin.gapMo')}
        </div></fieldset>
      </section>

      <div class="acts">
        ${dev ? `<a class="btn pri" href="deals.html#new-est-${esc(cur.id)}">Analyze in Deal Desk</a>` : ''}
        ${projectBtn(cur)}
        <button data-a="lpdf">Lender budget (PDF)</button>
        <button data-a="lxlsx">Lender budget (Excel)</button>
        <button data-a="csv">Export CSV</button>
        <button data-a="copy">Copy summary</button>
        <button data-a="dup">Duplicate</button>
        <button data-a="savetpl">Use as default for new ${dev ? 'builds' : 'flips'}</button>
        <button class="danger" data-a="del">Delete</button>
      </div>
    </div>
    <aside id="sum" aria-live="polite"></aside>
  </div>`;
  renderDraws();
  renderSecs();
}

function renderDraws() {
  $('#draws').innerHTML = cur.draws.map((d, i) => `<div class="drow">
    <input id="dn-${i}" data-dn="${i}" value="${esc(d)}" aria-label="Draw ${i + 1} name">
    <div class="track"><div class="fill" data-dw="${i}"></div></div>
    <span class="amt" data-da="${i}"></span><span class="pc" data-dp="${i}"></span>
  </div>`).join('');
}

function renderSecs() {
  const e = cur, dev = e.type === 'dev';
  const unitOpts = u => E.UNITS.map(([k, t]) => `<option value="${k}"${k === u ? ' selected' : ''}>${t}</option>`).join('');
  $('#secs').innerHTML = e.sections.map((s, si) => `
    <div class="sec">
      <div class="sech">
        <input class="sn" id="sn-${esc(s.id)}" data-sn="${si}" value="${esc(s.name)}" aria-label="Category name">
        ${dev ? `<label class="chk"><input type="checkbox" data-sx="${si}" data-p="shared"${s.shared ? ' checked' : ''}>Shared by all homes</label>
        <label class="chk"><input type="checkbox" data-sx="${si}" data-p="vert"${s.vert ? ' checked' : ''}>Counts as vertical build</label>` : ''}
        <span class="st" data-ss="${esc(s.id)}"></span>
        <button class="icon ghost" data-a="delsec" data-si="${si}" aria-label="Delete category ${esc(s.name)}" title="Delete category">×</button>
      </div>
      ${s.lines.length ? '<div class="lh"><span>Item</span><span>Qty</span><span>Unit</span><span>Unit cost</span><span>Total</span><span>Draw</span><span></span></div>' : ''}
      ${s.lines.map((l, li) => {
        const auto = l.unit === 'psf' || l.unit === 'pgsf';
        return `<div class="ln">
          <input class="d" id="ld-${esc(l.id)}" data-ln="${si}.${li}.desc" value="${esc(l.desc)}" placeholder="Item" aria-label="Item">
          <input class="q" id="lq-${esc(l.id)}" type="number" inputmode="decimal" step="any" data-ln="${si}.${li}.qty" data-lq="${esc(l.id)}" value="${esc(auto ? E.lineQty(l, e) : l.qty)}" ${auto ? 'disabled title="From the square footage above"' : ''} aria-label="Quantity">
          <select class="u" id="lu-${esc(l.id)}" data-ln="${si}.${li}.unit" data-re="1" aria-label="Unit">${unitOpts(l.unit)}</select>
          <input class="c" id="lc-${esc(l.id)}" type="number" inputmode="decimal" step="any" data-ln="${si}.${li}.cost" value="${esc(l.cost)}" aria-label="Unit cost in dollars">
          <span class="tot" data-lt="${esc(l.id)}"></span>
          <select class="dr" id="lw-${esc(l.id)}" data-ln="${si}.${li}.draw" aria-label="Draw">${e.draws.map((d, i) => `<option value="${i}"${i === l.draw ? ' selected' : ''} title="${esc(d)}">${esc(d.split(':')[0].slice(0, 18))}</option>`).join('')}</select>
          <button class="icon ghost x" data-a="delline" data-si="${si}" data-li="${li}" aria-label="Delete line" title="Delete line">×</button>
        </div>`;
      }).join('')}
      <div class="secf"><button class="ghost" data-a="addline" data-si="${si}">+ Add line</button></div>
    </div>`).join('');
  refresh();
}

function refresh() {
  const e = cur; if (!e) return;
  const r = E.calc(e), dev = e.type === 'dev', F = e.fin;
  for (const s of e.sections) for (const l of s.lines) {
    const t = app.querySelector(`[data-lt="${CSS.escape(l.id)}"]`); if (t) t.textContent = money(E.lineTotal(l, e));
    if (l.unit === 'psf' || l.unit === 'pgsf') { const q = app.querySelector(`[data-lq="${CSS.escape(l.id)}"]`); if (q) q.value = E.lineQty(l, e); }
  }
  for (const s of r.secs) { const t = app.querySelector(`[data-ss="${CSS.escape(s.id)}"]`); if (t) t.textContent = money(s.sub) + (dev && r.homes > 1 && !s.shared ? ' per home' : ''); }
  const ds = E.drawSchedule(e), dmx = Math.max(1, ...ds.rows.map(x => x.amt));
  ds.rows.forEach((d, i) => {
    const a = app.querySelector(`[data-da="${i}"]`); if (a) a.textContent = money(d.amt);
    const p = app.querySelector(`[data-dp="${i}"]`); if (p) p.textContent = pct(d.pct);
    const w = app.querySelector(`[data-dw="${i}"]`); if (w) w.style.width = (d.amt / dmx * 100) + '%';
  });
  const dh = $('#drawHdr'); if (dh) dh.textContent = `${money(ds.total)}${ds.homes > 1 ? ' per home' : ''} in ${ds.rows.filter(x => x.amt).length} draws`;
  const hh = $('#hardHdr');
  if (hh) hh.textContent = `${money(r.hard)} with contingency${r.homes > 1 ? ` · ${money(r.hardPerHome)} per home` : ''}${n(e.sf) ? ` · ${money2(r.psf)}/sq ft` : ''}`;

  const mo = E.maxOffer(e);
  const checks = [];
  if (dev) {
    const cap = r.salePer * 0.10;
    checks.push(['Land cost per home vs 10% cap', `${money(r.acqPerHome)} is ${pct(r.lotPct)} of the sale price; cap is ${money(cap)}`, r.lotPct <= 0.1001]);
    if (n(F.targetPsf)) checks.push(['Vertical build vs target, before contingency', `${money2(r.vertPsf)}/sq ft against ${money2(n(F.targetPsf))} target`, r.vertPsf <= n(F.targetPsf) + 0.01]);
    checks.push(['Loan minus vertical build', `${money(r.loan / r.homes - r.vertPerHome)} per home`, r.loan / r.homes >= r.vertPerHome]);
    if (mo != null) checks.push([`Most you can pay for land at ${num(n(F.targetMargin))}% margin`, `${money(mo)}${r.homes > 1 ? ` total, ${money(mo / r.homes)} per lot` : ''}`, r.price <= mo]);
  } else {
    const rule = r.sale * 0.7 - r.hard;
    checks.push(['70% rule max offer', `${money(rule)} (70% of ARV minus rehab)`, r.price <= rule]);
    if (mo != null) checks.push([`Max offer at ${num(n(F.targetMargin))}% margin`, money(mo), r.price <= mo]);
  }

  const sc = [1, 1.1, 1.2].map(f => [f, E.calc(e, f).profit]);
  const mx = Math.max(1, ...sc.map(x => Math.abs(x[1])));
  const per = r.homes > 1;
  const rows = [
    [dev ? 'Land' : 'Purchase', r.price], ['Buying closing costs', r.closing],
    [(dev ? 'Construction' : 'Rehab') + ` (incl. ${num(n(F.contPct))}% contingency)`, r.hard],
    ['Holding costs', r.holding], ['Loan interest', r.interest], ['Loan points', r.points],
    [dev ? 'Land loan interest and points' : 'Gap loan interest and points', r.gapInt + r.gapPts],
    ['Selling costs', r.selling]
  ].filter(x => Math.round(x[1]) !== 0);

  $('#sum').innerHTML = `
  <div class="sum">
    <div class="k">Projected profit${per ? `, ${r.homes} homes` : ''}</div>
    <div class="big${r.profit < 0 ? ' neg' : ''}">${money(r.profit)}</div>
    <div class="k">${pct(r.margin)} margin on ${money(r.sale)} in sales${per ? ` · ${money(r.profitPerHome)} per home` : ''}</div>
    <div class="kpis">
      <div><span class="k">Total cost</span><b>${money(r.total)}</b></div>
      <div><span class="k">${dev ? 'Build' : 'Rehab'} cost per sq ft</span><b>${n(e.sf) ? money2(r.psf) : '–'}</b></div>
      <div><span class="k">${r.cash > 0 ? 'Cash you need' : 'Loan proceeds over cost'}</span><b>${money(Math.abs(r.cash))}</b></div>
      <div><span class="k">Return on your cash</span><b>${r.roi == null ? 'No cash in' : pct(r.roi)}</b></div>
    </div>
    <table><tbody>
      ${rows.map(([k, v]) => `<tr><td>${k}</td><td>${money(v)}</td></tr>`).join('')}
      <tr class="t"><td>Total cost</td><td>${money(r.total)}</td></tr>
      <tr><td>${dev ? 'Loan amount' : 'Rehab loan amount'}</td><td>${money(r.loan)}</td></tr>
      ${r.gap ? `<tr><td>${dev ? 'Land loan amount' : 'Gap loan amount'}</td><td>${money(r.gap)}</td></tr>` : ''}
    </tbody></table>
    <div class="checks">${checks.map(([k, v, ok]) => `<div class="ck"><b>${esc(k)}</b><span class="${ok ? 'ok' : 'no'}">${ok ? '✓' : '✕'}</span> ${esc(v)}</div>`).join('')}</div>
  </div>
  <div class="card"><h2 style="font-size:18px">If ${dev ? 'build' : 'rehab'} costs run over</h2>
    <div class="bars">${sc.map(([f, p]) => `<div class="bar2"><span>${f === 1 ? 'As estimated' : '+' + Math.round((f - 1) * 100) + '% costs'}</span><div class="track"><div class="fill${p < 0 ? ' neg' : ''}" style="width:${Math.abs(p) / mx * 100}%"></div></div><span>${money(p)}</span></div>`).join('')}</div>
    <p class="hint">Profit after financing and selling costs.</p>
  </div>`;
}

/* ---------- events ---------- */
function val(t) {
  if (t.type === 'checkbox') return t.checked;
  if (t.type === 'number') return t.value === '' ? '' : parseFloat(t.value);
  return t.value;
}
function setPath(o, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k] = a[k] || {}, o)[last] = v; }
function changed() { cur.updated = Date.now(); ests[cur.id] = cur; persist(cur.id); refresh(); }

app.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'q') { filter.q = t.value; const l = app.querySelector('.list'); const all = Object.values(ests).sort((a, b) => (b.updated || 0) - (a.updated || 0)); renderListRows(l, all); return; }
  if (!cur) return;
  if (t.dataset.f) { setPath(cur, t.dataset.f, val(t)); if (t.dataset.re && t.tagName === 'SELECT') { changed(); renderEditor(); return; } changed(); return; }
  if (t.dataset.ln) {
    const [si, li, p] = t.dataset.ln.split('.');
    cur.sections[si].lines[li][p] = p === 'draw' ? parseInt(t.value, 10) : val(t);
    changed();
    if (p === 'unit') renderSecs();
    return;
  }
  if (t.dataset.dn) { cur.draws[+t.dataset.dn] = t.value; changed(); renderSecs(); return; }
  if (t.dataset.sn) { cur.sections[t.dataset.sn].name = t.value; changed(); return; }
  if (t.dataset.sx) { cur.sections[t.dataset.sx][t.dataset.p] = t.checked; changed(); return; }
});
app.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'tf') { filter.t = t.value; renderList(); }
});
function renderListRows(l, all) {
  const q = filter.q.toLowerCase();
  const rows = all.filter(e => (!filter.t || e.type === filter.t) && (!q || (e.name + ' ' + e.address + ' ' + e.status).toLowerCase().includes(q)));
  l.innerHTML = rows.map(rowHtml).join('') || '<div class="empty">No estimates match.</div>';
}

app.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'new') return create(b.dataset.t);
  if (a === 'open') return go(b.dataset.id);
  if (a === 'resettpl') {
    if (!await ask('Go back to built-in starting figures?', 'New estimates will start from the built-in line items and loan terms. Your saved estimates do not change.', 'Reset')) return;
    Store.setTpl({}); renderList(); return toast('New estimates will use the built-in starting figures.');
  }
  if (a === 'backup') {
    const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    saveFile(`step-one-backup-${stamp}.json`, Store.backup());
    return toast('Backup saved to your downloads.');
  }
  if (!cur) return;
  const si = +b.dataset.si, li = +b.dataset.li;
  if (a === 'back') return go();
  if (a === 'addline') {
    const l = { id: E.uid('l'), desc: '', unit: 'ls', qty: 1, cost: '' };
    cur.sections[si].lines.push(l); changed(); renderSecs();
    const d = document.getElementById('ld-' + l.id); if (d) d.focus();
    return;
  }
  if (a === 'delline') { cur.sections[si].lines.splice(li, 1); changed(); return renderSecs(); }
  if (a === 'addsec') {
    const s = { id: E.uid('s'), name: 'New category', lines: [{ id: E.uid('l'), desc: '', unit: 'ls', qty: 1, cost: '' }], vert: false, shared: false };
    cur.sections.push(s); changed(); renderSecs();
    const d = document.getElementById('sn-' + s.id); if (d) { d.focus(); d.select(); }
    return;
  }
  if (a === 'delsec') {
    const s = cur.sections[si];
    if (s.lines.length && !await ask(`Delete “${s.name}”?`, `This removes the category and its ${s.lines.length} line${s.lines.length > 1 ? 's' : ''}.`, 'Delete')) return;
    cur.sections.splice(si, 1); changed(); return renderSecs();
  }
  if (a === 'dup') {
    const c = clone(cur); c.id = E.uid('e'); c.name = cur.name + ' (copy)'; c.sections = E.reid(c.sections);
    c.created = c.updated = Date.now(); ests[c.id] = c; persist(c.id); cur = null; go(c.id);
    return toast('Duplicated. You are now editing the copy.');
  }
  if (a === 'del') {
    if (!await ask(`Delete “${cur.name}”?`, 'This estimate will be removed from every device. This cannot be undone.', 'Delete')) return;
    const id = cur.id; delete ests[id]; cur = null; persist(id); go(); return toast('Estimate deleted.');
  }
  if (a === 'savetpl') {
    const kind = cur.type === 'dev' ? 'builds' : 'flips';
    if (!await ask(`Use this as the default for new ${kind}?`, 'New estimates of this type will start with these categories, line items, unit costs and loan terms. Purchase and sale prices are copied too.', 'Save default')) return;
    const f = clone(cur.fin);
    Store.setTpl({ ...clone(tpl), [cur.type]: { sections: clone(cur.sections), fin: f, draws: cur.draws.slice(), saved: Date.now() } });
    toast(`Saved. New ${kind} will start from this estimate.`);
    return;
  }
  if (a === 'adddraw') {
    cur.draws.push(`Draw ${cur.draws.filter(d => /^Draw \d/.test(d)).length + 1}: `); changed(); renderDraws(); renderSecs();
    const d = document.getElementById('dn-' + (cur.draws.length - 1)); if (d) { d.focus(); d.setSelectionRange(d.value.length, d.value.length); }
    return;
  }
  if (a === 'deldraw') {
    if (cur.draws.length < 2) return toast('An estimate needs at least one draw.');
    const lastI = cur.draws.length - 1, moved = cur.sections.reduce((k, s) => k + s.lines.filter(l => l.draw === lastI).length, 0);
    if (moved && !await ask(`Remove “${cur.draws[lastI]}”?`, `Its ${moved} line${moved > 1 ? 's' : ''} will move to “${cur.draws[lastI - 1]}”.`, 'Remove')) return;
    cur.draws.pop(); E.ensureDraws(cur); changed(); renderDraws(); renderSecs(); return;
  }
  if (a === 'lpdf' || a === 'lxlsx') return lenderExport(a === 'lpdf' ? 'pdf' : 'xlsx', b);
  if (a === 'copy') return copyText(summaryText(cur), 'Summary copied.');
  if (a === 'csv') return exportCsv(cur);
});

/* ---------- dialog and toast ---------- */
function ask(title, body, yes) {
  const d = $('#dlg');
  $('#dlgT').textContent = title; $('#dlgB').textContent = body; $('#dlgYes').textContent = yes;
  return new Promise(res => {
    const done = v => { d.close(); $('#dlgYes').onclick = $('#dlgNo').onclick = null; d.oncancel = null; res(v); };
    $('#dlgYes').onclick = () => done(true); $('#dlgNo').onclick = () => done(false); d.oncancel = () => done(false);
    try { d.showModal(); } catch (e) { res(true); }
  });
}
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }
async function copyText(s, msg) {
  try { await navigator.clipboard.writeText(s); toast(msg); } catch (e) { toast('Copy was blocked by the browser.'); }
}

/* ---------- export ---------- */
function summaryText(e) {
  const r = E.calc(e), dev = e.type === 'dev';
  const L = [`${e.name} (${TYPES[e.type]})`, e.address, `${num(n(e.sf))} sq ft living${n(e.garageSf) ? `, ${num(n(e.garageSf))} sq ft garage` : ''}${dev && r.homes > 1 ? `, ${r.homes} homes` : ''}`, ''];
  for (const s of r.secs) L.push(`${s.name}: ${money(s.project)}`);
  L.push(`Contingency (${num(n(e.fin.contPct))}%): ${money(r.cont)}`, `${dev ? 'Construction' : 'Rehab'} total: ${money(r.hard)} (${money2(r.psf)}/sq ft)`, '');
  L.push(`${dev ? 'Land' : 'Purchase'}: ${money(r.price)}`, `Financing costs: ${money(r.finance)}`, `Holding: ${money(r.holding)}`, `Selling: ${money(r.selling)}`, `Total cost: ${money(r.total)}`);
  L.push(`${dev ? 'Sales' : 'ARV'}: ${money(r.sale)}`, `Profit: ${money(r.profit)} (${pct(r.margin)})`, r.cash > 0 ? `Cash needed: ${money(r.cash)}` : `Loan proceeds over cost: ${money(-r.cash)}`);
  return L.filter((x, i) => x !== '' || i > 2).join('\n');
}
function csvOf(e) {
  const r = E.calc(e), q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const out = [['Estimate', e.name], ['Type', TYPES[e.type]], ['Address', e.address], ['Living sq ft', e.sf], ['Garage sq ft', e.garageSf]];
  if (e.type === 'dev') out.push(['Homes', r.homes]);
  out.push([], ['Category', 'Item', 'Qty', 'Unit', 'Unit cost', 'Total']);
  const U = Object.fromEntries(E.UNITS);
  for (const s of e.sections) for (const l of s.lines) out.push([s.name, l.desc, E.lineQty(l, e), U[l.unit] || l.unit, n(l.cost), E.lineTotal(l, e).toFixed(2)]);
  out.push([], ['Subtotal', '', '', '', '', r.base.toFixed(2)], ['Contingency', '', '', '', '', r.cont.toFixed(2)], ['Construction total', '', '', '', '', r.hard.toFixed(2)], []);
  for (const [k, v] of [['Purchase or land', r.price], ['Closing costs', r.closing], ['Holding', r.holding], ['Loan amount', r.loan], ['Loan interest', r.interest], ['Loan points', r.points], ['Gap or land loan', r.gap], ['Gap loan interest and points', r.gapInt + r.gapPts], ['Selling costs', r.selling], ['Total cost', r.total], ['Sales', r.sale], ['Profit', r.profit], ['Margin', pct(r.margin)]])
    out.push([k, typeof v === 'number' ? v.toFixed(2) : v]);
  return out.map(row => row.map(q).join(',')).join('\n');
}
function saveFile(filename, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function lenderExport(kind, btn) {
  const e = clone(cur), old = btn.textContent;
  btn.disabled = true; btn.textContent = 'Preparing…';
  try {
    const f = await window.Lender[kind](e);
    saveFile(f.filename, f.data, kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Saved to your downloads.');
  } catch (x) { toast('Could not build the file. Reload the app and try again.'); }
  btn.disabled = false; btn.textContent = old;
}
function exportCsv(e) {
  const fname = (e.name || 'estimate').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.csv';
  saveFile(fname, csvOf(e), 'text/csv');
  toast('Saved to your downloads.');
}

/* ---------- account, backup restore, install, offline ---------- */
$('#acct').addEventListener('click', async () => {
  const pend = Store.hasPending;
  if (!await ask(`Signed in as ${Store.email}`, pend ? 'Some changes have not synced yet. Sign out anyway? Unsynced changes on this device will be lost.' : 'Sign out on this device? Your estimates stay saved in your account.', 'Sign out')) return;
  await Store.signOut(); cur = null; route();
});
app.addEventListener('change', async ev => {
  const t = ev.target;
  if (t.id !== 'rf' || !t.files[0]) return;
  try {
    const n = Store.restore(await t.files[0].text());
    const pl = (k, w) => `${k} ${w}${k > 1 ? 's' : ''}`;
    const parts = [n.estimates && pl(n.estimates, 'estimate'), n.deals && pl(n.deals, 'deal'), n.presets && pl(n.presets, 'preset'), n.projects && pl(n.projects, 'project'), n.vendors && pl(n.vendors, 'vendor'), n.lots && pl(n.lots, 'lot')].filter(Boolean);
    renderList(); toast(parts.length ? `Restored ${parts.join(', ')}.` : 'Nothing new in that backup.');
  } catch (x) { toast('That file is not a Step One backup.'); }
  t.value = '';
});
let installEv = null;
addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEv = ev; $('#inst').hidden = false; });
$('#inst').addEventListener('click', async () => {
  if (!installEv) return;
  installEv.prompt();
  try { await installEv.userChoice; } catch (x) {}
  installEv = null; $('#inst').hidden = true;
});
addEventListener('appinstalled', () => { $('#inst').hidden = true; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

boot();
}
