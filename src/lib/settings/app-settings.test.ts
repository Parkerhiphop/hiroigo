import { describe, expect, test } from "vitest";

import { readAutoplayAudio, withAutoplayAudio } from "@/lib/settings/app-settings";

describe("readAutoplayAudio", () => {
  test.each([
    [{}, false],
    [null, false],
    [{ autoplay_audio: "yes" }, false],
    [{ autoplay_audio: 1 }, false],
    [{ autoplay_audio: false }, false],
    [{ autoplay_audio: true }, true],
  ])("reads %j as %s", (settings, expected) => {
    expect(readAutoplayAudio(settings)).toBe(expected);
  });
});

describe("withAutoplayAudio", () => {
  test("keeps other keys", () => {
    expect(withAutoplayAudio({ tts_rate: 1.25 }, true)).toEqual({
      tts_rate: 1.25,
      autoplay_audio: true,
    });
  });

  test("treats a non-object as empty", () => {
    expect(withAutoplayAudio(["x"], false)).toEqual({ autoplay_audio: false });
    expect(withAutoplayAudio(null, true)).toEqual({ autoplay_audio: true });
  });
});
