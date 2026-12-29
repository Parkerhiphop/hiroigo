import { isWav, PCM_SAMPLE_RATE } from "@/lib/tts/wav";

const UNKNOWN_SIZE = 0xffffffff;

/** Extract progressive PCM when possible. The media element handles other WAV files. */
export function createWavReader() {
  const field = new Uint8Array(16);
  const view = new DataView(field.buffer);
  let stage: "riff" | "chunk" | "format" | "skip" | "data" | "ignore" = "riff";
  let needed = 12;
  let filled = 0;
  let offset = 0;
  let riffEnd = 0;
  let remaining = 0;
  let supported = false;
  let carry: number | undefined;

  function readSamples(bytes: Uint8Array, index: number) {
    const length = Math.min(bytes.length - index, remaining);
    const end = index + length;
    remaining -= length;
    if (remaining === 0) stage = "ignore";
    const sampleBytes = length + (carry === undefined ? 0 : 1);
    const evenLength = sampleBytes - (sampleBytes % 2);
    const nextCarry = sampleBytes % 2 ? bytes[end - 1] : undefined;
    let samples: Uint8Array | undefined;

    if (evenLength && carry === undefined) {
      samples = bytes.subarray(index, index + evenLength);
    } else if (evenLength && carry !== undefined) {
      samples = new Uint8Array(evenLength);
      samples[0] = carry;
      samples.set(bytes.subarray(index, index + evenLength - 1), 1);
    }
    carry = remaining ? nextCarry : undefined;
    return samples;
  }

  return {
    read(bytes: Uint8Array): Uint8Array | undefined {
      let index = 0;
      while (index < bytes.length && stage !== "ignore") {
        if (stage === "data") return readSamples(bytes, index);
        if (stage === "skip") {
          const length = Math.min(bytes.length - index, remaining);
          remaining -= length;
          index += length;
          offset += length;
          if (remaining === 0) {
            stage = "chunk";
            needed = 8;
          }
          continue;
        }

        const length = Math.min(bytes.length - index, needed - filled);
        field.set(bytes.subarray(index, index + length), filled);
        filled += length;
        offset += length;
        index += length;
        if (filled !== needed) continue;
        filled = 0;

        if (stage === "riff") {
          if (!isWav(field)) {
            stage = "ignore";
            return;
          }
          const riffSize = view.getUint32(4, true);
          riffEnd = riffSize === 0 || riffSize === UNKNOWN_SIZE ? Infinity : 8 + riffSize;
          stage = "chunk";
          needed = 8;
        } else if (stage === "format") {
          supported =
            view.getUint16(0, true) === 1 &&
            view.getUint16(2, true) === 1 &&
            view.getUint32(4, true) === PCM_SAMPLE_RATE &&
            view.getUint16(14, true) === 16;
          if (!supported) {
            stage = "ignore";
            return;
          }
          remaining -= 16;
          stage = "skip";
        } else {
          const id = String.fromCharCode(...field.subarray(0, 4));
          const chunkSize = view.getUint32(4, true);
          if (id === "data" && supported) {
            stage = "data";
            // Legacy clips can declare a placeholder or stale size. In that
            // case the audio runs to the end of the body.
            remaining =
              chunkSize === 0 ||
              chunkSize === UNKNOWN_SIZE ||
              offset + chunkSize > riffEnd
                ? Infinity
                : chunkSize;
            continue;
          }

          remaining = chunkSize + (chunkSize % 2);
          if (
            id === "data" ||
            offset + remaining > riffEnd ||
            (id === "fmt " && chunkSize < 16)
          ) {
            stage = "ignore";
            return;
          }
          if (id === "fmt ") {
            stage = "format";
            needed = 16;
          } else {
            stage = "skip";
          }
        }
      }
    },
  };
}
