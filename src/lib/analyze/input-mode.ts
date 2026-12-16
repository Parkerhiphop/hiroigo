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

export const MAX_TRANSLATE_INPUT = 500;

export function looksLikeChinese(text: string): boolean {
  return (
    !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text.normalize("NFKC")) &&
    /[你她們嗎呢吧這麼什怎說很沒跟讓對會]/u.test(text)
  );
}
