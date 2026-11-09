import { serveStoredAudio } from "@/lib/tts/audio-object";
import { openAudioBucket } from "@/lib/tts/audio-bucket";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

const CLIP_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!CLIP_ID.test(id)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return new Response("Not found", { status: 404 });

  const { data, error } = await supabase
    .from("audio_clip")
    .select("r2_key")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return new Response("Not found", { status: 404 });

  const bucket = await openAudioBucket();
  if (!bucket) return new Response("Not found", { status: 404 });
  return serveStoredAudio(bucket, { key: data.r2_key, userId });
}
