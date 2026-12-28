-- Ümumi sınaq: sınağı yalnız admin yaradır və müəllimlərə açır, hər müəllim yalnız öz şagirdlərinin nəticəsini görür, admin hamısını.
-- Açarı admin və ya onun icazə verdiyi müəllim yazır. Yazılıları qeydiyyatsız müəllim linklə yoxlayır.
-- Bir neçə dəfə işlətmək olar; mövcud məlumatı dəyişmir və silmir.
alter table yttm.teachers add column if not exists can_key boolean not null default false;
alter table yttm.exams add column if not exists shared boolean not null default false;
create table if not exists yttm.links (
  code text primary key,
  exam_id uuid not null references yttm.exams on delete cascade,
  teacher_id uuid not null references yttm.teachers on delete cascade,
  label text not null default '' check (length(label) <= 80),
  school text not null default '' check (length(school) <= 160),
  parts jsonb not null,
  marks int not null default 0,
  last_used timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists links_exam on yttm.links (exam_id);
create index if not exists links_teacher on yttm.links (teacher_id);
alter table yttm.links enable row level security;
revoke all on yttm.links from public;

create or replace function yttm.me_json(t yttm.teachers) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'login', t.login, 'full_name', t.full_name, 'school', t.school, 'role', t.role, 'can_key', t.can_key)
$$;

-- müəllimin görə bildiyi sınaq: özününkü, ona açılan ümumi sınaq, adminə hamısı, açar yazana adminin sınaqları
create or replace function yttm.sees(t yttm.teachers, e yttm.exams) returns boolean language sql stable security definer set search_path = '' as $$
  select e.teacher_id = t.id or t.role = 'admin' or e.shared or (t.can_key and exists (select 1 from yttm.teachers o where o.id = e.teacher_id and o.role = 'admin'))
$$;
create or replace function yttm.joins(t yttm.teachers, p_exam uuid) returns yttm.exams language plpgsql stable security definer set search_path = '' as $$
declare e yttm.exams;
begin
  select x.* into e from yttm.exams x where x.id = p_exam and (x.teacher_id = t.id or t.role = 'admin' or x.shared);
  if e.id is null then raise exception 'Sınaq tapılmadı'; end if;
  return e;
end $$;

-- açar imtahan günündən əvvəl yalnız onu yazanlara göndərilir
create or replace function yttm.exam_view(t yttm.teachers, e yttm.exams) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'exam_date', e.exam_date, 'settings', e.settings, 'code', e.code, 'is_public', e.is_public, 'shared', e.shared, 'created_at', e.created_at,
    'edit', x.edit, 'key', x.edit or t.can_key, 'locked', not x.see,
    'keys', case when x.see then e.keys else '{}'::jsonb end,
    'count', (select count(*) from yttm.results r where r.exam_id = e.id and (t.role = 'admin' or r.teacher_id = t.id)))
  from (select e.teacher_id = t.id or t.role = 'admin' as edit, e.teacher_id = t.id or t.role = 'admin' or t.can_key or e.exam_date <= (now() at time zone 'Asia/Baku')::date as see) x
$$;

-- iş nömrəsi bütün müəllimlər üzrə təkrarlanmır ki, ümumi sınaqda qarışmasın
create or replace function yttm.next_no(n int) returns setof int language sql volatile security definer set search_path = '' as $$
  with m as (select greatest(10000, coalesce((select max(work_no) from yttm.students where work_no < 99000), 0), coalesce((select max(work_no) from yttm.results where work_no < 99000), 0)) v)
  select g from pg_catalog.generate_series(10001, 99999) g, m
   where not exists (select 1 from yttm.students s where s.work_no = g) and not exists (select 1 from yttm.results r where r.work_no = g)
   order by g <= m.v, g limit n
$$;
create index if not exists students_no on yttm.students (work_no);
create index if not exists results_no on yttm.results (work_no);

