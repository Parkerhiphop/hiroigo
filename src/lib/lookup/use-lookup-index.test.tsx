/** @vitest-environment jsdom */
import { StrictMode } from "react";
import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useLookupIndex } from "./use-lookup-index";
import { lookupVersions, downloadLookupIndex } from "./actions";
import { readStoredLookup, replaceStoredLookup } from "./index-storage";
import type { LookupIndex } from "./index-payload";

vi.mock("./actions", () => ({ lookupVersions: vi.fn(), downloadLookupIndex: vi.fn() }));
vi.mock("./index-storage", () => ({
  readStoredLookup: vi.fn(),
  replaceStoredLookup: vi.fn(),
  lookupStorageGeneration: () => "",
}));
const version = { count: 1, latest: "2026-12-01" };
const stored: LookupIndex = {
  cards: [],
  lookups: [],
  versions: { cards: version, lookups: version },
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readStoredLookup).mockResolvedValue(stored);
  vi.mocked(replaceStoredLookup).mockResolvedValue(undefined);
});
afterEach(cleanup);

test.each([
  [{ ...stored.versions }, false],
  [{ ...stored.versions, cards: { ...version, count: 2 } }, true],
  [{ ...stored.versions, cards: { ...version, latest: "2026-12-02" } }, true],
  [{ ...stored.versions, lookups: { ...version, count: 2 } }, true],
  [{ ...stored.versions, lookups: { ...version, latest: "2026-12-02" } }, true],
] as const)(
  "asks for one version check and downloads only on changes: %j",
  async (versions, download) => {
    vi.mocked(lookupVersions).mockResolvedValue(versions);
    vi.mocked(downloadLookupIndex).mockResolvedValue({ ...stored, versions });
    renderHook(() => useLookupIndex("user"), { wrapper: StrictMode });
    await act(async () => {});
    expect(lookupVersions).toHaveBeenCalledExactlyOnceWith("user");
    expect(downloadLookupIndex).toHaveBeenCalledTimes(Number(download));
    expect(replaceStoredLookup).toHaveBeenCalledTimes(Number(download));
  },
);

test("falls back while no snapshot is available and publishes the finished index", async () => {
  const delayed = Promise.withResolvers<LookupIndex>();
  vi.mocked(readStoredLookup).mockResolvedValue(undefined);
  vi.mocked(lookupVersions).mockResolvedValue(stored.versions);
  vi.mocked(downloadLookupIndex).mockReturnValue(delayed.promise);
  const { result } = renderHook(() => useLookupIndex("user"));
  await act(async () => {});
  expect(result.current.getMatch()).toBeNull();
  await act(async () => delayed.resolve(stored));
  expect(result.current.getMatch()?.("猫")).toEqual([]);
});

test("applies local saves and authoritative count updates without downloading again", async () => {
  vi.mocked(lookupVersions).mockResolvedValue(stored.versions);
  const { result } = renderHook(() => useLookupIndex("user"));
  await act(async () => {});
  const card = {
    id: "saved",
    type: "vocab" as const,
    lemma: "猫",
    reading: "ねこ",
    pattern: null,
    text: null,
    meaning_zh: "貓",
  };
  act(() => result.current.patch({ userId: "another-user", cards: [card] }));
  expect(result.current.getMatch()?.("猫")).toEqual([]);
  act(() => result.current.patch({ userId: "user", cards: [card] }));
  expect(result.current.getMatch()?.("猫")[0]).toMatchObject({
    cardId: "saved",
    lookupCount: 0,
  });
  act(() =>
    result.current.patch({
      userId: "user",
      lookups: [
        {
          card_id: "saved",
          kind: "vocab",
          lemma_key: "猫",
          reading_key: "ねこ",
          lookup_count: 1,
          last_looked_up_at: "2026-12-02",
        },
      ],
    }),
  );
  expect(result.current.getMatch()?.("猫")[0]).toMatchObject({ lookupCount: 1 });
  expect(downloadLookupIndex).not.toHaveBeenCalled();
});
