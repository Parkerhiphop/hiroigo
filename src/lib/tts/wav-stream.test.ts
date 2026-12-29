import { expect, test } from "vitest";

import { createWavReader } from "@/lib/tts/wav-stream";
import { wrapPcmAsWav } from "@/lib/tts/wav";

function scan(wav: Uint8Array, stride = 5) {
  const reader = createWavReader();
  const pcm: number[] = [];
  for (let offset = 0; offset < wav.length; offset += stride) {
    const samples = reader.read(wav.subarray(offset, offset + stride));
    if (!samples) continue;
    expect(samples.byteLength % 2).toBe(0);
    pcm.push(...samples);
  }
  return pcm;
}

test.each([
  { name: "zero data size", riff: 41, data: 0 },
  { name: "maximum data size", riff: 41, data: 0xffffffff },
  { name: "zero RIFF size", riff: 0, data: 5 },
  { name: "maximum RIFF size", riff: 0xffffffff, data: 5 },
  { name: "data overruns RIFF size", riff: 38, data: 10 },
])("plays complete samples with legacy sizes ($name)", ({ riff, data }) => {
  const wav = wrapPcmAsWav(Uint8Array.of(1, 2, 3, 4, 5));
  const view = new DataView(wav.buffer);
  view.setUint32(4, riff, true);
  view.setUint32(40, data, true);

  expect(scan(wav)).toEqual([1, 2, 3, 4]);
});

test("keeps a valid data boundary and skips trailing chunks", () => {
  const wav = wrapPcmAsWav(Uint8Array.of(1, 2, 3, 4));
  const trailingChunk = Uint8Array.of(74, 85, 78, 75, 2, 0, 0, 0, 9, 9);
  const bytes = new Uint8Array(wav.length + trailingChunk.length);
  bytes.set(wav);
  bytes.set(trailingChunk, wav.length);
  new DataView(bytes.buffer).setUint32(4, bytes.length - 8, true);

  expect(scan(bytes)).toEqual([1, 2, 3, 4]);
});

test.each([
  { name: "garbage RIFF signature", edit: (view: DataView) => view.setUint32(0, 0) },
  { name: "data before fmt", edit: (view: DataView) => view.setUint32(12, 0x64617461) },
  {
    name: "unsupported format",
    edit: (view: DataView) => view.setUint32(24, 44_100, true),
  },
  { name: "overrunning fmt", edit: (view: DataView) => view.setUint32(16, 4_096, true) },
])("leaves an unreadable WAV to the media element ($name)", ({ edit }) => {
  const wav = wrapPcmAsWav(Uint8Array.of(1, 2, 3, 4));
  edit(new DataView(wav.buffer));

  expect(scan(wav)).toEqual([]);
});
