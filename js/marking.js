// Yazılı cavabların ekranda yoxlanması. İki sıra var: bir şagirdin bütün yazılıları, sonra növbəti şagird; ya da bir sual, bütün şagirdlərdə
import { specs, isB, getKey, wLab, no5, sub } from './model.js?v=9';
import { boxOf } from './bcard.js?v=19';
import { esc } from './view.js?v=19';
import { empty, zoom } from './ui.js?v=19';
const st = { exam: null, s: 0, q: 0, no: null, full: false, names: false, g: '', by: 'w' };
export function markTab(el, { exam, results, pages, who, auth, run, toast, addImage, parts }) {
  if (st.exam !== exam.id) Object.assign(st, { exam: exam.id, s: 0, q: 0, no: null, full: false, g: '' });
  if (!results.length) { el.innerHTML = empty(parts ? 'Yoxlanacaq iş hələ yoxdur. Vərəqlər skan olunandan sonra burada görünəcək.' : 'Əvvəlcə kartları skan edin və ya şəkillərini yükləyin. Yazılı cavablar burada görünəcək.'); return () => {}; }
  // blokda hər qrupun fənləri başqadır, ona görə qrup-qrup yoxlanılır
  const specsOf = (g) => specs(exam, g).map((x, s) => (!parts || parts.some((p) => p.g === g && p.s === s) ? x : { ...x, w: [] })); // linkdə yalnız öz fənni
  const grps = [...new Set(results.map((r) => r.grp))].sort(), G = grps.includes(st.g) ? st.g : (st.g = grps[0]), S = specsOf(G);
  if (!S[st.s]?.w.length) { st.s = S.findIndex((x) => x.w.length); st.q = 0; }
  const all = results.filter((r) => r.grp === G).sort((a, b) => a.work_no - b.work_no), K = (s, v) => getKey(exam.keys, isB(exam) ? 'B' : sub(G).group, v, S[s]);
  const star = (s, q) => all.every((r) => K(s, r.variant).w[q] === '*'), mark = (r, s = st.s, q = st.q) => r.answers[s]?.w?.[q], left = (s, q) => (star(s, q) ? 0 : all.filter((r) => mark(r, s, q) == null).length);
  const flat = S.flatMap((x, s) => x.w.map((_, q) => [s, q])), need = (r, s, q) => mark(r, s, q) == null && !star(s, q), W = () => st.by === 'w';
  const total = S.reduce((n, x) => n + x.w.length * all.length, 0), todo = () => S.reduce((n, x, s) => n + x.w.reduce((m, _, q) => m + left(s, q), 0), 0);
  let cur = all.find((r) => r.work_no === st.no) || all.find((r) => mark(r) == null) || all[0], dead = false, busy = null;
  const boxAt = (r, s = st.s, q = st.q) => boxOf(exam, s, q, pages.list(r.work_no)), box = () => boxAt(cur), has = (r, s, q) => { const p = pages.list(r.work_no); return p.includes(boxAt(r, s, q)?.page) ? 'box' : p.some((x) => x > 6) ? 'raw' : ''; };
  // bu qrup bitibsə, işi qalan başqa qrupa keçir
  const other = () => grps.find((g) => g !== G && results.some((r) => r.grp === g && pages.list(r.work_no).length && specsOf(g).some((x, s) => { const k = getKey(exam.keys, isB(exam) ? 'B' : sub(g).group, r.variant, x); return x.w.some((_, q) => r.answers[s]?.w?.[q] == null && k.w[q] !== '*' && pages.list(r.work_no).some((p) => p > 6 || p === boxOf(exam, s, q, pages.list(r.work_no))?.page)); })));
  const toGroup = (g) => { st.g = g; st.s = 0; st.q = 0; st.no = null; stop(); el._stop = markTab(el, { exam, results, pages, who, auth, run, toast, addImage, parts }); };
  const finish = () => { const g = other(); if (g) { toast(`Növbəti qrup: ${sub(g).label}`); toGroup(g); return; } toast(parts ? 'Hamısı yoxlanıb. Təşəkkür edirik!' : 'Şəkli olan bütün yazılılar yoxlanıb'); draw(); };
  const open = (r, [s, q]) => { cur = r; st.no = r.work_no; st.s = s; st.q = q; draw(); }, here = () => flat.findIndex(([s, q]) => s === st.s && q === st.q);
  const at = () => (W() ? all.indexOf(cur) * flat.length + here() : all.indexOf(cur)), size = () => (W() ? all.length * flat.length : all.length);
  const firstOf = (r) => flat.find(([s, q]) => need(r, s, q) && has(r, s, q)) || flat.find(([s, q]) => need(r, s, q)) || flat[0];
  const move = (d) => { if (W()) { const k = at() + d; if (k >= 0 && k < size()) open(all[Math.floor(k / flat.length)], flat[k % flat.length]); return; } const i = all.indexOf(cur) + d; if (i >= 0 && i < all.length) { cur = all[i]; st.no = cur.work_no; draw(); } };
  // növbəti yoxlanmamış iş; sual bitibsə, növbəti suala keçir
  const next = () => {
    if (W()) { // əvvəl bu şagirdin qalan sualları, sonra növbəti şagird
      const n = size(), k = at(); for (let j = 1; j < n; j++) { const z = (k + j) % n, r = all[Math.floor(z / flat.length)], f = flat[z % flat.length]; if (need(r, ...f) && has(r, ...f)) { if (r !== cur && !parts) toast(`Növbəti şagird: ${no5(r.work_no)}`); open(r, f); return; } }
      finish(); return;
    }
    const i = all.indexOf(cur), n = [...all.slice(i + 1), ...all.slice(0, i)].find((r) => mark(r) == null && has(r)); if (n) { cur = n; st.no = n.work_no; draw(); return; }
    const k = here(), nx = [...flat.slice(k + 1), ...flat.slice(0, k)].find(([s, q]) => left(s, q) && all.some((r) => need(r, s, q) && has(r, s, q) === 'box'));
    if (nx) { [st.s, st.q] = nx; cur = all.find((r) => mark(r) == null && has(r)); st.no = cur.work_no; toast(`Növbəti sual: ${S[st.s].name}, ${S[st.s].w[st.q]}`); draw(); } else finish();
  };
  const give = async (v) => {
    if (busy) return; const r = cur, s = st.s, q = st.q, old = mark(r), nv = old === v ? null : v; (r.answers[s].w ||= [])[q] = nv; busy = true; if (nv == null) draw(); else { el.querySelector(`[data-gv="${v}"]`)?.classList.add('on'); }
    const ok = await run(async () => { await auth('grade', { p_exam: exam.id, p_no: r.work_no, p_s: s, p_q: q, p_v: nv }); return true; }); busy = null;
    if (!ok) r.answers[s].w[q] = old; if (dead) return; if (ok && nv != null) setTimeout(() => { if (!dead) next(); }, 130); else draw();
  };
  async function show() {
    const cv = el.querySelector('.crop'), r = cur, b = box(), h = has(r); if (!cv) return;
    const paint = (src, cut) => new Promise((ok) => { const im = new Image(); im.onload = () => { if (cur !== r || dead) { ok(); return; } const k = im.width / 210, a = cut ? [b.box.x * k, b.box.y * k, b.box.w * k, b.box.h * k] : [0, 0, im.width, im.height], z = Math.max(1, Math.min(3, 1100 / a[2])); cv.width = a[2] * z; cv.height = a[3] * z; const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, ...a, 0, 0, cv.width, cv.height); cv.classList.remove('ld'); cv.classList.toggle('tall', a[3] > a[2]); ok(); }; im.onerror = ok; im.src = src; });
    try { const p = h === 'box' ? b.page : pages.list(r.work_no).find((x) => x > 6), src = await pages.get(r.work_no, st.raw || p); if (src && cur === r) await paint(src, h === 'box' && !st.full && !st.raw); } catch (e) { toast(e.message); }
    const z = at() + 1, n = W() ? all[Math.floor(z / flat.length)] : all[z], f = W() ? flat[z % flat.length] : [st.s, st.q]; if (n && has(n, ...f) === 'box') pages.get(n.work_no, boxAt(n, ...f).page).catch(() => {}); // növbəti şəkil qabaqcadan yüklənir
  }
  function draw() {
    const X = S[st.s], h = has(cur), v = mark(cur), i = all.indexOf(cur), n = todo(), key = K(st.s, cur.variant).w[st.q], raws = pages.list(cur.work_no).filter((p) => p > 6), noimg = all.filter((r) => !has(r)).length, one = (s, q) => (star(s, q) ? '★' : mark(cur, s, q) == null ? '–' : wLab(S[s])[mark(cur, s, q)]), rest = (s) => (W() ? S[s].w.filter((_, q) => need(cur, s, q)).length : S[s].w.reduce((m, _, q) => m + left(s, q), 0)); st.raw = h === 'raw' ? (raws.includes(st.raw) ? st.raw : raws[0]) : null;
    el.innerHTML = `<div class="box mk"><div class="row sp"><h2>Yazılıların yoxlanması</h2><span class="mut num">${n ? `${total - n} / ${total} yoxlanıb` : 'Hamısı yoxlanıb'}</span></div><i class="sb2" style="--w:${total ? ((total - n) / total * 100).toFixed(1) : 100}%"></i>
      <div class="row"><div class="seg" role="group" aria-label="Yoxlama sırası"><button data-mb="w" aria-pressed="${W()}">Şagird-şagird</button><button data-mb="q" aria-pressed="${!W()}">Sual-sual</button></div>${W() && !parts ? `<select data-mw aria-label="Şagird" style="width:auto;max-width:100%">${all.map((r) => `<option value="${r.work_no}" ${r === cur ? 'selected' : ''}>${no5(r.work_no)}${st.names && who(r.work_no) ? ', ' + esc(who(r.work_no).full_name) : ''}${flat.some(([s, q]) => need(r, s, q)) ? '' : ' ✓'}</option>`).join('')}</select>` : ''}</div>
      ${grps.length > 1 ? `<div class="seg" role="group" aria-label="Qrup">${grps.map((g) => `<button data-mg="${g}" aria-pressed="${g === G}">${sub(g).label}</button>`).join('')}</div>` : ''}
      <div class="seg" role="group" aria-label="Fənn" ${parts && S.filter((x) => x.w.length).length < 2 ? 'hidden' : ''}>${S.map((x, s) => (x.w.length ? `<button data-ms="${s}" aria-pressed="${s === st.s}">${esc(x.name)} <small>${rest(s) || 'bitib'}</small></button>` : '')).join('')}</div>
      <div class="chs" role="group" aria-label="Sual">${X.w.map((nn, q) => `<button data-mq="${q}" aria-pressed="${q === st.q}" class="${(W() ? need(cur, st.s, q) : left(st.s, q)) ? '' : 'ok'}"><b>${nn}</b><small>${W() ? one(st.s, q) : star(st.s, q) ? '★' : left(st.s, q) || '✓'}</small></button>`).join('')}</div></div>
    <div class="box mk mk2"><div class="row sp"><div><h2>${X.e ? 'Yazı işi' : 'Sual'} ${X.w[st.q]}</h2><p class="mut num">İş ${i + 1} / ${all.length}${parts ? '' : `, nömrə ${no5(cur.work_no)}`}${st.names && !parts ? ', ' + esc(who(cur.work_no)?.full_name || 'siyahıda yoxdur') : ''}</p></div><div class="row">${parts ? '' : `<button class="b s" data-mn>${st.names ? 'Adı gizlət' : 'Adı göstər'}</button>`}${h === 'box' ? `<button class="b s" data-mf>${st.full ? 'Yalnız cavab' : 'Bütün vərəq'}</button>` : ''}</div></div>
      ${key && key !== '*' ? `<p class="note ok"><b>Düzgün cavab:</b> ${esc(key)}</p>` : ''}
      <div class="mb"><div class="mi">${h ? `<div class="cw"><canvas class="crop ld" width="900" height="${box() && !st.full ? Math.round(900 * box().box.h / box().box.w) : 1270}" role="img" aria-label="Şagirdin yazılı cavabı"></canvas></div><p class="sm mut zh">Böyütmək üçün şəkilə vurun</p>${raws.length > 1 && h === 'raw' ? `<div class="row">${raws.map((p, j) => `<button class="b s" data-mr="${p}">Şəkil ${j + 1}</button>`).join('')}</div>` : ''}` : `<div class="empty"><p>Bu ${parts ? 'işin' : 'şagirdin'} yazılı vərəqinin şəkli yoxdur.${parts ? ' Növbətiyə keçin.' : ' Vərəqə baxıb balı burada verə və ya şəklini əlavə edə bilərsiniz.'}</p>${parts ? '' : '<div><label class="b">Şəkil əlavə et<input type="file" accept="image/*" hidden data-mi></label></div>'}</div>`}</div>
      ${key === '*' ? '<p class="note ok">★ Bu sual səhvdir, hamıya tam bal verilir.</p>' : `<div class="gv ${X.e ? 'e' : ''}" role="group" aria-label="Bal">${wLab(X).map((L, k) => `<button data-gv="${k}" class="${v === k ? 'on' : ''}" aria-pressed="${v === k}">${L}</button>`).join('')}</div>`}</div>
      <div class="row sp"><button class="b" data-mp ${at() ? '' : 'disabled'}>Əvvəlki</button><span class="sm mut kbh">${X.e ? 'Klaviatura: 0–5 bal, ← →' : 'Klaviatura: 1–5 düymələri, ← →'}</span><button class="b" data-mx ${at() < size() - 1 ? '' : 'disabled'}>Növbəti</button></div></div>
      ${noimg ? `<p class="sm mut">${noimg} ${parts ? 'işin' : 'şagirdin'} bu vərəqi hələ yüklənməyib.</p>` : ''}`;
    show(); if (draw.n++) el.querySelector('.mk2').scrollIntoView({ block: 'nearest' });
  }
  draw.n = 0; if (W() && !st.no) { cur = all.find((r) => flat.some(([s, q]) => need(r, s, q) && has(r, s, q))) || all[0]; [st.s, st.q] = firstOf(cur); }
  const click = (e) => { const cv = e.target.closest('.crop'); if (cv && !cv.classList.contains('ld')) { const b = cv.getBoundingClientRect(), g = el.querySelector('.gv'); zoom(cv.toDataURL('image/jpeg', .92), { x: (e.clientX - b.x) / b.width, y: (e.clientY - b.y) / b.height, bar: g?.outerHTML, on: (z) => { if (z.dataset.gv) { give(+z.dataset.gv); return true; } } }); return; }
    const t = e.target.closest('button'); if (!t || !el.contains(t)) return; const d = t.dataset, first = () => { cur = all.find((r) => mark(r) == null && has(r)) || all[0]; st.no = cur.work_no; draw(); };
    if (d.gv) give(+d.gv); else if (d.mg) toGroup(d.mg); else if (d.mb) { st.by = d.mb; if (W()) open(cur, need(cur, st.s, st.q) ? [st.s, st.q] : firstOf(cur)); else first(); } else if (d.ms) { st.s = +d.ms; st.q = Math.max(0, S[st.s].w.findIndex((_, q) => (W() ? need(cur, st.s, q) : left(st.s, q)))); W() ? draw() : first(); } else if (d.mq) { st.q = +d.mq; W() ? draw() : first(); }
    else if ('mn' in d) { st.names = !st.names; draw(); } else if ('mf' in d) { st.full = !st.full; draw(); } else if (d.mr) { st.raw = +d.mr; show(); } else if ('mp' in d) move(-1); else if ('mx' in d) move(1); };
  const change = async (e) => { if ('mw' in e.target.dataset) { const r = all.find((x) => x.work_no === +e.target.value); open(r, firstOf(r)); e.target.blur(); return; } if ('mi' in e.target.dataset && e.target.files[0]) { await addImage(cur.work_no, e.target.files[0]); if (!dead) draw(); } };
  const key = (e) => { if (dead || !el.isConnected) { stop(); return; } if (document.querySelector('dialog[open],.scan') || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; const n = +e.key, X = S[st.s];
    if (e.key === 'ArrowLeft') move(-1); else if (e.key === 'ArrowRight') move(1); else if (/^[0-5]$/.test(e.key) && K(st.s, cur.variant).w[st.q] !== '*') { if (X.e) give(n * 2); else if (n) give(n - 1); } else return; e.preventDefault(); };
  function stop() { if (dead) { const n = el._stop; el._stop = null; n?.(); return; } dead = true; el.removeEventListener('click', click); el.removeEventListener('change', change); removeEventListener('keydown', key); }
  el.addEventListener('click', click); el.addEventListener('change', change); addEventListener('keydown', key); draw(); return stop;
}
