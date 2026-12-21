-- YTTM sınaq nəticələri — verilənlər bazası.
-- Cədvəllər API-yə açıq olmayan "yttm" sxemindədir; sayt onlara yalnız
-- public.yttm_* funksiyaları ilə, müəllimin giriş açarı (token) ilə çatır.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists yttm;
revoke all on schema yttm from public;

create table yttm.teachers (
  id uuid primary key default gen_random_uuid(),
  login text not null unique,
  full_name text not null,
  school text not null default '',
  pass_hash text not null,
  role text not null default 'teacher' check (role in ('teacher','admin')),
  status text not null default 'pending' check (status in ('pending','active','blocked')),
  failed int not null default 0,
  locked_until timestamptz,
  last_login timestamptz,
  created_at timestamptz not null default now()
);
create table yttm.sessions (
  token_hash bytea primary key,
  teacher_id uuid not null references yttm.teachers on delete cascade,
  expires_at timestamptz not null
);
create index on yttm.sessions (teacher_id);
create table yttm.lists (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references yttm.teachers on delete cascade,
  name text not null check (length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
create index on yttm.lists (teacher_id);
create table yttm.students (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references yttm.teachers on delete cascade,
  list_id uuid not null references yttm.lists on delete cascade,
  full_name text not null check (length(full_name) between 1 and 120),
  work_no int not null check (work_no between 1 and 99999),
  unique (teacher_id, work_no)
);
create index on yttm.students (list_id);
create table yttm.exams (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references yttm.teachers on delete cascade,
  title text not null check (length(title) between 1 and 120),
  exam_date date not null default current_date,
  settings jsonb not null default '{}',
  keys jsonb not null default '{}',
  code text not null unique,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);
create index on yttm.exams (teacher_id);
create table yttm.results (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references yttm.teachers on delete cascade,
  exam_id uuid not null references yttm.exams on delete cascade,
  work_no int not null check (work_no between 1 and 99999),
  grp text not null check (grp in ('1RK','1Rİ','2','3DT','3TC','4')),
  variant text not null check (variant in ('A','B')),
  sinif int,
  answers jsonb not null,
  flags jsonb not null default '[]',
  scanned_at timestamptz not null default now(),
  unique (exam_id, work_no)
);
create index on yttm.results (teacher_id);

alter table yttm.teachers enable row level security;
alter table yttm.sessions enable row level security;
alter table yttm.lists    enable row level security;
alter table yttm.students enable row level security;
alter table yttm.exams    enable row level security;
alter table yttm.results  enable row level security;

-- ---------- daxili köməkçilər ----------
create function yttm.who(p_token text) returns yttm.teachers
language plpgsql stable security definer set search_path = '' as $$
declare t yttm.teachers;
begin
  select x.* into t from yttm.sessions s join yttm.teachers x on x.id = s.teacher_id
   where s.token_hash = extensions.digest(coalesce(p_token,''), 'sha256') and s.expires_at > now();
  if t.id is null or t.status <> 'active' then raise exception 'SESSION'; end if;
  return t;
end $$;

create function yttm.admin(p_token text) returns yttm.teachers
language plpgsql stable security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  if t.role <> 'admin' then raise exception 'Bu əməliyyat yalnız admin üçündür'; end if;
  return t;
end $$;

create function yttm.me_json(t yttm.teachers) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', t.id, 'login', t.login, 'full_name', t.full_name, 'school', t.school, 'role', t.role)
$$;

create function yttm.exam_json(e yttm.exams) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'exam_date', e.exam_date, 'settings', e.settings,
    'keys', e.keys, 'code', e.code, 'is_public', e.is_public, 'created_at', e.created_at,
    'count', (select count(*) from yttm.results r where r.exam_id = e.id))
$$;

create function yttm.check_pass(p text) returns void language plpgsql immutable set search_path = '' as $$
begin
  if length(coalesce(p,'')) < 6 then raise exception 'Şifrə ən azı 6 simvol olmalıdır'; end if;
  if octet_length(p) > 72 then raise exception 'Şifrə çox uzundur'; end if;
end $$;

-- ---------- hesab ----------
create function public.yttm_register(p_login text, p_pass text, p_name text, p_school text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_login text := lower(trim(p_login)); v_first boolean;
begin
  if v_login !~ '^[a-z0-9._@+-]{3,80}$' then
    raise exception 'İstifadəçi adı 3-80 simvol olmalı, yalnız latın hərfi, rəqəm və . _ - @ işarələrindən ibarət olmalıdır'; end if;
  perform yttm.check_pass(p_pass);
  if length(trim(coalesce(p_name,''))) not between 3 and 120 then raise exception 'Ad və soyadı yazın'; end if;
  if length(coalesce(p_school,'')) > 160 then raise exception 'Məktəb adı çox uzundur'; end if;
  perform pg_advisory_xact_lock(778101);
  if (select count(*) from yttm.teachers where status = 'pending' and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Hazırda çox qeydiyyat var, bir saatdan sonra yenidən yoxlayın'; end if;
  if exists (select 1 from yttm.teachers where login = v_login) then raise exception 'Bu istifadəçi adı artıq tutulub'; end if;
  v_first := not exists (select 1 from yttm.teachers);
  insert into yttm.teachers (login, full_name, school, pass_hash, role, status)
  values (v_login, trim(p_name), trim(coalesce(p_school,'')), extensions.crypt(p_pass, extensions.gen_salt('bf', 10)),
          case when v_first then 'admin' else 'teacher' end, case when v_first then 'active' else 'pending' end);
  return jsonb_build_object('status', case when v_first then 'active' else 'pending' end);
end $$;

-- Səhv cəhdlərin sayı yadda qalsın deyə giriş xətaları exception yox, {error} kimi qaytarılır.
create function public.yttm_login(p_login text, p_pass text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers; v_token text;
begin
  select * into t from yttm.teachers where login = lower(trim(p_login)) for update;
  if t.id is null then return jsonb_build_object('error', 'İstifadəçi adı və ya şifrə səhvdir'); end if;
  if t.locked_until > now() then return jsonb_build_object('error', 'Çox səhv cəhd oldu. 10 dəqiqə sonra yenidən yoxlayın'); end if;
  if t.pass_hash <> extensions.crypt(coalesce(p_pass,''), t.pass_hash) then
    update yttm.teachers set failed = case when failed >= 7 then 0 else failed + 1 end,
      locked_until = case when failed >= 7 then now() + interval '10 minutes' end where id = t.id;
    return jsonb_build_object('error', 'İstifadəçi adı və ya şifrə səhvdir');
  end if;
  if t.status = 'pending' then return jsonb_build_object('error', 'Hesabınız hələ təsdiqlənməyib. Admin təsdiq edəndən sonra daxil ola bilərsiniz'); end if;
  if t.status = 'blocked' then return jsonb_build_object('error', 'Hesabınız bağlanıb. Adminlə əlaqə saxlayın'); end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  delete from yttm.sessions where expires_at < now();
  insert into yttm.sessions values (extensions.digest(v_token, 'sha256'), t.id, now() + interval '60 days');
  update yttm.teachers set failed = 0, locked_until = null, last_login = now() where id = t.id;
  return jsonb_build_object('token', v_token, 'me', yttm.me_json(t));
end $$;

create function public.yttm_logout(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from yttm.sessions where token_hash = extensions.digest(coalesce(p_token,''), 'sha256')
$$;

create function public.yttm_password(p_token text, p_old text, p_new text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  if t.pass_hash <> extensions.crypt(coalesce(p_old,''), t.pass_hash) then raise exception 'Köhnə şifrə səhvdir'; end if;
  perform yttm.check_pass(p_new);
  update yttm.teachers set pass_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = t.id;
  delete from yttm.sessions where teacher_id = t.id and token_hash <> extensions.digest(p_token, 'sha256');
end $$;

-- ---------- müəllimin məlumatları ----------
create function public.yttm_data(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return jsonb_build_object(
    'me', yttm.me_json(t),
    'pending', case when t.role = 'admin' then (select count(*) from yttm.teachers where status = 'pending') else 0 end,
    'lists', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name) order by l.created_at) from yttm.lists l where l.teacher_id = t.id), '[]'),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'list_id', s.list_id, 'full_name', s.full_name, 'work_no', s.work_no) order by s.work_no) from yttm.students s where s.teacher_id = t.id), '[]'),
    'exams', coalesce((select jsonb_agg(yttm.exam_json(e) order by e.created_at desc) from yttm.exams e where e.teacher_id = t.id), '[]'));
