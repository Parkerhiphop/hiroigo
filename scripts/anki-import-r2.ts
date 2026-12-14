import { createHash, createHmac } from "node:crypto";
import { setTimeout } from "node:timers/promises";

import { audioContentType } from "../src/lib/tts/audio-content-type.ts";
import { ImportError } from "./anki-import-production.ts";

type SigningCredentials = { accessKeyId: string; secretAccessKey: string };
type R2Credentials = SigningCredentials & { accountId: string };
type ObjectMethod = "HEAD" | "PUT";

const UPLOAD_CONCURRENCY = 8;
const MAX_ATTEMPTS = 6;

function sha256(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: string | Buffer, value: string) {
  return createHmac("sha256", key).update(value).digest();
}

export function signS3Request({
  method,
  host,
  path,
  region,
  credentials,
  now,
  body,
  headers = {},
}: {
  method: ObjectMethod;
  host: string;
  path: string;
  region: string;
  credentials: SigningCredentials;
  now: Date;
  body?: Uint8Array;
  headers?: Record<string, string>;
}) {
  const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const date = timestamp.slice(0, 8);
  const payloadHash = sha256(body ?? "");
  const signed = new Headers({
    ...headers,
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": timestamp,
  });
  // Headers are lowercased and iterated in order by the Fetch API.
  const signedNames = [...signed.keys()].join(";");
  const canonicalHeaders = [...signed]
    .map(([name, value]) => `${name}:${value.replace(/\s+/g, " ")}\n`)
    .join("");
  const canonicalRequest = [
    method,
    path,
    "",
    canonicalHeaders,
    signedNames,
    payloadHash,
  ].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`;
  const algorithm = "AWS4-HMAC-SHA256";
  const stringToSign = [algorithm, timestamp, scope, sha256(canonicalRequest)].join("\n");
  const dateKey = hmac(`AWS4${credentials.secretAccessKey}`, date);
  const signingKey = hmac(hmac(hmac(dateKey, region), "s3"), "aws4_request");
  const signature = hmac(signingKey, stringToSign).toString("hex");
  signed.set(
    "authorization",
    `${algorithm} Credential=${credentials.accessKeyId}/${scope},SignedHeaders=${signedNames},Signature=${signature}`,
  );
  return signed;
}

export function createR2AudioWriter(credentials: R2Credentials) {
  const host = `${credentials.accountId}.r2.cloudflarestorage.com`;
  const pending: { key: string; bytes: Uint8Array }[] = [];

  async function request(
    method: ObjectMethod,
    path: string,
    body?: Uint8Array<ArrayBuffer>,
    type?: string,
  ) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const headers = signS3Request({
        method,
        host,
        path,
        region: "auto",
        credentials,
        now: new Date(),
        body,
        headers: type ? { "content-type": type } : undefined,
      });
      const signal = AbortSignal.timeout(30_000);
      let response: Response | undefined;
      try {
        response = await fetch(`https://${host}${path}`, {
          method,
          body,
          headers,
          redirect: "error",
          signal,
        });
      } catch {
        if (attempt + 1 === MAX_ATTEMPTS) {
          throw new ImportError(`R2 ${method} could not connect.`);
        }
      }
      if (response) {
        await response.body?.cancel();
        if (response.ok || (method === "HEAD" && response.status === 404))
          return response;
        const retryable = response.status === 429 || response.status >= 500;
        if (!retryable || attempt + 1 === MAX_ATTEMPTS) {
          throw new ImportError(`R2 ${method} failed (HTTP ${response.status}).`);
        }
      }
      await setTimeout(250 * 2 ** attempt);
    }
    throw new ImportError(`R2 ${method} did not complete.`);
  }

  async function upload(key: string, bytes: Uint8Array) {
    // Import keys contain only a user UUID, a content hash, and an audio extension.
    const path = `/hiroigo-audio/${key}`;
    const head = await request("HEAD", path);
    if (head.ok && head.headers.get("content-length") === String(bytes.byteLength))
      return;
    await request("PUT", path, Uint8Array.from(bytes), audioContentType(key));
  }

  async function flush() {
    const batch = pending.splice(0);
    // Drain every started upload before the caller can record a failed batch.
    const results = await Promise.allSettled(
      batch.map(({ key, bytes }) => upload(key, bytes)),
    );
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
  }

  return {
    async put(key: string, bytes: Uint8Array) {
      pending.push({ key, bytes });
      if (pending.length === UPLOAD_CONCURRENCY) await flush();
    },
    flush,
  };
}
