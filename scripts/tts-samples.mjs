/**
 * Manual sample generator. Not part of CI.
 *
 *   GEMINI_API_KEY=... node scripts/tts-samples.mjs --out artifacts/tts-samples
 *
 * Uses the same unary Gemini interactions request as
 * src/lib/tts/providers/gemini.ts (model gemini-3.8-flash-lite-tts, voice Kore).
 * Unary audio is WAV. Headerless PCM (audio/l16) is wrapped in a 24 kHz
 * 16-bit mono WAV, matching src/lib/tts/wav.ts.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const MODEL = "gemini-3.8-flash-lite-tts";
const VOICE = "Kore";
const STYLE = "clear, calm, even pace";
const URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

const sentences = [
  "はじめまして。田中太郎と申します。",
  "大学ではコンピュータサイエンスを専攻し、Kafka を使った分散システムの研究をしていました。",
  "前職では React と TypeScript で社内の管理画面を開発していました。",
  "AWS 上で Kubernetes を運用し、可用性とコストの両方を見ていました。",
  "御社のプロダクトは、私が取り組んできたリアルタイムデータ処理に近いと感じています。",
  "強みは、曖昧な要件を API 設計に落とし、チームで共有できる形にすることです。",
  "弱みは、完璧を目指してレビューが遅れることがある点です。小さく出すよう意識しています。",
  "本日はお時間をいただき、ありがとうございます。よろしくお願いいたします。",
  "生物学は面白いです。DNA と RNA の違いを、たとえ話で説明できます。",
  "最後に一言添えます。I enjoy building with React, Kafka, and AWS.",
];

const key = process.env.GEMINI_API_KEY?.trim();
if (!key) {
  console.error("GEMINI_API_KEY is not set. Refusing to call Gemini.");
  process.exit(1);
}

const outFlag = process.argv.indexOf("--out");
const outDir =
  outFlag >= 0 ? process.argv[outFlag + 1] : path.join("artifacts", "tts-samples");
if (!outDir) {
  console.error("Missing directory after --out.");
  process.exit(1);
}

const characters = sentences.reduce((sum, sentence) => sum + [...sentence].length, 0);
console.log(
  `Generating ${sentences.length} clips, ${characters} characters, model ${MODEL}.`,
);

await mkdir(outDir, { recursive: true });
const manifest = [];

for (const [index, text] of sentences.entries()) {
  const response = await fetch(URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": key,
    },
    body: JSON.stringify({
      model: MODEL,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text,
              annotations: [{ type: "speech_metadata", style: STYLE }],
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice: VOICE }] },
    }),
  });
  if (!response.ok) {
    console.error(`Sentence ${index + 1} failed: HTTP ${response.status}`);
    process.exit(1);
  }
  const payload = await response.json();
  const audio = extractAudio(payload);
  if (!audio) {
    console.error(`Sentence ${index + 1} returned no audio.`);
    process.exit(1);
  }
  const raw = Buffer.from(audio.data, "base64");
  const wav = audio.mimeType.includes("l16") || !isWav(raw) ? wrapPcm(raw) : raw;
  const file = `${String(index + 1).padStart(2, "0")}.wav`;
  await writeFile(path.join(outDir, file), wav);
  manifest.push({ file, text, bytes: wav.byteLength, mimeType: "audio/wav" });
  console.log(`wrote ${file} (${wav.byteLength} bytes)`);
}

await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`Saved ${manifest.length} files in ${outDir}`);

function extractAudio(value) {
  const found = [];
  walk(value, found);
  found.sort((left, right) => right.data.length - left.data.length);
  return found[0] ?? null;
}

function walk(value, found) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, found);
    return;
  }
  const data = value.data;
  const mime = value.mime_type ?? value.mimeType;
  if (
    typeof data === "string" &&
    data.length > 0 &&
    (value.type === "audio" || typeof mime === "string")
  ) {
    found.push({ data, mimeType: typeof mime === "string" ? mime : "audio/wav" });
  }
  for (const nested of Object.values(value)) walk(nested, found);
}

function isWav(bytes) {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  );
}

function wrapPcm(pcm) {
  const sampleRate = 24000;
  const channels = 1;
  const bits = 16;
  const blockAlign = channels * (bits / 8);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
