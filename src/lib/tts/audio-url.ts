export type ObjectUrls = {
  createObjectURL: (blob: Blob) => string;
  revokeObjectURL: (url: string) => void;
};

export type AudioUrl = { url: string; release: () => void };

export function createAudioEntry(blob: Blob, urls: ObjectUrls) {
  let cached = false;
  let url: string | undefined;
  let users = 0;

  function releaseUnusedUrl() {
    if (!cached && users === 0 && url) {
      urls.revokeObjectURL(url);
      url = undefined;
    }
  }

  return {
    size: blob.size,
    retain() {
      url ??= urls.createObjectURL(blob);
      cached = true;
    },
    evict() {
      cached = false;
      releaseUnusedUrl();
    },
    acquire(): AudioUrl {
      const acquired = (url ??= urls.createObjectURL(blob));
      users++;
      let released = false;
      return {
        url: acquired,
        release() {
          if (released) return;
          released = true;
          users--;
          releaseUnusedUrl();
        },
      };
    },
  };
}

export type AudioEntry = ReturnType<typeof createAudioEntry>;
