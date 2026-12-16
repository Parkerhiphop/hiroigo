import type { z } from "zod";

import { analyzeResponseSchema, type AnalyzeResponse } from "./schema.ts";

export type ParseResult<Output = AnalyzeResponse> =
  { ok: true; data: Output } | { ok: false; issues: string[] };

export function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return (fenced?.[1] ?? trimmed).trim();
}

export function parseAnalyzeResponse(raw: string): ParseResult {
  return parseAiResponse(raw, analyzeResponseSchema);
}

export function parseAiResponse<Output>(
  raw: string,
  schema: z.ZodType<Output>,
): ParseResult<Output> {
  let value: unknown;
  try {
    value = JSON.parse(extractJsonText(raw));
  } catch {
    return { ok: false, issues: ["Response is not JSON."] };
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 12).map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "response";
        return `${path}: ${issue.message}`;
      }),
    };
  }
  return { ok: true, data: parsed.data };
}

export function repairUserPrompt(
  input: string,
  invalid: string,
  issues: string[],
): string {
  return [
    "The previous JSON failed validation. Return one JSON object matching the schema. Do not add markdown.",
    "Validation issues:",
    ...issues.slice(0, 12).map((issue) => `- ${issue}`),
    "Previous output:",
    invalid.slice(0, 6000),
    "Original input:",
    input,
  ].join("\n");
}
