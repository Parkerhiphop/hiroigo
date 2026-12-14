import type { Json } from "@/lib/supabase/database.types";

type SettingsObject = { [key: string]: Json | undefined };

function asObject(settings: unknown): SettingsObject {
  return settings && typeof settings === "object" && !Array.isArray(settings)
    ? (settings as SettingsObject)
    : {};
}

/** Missing or malformed values mean auto-play is off. */
export function readAutoplayAudio(settings: unknown): boolean {
  return asObject(settings).autoplay_audio === true;
}

/** Changes only `autoplay_audio` and keeps every other key. */
export function withAutoplayAudio(settings: unknown, enabled: boolean): SettingsObject {
  return { ...asObject(settings), autoplay_audio: enabled };
}
