-- R5: a new card without a level takes the hardest N1-N5 found in its tags,
-- such as 單字書::N1 or 藍寶書文法N2. Only on insert, so a level the user
-- cleared or changed by hand stays as they set it.

create function public.jlpt_level_from_tags(p_tags text[])
returns smallint
language sql
immutable
set search_path = ''
as $$
  select min((m)[1]::smallint)
  from unnest(coalesce(p_tags, '{}'::text[])) as t(tag),
    lateral regexp_matches(t.tag, 'N([1-5])(?![0-9])', 'g') as m;
$$;

comment on function public.jlpt_level_from_tags(text[]) is
  'Hardest JLPT level (smallest number) named in the tags, or null.';

create function public.card_fill_jlpt_level()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.jlpt_level is null then
    new.jlpt_level := public.jlpt_level_from_tags(new.tags);
  end if;
  return new;
end;
$$;

create trigger card_fill_jlpt_level
  before insert on public.card
  for each row execute function public.card_fill_jlpt_level();

revoke all on function public.jlpt_level_from_tags(text[]) from public, anon;
grant execute on function public.jlpt_level_from_tags(text[]) to authenticated, service_role;
revoke all on function public.card_fill_jlpt_level() from public, anon, authenticated;
