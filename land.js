/* Step One land pipeline: lots, deadlines, open questions and the handoff to the Deal Desk.
   Runs on projects.html. projects.js passes in the page's shared helpers and calls render(). */
window.LandScreens = ({ $, app, esc, money, day, pill, pl, form, ask, toast, saveFile, render, gone }) => {
const M = window.PM, n = M.n;
const lots = () => Object.values(Store.col('lots'));
const lot = id => Store.col('lots')[id];
const saveL = l => { l.updated = Date.now(); Store.putDoc('lots', l.id, l); };
const lf = { q: '', s: 'open' };
let cur = null;           // id of the lot on screen, or null on the list
const has = v => v !== '' && v != null;
const dollars = v => has(v) ? money(n(v)) : '–';
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
const tone = s => s === 'Passed' || s === 'Lost' || s === 'Watch' ? 'mute' : s === 'Blocked' ? 'bad' : s === 'Under contract' || s === 'Bought' ? 'good' : '';
const when = d => { const k = M.diff(M.today(), d); return k < 0 ? `${pl(-k, 'day')} ago` : k === 0 ? 'today' : k === 1 ? 'tomorrow' : `in ${k} days`; };
const duePill = d => { const k = M.diff(M.today(), d); return k < 0 ? pill('Past due', 'bad') : k <= 7 ? pill(k === 0 ? 'Today' : when(d)[0].toUpperCase() + when(d).slice(1), k <= 2 ? 'bad' : '') : pill(when(d)[0].toUpperCase() + when(d).slice(1), 'mute'); };
const dealsFor = id => Object.entries(Store.col('deals')).filter(([, d]) => d && d.lotId === id).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));

/* ---------- Monday report ---------- */
// A pick is for one of the report's fields, or for the date of a deadline that is still open.
const pickDate = (l, k) => (l.dates || []).find(d => !d.done && M.pickKey(d) === k);
const picksOf = l => Object.keys(l.choices || {}).filter(k => M.RFIELDS[k] || pickDate(l, k));
const pickOf = (l, k) => { const d = pickDate(l, k), c = l.choices[k]; return d ? { t: 'Deadline: ' + d.what, now: day(d.date, 1), rep: day(c.v, 1) } : { t: M.RFIELDS[k], now: pickVal(k, l[k]), rep: pickVal(k, c.v) }; };
// Applies reports that have arrived. Waits while a form is open, so the form can't save over a change it never showed.
function applyReports() {
  if ($('#fdlg').open) return;
  const col = Store.col('lots');
  for (const r of Object.values(Store.col('reports')).filter(r => r && !r.applied).sort((a, b) => (a.updated || 0) - (b.updated || 0))) {
    const res = M.applyReport(r, col);
    for (const id of new Set([...res.changed, ...res.added, ...res.picks])) Store.putDoc('lots', id, col[id]);
    r.applied = r.updated = Date.now(); r.result = res; Store.putDoc('reports', r.id, r);
  }
}
function reportCard() {
  const r = Object.values(Store.col('reports')).filter(r => r && r.applied && M.toDay(r.date) != null).sort((a, b) => b.date.localeCompare(a.date) || b.applied - a.applied)[0];
  if (!r) return '';
  const res = r.result || {}, links = (t, ids) => { const ls = (ids || []).map(lot).filter(Boolean); return ls.length ? `<p class="rep">${t}: ${ls.map(l => `<a class="lk" href="#l-${esc(l.id)}">${esc(l.name)}</a>`).join(', ')}</p>` : ''; };
  const picks = lots().filter(l => picksOf(l).length).map(l => l.id);
  return `<section class="card"><h2>Monday report <small>${day(r.date, 1)}</small></h2>${typeof r.summary === 'string' && r.summary ? `<p class="rep">${esc(r.summary)}</p>` : ''}${links('Added', res.added)}${links('Updated', res.changed)}${links('Needs your pick', picks)}${(res.added || []).length + (res.changed || []).length ? '' : '<p class="note">No lots changed.</p>'}</section>`;
}
const pickVal = (k, v) => k === 'price' ? dollars(v) : v === '' || v == null ? 'blank' : v;

