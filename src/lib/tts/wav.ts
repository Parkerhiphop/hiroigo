export const PCM_SAMPLE_RATE = 24_000;
export const PCM_BYTES_PER_SECOND = PCM_SAMPLE_RATE * 2;
export const PCM_CONTENT_TYPE = "audio/l16; rate=24000; channels=1";

export function isWav(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  );
}

export function isMp3(bytes: Uint8Array): boolean {
  if (
    bytes.byteLength >= 3 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x44 &&
    bytes[2] === 0x33
  ) {
    return true;
  }
  return bytes.byteLength >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
}

/**
 * Gemini streaming (and any `audio/l16` response) is headerless 16-bit
 * little-endian PCM. Browsers cannot play that. A WAV container is the
 * playable form that does not need an encoder in the Worker.
 */
export function wrapPcmAsWav(
  pcm: Uint8Array,
  sampleRate = PCM_SAMPLE_RATE,
  channels = 1,
  bitsPerSample = 16,
): Uint8Array {
  return wrapPcmChunksAsWav([pcm], pcm.byteLength, sampleRate, channels, bitsPerSample);
}

export function wrapPcmChunksAsWav(
  chunks: readonly Uint8Array[],
  length: number,
  sampleRate = PCM_SAMPLE_RATE,
  channels = 1,
  bitsPerSample = 16,
): Uint8Array<ArrayBuffer> {
  const blockAlign = channels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;
  const buffer = new ArrayBuffer(44 + length);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + length, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, length, true);
  const wav = new Uint8Array(buffer);
  let offset = 44;
  for (const chunk of chunks) {
    wav.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return wav;
}

export function wavDurationMs(bytes: Uint8Array): number | null {
  if (!isWav(bytes) || bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bits = 0;
  let dataSize = 0;
  while (offset + 8 <= bytes.byteLength) {
    const id = String.fromCharCode(
      bytes[offset] ?? 0,
      bytes[offset + 1] ?? 0,
      bytes[offset + 2] ?? 0,
      bytes[offset + 3] ?? 0,
    );
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt " && offset + 24 <= bytes.byteLength) {
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
    } else if (id === "data") {
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const bytesPerSecond = sampleRate * channels * (bits / 8);
  if (!bytesPerSecond || !dataSize) return null;
  return Math.round((dataSize / bytesPerSecond) * 1000);
}

export function toStoredAudio(input: { bytes: Uint8Array; mimeType: string }): {
  bytes: Uint8Array;
  contentType: "audio/wav" | "audio/mpeg";
  extension: "wav" | "mp3";
  durationMs: number | null;
} {
  const mime = input.mimeType.toLowerCase();
  if (mime.includes("mpeg") || mime.includes("mp3") || isMp3(input.bytes)) {
    return {
      bytes: input.bytes,
      contentType: "audio/mpeg",
      extension: "mp3",
      durationMs: null,
    };
  }
  const wav =
    mime.includes("wav") || isWav(input.bytes) ? input.bytes : wrapPcmAsWav(input.bytes);
  if (wav.byteLength === 0) throw new Error("empty audio");
  return {
    bytes: wav,
    contentType: "audio/wav",
    extension: "wav",
    durationMs: wavDurationMs(wav),
  };
}

export function silentWavDataUri(): string {
  const wav = wrapPcmAsWav(new Uint8Array(2));
  let binary = "";
  for (const byte of wav) binary += String.fromCharCode(byte);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function writeAscii(view: DataView, offset: number, value: string) {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index));
  }
}
