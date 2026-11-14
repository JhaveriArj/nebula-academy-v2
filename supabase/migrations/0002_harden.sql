-- Nebula Academy: hardening the class-code functions. Run after 0001_classes.sql; safe to re-run.
--
-- 1. Guessing is throttled. Wrong mentor passwords and unknown class codes are counted in
--    nebula_attempts; past the limit every try is refused for a few minutes, whatever the
--    password. The count is global, not per address, so it stores no IP and cannot be dodged
--    by faking an X-Forwarded-For header. The trade-off is that a flood of wrong guesses
--    pauses class-making for everyone for ten minutes, which is mild for a team's own site.
--    A wrong guess has to be recorded, and a raised exception would roll that record back, so
--    these two functions now return {"error": "..."} instead of raising for a wrong guess.
--    Many guesses packed into one request (batching, aliases) each count, because the count
--    lives in the database rather than per HTTP request. pg_graphql is not installed.
--
-- 2. Look-alike nicknames are refused. A nickname is plain letters, digits, spaces, dot, dash,
--    underscore and apostrophe after Unicode NFKC folding, so "Ｓａｍ", "Sаm" with a Cyrillic а,
--    or a name with an invisible character cannot pose as Sam. Two nicknames that differ only
--    by case, punctuation or the swaps 0/o, 1/l, i/l, 3/e, 5/s count as the same nickname.
--
-- 3. Invisible and direction-changing characters are taken out of class names.
--
-- 4. bcrypt only reads the first 72 bytes of a password, so anything longer is refused rather
--    than silently cut short.

create table if not exists public.nebula_attempts (
  kind text not null check (kind in ('passphrase', 'join')),
  at   timestamptz not null default now()
);
create index if not exists nebula_attempts_kind_at on public.nebula_attempts (kind, at);
alter table public.nebula_attempts enable row level security;
revoke all on public.nebula_attempts from anon, authenticated, public;

-- True when kind has failed at least p_max times in the last p_window. Old rows are cleared.
create or replace function public._nebula_throttled(p_kind text, p_max int, p_window interval) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  delete from nebula_attempts where at < now() - interval '1 hour';
  return (select count(*) from nebula_attempts where kind = p_kind and at > now() - p_window) >= p_max;
end
$$;

-- Invisible characters: controls, zero-width, joiners, bidi overrides, word joiners, BOM.
create or replace function public._nebula_visible(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(normalize(coalesce(p, ''), NFKC), '[[:cntrl:]­​-‏‪-‮⁠-⁤⁦-⁩﻿]', '', 'g'),
    '\s+', ' ', 'g'))
$$;

-- What a nickname looks like to a mentor reading a list, for "is this name taken".
create or replace function public._nebula_nick_key(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(regexp_replace(lower(p), '[ ._''-]', '', 'g'), '01i35', 'olles')
$$;

create unique index if not exists members_class_nick_key on public.members (class_code, public._nebula_nick_key(nickname));

create or replace function public.nebula_create_class(p_name text, p_passphrase text) returns json
language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_key  text := _nebula_secret();
  v_name text := _nebula_visible(p_name);
  v_hash text := (select mentor_passphrase_hash from nebula_settings where id);
begin
  if v_hash is null then
    raise exception 'classes_locked';
  end if;
  if _nebula_throttled('passphrase', 10, interval '10 minutes') then
    return json_build_object('error', 'too_many_tries');
  end if;
  if p_passphrase is null or octet_length(p_passphrase) > 72
     or extensions.crypt(p_passphrase, v_hash) <> v_hash then
    insert into nebula_attempts (kind) values ('passphrase');
    return json_build_object('error', 'wrong_passphrase');
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'bad_name';
  end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % length(alphabet)), 1);
    end loop;
    exit when not exists (select 1 from classes where code = v_code);
  end loop;
  insert into classes (code, name, mentor_key_hash) values (v_code, v_name, _nebula_hash(v_key));
  return json_build_object('code', v_code, 'mentor_key', v_key, 'name', v_name);
end
$$;

create or replace function public.nebula_join_class(p_code text, p_nickname text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_class classes%rowtype;
  v_token text := _nebula_secret();
  v_nick  text := _nebula_visible(p_nickname);
  v_id    uuid;
begin
  if _nebula_throttled('join', 100, interval '10 minutes') then
    return json_build_object('error', 'too_many_tries');
  end if;
  select * into v_class from classes where code = upper(btrim(coalesce(p_code, '')));
  if not found then
    insert into nebula_attempts (kind) values ('join');
    return json_build_object('error', 'no_such_class');
  end if;
  if v_nick !~ '^[A-Za-z0-9][A-Za-z0-9 ._''-]{0,23}$' then
    raise exception 'bad_nickname';
  end if;
  if (select count(*) from members where class_code = v_class.code) >= 80 then
    raise exception 'class_full';
  end if;
  if exists (select 1 from members where class_code = v_class.code and _nebula_nick_key(nickname) = _nebula_nick_key(v_nick)) then
    raise exception 'nickname_taken';
  end if;
  begin
    insert into members (class_code, nickname, token_hash)
      values (v_class.code, v_nick, _nebula_hash(v_token))
      returning id into v_id;
  exception when unique_violation then
    raise exception 'nickname_taken';
  end;
  return json_build_object('member_id', v_id, 'token', v_token, 'code', v_class.code, 'class_name', v_class.name, 'nickname', v_nick);
end
$$;

revoke all on function
  public._nebula_throttled(text, int, interval), public._nebula_visible(text), public._nebula_nick_key(text)
from public, anon, authenticated;
revoke all on function public.nebula_create_class(text, text), public.nebula_join_class(text, text) from public, authenticated;
grant execute on function public.nebula_create_class(text, text), public.nebula_join_class(text, text) to anon;
