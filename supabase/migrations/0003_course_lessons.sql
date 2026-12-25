-- Lets a class record a lesson under its own name (make-it-move) as well as the older names (t0-…).
-- Only the pattern a lesson id must match changes. No data is touched.
--
-- NOT RUN. The site works without it: each lesson is sent under an older name. docs/CLASSES.md says how.

begin;

alter table public.passes drop constraint if exists passes_lesson_id_check;
alter table public.passes add constraint passes_lesson_id_check
  check (lesson_id ~ '^[a-z0-9-]{1,63}$');

create or replace function public.nebula_record_passes(p_member uuid, p_token text, p_passes json) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _nebula_member_ok(p_member, p_token) then
    raise exception 'not_a_member';
  end if;
  insert into passes (member_id, lesson_id, passed_at)
  select p_member, x.lesson_id, least(coalesce(x.passed_at, now()), now())
  from json_to_recordset(p_passes) as x(lesson_id text, passed_at timestamptz)
  where x.lesson_id ~ '^[a-z0-9-]{1,63}$'
  limit 100
  on conflict do nothing;
end
$$;

commit;