create or replace function public.yttm_data(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return jsonb_build_object(
    'me', yttm.me_json(t),
    'pending', case when t.role = 'admin' then (select count(*) from yttm.teachers where status = 'pending') else 0 end,
    'lists', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'join_code', l.join_code, 'join_open', l.join_open) order by l.created_at) from yttm.lists l where l.teacher_id = t.id), '[]'),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'list_id', s.list_id, 'full_name', s.full_name, 'work_no', s.work_no, 'self', s.self_added) order by s.work_no) from yttm.students s where s.teacher_id = t.id), '[]'),
    -- admin başqa müəllimin köhnə şəxsi sınağını «Müəllimlər» bölməsində görür
    'exams', coalesce((select jsonb_agg(yttm.exam_view(t, e) order by e.exam_date desc, e.created_at desc) from yttm.exams e join yttm.teachers o on o.id = e.teacher_id
       where yttm.sees(t, e) and (t.role <> 'admin' or e.teacher_id = t.id or o.role = 'admin' or e.shared)), '[]'));
end $$;

create or replace function public.yttm_students_add(p_token text, p_list uuid, p_names text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v_names text[]; v_nos int[]; v_n int;
begin
  if not exists (select 1 from yttm.lists where id = p_list and teacher_id = t.id) then raise exception 'Siyahı tapılmadı'; end if;
  if coalesce(array_length(p_names, 1), 0) > 500 then raise exception 'Bir dəfəyə ən çox 500 şagird əlavə edin'; end if;
  select array_agg(v order by o) into v_names from (select left(trim(regexp_replace(u.x, '\s+', ' ', 'g')), 120) v, o from unnest(coalesce(p_names, '{}')) with ordinality u(x, o)) z where v <> '';
  v_n := coalesce(array_length(v_names, 1), 0); if v_n = 0 then return 0; end if;
  perform pg_advisory_xact_lock(778102);
  select array_agg(x) into v_nos from yttm.next_no(v_n) x;
  if coalesce(array_length(v_nos, 1), 0) < v_n then raise exception 'İş nömrələri bitib. Köhnə siyahıları silin'; end if;
  insert into yttm.students (teacher_id, list_id, full_name, work_no) select t.id, p_list, v_names[i], v_nos[i] from generate_series(1, v_n) i;
  return v_n;
end $$;

create or replace function public.yttm_student_save(p_token text, p_id uuid, p_name text, p_no int) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  if length(trim(coalesce(p_name,''))) not between 1 and 120 then raise exception 'Ad və soyadı yazın'; end if;
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  perform pg_advisory_xact_lock(778102);
  if exists (select 1 from yttm.students where work_no = p_no and id <> p_id) and not exists (select 1 from yttm.students where id = p_id and work_no = p_no) then
    raise exception 'Bu iş nömrəsi başqa şagirddədir'; end if;
  update yttm.students set full_name = trim(p_name), work_no = p_no where id = p_id and teacher_id = t.id;
end $$;

create or replace function public.yttm_join(p_code text, p_surname text, p_name text, p_father text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_info jsonb := public.yttm_join_info(p_code); l yttm.lists; v_full text; v_no int;
begin
  if v_info ? 'error' then return v_info; end if;
  if length(trim(coalesce(p_surname,''))) not between 2 and 40 or length(trim(coalesce(p_name,''))) not between 2 and 40 or length(trim(coalesce(p_father,''))) > 40 then
    raise exception 'Soyadını və adını tam yaz'; end if;
  v_full := trim(regexp_replace(concat_ws(' ', trim(p_surname), trim(p_name), trim(coalesce(p_father,''))), '\s+', ' ', 'g'));
  if v_full ~ '[][0-9<>@/\\_=+*#$%&{}|;:!?"(),]' then raise exception 'Ad və soyadda yalnız hərflər olmalıdır'; end if;
  select * into l from yttm.lists where join_code = upper(trim(p_code));
  perform pg_advisory_xact_lock(778102);
  if exists (select 1 from yttm.students where list_id = l.id and lower(full_name) = lower(v_full)) then
    return jsonb_build_object('error', 'Bu ad siyahıda artıq var. Nömrəni müəllimdən soruş. Adaşın varsa, ata adını da yaz'); end if;
  if (select count(*) from yttm.students where list_id = l.id and self_added and created_at > now() - interval '10 minutes') >= 150
     or (select count(*) from yttm.students where list_id = l.id) >= 1000 then
    return jsonb_build_object('error', 'Hazırda çox qeydiyyat var. Bir az sonra yenidən yoxla'); end if;
  select x into v_no from yttm.next_no(1) x;
  if v_no is null then return jsonb_build_object('error', 'İş nömrələri bitib. Müəllimə xəbər ver'); end if;
  insert into yttm.students (teacher_id, list_id, full_name, work_no, self_added) values (l.teacher_id, l.id, v_full, v_no, true);
  return jsonb_build_object('work_no', v_no, 'name', v_full);
end $$;

-- ---------- sınaq ----------
create or replace function public.yttm_exam_create(p_token text, p_title text, p_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); e yttm.exams; v_code text; i int; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea;
begin
  if t.role <> 'admin' then raise exception 'Sınağı yalnız admin yaradır'; end if;
  if length(trim(coalesce(p_title,''))) not between 1 and 120 then raise exception 'Sınağın adını yazın'; end if;
  loop
    v_code := ''; b := extensions.gen_random_bytes(6);
    for i in 0..5 loop v_code := v_code || substr(abc, get_byte(b, i) % 32 + 1, 1); end loop;
    exit when not exists (select 1 from yttm.exams where code = v_code);
  end loop;
  insert into yttm.exams (teacher_id, title, exam_date, code) values (t.id, trim(p_title), coalesce(p_date, current_date), v_code) returning * into e;
  return yttm.exam_view(t, e);
end $$;

create or replace function public.yttm_exam_update(p_token text, p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); e yttm.exams; v_edit boolean;
begin
  if pg_column_size(p_patch) > 60000 then raise exception 'Məlumat çox böyükdür'; end if;
  select x.* into e from yttm.exams x where x.id = p_id and yttm.sees(t, x) for update;
  if e.id is null then raise exception 'Sınaq tapılmadı'; end if;
  v_edit := e.teacher_id = t.id or t.role = 'admin';
  if not v_edit and not (t.can_key and p_patch ? 'keys' and p_patch - 'keys' = '{}'::jsonb) then raise exception 'Bu sınağı yalnız admin dəyişə bilər'; end if;
  if (p_patch ->> 'shared')::boolean and not exists (select 1 from yttm.teachers o where o.id = e.teacher_id and o.role = 'admin') then raise exception 'Yalnız adminin sınağı ümumi ola bilər'; end if;
  update yttm.exams set
    title = coalesce(nullif(trim(p_patch ->> 'title'), ''), title),
    exam_date = coalesce((p_patch ->> 'exam_date')::date, exam_date),
    keys = coalesce(p_patch -> 'keys', keys),
    settings = coalesce(p_patch -> 'settings', settings),
    is_public = coalesce((p_patch ->> 'is_public')::boolean, is_public),
    shared = coalesce((p_patch ->> 'shared')::boolean, shared)
  where id = p_id returning * into e;
  return yttm.exam_view(t, e);
end $$;

create or replace function public.yttm_exam_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.exams where id = p_id and (teacher_id = t.id or t.role = 'admin'); end $$;

-- ---------- nəticələr ----------
create or replace function yttm.result_view(r yttm.results) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'work_no', r.work_no, 'grp', r.grp, 'variant', r.variant, 'sinif', r.sinif, 'answers', r.answers, 'flags', r.flags, 'scanned_at', r.scanned_at,
    'tid', r.teacher_id, 'tn', o.full_name, 'sch', o.school, 'fn', s.full_name, 'ln', l.name)
  from yttm.teachers o left join yttm.students s on s.teacher_id = o.id and s.work_no = r.work_no left join yttm.lists l on l.id = s.list_id where o.id = r.teacher_id
$$;
create or replace function public.yttm_results(p_token text, p_exam uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return coalesce((select jsonb_agg(yttm.result_view(r) order by r.scanned_at desc) from yttm.results r where r.exam_id = p_exam and (t.role = 'admin' or r.teacher_id = t.id)), '[]');
end $$;
create or replace function public.yttm_admin_results(p_token text, p_exam uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  return coalesce((select jsonb_agg(yttm.result_view(r) order by r.scanned_at desc) from yttm.results r where r.exam_id = p_exam), '[]');
end $$;

-- vərəq kimindir: admin skan edəndə şagirdin öz müəlliminə yazılır, müəllim isə başqasının şagirdini yaza bilmir
create or replace function yttm.owner_of(t yttm.teachers, p_exam uuid, p_no int) returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select teacher_id into v from yttm.results where exam_id = p_exam and work_no = p_no;
  if v is null then select teacher_id into v from yttm.pages where exam_id = p_exam and work_no = p_no limit 1; end if;
  if v is null and exists (select 1 from yttm.students where teacher_id = t.id and work_no = p_no) then return t.id; end if;
  if v is null then select teacher_id into v from yttm.students where work_no = p_no order by created_at limit 1; end if;
  v := coalesce(v, t.id);
  if v <> t.id and t.role <> 'admin' then raise exception 'Bu iş nömrəsi başqa müəllimin şagirdidir. Nömrəni yoxlayın'; end if;
  return v;
end $$;

-- kart yenidən skan olunanda ekranda verilmiş yazılı ballar itmir
create or replace function yttm.keep_w(p_old jsonb, p_new jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_agg(case when jsonb_typeof(n.v -> 'w') = 'array' and jsonb_typeof(p_old -> (n.i::int - 1) -> 'w') = 'array' then n.v || jsonb_build_object('w',
    coalesce((select jsonb_agg(case when w.v = 'null'::jsonb then coalesce(p_old -> (n.i::int - 1) -> 'w' -> (w.i::int - 1), 'null'::jsonb) else w.v end order by w.i) from jsonb_array_elements(n.v -> 'w') with ordinality w(v, i)), '[]')) else n.v end order by n.i)
  from jsonb_array_elements(p_new) with ordinality n(v, i)
$$;

create or replace function public.yttm_result_save(p_token text, p_exam uuid, p_no int, p_grp text, p_variant text, p_sinif int, p_answers jsonb, p_flags jsonb, p_replace boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); e yttm.exams; r yttm.results; v_tid uuid; v_ans jsonb := p_answers; v_same boolean;
begin
  e := yttm.joins(t, p_exam);
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or pg_column_size(p_answers) > 12000 or pg_column_size(p_flags) > 12000 then raise exception 'Cavablar düzgün deyil'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_exam::text || p_no, 0));
  v_tid := yttm.owner_of(t, p_exam, p_no);
  select * into r from yttm.results where exam_id = p_exam and work_no = p_no;
  if r.id is not null then
    if r.grp = p_grp then v_ans := yttm.keep_w(r.answers, p_answers); end if;
    v_same := r.answers = v_ans and r.variant = p_variant and r.grp = p_grp;
    if v_same or not coalesce(p_replace, false) then return yttm.result_view(r) || jsonb_build_object('status', case when v_same then 'same' else 'exists' end); end if;
  end if;
  insert into yttm.results (teacher_id, exam_id, work_no, grp, variant, sinif, answers, flags)
  values (v_tid, p_exam, p_no, p_grp, p_variant, p_sinif, v_ans, coalesce(p_flags, '[]'))
  on conflict (exam_id, work_no) do update set grp = excluded.grp, sinif = excluded.sinif, variant = excluded.variant, answers = excluded.answers, flags = excluded.flags, scanned_at = now()
  returning * into r;
  return yttm.result_view(r) || jsonb_build_object('status', 'saved');
end $$;

create or replace function public.yttm_result_update(p_token text, p_id uuid, p_no int, p_grp text, p_variant text, p_answers jsonb, p_flags jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); r yttm.results; v_tid uuid;
begin
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or pg_column_size(p_answers) > 12000 or pg_column_size(p_flags) > 12000 then raise exception 'Cavablar düzgün deyil'; end if;
  select * into r from yttm.results where id = p_id and (teacher_id = t.id or t.role = 'admin') for update;
  if r.id is null then raise exception 'Nəticə tapılmadı'; end if; v_tid := r.teacher_id;
  if r.work_no <> p_no then
    if exists (select 1 from yttm.results where exam_id = r.exam_id and id <> p_id and work_no = p_no) then raise exception 'Bu iş nömrəsində artıq nəticə var'; end if;
    v_tid := yttm.owner_of(t, r.exam_id, p_no);
  end if;
  update yttm.results set work_no = p_no, teacher_id = v_tid, grp = p_grp, variant = p_variant, answers = p_answers, flags = coalesce(p_flags, '[]') where id = p_id;
  update yttm.pages set teacher_id = v_tid where exam_id = r.exam_id and work_no = p_no and teacher_id <> v_tid;
end $$;

create or replace function public.yttm_result_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.results where id = p_id and (teacher_id = t.id or t.role = 'admin'); end $$;

create or replace function public.yttm_grade(p_token text, p_exam uuid, p_no int, p_s int, p_q int, p_v int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v jsonb;
begin
  if p_s not between 0 and 2 or p_q not between 0 and 9 or p_v not between 0 and 10 then raise exception 'Bal düzgün deyil'; end if;
  update yttm.results set answers = jsonb_set(answers, array[p_s::text, 'w', p_q::text], coalesce(to_jsonb(p_v), 'null'::jsonb))
   where exam_id = p_exam and work_no = p_no and (teacher_id = t.id or t.role = 'admin') and jsonb_array_length(answers -> p_s -> 'w') > p_q returning answers into v;
  if v is null then raise exception 'Bu şagirdin cavab kartı hələ oxunmayıb'; end if;
  return v;
end $$;

-- ---------- şəkillər ----------
create or replace function public.yttm_page_save(p_token text, p_exam uuid, p_no int, p_page int, p_mime text, p_img text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); e yttm.exams; v_tid uuid;
begin
  e := yttm.joins(t, p_exam);
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  if length(coalesce(p_img, '')) > 800000 then raise exception 'Şəkil çox böyükdür'; end if;
  -- pulsuz bazanın yeri 500 MB-dır: dolmamış dayanır ki, nəticələr yazıla bilsin
  if pg_catalog.pg_total_relation_size('yttm.pages') > 380000000 then raise exception 'Şəkillər üçün yer dolub. Köhnə sınaqların şəkillərini silin'; end if;
  v_tid := yttm.owner_of(t, p_exam, p_no);
  insert into yttm.pages (exam_id, teacher_id, work_no, page, mime, img) values (p_exam, v_tid, p_no, p_page, p_mime, pg_catalog.decode(p_img, 'base64'))
  on conflict (exam_id, work_no, page) do update set mime = excluded.mime, img = excluded.img, created_at = now();
end $$;
create or replace function public.yttm_page_delete(p_token text, p_exam uuid, p_no int, p_page int) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.pages where exam_id = p_exam and (teacher_id = t.id or t.role = 'admin') and (p_no is null or (work_no = p_no and (p_page is null or page = p_page))); end $$;

-- ---------- yazılıların linklə yoxlanması ----------
-- parts: [{g: qrup, s: fənnin sırası, id: açardakı adı, m: ən yüksək bal nömrəsi}]
create or replace function public.yttm_link_create(p_token text, p_exam uuid, p_label text, p_school text, p_parts jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); e yttm.exams; x jsonb; v_code text := ''; b bytea := extensions.gen_random_bytes(16); i int; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  e := yttm.joins(t, p_exam);
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) not between 1 and 12 or pg_column_size(p_parts) > 4000 then raise exception 'Fənn seçilməyib'; end if;
  for x in select * from jsonb_array_elements(p_parts) loop
    if coalesce(x ->> 'g', '') not in ('1RK','1Rİ','2','3DT','3TC','4','B') or coalesce(x ->> 's', '') !~ '^[0-2]$' or coalesce(x ->> 'm', '') !~ '^(4|10)$' or coalesce(length(x ->> 'id'), 0) not between 1 and 40 then raise exception 'Fənn düzgün deyil'; end if;
  end loop;
  if (select count(*) from yttm.links where exam_id = p_exam and teacher_id = t.id) >= 60 then raise exception 'Bu sınaqda çox link var, köhnələri silin'; end if;
  for i in 0..15 loop v_code := v_code || substr(abc, get_byte(b, i) % 32 + 1, 1); end loop;
  insert into yttm.links (code, exam_id, teacher_id, label, school, parts) values (v_code, p_exam, t.id, left(trim(coalesce(p_label, '')), 80), left(trim(coalesce(p_school, '')), 160), p_parts);
  return v_code;
end $$;
create or replace function public.yttm_links(p_token text, p_exam uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'label', k.label, 'school', k.school, 'parts', k.parts, 'marks', k.marks, 'last_used', k.last_used, 'expires_at', k.expires_at, 'by', o.full_name, 'mine', k.teacher_id = t.id) order by k.created_at)
    from yttm.links k join yttm.teachers o on o.id = k.teacher_id where k.exam_id = p_exam and (k.teacher_id = t.id or t.role = 'admin') and k.expires_at > now()), '[]');
