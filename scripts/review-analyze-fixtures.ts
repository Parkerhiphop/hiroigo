import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ANALYZE_FIXTURES } from "../src/lib/ai/fixtures.ts";
import { GeminiAiProvider } from "../src/lib/ai/gemini.ts";
import { ANALYZE_RESPONSE_JSON_SCHEMA } from "../src/lib/ai/schema.ts";
import { parseAnalyzeResponse } from "../src/lib/ai/parse.ts";
import { ANALYZE_SYSTEM_PROMPT, analyzeUserPrompt } from "../src/lib/ai/prompt.ts";
import { GEMINI_MODEL } from "../src/lib/ai/model.ts";
import { readGeminiApiKey } from "../src/lib/ai/env.ts";

const outDir = path.join(process.cwd(), "tests/ai/outputs");

async function main() {
  const apiKey = readGeminiApiKey(process.env);
  if (!apiKey) {
    console.log("GEMINI_API_KEY is not set. Skipping the live fixture review.");
    return;
  }

  mkdirSync(outDir, { recursive: true });
  const provider = new GeminiAiProvider({ apiKey });
  const summary: Array<{ id: string; ok: boolean; issues: string[] }> = [];

  for (const fixture of ANALYZE_FIXTURES) {
    const completion = await provider.complete({
      system: ANALYZE_SYSTEM_PROMPT,
      user: analyzeUserPrompt(fixture.input),
      jsonSchema: ANALYZE_RESPONSE_JSON_SCHEMA as unknown as Record<string, unknown>,
      model: GEMINI_MODEL,
    });
    const parsed = completion.ok ? parseAnalyzeResponse(completion.text) : null;
    const record = {
      id: fixture.id,
      kind: fixture.kind,
      title: fixture.title,
      input: fixture.input,
      model: GEMINI_MODEL,
      completion,
      validation: parsed,
    };
    writeFileSync(
      path.join(outDir, `${fixture.id}.json`),
      JSON.stringify(record, null, 2),
      "utf8",
    );
    summary.push({
      id: fixture.id,
      ok: Boolean(parsed?.ok),
      issues:
        parsed && !parsed.ok ? parsed.issues : completion.ok ? [] : [completion.message],
    });
    console.log(`${parsed?.ok ? "ok" : "FAIL"} ${fixture.id}`);
  }

  writeFileSync(
    path.join(outDir, "summary.json"),
    JSON.stringify(summary, null, 2),
    "utf8",
  );
  const failed = summary.filter((item) => !item.ok).length;
  console.log(
    `Wrote ${summary.length} reviews to tests/ai/outputs (${failed} failed validation).`,
  );
  if (failed > 0) process.exitCode = 1;
}

await main();
