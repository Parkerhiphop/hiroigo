import type { AudioBucket } from "@/lib/tts/audio-object";
import { serveStoredAudio } from "@/lib/tts/audio-object";

/**
 * Miniflare entry for the R2 ownership check. Not deployed.
 * The app serves clips from `src/app/api/tts/audio/[id]/route.ts`, which
 * loads the owner's `r2_key` and then calls `serveStoredAudio`.
 */
const audioObjectWorker = {
  async fetch(request: Request, env: { AUDIO: AudioBucket }): Promise<Response> {
    const url = new URL(request.url);
    const key = url.searchParams.get("key");
    if (request.method === "PUT") {
      if (!key) return new Response("Missing key", { status: 400 });
      const bytes = new Uint8Array(await request.arrayBuffer());
      await env.AUDIO.put(key, bytes, {
        httpMetadata: {
          contentType: request.headers.get("content-type") ?? "audio/wav",
        },
      });
      return new Response(null, { status: 204 });
    }
    return serveStoredAudio(env.AUDIO, {
      key,
      userId: request.headers.get("x-user-id"),
    });
  },
};

export default audioObjectWorker;