end $$;
create or replace function public.yttm_link_delete(p_token text, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.links where code = p_code and (teacher_id = t.id or t.role = 'admin'); end $$;

-- link işləyirsə, onu qaytarır; sahibi bağlanıbsa və ya sınaq ona bağlanıbsa, link də dayanır
create or replace function yttm.link_of(p_code text) returns yttm.links language plpgsql stable security definer set search_path = '' as $$
declare k yttm.links;
begin
  select x.* into k from yttm.links x join yttm.teachers o on o.id = x.teacher_id join yttm.exams e on e.id = x.exam_id
   where x.code = upper(trim(coalesce(p_code, ''))) and x.expires_at > now() and o.status = 'active' and (e.teacher_id = o.id or o.role = 'admin' or e.shared);
  if k.code is null then raise exception 'Bu link artıq işləmir. Göndərən müəllimdən yenisini istəyin'; end if;
  return k;
end $$;
-- linkin əhatə etdiyi nəticələr: admin linkində hamı və ya bir məktəb, müəllim linkində yalnız öz şagirdləri
create or replace function yttm.link_rows(k yttm.links) returns table (r yttm.results, part jsonb) language sql stable security definer set search_path = '' as $$
  select r, p from yttm.results r join jsonb_array_elements(k.parts) p on p ->> 'g' = r.grp join yttm.teachers x on x.id = r.teacher_id join yttm.teachers o on o.id = k.teacher_id
   where r.exam_id = k.exam_id and (o.role = 'admin' or r.teacher_id = o.id) and (k.school = '' or yttm.norm(x.school) = yttm.norm(k.school))
$$;
-- yoxlayana şagirdin adı, nömrəsi və məktəbi göndərilmir
create or replace function public.yttm_mark_open(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare k yttm.links := yttm.link_of(p_code); e yttm.exams; v_keys jsonb := '{}'; p jsonb; g text; v text; w jsonb;
begin
  select * into e from yttm.exams where id = k.exam_id;
  for p in select * from jsonb_array_elements(k.parts) loop g := left(p ->> 'g', 1);
    foreach v in array array['A','B'] loop w := e.keys -> g -> v -> (p ->> 'id') -> 'w';
      if w is not null then v_keys := v_keys || jsonb_build_object(g, coalesce(v_keys -> g, '{}') || jsonb_build_object(v, coalesce(v_keys -> g -> v, '{}') || jsonb_build_object(p ->> 'id', jsonb_build_object('w', w)))); end if;
    end loop;
  end loop;
  update yttm.links set last_used = now() where code = k.code;
  return jsonb_build_object('exam', jsonb_build_object('id', e.id, 'title', e.title, 'exam_date', e.exam_date, 'settings', e.settings, 'keys', v_keys), 'label', k.label, 'parts', k.parts,
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', (z.r).id, 'grp', (z.r).grp, 'variant', (z.r).variant, 's', (z.part ->> 's')::int, 'w', (z.r).answers -> (z.part ->> 's')::int -> 'w',
      'pages', coalesce((select jsonb_agg(q.page order by q.page) from yttm.pages q where q.exam_id = k.exam_id and q.work_no = (z.r).work_no and q.page > 1), '[]')) order by (z.r).work_no, (z.part ->> 's'))
      from yttm.link_rows(k) z), '[]'));
