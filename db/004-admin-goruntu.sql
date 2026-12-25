-- Admin: bütün müəllimlərin siyahı, şagird, sınaq və nəticələrinə baxmaq (yalnız oxumaq), müəllimi silmək.
-- Müəllimlər bir-birini görmür: bütün funksiyalar yttm.admin() yoxlamasından keçir.

-- Baş admin ilk açılan hesabdır; başqa admin onu silə, bağlaya, rolunu və ya şifrəsini dəyişə bilməz.
create or replace function yttm.guard_head(p_me uuid, p_id uuid) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_id <> p_me and p_id = (select id from yttm.teachers order by created_at, id limit 1) then raise exception 'Baş adminin hesabını dəyişmək olmaz'; end if;
end $$;
revoke all on function yttm.guard_head(uuid, uuid) from public;

create or replace function public.yttm_admin_teachers(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  return (select jsonb_agg(yttm.me_json(x) || jsonb_build_object('status', x.status, 'created_at', x.created_at, 'last_login', x.last_login,
      'lists', (select count(*) from yttm.lists l where l.teacher_id = x.id), 'students', (select count(*) from yttm.students s where s.teacher_id = x.id),
      'exams', (select count(*) from yttm.exams e where e.teacher_id = x.id), 'results', (select count(*) from yttm.results r where r.teacher_id = x.id))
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
    'exams', coalesce((select jsonb_agg(yttm.exam_json(e) order by e.created_at desc) from yttm.exams e where e.teacher_id = x.id), '[]'));
end $$;

create or replace function public.yttm_admin_results(p_token text, p_exam uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'work_no', r.work_no, 'grp', r.grp, 'variant', r.variant, 'sinif', r.sinif,
      'answers', r.answers, 'flags', r.flags, 'scanned_at', r.scanned_at) order by r.scanned_at desc) from yttm.results r where r.exam_id = p_exam), '[]');
end $$;

create or replace function public.yttm_admin_exams(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'exam_date', e.exam_date, 'is_public', e.is_public, 'teacher_id', x.id, 'teacher', x.full_name, 'school', x.school,
      'count', (select count(*) from yttm.results r where r.exam_id = e.id)) order by e.exam_date desc, e.created_at desc) from yttm.exams e join yttm.teachers x on x.id = e.teacher_id), '[]');
end $$;

create or replace function public.yttm_admin_delete(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  if p_id = t.id then raise exception 'Öz hesabınızı silə bilməzsiniz'; end if;
  perform yttm.guard_head(t.id, p_id);
  delete from yttm.teachers where id = p_id;
end $$;

create or replace function public.yttm_admin_set(p_token text, p_id uuid, p_status text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  if p_id = t.id then raise exception 'Öz hesabınızın icazəsini dəyişə bilməzsiniz'; end if;
  perform yttm.guard_head(t.id, p_id);
  update yttm.teachers set status = coalesce(p_status, status), role = coalesce(p_role, role) where id = p_id;
  if p_status is distinct from 'active' and p_status is not null then delete from yttm.sessions where teacher_id = p_id; end if;
end $$;

create or replace function public.yttm_admin_password(p_token text, p_id uuid, p_new text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  perform yttm.guard_head(t.id, p_id);
  perform yttm.check_pass(p_new);
  update yttm.teachers set pass_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), failed = 0, locked_until = null where id = p_id;
  delete from yttm.sessions where teacher_id = p_id and p_id <> t.id;
end $$;

do $$ declare f text; begin
  foreach f in array array['yttm_admin_teacher(text, uuid)', 'yttm_admin_results(text, uuid)', 'yttm_admin_exams(text)', 'yttm_admin_delete(text, uuid)'] loop
    execute format('revoke all on function public.%s from public', f); execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
