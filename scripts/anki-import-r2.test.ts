import { afterEach, describe, expect, it, vi } from "vitest";

import { createR2AudioWriter, signS3Request } from "./anki-import-r2.ts";

const credentials = {
  accountId: "0123456789abcdef0123456789abcdef",
  accessKeyId: "fake-access-id",
  secretAccessKey: "fake-r2-secret",
};
const bytes = Buffer.from("audio");
const key = "010ed3a0-98df-4397-886a-b9c5c11b822a/" + "a".repeat(64) + ".mp3";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("matches the published AWS SigV4 S3 PUT example", () => {
  // AWS S3 SigV4 documentation, Example: PUT Object.
  const headers = signS3Request({
    method: "PUT",
    host: "examplebucket.s3.amazonaws.com",
    path: "/test%24file.text",
    region: "us-east-1",
    now: new Date("2013-05-24T00:00:00Z"),
    body: Buffer.from("Welcome to Amazon S3."),
    headers: {
      date: "Fri, 24 May 2013 00:00:00 GMT",
      "x-amz-storage-class": "REDUCED_REDUNDANCY",
    },
    credentials: {
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    },
  });
  expect(headers.get("authorization")).toBe(
    "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class,Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd",
  );
});

describe("R2 audio uploads", () => {
  it("skips PUT when HEAD reports the same length", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { headers: { "content-length": "5" } }));
    vi.stubGlobal("fetch", fetch);
    const writer = createR2AudioWriter(credentials);
    await writer.put(key, bytes);
    await writer.flush();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(
      `https://${credentials.accountId}.r2.cloudflarestorage.com/hiroigo-audio/${key}`,
      expect.objectContaining({ method: "HEAD", redirect: "error" }),
    );
  });

  it.each([404, 200])(
    "uploads the correct content type after a missing or different-sized object (%s)",
    async (status) => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(null, { status, headers: { "content-length": "3" } }),
        )
        .mockResolvedValueOnce(new Response());
      vi.stubGlobal("fetch", fetch);
      const writer = createR2AudioWriter(credentials);
      await writer.put(key, bytes);
      await writer.flush();
      expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual(["HEAD", "PUT"]);
      const [, put] = fetch.mock.calls[1];
      expect(put.body).toEqual(Uint8Array.from(bytes));
      expect(put.headers.get("content-type")).toBe("audio/mpeg");
      expect(put.headers.get("authorization")).toContain("/auto/s3/aws4_request");
    },
  );

  it("retries throttled HEAD and transient PUT errors", async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response());
    vi.stubGlobal("fetch", fetch);
    const writer = createR2AudioWriter(credentials);
    await writer.put(key, bytes);
    const done = writer.flush();
    await vi.runAllTimersAsync();
    await done;
    expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual([
      "HEAD",
      "HEAD",
      "PUT",
      "PUT",
    ]);
  });

  it("bounds in-flight requests to eight", async () => {
    const replies: Array<(response: Response) => void> = [];
    const fetch = vi.fn(() => new Promise<Response>((resolve) => replies.push(resolve)));
    vi.stubGlobal("fetch", fetch);
    const writer = createR2AudioWriter(credentials);
    for (let index = 0; index < 7; index++) await writer.put(key, bytes);
    const batch = writer.put(key, bytes);
    expect(fetch).toHaveBeenCalledTimes(8);
    for (const reply of replies)
      reply(new Response(null, { headers: { "content-length": "5" } }));
    await batch;
  });
});