end $$;
create or replace function public.yttm_mark_image(p_code text, p_result uuid, p_page int) returns text
language plpgsql security definer set search_path = '' as $$
declare k yttm.links := yttm.link_of(p_code); n int; v text;
begin
  select (z.r).work_no into n from yttm.link_rows(k) z where (z.r).id = p_result limit 1;
  select 'data:' || q.mime || ';base64,' || translate(pg_catalog.encode(q.img, 'base64'), E'\n', '') into v from yttm.pages q where q.exam_id = k.exam_id and q.work_no = n and q.page = p_page and q.page > 1;
  return v;
end $$;
create or replace function public.yttm_mark_grade(p_code text, p_result uuid, p_s int, p_q int, p_v int) returns void
language plpgsql security definer set search_path = '' as $$
declare k yttm.links := yttm.link_of(p_code); v_max int; v uuid;
begin
  select (z.part ->> 'm')::int into v_max from yttm.link_rows(k) z where (z.r).id = p_result and (z.part ->> 's')::int = p_s;
  if v_max is null then raise exception 'Bu iş linkə aid deyil'; end if;
  if p_q not between 0 and 9 or p_v not between 0 and v_max then raise exception 'Bal düzgün deyil'; end if;
  update yttm.results set answers = jsonb_set(answers, array[p_s::text, 'w', p_q::text], coalesce(to_jsonb(p_v), 'null'::jsonb)) where id = p_result and jsonb_array_length(answers -> p_s -> 'w') > p_q returning id into v;
  if v is null then raise exception 'Bal yazılmadı, səhifəni yeniləyin'; end if;
  update yttm.links set marks = marks + 1, last_used = now() where code = k.code;
