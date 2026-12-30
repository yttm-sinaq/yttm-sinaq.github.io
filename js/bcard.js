// Kartların və yazılı vərəqlərin həndəsəsi, mm. Blok və 11-ci sinif kartı müəllimin PDF-idir (kart.js), 9-cu sinfin kartını sayt özü çəkir.
import { specs } from './model.js?v=9';
import { CARD } from './card.js';
import { BASE } from './bbase.js?v=19';
import { BLOK_HEAD, BLOK_BOX, KART11, KART11_HEAD, KART11_BOX, KARTY, KARTY_HEAD, KARTY_BOX } from './kart.js?v=19';
const NO = CARD.no.map((c) => c.map(([x, y, r], d) => [x, y, r, BASE['d' + d] ?? .1]));
export const COL = [11.3, 74.6, 137.9], CW = 60.8, ROW0 = 86.4, ROWP = 5.5;
const ring = (x, y, r, k) => [x, y, r, BASE[k] ?? .1];
export const rowsIn = (n) => Math.ceil(n / 2);
export const rowPos = (i, n, q) => { const h = rowsIn(n), z = q > h ? 1 : 0; return { x: COL[i] + (z ? 38.87 : 8.46), y: ROW0 + (q - 1 - (z ? h : 0)) * ROWP }; };
export const CODE = [138, 143, 148, 153].map((x) => [x, 15.6, 1.9, 0]);
export const BLOK_DOT = [133, 15.6, 1.9, 0]; // yalnız blokun yazılı vərəqlərində qaradır ki, buraxılış vərəqi ilə qarışmasın
export const codeBits = (p) => { const b = [p >> 2 & 1, p >> 1 & 1, p & 1]; return [...b, (b[0] + b[1] + b[2] + 1) % 2]; };
// yazılı vərəqlər: hər fənnin sualları qutulara bölünür
const BOX = { x0: 11.3, x1: 198.7, y0: 71, y1: 284, gap: 2.4 };
function sheetsOf(S) {
  const n = S.w.length; if (!n) return [];
  const [cols, rows] = S.e ? [1, 1] : S.id === 'm' ? [2, 2] : n <= 4 ? [1, n] : [2, Math.ceil(n / 2)], per = cols * rows, out = [];
  for (let a = 0; a < n; a += per) {
    const w = (BOX.x1 - BOX.x0 - (cols - 1) * BOX.gap) / cols, h = (BOX.y1 - BOX.y0 - (rows - 1) * BOX.gap) / rows;
    // suallar sütun-sütun yox, soldan sağa düzülür
    out.push(S.w.slice(a, a + per).map((q, i) => ({ q: a + i, n: q, x: BOX.x0 + (i % cols) * (w + BOX.gap), y: BOX.y0 + Math.floor(i / cols) * (h + BOX.gap), w, h })));
  }
  return out;
}
const cache = new Map();
export function layout(exam) {
  const S = specs(exam, 'B'), id = JSON.stringify([exam.settings?.kind, exam.settings?.w, exam.settings?.names]); if (cache.has(id)) return cache.get(id);
  if (exam.settings?.kind === 'b11n') { // müəllimin kartı
    const cs = KART11.c.map((c) => [...c]), front = { no: KART11.no, variant: KART11.variant, sinif: KART11.sinif, code: KART11.code, subjects: S.map((s, i) => ({ c: cs[i], k: i === 1 ? KART11.k : [], t: [], w: [], m: [] })), wn: S.map((s) => s.w.length) };
    const at = [0, 0, 0], sheets = [[2, 0], [3, 1], [4, 1], [5, 2]].map(([page, s]) => ({ s, page, part: s === 1 ? [page - 2, 2] : null, boxes: KART11_BOX[page].map(([x, y, w, h]) => { const q = at[s]++; return { q, n: S[s].w[q], x, y, w, h }; }) }));
    const o = { S, front, sheets, head: KART11_HEAD }; cache.set(id, o); return o;
  }
  if (exam.settings?.kind === 'b11y') { // müəllimin 30 dekabr kartı
    const front = { no: KARTY.no, variant: KARTY.variant, sinif: KARTY.sinif, code: KARTY.code, subjects: S.map((_, i) => ({ c: KARTY.c[i], k: i === 2 ? KARTY.k : [], t: i ? [] : KARTY.t, w: [], m: [] })), wn: S.map((s) => s.w.length) };
    const at = [0, 0, 0], sheets = [[5, 0], [2, 1, 1], [6, 1, 2], [3, 2, 1], [4, 2, 2]].map(([page, s, part]) => ({ s, page, part: part ? [part, 2] : null, boxes: KARTY_BOX[page].map(([x, y, w, h]) => { const q = at[s]++; return { q, n: S[s].w[q], x, y, w, h }; }) }));
    const o = { S, front, sheets, head: KARTY_HEAD }; cache.set(id, o); return o;
  }
  let g = 0; const front = { no: NO, variant: [ring(31.04, 49, 2.822, 'VA'), ring(38.81, 49, 2.822, 'VB')], code: CODE, subjects: S.map((s, i) => ({
    c: s.c.map((q) => { const p = rowPos(i, s.n, q); return [...'ABCDE'].map((L, j) => ring(p.x + j * 4.586, p.y, 1.87, L)); }),
    k: s.k.map(() => { const x0 = 16.4 + g++ * 23.2; return [0, 1, 2, 3, 4].map((c) => [...Array(11)].map((_, d) => ring(x0 + c * 4.25, 191 + d * 3.62, 1.517, 'k' + d))); }),
    t: s.t.length ? [0, 1, 2, 3].map((r) => ['A', 'B'].map((L, j) => ring(66 + r * 32 + j * 5.2, 237.5, 1.87, L))) : [], w: [], m: [] })), wn: S.map((s) => s.w.length) };
  const sheets = S.flatMap((s, i) => { const p = sheetsOf(s); return p.map((boxes, j) => ({ s: i, boxes, part: p.length > 1 ? [j + 1, p.length] : null })); }).map((x, i) => ({ ...x, page: i + 2 }));
  const o = { S, front, sheets, head: HEAD }; cache.set(id, o); return o;
}
// blokun yazılı vərəqləri: 5, 6, 4 (hər fənnə bir vərəq). 3 yalnız 27 dekabrda çap olunmuş köhnə kartdadır
const full = (s) => { const h = (BOX.y1 - BOX.y0 - 2 * BOX.gap) / 3; return [0, 1, 2].map((q) => ({ s, q, n: s * 30 + 28 + q, x: BOX.x0, y: BOX.y0 + q * (h + BOX.gap), w: BOX.x1 - BOX.x0, h })); };
const mine = (s) => BLOK_BOX.map(([x, y, w, h], q) => ({ s, q, n: s * 30 + 28 + q, x, y, w, h }));
const half = (s, z) => full(s).map((b) => { const w = (b.w - BOX.gap) / 2; return { ...b, w, x: b.x + z * (w + BOX.gap) }; });
export const BLOK_SHEETS = [{ page: 3, name: 'Yazılı 28–30, 58–60', boxes: [...half(0, 0), ...half(1, 1)] }, { page: 4, name: 'Yazılı 88–90', boxes: mine(2) }, { page: 5, name: 'Yazılı 28–30', boxes: mine(0) }, { page: 6, name: 'Yazılı 58–60', boxes: mine(1) }];
export const HEAD = { no: NO, code: CODE };
/* vərəqin tanınması üçün başlıqlar: iş nömrəsi cədvəli və səhifə işarəsi. pages: işarə → səhifə (müəllimin blok kartında öz işarələri var) */
export const HEADS = {
  blok: [{ ...BLOK_HEAD, pages: { '0111': 5, '0011': 6, 1000: 4 } }, { ...HEAD, dot: BLOK_DOT }],
  b11n: [KART11, KART11_HEAD],
  b11y: [KARTY, KARTY_HEAD].map((h) => ({ ...h, pages: { '0010': 1, 1011: 5, '0100': 2, 1100: 6, '0111': 3, 1000: 4 } })), // müəllim 2-ci Azərbaycan dili vərəqinə 1100 qoyub
  std: [{ ...HEAD, dot: BLOK_DOT }],
};
export const headsOf = (kind) => HEADS[kind] || HEADS.std;
// i-ci fənnin q-cu yazılı cavabı hansı səhifənin hansı qutusundadır; have: şagirdin yüklənmiş səhifələri
export function boxOf(exam, s, q, have = []) {
  if (!exam.settings?.kind || exam.settings.kind === 'blok') { const c = BLOK_SHEETS.map((h) => ({ page: h.page, box: h.boxes.find((b) => b.s === s && b.q === q) })).filter((x) => x.box); return c.find((x) => have.includes(x.page)) || c.find((x) => x.page > 3) || c[0]; }
  const h = layout(exam).sheets.find((x) => x.s === s && x.boxes.some((b) => b.q === q)); return h && { page: h.page, box: h.boxes.find((b) => b.q === q) };
}
