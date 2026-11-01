const MAX_DISPLAY_NAME_LENGTH = 80;

export type DisplayNameResult =
  { ok: true; value: string | null } | { ok: false; error: "too_long" };

export function parseDisplayName(input: string): DisplayNameResult {
  const trimmed = input.trim().replace(/\s+/g, " ");
  if (!trimmed) return { ok: true, value: null };
  if ([...trimmed].length > MAX_DISPLAY_NAME_LENGTH) {
    return { ok: false, error: "too_long" };
  }
  return { ok: true, value: trimmed };
}