end $$;

-- ---------- şagird: ad və müəllim nəticənin sahibindən götürülür ----------
create or replace function public.yttm_lookup(p_code text, p_no int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e yttm.exams; r yttm.results; v_name text; v_exam jsonb;
begin
  select * into e from yttm.exams where code = upper(trim(p_code));
  if e.id is null then return jsonb_build_object('error', 'Bu sınaq tapılmadı'); end if;
  if not e.is_public then return jsonb_build_object('error', 'Müəllim bu sınağın nəticələrini hələ açmayıb'); end if;
  if p_no is not null then select * into r from yttm.results where exam_id = e.id and work_no = p_no; end if;
  v_exam := jsonb_build_object('title', e.title, 'exam_date', e.exam_date, 'teacher', (select t.full_name from yttm.teachers t where t.id = coalesce(r.teacher_id, e.teacher_id)));
  if p_no is null then return jsonb_build_object('exam', v_exam); end if;
  if r.id is null then return jsonb_build_object('error', 'Bu iş nömrəsi ilə nəticə tapılmadı'); end if;
  select left(split_part(full_name, ' ', 1), 1) || '. ' || split_part(full_name, ' ', 2) into v_name from yttm.students where teacher_id = r.teacher_id and work_no = p_no;
  return jsonb_build_object('exam', v_exam || jsonb_build_object('settings', e.settings, 'keys', jsonb_build_object(left(r.grp, 1), e.keys -> left(r.grp, 1))),
    'result', jsonb_build_object('work_no', r.work_no, 'grp', r.grp, 'variant', r.variant, 'sinif', r.sinif, 'answers', r.answers, 'flags', r.flags), 'name', coalesce(v_name, ''));
end $$;

-- ---------- admin ----------
create or replace function public.yttm_admin_teachers(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  return (select jsonb_agg(yttm.me_json(x) || jsonb_build_object('status', x.status, 'created_at', x.created_at, 'last_login', x.last_login,
      'lists', (select count(*) from yttm.lists l where l.teacher_id = x.id), 'students', (select count(*) from yttm.students s where s.teacher_id = x.id),
      'exams', (select count(*) from yttm.exams e where e.teacher_id = x.id or exists (select 1 from yttm.results r where r.exam_id = e.id and r.teacher_id = x.id)), 'results', (select count(*) from yttm.results r where r.teacher_id = x.id))
    order by (x.status = 'pending') desc, x.created_at) from yttm.teachers x);
end $$;
create or replace function public.yttm_admin_teacher(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token); x yttm.teachers;
begin
  select * into x from yttm.teachers where id = p_id;
  if x.id is null then raise exception 'Müəllim tapılmadı'; end if;
  return jsonb_build_object('teacher', yttm.me_json(x) || jsonb_build_object('status', x.status, 'created_at', x.created_at, 'last_login', x.last_login),
    'lists', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name) order by l.created_at) from yttm.lists l where l.teacher_id = x.id), '[]'),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'list_id', s.list_id, 'full_name', s.full_name, 'work_no', s.work_no, 'self', s.self_added) order by s.work_no) from yttm.students s where s.teacher_id = x.id), '[]'),
    -- öz sınaqları və şagirdlərinin qatıldığı ümumi sınaqlar; say yalnız onun şagirdləridir
    'exams', coalesce((select jsonb_agg(yttm.exam_view(t, e) || jsonb_build_object('count', (select count(*) from yttm.results r where r.exam_id = e.id and r.teacher_id = x.id)) order by e.exam_date desc, e.created_at desc) from yttm.exams e
      where e.teacher_id = x.id or exists (select 1 from yttm.results r where r.exam_id = e.id and r.teacher_id = x.id)), '[]'));
end $$;
-- açar yazmaq icazəsi və məktəbin adı
create or replace function public.yttm_admin_perm(p_token text, p_id uuid, p_can_key boolean, p_school text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  if length(coalesce(p_school, '')) > 160 then raise exception 'Məktəb adı çox uzundur'; end if;
  update yttm.teachers set can_key = coalesce(p_can_key, can_key), school = coalesce(trim(p_school), school) where id = p_id;
end $$;
-- qeydiyyatda məktəb siyahıdan seçilsin ki, eyni məktəb iki cür yazılmasın
create or replace function public.yttm_schools() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(s order by s), '[]') from (select min(trim(school)) s from yttm.teachers where status = 'active' and trim(school) <> '' group by yttm.norm(school) limit 300) x
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, n.nspname ns from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'yttm' or (n.nspname = 'public' and p.proname like 'yttm\_%') loop
    execute format('revoke all on function %s from public', f.sig);
    if f.ns = 'public' then execute format('grant execute on function %s to anon, authenticated', f.sig); end if;
  end loop;
end $$;
