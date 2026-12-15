-- R5: add and remove tags on many of the caller's own cards at once.
-- Tags are trimmed and NFKC-normalized; each must be 1-40 characters.
-- Runs as the caller, so RLS limits it to their own cards.

create function public.card_tags_apply(
  p_card_ids uuid[],
  p_add text[] default '{}',
  p_remove text[] default '{}'
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  added text[];
  removed text[];
  updated integer;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if cardinality(coalesce(p_card_ids, '{}')) > 1000 then
    raise exception 'too many cards in one call' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct v), '{}') into added
  from (select btrim(normalize(t, NFKC)) as v from unnest(coalesce(p_add, '{}')) t) x;
  select coalesce(array_agg(distinct v), '{}') into removed
  from (select btrim(normalize(t, NFKC)) as v from unnest(coalesce(p_remove, '{}')) t) x;

  if exists (
    select 1 from unnest(added) v where char_length(v) not between 1 and 40
  ) then
    raise exception 'tag must be 1-40 characters' using errcode = '22023';
  end if;

  update public.card c
  set tags = (
    select coalesce(array_agg(tag order by first_seen), '{}')
    from (
      select u.tag, min(u.ord) as first_seen
      from unnest(c.tags || added) with ordinality as u(tag, ord)
      where u.tag <> all (removed)
      group by u.tag
    ) kept
  )
  where c.id = any (p_card_ids)
    and c.user_id = (select auth.uid());
  get diagnostics updated = row_count;
  return updated;
end;
$$;

revoke all on function public.card_tags_apply(uuid[], text[], text[]) from public, anon;
grant execute on function public.card_tags_apply(uuid[], text[], text[])
  to authenticated, service_role;