end $$;

create function public.yttm_list_save(p_token text, p_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v uuid;
begin
  if length(trim(coalesce(p_name,''))) not between 1 and 80 then raise exception 'Siyahının adını yazın'; end if;
  if p_id is null then
    insert into yttm.lists (teacher_id, name) values (t.id, trim(p_name)) returning id into v;
  else
    update yttm.lists set name = trim(p_name) where id = p_id and teacher_id = t.id returning id into v;
  end if;
  if v is null then raise exception 'Siyahı tapılmadı'; end if;
  return v;
end $$;

create function public.yttm_list_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.lists where id = p_id and teacher_id = t.id; end $$;

create function public.yttm_students_add(p_token text, p_list uuid, p_names text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v_next int; v_name text; v_n int := 0;
begin
  if not exists (select 1 from yttm.lists where id = p_list and teacher_id = t.id) then raise exception 'Siyahı tapılmadı'; end if;
  if coalesce(array_length(p_names, 1), 0) > 500 then raise exception 'Bir dəfəyə ən çox 500 şagird əlavə edin'; end if;
  perform 1 from yttm.teachers where id = t.id for update;
  select greatest(10000, coalesce(max(work_no), 10000)) + 1 into v_next from yttm.students where teacher_id = t.id;
  foreach v_name in array coalesce(p_names, '{}') loop
    v_name := left(trim(regexp_replace(v_name, '\s+', ' ', 'g')), 120);
    continue when v_name = '';
    if v_next > 99999 then raise exception 'İş nömrələri bitib. Köhnə siyahıları silin'; end if;
    insert into yttm.students (teacher_id, list_id, full_name, work_no) values (t.id, p_list, v_name, v_next);
    v_next := v_next + 1; v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

create function public.yttm_student_save(p_token text, p_id uuid, p_name text, p_no int) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  if length(trim(coalesce(p_name,''))) not between 1 and 120 then raise exception 'Ad və soyadı yazın'; end if;
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  if exists (select 1 from yttm.students where teacher_id = t.id and work_no = p_no and id <> p_id) then
    raise exception 'Bu iş nömrəsi başqa şagirddədir'; end if;
  update yttm.students set full_name = trim(p_name), work_no = p_no where id = p_id and teacher_id = t.id;
end $$;

create function public.yttm_student_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.students where id = p_id and teacher_id = t.id; end $$;

create function public.yttm_exam_create(p_token text, p_title text, p_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); e yttm.exams; v_code text; i int;
  abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea;
begin
  if length(trim(coalesce(p_title,''))) not between 1 and 120 then raise exception 'Sınağın adını yazın'; end if;
  loop
    v_code := ''; b := extensions.gen_random_bytes(6);
    for i in 0..5 loop v_code := v_code || substr(abc, get_byte(b, i) % 32 + 1, 1); end loop;
    exit when not exists (select 1 from yttm.exams where code = v_code);
  end loop;
  insert into yttm.exams (teacher_id, title, exam_date, code)
  values (t.id, trim(p_title), coalesce(p_date, current_date), v_code) returning * into e;
  return yttm.exam_json(e);
end $$;

create function public.yttm_exam_update(p_token text, p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); e yttm.exams;
begin
  if pg_column_size(p_patch) > 40000 then raise exception 'Məlumat çox böyükdür'; end if;
  update yttm.exams set
    title = coalesce(nullif(trim(p_patch ->> 'title'), ''), title),
    exam_date = coalesce((p_patch ->> 'exam_date')::date, exam_date),
    keys = coalesce(p_patch -> 'keys', keys),
    settings = coalesce(p_patch -> 'settings', settings),
    is_public = coalesce((p_patch ->> 'is_public')::boolean, is_public)
  where id = p_id and teacher_id = t.id returning * into e;
  if e.id is null then raise exception 'Sınaq tapılmadı'; end if;
  return yttm.exam_json(e);
end $$;

create function public.yttm_exam_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.exams where id = p_id and teacher_id = t.id; end $$;

create function public.yttm_results(p_token text, p_exam uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'work_no', r.work_no, 'grp', r.grp, 'variant', r.variant, 'sinif', r.sinif,
      'answers', r.answers, 'flags', r.flags, 'scanned_at', r.scanned_at) order by r.scanned_at desc)
    from yttm.results r where r.exam_id = p_exam and r.teacher_id = t.id), '[]');
