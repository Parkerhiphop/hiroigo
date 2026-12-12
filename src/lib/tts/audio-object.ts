import { audioContentType } from "./audio-content-type.ts";

export type StoredObject = {
  body: ReadableStream<Uint8Array>;
  size: number;
  httpMetadata?: { contentType?: string };
};

export type AudioBucket = {
  get(key: string): Promise<StoredObject | null>;
  put(
    key: string,
    value: Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
};

export function ownedObjectKey(userId: string, key: string): boolean {
  if (!userId || userId.includes("/") || userId.includes("..") || userId.includes("\\")) {
    return false;
  }
  if (!key.startsWith(`${userId}/`) || key.includes("..") || key.includes("\\"))
    return false;
  return true;
}

/**
 * Read one object for the signed-in user. A missing clip and someone else's
 * key both look like "not found", so the private bucket does not leak names.
 */
export async function serveStoredAudio(
  bucket: AudioBucket,
  input: { key: string | null; userId: string | null },
): Promise<Response> {
  const key = input.key ?? "";
  const userId = input.userId ?? "";
  if (!ownedObjectKey(userId, key)) {
    return new Response("Not found", { status: 404 });
  }
  const object = await bucket.get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const contentType =
    audioContentType(key) ??
    object.httpMetadata?.contentType ??
    "application/octet-stream";
  return new Response(object.body, {
    status: 200,
    headers: {
      "content-type": contentType,
      "content-length": String(object.size),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
