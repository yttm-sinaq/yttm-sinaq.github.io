-- Buraxılış sınaqları və kartların, yazılı vərəqlərin şəkilləri.
-- Sınağın növü exams.settings->>'kind' sahəsindədir: yoxdursa blok, b9 / b11 / b11n buraxılışdır.
alter table yttm.results drop constraint if exists results_grp_check;
alter table yttm.results add constraint results_grp_check check (grp in ('1RK','1Rİ','2','3DT','3TC','4','B'));

-- page: 1 cavab kartı, 2 və sonrası yazılı vərəqlər
create table if not exists yttm.pages (
  exam_id uuid not null references yttm.exams on delete cascade,
  teacher_id uuid not null references yttm.teachers on delete cascade,
  work_no int not null check (work_no between 1 and 99999),
  page smallint not null check (page between 1 and 9),
  mime text not null check (mime in ('image/webp','image/jpeg')),
  img bytea not null check (octet_length(img) between 100 and 600000),
  created_at timestamptz not null default now(),
  primary key (exam_id, work_no, page)
);
alter table yttm.pages alter column img set storage external;
create index if not exists pages_teacher on yttm.pages (teacher_id);
alter table yttm.pages enable row level security;
revoke all on yttm.pages from public;

-- nəticənin iş nömrəsi düzəldiləndə və ya nəticə silinəndə şəkilləri də onunla gedir
create or replace function yttm.pages_follow() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from yttm.pages where exam_id = old.exam_id and work_no = old.work_no;
  elsif new.work_no <> old.work_no then
    delete from yttm.pages p where p.exam_id = old.exam_id and p.work_no = new.work_no
      and exists (select 1 from yttm.pages q where q.exam_id = old.exam_id and q.work_no = old.work_no and q.page = p.page);
    update yttm.pages set work_no = new.work_no where exam_id = old.exam_id and work_no = old.work_no;
  end if;
  return null;
end $$;
drop trigger if exists results_pages on yttm.results;
create trigger results_pages after update of work_no or delete on yttm.results for each row execute function yttm.pages_follow();

create or replace function public.yttm_page_save(p_token text, p_exam uuid, p_no int, p_page int, p_mime text, p_img text) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  if not exists (select 1 from yttm.exams where id = p_exam and teacher_id = t.id) then raise exception 'Sınaq tapılmadı'; end if;
  if p_no is null or p_no not between 1 and 99999 then raise exception 'İş nömrəsi 1 ilə 99999 arasında olmalıdır'; end if;
  if length(coalesce(p_img, '')) > 800000 then raise exception 'Şəkil çox böyükdür'; end if;
  -- pulsuz bazanın yeri 500 MB-dır: dolmamış dayanır ki, nəticələr yazıla bilsin
  if pg_catalog.pg_total_relation_size('yttm.pages') > 380000000 then raise exception 'Şəkillər üçün yer dolub. Köhnə sınaqların şəkillərini silin'; end if;
  insert into yttm.pages (exam_id, teacher_id, work_no, page, mime, img) values (p_exam, t.id, p_no, p_page, p_mime, pg_catalog.decode(p_img, 'base64'))
  on conflict (exam_id, work_no, page) do update set mime = excluded.mime, img = excluded.img, created_at = now();
end $$;

-- siyahı şəkilsiz qaytarılır; şəkil ayrıca istənilir. Admin baxa bilir.
create or replace function public.yttm_pages(p_token text, p_exam uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin
  return jsonb_build_object('pages', coalesce((select jsonb_agg(jsonb_build_array(p.work_no, p.page, extract(epoch from p.created_at)::bigint) order by p.work_no, p.page) from yttm.pages p
     where p.exam_id = p_exam and (p.teacher_id = t.id or t.role = 'admin')), '[]'),
    'bytes', coalesce((select sum(octet_length(p.img)) from yttm.pages p where p.exam_id = p_exam and (p.teacher_id = t.id or t.role = 'admin')), 0),
    'used', round(pg_catalog.pg_total_relation_size('yttm.pages') / 3800000.0));
end $$;

create or replace function public.yttm_page_get(p_token text, p_exam uuid, p_no int, p_page int) returns text
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v text;
begin
  select 'data:' || p.mime || ';base64,' || translate(pg_catalog.encode(p.img, 'base64'), E'\n', '') into v from yttm.pages p
   where p.exam_id = p_exam and p.work_no = p_no and p.page = p_page and (p.teacher_id = t.id or t.role = 'admin');
  return v;
end $$;

create or replace function public.yttm_page_delete(p_token text, p_exam uuid, p_no int, p_page int) returns void
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token);
begin delete from yttm.pages where exam_id = p_exam and teacher_id = t.id and (p_no is null or (work_no = p_no and (p_page is null or page = p_page))); end $$;

-- yazılı cavabın balı: yalnız o sual dəyişir, eyni vaxtda başqa cihazdan yoxlayan müəllimin balı itmir
create or replace function public.yttm_grade(p_token text, p_exam uuid, p_no int, p_s int, p_q int, p_v int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.who(p_token); v jsonb;
begin
  if p_s not between 0 and 2 or p_q not between 0 and 9 or p_v not between 0 and 10 then raise exception 'Bal düzgün deyil'; end if;
  update yttm.results set answers = jsonb_set(answers, array[p_s::text, 'w', p_q::text], coalesce(to_jsonb(p_v), 'null'::jsonb))
   where exam_id = p_exam and work_no = p_no and teacher_id = t.id and jsonb_array_length(answers -> p_s -> 'w') > p_q returning answers into v;
  if v is null then raise exception 'Bu şagirdin cavab kartı hələ oxunmayıb'; end if;
  return v;
end $$;

create or replace function public.yttm_admin_exams(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t yttm.teachers := yttm.admin(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title, 'exam_date', e.exam_date, 'is_public', e.is_public, 'settings', e.settings, 'teacher_id', x.id, 'teacher', x.full_name, 'school', x.school,
      'count', (select count(*) from yttm.results r where r.exam_id = e.id)) order by e.exam_date desc, e.created_at desc) from yttm.exams e join yttm.teachers x on x.id = e.teacher_id), '[]');
end $$;

revoke all on function yttm.pages_follow() from public;
do $$ declare f text; begin
  foreach f in array array['yttm_page_save(text, uuid, int, int, text, text)', 'yttm_pages(text, uuid)', 'yttm_page_get(text, uuid, int, int)', 'yttm_page_delete(text, uuid, int, int)', 'yttm_grade(text, uuid, int, int, int, int)'] loop
    execute format('revoke all on function public.%s from public', f); execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
