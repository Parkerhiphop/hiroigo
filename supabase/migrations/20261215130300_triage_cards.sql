-- R6: the caller's cards that have never been reviewed, oldest first, with
-- the total before the limit. Optional filters: tag, JLPT level, type, or an
-- explicit list of card ids.

create function public.triage_cards(
  p_tag text default null,
  p_level smallint default null,
  p_type text default null,
  p_card_ids uuid[] default null,
  p_limit integer default 20
)
returns table (id uuid, total integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, (count(*) over ())::integer
  from public.card c
  where c.user_id = (select auth.uid())
    and (p_tag is null or c.tags @> array[p_tag])
    and (p_level is null or c.jlpt_level = p_level)
    and (p_type is null or c.type = p_type)
    and (p_card_ids is null or c.id = any (p_card_ids))
    and not exists (
      select 1 from public.review_state r
      where r.card_id = c.id
        and r.template = case when c.type = 'grammar' then 'cloze' else 'recognition' end
    )
  order by c.created_at, c.id
  limit greatest(1, least(p_limit, 100));
$$;

revoke all on function public.triage_cards(text, smallint, text, uuid[], integer)
  from public, anon;
grant execute on function public.triage_cards(text, smallint, text, uuid[], integer)
  to authenticated;
