import { SYNTHESIS_SPEED } from "@/lib/tts/limits";
import { normalizeAudioText } from "@/lib/tts/normalize";

const KEY_VERSION = "v1";

export function canonicalSpeed(speed: number): string {
  if (!Number.isFinite(speed) || speed <= 0) return String(SYNTHESIS_SPEED);
  return String(speed);
}

export function textIdentity(normalized: string): string {
  return `${KEY_VERSION}\ntext:${normalized}`;
}

export function objectIdentity(input: {
  normalized: string;
  voice: string;
  model: string;
  speed: number;
}): string {
  return [
    KEY_VERSION,
    `text:${input.normalized}`,
    `voice:${input.voice}`,
    `model:${input.model}`,
    `speed:${canonicalSpeed(input.speed)}`,
  ].join("\n");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function audioClipIdentity(input: {
  userId: string;
  text: string;
  voice: string;
  model: string;
  speed?: number;
  extension: "wav" | "mp3";
}): Promise<{ normalized: string; textHash: string; key: string }> {
  if (!input.userId || input.userId.includes("/") || input.userId.includes("..")) {
    throw new Error("invalid audio owner");
  }
  const normalized = normalizeAudioText(input.text);
  const speed = input.speed ?? SYNTHESIS_SPEED;
  const textHash = await sha256Hex(textIdentity(normalized));
  const objectHash = await sha256Hex(
    objectIdentity({
      normalized,
      voice: input.voice,
      model: input.model,
      speed,
    }),
  );
  return {
    normalized,
    textHash,
    key: `${input.userId}/${objectHash}.${input.extension}`,
  };
}
