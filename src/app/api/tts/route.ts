import { after } from "next/server";
import { z } from "zod";

import { loadTtsContext, resolveStatus, ttsJson } from "@/lib/tts/request-context";
import { resolveClip, resolveClipStream } from "@/lib/tts/resolve-clip";

const bodySchema = z.object({
  text: z.string().trim().min(1).max(8_000),
  regenerate: z.boolean().optional(),
  synthesize: z.boolean().optional(),
  stream: z.boolean().optional(),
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
  const input = {
    userId: context.userId,
    text: parsed.data.text,
    regenerate: parsed.data.regenerate === true,
    provider: context.provider,
    lookup: context.lookup,
    store: context.store,
    bucket: context.bucket,
    cap: context.cap,
    allowSynthesis: parsed.data.synthesize !== false,
  };
  if (parsed.data.stream === true) {
    const result = await resolveClipStream(input, (job) => after(() => job));
    return result.ok
      ? result.response
      : ttsJson({ error: result.error }, resolveStatus(result.error));
  }
  const result = await resolveClip(input);
  if (!result.ok) return ttsJson({ error: result.error }, resolveStatus(result.error));
  return ttsJson(
    {
      id: result.id,
      url: result.url,
      cached: result.cached,
      synthesized: result.synthesized,
    },
    200,
    { "x-tts-synthesized": result.synthesized ? "true" : "false" },
  );
}
