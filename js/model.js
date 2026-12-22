// Qruplar, fənlər və DİM qaydası ilə balın hesablanması.
// Hər fənn 30 sualdır: 22 qapalı, 4 ədəd (kodlaşdırılan), 1 uyğunluq, 3 yazılı.
export const GROUPS = [
  { id: '1', label: 'I qrup', subs: [
    { id: '1RK', alt: 'RK', subjects: ['Riyaziyyat', 'Fizika', 'Kimya'] },
    { id: '1Rİ', alt: 'Rİ', subjects: ['Riyaziyyat', 'Fizika', 'İnformatika'] }] },
  { id: '2', label: 'II qrup', subs: [{ id: '2', alt: '', subjects: ['Riyaziyyat', 'Coğrafiya', 'Tarix'] }] },
  { id: '3', label: 'III qrup', subs: [
    { id: '3DT', alt: 'DT', subjects: ['Azərbaycan dili', 'Tarix', 'Ədəbiyyat'] },
    { id: '3TC', alt: 'TC', subjects: ['Azərbaycan dili', 'Tarix', 'Coğrafiya'] }] },
  { id: '4', label: 'IV qrup', subs: [{ id: '4', alt: '', subjects: ['Biologiya', 'Kimya', 'Fizika'] }] },
];
export const SUBS = GROUPS.flatMap((g) => g.subs.map((s) => ({ ...s, group: g.id, label: g.label + (s.alt ? ' ' + s.alt : '') })));
export const sub = (id) => SUBS.find((s) => s.id === id);
export const COEF = [1.5, 1.5, 1];
export const N = { c: 22, k: 4, m: 1, w: 3 };
export const LETTERS = 'ABCDE';
export const WVAL = [0, 1 / 3, 1 / 2, 2 / 3, 1];
export const WLAB = ['0', '⅓', '½', '⅔', '1'];
export const VARIANTS = ['A', 'B'];

// 27-ci sual: hər rəqəmə bir və ya bir neçə hərf. Hər sətirdə bir hərf olanda 'acb', əks halda 'ab|c|bd' kimi saxlanılır.
export const mRows = (m) => { const p = (m || '---').includes('|') ? m.split('|') : [...(m || '---')]; return [0, 1, 2].map((i) => (p[i] || '').replace('-', '')); };
export const mStr = (rows) => { const x = rows.map((v) => [...new Set(v)].sort().join('')); return x.some((v) => v.length > 1) ? x.join('|') : x.map((v) => v || '-').join(''); };
export const mToggle = (m, i, L) => { const x = mRows(m).map((v) => v.replace('*', '')); x[i] = x[i].includes(L) ? x[i].replace(L, '') : x[i] + L; return mStr(x); };
export const mText = (m) => mRows(m).map((v, i) => (v ? `${i + 1}-${[...v].join(',')}` : '')).filter(Boolean).join('; ');
export const emptyKey = () => ({ c: '-'.repeat(N.c), k: ['', '', '', ''], m: '---' });
// Açar qrup daxilində fənn adı ilə saxlanılır: I qrupda riyaziyyat və fizika RK və Rİ üçün ortaqdır.
export const getKey = (keys, group, variant, subject) => ({ ...emptyKey(), ...(keys?.[group]?.[variant]?.[subject] || {}) });
export const keyLeft = (k) => [...k.c].filter((x) => x === '-').length + k.k.filter((x) => !x).length + (mRows(k.m).some((v) => !v) ? 1 : 0);
export const keyState = (keys, subId, variant) => {
  const s = sub(subId), left = s.subjects.reduce((n, f) => n + keyLeft(getKey(keys, s.group, variant, f)), 0);
  return left === 0 ? 'full' : left === 81 ? 'empty' : 'part';
};

const num = (v) => (/^-?\d*\.?\d+\.?$/.test(v) ? parseFloat(v) : null);
export const cleanNum = (v) => v.replace(/\s/g, '').replace(/,/g, '.');
export function numOk(given, key) {
  if (key === '*') return true;
  if (!given || given.includes('*')) return false;
  const a = num(cleanNum(given));
  return key.split('/').some((k) => {
    k = cleanNum(k); if (!k) return false;
    const b = num(k);
    return a !== null && b !== null ? Math.abs(a - b) < 1e-9 : cleanNum(given) === k;
  });
}

