import { describe, expect, test } from "vitest";

import { geminiAudioMime, preferredRecorderMime } from "@/lib/interview/audio-mime";

describe("geminiAudioMime", () => {
  test("keeps webm and maps Safari mp4 onto the documented m4a type", () => {
    expect(geminiAudioMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(geminiAudioMime("audio/ogg")).toBe("audio/ogg");
    expect(geminiAudioMime("audio/mp4")).toBe("audio/m4a");
    expect(geminiAudioMime("audio/wav")).toBe("audio/wav");
    expect(geminiAudioMime("video/webm")).toBeNull();
  });
});

describe("preferredRecorderMime", () => {
  test("picks the first candidate the browser can record", () => {
    expect(
      preferredRecorderMime((mime) => mime === "audio/webm" || mime === "audio/mp4"),
    ).toBe("audio/webm");
    expect(preferredRecorderMime((mime) => mime === "audio/mp4")).toBe("audio/mp4");
    expect(preferredRecorderMime(() => false)).toBeNull();
  });
});
