import { afterEach, expect, test, vi } from "vitest";

import { createGeminiTtsProvider } from "@/lib/tts/providers/gemini";

afterEach(() => vi.useRealTimers());

const delta = (data: string) =>
  JSON.stringify({ event_type: "step.delta", delta: { type: "audio", data } });
const complete = JSON.stringify({ event_type: "interaction.completed" });

function providerWith(body: ReadableStream<Uint8Array> | string, status = 200) {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(body, { status }));
  return { fetchImpl, provider: createGeminiTtsProvider({ apiKey: "fake", fetchImpl }) };
}

test("decodes split UTF-8 SSE lines and carries an odd PCM byte", async () => {
  const events = [
    JSON.stringify({ event_type: "step.start", label: "日本語" }),
    delta("AQID"),
    delta("BA=="),
    complete,
  ];
  const bytes = new TextEncoder().encode(
    events.map((event) => `data: ${event}\r\n\r\n`).join(""),
  );
  const { provider, fetchImpl } = providerWith(
    new ReadableStream({
      start(controller) {
        for (let index = 0; index < bytes.length; index++) {
          controller.enqueue(bytes.subarray(index, index + 1));
        }
        controller.close();
      },
    }),
  );
  const chunks = [];
  for await (const chunk of provider.synthesizeStream!("こんにちは"))
    chunks.push([...chunk]);
  expect(chunks).toEqual([
    [1, 2],
    [3, 4],
  ]);
  expect(JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)).stream).toBe(true);
});

test.each(["", 'data: {"event_type":"error"}\n'])(
  "rejects incomplete or failed interactions (%s)",
  async (end) => {
    const { provider } = providerWith(`data: ${delta("AQI=")}\n${end}`);
    const stream = provider.synthesizeStream!("あ");
    expect([...(await stream.next()).value!]).toEqual([1, 2]);
    await expect(stream.next()).rejects.toThrow();
  },
);

test("reports HTTP 429 before audio", async () => {
  const { provider } = providerWith("rate limited", 429);
  await expect(provider.synthesizeStream!("あ").next()).rejects.toThrow("429");
});

test.each([false, true])(
  "times out waiting for audio (already started: %s)",
  async (started) => {
    vi.useFakeTimers();
    const { provider } = providerWith(
      new ReadableStream({
        start(controller) {
          if (started)
            controller.enqueue(new TextEncoder().encode(`data: ${delta("AQI=")}\n`));
        },
      }),
    );
    const stream = provider.synthesizeStream!("あ");
    if (started) await stream.next();
    const failure = expect(stream.next()).rejects.toThrow(/timeout/i);
    await vi.advanceTimersByTimeAsync(20_000);
    await failure;
  },
);

test("resets the idle timeout on audio and can stream for more than 30 seconds", async () => {
  vi.useFakeTimers();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const { provider } = providerWith(
    new ReadableStream({
      start(value) {
        controller = value;
      },
    }),
  );
  const stream = provider.synthesizeStream!("長い文章");
  const send = (event: string) =>
    controller.enqueue(new TextEncoder().encode(`data: ${event}\n`));

  for (let index = 0; index < 3; index++) {
    const result = stream.next();
    await vi.advanceTimersByTimeAsync(15_000);
    send(delta("AQI="));
    expect((await result).done).toBe(false);
  }
  const end = stream.next();
  send(complete);
  expect((await end).done).toBe(true);
});
