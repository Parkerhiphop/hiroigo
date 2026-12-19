import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  clearStoredLookups,
  lookupStorageGeneration,
  readStoredLookup,
  replaceStoredLookup,
} from "./index-storage";
import type { LookupIndex } from "./index-payload";

// Minimal asynchronous IndexedDB stand-in for the single-store transactions.
beforeEach(() => {
  const values = new Map<string, LookupIndex>();
  const db = {
    close() {},
    createObjectStore() {},
    transaction() {
      const tx = {
        oncomplete: () => {},
        objectStore() {
          function execute<T>(operation: () => T) {
            const request = { result: undefined as T | undefined };
            queueMicrotask(() => {
              request.result = operation();
              tx.oncomplete();
            });
            return request;
          }
          return {
            get: (key: string) => execute(() => structuredClone(values.get(key))),
            put: (value: LookupIndex, key: string) =>
              execute(() => values.set(key, structuredClone(value))),
            clear: () => execute(() => values.clear()),
          };
        },
      };
      return tx;
    },
  };
  vi.stubGlobal("indexedDB", {
    open() {
      const request = { result: db, onsuccess: () => {}, onupgradeneeded: () => {} };
      queueMicrotask(() => {
        request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

test("isolates users, replaces snapshots and clears all indexes on sign-out", async () => {
  const version = { count: 0, latest: null };
  const empty: LookupIndex = {
    cards: [],
    lookups: [],
    versions: { cards: version, lookups: version },
  };
  const replacement: LookupIndex = {
    ...empty,
    cards: [
      {
        id: "a",
        type: "vocab",
        lemma: "猫",
        reading: "ねこ",
        pattern: null,
        text: null,
        meaning_zh: "貓",
      },
    ],
  };
  await replaceStoredLookup("one", empty);
  await replaceStoredLookup("two", replacement);
  expect(await readStoredLookup("one")).toEqual(empty);
  expect(await readStoredLookup("two")).toEqual(replacement);
  await replaceStoredLookup("one", replacement);
  expect(await readStoredLookup("one")).toEqual(replacement);
  const beforeSignOut = lookupStorageGeneration();
  await clearStoredLookups();
  await replaceStoredLookup("one", replacement, beforeSignOut);
  expect(await readStoredLookup("one")).toBeUndefined();
  expect(await readStoredLookup("two")).toBeUndefined();
});
