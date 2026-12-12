alter table public.audio_clip add constraint audio_clip_id_user_unique unique (id, user_id);
