import { PCM_BYTES_PER_SECOND, PCM_SAMPLE_RATE } from "@/lib/tts/wav";

const PREBUFFER_BYTES = PCM_BYTES_PER_SECOND * 0.3;
const BUFFER_BYTES = PCM_BYTES_PER_SECOND * 0.1;

export function createStreamingPlayer(
  context: AudioContext,
  events: { onstart: () => void; onend: () => void },
) {
  let pending: Uint8Array[] = [];
  let pendingBytes = 0;
  let scheduledUntil = 0;
  let scheduledSamples = 0;
  let paused = false;
  let finished = false;
  let started = false;
  let ended = false;
  let cancelled = false;
  const active = new Set<AudioBufferSourceNode>();

  function schedule() {
    if (cancelled || ended || paused || context.state !== "running") return;
    const now = context.currentTime;
    const minimum = now >= scheduledUntil ? PREBUFFER_BYTES : BUFFER_BYTES;
    const byteLength = pendingBytes - (pendingBytes % 2);
    if (byteLength && (finished || byteLength >= minimum)) {
      const pcm = new Uint8Array(pendingBytes);
      let offset = 0;
      for (const chunk of pending) {
        pcm.set(chunk, offset);
        offset += chunk.byteLength;
      }
      pending = byteLength === pendingBytes ? [] : [pcm.subarray(byteLength)];
      pendingBytes -= byteLength;

      const frames = byteLength / 2;
      const buffer = context.createBuffer(1, frames, PCM_SAMPLE_RATE);
      const samples = buffer.getChannelData(0);
      const view = new DataView(pcm.buffer);
      for (let frame = 0; frame < frames; frame++) {
        samples[frame] = view.getInt16(frame * 2, true) / 32768;
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        if (!active.delete(source)) return;
        source.disconnect();
        schedule();
      };

      const start = Math.max(context.currentTime, scheduledUntil);
      scheduledUntil = start + frames / PCM_SAMPLE_RATE;
      scheduledSamples += frames;
      active.add(source);
      source.start(start);
      if (!started) {
        started = true;
        events.onstart();
      }
    } else if (finished && !active.size) {
      ended = true;
      events.onend();
    }
  }

  return {
    append(bytes: Uint8Array) {
      pending.push(bytes);
      pendingBytes += bytes.byteLength;
      schedule();
    },
    finish() {
      finished = true;
      schedule();
    },
    pause() {
      paused = true;
      void context.suspend().catch(() => undefined);
    },
    async resume() {
      paused = false;
      await context.resume();
      schedule();
    },
    position() {
      const scheduled = scheduledSamples / PCM_SAMPLE_RATE;
      const remaining = Math.max(0, scheduledUntil - context.currentTime);
      return Math.max(0, scheduled - remaining);
    },
    cancel() {
      cancelled = true;
      pending = [];
      pendingBytes = 0;
      for (const source of active) {
        source.onended = null;
        source.stop();
        source.disconnect();
      }
      active.clear();
    },
  };
}
