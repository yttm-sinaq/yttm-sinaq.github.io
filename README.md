# YTTM sınaq nəticələri

90 suallıq cavab kartını telefon kamerası ilə oxuyan, DİM qaydası ilə bal hesablayan sayt.

- `cavab-karti.pdf` (blok) və `buraxilis-karti-10-11.pdf` (10–11-ci sinif buraxılış): müəllimin kartları; `buraxilis-karti-11.pdf` köhnə buraxılış kartıdır; `test-kitabcasi.pdf` kitabçanın üz qabığıdır, QR kod sonradan əlavə edilib. `js/kart.js` onların ölçülərindən çıxarılıb; kart dəyişsə, o da yenilənməlidir. 9-cu sinfin kartını `js/cards.js` çəkir, `js/card.js` köhnə blok kartıdır.
- `js/omr.js`: şəkildən oxuma. `js/model.js`: qruplar, fənlər, bal. `js/scan.js`: kamera. `js/app.js`: səhifələr.
- `db/schema.sql`, sonra `db/002-…`-dən `db/007-…`-yə qədər sıra ilə: Supabase bazası. Cədvəllər `yttm` sxemindədir və yalnız `yttm_*` funksiyaları ilə açılır.
- `js/config.js`: Supabase ünvanı və açıq (publishable) açar.
