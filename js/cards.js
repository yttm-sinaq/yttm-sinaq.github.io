// Cavab kartı və yazılı vərəqlər PDF kimi brauzerin özündə hazırlanır. Kart hamı üçün eynidir: kimin olduğu iş nömrəsindən bilinir.
import { layout, COL, CW, ROW0, ROWP, rowsIn, rowPos, codeBits, CODE, HEAD, BLOK_DOT, BLOK_SHEETS, BLOK_SETS } from './bcard.js?v=14';
import { KINDS, kindOf, runs } from './model.js?v=6';
let lib; const js = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { lib = null; no(new Error('PDF hissəsi yüklənmədi, interneti yoxlayın')); }; document.head.append(s); });
const load = () => lib ||= (async () => { await Promise.all([js('vendor/pdf-lib.min.js'), js('vendor/fontkit.min.js')]); const f = (n) => fetch(`fonts/${n}.ttf`).then((r) => r.arrayBuffer()); return { P: window.PDFLib, kit: window.fontkit, f: await f('kart'), b: await f('kart-b') }; })();
const MM = 72 / 25.4;
// blok: ön üz hazır PDF-dən (src) götürülür, set: 3 və ya 4 səhifəlik kart
export async function buildCards(L, exam, { src, set = 3 } = {}) {
  const { P } = L, blok = kindOf(exam) === 'blok', doc = await P.PDFDocument.create(); doc.registerFontkit(L.kit); doc.setTitle(`Cavab kartı, ${KINDS[kindOf(exam)].short}`);
  const F = await doc.embedFont(L.f, { subset: false }), B = await doc.embedFont(L.b, { subset: false }), G = blok ? { head: HEAD } : layout(exam), K = P.rgb(0, 0, 0), gray = (v) => P.rgb(v, v, v), H = 297;
  let pg; const Y = (y) => (H - y) * MM;
  const text = (t, x, y, s, { f = F, c = K, a = 'l' } = {}) => { const w = f.widthOfTextAtSize(t, s); pg.drawText(t, { x: x * MM - (a === 'c' ? w / 2 : a === 'r' ? w : 0), y: Y(y), size: s, font: f, color: c }); };
  const rect = (x, y, w, h, { fill, line = .25, c = K } = {}) => pg.drawRectangle({ x: x * MM, y: Y(y + h), width: w * MM, height: h * MM, ...(fill ? { color: fill } : {}), ...(line ? { borderWidth: line * MM, borderColor: c } : {}) });
  const line = (x0, y0, x1, y1, w = .2, c = gray(.72)) => pg.drawLine({ start: { x: x0 * MM, y: Y(y0) }, end: { x: x1 * MM, y: Y(y1) }, thickness: w * MM, color: c });
  const circ = ([x, y, r], t, s, on) => { pg.drawCircle({ x: x * MM, y: Y(y), size: (r - .12) * MM, borderWidth: .24 * MM, borderColor: K, ...(on ? { color: K } : {}) }); if (t && !on) text(t, x, y + s * .125, s, { a: 'c', c: gray(.38) }); };
  const base = (page) => {
    pg = doc.addPage([210 * MM, H * MM]); for (const [x, y] of [[6, 6], [199.4, 6], [199.4, 286.4], [6, 286.4]]) rect(x, y, 4.59, 4.59, { fill: K, line: 0 });
    codeBits(page).forEach((b, i) => circ(CODE[i], '', 0, b)); if (blok) circ(BLOK_DOT, '', 0, true);
  };
  const head = (page, title) => {
    base(page); text(title, 14, 19.5, 15, { f: B }); text(blok ? 'Blok sınağı' : KINDS[kindOf(exam)].name.split(' (')[0], 14, 25, 9, { c: gray(.3) });
    rect(COL[0], 29, 145, 11.5, { line: .3 }); text('Ad, soyad', 14, 36, 8.5, { f: B }); line(33, 37.6, 152, 37.6, .2, gray(.45));
    rect(158.9, 13, 39.8, 52, { line: .3 }); text('İş nömrəsi', 178.8, 18, 8.5, { f: B, a: 'c' });
    G.head.no.forEach((c) => { rect(c[0][0] - 2.9, 20, 5.8, 7, { line: .25 }); c.forEach((o, n) => circ(o, String(n), 6)); });
  };
  const front = () => {
    head(1, 'CAVAB KARTI'); rect(COL[0], 43.5, 36, 11, { line: .3 }); text('Variant', 14, 50.2, 8.5, { f: B }); G.front.variant.forEach((o, i) => circ(o, 'AB'[i], 9));
    rect(49.6, 43.5, 106.7, 11, { line: .3 }); text('Düzgün:', 52.5, 50.2, 8.5); circ([70, 49, 2.2], '', 0, true); text('Səhv:', 78, 50.2, 8.5);
    circ([90.5, 49, 2.2]); line(89.2, 47.7, 91.8, 50.3, .35, K); line(91.8, 47.7, 89.2, 50.3, .35, K); circ([97.5, 49, 2.2]); line(96.2, 49, 97.2, 50.2, .35, K); line(97.2, 50.2, 99.2, 47.6, .35, K); circ([104.5, 49, 2.2]); pg.drawCircle({ x: 104.5 * MM, y: Y(49), size: .7 * MM, color: K });
    text('Dairəni tam qaralayın', 111, 50.2, 8.5); text('İş nömrənizi sağdakı xanalara yazın və altındakı dairələri qaralayın.', 14, 61, 8.5, { c: gray(.25) });
    G.S.forEach((s, i) => {
      rect(COL[i], 69, CW, 98, { line: .3 }); rect(COL[i], 69, CW, 7, { fill: gray(.9), line: .3 }); text(s.name, COL[i] + CW / 2, 73.9, 10, { f: B, a: 'c' });
      for (let q = 1; q <= s.n; q++) { const p = rowPos(i, s.n, q), c = s.c.indexOf(q); text(String(q), p.x - 3.1, p.y + 1, 7.5, { f: B, a: 'r', c: c < 0 ? gray(.5) : K });
        if (c >= 0) G.front.subjects[i].c[c].forEach((o, j) => circ(o, 'ABCDE'[j], 6.5)); else text(s.k.includes(q) || q === s.t ? 'aşağıda' : 'yazılı vərəqdə', p.x - 1.4, p.y + 1, 7, { c: gray(.45) }); }
      line(COL[i] + 30.4, ROW0 - 4, COL[i] + 30.4, ROW0 + (rowsIn(s.n) - 1) * ROWP + 3, .15, gray(.8));
    });
    const any = G.S.some((s) => s.k.length); if (any) { rect(COL[0], 170, 187.4, 60.5, { line: .3 }); }
    G.S.forEach((s, i) => { const g = G.front.subjects[i].k; if (!g.length) return; const x0 = g[0][0][0][0] - 2.1; text(s.set ? `${s.name}: seçdiyiniz rəqəmlər` : `${s.name}: cavabı rəqəmlə yazıb qaralayın («.» kəsrdir)`, x0, 174.6, 8, { f: B });
      if (i && G.S.slice(0, i).some((z) => z.k.length)) line(x0 - 1.4, 171, x0 - 1.4, 229.5, .25, gray(.5));
      g.forEach((c, k) => { text(String(s.k[k]), c[0][0][0] - 2.1, 179.4, 8.5, { f: B }); c.forEach((col) => { rect(col[0][0] - 2.1, 181, 4.2, 6.6, { line: .22 }); col.forEach((o, d) => circ(o, d < 10 ? String(d) : '.', 5.4)); }); }); });
    G.S.forEach((s, i) => { if (!s.t) return; rect(COL[0], 232.5, 187.4, 10, { line: .3 }); text(`${s.name}, ${s.t}-ci sual`, 14, 236.7, 8, { f: B }); text('Hər fikir üçün A və ya B', 14, 240.4, 7.5, { c: gray(.3) }); G.front.subjects[i].t.forEach((r, k) => { text(`${s.t}.${k + 1}`, r[0][0] - 3.2, 238.6, 8, { f: B, a: 'r' }); r.forEach((o, j) => circ(o, 'AB'[j], 6.5)); }); });
    const y = 247.5; rect(COL[0], y - 1, 187.4, 34, { line: .3 }); [`Qələm və ya qara karandaşla yazın. Bir sualda yalnız bir dairə qaralayın.`, ...G.S.filter((s) => s.w.length).map((s) => `${s.name}: ${runs(s.w)} ${s.e ? 'yazı işidir' : 'sualları yazılıdır'}, cavabı «${s.name}» vərəqinə yazın.`), 'Künclərdəki qara kvadratların üstünə yazmayın, kartı bükməyin.'].forEach((t, i) => text(t, 15, y + 5 + i * 5.6, 9));
  };
  const sheet = (h) => {
    const s = blok ? {} : G.S[h.s]; head(h.page, blok ? h.name : s.name + (h.part ? `, ${h.part[0]}-${[, 'ci', 'ci', 'cü'][h.part[0]] || 'cü'} vərəq` : ''));
    text(s.e ? 'Yazı işi. Mətni yalnız xəttlərin üstündə yazın.' : 'Yazılı cavablar. Hər cavabı öz çərçivəsində yazın, kənara çıxmayın.', 14, 47.5, 9); text('İş nömrənizi bu vərəqdə də yazın və dairələrini qaralayın.', 14, 53.2, 9, { c: gray(.3) });
    for (const b of h.boxes) { rect(b.x, b.y, b.w, b.h, { line: .3 }); text(`Sual ${b.n}`, b.x + 2.6, b.y + 5.2, 9.5, { f: B }); if (s.id !== 'm') for (let y = b.y + 14; y < b.y + b.h - 2; y += s.e ? 9 : 8) line(b.x + 3, y, b.x + b.w - 3, y, .15); else line(b.x + 3, b.y + b.h - 5, b.x + b.w - 3, b.y + b.h - 5, .15), text('Cavab:', b.x + 3, b.y + b.h - 6.2, 8.5, { f: B }); }
  };
  if (blok) { const [a] = await doc.embedPdf(src, [0]), g = doc.addPage([a.width, a.height]); g.drawPage(a, { x: 0, y: 0 }); BLOK_SETS[set].forEach((p) => sheet(BLOK_SHEETS.find((h) => h.page === p))); }
  else { front(); G.sheets.forEach(sheet); }
  return doc.save();
}
export async function openCards(exam, set) {
  const L = await load(), blok = kindOf(exam) === 'blok', src = blok && await fetch('cavab-karti.pdf?v=3').then((r) => { if (!r.ok) throw new Error('Kart yüklənmədi, interneti yoxlayın'); return r.arrayBuffer(); }), url = URL.createObjectURL(new Blob([await buildCards(L, exam, { src, set })], { type: 'application/pdf' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `Cavab kartı ${KINDS[kindOf(exam)].short}${blok ? `, ${set} səhifə` : ''}.pdf` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000);
}
