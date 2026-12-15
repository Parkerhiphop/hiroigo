import { describe, expect, test } from "vitest";

import { createCloudTts } from "@/lib/tts/cloud-tts";
import type { TtsProvider, TtsSpeakOptions } from "@/lib/tts/types";

describe("cloud tts client", () => {
  test("plays stored audio at playbackRate and does not send the rate to the server", async () => {
    const bodies: string[] = [];
    const audio = fakeAudio();
    const browser = fakeBrowser();
    const tts = createCloudTts(browser.provider, {
      createAudio: () => audio,
      fetchImpl: (async (_url, init) => {
        bodies.push(String(init?.body));
        return Response.json({
          id: "1",
          url: "/api/tts/audio/1",
          cached: false,
          synthesized: true,
        });
      }) as typeof fetch,
      unlock: false,
    });
    const ended = waitFor(() => audio.ended);
    tts.speak("Kafka を使う。", { rate: 1.25 });
    await ended;
    expect(JSON.parse(bodies[0] ?? "{}")).toEqual({
      text: "Kafka を使う。",
      regenerate: false,
    });
    expect(audio.playbackRate).toBe(1.25);
    expect(audio.src).toBe("/api/tts/audio/1");
    expect(browser.spoken).toEqual([]);
    tts.setPlaybackRate?.(0.75);
    expect(audio.playbackRate).toBe(0.75);
  });

  test("plays a linked Anki clip without calling the synthesis endpoint", async () => {
    const audio = fakeAudio();
    const browser = fakeBrowser();
    const statuses: string[] = [];
    let fetches = 0;
    const tts = createCloudTts(browser.provider, {
      createAudio: () => audio,
      fetchImpl: async () => {
        fetches++;
        return Response.json({});
      },
      onStatus: ({ engine }) => statuses.push(engine),
      unlock: false,
    });
    tts.speak("試験を受ける。", { audioClipId: "fixture-id", rate: 0.75 });
    await waitFor(() => statuses.length > 0);
    expect(statuses).toEqual(["anki"]);
    expect(audio.src).toBe("/api/tts/audio/fixture-id");
    expect(audio.playbackRate).toBe(0.75);
    expect(fetches).toBe(0);
    expect(browser.spoken).toEqual([]);
  });

  test("plays a preloaded clip from its object URL", async () => {
    const audio = fakeAudio();
    const browser = fakeBrowser();
    const statuses: string[] = [];
    const tts = createCloudTts(browser.provider, {
      createAudio: () => audio,
      fetchImpl: async () => Response.json({}),
      clipUrl: (id) => (id === "fixture-id" ? "blob:preloaded" : null),
      onStatus: ({ engine }) => statuses.push(engine),
      unlock: false,
    });
    tts.speak("試験を受ける。", { audioClipId: "fixture-id", rate: 1 });
    await waitFor(() => statuses.length > 0);
    expect(audio.src).toBe("blob:preloaded");
  });

  test("falls back to browser speech when generation is unavailable or the browser is offline", async () => {
    const browser = fakeBrowser();
    const reasons: string[] = [];
    let fetches = 0;
    const tts = createCloudTts(browser.provider, {
      createAudio: () => fakeAudio(),
      isOffline: () => false,
      fetchImpl: (async () => {
        fetches += 1;
        return Response.json({ error: "unavailable" }, { status: 503 });
      }) as typeof fetch,
      unlock: false,
    });
    tts.speak("こんにちは", {
      rate: 0.75,
      onfallback: (reason) => reasons.push(reason),
    });
    await waitFor(() => browser.spoken.length === 1);
    expect(reasons).toEqual(["unavailable"]);
    expect(browser.spoken[0]).toEqual({ text: "こんにちは", rate: 0.75 });

    const offlineBrowser = fakeBrowser();
    let offlineFetches = 0;
    const offline = createCloudTts(offlineBrowser.provider, {
      isOffline: () => true,
      fetchImpl: (async () => {
        offlineFetches += 1;
        return Response.json({});
      }) as typeof fetch,
      unlock: false,
    });
    offline.speak("オフライン", { onfallback: (reason) => reasons.push(reason) });
    await waitFor(() => offlineBrowser.spoken.length === 1);
    expect(offlineFetches).toBe(0);
    expect(fetches).toBe(1);
    expect(reasons).toContain("offline");
  });

  test("does not play audio after cancel", async () => {
    let release: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      release = resolve;
    });
    const audio = fakeAudio();
    const tts = createCloudTts(fakeBrowser().provider, {
      createAudio: () => audio,
      fetchImpl: (() => pending) as typeof fetch,
      unlock: false,
    });
    tts.speak("あ");
    tts.cancel();
    release(Response.json({ url: "/api/tts/audio/1" }));
    await Promise.resolve();
    await Promise.resolve();
    expect(audio.played).toBe(false);
  });
});

function fakeBrowser() {
  const spoken: { text: string; rate?: number }[] = [];
  const provider: TtsProvider = {
    speak(text: string, options?: TtsSpeakOptions) {
      spoken.push({ text, rate: options?.rate });
    },
    pause() {},
    resume() {},
    cancel() {},
    getVoices: () => [],
    onVoicesChanged: () => () => {},
  };
  return { provider, spoken };
}

function fakeAudio() {
  const audio = {
    src: "",
    playbackRate: 1,
    played: false,
    ended: false,
    onended: null as (() => void) | null,
    onerror: null as (() => void) | null,
    async play() {
      audio.played = true;
      audio.ended = true;
      audio.onended?.();
    },
    pause() {},
  };
  return audio;
}

async function waitFor(ready: () => boolean) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (ready()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("timed out");
}
