import { Buffer } from "node:buffer";

const AUDIO_TIMEOUT_MS = 20_000;

type StreamEvent = {
  event_type?: string;
  error?: unknown;
  delta?: { type?: string; data?: string };
};

/** Time the first audio and each subsequent audio event, including completion. */
export async function* streamGeminiAudio(
  request: (signal: AbortSignal) => Promise<Response>,
): AsyncGenerator<Uint8Array> {
  const abort = new AbortController();
  const audio = readAudio(request, abort.signal);
  try {
    while (true) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Gemini TTS audio timeout")),
          AUDIO_TIMEOUT_MS,
        );
      });
      const next = await Promise.race([audio.next(), timeout]).finally(() =>
        clearTimeout(timer),
      );
      if (next.done) return;
      yield next.value;
    }
  } finally {
    abort.abort();
    void audio.return(undefined).catch(() => undefined);
  }
}

async function* readAudio(
  request: (signal: AbortSignal) => Promise<Response>,
  signal: AbortSignal,
): AsyncGenerator<Uint8Array> {
  const response = await request(signal);
  if (!response.ok) throw new Error(`Gemini TTS failed: ${response.status}`);
  if (!response.body) throw new Error("Gemini TTS returned no stream");

  let carry: number | undefined;
  for await (const line of readLines(response.body, signal)) {
    if (!line.startsWith("data:")) continue;
    const event = JSON.parse(line.slice(5)) as StreamEvent;
    if (
      event.error ||
      event.event_type === "error" ||
      event.event_type === "interaction.failed" ||
      event.event_type === "step.failed"
    ) {
      throw new Error("Gemini TTS stream failed");
    }
    if (event.event_type === "interaction.completed") {
      if (carry !== undefined)
        throw new Error("Gemini TTS returned an incomplete PCM sample");
      return;
    }
    if (event.delta?.type !== "audio" || !event.delta.data) continue;
    let bytes = Buffer.from(event.delta.data, "base64");
    if (!bytes.length) continue;
    if (carry !== undefined) {
      yield Uint8Array.of(carry, bytes[0]);
      bytes = bytes.subarray(1);
    }
    const evenLength = bytes.length - (bytes.length % 2);
    carry = bytes[evenLength];
    if (evenLength) yield bytes.subarray(0, evenLength);
  }
  throw new Error("Gemini TTS stream ended before completion");
}

async function* readLines(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let fragments: string[] = [];
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    if (signal.aborted) cancel();
    while (true) {
      const { value, done } = await reader.read();
      const decoded = decoder.decode(value, { stream: !done });
      let offset = 0;
      for (
        let newline = decoded.indexOf("\n");
        newline !== -1;
        newline = decoded.indexOf("\n", offset)
      ) {
        const part = decoded.slice(offset, newline);
        if (fragments.length) {
          fragments.push(part);
          yield fragments.join("");
          fragments = [];
        } else {
          yield part;
        }
        offset = newline + 1;
      }
      if (offset < decoded.length) fragments.push(decoded.slice(offset));
      if (done) {
        if (fragments.length) yield fragments.join("");
        return;
      }
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}
