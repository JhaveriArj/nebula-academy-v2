-- Lets a class record Club Path lessons (club-01-make-it-move) as well as Go deeper ones
-- (t0-…). Only the pattern a lesson id must match changes. No data is touched.
--
-- NOT RUN YET. Run it once by hand, as docs/CLASSES.md describes. Until then the site does not
-- send Club Path lessons to a class.

begin;

alter table public.passes drop constraint if exists passes_lesson_id_check;
alter table public.passes add constraint passes_lesson_id_check
  check (lesson_id ~ '^(t[0-5]|club-[0-9]{2})-[a-z0-9-]{1,60}$');

create or replace function public.nebula_record_passes(p_member uuid, p_token text, p_passes json) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _nebula_member_ok(p_member, p_token) then
    raise exception 'not_a_member';
  end if;
  insert into passes (member_id, lesson_id, passed_at)
  select p_member, x.lesson_id, least(coalesce(x.passed_at, now()), now())
  from json_to_recordset(p_passes) as x(lesson_id text, passed_at timestamptz)
  where x.lesson_id ~ '^(t[0-5]|club-[0-9]{2})-[a-z0-9-]{1,60}$'
  limit 100
  on conflict do nothing;
end
$$;

commit;
