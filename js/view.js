// Ortaq görünüşlər: nəticə kartı (düz yaşıl, səhv qırmızı) və bal xülasəsi
import { LETTERS, WLAB, N, fmt, fmt2, no5, sub, score, mRows } from './model.js?v=5';
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function summary(sc) {
  return `<div class="score"><span class="big num">${fmt(sc.total)}</span><span class="mut">/ ${sc.max} bal</span></div>
  <div class="d40" role="img" aria-label="${fmt(sc.total)} bal, 400-dən">${[...Array(40)].map((_, i) => `<i style="--i:${i};--f:${Math.max(0, Math.min(1, sc.total / 10 - i)).toFixed(2)}"></i>`).join('')}</div>
  <div class="subs">${sc.subjects.map((s) => `<div><div class="row sp"><b>${esc(s.name)}</b><b class="num">${fmt(s.rel)}</b></div><i class="sb2" style="--w:${Math.max(0, Math.min(100, s.rel)).toFixed(1)}%"></i>
    <div class="sm mut num">Düz ${s.right}, səhv ${s.wrong}, boş ${s.blank}<br>Kodlaşdırılan ${s.coded}/5, yazılı ${s.unmarked === 3 ? 'yoxlanmayıb' : fmt(Math.round(s.written * 100) / 100) + '/3'}<br>Əmsal ${fmt(s.coef)} → ${fmt2(s.points)} bal</div></div>`).join('')}</div>`;
}
// edit: müəllim dairəyə toxunub oxunan cavabı düzəldə bilir
export function cardView(exam, res, edit = false) {
  const sc = score(exam, res), T = edit ? 'button' : 'span';
  const o = (cls, txt, d) => `<${T} class="o ${cls}"${edit ? ` type="button" data-e="${d}"` : ''}>${txt}</${T}>`;
  return sc.subjects.map((s, i) => {
    const a = res.answers[i], off = i * 30;
    const closed = [...Array(N.c)].map((_, q) => {
      const g = a.c[q], k = s.key.c[q], st = s.c[q];
      return `<div class="q"><span>${off + q + 1}</span>${[...LETTERS].map((L) => {
        let c = ''; if (g === L) c = st === 'right' ? 'g' : st === 'nokey' ? 'n' : 'r'; else if (k === L) c = 'a';
        return o(c, L, `c.${i}.${q}.${L}`);
      }).join('')}${g === '*' ? '<span class="tag bad">2 cavab</span>' : ''}</div>`;
    }).join('');
    const kod = a.k.map((g, q) => {
      const st = s.k[q], cls = st === 'right' ? 'g' : st === 'wrong' ? 'r' : '';
      return `<div class="kq"><span>${off + 23 + q}</span>${edit ? `<input type="text" inputmode="decimal" class="${cls}" data-ek="${i}.${q}" value="${esc(g)}" aria-label="Sual ${off + 23 + q}" maxlength="6">`
        : `<div class="ans ${cls}">${esc(g) || '<span class="mut">boş</span>'}${st !== 'right' && s.key.k[q] ? `<small>Düzgün: ${esc(s.key.k[q].replace(/\//g, ' və ya '))}</small>` : ''}</div>`}</div>`;
    }).join('');
    const gm = mRows(a.m), km = mRows(s.key.m), mt = [0, 1, 2].map((r) => `<div class="q"><span>${r + 1}</span>${[...'abcde'].map((L) => {
      const g = gm[r].includes(L), k = km[r].includes(L); let c = ''; if (g) c = s.m === 'nokey' ? 'n' : k || s.key.m === '***' ? 'g' : 'r'; else if (k) c = 'a';
      return o(c, L, `m.${i}.${r}.${L}`);
    }).join('')}</div>`).join('');
    const wr = [0, 1, 2].map((q) => `<div class="q"><span>${off + 28 + q}</span>${WLAB.map((L, v) => o(a.w[q] === v ? 'on' : '', L, `w.${i}.${q}.${v}`)).join('')}</div>`).join('');
    return `<section class="sub"><div class="row sp"><h3>${esc(s.name)}</h3><b class="num">${fmt(s.rel)} / 100</b></div>
      <div class="qs">${closed}</div><div class="kv">${kod}</div>
      <div class="qs"><div class="m3"><div class="lbl">${off + 27}, uyğunluq ${s.m === 'right' ? '<span class="tag ok">düz, 1 bal</span>' : s.m === 'wrong' ? '<span class="tag bad">səhv, 0 bal</span>' : s.m === 'blank' ? '<span class="tag">boş</span>' : ''}</div>${mt}</div><div class="m3"><div class="lbl">Yazılı, müəllimin qiyməti</div>${wr}</div></div></section>`;
  }).join('');
}
export const legend = `<div class="row sm mut"><span class="o g" style="width:22px;height:22px"></span>düz <span class="o r" style="width:22px;height:22px"></span>səhv <span class="o a" style="width:22px;height:22px"></span>düzgün cavab</div>`;
export const head = (res, name) => `<div><h2>${esc(name) || 'İş nömrəsi ' + no5(res.work_no)}</h2><p class="mut num">${name ? 'İş nömrəsi ' + no5(res.work_no) + ', ' : ''}${sub(res.grp).label}, variant ${res.variant}${res.sinif ? `, ${res.sinif}-ci sinif` : ''}</p></div>`.replace('10-ci', '10-cu');
