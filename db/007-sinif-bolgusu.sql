-- Bir hesabla bir neçə nəfər eyni anda işləyir: hər kəs öz sinfini (siyahını) seçir, başqasının dəyişikliyi özü gəlir.
-- Bir neçə dəfə işlətmək olar; mövcud məlumatı silmir.
alter table yttm.results add column if not exists updated_at timestamptz not null default now();
create index if not exists results_changed on yttm.results (exam_id, updated_at);
create or replace function yttm.touch() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := pg_catalog.clock_timestamp(); return new; end $$;
drop trigger if exists results_touch on yttm.results;
create trigger results_touch before insert or update on yttm.results for each row execute function yttm.touch();
alter table yttm.links add column if not exists list_id uuid references yttm.lists on delete cascade;

-- son baxışdan sonra dəyişənlər; vaxtlar üst-üstə düşsün deyə 5 saniyə geriyə də baxılır
create or replace function public.yttm_changes(p_token text, p_exam uuid, p_since timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v_now timestamptz := clock_timestamp();
begin
  return jsonb_build_object('now', v_now,
    'count', (select count(*) from yttm.results r where r.exam_id = p_exam and (t.role = 'admin' or r.teacher_id = t.id)),
    'rows', case when p_since is null then '[]'::jsonb else coalesce((select jsonb_agg(yttm.result_view(r)) from yttm.results r where r.exam_id = p_exam and (t.role = 'admin' or r.teacher_id = t.id) and r.updated_at > p_since - interval '5 seconds'), '[]') end,
    'pages', case when p_since is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_array(p.work_no, p.page)) from yttm.pages p where p.exam_id = p_exam and (t.role = 'admin' or p.teacher_id = t.id) and p.created_at > p_since - interval '5 seconds'), '[]') end);
end $$;

-- link bir sinif üçün də ola bilər
create or replace function yttm.link_rows(k yttm.links) returns table (r yttm.results, part jsonb) language sql stable security definer set search_path = '' as $$
  select r, p from yttm.results r join jsonb_array_elements(k.parts) p on p ->> 'g' = r.grp join yttm.teachers x on x.id = r.teacher_id join yttm.teachers o on o.id = k.teacher_id
   where r.exam_id = k.exam_id and (o.role = 'admin' or r.teacher_id = o.id) and (k.school = '' or yttm.norm(x.school) = yttm.norm(k.school))
     and (k.list_id is null or exists (select 1 from yttm.students s where s.list_id = k.list_id and s.teacher_id = r.teacher_id and s.work_no = r.work_no))
$$;
create or replace function public.yttm_link_create(p_token text, p_exam uuid, p_label text, p_school text, p_parts jsonb, p_list uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v text;
begin
  if p_list is not null and not exists (select 1 from yttm.lists where id = p_list and teacher_id = t.id) then raise exception 'Siyahı tapılmadı'; end if;
  v := public.yttm_link_create(p_token, p_exam, p_label, p_school, p_parts);
  update yttm.links set list_id = p_list where code = v;
  return v;
end $$;
create or replace function public.yttm_links(p_token text, p_exam uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'label', k.label, 'school', k.school, 'list_id', k.list_id, 'parts', k.parts, 'marks', k.marks, 'last_used', k.last_used, 'expires_at', k.expires_at, 'by', o.full_name, 'mine', k.teacher_id = t.id) order by k.created_at)
    from yttm.links k join yttm.teachers o on o.id = k.teacher_id where k.exam_id = p_exam and (k.teacher_id = t.id or t.role = 'admin') and k.expires_at > now()), '[]');
end $$;

do $$ declare f text; begin
  revoke all on function yttm.touch() from public; revoke all on function yttm.link_rows(yttm.links) from public;
  foreach f in array array['yttm_changes(text, uuid, timestamptz)', 'yttm_link_create(text, uuid, text, text, jsonb, uuid)', 'yttm_links(text, uuid)'] loop
    execute format('revoke all on function public.%s from public', f); execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
