/* Step One projects, vendors and land: schedule, budget and compliance math, starting schedules, lot pipeline.
   Plain script: defines window.PM (also module.exports for tests). Depends on calc.js. */
(function (g) {
  const E = g.Est || require('./calc.js');
  const n = E.n, uid = E.uid;
  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

  /* ---------- dates: 'YYYY-MM-DD' text, compared and moved as calendar days ---------- */
  const DAY = 86400000;
  const pad = x => String(x).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const toDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '') ? Date.parse(s + 'T00:00:00Z') / DAY : null;
  const addDays = (s, k) => { const d = toDay(s); return d == null ? '' : new Date((d + k) * DAY).toISOString().slice(0, 10); };
  const diff = (a, b) => { const x = toDay(a), y = toDay(b); return x == null || y == null ? 0 : y - x; };

  /* ---------- starting schedules: phase, task, first day, days, inspection ----------
     Typical order for one single-family home; stretched to the estimate's build time. */
  const PLANS = {
    dev: { days: 120, tasks: [
      ['Pre-construction', 'Survey, plans and engineering', 0, 10], ['Pre-construction', 'Building permit', 3, 14], ['Pre-construction', 'Collect bids and award subcontractors', 3, 14],
      ['Site work', 'Clearing, grading and erosion control', 17, 5], ['Site work', 'Temporary power and site setup', 19, 3],
      ['Foundation', 'Footings', 22, 3], ['Foundation', 'Footing inspection', 25, 1, 1], ['Foundation', 'Underground plumbing and slab', 26, 7], ['Foundation', 'Slab inspection', 32, 1, 1],
      ['Framing and dry-in', 'Framing', 35, 12], ['Framing and dry-in', 'Roofing', 47, 3], ['Framing and dry-in', 'Windows and exterior doors', 48, 3],
      ['Rough-ins', 'Plumbing rough-in', 51, 4], ['Rough-ins', 'HVAC rough-in', 53, 4], ['Rough-ins', 'Electrical rough-in', 55, 4], ['Rough-ins', 'Framing and rough-in inspections', 60, 2, 1],
      ['Insulation, drywall and siding', 'Siding and exterior trim', 56, 8], ['Insulation, drywall and siding', 'Insulation', 62, 2], ['Insulation, drywall and siding', 'Insulation inspection', 64, 1, 1], ['Insulation, drywall and siding', 'Drywall hang and finish', 65, 10],
      ['Interior finishes', 'Interior doors and trim', 76, 6], ['Interior finishes', 'Paint', 82, 7], ['Interior finishes', 'Cabinets and countertops', 88, 7], ['Interior finishes', 'Flooring', 95, 5], ['Interior finishes', 'Fixtures, trim-outs and appliances', 99, 6],
      ['Completion', 'Driveway, walks and landscaping', 100, 7], ['Completion', 'Final inspections', 108, 3, 1], ['Completion', 'Punch list and final clean', 110, 7], ['Completion', 'Certificate of occupancy', 118, 2, 1]
    ] },
    flip: { days: 90, tasks: [
      ['Pre-construction', 'Scope walk and contractor bids', 0, 7], ['Pre-construction', 'Permits', 2, 10],
      ['Demo and prep', 'Demo and haul-off', 11, 5],
      ['Exterior', 'Roof', 16, 4], ['Exterior', 'Windows and exterior doors', 20, 4], ['Exterior', 'Exterior paint and wood repair', 60, 6],
      ['Rough-ins', 'Plumbing rough-in', 18, 5], ['Rough-ins', 'HVAC', 22, 5], ['Rough-ins', 'Electrical rough-in', 24, 5], ['Rough-ins', 'Rough-in inspections', 30, 2, 1],
      ['Interior finishes', 'Insulation and drywall repair', 33, 9], ['Interior finishes', 'Interior paint', 43, 7], ['Interior finishes', 'Kitchen cabinets and counters', 50, 9], ['Interior finishes', 'Bathroom remodels', 45, 14], ['Interior finishes', 'Flooring', 60, 6], ['Interior finishes', 'Doors, trim and hardware', 66, 5], ['Interior finishes', 'Fixtures and appliances', 70, 5],
      ['Completion', 'Landscaping and curb appeal', 74, 4], ['Completion', 'Final inspections', 78, 3, 1], ['Completion', 'Punch list and final clean', 81, 7], ['Completion', 'Ready to list', 89, 1]
    ] }
  };
  function schedule(type, start, months) {
    const pl = PLANS[type] || PLANS.dev, k = n(months) > 0 ? n(months) * 30 / pl.days : 1;
    return pl.tasks.map(([phase, name, at, len, insp]) => {
      const s = addDays(start, Math.round(at * k));
      return { id: uid('t'), phase, name, start: s, end: addDays(s, Math.max(1, Math.round(len * k)) - 1), status: 'todo', insp: !!insp, vendorId: '', note: '' };
    });
  }

  /* ---------- new projects ---------- */
  const blank = o => {
    const now = Date.now();
    return { id: uid('p'), name: '', address: '', type: 'dev', homes: 1, status: 'Planning', start: today(), notes: '', created: now, updated: now,
      budget: [], tasks: [], contracts: [], payments: [], draws: [], punch: [], log: [], ...o };
  };
  // Whole-project budget and draws from an estimate (per-home costs times the number of homes).
  function estimateParts(e) {
    const r = E.calc(e), ds = E.drawSchedule(e);
    const budget = r.secs.map((s, i) => ({ id: uid('c'), src: s.id, name: s.name, amt: s.project,
      items: e.sections[i].lines.filter(l => l.desc).map(l => ({ desc: l.desc, amt: E.lineTotal(l, e) * (s.shared ? 1 : r.homes) })) }))
      .filter(c => c.amt || c.items.length);
    if (r.cont) budget.push({ id: uid('c'), src: 'cont', cont: true, name: 'Contingency', amt: r.cont, items: [] });
    return { homes: r.homes, budget, draws: ds.rows.map((d, i) => ({ id: uid('d'), src: i, name: d.name, amt: d.amt * ds.homes, requested: '', funded: '', got: '' })) };
  }
  function fromEstimate(e, start) {
    return blank({ name: e.name || 'Project', address: e.address || '', type: e.type, estId: e.id, start, tasks: schedule(e.type, start, (e.fin || {}).buildMo), ...estimateParts(e) });
  }
  function fromScratch(type, name, start) {
    const t = type === 'flip' ? E.flipTemplate() : E.devTemplate();
    return blank({ type, name: name || 'New project', start, tasks: schedule(type, start),
      budget: t.sections.filter(s => s.lines.length).map(s => ({ id: uid('c'), name: s.name, amt: 0, items: s.lines.map(l => ({ desc: l.desc, amt: 0 })) })),
      draws: (E.DRAWS[type] || E.DRAWS.dev).map(d => ({ id: uid('d'), name: d, amt: 0, requested: '', funded: '', got: '' })) });
  }
  // lines: [name, amount]; the one named Contingency is held apart from the work categories.
  function fromDeal(d) {
    return blank({ name: d.name || 'Project', dealId: d.id, homes: d.homes || 1, start: today(), tasks: schedule('dev', today(), d.months),
      budget: d.lines.filter(l => l[1]).map(([name, amt]) => ({ id: uid('c'), name, amt, cont: name === 'Contingency' || undefined, items: [] })) });
  }
  // Bring in a changed estimate. Categories keep their ids, so contracts and payments stay attached.
  // Draws already requested or funded keep their amounts.
  function refreshFromEstimate(p, e) {
    const f = estimateParts(e), used = new Set(sum0(p.contracts, p.payments));
    const old = new Map(p.budget.filter(c => c.src != null).map(c => [c.src, c]));
    const next = f.budget.map(c => { const o = old.get(c.src); if (!o) return c; old.delete(c.src); return { ...o, name: c.name, amt: c.amt, items: c.items }; });
    for (const c of old.values()) if (used.has(c.id)) next.push({ ...c, amt: 0, items: [] });
    p.budget = next.filter(c => !c.cont).concat(p.budget.filter(c => c.src == null), next.filter(c => c.cont));
    p.homes = f.homes;
    const od = new Map(p.draws.filter(d => d.src != null).map(d => [d.src, d]));
    const draws = f.draws.map(d => { const o = od.get(d.src); if (!o) return d; od.delete(d.src); return o.requested || o.funded ? o : { ...o, name: d.name, amt: d.amt }; });
    p.draws = draws.concat([...od.values()].filter(d => d.requested || d.funded), p.draws.filter(d => d.src == null));
  }
  const sum0 = (cs, ps) => cs.concat(ps).map(x => x.catId).filter(Boolean);

  /* ---------- project math ---------- */
  const AWARDED = ['Awarded', 'Complete'];
  const isAwarded = c => AWARDED.includes(c.status);
  const contractTotal = c => n(c.amt) + sum(c.changes || [], x => n(x.amt));

  function calc(p, now = today()) {
    const cons = p.contracts || [], pays = p.payments || [], tasks = p.tasks || [];
    const byCon = {}; for (const c of cons) byCon[c.id] = c;
    const paidOn = {}; for (const x of pays) if (x.contractId) paidOn[x.contractId] = (paidOn[x.contractId] || 0) + n(x.amt);
    const catOf = x => (x.contractId && byCon[x.contractId] ? byCon[x.contractId].catId : x.catId) || '';
    const ids = new Set(p.budget.map(c => c.id)), key = id => ids.has(id) ? id : '';
    const rows = p.budget.map(c => ({ id: c.id, name: c.name, cont: !!c.cont, closed: !!c.closed, budget: n(c.amt), committed: 0, paid: 0, known: 0 }));
    const none = { id: '', name: 'No category', cont: false, closed: false, budget: 0, committed: 0, paid: 0, known: 0 };
    const row = id => rows.find(r => r.id === key(id)) || none;
    for (const c of cons) if (isAwarded(c)) { const r = row(c.catId), t = contractTotal(c); r.committed += t; r.known += Math.max(t, paidOn[c.id] || 0); }
    for (const x of pays) {
      const r = row(catOf(x)), c = byCon[x.contractId];
      r.paid += n(x.amt);
      if (!c || !isAwarded(c)) r.known += n(x.amt);
    }
    if (none.committed || none.paid) rows.push(none);
    // Until a category is closed, expect to spend at least its budget.
    for (const r of rows) { r.forecast = r.cont ? r.known : r.closed ? r.known : Math.max(r.budget, r.known); r.over = !r.cont && r.known > r.budget + 0.5; }
    const budget = sum(rows, r => r.budget), forecast = sum(rows, r => r.forecast), committed = sum(rows, r => r.committed), paid = sum(rows, r => r.paid);
    const owed = sum(cons.filter(isAwarded), c => Math.max(0, contractTotal(c) - (paidOn[c.id] || 0)));

    const done = tasks.filter(t => t.status === 'done').length;
    const late = tasks.filter(t => t.status !== 'done' && t.end && t.end < now);
    const next = tasks.filter(t => t.status !== 'done' && !(t.end && t.end < now)).sort(byStart);
    const ends = tasks.map(t => t.end).filter(Boolean).sort();
    const draws = p.draws || [];
    const drawTotal = sum(draws, d => n(d.amt)), funded = sum(draws.filter(d => d.funded), d => d.got === '' || d.got == null ? n(d.amt) : n(d.got));
    return { rows, budget, forecast, left: budget - forecast, committed, paid, owed, paidOn, catOf,
      done, tasks: tasks.length, pct: tasks.length ? done / tasks.length : 0, late, next, finish: ends[ends.length - 1] || '',
      drawTotal, funded, requested: sum(draws.filter(d => d.requested && !d.funded), d => n(d.amt)), cash: funded - paid,
      punch: (p.punch || []).filter(x => !x.done).length, noWaiver: pays.filter(x => x.vendorId && !x.waiver).length };
  }
  const byStart = (a, b) => (a.start || '9999').localeCompare(b.start || '9999') || (a.end || '').localeCompare(b.end || '');

  // Unfinished tasks that start after `after` move by `days`. Returns how many moved.
  function laterTasks(p, after, exceptId) { return p.tasks.filter(t => t.id !== exceptId && t.status !== 'done' && t.start && t.start > after); }
  function shift(tasks, days) { for (const t of tasks) { t.start = addDays(t.start, days); t.end = addDays(t.end, days); } return tasks.length; }

  /* ---------- vendors ---------- */
  const KINDS = ['Subcontractor', 'Supplier', 'Professional'];
  const VSTATUS = ['Prospective', 'Active', 'Preferred', 'Do not use'];
  const TRADES = ['Appliances', 'Architect or designer', 'Cabinets and countertops', 'Cleaning', 'Concrete and foundation', 'Demolition', 'Drywall', 'Electrical', 'Engineer', 'Flooring', 'Framing', 'Garage doors', 'General contractor', 'Grading and site work', 'HVAC', 'Insulation', 'Landscaping', 'Lumber and materials', 'Masonry', 'Painting', 'Plumbing', 'Roofing', 'Siding', 'Surveyor', 'Trim carpentry', 'Utilities', 'Windows and doors'];
  // What is expired, about to expire or missing. Suppliers only sell materials, so nothing is expected of them.
  function compliance(v, now = today()) {
    const out = [];
    const date = (label, d, need) => {
      if (!d) { if (need) out.push({ level: 'miss', text: `${label} not recorded` }); return; }
      const k = diff(now, d);
      if (k < 0) out.push({ level: 'bad', text: `${label} expired` });
      else if (k <= 30) out.push({ level: 'warn', text: `${label} expires ${k === 0 ? 'today' : `in ${k} day${k > 1 ? 's' : ''}`}` });
    };
    const sub = (v.kind || 'Subcontractor') === 'Subcontractor';
    date('Liability insurance', v.glExp, sub);
    if (!v.wcExempt) date("Workers' comp", v.wcExp, sub);
    date('License', v.licExp, false);
    if (!v.w9 && v.kind !== 'Supplier') out.push({ level: 'miss', text: 'W-9 not on file' });
    return out;
  }
  function vendorStats(id, projects, year) {
    const s = { contracts: [], payments: [], tasks: [], punch: [], committed: 0, paid: 0, paidYear: 0, owed: 0 };
    for (const p of projects) {
      const on = {};
      for (const x of p.payments || []) {
        if (x.contractId) on[x.contractId] = (on[x.contractId] || 0) + n(x.amt);
        if (x.vendorId === id) { s.payments.push({ p, x }); s.paid += n(x.amt); if (String(x.date || '').slice(0, 4) === String(year)) s.paidYear += n(x.amt); }
      }
      for (const c of p.contracts || []) if (c.vendorId === id) { s.contracts.push({ p, c }); if (isAwarded(c)) { const t = contractTotal(c); s.committed += t; s.owed += Math.max(0, t - (on[c.id] || 0)); } }
      for (const t of p.tasks || []) if (t.vendorId === id) s.tasks.push({ p, t });
      for (const t of p.punch || []) if (t.vendorId === id) s.punch.push({ p, t });
    }
    s.payments.sort((a, b) => (b.x.date || '').localeCompare(a.x.date || ''));
    return s;
  }

  /* ---------- CSV ---------- */
  const csv = rows => rows.map(r => r.map(v => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    const s = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim()));
  }
  const anyDate = s => {
    s = (s || '').trim();
    if (toDay(s) != null) return s;
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2}|\d{4})$/);
    if (!m || +m[1] > 12 || +m[2] > 31) return '';
    return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(m[1])}-${pad(m[2])}`;
  };
  const COLS = [ // field, heading we write, headings we accept
    ['company', 'Company', /^(company|company name|business|business name|vendor|vendor name|name|subcontractor|supplier)$/], ['kind', 'Type', /^(type|kind)$/], ['trade', 'Trade', /^(trade|trades|specialty|category|service|services)$/],
    ['status', 'Status', /^status$/], ['contact', 'Contact', /^(contact|contact name|contact person|primary contact)$/], ['phone', 'Phone', /^(phone|phone number|mobile|cell|telephone)$/], ['email', 'Email', /^(email|e-mail|email address)$/],
    ['address', 'Address', /^address$/], ['lic', 'License number', /^(license|license number|license no\.?|license #)$/], ['licExp', 'License expires', /^(license expires|license expiration|license exp\.?)$/],
    ['glExp', 'Liability insurance expires', /^(liability insurance expires|insurance expires|insurance expiration|gl expires|gl expiration|coi expiration)$/], ['wcExp', "Workers' comp expires", /^(workers'? comp expires|workers'? comp expiration|wc expires|wc expiration)$/],
    ['w9', 'W-9 on file', /^(w-?9|w-?9 on file)$/], ['terms', 'Payment terms', /^(terms|payment terms)$/], ['notes', 'Notes', /^(notes?|comments?)$/]
  ];
  function vendorsFromCsv(text) {
    const rows = parseCsv(text), head = (rows.shift() || []).map(h => h.trim().toLowerCase());
    const at = COLS.map(([k, , re]) => [k, head.findIndex(h => re.test(h))]).filter(x => x[1] >= 0);
    if (!at.some(x => x[0] === 'company')) return null;
    return rows.map(r => {
      const v = {}; for (const [k, i] of at) v[k] = (r[i] || '').trim();
      for (const k of ['licExp', 'glExp', 'wcExp']) if (v[k]) v[k] = anyDate(v[k]);
      if ('w9' in v) v.w9 = /^(y|yes|true|x|1|on file)$/i.test(v.w9);
      const pick = (list, val, dflt) => list.find(x => x.toLowerCase() === String(val || '').toLowerCase()) || dflt;
      v.kind = pick(KINDS, v.kind, 'Subcontractor'); v.status = pick(VSTATUS, v.status, 'Active');
      return v;
    }).filter(v => v.company);
  }
  /* ---------- land ---------- */
  const LSTATUS = ['Watch', 'Screening', 'Blocked', 'Offer drafted', 'Bid or offer in', 'Under contract', 'Bought', 'Lost', 'Passed'];
  const LCLOSED = ['Bought', 'Lost', 'Passed'];
  function newLot(v) {
    const now = Date.now(), status = v.status || 'Screening';
    return { id: uid('l'), name: '', county: '', price: '', cap: '', dates: [], questions: [], created: now, updated: now, ...v, status, history: [{ at: now, status, note: '' }] };
  }
  function setLotStatus(l, status, note) {
    if (l.status === status) return;
    l.status = status; (l.history = l.history || []).push({ at: Date.now(), status, note: note || '' });
  }
  // What still needs attention on a lot. A closed lot has no deadlines or questions left to chase.
  function lotInfo(l) {
    const open = !LCLOSED.includes(l.status), set = v => v !== '' && v != null;
    const dates = open ? (l.dates || []).filter(d => !d.done && toDay(d.date) != null).sort((a, b) => a.date.localeCompare(b.date)) : [];
    const ask = set(l.bid) ? l.bid : l.price;
    return { open, dates, next: dates[0] || null, ask, questions: open ? (l.questions || []).filter(q => !q.done).length : 0, over: open && set(l.cap) && set(ask) && n(ask) > n(l.cap) };
  }
  const LCOLS = [
    ['name', 'Lot', /^(lot|lot \/ opportunity|lot or opportunity|address|property|name)$/], ['county', 'County, state', /^(county, state|county|market)$/], ['parcel', 'Parcel or PIN', /^(parcel or pin|parcel|pin|parcel id|apn)$/], ['status', 'Status', /^status$/],
    ['price', 'Price or min bid ($)', /^(price or min bid|price or minimum bid|price|asking price|min bid|minimum bid)( \(\$\))?$/], ['cap', 'Price cap ($)', /^(price cap|cap|max bid|maximum bid|max price)( \(\$\))?$/], ['bid', 'Your bid or offer ($)', /^(your bid or offer|bid|offer|your bid)( \(\$\))?$/],
    ['homes', 'Homes that fit', /^(homes that fit|homes|number of homes)$/], ['sale', 'Expected sale price per home ($)', /^(expected sale price per home|sale price|expected sale price)( \(\$\))?$/], ['size', 'Lot size', /^(lot size|size|acres|acreage)$/],
    ['source', 'Source', /^source$/], ['link', 'Link', /^(link|url|listing)$/], ['fit', 'Fit', /^(fit|fit vs\. buy box|fit vs buy box)$/], ['next', 'Next step', /^next steps?$/], ['notes', 'Notes', /^(notes?|comments?)$/],
    ['dates', 'Deadlines', /^(deadlines?|dates|key dates)$/], ['questions', 'Open questions', /^(open questions?|questions?)$/]
  ];
  // Deadlines are one per line, "2027-01-08 Tax sale". Open questions are one per line.
  function lotsFromCsv(text) {
    const rows = parseCsv(text), head = (rows.shift() || []).map(h => h.trim().toLowerCase());
    const at = LCOLS.map(([k, , re]) => [k, head.findIndex(h => re.test(h))]).filter(x => x[1] >= 0);
    if (!at.some(x => x[0] === 'name')) return null;
    const lines = s => (s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    return rows.map(r => {
      const v = {}; for (const [k, i] of at) v[k] = (r[i] || '').trim();
      for (const k of ['price', 'cap', 'bid', 'homes', 'sale']) if (k in v) { const x = parseFloat(v[k].replace(/[$,\s]/g, '')); v[k] = isFinite(x) && x >= 0 ? x : ''; }
      v.status = LSTATUS.find(s => s.toLowerCase() === String(v.status || '').toLowerCase()) || 'Screening';
      v.dates = lines(v.dates).map(x => { const m = x.match(/^(\S+?):?\s+(.+)$/), d = m && anyDate(m[1]); return d ? { id: uid('d'), date: d, what: m[2], done: '' } : null; }).filter(Boolean);
      v.questions = lines(v.questions).map(q => ({ id: uid('q'), q, a: '', done: '' }));
      return v;
    }).filter(v => v.name);
  }
  const lotsToCsv = ls => csv([LCOLS.map(c => c[1])].concat(ls.map(l => LCOLS.map(([k]) =>
    k === 'dates' ? (l.dates || []).filter(d => !d.done).map(d => `${d.date} ${d.what}`).join('\n') : k === 'questions' ? (l.questions || []).filter(q => !q.done).map(q => q.q).join('\n') : l[k] ?? ''))));

  /* ---------- Monday land report ----------
     The scheduled report adds rows to `reports`; the app applies each one once. A value the owner typed is never
     replaced: the report's value waits in lot.choices until they pick (a deadline's under date:<id>). Status, price cap, bid, homes, sale price
     and notes belong to the owner, so a report can set them only on a lot it adds. */
  const RFIELDS = { price: 'Price', county: 'County', parcel: 'Parcel', size: 'Lot size', source: 'Source', link: 'Link', fit: 'Fit', next: 'Next step' };
  const RNUM = ['price', 'cap', 'bid', 'homes', 'sale'];
  const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
  const key = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  // Only plain text and numbers get through; anything else in a report is ignored (undefined).
  const clean = (k, v) => {
    if (RNUM.includes(k)) { const x = typeof v === 'number' ? v : NaN; return isFinite(x) && x >= 0 ? x : undefined; }
    if (typeof v !== 'string') return undefined;
    const s = v.trim().slice(0, 4000);
    return !s || (k === 'link' && !/^https?:\/\//i.test(s)) ? undefined : s;
  };
  const arr = v => Array.isArray(v) ? v.slice(0, 200) : [];
  const dkey = d => 'd:' + d.date + ' ' + key(d.what), qkey = q => 'q:' + key(q);
  // Marks the report's fields that were typed by hand, comparing against what was there before.
  function markMine(l, before) {
    for (const k of Object.keys(RFIELDS)) if (!same(l[k], (before || {})[k])) { (l.mine = l.mine || {})[k] = 1; if (l.choices) delete l.choices[k]; }
  }
  // A deadline the owner typed or changed. Ones saved before `mine` existed are theirs unless they came in with the
  // lot's import, which gave the deadline (time in its id) and the lot the same moment.
  const mineDate = (l, d) => 'mine' in d ? !!d.mine : !(Math.abs(parseInt(String(d.id).slice(1, 9), 36) - l.created) < 2000);
  const pickKey = d => 'date:' + d.id;
  function addParts(l, c, on) {
    let pick = false; const done = [], gone = new Set(l.gone || []);
    l.dates = l.dates || []; l.questions = l.questions || [];
    for (const d of arr(c.dates)) {
      const what = clean('what', d && d.what), date = d && d.date; if (!what || toDay(date) == null || gone.has(dkey({ date, what }))) continue;
      const alike = l.dates.filter(x => key(x.what) === key(what)), at = alike.find(x => x.date === date);
      if (at) { if (l.choices) delete l.choices[pickKey(at)]; continue; }
      if (d.was && gone.has(dkey({ date: d.was, what }))) continue;
      const open = d.was ? alike.filter(x => !x.done) : [], old = open.find(x => x.date === d.was);
      // Typed by the owner, or changed since the report read it: leave the date alone and ask.
      const own = old ? mineDate(l, old) && old : open.length === 1 && open[0];
      if (own) {
        const k = pickKey(own); if (l.kept && l.kept[k] === date) continue;
        (l.choices = l.choices || {})[k] = { v: date, date: on }; pick = true;
      } else if (old) { old.date = date; done.push(`${what} moved to ${date}`); }
      else { l.dates.push({ id: uid('d'), date, what, done: '', mine: 0 }); done.push(`Deadline added: ${what}, ${date}`); }
    }
    for (const x of arr(c.questions)) {
      const q = clean('q', x && x.q), a = clean('a', x && x.a); if (!q || gone.has(qkey(q))) continue;
      const old = l.questions.find(y => key(y.q) === key(q));
      if (!old) { l.questions.push({ id: uid('q'), q, a: a || '', done: a ? today() : '' }); done.push(`Question added: ${q}`); }
      else if (a && !old.a && !old.done) { old.a = a; old.done = today(); done.push(`Answered: ${q}`); }
    }
    return { done, pick };
  }
  const hash = s => { let h = 5381; for (const ch of s) h = (h * 33 ^ ch.charCodeAt(0)) >>> 0; return h.toString(36); };
  // Changes `lots` (id -> lot) in place. Returns the ids of the lots it changed, added and left for the owner to pick.
  function applyReport(r, lots, now = Date.now()) {
    const out = { changed: [], added: [], picks: [] };
    for (const c of arr(r.changes)) {
      const l = c && typeof c.id === 'string' && Object.hasOwn(lots, c.id) ? lots[c.id] : null; if (!l) continue;
      const done = []; let pick = false;
      for (const k of Object.keys(RFIELDS)) {
        const v = clean(k, (c.set || {})[k]); if (v === undefined) continue;
        if (same(l[k], v)) { if (l.choices) delete l.choices[k]; continue; }
        if (l.kept && k in l.kept && same(l.kept[k], v)) continue;   // the owner already turned this value down
        const blank = same(l[k], '');
        if ((l.mine || {})[k] || !(blank || same(l[k], (c.was || {})[k]))) { (l.choices = l.choices || {})[k] = { v, date: r.date }; pick = true; continue; }
        done.push(RNUM.includes(k) && !blank ? `${RFIELDS[k]}: $${n(l[k]).toLocaleString('en-US')} to $${v.toLocaleString('en-US')}` : `${RFIELDS[k]} updated`);
        l[k] = v; if (l.choices) delete l.choices[k];
      }
      const parts = addParts(l, c, r.date); done.push(...parts.done); pick = pick || parts.pick;
      if (done.length) { (l.history = l.history || []).push({ at: now, status: 'Monday report', note: done.join('\n') }); out.changed.push(l.id); }
      if (pick) out.picks.push(l.id);
      if (done.length || pick) l.updated = now;
    }
    for (const a of arr(r.add)) {
      const name = clean('name', a && a.name); if (!name) continue;
      const pin = key(a.parcel).replace(/[^a-z0-9]/g, '');
      if (Object.values(lots).some(l => key(l.name) === key(name) || (pin && key(l.parcel).replace(/[^a-z0-9]/g, '') === pin))) continue;
      const v = { name: name.slice(0, 200) };
      for (const k of [...Object.keys(RFIELDS), 'cap', 'homes', 'sale', 'notes']) { const x = clean(k, a[k]); if (x !== undefined) v[k] = x; }
      // The id comes from the lot itself, so two devices applying the same report don't add it twice.
      const l = newLot({ ...v, id: 'lr' + hash(key(name)) + hash(pin || r.id || ''), status: a.status === 'Watch' ? 'Watch' : 'Screening' });
      l.created = l.updated = l.history[0].at = now; l.history[0].note = 'Added by the Monday report';
      addParts(l, a); lots[l.id] = l; out.added.push(l.id);
    }
    return out;
  }

  const vendorsToCsv = vs => csv([COLS.map(c => c[1])].concat(vs.map(v => COLS.map(([k]) => k === 'w9' ? (v.w9 ? 'Yes' : 'No') : v[k] || ''))));

  const api = { n, uid, sum, today, addDays, diff, toDay, byStart, schedule, blank, fromEstimate, fromScratch, fromDeal, refreshFromEstimate, calc, contractTotal, isAwarded, laterTasks, shift, KINDS, VSTATUS, TRADES, compliance, vendorStats, csv, vendorsFromCsv, vendorsToCsv, LSTATUS, newLot, setLotStatus, lotInfo, lotsFromCsv, lotsToCsv, RFIELDS, applyReport, markMine, dkey, qkey, pickKey };
  g.PM = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
