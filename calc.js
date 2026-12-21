/* Step One Estimator: estimate math and starting templates.
   Plain script: defines window.Est (also module.exports for tests). */
(function (g) {
  const n = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };

  const UNITS = [
    ['ls', 'Lump sum'], ['ea', 'Each'], ['sf', 'Sq ft'], ['lf', 'Lin ft'], ['sq', 'Roof sq'],
    ['sy', 'Sq yd'], ['cy', 'Cu yd'], ['hr', 'Hour'], ['day', 'Day'], ['mo', 'Month'],
    ['psf', '× living sf'], ['pgsf', '× living + garage sf']
  ];

  function lineQty(l, e) {
    if (l.unit === 'psf') return n(e.sf);
    if (l.unit === 'pgsf') return n(e.sf) + n(e.garageSf);
    return n(l.qty);
  }
  const lineTotal = (l, e) => lineQty(l, e) * n(l.cost);

  // f = hard cost multiplier for overrun scenarios
  function calc(e, f = 1, priceOverride) {
    const F = e.fin || {};
    const dev = e.type === 'dev';
    const homes = dev ? Math.max(1, Math.round(n(e.homes)) || 1) : 1;
    const sf = n(e.sf);
    const secs = (e.sections || []).map(s => {
      const sub = (s.lines || []).reduce((a, l) => a + lineTotal(l, e), 0);
      const shared = dev && !!s.shared;
      return { id: s.id, name: s.name, vert: !!s.vert, shared, sub, project: shared ? sub : sub * homes };
    });
    const base = secs.reduce((a, s) => a + s.project, 0) * f;
    const cont = base * n(F.contPct) / 100;
    const hard = base + cont;
    const vertBase = secs.filter(s => s.vert && !s.shared).reduce((a, s) => a + s.sub, 0) * f;
    const vertPerHome = vertBase * (1 + n(F.contPct) / 100);

    const price = priceOverride != null ? priceOverride : n(F.price);
    const closing = price * n(F.closePct) / 100;
    const acq = price + closing;
    const salePer = n(F.sale);
    const sale = salePer * homes;
    const months = n(F.buildMo) + n(F.holdMo);
    const holding = n(F.holdCost) * months * homes;

    let loan, purchLoan = 0, rehabLoan = 0;
    if (F.loanBasis === 'cost') {
      purchLoan = price * n(F.loanPurchPct) / 100;
      rehabLoan = hard * n(F.loanRehabPct) / 100;
      loan = purchLoan + rehabLoan;
    } else {
      loan = sale * n(F.loanArvPct) / 100;
    }
    const draw = n(F.drawPct) / 100;
    const avgBal = F.loanBasis === 'cost' ? purchLoan + rehabLoan * draw : loan * draw;
    const interest = avgBal * n(F.rate) / 100 * months / 12;
    const points = loan * n(F.points) / 100;

    const gap = acq * n(F.gapPct) / 100;
    const gapInt = gap * n(F.gapRate) / 100 * n(F.gapMo) / 12;
    const gapPts = gap * n(F.gapPoints) / 100;

    const selling = sale * n(F.sellPct) / 100;
    const finance = interest + points + gapInt + gapPts;
    const total = acq + hard + holding + finance + selling;
    const profit = sale - total;
    const margin = sale ? profit / sale : 0;
    const cash = acq + hard - loan - gap;
    const roi = cash > 0 ? profit / cash : null;

    return {
      homes, secs, base, cont, hard, hardPerHome: hard / homes, vertPerHome,
      psf: sf ? hard / homes / sf : 0, vertPsf: sf ? vertBase / sf : 0,
      price, closing, acq, acqPerHome: acq / homes, sale, salePer, months, holding,
      loan, interest, points, gap, gapInt, gapPts, finance, selling, total, profit,
      profitPerHome: profit / homes, margin, cash, roi,
      spread: loan - hard, lotPct: salePer ? acq / homes / salePer : 0
    };
  }

  // Highest purchase/land price that still hits the target margin (profit is linear in price).
  function maxOffer(e) {
    const tm = n((e.fin || {}).targetMargin) / 100;
    const a = calc(e, 1, 0), b = calc(e, 1, 100000);
    const slope = (b.profit - a.profit) / 100000;
    if (slope >= 0) return null;
    const need = a.sale * tm;
    return (need - a.profit) / slope;
  }

  let seq = 0;
  const uid = p => p + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
  const L = (desc, unit, qty, cost) => ({ id: uid('l'), desc, unit, qty, cost });
  const S = (name, lines, o = {}) => ({ id: uid('s'), name, lines, vert: !!o.vert, shared: !!o.shared });

  // Starting figures only: replace with real bids and pricing.
  function flipTemplate() {
    return {
      sf: 1350, garageSf: 0, beds: 3, baths: 2,
      sections: [
        S('Demo and prep', [L('Demo, haul-off and dumpsters', 'ls', 1, 2500), L('Permits', 'ls', 1, 1200)]),
        S('Exterior', [
          L('Roof replacement (architectural shingle)', 'sq', 18, 450),
          L('Exterior paint and wood repair', 'ls', 1, 3500),
          L('Replacement windows', 'ea', 12, 450),
          L('Landscaping and curb appeal', 'ls', 1, 2000)
        ]),
        S('Mechanicals', [
          L('HVAC system replacement', 'ls', 1, 7000),
          L('Plumbing updates', 'ls', 1, 3000),
          L('Electrical updates', 'ls', 1, 2500)
        ]),
        S('Kitchen and baths', [
          L('Kitchen: cabinets, counters, appliances', 'ls', 1, 11000),
          L('Bathroom remodel', 'ea', 2, 5500)
        ]),
        S('Interior finishes', [
          L('LVP flooring, installed', 'psf', 0, 3.75),
          L('Interior paint', 'psf', 0, 2.25),
          L('Drywall repair', 'ls', 1, 1500),
          L('Doors, trim and hardware', 'ls', 1, 2000),
          L('Final clean', 'ls', 1, 500)
        ])
      ],
      fin: {
        price: 120000, closePct: 2, sale: 275000, sellPct: 7, holdCost: 450,
        buildMo: 4, holdMo: 2, loanBasis: 'cost', loanArvPct: 70, loanPurchPct: 90, loanRehabPct: 100,
        rate: 11, points: 2, drawPct: 50, gapPct: 0, gapRate: 12, gapPoints: 2, gapMo: 6,
        contPct: 10, targetMargin: 15, targetPsf: 0
      }
    };
  }

  function devTemplate() {
    return {
      sf: 1456, garageSf: 456, beds: 3, baths: 2, homes: 1, plan: 'Oxford Ranch (84 Lumber)',
      sections: [
        S('Land development (shared across all homes)', [], { shared: true }),
        S('Pre-construction and fees', [
          L('Survey and staking', 'ls', 1, 1200),
          L('Plans, engineering and site plan', 'ls', 1, 1500),
          L('Building permit', 'ls', 1, 3000),
          L('Water and sewer tap fees', 'ls', 1, 6500),
          L('Impact fees', 'ls', 1, 2000),
          L("Builder's risk insurance", 'ls', 1, 800)
        ]),
        S('Site work', [
          L('Clearing and grading', 'ls', 1, 4000),
          L('Erosion control', 'ls', 1, 800),
          L('Driveway and walks', 'ls', 1, 3500),
          L('Utility service lines', 'ls', 1, 3500),
          L('Landscaping and sod', 'ls', 1, 2000),
          L('Temporary power, toilet, gravel', 'ls', 1, 1200)
        ]),
        S('Foundation and framing', [
          L('Foundation (footings and slab)', 'psf', 0, 8),
          L('Framing package (84 Lumber)', 'ls', 1, 24000),
          L('Framing labor', 'psf', 0, 5.5)
        ], { vert: true }),
        S('Exterior shell', [
          L('Roofing', 'psf', 0, 4),
          L('Windows and exterior doors', 'ls', 1, 5500),
          L('Siding, soffit and trim', 'psf', 0, 5),
          L('Garage door', 'ls', 1, 1400)
        ], { vert: true }),
        S('Mechanicals', [
          L('Plumbing', 'psf', 0, 4.5),
          L('HVAC', 'psf', 0, 4),
          L('Electrical', 'psf', 0, 4)
        ], { vert: true }),
        S('Interior', [
          L('Insulation', 'psf', 0, 1.75),
          L('Drywall', 'psf', 0, 3.75),
          L('Interior doors and trim', 'ls', 1, 4200),
          L('Cabinets and countertops', 'ls', 1, 7500),
          L('Flooring', 'psf', 0, 3.5),
          L('Paint, interior and exterior', 'psf', 0, 2.35),
          L('Appliances', 'ls', 1, 3200),
          L('Light fixtures, plumbing fixtures, hardware', 'ls', 1, 2400),
          L('Final clean and punch', 'ls', 1, 800)
        ], { vert: true })
      ],
      fin: {
        price: 30000, closePct: 0, sale: 300000, sellPct: 6, holdCost: 0,
        buildMo: 4, holdMo: 2, loanBasis: 'arv', loanArvPct: 75, loanPurchPct: 0, loanRehabPct: 100,
        rate: 9.5, points: 0, drawPct: 100, gapPct: 100, gapRate: 12, gapPoints: 2, gapMo: 8,
        contPct: 5, targetMargin: 20, targetPsf: 80
      }
    };
  }


  /* ---------- draw schedule ---------- */
  const DRAWS = {
    dev: ['At closing: plans, permits and fees', 'Draw 1: Site work and foundation', 'Draw 2: Framing and dry-in',
      'Draw 3: Rough-ins (plumbing, HVAC, electrical)', 'Draw 4: Insulation, drywall and siding', 'Draw 5: Interior finishes', 'Draw 6: Final completion'],
    flip: ['Draw 1: Demo, permits and rough-ins', 'Draw 2: Roof, exterior and windows', 'Draw 3: Kitchen, baths and interior', 'Draw 4: Final completion']
  };
  const RULES = {
    dev: [[/permit|fee|plan|engineer|survey|insurance|soft cost/, 0], [/landscap|sod|driveway|walk|clean|punch|appliance|fixture|hardware|garage door|final/, 6],
      [/clear|grad|erosion|temporary|utilit|foundation|footing|slab|land development|road|plat|sewer|water/, 1],
      [/fram|roof|window|exterior door|sheath|truss|wrap/, 2], [/plumb|hvac|electric|mechanical/, 3], [/paint/, 5],
      [/insulat|drywall|siding|soffit|brick|stone|exterior/, 4], [/door|trim|cabinet|counter|floor|paint|tile|interior/, 5]],
    flip: [[/landscap|clean|punch|curb|final/, 3], [/kitchen|bath/, 2], [/roof|exterior|window|siding|gutter/, 1],
      [/cabinet|counter|floor|paint|drywall|door|trim|tile|appliance|interior/, 2], [/demo|permit|dumpster|plumb|hvac|electric|mechanical/, 0]]
  };
  function guessDraw(type, secName, desc) {
    const rules = RULES[type] || RULES.flip;
    for (const t of [desc, secName]) {
      const s = String(t || '').toLowerCase();
      if (!s) continue;
      for (const [re, i] of rules) if (re.test(s)) return i;
    }
    return type === 'dev' ? 5 : 2;
  }
  // Fill in draw names and each line's draw where missing. Returns true if anything changed.
  function ensureDraws(e) {
    let ch = false;
    if (!Array.isArray(e.draws) || !e.draws.length) { e.draws = (DRAWS[e.type] || DRAWS.flip).slice(); ch = true; }
    const last = e.draws.length - 1;
    for (const s of e.sections || []) for (const l of s.lines || []) {
      if (typeof l.draw !== 'number' || l.draw < 0) { l.draw = Math.min(last, guessDraw(e.type, s.name, l.desc)); ch = true; }
      else if (l.draw > last) { l.draw = last; ch = true; }
    }
    return ch;
  }
  // Per-home construction budget split by draw; contingency spread in proportion.
  function drawSchedule(e) {
    const F = e.fin || {}, dev = e.type === 'dev';
    const homes = dev ? Math.max(1, Math.round(n(e.homes)) || 1) : 1;
    const names = e.draws && e.draws.length ? e.draws : (DRAWS[e.type] || DRAWS.flip);
    const rows = names.map(name => ({ name, base: 0, items: [] }));
    for (const s of e.sections || []) for (const l of s.lines || []) {
      const amt = lineTotal(l, e) / (dev && s.shared ? homes : 1);
      const i = Math.max(0, Math.min(rows.length - 1, typeof l.draw === 'number' ? l.draw : 0));
      rows[i].base += amt;
      if (l.desc && amt) rows[i].items.push(l.desc);
    }
    const k = 1 + n(F.contPct) / 100;
    const base = rows.reduce((a, r) => a + r.base, 0);
    let cum = 0;
    for (const r of rows) { r.amt = r.base * k; cum += r.amt; r.cum = cum; }
    const total = base * k;
    for (const r of rows) { r.pct = total ? r.amt / total : 0; r.cumPct = total ? r.cum / total : 0; }
    return { rows, base, cont: total - base, total, homes };
  }

  // Give every section and line a fresh id (for copies and templates).
  function reid(sections) {
    return (sections || []).map(s => ({ ...s, id: uid('s'), lines: (s.lines || []).map(l => ({ ...l, id: uid('l') })) }));
  }


  // Deal Desk inputs (for-sale model) built from an estimate. Only the keys an estimate knows about;
  // everything else keeps the Deal Desk's own defaults. Costs go in before contingency, which maps to hcont.
  function dealInputs(e) {
    const F = e.fin || {}, m = calc(e), homes = m.homes, sf = n(e.sf);
    const vertBase = m.secs.filter(s => s.vert && !s.shared).reduce((a, s) => a + s.sub, 0);
    const site = (m.base - vertBase * homes) / homes;
    const r = x => Math.round(x * 100) / 100, p = x => n(x) / 100;
    return {
      units: homes, sf: Math.round(sf) || 1,
      land: Math.round(n(F.price)), land_close: p(F.closePct), dd: 0,
      price: Math.round(n(F.sale)), sell: p(F.sellPct), warr: 0,
      site: Math.round(site), vert: sf ? r(vertBase / sf) : 0, hcont: p(F.contPct),
      soft: 0, impact: 0, ga: Math.round(n(F.holdCost) * homes), taxins: 0,
      pre: 0, build: Math.round(n(F.buildMo)), selloff: Math.round(n(F.holdMo)),
      ltv: F.loanBasis === 'cost' ? (m.sale ? Math.round(m.loan / m.sale * 10000) / 10000 : 0) : p(F.loanArvPct),
      rate: p(F.rate), points: p(F.points), draw: p(F.drawPct),
      target: p(F.targetMargin),
      pl_rate: p(F.gapRate), pl_points: p(F.gapPoints)
    };
  }

  const api = { n, dealInputs, UNITS, lineQty, lineTotal, calc, maxOffer, uid, flipTemplate, devTemplate, reid, DRAWS, guessDraw, ensureDraws, drawSchedule };
  g.Est = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
