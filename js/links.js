// Yazılıların linklə yoxlanması: fənn müəllimi qeydiyyatdan keçmir, linki açıb cavablara bal verir
import { rpc } from './api.js?v=2';
import { specs, isB, SUBS, dateAz } from './model.js?v=9';
import { esc } from './view.js?v=19';
import { markTab } from './marking.js?v=19';
// sınağın yazılı fənləri. Blokda eyni fənn bir neçə qrupda ola bilər, hamısı bir linkə düşür
export function written(exam) {
  const o = new Map(); for (const g of isB(exam) ? ['B'] : SUBS.map((s) => s.id)) specs(exam, g).forEach((S, s) => { if (!S.w.length) return; const k = S.name; if (!o.has(k)) o.set(k, []); o.get(k).push({ g, s, id: S.id, m: S.e ? 10 : 4 }); });
  return [...o].map(([name, parts]) => ({ name, parts }));
}
const url = (code) => `${location.origin}${location.pathname}#y/${code}`;
const norm = (v) => String(v || '').toLocaleLowerCase('az').replace(/[\s.,«»"№-]+/g, '');
export function linkBox(el, { exam, results, admin, auth, run, toast, dialog, dh, confirmBox, reload, keyOf, work }) {
  let links = [], school = ''; const schools = admin ? [...new Map(results.filter((r) => r.sch).map((r) => [norm(r.sch), r.sch])).values()].sort((a, b) => a.localeCompare(b, 'az')) : [];
  const stat = (w) => { let n = 0, d = 0; for (const r of results) { if (school && norm(r.sch) !== norm(school)) continue; for (const p of w.parts) if (p.g === r.grp) { const S = specs(exam, r.grp)[p.s], K = keyOf(r, S); S.w.forEach((_, q) => { if (K.w[q] === '*') return; n++; if (r.answers[p.s]?.w?.[q] != null) d++; }); } } return [d, n]; };
  const send = (w, code) => {
    const u = url(code), text = `${exam.title}, ${w.name}${work ? ', ' + work.name : ''}: yazılı cavabları yoxlamaq üçün linki açın. Qeydiyyat lazım deyil, bal verdikcə özü saxlanılır.`;
    const d = dialog(`${dh(`${esc(w.name)}${work ? ', ' + esc(work.name) : ''}: link hazırdır`)}<p class="mut">Bu linki ${esc(w.name)} müəlliminə göndərin. O yalnız bu fənnin yazılı cavablarını görür, şagirdlərin adı göstərilmir. Link 30 gün işləyir.</p><label class="f">Link<input type="text" readonly value="${esc(u)}"></label><div class="row"><a class="b p" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text + '\n' + u)}">WhatsApp ilə göndər</a><button class="b" data-c>Kopyala</button>${navigator.share ? '<button class="b" data-sh>Başqa proqramla</button>' : ''}</div>`);
    d.querySelector('[data-c]').onclick = () => navigator.clipboard.writeText(u).then(() => toast('Link kopyalandı'), () => { d.querySelector('input').select(); toast('Linki seçdim, kopyalayın'); });
    const s = d.querySelector('[data-sh]'); if (s) s.onclick = () => navigator.share({ title: exam.title, text, url: u }).catch(() => {});
  };
  const find = (w) => links.find((l) => l.mine && l.label === w.name && norm(l.school) === norm(school) && (l.list_id || null) === (work?.id || null));
  const draw = () => {
    if (!el.isConnected) return; const W = written(exam).filter((w) => w.parts.some((p) => results.some((r) => r.grp === p.g)));
    el.innerHTML = `<div class="box"><div class="row sp"><h2>Fənn müəllimlərinə göndər</h2><button class="b s" data-re>Yenilə</button></div><p class="mut">Hər fənnin yazılı cavabları üçün ayrıca link var. Müəllim qeydiyyatdan keçmir: linki açır, sualları bir-bir görür və bal verir. Bal şagirdin nəticəsinə özü əlavə olunur.${work ? ` <b>Link yalnız «${esc(work.name)}» üçün yaradılır.</b>` : ''}</p>
      ${schools.length > 1 ? `<label class="f" style="max-width:420px">Hansı məktəbin işləri<select data-sc><option value="">Bütün məktəblər</option>${schools.map((s) => `<option ${s === school ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></label>` : ''}
      <div class="lks">${W.map((w, i) => { const [d, n] = stat(w), l = find(w); return `<div class="lk"><div class="grow"><b>${esc(w.name)}</b><div class="sm mut num">${d === n ? 'hamısı yoxlanıb' : `${d} / ${n} yoxlanıb`}${l?.last_used ? ', link açılıb' : l ? ', link hələ açılmayıb' : ''}</div><i class="sb2" style="--w:${n ? (d / n * 100).toFixed(1) : 100}%"></i></div><button class="b s ${l ? '' : 'p'}" data-l="${i}">${l ? 'Linki göstər' : 'Link yarat'}</button>${l ? `<button class="b s d" data-x="${l.code}">Bağla</button>` : ''}</div>`; }).join('')}</div></div>`;
    el.querySelector('[data-re]').onclick = reload; const sc = el.querySelector('[data-sc]'); if (sc) sc.onchange = () => { school = sc.value; draw(); };
    el.querySelectorAll('[data-l]').forEach((b) => { b.onclick = () => run(async () => { const w = W[+b.dataset.l]; let l = find(w); if (!l) { const code = await auth('link_create', { p_exam: exam.id, p_label: w.name, p_school: school, p_parts: w.parts, p_list: work?.id || null }); l = { code, label: w.name, school, list_id: work?.id || null, mine: true }; links.push(l); draw(); } send(w, l.code); }, b); });
    el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = async () => { if (await confirmBox('Bu link bağlansın? Artıq verilmiş ballar qalır, amma link daha açılmayacaq.', 'Linki bağla')) run(async () => { await auth('link_delete', { p_code: b.dataset.x }); links = links.filter((l) => l.code !== b.dataset.x); draw(); toast('Link bağlandı'); }); }; });
  };
  draw(); auth('links', { p_exam: exam.id }).then((l) => { links = l; draw(); }).catch(() => {});
}
// linki açan müəllimin səhifəsi
export async function markPage(app, code, { brand, themeBtn, run, toast, skel }) {
  document.title = 'Yazılıların yoxlanması | YTTM'; const wrap = (h) => { app.innerHTML = `<header class="top"><a class="brand" href="#">${brand}</a>${themeBtn()}</header><main class="mkp">${h}</main>`; }; wrap(skel);
  let O; try { O = await rpc('mark_open', { p_code: code }); } catch (e) { wrap(`<div class="box"><h1>Link açılmadı</h1><p>${esc(e.message)}</p><div><button class="b" onclick="location.reload()">Yenidən yoxla</button></div></div>`); return () => {}; }
  // hər iş bir sətirdir; şagirdin yerinə yalnız sıra nömrəsi var
  const ids = [...new Set(O.items.map((x) => x.id))], has = new Map(), results = ids.map((id, i) => { const xs = O.items.filter((x) => x.id === id), a = [{}, {}, {}]; xs.forEach((x) => { a[x.s] = { w: x.w || [] }; }); has.set(i + 1, xs[0].pages); return { id, work_no: i + 1, grp: xs[0].grp, variant: xs[0].variant, answers: a }; }), img = new Map();
  const pages = { list: (n) => has.get(n) || [], get: (n, p) => { const k = n + '.' + p; if (!img.has(k)) { const q = rpc('mark_image', { p_code: code, p_result: ids[n - 1], p_page: p }); q.catch(() => img.delete(k)); img.set(k, q); while (img.size > 40) img.delete(img.keys().next().value); } return img.get(k); } };
  wrap(`<div class="box mkh"><h1>${esc(O.label || 'Yazılı cavablar')}</h1><p class="mut">${esc(O.exam.title)}, ${dateAz(O.exam.exam_date)}. Cavaba baxıb balı seçin: özü saxlanılır və növbəti cavab açılır. Səhv etsəniz, geri qayıdıb balı dəyişə bilərsiniz.</p><div><button class="b s" id="mr">Yeni işləri yoxla</button></div></div><div id="mk" class="list"></div>`);
  app.querySelector('#mr').onclick = () => location.reload();
  return markTab(app.querySelector('#mk'), { exam: O.exam, results, pages, who: () => null, parts: O.parts, run, toast, auth: (_, a) => rpc('mark_grade', { p_code: code, p_result: ids[a.p_no - 1], p_s: a.p_s, p_q: a.p_q, p_v: a.p_v }) });
}
