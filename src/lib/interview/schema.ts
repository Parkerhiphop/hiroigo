import { z } from "zod";

import { aiEnvelopeSchema } from "@/lib/ai/schema";

const short = (max: number) => z.string().trim().max(max);
const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const INTERVIEW_INPUT_LANGUAGES = ["zh", "ja", "mixed", "en"] as const;

export const interviewChangeSchema = z.object({
  summaryZh: requiredText(300),
  reasonZh: requiredText(500),
});

export const interviewRewriteResultSchema = z.object({
  inputLanguage: z.enum(INTERVIEW_INPUT_LANGUAGES),
  faithfulJa: short(8000),
  scriptJa: requiredText(8000),
  estimatedSeconds: z
    .number()
    .int()
    .transform((seconds) => Math.min(600, Math.max(0, seconds))),
  keywords: short(4000),
  changes: z.array(interviewChangeSchema).transform((changes) => changes.slice(0, 8)),
});

export const interviewRewriteResponseSchema = aiEnvelopeSchema(
  interviewRewriteResultSchema,
);

export type InterviewChange = z.infer<typeof interviewChangeSchema>;
export type InterviewRewriteResult = z.infer<typeof interviewRewriteResultSchema>;
export type InterviewRewriteResponse = z.infer<typeof interviewRewriteResponseSchema>;

const stringField = { type: "string" };

/**
 * JSON Schema sent as Gemini `responseJsonSchema`. No `$ref`, `oneOf`, or
 * `anyOf`. Zod applies the length limits.
 */
export const INTERVIEW_REWRITE_JSON_SCHEMA = {
  type: "object",
  properties: {
    result: {
      type: "object",
      properties: {
        inputLanguage: { type: "string", enum: [...INTERVIEW_INPUT_LANGUAGES] },
        faithfulJa: stringField,
        scriptJa: stringField,
        estimatedSeconds: { type: "integer" },
        keywords: stringField,
        changes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              summaryZh: stringField,
              reasonZh: stringField,
            },
            required: ["summaryZh", "reasonZh"],
          },
        },
      },
      required: [
        "inputLanguage",
        "faithfulJa",
        "scriptJa",
        "estimatedSeconds",
        "keywords",
        "changes",
      ],
    },
    suggestedCards: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["vocab", "grammar", "sentence"] },
          lemma: stringField,
          reading: stringField,
          pattern: stringField,
          text: stringField,
          meaningZh: stringField,
          notes: stringField,
          tags: { type: "array", items: stringField },
          snippet: stringField,
          translation: stringField,
          contextNote: stringField,
        },
        required: [
          "type",
          "lemma",
          "reading",
          "pattern",
          "text",
          "meaningZh",
          "notes",
          "tags",
          "snippet",
          "translation",
          "contextNote",
        ],
      },
    },
  },
  required: ["result", "suggestedCards"],
} as const;
