export const INPUT_MODES = {
  analyze: "解析日文",
  ja: "日文怎麼說",
  chat: "對話",
} as const;

export type InputMode = keyof typeof INPUT_MODES;

export function parseInputMode(raw: string | readonly string[] | undefined): InputMode {
  const value = typeof raw === "string" ? raw : raw?.[0];
  return value === "ja" || value === "chat" ? value : "analyze";
}
