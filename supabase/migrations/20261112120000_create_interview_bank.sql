-- S2.5 interview bank. The app database is the source of truth.
-- One question row per (user, category, Japanese prompt). Every save of a
-- script inserts a new interview_answer_version. A trigger keeps exactly one
-- current row per question and language.
--
-- The cloud project does not auto-expose new tables. anon receives nothing.
-- authenticated receives table DML only; RLS still limits rows to auth.uid().

create table public.interview_question (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null,
  text_ja text not null,
  text_zh text not null default '',
  keywords text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint interview_question_category_length check (
    char_length(btrim(category)) between 1 and 80
  ),
  constraint interview_question_text_ja_length check (
    char_length(btrim(text_ja)) between 1 and 2000
  ),
  constraint interview_question_text_zh_length check (char_length(text_zh) <= 2000),
  constraint interview_question_keywords_length check (char_length(keywords) <= 4000),
  constraint interview_question_sort_order_nonnegative check (sort_order >= 0),
  constraint interview_question_id_user_unique unique (id, user_id),
  constraint interview_question_user_category_ja unique (user_id, category, text_ja)
);

comment on table public.interview_question is
  'One 就活 prompt. Identity is the user, the category, and the Japanese question.';

comment on column public.interview_question.keywords is
  'Short phrases, one per line, in the same style as the imported notes.';

comment on column public.interview_question.sort_order is
  'Order inside the category. Lower numbers come first.';

create index interview_question_user_sort_idx
  on public.interview_question (user_id, category, sort_order, created_at);

create table public.interview_answer_version (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  lang text not null,
  script text not null,
  keywords text not null default '',
  note text not null default '',
  is_current boolean not null default false,
  created_by text not null,
  created_at timestamptz not null default now(),
  constraint interview_answer_lang_valid check (lang in ('ja', 'en')),
  constraint interview_answer_created_by_valid check (
    created_by in ('manual', 'ai', 'import')
  ),
  constraint interview_answer_script_length check (
    char_length(btrim(script)) between 1 and 8000
  ),
  constraint interview_answer_keywords_length check (char_length(keywords) <= 4000),
  constraint interview_answer_note_length check (char_length(note) <= 500),
  constraint interview_answer_question_same_user
    foreign key (question_id, user_id)
    references public.interview_question (id, user_id)
    on delete cascade
);

comment on table public.interview_answer_version is
  'Append-only script history. Exactly one row per question and language is current.';

comment on column public.interview_answer_version.note is
  'Import label, or a short note about why this version was saved.';

comment on column public.interview_answer_version.created_by is
  'manual when typed on the site, ai after 填入, import from markdown.';

create index interview_answer_question_lang_idx
  on public.interview_answer_version (question_id, lang, created_at desc);

create unique index interview_answer_one_current
  on public.interview_answer_version (question_id, lang)
  where is_current;

create or replace function public.interview_answer_keep_one_current()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_current then
    update public.interview_answer_version
    set is_current = false
    where question_id = new.question_id
      and lang = new.lang
      and is_current
      and id is distinct from new.id;
  end if;
  return new;
end;
$$;

comment on function public.interview_answer_keep_one_current() is
  'Before a version becomes current, clear the other current row for that question and language.';

create trigger interview_answer_one_current
  before insert or update of is_current on public.interview_answer_version
  for each row
  execute function public.interview_answer_keep_one_current();

alter table public.interview_question enable row level security;
alter table public.interview_answer_version enable row level security;

revoke all on table public.interview_question from public, anon, authenticated;
revoke all on table public.interview_answer_version from public, anon, authenticated;

grant select, insert, update, delete on table public.interview_question to authenticated;
grant select, insert, update, delete on table public.interview_answer_version to authenticated;

grant all on table public.interview_question to service_role;
grant all on table public.interview_answer_version to service_role;

create policy interview_question_select_own
  on public.interview_question
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy interview_question_insert_own
  on public.interview_question
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy interview_question_update_own
  on public.interview_question
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy interview_question_delete_own
  on public.interview_question
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create policy interview_answer_select_own
  on public.interview_answer_version
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy interview_answer_insert_own
  on public.interview_answer_version
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy interview_answer_update_own
  on public.interview_answer_version
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy interview_answer_delete_own
  on public.interview_answer_version
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

create trigger interview_question_set_updated_at
  before update on public.interview_question
  for each row
  execute function public.set_updated_at();
