-- S3a: one FSRS state per card and template. Created when a card first
-- enters review, not when it is saved. authenticated can read and write
-- its own rows; delete rides the card cascade. anon receives nothing.

create table public.review_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid not null,
  template text not null,
  state smallint not null,
  due timestamptz not null,
  stability double precision not null,
  difficulty double precision not null,
  elapsed_days integer not null,
  scheduled_days integer not null,
  reps integer not null,
  lapses integer not null,
  learning_steps integer not null,
  last_review timestamptz,
  fsrs_version text not null,
  updated_at timestamptz not null default now(),
  constraint review_state_template_valid check (template in ('recognition', 'cloze')),
  constraint review_state_state_valid check (state between 0 and 3),
  constraint review_state_reps_nonnegative check (
    reps >= 0 and lapses >= 0 and learning_steps >= 0
  ),
  constraint review_state_fsrs_version_length check (
    char_length(fsrs_version) between 1 and 80
  ),
  constraint review_state_user_card_template unique (user_id, card_id, template),
  constraint review_state_card_same_user
    foreign key (card_id, user_id)
    references public.card (id, user_id)
    on delete cascade
);

comment on table public.review_state is
  'FSRS memory state for one card and one template. Lookup weight is not stored here.';

comment on column public.review_state.template is
  'recognition for vocab and sentence, cloze for grammar.';

comment on column public.review_state.state is
  'ts-fsrs State: 0 new, 1 learning, 2 review, 3 relearning.';

comment on column public.review_state.fsrs_version is
  'Scheduler identity, for example ts-fsrs@5.4.2/FSRS-6.';

create index review_state_user_due_idx on public.review_state (user_id, due);

alter table public.review_state enable row level security;

revoke all on table public.review_state from public, anon, authenticated;

grant select, insert, update on table public.review_state to authenticated;

grant all on table public.review_state to service_role;

create policy review_state_select_own
  on public.review_state
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy review_state_insert_own
  on public.review_state
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy review_state_update_own
  on public.review_state
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create trigger review_state_set_updated_at
  before update on public.review_state
  for each row
  execute function public.set_updated_at();
