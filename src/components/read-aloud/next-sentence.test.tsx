/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { ScriptPlayback } from "@/components/interview/script-playback";
import { TtsProvider } from "@/components/tts/tts-provider";
import type { TtsProvider as TtsClient } from "@/lib/tts/types";
import { ReadAloudPlayer } from "./read-aloud-player";

const { passage } = vi.hoisted(() => ({ passage: "朝です。昼です。夜です。" }));
vi.mock("@/lib/read-aloud/draft", () => ({
  useReadAloudText: () => passage,
  writeReadAloudText: vi.fn(),
}));
vi.mock("@/lib/read-aloud/actions", () => ({
  listReadingSessions: async () => [],
  startReadingSession: async () => ({ ok: false }),
}));

const tts = {
  speak: vi.fn<TtsClient["speak"]>(),
  preload: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  cancel: vi.fn(),
  getVoices: () => [],
  onVoicesChanged: () => () => {},
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function click(name: string) {
  fireEvent.click(
    screen.getByRole("button", { name: (accessibleName) => accessibleName === name }),
  );
}

function options() {
  return tts.speak.mock.lastCall?.[1];
}

test("segment playback preloads just the next sentence once AI starts", async () => {
  vi.useFakeTimers();
  render(
    <TtsProvider provider={tts}>
      <ReadAloudPlayer />
    </TtsProvider>,
  );
  click("播放");
  expect(tts.preload).not.toHaveBeenCalled();
  act(() => options()?.onstart?.());
  expect(tts.preload.mock.calls).toEqual([["昼です。"]]);
  act(() => {
    options()?.onend?.();
    vi.advanceTimersByTime(1000);
  });
  act(() => options()?.onstart?.());
  expect(tts.preload.mock.calls).toEqual([["昼です。"], ["夜です。"]]);
  act(() => {
    options()?.onend?.();
    vi.advanceTimersByTime(1000);
  });
  act(() => options()?.onstart?.());
  expect(tts.preload).toHaveBeenCalledTimes(2);
  await act(async () => {});
});

test("whole passage, practice, loop enabled before start and stale runs skip preload", async () => {
  render(
    <TtsProvider provider={tts}>
      <ReadAloudPlayer />
    </TtsProvider>,
  );
  click("唸整段");
  click("播放");
  act(() => options()?.onstart?.());
  click("分段唸");
  click("朝です。");
  act(() => options()?.onstart?.());
  click("停止");
  click("播放");
  click("重複這句");
  act(() => options()?.onstart?.());
  click("重複這句");
  click("停止");
  act(() => options()?.onstart?.());
  expect(tts.preload).not.toHaveBeenCalled();
  await act(async () => {});
});

test("script playback preloads on each segment start and ignores previous runs", () => {
  render(
    <TtsProvider provider={tts}>
      <ScriptPlayback text={passage} lang="ja-JP" rate={1} label="" />
    </TtsProvider>,
  );
  click("整段朗讀");
  act(() => options()?.onstart?.());
  expect(tts.preload).not.toHaveBeenCalled();
  click("逐句朗讀");
  act(() => options()?.onstart?.());
  expect(tts.preload.mock.calls).toEqual([["昼です。"]]);
  act(() => options()?.onend?.());
  act(() => options()?.onstart?.());
  expect(tts.preload.mock.calls).toEqual([["昼です。"], ["夜です。"]]);
  click("停止");
  act(() => options()?.onstart?.());
  expect(tts.preload).toHaveBeenCalledTimes(2);
});
