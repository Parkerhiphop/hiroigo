const types: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  opus: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  webm: "audio/webm",
};

export function audioContentType(key: string): string | undefined {
  const extension = /\.([a-z0-9]+)$/i.exec(key)?.[1].toLowerCase() ?? "";
  return Object.hasOwn(types, extension) ? types[extension] : undefined;
}
