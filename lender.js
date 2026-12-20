/* Step One Estimator: lender budget and draw schedule exports (PDF and Excel).
   Libraries load from vendor/ only when an export is asked for. */
{
const E = window.Est, n = E.n;
const COMPANY = 'Step One Development Group';
const TAGLINE = 'Building Homes, Empowering Lives';
const LIBS = {
  jspdf: 'vendor/jspdf.umd.min.js',
  autotable: 'vendor/jspdf.plugin.autotable.min.js',
  xlsx: 'vendor/xlsx.full.min.js'
};
const loaded = {};
function load(src) {
  return loaded[src] || (loaded[src] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => { delete loaded[src]; rej(new Error('Could not load ' + src)); };
    document.head.appendChild(s);
  }));
}
const m2 = v => (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const m0 = v => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
const q = v => (+v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pc = v => (v * 100).toFixed(1) + '%';
const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
const slug = s => (s || 'estimate').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase();

// Everything a lender sees, per home.
function pack(e) {
  E.ensureDraws(e);
  const dev = e.type === 'dev', r = E.calc(e), ds = E.drawSchedule(e), homes = ds.homes;
  const U = Object.fromEntries(E.UNITS.map(([k, t]) => [k, t]));
  const unitName = u => u === 'psf' ? 'Sq ft (living)' : u === 'pgsf' ? 'Sq ft (incl. garage)' : (U[u] || u);
  const items = [];
  for (const s of e.sections || []) for (const l of s.lines || []) {
    const tot = E.lineTotal(l, e);
    if (!tot) continue;
    const draw = e.draws[Math.max(0, Math.min(e.draws.length - 1, l.draw | 0))];
    if (dev && s.shared && homes > 1) items.push({ cat: s.name, desc: `${l.desc || 'Item'} (1 of ${homes} homes)`, qty: 1, unit: 'Share', cost: tot / homes, total: tot / homes, draw });
    else items.push({ cat: s.name, desc: l.desc || 'Item', qty: E.lineQty(l, e), unit: unitName(l.unit), cost: n(l.cost), total: tot, draw });
  }
  const per = homes > 1 ? ' per home' : '';
  const info = [
    ['Borrower', COMPANY],
    ['Property', e.address || ''],
    ['Project', dev ? `New single-family home construction${homes > 1 ? `, ${homes} homes` : ''}` : 'Single-family home renovation'],
  ];
  if (dev && e.plan) info.push(['House plan', e.plan]);
  info.push(['Living area', `${q(n(e.sf))} sq ft${n(e.garageSf) ? ` + ${q(n(e.garageSf))} sq ft garage` : ''}`]);
  if (n(e.beds) || n(e.baths)) info.push(['Bedrooms / baths', `${q(n(e.beds))} / ${q(n(e.baths))}`]);
  info.push([(dev ? 'Land cost' : 'Purchase price') + per, m0(r.price / homes)]);
  info.push(['Construction budget' + per, m0(ds.total)]);
  info.push([(dev ? 'After-build value' : 'After-repair value') + per, m0(r.salePer)]);
  info.push(['Loan amount requested' + per, m0(r.loan / homes)]);
  if (n(e.fin.buildMo)) info.push([dev ? 'Build schedule' : 'Rehab schedule', `${q(n(e.fin.buildMo))} months`]);
  return { e, dev, r, ds, items, info, homes, contPct: n(e.fin.contPct), sf: n(e.sf) };
}

async function pdf(e) {
  await load(LIBS.jspdf); await load(LIBS.autotable);
  const P = pack(e), { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth(), M = 40;
  const gold = [161, 130, 92], char = [28, 28, 28], tint = [243, 234, 217];
  try {
    const b = await (await fetch('logo-pdf.jpg')).blob();
    const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
    doc.addImage(url, 'JPEG', M, 30, 92, 66);
  } catch (x) {
    doc.setFont('times', 'bold'); doc.setFontSize(22); doc.setTextColor(...char); doc.text('STEP ONE', M, 60);
  }
  doc.setFont('times', 'bold'); doc.setFontSize(20); doc.setTextColor(...char);
  doc.text('Construction Budget and Draw Schedule', W - M, 56, { align: 'right' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90);
  doc.text(`${P.e.name || ''}`, W - M, 74, { align: 'right' });
  doc.text(`Prepared ${today()}`, W - M, 88, { align: 'right' });
  doc.setDrawColor(...gold); doc.setLineWidth(1.5); doc.line(M, 106, W - M, 106);

  const base = { margin: { left: M, right: M, bottom: 50 }, styles: { font: 'helvetica', fontSize: 9, cellPadding: 4, textColor: char, lineColor: [225, 220, 210] }, headStyles: { fillColor: char, textColor: [240, 230, 210], fontStyle: 'bold' } };
  doc.autoTable({ ...base, startY: 116, theme: 'plain', body: P.info, columnStyles: { 0: { fontStyle: 'bold', cellWidth: 190, textColor: [90, 90, 90] } } });

  doc.setFont('times', 'bold'); doc.setFontSize(14); doc.setTextColor(...char);
  let y = doc.lastAutoTable.finalY + 22;
  doc.text(`Itemized scope and cost${P.homes > 1 ? ' (per home)' : ''}`, M, y);
  const body = [];
  let cat = null, sub = 0;
  const flush = () => { if (cat != null) body.push([{ content: `${cat} subtotal`, colSpan: 5, styles: { halign: 'right', fontStyle: 'bold' } }, { content: m2(sub), styles: { halign: 'right', fontStyle: 'bold' } }]); };
  for (const it of P.items) {
    if (it.cat !== cat) { flush(); cat = it.cat; sub = 0; body.push([{ content: cat, colSpan: 6, styles: { fillColor: tint, fontStyle: 'bold' } }]); }
    sub += it.total;
    body.push([it.desc, q(it.qty), it.unit, m2(it.cost), it.draw.split(':')[0], m2(it.total)]);
  }
  flush();
  doc.autoTable({
    ...base, startY: y + 8, theme: 'grid',
    head: [['Item', 'Qty', 'Unit', 'Unit cost', 'Draw', 'Total']],
    body,
    columnStyles: { 1: { halign: 'right', cellWidth: 48 }, 2: { cellWidth: 82 }, 3: { halign: 'right', cellWidth: 70 }, 4: { cellWidth: 60 }, 5: { halign: 'right', cellWidth: 78 } },
    didParseCell: d => { if (d.section === 'head' && [1, 3, 5].includes(d.column.index)) d.cell.styles.halign = 'right'; }
  });
  doc.autoTable({
    ...base, startY: doc.lastAutoTable.finalY + 6, theme: 'plain',
    body: [
      ['Subtotal', m2(P.ds.base)],
      [`Contingency (${q(P.contPct)}%)`, m2(P.ds.cont)],
      [{ content: `Total construction budget${P.homes > 1 ? ' per home' : ''}`, styles: { fontStyle: 'bold' } }, { content: m2(P.ds.total), styles: { fontStyle: 'bold' } }],
      ...(P.sf ? [['Cost per sq ft (living area)', m2(P.ds.total / P.sf)]] : [])
    ],
    columnStyles: { 0: { halign: 'right' }, 1: { halign: 'right', cellWidth: 100 } }
  });

  y = doc.lastAutoTable.finalY + 26;
  if (y > doc.internal.pageSize.getHeight() - 160) { doc.addPage(); y = 50; }
  doc.setFont('times', 'bold'); doc.setFontSize(14); doc.text(`Draw schedule${P.homes > 1 ? ' (per home)' : ''}`, M, y);
  doc.autoTable({
    ...base, startY: y + 8, theme: 'grid',
    head: [['Draw', 'Work to be completed', 'Amount', '% of budget', 'Cumulative']],
    body: P.ds.rows.filter(r => r.amt).map(r => [r.name, r.items.join(', '), m2(r.amt), pc(r.pct), pc(r.cumPct)])
      .concat([[{ content: 'Total', styles: { fontStyle: 'bold' } }, '', { content: m2(P.ds.total), styles: { fontStyle: 'bold', halign: 'right' } }, '100.0%', '']]),
    columnStyles: { 0: { cellWidth: 130, fontStyle: 'bold' }, 2: { halign: 'right', cellWidth: 78 }, 3: { halign: 'right', cellWidth: 60 }, 4: { halign: 'right', cellWidth: 60 } }
  });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(100);
  y = doc.lastAutoTable.finalY + 14;
  doc.text(`Contingency is spread across draws in proportion to each draw's cost. Figures are the borrower's estimate and may change with final bids.`, M, y, { maxWidth: W - 2 * M });

  y += 50;
  if (y > doc.internal.pageSize.getHeight() - 80) { doc.addPage(); y = 80; }
  doc.setDrawColor(120); doc.setLineWidth(0.6);
  doc.line(M, y, M + 250, y); doc.line(W - M - 150, y, W - M, y);
  doc.setFontSize(9); doc.setTextColor(80);
  doc.text(`Borrower signature, ${COMPANY}`, M, y + 12); doc.text('Date', W - M - 150, y + 12);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    const H = doc.internal.pageSize.getHeight();
    doc.setFontSize(8); doc.setTextColor(130);
    doc.text(`${COMPANY} · ${TAGLINE}`, M, H - 24);
    doc.text(`Page ${i} of ${pages}`, W - M, H - 24, { align: 'right' });
  }
  return { filename: `${slug(P.e.name)}-lender-budget.pdf`, data: doc.output('arraybuffer') };
}

async function xlsx(e) {
  await load(LIBS.xlsx);
  const X = window.XLSX, P = pack(e);
  const money = '"$"#,##0.00', pct = '0.0%';
  const rows = [
    [COMPANY], ['Construction budget and draw schedule'], [`${P.e.name || ''} · Prepared ${today()}`], [],
    ...P.info.map(([k, v]) => [k, v]), [],
    ['Category', 'Item', 'Qty', 'Unit', 'Unit cost', 'Total', 'Draw']
  ];
  const first = rows.length + 1;
  P.items.forEach((it, i) => {
    const r = first + i;
    rows.push([it.cat, it.desc, { t: 'n', v: +it.qty }, it.unit, { t: 'n', v: it.cost, z: money }, { t: 'n', v: it.total, f: `C${r}*E${r}`, z: money }, it.draw]);
  });
  const last = Math.max(first, rows.length);
  rows.push([]);
  const rs = rows.length + 1;
  rows.push(['', 'Subtotal', '', '', '', { t: 'n', v: P.ds.base, f: `SUM(F${first}:F${last})`, z: money }]);
  const rc = rows.length + 1;
  rows.push(['', 'Contingency', '', '', { t: 'n', v: P.contPct / 100, z: pct }, { t: 'n', v: P.ds.cont, f: `F${rs}*E${rc}`, z: money }]);
  const rt = rows.length + 1;
  rows.push(['', `Total construction budget${P.homes > 1 ? ' per home' : ''}`, '', '', '', { t: 'n', v: P.ds.total, f: `F${rs}+F${rc}`, z: money }]);
  if (P.sf) rows.push(['', 'Cost per sq ft (living area)', { t: 'n', v: P.sf }, 'sq ft', '', { t: 'n', v: P.ds.total / P.sf, f: `F${rt}/C${rows.length + 1}`, z: money }]);
  const ws = X.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 34 }, { wch: 44 }, { wch: 10 }, { wch: 18 }, { wch: 14 }, { wch: 16 }, { wch: 42 }];

  const drows = [['Draw', 'Work to be completed', 'Amount', '% of budget', 'Cumulative']];
  const n0 = 2, nl = P.ds.rows.length + 1, tr = nl + 1;
  P.ds.rows.forEach((d, i) => {
    const r = n0 + i;
    drows.push([d.name, d.items.join(', '),
      { t: 'n', v: d.amt, z: money, f: `SUMIF(Budget!$G$${first}:$G$${last},A${r},Budget!$F$${first}:$F$${last})*(1+Budget!$E$${rc})` },
      { t: 'n', v: d.pct, z: pct, f: `C${r}/$C$${tr}` },
      { t: 'n', v: d.cumPct, z: pct, f: `SUM($C$${n0}:C${r})/$C$${tr}` }]);
  });
  drows.push(['Total', '', { t: 'n', v: P.ds.total, z: money, f: `SUM(C${n0}:C${nl})` }, { t: 'n', v: 1, z: pct }, '']);
  drows.push([], ['Contingency is spread across draws in proportion to each draw\'s cost. Change a quantity, unit cost or draw on the Budget sheet and this schedule updates.']);
  const wd = X.utils.aoa_to_sheet(drows);
  wd['!cols'] = [{ wch: 44 }, { wch: 70 }, { wch: 16 }, { wch: 12 }, { wch: 12 }];

  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, 'Budget');
  X.utils.book_append_sheet(wb, wd, 'Draw schedule');
  return { filename: `${slug(P.e.name)}-lender-budget.xlsx`, data: X.write(wb, { bookType: 'xlsx', type: 'array' }) };
}

window.Lender = { pdf, xlsx, pack };
}
