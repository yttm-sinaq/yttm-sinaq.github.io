// Nəticə vərəqi: DİM-in nəticə səhifəsi kimi cədvəl. Ekranda da, çapda da eyni görünür. Düz cavab yaşıl, səhv qırmızı.
import { score, fmt, fmt2, no5, dateAz, sub, mRows, isB, wLab, wVal } from './model.js?v=9';
import { esc } from './view.js?v=19';
const LAB = { c: 'qapalı testlər', k: 'açıq testlər', m: 'uyğunluq', t: 'doğru/yanlış', w: 'yazı işləri' }, R = { right: '+', wrong: '–', blank: '', half: '½', nokey: '?' }, CL = { right: 'g', wrong: 'r', half: 'h', blank: '', nokey: '' };
const gcd = (a, b) => (b ? gcd(b, a % b) : a), frac = (d) => { const g = gcd(100, d); return `${100 / g}/${d / g}`; };
const rows3 = (m) => mRows(m).map((v, i) => (v ? `${i + 1}${v}` : '')).filter(Boolean).join('<br>');
// bir fənnin sütunları sual nömrəsi sırası ilə: [növ, nömrə, açar, cavab, nəticə, rəng, en]
function cols(s, a) {
  const S = s.S, o = [], st = '<b class="st">★</b>';
  S.c.forEach((n, q) => { const g = a.c?.[q] || '-', k = s.key.c[q]; o.push(['c', n, k === '-' ? '' : k === '*' ? st : k, g === '-' ? '' : g === '*' ? '2' : g, R[s.c[q]], CL[s.c[q]], 1]); });
  S.k.forEach((n, q) => o.push(['k', n, s.key.k[q] === '*' ? st : esc(s.key.k[q]).replace(/\//g, '<wbr>/'), esc(a.k?.[q] || ''), R[s.k[q]], CL[s.k[q]], 1.9]));
  if (S.m) o.push(['m', S.m, s.key.m === '***' ? st : rows3(s.key.m), rows3(a.m), R[s.m], CL[s.m], 1.9]);
  S.t.forEach((n, j) => { const z = (t) => (t || '').slice(j * 4, j * 4 + 4); o.push(['t', n, z(s.key.t).replace(/-/g, '').replace(/\*/g, '★'), z(a.t).replace(/-/g, '·'), R[s.t[j]], CL[s.t[j]], 2.1]); });
  S.w.forEach((n, q) => { const v = a.w?.[q], star = s.key.w[q] === '*', x = star ? 1 : v == null ? null : wVal(S, v) / (S.e ? 5 : 1), t = star ? '★' : v == null ? '' : wLab(S)[v]; o.push(['w', n, '', t, t, x == null ? '' : x > .99 ? 'g' : x > 0 ? 'h' : 'r', 1.15]); });
  return o.sort((x, y) => x[1] - y[1]);
}
function table(s, a, blok) {
  const S = s.S, C = cols(s, a), sum = C.reduce((n, c) => n + c[6], 0), sp = []; for (const c of C) { const l = sp[sp.length - 1]; if (l && l[0] === c[0]) l[1]++; else sp.push([c[0], 1]); }
  const open = S.k.length + (S.m ? 1 : 0) + S.t.length, all = [...s.k, ...(S.m ? [s.m] : []), ...s.t], cnt = (v) => all.filter((x) => x === v).length, td = (i, row) => C.map((c) => `<td class="${c[0] === 'w' ? 'w' : ''} ${row === 'k' ? '' : c[5]}">${c[i]}</td>`).join('');
  const f = `(${blok ? (S.pen ? 'Dq – Sq/4' : 'Dq') : 'Dq'}${open ? ' + Da' : ''}${S.w.length ? ` + ${S.e ? '' : '2×'}Ny` : ''}) × ${frac(S.div)}`, un = S.w.length && s.unmarked;
  return `<div class="nv-s"><h3>${esc(s.name)}</h3><table class="nv-q"><colgroup><col style="width:12%">${C.map((c) => `<col style="width:${(88 * c[6] / sum).toFixed(3)}%">`).join('')}</colgroup><thead><tr><th class="l"></th>${sp.map(([k, n]) => `<th colspan="${n}">${n < 2 && k === 'm' ? 'uyğ.' : n < 2 && k === 't' ? 'd/y' : n < 2 && k === 'w' ? 'yazı' : k === 'k' && n < 2 ? 'açıq' : LAB[k]}</th>`).join('')}</tr></thead><tbody>
    <tr><th class="l">Sual №</th>${C.map((c) => `<td class="n">${c[1]}</td>`).join('')}</tr><tr><th class="l">Doğru cavab</th>${td(2, 'k')}</tr><tr><th class="l">Cavab</th>${td(3)}</tr><tr><th class="l">Nəticə</th>${td(4)}</tr></tbody></table>
  <table class="nv-b"><thead><tr><th colspan="3">Qapalı testlər</th>${open ? '<th colspan="3">Açıq testlər</th>' : ''}${S.w.length ? '<th rowspan="2">Yazı işi üzrə<br>bal (Ny)</th>' : ''}<th rowspan="2">Nisbi bal<br><span>${f}</span></th>${blok ? '<th rowspan="2">Əmsal</th><th rowspan="2">Bal</th>' : ''}</tr><tr><th>düz (Dq)</th><th>səhv${blok ? ' (Sq)' : ''}</th><th>imtina</th>${open ? '<th>düz (Da)</th><th>səhv</th><th>imtina</th>' : ''}</tr></thead>
    <tbody><tr><td>${s.right}</td><td>${s.wrong}</td><td>${s.blank}</td>${open ? `<td>${fmt(s.coded)}</td><td>${cnt('wrong')}</td><td>${cnt('blank')}</td>` : ''}${S.w.length ? `<td>${un === S.w.length ? 'yoxlanmayıb' : fmt2(s.written) + (un ? `<small> (${un} qalıb)</small>` : '')}</td>` : ''}<td><b>${fmt(s.rel)}</b></td>${blok ? `<td>${fmt(s.coef)}</td><td><b>${fmt2(s.points)}</b></td>` : ''}</tr></tbody></table></div>`;
}
/* who: {name, teacher, school} */
export function report(exam, res, who = {}) {
  const sc = score(exam, res), blok = !isB(exam), lang = sc.subjects.find((s) => s.S.id === 'x')?.name;
  // buraxılışda sıra DİM-dəki kimidir: xarici dil, tədris dili, riyaziyyat
  const order = blok ? [0, 1, 2] : ['x', 'a', 'm'].map((id) => sc.subjects.findIndex((s) => s.S.id === id));
  const info = [['Sinif', res.sinif], ['Qrup', blok ? sub(res.grp).label : ''], ['Xarici dil', blok ? '' : lang], ['Variant', res.variant], ['İş nömrəsi', no5(res.work_no)], ['İmtahanın tarixi', dateAz(exam.exam_date)], ['Məktəb', who.school], ['Müəllim', who.teacher]].filter((x) => x[1]);
  return `<section class="nv"><div class="nv-w"><header><b>YTTM SINAQ NƏTİCƏLƏRİ</b><p>${esc(exam.title)}: imtahanın nəticəsi və cavab vərəqinin təsviri</p><h2>${esc(who.name || 'İş nömrəsi ' + no5(res.work_no))}</h2></header>
  <p class="nv-i">${info.map(([k, v]) => `<span>${k}: <b>${esc(v)}</b></span>`).join(' ')}</p>${order.map((i) => table(sc.subjects[i], res.answers[i] || {}, blok)).join('')}
  <p class="nv-t">Ümumi bal: <b>${fmt(sc.total)}</b> <span>/ ${sc.max}</span></p>${sc.subjects.some((s) => [s.key.c, s.key.t, ...s.key.k, s.key.m, ...s.key.w].some((x) => String(x).includes('*'))) ? '<p class="nv-n">★ sualın özü səhvdir, hamıya düz sayılır.</p>' : ''}</div></section>`;
}
