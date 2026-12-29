import { expect, test, vi } from "vitest";

import { createSpeechSource } from "@/lib/tts/speech-source";
import { wrapPcmChunksAsWav } from "@/lib/tts/wav";

function source(fetchImpl: typeof fetch, maxEntries = 20, maxBytes = 30_000_000) {
  let id = 0;
  const revoke = vi.fn();
  const createObjectURL = vi.fn((_blob: Blob) => `blob:${++id}`);
  return {
    loader: createSpeechSource({
      fetchImpl,
      maxEntries,
      maxBytes,
      createObjectURL,
      revokeObjectURL: revoke,
    }),
    revoke,
    createObjectURL,
  };
}

const pcm = (bytes = 2) =>
  new Response(new Uint8Array(bytes), {
    headers: { "content-type": "audio/l16; rate=24000; channels=1" },
  });

test("shares a normalized load and its earlier chunks with late subscribers", async () => {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      new ReadableStream({
        start(value) {
          controller = value;
        },
      }),
      { headers: { "content-type": "audio/l16" } },
    ),
  );
  const { loader } = source(fetchImpl);
  const first = loader.load(" A   B ");
  const chunk = Uint8Array.of(1, 2);
  controller.enqueue(chunk);
  const stream = first.chunks();
  expect((await stream.next()).value).toEqual(chunk);
  const second = loader.load("A B");
  expect(second).toBe(first);
  expect((await second.chunks().next()).value).toEqual(chunk);
  controller.close();
  expect(await first.done).toBe(loader.cached("A B"));
  expect(fetchImpl).toHaveBeenCalledOnce();
});

test("evicts by count and bytes, deferring revocation for a playing URL", async () => {
  const { loader, revoke } = source(
    vi.fn<typeof fetch>().mockImplementation(async () => pcm()),
    2,
    100,
  );
  const first = await loader.load("first").done;
  const playing = first.acquire();
  await loader.load("second").done;
  loader.cached("first");
  await loader.load("third").done;
  expect(loader.cached("second")).toBeUndefined();
  expect(revoke).toHaveBeenCalledWith("blob:2");
  await loader.load("fourth").done;
  expect(loader.cached("first")).toBeUndefined();
  expect(revoke).not.toHaveBeenCalledWith(playing.url);
  playing.release();
  expect(revoke).toHaveBeenCalledWith(playing.url);

  const bytes = source(
    vi.fn<typeof fetch>().mockImplementation(async () => pcm()),
    20,
    90,
  ).loader;
  await bytes.load("a").done;
  await bytes.load("b").done;
  expect(bytes.cached("a")).toBeUndefined();
  expect(bytes.cached("b")).toBeDefined();
});

test("isolates lookup-only failures and does not cache failed or truncated audio", async () => {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(pcm(3))
    .mockResolvedValueOnce(pcm(0))
    .mockImplementation(async () => pcm());
  const { loader } = source(fetchImpl);
  const lookup = loader.load("句", { synthesize: false });
  const normal = loader.load("句");
  expect(normal).not.toBe(lookup);
  await expect(lookup.done).rejects.toThrow();
  await expect(normal.done).rejects.toThrow();
  await expect(loader.load("句").done).rejects.toThrow();
  expect(loader.cached("句")).toBeUndefined();
  expect(await loader.load("句").done).toBe(loader.cached("句"));
});

test("regeneration replaces on success and an older load cannot overwrite it", async () => {
  let release!: (response: Response) => void;
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    )
    .mockResolvedValueOnce(pcm())
    .mockResolvedValueOnce(Response.json({}, { status: 502 }));
  const { loader } = source(fetchImpl);
  const old = loader.load("句");
  const regenerated = await loader.load("句", { regenerate: true }).done;
  release(pcm());
  await old.done;
  expect(loader.cached("句")).toBe(regenerated);
  await expect(loader.load("句", { regenerate: true }).done).rejects.toThrow();
  expect(loader.cached("句")).toBe(regenerated);
});

test.each([
  { name: "placeholder sizes", offset: 40, value: 0xffffffff, pcm: [1, 2, 3, 4] },
  { name: "mismatched RIFF size", offset: 4, value: 38, pcm: [1, 2, 3, 4] },
  { name: "garbage header", offset: 0, value: 0, pcm: [] },
  { name: "data before fmt", offset: 12, value: 0x61746164, pcm: [] },
])("keeps the original WAV blob ($name)", async ({ offset, value, pcm }) => {
  const body = wrapPcmChunksAsWav([Uint8Array.of(1, 2, 3, 4, 5)], 5);
  new DataView(body.buffer).setUint32(offset, value, true);
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(body.subarray(0, 45));
          controller.enqueue(body.subarray(45));
          controller.close();
        },
      }),
      { headers: { "content-type": "audio/wav", "content-length": String(body.length) } },
    ),
  );
  const { loader, createObjectURL } = source(fetchImpl);
  const load = loader.load("保存した音声");
  const samples = [];
  for await (const chunk of load.chunks()) samples.push(...chunk);

  expect(samples).toEqual(pcm);
  expect(await load.done).toBe(loader.cached("保存した音声"));
  const [[blob]] = createObjectURL.mock.calls;
  expect(blob.type).toBe("audio/wav");
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(body);
});

test("rejects a WAV with an incomplete transport body even if its header is playable", async () => {
  const body = wrapPcmChunksAsWav([Uint8Array.of(1, 2)], 2);
  const { loader } = source(
    vi.fn<typeof fetch>().mockResolvedValue(
      new Response(body, {
        headers: {
          "content-type": "audio/wav",
          "content-length": String(body.length + 1),
        },
      }),
    ),
  );
  await expect(loader.load("途中").done).rejects.toThrow("Incomplete audio");
  expect(loader.cached("途中")).toBeUndefined();
});
