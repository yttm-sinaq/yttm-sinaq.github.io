# YTTM sınaq nəticələri

90 suallıq cavab kartını telefon kamerası ilə oxuyan, DİM qaydası ilə bal hesablayan sayt.

- `cavab-karti.pdf`: çap olunan kart. `js/card.js` bu PDF-in ölçülərindən çıxarılıb; kart dəyişsə, o da yenilənməlidir.
- `js/omr.js`: şəkildən oxuma. `js/model.js`: qruplar, fənlər, bal. `js/scan.js`: kamera. `js/app.js`: səhifələr.
- `db/schema.sql`, sonra `db/002-sagird-qeydiyyati.sql`: Supabase bazası. Cədvəllər `yttm` sxemindədir və yalnız `yttm_*` funksiyaları ilə açılır.
- `js/config.js`: Supabase ünvanı və açıq (publishable) açar.
