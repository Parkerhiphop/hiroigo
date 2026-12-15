declare module "cloudflare:workers" {
  export const env: { AUDIO?: import("./audio-object.ts").AudioBucket };
}
