import { describe, expect, test, vi } from "vitest";

import { createCloudTts } from "@/lib/tts/cloud-tts";
import { fakeContext } from "./streaming-player.test-helper";
import { wrapPcmAsWav } from "@/lib/tts/wav";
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
        return audioResponse();
      }) as typeof fetch,
      unlock: false,
    });
    const ended = waitFor(() => audio.ended);
    tts.speak("Kafka を使う。", { rate: 1.25 });
    await ended;
    expect(JSON.parse(bodies[0] ?? "{}")).toEqual({
      text: "Kafka を使う。",
      regenerate: false,
      stream: true,
    });
    expect(audio.playbackRate).toBe(1.25);
    expect(audio.src).toMatch(/^blob:/);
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
    release(audioResponse());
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
    currentTime: 0,
    played: false,
    ended: false,
    onended: null as (() => void) | null,
    onerror: null as (() => void) | null,
    async play() {
      audio.played = true;
      audio.ended = true;
    },
    pause() {},
  };
  return audio;
}

async function waitFor(ready: () => boolean) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (ready()) return;
    await Promise.resolve();
  }
  throw new Error("timed out");
}

function audioResponse() {
  return new Response(wrapPcmAsWav(new Uint8Array(10)) as Uint8Array<ArrayBuffer>, {
    headers: { "content-type": "audio/wav" },
  });
}

function pendingPcm() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(
    new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
      },
    }),
    { headers: { "content-type": "audio/l16" } },
  );
  return { response, controller };
}

test("plays early and hands off at audio position, staying paused until resume", async () => {
  const { context, sources } = fakeContext();
  const { response, controller } = pendingPcm();
  const audio = fakeAudio();
  const onstart = vi.fn();
  const onend = vi.fn();
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
  const tts = createCloudTts(fakeBrowser().provider, {
    createAudio: () => audio,
    createContext: () => context,
    fetchImpl,
    unlock: false,
  });
  tts.speak("早い", { onstart, onend });
  controller.enqueue(new Uint8Array(24_000));
  await waitFor(() => onstart.mock.calls.length === 1);
  expect(sources).toHaveLength(1);
  expect(audio.played).toBe(false);
  (context as { currentTime: number }).currentTime = 10.2;
  tts.setPlaybackRate?.(1.25);
  expect(audio.played).toBe(false);
  tts.pause();
  controller.close();
  await waitFor(() => audio.src.startsWith("blob:"));
  expect(audio.currentTime).toBeCloseTo(0.2);
  expect(audio.playbackRate).toBe(1.25);
  expect(audio.played).toBe(false);
  tts.resume();
  await waitFor(() => audio.played);
  audio.onended?.();
  expect(onend).toHaveBeenCalledOnce();
  expect(onstart).toHaveBeenCalledOnce();
  expect(sources[0]?.stop).toHaveBeenCalledOnce();
  expect(fetchImpl).toHaveBeenCalledOnce();
});

test("falls back on a broken stream after the first audio, and retries next time", async () => {
  const { context, sources } = fakeContext();
  const { response, controller } = pendingPcm();
  const browser = fakeBrowser();
  const onstart = vi.fn();
  const onfallback = vi.fn();
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(response)
    .mockImplementation(async () => audioResponse());
  const tts = createCloudTts(browser.provider, {
    createContext: () => context,
    createAudio: fakeAudio,
    fetchImpl,
  });
  tts.speak("早い", { onstart, onfallback });
  controller.enqueue(new Uint8Array(24_000));
  await waitFor(() => onstart.mock.calls.length === 1);
  controller.error(new Error("broken network"));
  await waitFor(() => browser.spoken.length === 1);
  expect(onfallback).toHaveBeenCalledExactlyOnceWith("error");
  expect(sources[0]?.stop).toHaveBeenCalledOnce();
  tts.speak("早い", { rate: 1.25 });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test("preload is silent, skips offline and shares its download with speak", async () => {
  const { response, controller } = pendingPcm();
  const audio = fakeAudio();
  const onStatus = vi.fn();
  let offline = true;
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
  const tts = createCloudTts(fakeBrowser().provider, {
    fetchImpl,
    onStatus,
    isOffline: () => offline,
    createAudio: () => audio,
  });
  tts.preload?.("早い");
  expect(fetchImpl).not.toHaveBeenCalled();
  offline = false;
  tts.preload?.("早い");
  expect(fetchImpl).toHaveBeenCalledOnce();
  expect(onStatus).not.toHaveBeenCalled();
  tts.speak(" 早い ", { rate: 1.25 });
  controller.enqueue(Uint8Array.of(1, 2));
  controller.close();
  await waitFor(() => audio.played);
  expect(fetchImpl).toHaveBeenCalledOnce();
});

test("plays a complete short WAV progressively, including extra RIFF chunks", async () => {
  const { context, sources } = fakeContext();
  const wav = wrapPcmAsWav(new Uint8Array(480));
  const extra = Uint8Array.of(74, 85, 78, 75, 1, 0, 0, 0, 0, 0);
  const body = new Uint8Array(wav.length + extra.length);
  body.set(wav.subarray(0, 12));
  body.set(extra, 12);
  body.set(wav.subarray(12), 12 + extra.length);
  new DataView(body.buffer).setUint32(4, body.length - 8, true);
  const response = new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(body.subarray(0, 17));
        controller.enqueue(body.subarray(17, 57));
        controller.enqueue(body.subarray(57));
        controller.close();
      },
    }),
    { headers: { "content-type": "audio/wav" } },
  );
  const media = vi.fn(fakeAudio);
  const onstart = vi.fn();
  const tts = createCloudTts(fakeBrowser().provider, {
    createContext: () => context,
    createAudio: media,
    fetchImpl: async () => response,
  });
  tts.speak("短い", { onstart });
  await waitFor(() => onstart.mock.calls.length === 1);
  expect(sources).toHaveLength(1);
  expect(media).not.toHaveBeenCalled();
});

test("uses HTML audio when the context remains suspended after resume", async () => {
  const { context } = fakeContext();
  const suspended = context as { state: string; resume: () => Promise<void> };
  suspended.state = "suspended";
  suspended.resume = async () => {};
  const audio = fakeAudio();
  const tts = createCloudTts(fakeBrowser().provider, {
    createContext: () => context,
    createAudio: () => audio,
    fetchImpl: async () => audioResponse(),
  });
  tts.speak("短い");
  await waitFor(() => audio.played);
  expect(audio.src).toMatch(/^blob:/);
});

test("cancel stops playback while the same load finishes and remains reusable", async () => {
  const { response, controller } = pendingPcm();
  const audio = fakeAudio();
  const onstart = vi.fn();
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(response);
  const tts = createCloudTts(fakeBrowser().provider, {
    fetchImpl,
    createAudio: () => audio,
    unlock: false,
  });
  tts.speak("また", { rate: 1.25, onstart });
  tts.cancel();
  tts.speak("また", { rate: 1.25 });
  controller.enqueue(Uint8Array.of(1, 2));
  controller.close();
  await waitFor(() => audio.played);
  expect(onstart).not.toHaveBeenCalled();
  expect(fetchImpl).toHaveBeenCalledOnce();
  const playedUrl = audio.src;
  tts.cancel();
  tts.speak("また", { rate: 0.75 });
  expect(audio.src).toBe(playedUrl);
  expect(audio.playbackRate).toBe(0.75);
  expect(fetchImpl).toHaveBeenCalledOnce();
});
