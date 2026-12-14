import { z } from "zod";

import type { AiProvider, AiUsage } from "@/lib/ai/provider";

const line = z
  .string()
  .trim()
  .min(1)
  .max(400)
  .regex(/^[^\r\n]+$/u);
export const dictionaryCardSchema = z.object({
  meaningZh: line,
  snippet: line,
  translation: line,
});

export const dictionarySensesSchema = z
  .array(
    z.object({
      pos: z.array(z.string()),
      gloss: z.array(z.string()).max(3),
    }),
  )
  .min(1)
  .max(3);

export async function enrichDictionaryCard(
  provider: AiProvider,
  entry: {
    writing: string;
    reading: string;
    senses: z.infer<typeof dictionarySensesSchema>;
  },
  log: (usage: AiUsage | null) => Promise<void>,
  actor?: string,
) {
  const completion = await provider
    .complete({
      system:
        "Create one Japanese vocabulary card using the supplied JMdict entry as reference data. Use the first sense. Return one short Traditional Chinese (zh-Hant, Taiwan) meaning, one natural Japanese example sentence using the word, and its Traditional Chinese translation.",
      user: JSON.stringify(entry),
      task: "dictionary_card",
      model: provider.model,
      actor,
      jsonSchema: {
        type: "object",
        properties: {
          meaningZh: { type: "string" },
          snippet: { type: "string" },
          translation: { type: "string" },
        },
        required: ["meaningZh", "snippet", "translation"],
      },
    })
    .catch(() => null);
  await log(completion?.usage ?? null);
  if (!completion?.ok) return { ok: false } as const;

  try {
    const parsed = dictionaryCardSchema.safeParse(JSON.parse(completion.text));
    if (parsed.success) return { ok: true, data: parsed.data } as const;
  } catch {
    return { ok: false } as const;
  }
  return { ok: false } as const;
}
