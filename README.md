# YTTM sınaq nəticələri

90 suallıq cavab kartını telefon kamerası ilə oxuyan, DİM qaydası ilə bal hesablayan sayt.

- `cavab-karti.pdf`: blokun 3 səhifəlik kartı. `js/card.js` onun 1-ci səhifəsinin ölçülərindən çıxarılıb; kart dəyişsə, o da yenilənməlidir. Yazılı vərəqləri `js/cards.js` çəkir.
- `js/omr.js`: şəkildən oxuma. `js/model.js`: qruplar, fənlər, bal. `js/scan.js`: kamera. `js/app.js`: səhifələr.
- `db/schema.sql`, sonra `db/002-…`-dən `db/006-…`-ya qədər sıra ilə: Supabase bazası. Cədvəllər `yttm` sxemindədir və yalnız `yttm_*` funksiyaları ilə açılır.
- `js/config.js`: Supabase ünvanı və açıq (publishable) açar.