const r1 = (x) => Math.round((x + 1e-9) * 10) / 10;
export function scoreSubject(a, key, penalty = true) {
  const o = { right: 0, wrong: 0, blank: 0, coded: 0, written: 0, unmarked: 0, noKey: 0, c: [], k: [], m: '' };
  for (let q = 0; q < N.c; q++) {
    const g = a.c[q] || '-', k = key.c[q];
    const r = k === '*' ? 'right' : k === '-' ? 'nokey' : g === '-' ? 'blank' : g === k ? 'right' : 'wrong';
    o.c.push(r); if (r === 'nokey') o.noKey++; else o[r]++;
  }
  for (let q = 0; q < N.k; q++) {
    const g = a.k[q] || '', k = key.k[q];
    const r = !k ? 'nokey' : numOk(g, k) ? 'right' : g ? 'wrong' : 'blank';
    o.k.push(r); if (r === 'right') o.coded++; if (r === 'nokey') o.noKey++;
  }
  o.m = key.m === '***' ? 'right' : mRows(key.m).some((v) => !v) ? 'nokey' : mStr(mRows(a.m)) === mStr(mRows(key.m)) ? 'right' : a.m === '---' ? 'blank' : 'wrong';
  if (o.m === 'right') o.coded++; if (o.m === 'nokey') o.noKey++;
  for (let q = 0; q < N.w; q++) { const w = a.w?.[q]; if (w == null) o.unmarked++; else o.written += WVAL[w]; }
  // DİM: qapalı (düz − səhv/4) × 100/33, mənfi olarsa 0; açıq (kodlaşdırılan + 2 × yazılı) × 100/33
  o.rel = r1((Math.max(0, o.right - (penalty ? o.wrong / 4 : 0)) + o.coded + 2 * o.written) * 100 / 33);
  return o;
}
export function score(exam, res) {
  const s = sub(res.grp), v = res.variant;
  const subjects = s.subjects.map((name, i) => {
    const key = getKey(exam.keys, s.group, v, name);
    const o = scoreSubject(res.answers[i], key, exam.settings?.penalty !== false);
    return { name, key, coef: COEF[i], points: o.rel * COEF[i], ...o };
  });
  const sum = (f) => subjects.reduce((n, x) => n + x[f], 0);
  return { subjects, total: r1(sum('points')), max: 400, right: sum('right'), wrong: sum('wrong'), blank: sum('blank'), unmarked: sum('unmarked'), noKey: sum('noKey') };
}

// "ABCDE...", "1 A, 2 C", "1A 2C" və Wordora üslubunu qəbul edir. Uzun mətndə 23-26 ədəd, 27 uyğunluq da oxunur.
export function parseKey(text, cur, offset = 0) {
  const o = { c: [...cur.c], k: [...cur.k], m: cur.m };
  const t = text.toUpperCase().replace(/[İ]/g, 'I').replace(/(\d),(?=\d)/g, '$1.').trim(); // 12,5 → 12.5
  if (!/\d/.test(t)) { [...t.replace(/[^A-E*]/g, '')].slice(0, N.c).forEach((c, i) => { o.c[i] = c; }); return { ...o, c: o.c.join('') }; }
  // uyğunluq: "27 1ab 2c 3bd", "27) 1-a,b; 2-c; 3-b,d"
  const rest = t.replace(new RegExp(`(^|[,;\\n\\s])${offset + 27}\\s*[).:=\\-–]?\\s*((?:[123]\\s*[-–=:)]?\\s*[A-E](?:[\\s,]*[A-E])*[\\s,;]*){1,3})(?!\\d)`), (all, pre, body) => {
    const x = ['', '', '']; for (const z of body.matchAll(/([123])([^123]*)/g)) x[z[1] - 1] += z[2].replace(/[^A-E]/g, '').toLowerCase();
    if (x.every(Boolean)) o.m = mStr(x); return pre + '\n';
  });
  for (const part of rest.split(/[,;\n]+/)) {
    const bits = part.trim().match(/^(\d{1,2})\s*[).:\-–=]?\s*(.+)$/);
    if (!bits) continue;
    const all = /^\s*\d{1,2}\s*[A-E*](\s+\d{1,2}\s*[A-E*])+\s*$/.test(part) ? [...part.matchAll(/(\d{1,2})\s*([A-E*])/g)].map((m) => [m[1], m[2]]) : [[bits[1], bits[2].trim()]];
    for (const [n, v] of all) {
      const q = +n - offset;
      if (q >= 1 && q <= 22 && /^[A-E*]$/.test(v)) o.c[q - 1] = v;
      else if (q >= 23 && q <= 26) o.k[q - 23] = cleanNum(v).slice(0, 40);
      else if (q === 27) { const l = v.replace(/[^A-E]/g, '').toLowerCase(); if (l.length === 3) o.m = l; }
    }
  }
  return { ...o, c: o.c.join('') };
}
export const fmt = (x) => String(r1(x)).replace('.', ',');
export const fmt2 = (x) => String(Math.round((x + 1e-9) * 100) / 100).replace('.', ',');
export const no5 = (n) => String(n).padStart(5, '0');
export const dateAz = (d) => String(d).slice(0, 10).split('-').reverse().join('.');
