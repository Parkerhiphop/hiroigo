import { z } from "zod";

const short = (max: number) => z.string().trim().max(max);
const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const analyzeWordSchema = z.object({
  surface: requiredText(80),
  reading: requiredText(80),
  partOfSpeech: requiredText(40),
  meaningZh: requiredText(400),
  baseForm: requiredText(80),
  baseReading: short(80).default(""),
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
  summaryZh: short(800),
  translationZh: z.string().trim().default(""),
  words: z.array(analyzeWordSchema).transform((words) => words.slice(0, 40)),
  grammarPoints: z.array(analyzeGrammarSchema).transform((points) => points.slice(0, 12)),
  corrections: z.array(analyzeCorrectionSchema).transform((items) => items.slice(0, 8)),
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
    tags: z.array(requiredText(40)).transform((tags) => tags.slice(0, 8)),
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

export const analyzeResponseSchema = aiEnvelopeSchema(analyzeResultSchema);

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
    suggestedCards: z.array(suggestedCardSchema).transform((cards) => cards.slice(0, 8)),
  });
}

const stringField = { type: "string" };

/**
 * JSON Schema sent as Gemini `responseJsonSchema`. Kept free of `$ref`,
 * `oneOf`, and `anyOf` because those shapes are rejected by structured output.
 * Array caps can trigger Gemini's HTTP 400 "too many states" error.
 * Zod truncates arrays and applies per-type card and string length rules.
 */
export const ANALYZE_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    result: {
      type: "object",
      properties: {
        summaryZh: stringField,
        translationZh: stringField,
        words: {
          type: "array",
          items: {
            type: "object",
            properties: {
              surface: stringField,
              reading: stringField,
              partOfSpeech: stringField,
              meaningZh: stringField,
              baseForm: stringField,
              baseReading: stringField,
              inflection: stringField,
            },
            required: [
              "surface",
              "reading",
              "partOfSpeech",
              "meaningZh",
              "baseForm",
              "baseReading",
              "inflection",
            ],
          },
        },
        grammarPoints: {
          type: "array",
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
      required: [
        "summaryZh",
        "translationZh",
        "words",
        "grammarPoints",
        "corrections",
        "register",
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

const TRANSLATE_REGISTERS = ["タメ口", "丁寧語", "敬語"] as const;

const translateLineSchema = z.object({
  ja: requiredText(4000),
  register: z.enum(TRANSLATE_REGISTERS),
});

const interpretationSchema = z
  .object({
    meaningZh: short(500).optional(),
    best: translateLineSchema.extend({ whyZh: requiredText(500) }),
    variants: z
      .array(translateLineSchema.extend({ noteZh: requiredText(500) }))
      .length(2),
  })
  .refine(
    ({ best, variants }) =>
      new Set([best.register, ...variants.map((line) => line.register)]).size === 3,
    { path: ["variants"], message: "Use each of the three registers exactly once." },
  );

export const translateResponseSchema = z
  .object({
    interpretations: z
      .array(interpretationSchema)
      .min(1)
      .max(3)
      .refine(
        (interpretations) =>
          interpretations.length === 1 || interpretations.every((item) => item.meaningZh),
        "Provide a meaning for each interpretation when the input is ambiguous.",
      ),
    noteZh: short(1000).optional(),
    suggestedCards: z.array(suggestedCardSchema).max(8),
  })
  .superRefine(({ interpretations, suggestedCards }, context) => {
    if (interpretations.length < 2) return;
    const bestLines = new Set(interpretations.map(({ best }) => best.ja));
    suggestedCards.forEach((card, index) => {
      if (!bestLines.has(card.translation)) {
        context.addIssue({
          code: "custom",
          path: ["suggestedCards", index, "translation"],
          message: "Use the exact best Japanese line of this card's interpretation.",
        });
      }
    });
  });

export type TranslateResponse = z.infer<typeof translateResponseSchema>;

const translateLineProperties = {
  ja: stringField,
  register: { type: "string", enum: TRANSLATE_REGISTERS },
};

export const TRANSLATE_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    interpretations: {
      type: "array",
      minItems: 1,
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          meaningZh: stringField,
          best: {
            type: "object",
            properties: { ...translateLineProperties, whyZh: stringField },
            required: ["ja", "register", "whyZh"],
          },
          variants: {
            type: "array",
            minItems: 2,
            maxItems: 2,
            items: {
              type: "object",
              properties: { ...translateLineProperties, noteZh: stringField },
              required: ["ja", "register", "noteZh"],
            },
          },
        },
        required: ["best", "variants"],
      },
    },
    noteZh: stringField,
    suggestedCards: ANALYZE_RESPONSE_JSON_SCHEMA.properties.suggestedCards,
  },
  required: ["interpretations", "suggestedCards"],
} as const;
