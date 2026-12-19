"use client";

import { createContext, useEffect, useRef, useState } from "react";
import { downloadLookupIndex, lookupVersions } from "@/lib/lookup/actions";
import {
  applyLookupPatch,
  buildCardLookup,
  sameVersion,
  type LookupIndex,
  type LookupPatch,
} from "@/lib/lookup/index";
import {
  lookupStorageGeneration,
  readStoredLookup,
  replaceStoredLookup,
} from "@/lib/lookup/index-storage";

export const LookupPatchContext = createContext<(patch: LookupPatch | undefined) => void>(
  () => {},
);

export function useLookupIndex(userId: string | null) {
  const current = useRef<{
    userId: string;
    index: LookupIndex;
    match: ReturnType<typeof buildCardLookup>;
  } | null>(null);
  const pending = useRef<LookupPatch[] | null>(null);
  const storageGeneration = useRef("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    current.current = null;
    if (!userId) return;
    let ignore = false;
    const generation = lookupStorageGeneration();
    const valid = () => !ignore && generation === lookupStorageGeneration();
    storageGeneration.current = generation;
    pending.current = [];
    function install(index: LookupIndex) {
      const patched = (pending.current ?? []).reduce(applyLookupPatch, index);
      current.current = {
        userId: userId!,
        index: patched,
        match: buildCardLookup(patched),
      };
    }
    void (async () => {
      // React can replay the mount effect before the first microtask.
      await Promise.resolve();
      if (!valid()) return;
      const stored = readStoredLookup(userId).catch(() => undefined);
      const versions = lookupVersions(userId);
      void versions.catch(() => {});
      const local = await stored;
      if (!valid()) return;
      if (local) install(local);
      const remote = await versions;
      if (!valid()) return;
      if (
        local &&
        sameVersion(local.versions.cards, remote.cards) &&
        sameVersion(local.versions.lookups, remote.lookups)
      )
        return;
      const index = await downloadLookupIndex(userId);
      if (!valid()) return;
      install(index);
      pending.current = null;
      if (local) setRefreshVersion((version) => version + 1);
      await replaceStoredLookup(userId, current.current!.index, generation);
    })()
      .catch(() => {})
      .finally(() => {
        if (valid()) pending.current = null;
      });
    return () => {
      ignore = true;
    };
  }, [userId]);

  return {
    refreshVersion,
    getMatch() {
      return storageGeneration.current === lookupStorageGeneration() &&
        current.current?.userId === userId
        ? current.current.match
        : null;
    },
    patch(patch: LookupPatch | undefined) {
      if (
        !patch ||
        !userId ||
        patch.userId !== userId ||
        storageGeneration.current !== lookupStorageGeneration()
      )
        return;
      pending.current?.push(patch);
      if (current.current?.userId !== userId) return;
      const index = applyLookupPatch(current.current.index, patch);
      current.current = { userId, index, match: buildCardLookup(index) };
      void replaceStoredLookup(userId, index, storageGeneration.current).catch(() => {});
    },
  };
}
