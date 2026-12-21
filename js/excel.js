import { SUBS, score, no5, dateAz } from './model.js';
let lib;
const load = () => lib ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/exceljs.min.js'; s.onload = () => ok(window.ExcelJS); s.onerror = () => { lib = null; no(new Error('Excel hissəsi yüklənmədi, interneti yoxlayın')); }; document.head.append(s); });
const C = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const head = (ws) => { const r = ws.getRow(1); r.font = { bold: true, color: { argb: 'FFFFFFFF' } }; r.fill = C('FF17203A'); r.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; r.height = 34; ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 3 }]; };
const safe = (v) => (/^[=+@-]/.test(v) ? "'" + v : v); // ad düstur kimi oxunmasın
export async function buildWorkbook(ExcelJS, exam, results, who) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'YTTM sınaq nəticələri';
  const rows = results.map((r) => ({ r, sc: score(exam, r), s: who(r.work_no) })).sort((a, b) => b.sc.total - a.sc.total);
  const all = wb.addWorksheet('Hamısı');
  all.columns = [['Yer', 6], ['İş nömrəsi', 11], ['Ad, soyad', 32], ['Siyahı', 18], ['Sinif', 7], ['Qrup', 12], ['Variant', 9], ['Düz', 7], ['Səhv', 7], ['Boş', 7], ['Ümumi bal (400)', 13], ['Qeyd', 30]].map(([header, width]) => ({ header, width }));
  const note = (x) => [x.sc.unmarked ? 'yazılı tam yoxlanmayıb' : '', x.sc.noKey ? 'cavab açarı natamamdır' : ''].filter(Boolean).join(', ');
  rows.forEach((x, i) => all.addRow([i + 1, no5(x.r.work_no), safe(x.s?.full_name || ''), safe(x.s?.list || ''), x.r.sinif, SUBS.find((s) => s.id === x.r.grp).label, x.r.variant, x.sc.right, x.sc.wrong, x.sc.blank, x.sc.total, note(x)]));
  head(all); all.getColumn(11).numFmt = '0.0'; all.getColumn(11).font = { bold: true }; all.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  for (const g of SUBS) {
    const rs = rows.filter((x) => x.r.grp === g.id); if (!rs.length) continue;
    const ws = wb.addWorksheet(g.label);
    ws.columns = [['Yer', 6], ['İş nömrəsi', 11], ['Ad, soyad', 32], ['Variant', 9], ...g.subjects.flatMap((f) => [[`${f}: düz`, 11], [`${f}: səhv`, 11], [`${f}: boş`, 11], [`${f}: kodlaşdırılan (5)`, 14], [`${f}: yazılı (3)`, 11], [`${f}: nisbi bal`, 12]]), ['Ümumi bal (400)', 13]].map(([header, width]) => ({ header, width }));
    rs.forEach((x, i) => ws.addRow([i + 1, no5(x.r.work_no), safe(x.s?.full_name || ''), x.r.variant, ...x.sc.subjects.flatMap((s) => [s.right, s.wrong, s.blank, s.coded, Math.round(s.written * 100) / 100, s.rel]), x.sc.total]));
    head(ws); ws.getRow(1).height = 48;
    const wa = wb.addWorksheet(`${g.label} cavablar`);
    wa.columns = [{ header: 'İş nömrəsi', width: 11 }, { header: 'Ad, soyad', width: 32 }, { header: 'Variant', width: 9 }, ...[...Array(90)].map((_, i) => ({ header: String(i + 1), width: i % 30 > 21 ? 9 : 4.5 }))];
    for (const x of rs) {
      const v = [], st = [];
      x.sc.subjects.forEach((s, i) => { const a = x.r.answers[i];
        [...a.c].forEach((c, q) => { v.push(c === '-' ? '' : c); st.push(s.c[q]); }); a.k.forEach((k, q) => { v.push(k); st.push(s.k[q]); });
        v.push(a.m === '---' ? '' : [...a.m].map((c, r) => `${r + 1}${c}`).join(' ')); st.push(s.m);
        a.w.forEach((w) => { v.push(w == null ? '' : ['0', '1/3', '1/2', '2/3', '1'][w]); st.push(''); }); });
      const row = wa.addRow([no5(x.r.work_no), safe(x.s?.full_name || ''), x.r.variant, ...v]);
      st.forEach((s, i) => { const c = row.getCell(i + 4); c.alignment = { horizontal: 'center' }; if (s === 'right') c.fill = C('FFBDEBCF'); if (s === 'wrong') c.fill = C('FFF7BFBF'); });
    }
    head(wa);
  }
  return wb;
}
export async function exportExcel(exam, results, who) {
  const wb = await buildWorkbook(await load(), exam, results, who);
  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${exam.title} ${dateAz(exam.exam_date)}`.replace(/[^\p{L}\p{N} ._-]/gu, ' ') + '.xlsx' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
