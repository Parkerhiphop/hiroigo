import { describe, expect, test, vi } from "vitest";

import { createClipPreloader } from "@/lib/tts/clip-preload";

function setup(max = 3) {
  const fetch = vi.fn(async (url: string) => new Response(`audio:${url}`));
  let next = 0;
  const createObjectURL = vi.fn(() => `blob:${(next += 1)}`);
  const revokeObjectURL = vi.fn();
  const preloader = createClipPreloader({ fetch, createObjectURL, revokeObjectURL, max });
  return { preloader, fetch, createObjectURL, revokeObjectURL };
}

describe("createClipPreloader", () => {
  test("downloads each saved clip once and serves it as an object URL", async () => {
    const { preloader, fetch } = setup();
    expect(preloader.urlFor("a")).toBeNull();
    await preloader.preload(["a", null, "a", undefined]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/tts/audio/a", {
      credentials: "same-origin",
    });
    expect(preloader.urlFor("a")).toBe("blob:1");
    await preloader.preload(["a"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("keeps at most max clips and revokes the oldest", async () => {
    const { preloader, revokeObjectURL } = setup(2);
    await preloader.preload(["a", "b"]);
    preloader.urlFor("a"); // a is now the most recently used
    await preloader.preload(["c"]);
    expect(preloader.urlFor("b")).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:2");
    expect(preloader.urlFor("a")).toBe("blob:1");
    expect(preloader.urlFor("c")).toBe("blob:3");
  });

  test("skips clips that fail to download and tries them again later", async () => {
    const { preloader, fetch } = setup();
    fetch.mockResolvedValueOnce(new Response("missing", { status: 404 }));
    await preloader.preload(["a"]);
    expect(preloader.urlFor("a")).toBeNull();
    await preloader.preload(["a"]);
    expect(preloader.urlFor("a")).toBe("blob:1");
  });
});
