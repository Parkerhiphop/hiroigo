import { expect, it } from "vitest";
import { serveStoredAudio } from "./audio-object";
import { audioContentType } from "./audio-content-type";

it.each([
  ["clip.mp3", "audio/mpeg"],
  ["clip.OGG", "audio/ogg"],
  ["clip.wav", "audio/wav"],
  ["clip.m4a", "audio/mp4"],
  ["clip.png", undefined],
])("maps the extension of %s", (key, type) => {
  expect(audioContentType(key)).toBe(type);
});

it("serves an Anki object as Ogg even without stored HTTP metadata", async () => {
  const response = await serveStoredAudio(
    {
      async get() {
        return {
          body: new Blob(["OggS"]).stream(),
          size: 4,
          httpMetadata: { contentType: "application/octet-stream" },
        };
      },
      async put() {},
    },
    { key: "local-user/clip.ogg", userId: "local-user" },
  );
  expect(response.headers.get("content-type")).toBe("audio/ogg");
  expect(await response.text()).toBe("OggS");
});