/* ---------- list ---------- */
function rows() {
  const q = lf.q.toLowerCase(), far = '9999';
  const list = lots().map(l => ({ l, i: M.lotInfo(l) }))
    .filter(({ l, i }) => (lf.s === 'all' || (lf.s === 'open' ? i.open : l.status === lf.s)) && (!q || [l.name, l.county, l.parcel, l.source, l.status, l.next, l.fit, l.notes].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => b.i.open - a.i.open || (a.i.next ? a.i.next.date : far).localeCompare(b.i.next ? b.i.next.date : far) || (b.l.updated || 0) - (a.l.updated || 0));
  return list.map(({ l, i }) => `<a class="row lrow" href="#l-${esc(l.id)}"><div><div class="nm">${esc(l.name)}</div><div class="ad">${pill(l.status, tone(l.status))}${picksOf(l).length ? ` ${pill('Needs your pick')}` : ''} ${esc([l.county, n(l.homes) > 1 ? `${n(l.homes)} homes` : ''].filter(Boolean).join(' · '))}</div></div>
    <div><span class="k">Price or min. bid</span><span class="v">${dollars(l.price)}</span>${i.over ? ` ${pill('Over cap', 'bad')}` : ''}</div>
    <div><span class="k">Price cap</span><span class="v">${dollars(l.cap)}</span></div>
    <div><span class="k">Next deadline</span><span class="v${i.next && i.next.date < M.today() ? ' over' : ''}">${i.next ? day(i.next.date) : '–'}</span>${i.next ? `<div class="ad">${esc(i.next.what)}</div>` : ''}</div>
    <div><span class="k">Open questions</span><span class="v">${i.questions}</span></div></a>`).join('') ||
    `<div class="empty">${lots().length ? 'No lots match.' : 'No lots yet. Add one, or import your pipeline from a CSV file with a Lot column.<br><br><button class="pri" data-l="lot">Add lot</button>'}</div>`;
}
function renderList() {
  const all = lots(), info = all.map(l => ({ l, i: M.lotInfo(l) })).filter(x => x.i.open);
  const soon = M.addDays(M.today(), 30);
  const due = info.flatMap(({ l, i }) => i.dates.filter(d => d.date <= soon).map(d => ({ l, d }))).sort((a, b) => a.d.date.localeCompare(b.d.date));
  const over = info.filter(x => x.i.over).length;
  app.innerHTML = `<div class="head"><h1>Land</h1><div class="acts"><button class="pri" data-l="lot">Add lot</button></div></div>
  ${all.length ? `<div class="band">
    <div><span class="k">Open lots</span><b>${info.length}</b><small>${pl(all.length, 'lot')} in all</small></div>
    <div><span class="k">Due in 30 days</span><b>${due.filter(x => x.d.date >= M.today()).length}</b><small>${due.some(x => x.d.date < M.today()) ? `<span class="no">${due.filter(x => x.d.date < M.today()).length} past due</span>` : 'none past due'}</small></div>
    <div><span class="k">Open questions</span><b>${M.sum(info, x => x.i.questions)}</b></div>
    <div><span class="k">Over your price cap</span><b class="${over ? 'no' : ''}">${over}</b></div>
  </div>` : ''}
  ${reportCard()}
  ${due.length ? `<section class="card"><h2>Deadlines</h2><ul class="alerts">${due.slice(0, 8).map(({ l, d }) => `<li><a href="#l-${esc(l.id)}">${duePill(d.date)}<span><b>${day(d.date)}</b> ${esc(d.what)}<br><small class="note">${esc(l.name)}</small></span></a></li>`).join('')}</ul>${due.length > 8 ? `<p class="hint">And ${due.length - 8} more.</p>` : ''}</section>` : ''}
  ${all.length ? `<div class="tools"><input id="lq" type="search" placeholder="Search lots" aria-label="Search lots" value="${esc(lf.q)}"><select id="ls" aria-label="Filter by status">${[['open', 'Open lots'], ['all', 'All lots'], ...M.LSTATUS.map(s => [s, s])].map(([k, t]) => `<option value="${k}"${k === lf.s ? ' selected' : ''}>${t}</option>`).join('')}</select></div>` : ''}
  <div class="list" id="llist">${rows()}</div>
  <div class="foot"><label class="filebtn">Import from CSV<input id="limp" type="file" accept=".csv,text/csv"></label>${all.length ? '<button data-l="csv">Export lots (CSV)</button>' : ''}</div>`;
}

/* ---------- one lot ---------- */
function renderLot() {
  const l = lot(cur), i = M.lotInfo(l), deals = dealsFor(l.id), url = safeUrl(l.link);
  const room = has(l.cap) && has(i.ask) ? n(l.cap) - n(i.ask) : null;
  const tick = (attr, x, name) => `<label class="tick"><input type="checkbox" ${attr}="${esc(x.id)}"${x.done ? ' checked' : ''} aria-label="Mark ${esc(name)} done"></label>`;
  const dates = (l.dates || []).slice().sort((a, b) => !!a.done - !!b.done || (a.date || '').localeCompare(b.date || ''));
  const qs = (l.questions || []).slice().sort((a, b) => !!a.done - !!b.done);
  const unlinked = Object.values(Store.col('deals')).some(d => d && !d.lotId);
  const facts = [['Parcel or PIN', l.parcel], ['Lot size', l.size], ['Homes that fit', l.homes], ['Expected sale price per home', has(l.sale) ? money(n(l.sale)) : ''], ['Source', l.source], ['Link', l.link], ['Fit', l.fit], ['Notes', l.notes]].filter(x => has(x[1]));
  app.innerHTML = `<div class="head"><a class="btn icon" style="justify-content:center" href="#land" aria-label="All lots" title="All lots">←</a><h1>${esc(l.name)}</h1>
    <select data-lstatus aria-label="Lot status">${M.LSTATUS.map(s => `<option${s === l.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
    <div class="acts"><button data-l="lot" data-id="${esc(l.id)}">Edit</button>${deals.length ? `<a class="btn pri" href="deals.html#deal-${esc(deals[0][0])}">Open deal</a>` : '<button class="pri" data-l="start">Start deal</button>'}</div></div>
  <p class="meta">${esc(l.county || '')}</p>
  <div class="band">
    <div><span class="k">Price or minimum bid</span><b>${dollars(l.price)}</b></div>
    ${has(l.bid) ? `<div><span class="k">Your bid or offer</span><b>${dollars(l.bid)}</b></div>` : ''}
    <div><span class="k">Price cap</span><b>${dollars(l.cap)}</b><small>the most you'll pay, all in</small></div>
    ${room == null ? '' : `<div><span class="k">${room < 0 ? 'Over the cap' : 'Under the cap by'}</span><b class="${room < 0 ? 'no' : 'ok'}">${money(Math.abs(room))}</b>${has(l.bid) ? '<small>at your bid</small>' : ''}</div>`}
    <div><span class="k">Next deadline</span><b class="${i.next && i.next.date < M.today() ? 'no' : ''}">${i.next ? day(i.next.date) : '–'}</b>${i.next ? `<small>${when(i.next.date)}</small>` : ''}</div>
  </div>
  ${picksOf(l).length ? `<section class="card"><h2>Monday report found something different</h2><p class="note">You typed these yourself, or they changed after the report ran, so nothing was replaced.</p>${picksOf(l).map(k => [k, pickOf(l, k)]).map(([k, p]) => `<div class="pick"><p><b>${esc(p.t)}</b><br>Now: ${esc(p.now)}<br>Report, ${day(l.choices[k].date, 1)}: ${esc(p.rep)}</p><div class="acts"><button data-l="use" data-id="${esc(k)}">Use the report's</button><button data-l="keep" data-id="${esc(k)}">Keep mine</button></div></div>`).join('')}</section>` : ''}
  ${l.next ? `<section class="card"><h2>Next step</h2><p class="logtext">${esc(l.next)}</p></section>` : ''}
  <div class="cols">
    <section class="card"><h2>Deadlines</h2>${dates.map(d => `<div class="item task${d.done ? ' done' : ''}">${tick('data-ddone', d, d.what)}<button class="open" data-l="date" data-id="${esc(d.id)}"><span class="tn">${esc(d.what)}</span><small>${day(d.date, 1)}</small></button><span class="side">${d.done ? pill('Done', 'good') : i.open ? duePill(d.date) : ''}</span></div>`).join('') || '<p class="note">No deadlines yet. Add the bid, application or closing dates.</p>'}
      <div class="acts" style="margin-top:14px"><button data-l="date">Add deadline</button></div></section>
    <section class="card"><h2>Open questions</h2>${qs.map(x => `<div class="item task${x.done ? ' done' : ''}">${tick('data-qdone', x, x.q)}<button class="open" data-l="question" data-id="${esc(x.id)}"><span class="tn">${esc(x.q)}</span>${x.a ? `<small>${esc(x.a)}</small>` : ''}</button><span class="side">${x.done ? pill('Answered', 'good') : ''}</span></div>`).join('') || '<p class="note">Nothing open. Add what you need to find out, such as zoning, sewer, title or flood zone.</p>'}
      <div class="acts" style="margin-top:14px"><button data-l="question">Add question</button></div></section>
  </div>
  <section class="card"><h2>Details</h2>${facts.length ? `<dl class="facts">${facts.map(([k, t]) => `<dt>${k}</dt><dd>${k === 'Link' && url ? `<a class="lk" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url.replace(/^https?:\/\/(www\.)?/i, '').slice(0, 60))}</a>` : esc(t)}</dd>`).join('')}</dl>` : '<p class="note">No details yet.</p>'}</section>
  <div class="cols">
    <section class="card"><h2>Deals</h2>${deals.map(([id, d]) => `<div class="item money"><a class="lk" href="deals.html#deal-${esc(id)}">${esc(d.name || 'Untitled deal')}</a><span class="side">${pill(d.status || 'Underwriting')} <button class="ghost" data-l="unlink" data-id="${esc(id)}">Unlink</button></span></div>`).join('') || '<p class="note">No deal yet. Start one to test the numbers in the Deal Desk.</p>'}
      <div class="acts" style="margin-top:14px">${deals.length ? '<button data-l="start">Start another deal</button>' : ''}${unlinked ? '<button data-l="link">Link an existing deal</button>' : ''}</div></section>
    <section class="card"><h2>History</h2>${(l.history || []).slice().reverse().map(h => `<div class="item" style="grid-template-columns:minmax(0,1fr) auto"><div>${esc(h.status)}${h.note ? `<small style="white-space:pre-wrap">${esc(h.note)}</small>` : ''}</div><small>${new Date(h.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</small></div>`).join('')}</section>
  </div>
  <div class="acts"><button class="danger" data-l="del">Delete lot</button></div>`;
}

/* ---------- forms ---------- */
const money0 = (v, ks) => ks.some(k => has(v[k]) && v[k] < 0) ? 'Prices cannot be negative.' : '';
function lotForm(id) {
  const old = id && lot(id);
  form({
    title: old ? 'Edit lot' : 'Add lot', v: old || { status: 'Screening' },
    fields: [{ k: 'name', l: 'Address or opportunity', full: 1, req: 1 }, { k: 'county', l: 'County, state', list: [...new Set(lots().map(l => l.county).filter(Boolean))].sort() }, { k: 'parcel', l: 'Parcel or PIN' },
      { k: 'price', l: 'Price or minimum bid ($)', t: 'num' }, { k: 'cap', l: "Price cap: the most you'll pay ($)", t: 'num' }, { k: 'bid', l: 'Your bid or offer ($)', t: 'num' }, ...(old ? [] : [{ k: 'status', l: 'Status', t: 'sel', opts: M.LSTATUS }]),
      { k: 'homes', l: 'Homes that fit', t: 'num' }, { k: 'sale', l: 'Expected sale price per home ($)', t: 'num' }, { k: 'size', l: 'Lot size', ph: 'For example, 0.48 acre, 98 x 172 ft' }, { k: 'source', l: 'Source', ph: 'Land bank, tax sale, agent' }, { k: 'link', l: 'Link', t: 'url', full: 1, ph: 'https://' },
      { k: 'next', l: 'Next step', t: 'area' }, { k: 'fit', l: 'Fit: comps, zoning, utilities, flood zone', t: 'area' }, { k: 'notes', l: 'Notes', t: 'area' }],
    check: v => money0(v, ['price', 'cap', 'bid', 'sale']) || (has(v.homes) && (v.homes < 1 || v.homes % 1) ? 'Homes that fit must be a whole number, 1 or more.' : '') || (v.link && !safeUrl(v.link) ? 'Start the link with https://' : '') ||
      (lots().some(x => x.id !== id && x.name.toLowerCase() === v.name.toLowerCase()) ? 'You already have a lot with that name.' : ''),
    save(v) {
      const x = id && lot(id);
      if (x) { const was = { ...x }; Object.assign(x, v); M.markMine(x, was); saveL(x); return; }
      if (old) return toast('That lot was deleted on another device.');
      const l = M.newLot(v); M.markMine(l); saveL(l); location.hash = 'l-' + l.id; return false;
    }
  });
}
// Add or edit a deadline or question on the lot on screen.
function part(list, id, what, fields, after) {
  const lid = cur, x = id && (lot(lid)[list] || []).find(y => y.id === id);
  form({
    title: `${x ? 'Edit' : 'Add'} ${what}`, v: x || {}, fields,
    save(v) {
      const l = lot(lid); if (!l) return;
      const a = l[list] = l[list] || []; let y = id && a.find(z => z.id === id); const old = y ? { ...y } : null;
      if (y) Object.assign(y, v); else a.push(y = { id: M.uid(list[0]), done: '', ...v });
      if (after) after(y, old, l);
      saveL(l);
    },
    del: x ? async () => {
      if (!await ask(`Delete this ${what}?`, 'This cannot be undone.', 'Delete')) return false;
      const l = lot(lid); if (!l) return; const y = l[list].find(z => z.id === id);
      // Remembered so a later report doesn't add it back.
      if (y) (l.gone = l.gone || []).push(list === 'dates' ? M.dkey(y) : M.qkey(y.q));
      l[list] = l[list].filter(z => z.id !== id); saveL(l);
    } : null
  });
}
function setStatus(id, status) {
  const put = note => { const l = lot(id); if (!l) return; M.setLotStatus(l, status, note); saveL(l); };
  if (status !== 'Passed' && status !== 'Lost') { put(''); return render(); }
  form({ title: status === 'Passed' ? 'Pass on this lot' : 'Mark as lost', yes: 'Save', note: 'The reason stays in the lot\'s history. Its deadlines stop showing on the Land page.', fields: [{ k: 'note', l: status === 'Passed' ? 'Why are you passing?' : 'What happened?', t: 'area' }], save: v => put(v.note) });
}
function startDeal() {
  const l = lot(cur), ests = Object.values(Store.ests).filter(e => e && e.type === 'dev' && Array.isArray(e.sections)).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const presets = Object.entries(Store.col('presets')).filter(([, p]) => p && p.type === 'sale');
  form({
    title: 'Start deal', yes: 'Start deal', note: 'Creates a for-sale deal in the Deal Desk. Building costs and loan terms are copied from the option you pick; the land price and homes come from this lot.',
    v: { name: l.name, from: ests[0] ? 'est:' + ests[0].id : 'std', homes: n(l.homes) || 1, land: has(l.bid) ? l.bid : l.price, sale: l.sale },
    fields: [{ k: 'name', l: 'Deal name', full: 1, req: 1 }, { k: 'from', l: 'Building costs from', t: 'sel', full: 1, opts: [...ests.map(e => ['est:' + e.id, `Estimate: ${e.name || 'Untitled'}`]), ...presets.map(([id, p]) => ['preset:' + id, `Preset: ${p.name}`]), ['std', 'Starting figures for a new build']] },
      { k: 'homes', l: 'Number of homes', t: 'num', req: 1 }, { k: 'land', l: 'Land price, whole lot ($)', t: 'num', req: 1 }, { k: 'sale', l: 'Sale price per home ($)', t: 'num', full: 1, ph: 'Leave empty to use the price from the option above' }],
    check: v => v.homes < 1 || v.homes % 1 ? 'Number of homes must be a whole number, 1 or more.' : money0(v, ['land', 'sale']),
    save(v) { location.href = `deals.html#new-lot-${l.id}?${new URLSearchParams(v)}`; return false; }
  });
}
function linkDeal() {
  const id = cur, opts = Object.entries(Store.col('deals')).filter(([, d]) => d && !d.lotId).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0)).map(([k, d]) => [k, d.name || 'Untitled deal']);
  form({ title: 'Link an existing deal', yes: 'Link deal', note: 'The deal\'s numbers stay as they are.', fields: [{ k: 'deal', l: 'Deal', t: 'sel', full: 1, opts }], save: v => setDealLot(v.deal, id) });
}
function setDealLot(dealId, lotId) {
  const d = Store.col('deals')[dealId]; if (!d) return;
  if (lotId) d.lotId = lotId; else delete d.lotId;
  d.updatedAt = Date.now(); Store.putDoc('deals', dealId, d);
}

