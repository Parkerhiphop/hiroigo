-- R5: fill levels for cards saved before the trigger existed.

update public.card
set jlpt_level = public.jlpt_level_from_tags(tags)
where jlpt_level is null
  and public.jlpt_level_from_tags(tags) is not null;
