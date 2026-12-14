-- R6: undo the latest quick-sort rating of a card. Only the caller's own
-- triage log, and only while it is still that card's latest log, so a real
-- review done since then is never undone. The card returns to new.
-- review_log is append-only for authenticated, so this runs as definer and
-- checks the owner itself.

create function public.undo_triage(p_log_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  log public.review_log%rowtype;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into log from public.review_log
  where id = p_log_id and user_id = uid and source = 'triage'
  for update;
  if not found then
    return false;
  end if;
  if exists (
    select 1 from public.review_log other
    where other.user_id = uid and other.card_id = log.card_id
      and other.template = log.template and other.id <> log.id
  ) then
    return false;
  end if;
  delete from public.review_log where id = log.id;
  delete from public.review_state
  where user_id = uid and card_id = log.card_id and template = log.template;
  return true;
end;
$$;

revoke all on function public.undo_triage(uuid) from public, anon;
grant execute on function public.undo_triage(uuid) to authenticated;