/* ---------- events ---------- */
app.addEventListener('input', ev => { if (ev.target.id === 'lq') { lf.q = ev.target.value; $('#llist').innerHTML = rows(); } });
app.addEventListener('change', async ev => {
  const t = ev.target;
  if (t.id === 'ls') { lf.s = t.value; t.blur(); $('#llist').innerHTML = rows(); return; }
  if (t.id === 'limp' && t.files[0]) {
    const list = M.lotsFromCsv(await t.files[0].text()); t.value = '';
    if (!list) return toast('That file needs a Lot column in its first row.');
    const have = new Set(lots().map(l => l.name.toLowerCase())); let add = 0;
    for (const v of list) { const k = v.name.toLowerCase(); if (have.has(k)) continue; have.add(k); saveL(M.newLot(v)); add++; }
    render(); return toast(`Imported ${pl(add, 'lot')}.${list.length - add ? ` Skipped ${list.length - add} you already have.` : ''}`);
  }
  const l = cur && lot(cur); if (!l) return;
  if (t.matches('[data-lstatus]')) { const s = t.value; t.value = l.status; t.blur(); return setStatus(cur, s); }
  const list = t.dataset.ddone ? l.dates : t.dataset.qdone ? l.questions : null; if (!list) return;
  const x = list.find(y => y.id === (t.dataset.ddone || t.dataset.qdone)); if (!x) return;
  x.done = t.checked ? M.today() : ''; saveL(l); render();
});
app.addEventListener('click', async ev => {
  const b = ev.target.closest('[data-l]'); if (!b) return;
  const a = b.dataset.l, id = b.dataset.id;
  if (a === 'lot') return lotForm(id);
  if (a === 'csv') return saveFile('step-one-lots.csv', M.lotsToCsv(lots()));
  const l = cur && lot(cur); if (!l) return;
  if (a === 'date') return part('dates', id, 'deadline', [{ k: 'what', l: 'What is due', full: 1, req: 1, list: ['Application deadline', 'Bid deadline', 'Bid opening', 'Tax sale', 'Upset bid deadline', 'Due diligence ends', 'Closing'] }, { k: 'date', l: 'Date', t: 'date', req: 1 }],
    (y, old, l) => { if (!old || old.date !== y.date || old.what !== y.what) { y.mine = 1; if (l.choices) delete l.choices[M.pickKey(y)]; } });
  if (a === 'question') return part('questions', id, 'question', [{ k: 'q', l: 'Question', full: 1, req: 1 }, { k: 'a', l: 'Answer', t: 'area' }], (y, old) => { if (y.a && !(old && old.a)) y.done = M.today(); });
  if (a === 'use' || a === 'keep') {
    const c = l.choices && l.choices[id]; if (!c || !picksOf(l).includes(id)) return;
    const d = pickDate(l, id);
    if (d) { if (a === 'use') { d.date = c.v; d.mine = 0; } else { d.mine = 1; (l.kept = l.kept || {})[id] = c.v; } }
    else if (a === 'use') { l[id] = c.v; if (l.mine) delete l.mine[id]; } else { (l.mine = l.mine || {})[id] = 1; (l.kept = l.kept || {})[id] = c.v; }
    delete l.choices[id]; saveL(l); return render();
  }
  if (a === 'start') return startDeal();
  if (a === 'link') return linkDeal();
  if (a === 'unlink') { setDealLot(id, ''); render(); return toast('Deal unlinked. It is still in the Deal Desk.'); }
  if (a === 'del') {
    if (!await ask(`Delete “${l.name}”?`, 'This removes the lot, its deadlines and its questions from every device. Deals started from it stay. To keep a record, set its status to Passed instead.', 'Delete')) return;
    Store.removeDoc('lots', l.id); location.hash = 'land'; toast('Lot deleted.');
  }
});

return {
  applyReports,
  leave() { cur = null; },
  // New data arrived while someone is typing in the search box: update the results and leave the box alone.
  refresh() { const el = $('#llist'); if (el && !$('#fdlg').open) el.innerHTML = rows(); },
  render(id) { cur = id || null; if (!id) return renderList(); if (lot(id)) renderLot(); else gone('lot', '#land'); }
};
};
