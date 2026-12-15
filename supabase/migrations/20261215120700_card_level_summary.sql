-- R5: card and due counts per JLPT level for focused review.

create function public.card_level_summary(p_due_before timestamptz)
returns table (jlpt_level smallint, card_count integer, due_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.jlpt_level,
    count(*)::integer,
    count(*) filter (
      where exists (
        select 1 from public.review_state r
        where r.card_id = c.id and r.due < p_due_before
      )
    )::integer
  from public.card c
  where c.user_id = (select auth.uid()) and c.jlpt_level is not null
  group by c.jlpt_level
  order by c.jlpt_level;
$$;

revoke all on function public.card_level_summary(timestamptz) from public, anon;
grant execute on function public.card_level_summary(timestamptz) to authenticated, service_role;
