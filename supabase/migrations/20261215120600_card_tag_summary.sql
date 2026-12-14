-- R5: the caller's tags with card counts, due counts and last use, for the
-- tag filter, the tag sheet and focused review. Due means a review state
-- due before p_due_before (the end of today in Tokyo, from the app).

create function public.card_tag_summary(p_due_before timestamptz)
returns table (tag text, card_count integer, due_count integer, last_used_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    t.tag,
    count(*)::integer,
    count(*) filter (
      where exists (
        select 1 from public.review_state r
        where r.card_id = c.id and r.due < p_due_before
      )
    )::integer,
    max(c.updated_at)
  from public.card c, unnest(c.tags) as t(tag)
  where c.user_id = (select auth.uid())
  group by t.tag
  order by max(c.updated_at) desc, t.tag;
$$;

revoke all on function public.card_tag_summary(timestamptz) from public, anon;
grant execute on function public.card_tag_summary(timestamptz) to authenticated, service_role;
