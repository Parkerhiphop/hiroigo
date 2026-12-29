import { vi } from "vitest";

export function fakeContext() {
  const sources: {
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
  }[] = [];
  const context = {
    currentTime: 10,
    state: "running",
    destination: {},
    createBuffer: (_channels: number, frames: number) => ({
      getChannelData: () => new Float32Array(frames),
    }),
    createBufferSource: () => {
      const source = {
        start: vi.fn(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      sources.push(source);
      return source;
    },
    async suspend() {
      context.state = "suspended";
    },
    async resume() {
      context.state = "running";
    },
  };
  return { context: context as unknown as AudioContext, sources };
}
