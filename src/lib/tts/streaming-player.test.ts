import { expect, test, vi } from "vitest";

import { createStreamingPlayer } from "@/lib/tts/streaming-player";

import { fakeContext } from "./streaming-player.test-helper";

const pcm = (seconds: number) => new Uint8Array(seconds * 48_000);

test("prebuffers, schedules continuously, then re-buffers across an underrun", () => {
  const { context, sources } = fakeContext();
  const start = vi.fn();
  const end = vi.fn();
  const player = createStreamingPlayer(context, { onstart: start, onend: end });
  player.append(pcm(0.2));
  expect(sources).toHaveLength(0);
  player.append(pcm(0.1));
  expect(start).toHaveBeenCalledTimes(1);
  expect(sources[0]?.start).toHaveBeenCalledWith(10);
  player.append(pcm(0.05));
  expect(sources).toHaveLength(1);
  player.append(pcm(0.05));
  expect(sources[1]?.start).toHaveBeenCalledWith(10.3);

  (context as { currentTime: number }).currentTime = 11;
  sources[0]?.onended?.();
  sources[1]?.onended?.();
  expect(player.position()).toBeCloseTo(0.4);
  player.append(pcm(0.2));
  expect(sources).toHaveLength(2);
  player.finish();
  expect(sources[2]?.start).toHaveBeenCalledWith(11);
  (context as { currentTime: number }).currentTime = 11.1;
  expect(player.position()).toBeCloseTo(0.5);
  (context as { currentTime: number }).currentTime = 11.2;
  sources[2]?.onended?.();
  sources[2]?.onended?.();
  expect(end).toHaveBeenCalledTimes(1);
});

test("pauses before data is ready and cancels without an end event", async () => {
  const { context, sources } = fakeContext();
  const end = vi.fn();
  const player = createStreamingPlayer(context, { onstart: vi.fn(), onend: end });
  player.pause();
  player.append(pcm(0.5));
  player.finish();
  expect(context.state).toBe("suspended");
  expect(sources).toHaveLength(0);
  await player.resume();
  expect(sources).toHaveLength(1);
  player.pause();
  expect(context.state).toBe("suspended");
  const ended = sources[0]?.onended;
  player.cancel();
  expect(sources[0]?.stop).toHaveBeenCalledOnce();
  ended?.();
  expect(end).not.toHaveBeenCalled();
});
