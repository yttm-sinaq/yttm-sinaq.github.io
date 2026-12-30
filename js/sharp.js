// Vərəqin şəklinin aydınlığı və oxunaqlı edilməsi (Node-da da işləyir)
import { CORNERS, CORNER } from './card.js?v=19';
export const GOOD = .5, OKAY = .75; // mm: künc kvadratının kənarı bu qədər yayılıbsa, yazı rahat / birtəhər oxunur
const at = ({ g, w, h }, x, y) => { if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return -1; const i = x | 0, j = y | 0, a = x - i, b = y - j, p = j * w + i; return (g[p] * (1 - a) + g[p + 1] * a) * (1 - b) + (g[p + w] * (1 - a) + g[p + w + 1] * a) * b; };
const mid = (v) => v.sort((a, b) => a - b)[v.length >> 1];
/* Bulanıqlıq, mm. Yazının özünə baxmır: vərəqdəki qara künc kvadratlarının kənarı ağdan qaraya neçə mm-ə keçir.
   Üfüqi və şaquli ayrıca ölçülür, çünki əl tərpənəndə şəkil bir istiqamətdə yayılır. */
export function softness(im, map) {
  const R = 1.5, n = 60, out = [[], []];
  for (const [cx, cy] of CORNERS) for (const ax of [0, 1]) for (const sg of [-1, 1]) {
    const p = []; for (let i = 0; i <= n; i++) { const t = CORNER / 2 - R + 2 * R * i / n; let s = 0, m = 0; for (let k = -4; k <= 4; k++) { const o = k * CORNER * .07, [u, v] = ax ? map(cx + o, cy + sg * t) : map(cx + sg * t, cy + o), z = at(im, u, v); if (z >= 0) { s += z; m++; } } if (!m) break; p.push(s / m); }
    if (p.length <= n) continue;
    const lo = p.slice(0, 9).reduce((a, b) => a + b) / 9, hi = p.slice(-9).reduce((a, b) => a + b) / 9; if (hi - lo < 35) continue;
    const cross = (f) => { const v = lo + (hi - lo) * f; for (let i = 1; i <= n; i++) if (p[i] >= v && p[i - 1] < v) return i - 1 + (v - p[i - 1]) / (p[i] - p[i - 1]); return f < .5 ? 0 : n; };
    out[ax].push((cross(.85) - cross(.15)) * 2 * R / n);
  }
  return out[0].length < 3 || out[1].length < 3 ? 9 : Math.max(mid(out[0]), mid(out[1]));
}
// 1 mm-ə düşən piksel
export const density = (map) => { const [a, b] = map(60, 148), [c, d] = map(150, 148); return Math.hypot(c - a, d - b) / 90; };
/* Düzləndirilmiş vərəqi skaner şəkli kimi edir: kölgə gedir, kağız ağarır, yazı tündləşir. Ağ yer az tutduğu üçün şəkil daha iri saxlanıla bilir. */
export function clean({ d, w, h }, scale) {
  const B = Math.round(4 * scale), gw = Math.ceil(w / B), gh = Math.ceil(h / B), P = new Float32Array(gw * gh), H = new Uint32Array(256);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { H.fill(0); let n = 0; for (let y = j * B; y < Math.min(h, j * B + B); y += 2) for (let x = i * B; x < Math.min(w, i * B + B); x += 2) { H[d[(y * w + x) * 4]]++; n++; } let k = 255, s = 0; while (k > 0 && (s += H[k]) < n * .25) k--; P[j * gw + i] = k; }
  // tünd hissədə (dolu dairə, qara cədvəl) kağızın rəngi qonşulardan götürülür
  const G = new Float32Array(P.length), S = new Float32Array(P.length), near = (A, i, j, r, f) => { const v = []; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < gw && y < gh) v.push(A[y * gw + x]); } return f(v); };
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) G[j * gw + i] = near(P, i, j, 2, (v) => v.sort((a, b) => a - b)[Math.floor(v.length * .7)]);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) S[j * gw + i] = Math.max(40, near(G, i, j, 1, (v) => v.reduce((a, b) => a + b) / v.length));
  const g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = d[i * 4];
  const T = new Uint8Array(1281); for (let i = 0; i <= 1280; i++) { const v = Math.min(1, Math.max(0, (i / 1024 - .16) / .78)); T[i] = Math.round(255 * v ** 1.9); } // solğun karandaş da görünsün
  const I = new Uint16Array(w), A = new Float32Array(w); for (let x = 0; x < w; x++) { const u = Math.min(gw - 1.001, Math.max(0, (x + .5) / B - .5)); I[x] = u; A[x] = u - I[x]; }
  const R = new Float32Array(gw);
  for (let y = 0; y < h; y++) {
    const v = Math.min(gh - 1.001, Math.max(0, (y + .5) / B - .5)), j = v | 0, b = v - j, in2 = y > 1 && y < h - 2; for (let i = 0; i < gw; i++) R[i] = 1024 / (S[j * gw + i] * (1 - b) + S[(j + 1) * gw + i] * b);
    for (let x = 0, p = y * w, k = p * 4; x < w; x++, p++, k += 4) {
      let c = g[p]; if (in2 && x > 1 && x < w - 2) c += .6 * (c - (g[p - 2] + g[p + 2] + g[p - 2 * w] + g[p + 2 * w]) * .25); // kənarları itilə
      const i = I[x], q = c * (R[i] + (R[i + 1] - R[i]) * A[x]); d[k] = d[k + 1] = d[k + 2] = T[q < 0 ? 0 : q > 1280 ? 1280 : q | 0];
    }
  }
  return { d, w, h };
}
