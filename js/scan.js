// Kamera ekranı: kart kadra düşən kimi oxunur, iki dəfə eyni oxunanda qəbul edilir.
import { toGray, readCard, flatten } from './omr.js';
import { esc } from './view.js';
let ac;
export function beep(ok = true) {
  try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = ok ? 1150 : 330; g.gain.setValueAtTime(.18, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + (ok ? .16 : .4)); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .4); } catch { /* səssiz */ }
  navigator.vibrate?.(ok ? 70 : [80, 60, 80]);
}
const flat = (r) => [r.no ?? '', r.grp ?? '', r.variant ?? '', r.sinif ?? '', ...r.answers.flatMap((a) => [...a.c, ...a.k, ...a.m, ...a.w.map((w) => w ?? '')])].map(String);
function vote(reads) { // hər sual üçün ən çox təkrarlanan oxunuş
  const F = reads.map(flat), win = F[0].map((_, i) => { const m = {}; F.forEach((f) => { m[f[i]] = (m[f[i]] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; });
  let best = 0, bs = -1; F.forEach((f, i) => { const s = f.filter((x, j) => x === win[j]).length; if (s > bs) { bs = s; best = i; } });
  const r = structuredClone({ ...reads[best], map: 0, im: 0 }); let p = 0; const nx = () => win[p++];
  r.no = +nx() || null; r.grp = nx() || null; r.variant = nx() || null; r.sinif = +nx() || null;
  for (const a of r.answers) { a.c = a.c.replace(/./g, nx); a.k = a.k.map(nx); a.m = a.m.replace(/./g, nx); a.w = a.w.map(() => { const v = nx(); return v === '' ? null : +v; }); }
  return r;
}
export function toImage(im, map) { const f = flatten(im, map, 4), c = document.createElement('canvas'); c.width = f.w; c.height = f.h; c.getContext('2d').putImageData(new ImageData(f.d, f.w, f.h), 0, 0); return c.toDataURL('image/jpeg', .75); }
export async function readFile(file) {
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Bu fayl şəkil kimi açılmadı'); });
  const k = Math.min(1, 3000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = b.width * k; c.height = b.height * k;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0, c.width, c.height); b.close?.();
  const im = toGray(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height), r = readCard(im);
  return r.ok ? { ...r, image: () => toImage(im, r.map) } : r;
}

// onCard(oxunuş) → Promise<{html, warn}|null>; pəncərə açıq olanda oxuma gözləyir
export function openScanner({ title, onCard, onClose }) {
  const el = document.createElement('div'); el.className = 'scan'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Kartların skanı');
  el.innerHTML = `<div class="bar"><button class="x" data-c aria-label="Skanı bağla">×</button><b class="grow">${esc(title)}</b><span class="num" data-n>0 kart</span></div>
    <div class="view"><video playsinline muted autoplay></video><canvas></canvas><div class="hint"><span data-h>Kamera açılır…</span></div><div data-f></div></div>
    <div class="foot"><button class="b" data-t hidden>Fənər</button><label class="b">Şəkil seç<input type="file" accept="image/*" multiple hidden></label><button class="b" data-c>Bitir</button></div>`;
  document.body.append(el);
  const $ = (s) => el.querySelector(s), video = $('video'), ov = $('canvas'), hint = $('[data-h]'), cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let stream, alive = true, busy = false, reads = [], miss = 0, lastSig = null, n = 0, timer, lock;
  const say = (t) => { if (hint.textContent !== t) hint.textContent = t; };
  const close = () => { if (!alive) return; alive = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); lock?.release?.().catch(() => {}); removeEventListener('popstate', close); el.remove(); onClose(); };
  el.querySelectorAll('[data-c]').forEach((b) => { b.onclick = close; }); addEventListener('popstate', close);
  const done = async (r) => {
    busy = true;
    try { const out = await onCard(r); if (out && alive) { if (!out.same) n++; $('[data-n]').textContent = n + ' kart'; $('[data-f]').innerHTML = `<div class="flash ${out.warn ? 'w' : ''}">${out.html}</div>`; beep(!out.warn); } } finally { busy = false; reads = []; }
  };
  $('input').onchange = async (e) => {
    const fs = [...e.target.files]; e.target.value = ''; const bad = []; busy = true;
    for (const [i, f] of fs.entries()) {
      say(`Şəkil ${i + 1}/${fs.length} oxunur…`); await new Promise((r) => setTimeout(r, 30));
      try { const r = await readFile(f); if (r.ok) await done(r); else bad.push(f.name); } catch { bad.push(f.name); } busy = true;
    }
    busy = false; if (bad.length) { beep(false); $('[data-f]').innerHTML = `<div class="flash w"><div><b>${bad.length} şəkil oxunmadı</b><div class="sm">${bad.map(esc).join(', ')}. Dörd künc nişanı da görünməlidir.</div></div></div>`; }
    if (!stream) say('Kamera bağlıdır, şəkil seçə bilərsiniz');
  };
  const draw = (c, color) => {
    ov.width = cv.width; ov.height = cv.height; const x = ov.getContext('2d'); if (!c) return;
    x.strokeStyle = color; x.lineWidth = cv.width / 130; x.lineJoin = 'round'; x.beginPath(); c.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath(); x.stroke();
  };
  const tick = async () => {
    if (!alive) return;
    if (!busy && video.videoWidth) {
      const t0 = performance.now();
      cv.width = video.videoWidth; cv.height = video.videoHeight; cx.drawImage(video, 0, 0);
      const im = toGray(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height), r = readCard(im);
      if (!r.ok) { miss++; draw(r.corners, '#ffc233'); if (miss > 2) { reads = []; if (miss > 4) lastSig = null; say(r.why === 'blur' ? 'Telefonu tərpətməyin, bir az yaxınlaşdırın' : 'Kartın dörd künc nişanını kadra salın'); } } else {
        miss = 0; const sig = flat(r).join('|');
        // eyni kart hələ kadrdadırsa, yenidən yazma
        if (lastSig && (lastSig.sig === sig || (r.no && r.no === lastSig.no))) { draw(r.corners, '#37d67a'); say('Oxundu. Növbəti kartı qoyun'); reads = []; } else {
          draw(r.corners, '#5b8cff'); say('Oxunur, tərpətməyin…'); reads.push({ ...r, sig, im });
          if (reads.length > 6) reads.shift();
          const same = reads.filter((x) => x.sig === sig).length;
          if (same >= 2 || reads.length >= 6) { const v = same >= 2 ? r : vote(reads); lastSig = { sig, no: v.no }; draw(r.corners, '#37d67a'); await done({ ...v, image: () => toImage(im, r.map) }); }
        }
      }
      timer = setTimeout(tick, Math.max(60, 160 - (performance.now() - t0)));
    } else timer = setTimeout(tick, 150);
  };
  (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('no');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
      if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream; await video.play().catch(() => {});
      const tr = stream.getVideoTracks()[0], cap = tr.getCapabilities?.() || {};
      if (cap.focusMode?.includes('continuous')) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      if (cap.torch) { const b = $('[data-t]'); let on = false; b.hidden = false; b.onclick = () => { on = !on; tr.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}); }; }
      navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
      say('Kartın dörd künc nişanını kadra salın'); tick();
    } catch (e) {
      say(e.name === 'NotAllowedError' ? 'Kameraya icazə verilməyib. Brauzerdə icazə verin və ya şəkil seçin' : 'Kamera açılmadı. Şəkil seçə bilərsiniz');
    }
  })();
  return { close };
}
