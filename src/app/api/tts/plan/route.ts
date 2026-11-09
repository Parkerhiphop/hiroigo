import { z } from "zod";

import { audioClipIdentity } from "@/lib/tts/audio-key";
import { audioCharCount, normalizeAudioText } from "@/lib/tts/normalize";
import { buildTtsPlan } from "@/lib/tts/plan";
import { loadTtsContext, ttsJson } from "@/lib/tts/request-context";

const bodySchema = z.object({
  texts: z.array(z.string().max(8_000)).max(400),
});

export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return ttsJson({ error: "invalid" }, 400);
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return ttsJson({ error: "invalid" }, 400);

  const loaded = await loadTtsContext(request);
  if (!loaded.ok) return loaded.response;
  const { context } = loaded;

  const items = await Promise.all(
    parsed.data.texts.map(async (text) => {
      const normalized = normalizeAudioText(text);
      const chars = audioCharCount(normalized);
      if (!normalized) return { hash: "", chars: 0 };
      const identity = await audioClipIdentity({
        userId: context.userId,
        text: normalized,
        voice: context.lookup.voice,
        model: context.lookup.model,
        extension: "wav",
      });
      return { hash: identity.textHash, chars };
    }),
  );
  const hashes = [...new Set(items.map((item) => item.hash).filter(Boolean))];
  const found = new Set(
    await context.store.listHashes({
      userId: context.userId,
      voice: context.lookup.voice,
      model: context.lookup.model,
      hashes,
    }),
  );
  const used = await context.store.charsUsedToday(context.userId);
  return ttsJson(
    buildTtsPlan({
      items,
      found,
      used,
      cap: context.cap,
      canGenerate: Boolean(context.provider) && used != null,
    }),
  );
}
