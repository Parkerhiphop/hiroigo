alter table public.card add column audio_clip_id uuid;
alter table public.card add constraint card_audio_clip_same_user
  foreign key (audio_clip_id, user_id) references public.audio_clip (id, user_id)
  on delete set null (audio_clip_id);
create index card_audio_clip_idx on public.card (audio_clip_id, user_id) where audio_clip_id is not null;
