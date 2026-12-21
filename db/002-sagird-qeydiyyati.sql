-- Şagirdin özünün siyahıya yazılması: hər siyahının qeydiyyat kodu var, müəllim onu açıb-bağlayır.
alter table yttm.lists add column join_code text unique, add column join_open boolean not null default false;
alter table yttm.students add column self_added boolean not null default false, add column created_at timestamptz not null default now();

create or replace function public.yttm_data(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return jsonb_build_object(
    'me', yttm.me_json(t),
    'pending', case when t.role = 'admin' then (select count(*) from yttm.teachers where status = 'pending') else 0 end,
    'lists', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'join_code', l.join_code, 'join_open', l.join_open) order by l.created_at) from yttm.lists l where l.teacher_id = t.id), '[]'),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'list_id', s.list_id, 'full_name', s.full_name, 'work_no', s.work_no, 'self', s.self_added) order by s.work_no) from yttm.students s where s.teacher_id = t.id), '[]'),
    'exams', coalesce((select jsonb_agg(yttm.exam_json(e) order by e.created_at desc) from yttm.exams e where e.teacher_id = t.id), '[]'));
end $$;

create function public.yttm_list_join(p_token text, p_id uuid, p_open boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); l yttm.lists; v_code text; b bytea; i int; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select * into l from yttm.lists where id = p_id and teacher_id = t.id for update;
  if l.id is null then raise exception 'Siyahı tapılmadı'; end if;
  v_code := l.join_code;
  while v_code is null loop
    v_code := ''; b := extensions.gen_random_bytes(6);
    for i in 0..5 loop v_code := v_code || substr(abc, get_byte(b, i) % 32 + 1, 1); end loop;
    if exists (select 1 from yttm.lists where join_code = v_code) then v_code := null; end if;
  end loop;
  update yttm.lists set join_code = v_code, join_open = coalesce(p_open, false) where id = l.id;
  return v_code;
end $$;

create function public.yttm_join_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l yttm.lists; t yttm.teachers;
begin
  select * into l from yttm.lists where join_code = upper(trim(p_code));
  if l.id is null then return jsonb_build_object('error', 'Bu kodla qeydiyyat tapılmadı. Kodu müəllimdən dəqiqləşdir'); end if;
  select * into t from yttm.teachers where id = l.teacher_id;
  if not l.join_open or t.status <> 'active' then return jsonb_build_object('error', 'Müəllim bu qeydiyyatı bağlayıb'); end if;
  return jsonb_build_object('list', l.name, 'teacher', t.full_name);
end $$;

-- Eyni ad varsa, nömrəni qaytarmır: başqasının adını yazıb onun nömrəsini öyrənmək olmasın.
create function public.yttm_join(p_code text, p_surname text, p_name text, p_father text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_info jsonb := public.yttm_join_info(p_code); l yttm.lists; v_full text; v_no int;
begin
  if v_info ? 'error' then return v_info; end if;
  if length(trim(coalesce(p_surname,''))) not between 2 and 40 or length(trim(coalesce(p_name,''))) not between 2 and 40 or length(trim(coalesce(p_father,''))) > 40 then
    raise exception 'Soyadını və adını tam yaz'; end if;
  v_full := trim(regexp_replace(concat_ws(' ', trim(p_surname), trim(p_name), trim(coalesce(p_father,''))), '\s+', ' ', 'g'));
  if v_full ~ '[][0-9<>@/\\_=+*#$%&{}|;:!?"(),]' then raise exception 'Ad və soyadda yalnız hərflər olmalıdır'; end if;
  select * into l from yttm.lists where join_code = upper(trim(p_code));
  perform 1 from yttm.teachers where id = l.teacher_id for update;
  if exists (select 1 from yttm.students where list_id = l.id and lower(full_name) = lower(v_full)) then
    return jsonb_build_object('error', 'Bu ad siyahıda artıq var. Nömrəni müəllimdən soruş. Adaşın varsa, ata adını da yaz'); end if;
  if (select count(*) from yttm.students where list_id = l.id and self_added and created_at > now() - interval '10 minutes') >= 150
     or (select count(*) from yttm.students where list_id = l.id) >= 1000 then
    return jsonb_build_object('error', 'Hazırda çox qeydiyyat var. Bir az sonra yenidən yoxla'); end if;
  select greatest(10000, coalesce(max(work_no), 10000)) + 1 into v_no from yttm.students where teacher_id = l.teacher_id;
  if v_no > 99999 then return jsonb_build_object('error', 'İş nömrələri bitib. Müəllimə xəbər ver'); end if;
  insert into yttm.students (teacher_id, list_id, full_name, work_no, self_added) values (l.teacher_id, l.id, v_full, v_no, true);
  return jsonb_build_object('work_no', v_no, 'name', v_full);
end $$;

revoke all on function public.yttm_list_join(text, uuid, boolean), public.yttm_join_info(text), public.yttm_join(text, text, text, text) from public;
grant execute on function public.yttm_list_join(text, uuid, boolean), public.yttm_join_info(text), public.yttm_join(text, text, text, text) to anon, authenticated;