end $$;

-- status: saved | same (eyni kart təkrar skan olunub) | exists (bu nömrədə başqa cavablar var)
create function public.yttm_result_save(p_token text, p_exam uuid, p_no int, p_grp text, p_variant text, p_sinif int, p_answers jsonb, p_flags jsonb, p_replace boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); r yttm.results;
begin
  if not exists (select 1 from yttm.exams where id = p_exam and teacher_id = t.id) then raise exception 'Sınaq tapılmadı'; end if;
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or pg_column_size(p_answers) > 12000 or pg_column_size(p_flags) > 12000 then raise exception 'Cavablar düzgün deyil'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_exam::text || p_no, 0));
  select * into r from yttm.results where exam_id = p_exam and work_no = p_no;
  if r.id is not null and not coalesce(p_replace, false) then
    return jsonb_build_object('id', r.id, 'status', case when r.answers = p_answers and r.variant = p_variant and r.grp = p_grp then 'same' else 'exists' end);
  end if;
  insert into yttm.results (teacher_id, exam_id, work_no, grp, variant, sinif, answers, flags)
  values (t.id, p_exam, p_no, p_grp, p_variant, p_sinif, p_answers, coalesce(p_flags, '[]'))
  on conflict (exam_id, work_no) do update set grp = excluded.grp, sinif = excluded.sinif, variant = excluded.variant, answers = excluded.answers, flags = excluded.flags, scanned_at = now()
  returning * into r;
  return jsonb_build_object('id', r.id, 'status', 'saved');
