import { z } from "zod";

const short = (max: number) => z.string().trim().max(max);
const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const analyzeWordSchema = z.object({
  surface: requiredText(80),
  reading: requiredText(80),
  partOfSpeech: requiredText(40),
  meaningZh: requiredText(400),
  baseForm: requiredText(80),
  inflection: short(160),
});

export const analyzeGrammarSchema = z.object({
  surface: requiredText(200),
  pattern: requiredText(200),
  meaningZh: requiredText(400),
  noteZh: short(400),
});

export const analyzeCorrectionSchema = z.object({
  original: requiredText(500),
  corrected: requiredText(500),
  reasonZh: requiredText(500),
});

export const REGISTER_LABELS = ["タメ口", "丁寧語", "敬語", "混合", "不適用"] as const;

export const analyzeRegisterSchema = z.object({
  label: z.enum(REGISTER_LABELS),
  noteZh: short(400),
});

export const analyzeResultSchema = z.object({
  summaryZh: requiredText(800),
  words: z.array(analyzeWordSchema).max(40),
  grammarPoints: z.array(analyzeGrammarSchema).max(12),
  corrections: z.array(analyzeCorrectionSchema).max(8),
  register: analyzeRegisterSchema,
});

export const suggestedCardSchema = z
  .object({
    type: z.enum(["vocab", "grammar", "sentence"]),
    lemma: short(200),
    reading: short(200),
    pattern: short(500),
    text: short(4000),
    meaningZh: requiredText(2000),
    notes: short(4000),
    tags: z.array(z.string().trim().min(1).max(40)).max(8),
    snippet: short(4000),
    translation: short(4000),
    contextNote: short(2000),
  })
  .superRefine((card, context) => {
    if (card.type === "vocab") {
      if (!card.lemma)
        context.addIssue({ code: "custom", path: ["lemma"], message: "Required" });
      if (!card.reading)
        context.addIssue({ code: "custom", path: ["reading"], message: "Required" });
    }
    if (card.type === "grammar" && !card.pattern) {
      context.addIssue({ code: "custom", path: ["pattern"], message: "Required" });
    }
    if (card.type === "sentence" && !card.text) {
      context.addIssue({ code: "custom", path: ["text"], message: "Required" });
    }
  });

export const analyzeResponseSchema = z.object({
  result: analyzeResultSchema,
  suggestedCards: z.array(suggestedCardSchema).max(8),
});

export type AnalyzeWord = z.infer<typeof analyzeWordSchema>;
export type AnalyzeGrammarPoint = z.infer<typeof analyzeGrammarSchema>;
export type AnalyzeCorrection = z.infer<typeof analyzeCorrectionSchema>;
export type AnalyzeResult = z.infer<typeof analyzeResultSchema>;
export type SuggestedCard = z.infer<typeof suggestedCardSchema>;
export type AnalyzeResponse = z.infer<typeof analyzeResponseSchema>;

/**
 * Shared envelope for every AI feature: a feature-specific result plus the
 * same suggested-card array. Analyze is the first feature that fills `result`.
 */
export function aiEnvelopeSchema<Result extends z.ZodType>(result: Result) {
  return z.object({
    result,
    suggestedCards: z.array(suggestedCardSchema).max(8),
  });
}

const stringField = { type: "string" };

/**
 * JSON Schema sent as Gemini `responseJsonSchema`. Kept free of `$ref`,
 * `oneOf`, and `anyOf` because those shapes are rejected by structured output.
 * Zod applies the tighter per-type card rules and the length limits.
 */
export const ANALYZE_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    result: {
      type: "object",
      properties: {
        summaryZh: stringField,
        words: {
          type: "array",
          maxItems: 40,
          items: {
            type: "object",
            properties: {
              surface: stringField,
              reading: stringField,
              partOfSpeech: stringField,
              meaningZh: stringField,
              baseForm: stringField,
              inflection: stringField,
            },
            required: [
              "surface",
              "reading",
              "partOfSpeech",
              "meaningZh",
              "baseForm",
              "inflection",
            ],
          },
        },
        grammarPoints: {
          type: "array",
          maxItems: 12,
          items: {
            type: "object",
            properties: {
              surface: stringField,
              pattern: stringField,
              meaningZh: stringField,
              noteZh: stringField,
            },
            required: ["surface", "pattern", "meaningZh", "noteZh"],
          },
        },
        corrections: {
          type: "array",
          maxItems: 8,
          items: {
            type: "object",
            properties: {
              original: stringField,
              corrected: stringField,
              reasonZh: stringField,
            },
            required: ["original", "corrected", "reasonZh"],
          },
        },
        register: {
          type: "object",
          properties: {
            label: { type: "string", enum: [...REGISTER_LABELS] },
            noteZh: stringField,
          },
          required: ["label", "noteZh"],
        },
      },
      required: ["summaryZh", "words", "grammarPoints", "corrections", "register"],
    },
    suggestedCards: {
      type: "array",
      maxItems: 8,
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
          tags: { type: "array", maxItems: 8, items: stringField },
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
