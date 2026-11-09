import type { TtsFallbackReason } from "@/lib/tts/types";

export function fallbackReason(input: {
  offline: boolean;
  httpStatus: number | null;
  networkError: boolean;
  unplayable: boolean;
}): TtsFallbackReason | null {
  if (input.offline) return "offline";
  if (input.networkError) return "error";
  if (input.httpStatus === 401 || input.httpStatus === 503) return "unavailable";
  if (input.httpStatus === 429) return "limited";
  if (input.httpStatus != null && (input.httpStatus < 200 || input.httpStatus >= 400)) {
    return "error";
  }
  if (input.unplayable) return "error";
  return null;
}
