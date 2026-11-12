import { costForUsage } from "@/lib/ai/gemini";
import { resolveAiProvider } from "@/lib/ai/resolve-provider";
import { geminiAudioMime } from "@/lib/interview/audio-mime";
import { TRANSCRIBE_SYSTEM_PROMPT, TRANSCRIBE_USER_PROMPT } from "@/lib/interview/prompt";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return json({ error: "請先登入。" }, 401);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "沒有收到錄音。" }, 400);
  }
  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) {
    return json({ error: "沒有收到錄音。" }, 400);
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return json({ error: "錄音超過 8MB。請分段再錄。" }, 400);
  }
  const mimeType = geminiAudioMime(audio.type || "audio/webm");
  if (!mimeType) return json({ error: "這個錄音格式不能交給 Gemini。" }, 400);

  const resolved = resolveAiProvider();
  if (!resolved.ok) return json({ error: resolved.message }, 503);

  const bytes = new Uint8Array(await audio.arrayBuffer());
  const completion = await resolved.provider.transcribe({
    system: TRANSCRIBE_SYSTEM_PROMPT,
    user: TRANSCRIBE_USER_PROMPT,
    mimeType,
    audioBase64: bytesToBase64(bytes),
    model: resolved.provider.model,
  });
  const { error: logError } = await supabase.from("usage_event").insert({
    user_id: userId,
    kind: "transcribe",
    provider: completion.usage?.provider ?? resolved.provider.id,
    model: completion.usage?.model ?? resolved.provider.model,
    input_tokens: completion.usage?.inputTokens ?? 0,
    output_tokens: completion.usage?.outputTokens ?? 0,
    est_cost: costForUsage(completion.usage),
  });
  if (logError) console.error("Failed to log transcription:", logError.message);
  if (!completion.ok) return json({ error: completion.message }, 502);

  const transcript = completion.text.trim().slice(0, 8000);
  if (!transcript) return json({ error: "沒有聽出內容。請再錄一次。" }, 502);
  return json({ transcript }, 200);
}

function json(body: { error: string } | { transcript: string }, status: number) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}
