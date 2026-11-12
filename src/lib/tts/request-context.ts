import "server-only";

import { openAudioBucket } from "@/lib/tts/audio-bucket";
import { createSupabaseClipStore } from "@/lib/tts/clip-store";
import { dailyTtsCharCapForRequest } from "@/lib/tts/limits";
import { defaultClipLookup, selectCloudTts } from "@/lib/tts/providers/select";
import type { CloudTtsProvider } from "@/lib/tts/providers/types";
import type { ClipStore } from "@/lib/tts/resolve-clip";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/supabase/session";
import type { AudioBucket } from "@/lib/tts/audio-object";

export type TtsContext = {
  userId: string;
  provider: CloudTtsProvider | null;
  lookup: { voice: string; model: string };
  bucket: AudioBucket | null;
  store: ClipStore;
  cap: number;
};

export async function loadTtsContext(
  request: Request,
): Promise<{ ok: true; context: TtsContext } | { ok: false; response: Response }> {
  const supabase = await createClient();
  const userId = await getUserId(supabase);
  if (!userId) return { ok: false, response: ttsJson({ error: "unavailable" }, 401) };
  const provider = selectCloudTts(process.env, request.headers.get("x-tts-provider"));
  const bucket = await openAudioBucket();
  return {
    ok: true,
    context: {
      userId,
      provider,
      lookup: provider
        ? { voice: provider.voice, model: provider.model }
        : defaultClipLookup(),
      bucket,
      store: createSupabaseClipStore(supabase),
      cap: dailyTtsCharCapForRequest(process.env, request.headers.get("x-tts-char-cap")),
    },
  };
}

export function ttsJson(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });
}

export function resolveStatus(
  error: "invalid" | "unavailable" | "limited" | "storage" | "provider",
): number {
  if (error === "invalid") return 400;
  if (error === "limited") return 429;
  if (error === "provider") return 502;
  return 503;
}
