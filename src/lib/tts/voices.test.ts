import { describe, expect, test } from "vitest";

import { japaneseVoices } from "@/lib/tts/voices";
import type { TtsVoice } from "@/lib/tts/types";

const voice = (lang: string, name = lang): TtsVoice => ({
  voiceURI: `${lang}:${name}`,
  name,
  lang,
});

describe("japaneseVoices", () => {
  test("keeps ja-JP and ja, and drops other languages", () => {
    expect(
      japaneseVoices([
        voice("ja-JP", "Kyoko"),
        voice("en-US", "Samantha"),
        voice("ja", "Japanese"),
        voice("ja_JP", "Underscore"),
        voice("jpn", "Wrong code"),
      ]).map((item) => item.name),
    ).toEqual(["Kyoko", "Japanese", "Underscore"]);
  });
});