end $$;

create function public.yttm_result_update(p_token text, p_id uuid, p_no int, p_grp text, p_variant text, p_answers jsonb, p_flags jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' or pg_column_size(p_answers) > 12000 or pg_column_size(p_flags) > 12000 then raise exception 'Cavablar düzgün deyil'; end if;
  if exists (select 1 from yttm.results a join yttm.results b on b.exam_id = a.exam_id where a.id = p_id and b.id <> p_id and b.work_no = p_no) then
    raise exception 'Bu iş nömrəsində artıq nəticə var'; end if;
  update yttm.results set work_no = p_no, grp = p_grp, variant = p_variant, answers = p_answers, flags = coalesce(p_flags, '[]')
   where id = p_id and teacher_id = t.id;
end $$;

create function public.yttm_result_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.results where id = p_id and teacher_id = t.id; end $$;

-- ---------- şagird: sınaq kodu + iş nömrəsi ----------
-- Soyad yalnız baş hərflə qaytarılır; müəllim nəticələri açmayıbsa, heç nə qaytarılmır.
create function public.yttm_lookup(p_code text, p_no int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e yttm.exams; r yttm.results; v_name text;
begin
  select * into e from yttm.exams where code = upper(trim(p_code));
  if e.id is null then return jsonb_build_object('error', 'Bu kodla sınaq tapılmadı'); end if;
  if not e.is_public then return jsonb_build_object('error', 'Müəllim bu sınağın nəticələrini hələ açmayıb'); end if;
  if p_no is null then return jsonb_build_object('exam', jsonb_build_object('title', e.title, 'exam_date', e.exam_date)); end if;
  select * into r from yttm.results where exam_id = e.id and work_no = p_no;
  if r.id is null then return jsonb_build_object('error', 'Bu iş nömrəsi ilə nəticə tapılmadı'); end if;
  select left(split_part(full_name, ' ', 1), 1) || '. ' || split_part(full_name, ' ', 2) into v_name
    from yttm.students where teacher_id = e.teacher_id and work_no = p_no;
  return jsonb_build_object('exam', jsonb_build_object('title', e.title, 'exam_date', e.exam_date, 'settings', e.settings, 'keys', jsonb_build_object(left(r.grp, 1), e.keys -> left(r.grp, 1))),
    'result', jsonb_build_object('work_no', r.work_no, 'grp', r.grp, 'variant', r.variant, 'sinif', r.sinif, 'answers', r.answers, 'flags', r.flags), 'name', coalesce(v_name, ''));
end $$;

-- ---------- admin ----------
create function public.yttm_admin_teachers(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  return (select jsonb_agg(yttm.me_json(x) || jsonb_build_object('status', x.status, 'created_at', x.created_at, 'last_login', x.last_login)
    order by (x.status = 'pending') desc, x.created_at) from yttm.teachers x);
end $$;

create function public.yttm_admin_set(p_token text, p_id uuid, p_status text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  if p_id = t.id then raise exception 'Öz hesabınızın icazəsini dəyişə bilməzsiniz'; end if;
  update yttm.teachers set status = coalesce(p_status, status), role = coalesce(p_role, role) where id = p_id;
  if p_status is distinct from 'active' and p_status is not null then delete from yttm.sessions where teacher_id = p_id; end if;
end $$;

create function public.yttm_admin_reject(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin delete from yttm.teachers where id = p_id and status = 'pending'; end $$;

create function public.yttm_admin_password(p_token text, p_id uuid, p_new text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  perform yttm.check_pass(p_new);
  update yttm.teachers set pass_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), failed = 0, locked_until = null where id = p_id;
  delete from yttm.sessions where teacher_id = p_id and p_id <> t.id;
end $$;

revoke all on all functions in schema yttm from public;
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'yttm\_%' loop
    execute format('revoke all on function %s from public', f.sig);
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;
end $$;
