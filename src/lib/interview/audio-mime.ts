/**
 * MIME types the generateContent audio guide lists. MediaRecorder's
 * `audio/mp4` (Safari) is sent as `audio/m4a`, which is the documented
 * AAC-in-MP4 type. Codec parameters are stripped before the lookup.
 *
 * https://ai.google.dev/gemini-api/docs/generate-content/audio
 */
const GEMINI_AUDIO_MIME: Record<string, string> = {
  "audio/wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/mp3": "audio/mp3",
  "audio/mpeg": "audio/mpeg",
  "audio/aiff": "audio/aiff",
  "audio/aac": "audio/aac",
  "audio/ogg": "audio/ogg",
  "audio/flac": "audio/flac",
  "audio/m4a": "audio/m4a",
  "audio/x-m4a": "audio/m4a",
  "audio/mp4": "audio/m4a",
  "audio/l16": "audio/l16",
  "audio/opus": "audio/opus",
  "audio/webm": "audio/webm",
};

/** Prefer a MediaRecorder type the audio guide accepts. */
export const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
] as const;

export function geminiAudioMime(recorderMime: string): string | null {
  const base = recorderMime.split(";")[0]?.trim().toLowerCase() ?? "";
  return GEMINI_AUDIO_MIME[base] ?? null;
}

export function preferredRecorderMime(
  isSupported: (mime: string) => boolean,
): string | null {
  return RECORDER_MIME_CANDIDATES.find((mime) => isSupported(mime)) ?? null;
}
