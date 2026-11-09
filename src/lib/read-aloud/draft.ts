"use client";

import { useSyncExternalStore } from "react";

export const READ_ALOUD_STORAGE_KEY = "hiroigo.read-aloud.text";

const listeners = new Set<() => void>();
let cached: string | null = null;

function read(): string {
  if (cached !== null) return cached;
  if (typeof window === "undefined") return "";
  cached = window.localStorage.getItem(READ_ALOUD_STORAGE_KEY) ?? "";
  return cached;
}

export function writeReadAloudText(value: string): void {
  cached = value;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(READ_ALOUD_STORAGE_KEY, value);
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReadAloudText(): string {
  return useSyncExternalStore(subscribe, read, () => "");
}
