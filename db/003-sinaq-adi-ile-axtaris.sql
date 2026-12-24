-- Şagird nəticəni sınaq kodu əvəzinə sınağın adı ilə axtarır. Böyük-kiçik hərf, boşluq, durğu işarəsi və ı/i, ə/e fərqi nəzərə alınmır.
create or replace function yttm.norm(p text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(translate(coalesce(p, ''), 'İIıƏəÖöÜüÇçŞşĞğ', 'iiieeoouuccssgg')), '[[:space:][:punct:]«»№–—]+', '', 'g')
$$;
revoke all on function yttm.norm(text) from public;

create or replace function public.yttm_lookup(p_code text, p_no int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare e yttm.exams; r yttm.results; v_name text; v_exam jsonb;
begin
  select * into e from yttm.exams where code = upper(trim(p_code));
  if e.id is null then return jsonb_build_object('error', 'Bu sınaq tapılmadı'); end if;
  if not e.is_public then return jsonb_build_object('error', 'Müəllim bu sınağın nəticələrini hələ açmayıb'); end if;
  v_exam := jsonb_build_object('title', e.title, 'exam_date', e.exam_date, 'teacher', (select t.full_name from yttm.teachers t where t.id = e.teacher_id));
  if p_no is null then return jsonb_build_object('exam', v_exam); end if;
  select * into r from yttm.results where exam_id = e.id and work_no = p_no;
  if r.id is null then return jsonb_build_object('error', 'Bu iş nömrəsi ilə nəticə tapılmadı'); end if;
  select left(split_part(full_name, ' ', 1), 1) || '. ' || split_part(full_name, ' ', 2) into v_name
    from yttm.students where teacher_id = e.teacher_id and work_no = p_no;
  return jsonb_build_object('exam', v_exam || jsonb_build_object('settings', e.settings, 'keys', jsonb_build_object(left(r.grp, 1), e.keys -> left(r.grp, 1))),
    'result', jsonb_build_object('work_no', r.work_no, 'grp', r.grp, 'variant', r.variant, 'sinif', r.sinif, 'answers', r.answers, 'flags', r.flags), 'name', coalesce(v_name, ''));
end $$;

-- Eyni adda bir neçə sınaq varsa (başqa müəllim və ya başqa tarix), şagird siyahıdan özününkünü seçir.
create or replace function public.yttm_find(p_title text, p_no int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_key text := yttm.norm(p_title); v_hits jsonb; v_open int; v_any int;
begin
  if v_key = '' or length(p_title) > 120 then return jsonb_build_object('error', 'Sınağın adını yaz'); end if;
  if p_no is null or p_no not between 1 and 99999 then return jsonb_build_object('error', 'İş nömrəni yaz'); end if;
  select count(*) filter (where e.is_public), count(*) into v_open, v_any from yttm.exams e where yttm.norm(e.title) = v_key or e.code = upper(trim(p_title));
  if v_any = 0 then return jsonb_build_object('error', 'Bu adda sınaq tapılmadı. Adı müəllimin dediyi kimi yaz'); end if;
  if v_open = 0 then return jsonb_build_object('error', 'Müəllim bu sınağın nəticələrini hələ açmayıb'); end if;
  select jsonb_agg(jsonb_build_object('code', x.code, 'title', x.title, 'exam_date', x.exam_date, 'teacher', x.full_name)) into v_hits from (
    select e.code, e.title, e.exam_date, t.full_name from yttm.exams e join yttm.teachers t on t.id = e.teacher_id
     where e.is_public and (yttm.norm(e.title) = v_key or e.code = upper(trim(p_title)))
       and exists (select 1 from yttm.results r where r.exam_id = e.id and r.work_no = p_no)
     order by e.exam_date desc, e.created_at desc limit 30) x;
  if v_hits is null then return jsonb_build_object('error', 'Bu sınaqda belə iş nömrəsi tapılmadı. Nömrəni yoxla'); end if;
  if jsonb_array_length(v_hits) = 1 then return public.yttm_lookup(v_hits -> 0 ->> 'code', p_no); end if;
  return jsonb_build_object('choices', v_hits);
end $$;
revoke all on function public.yttm_find(text, int) from public;
grant execute on function public.yttm_find(text, int) to anon, authenticated;
