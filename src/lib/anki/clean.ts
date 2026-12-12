import { normalizeReading } from "../cards/dedupe.ts";

const HTML_TAG = /<\/?[a-z][\w:-]*(?=\s|\/?>)(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
const IMAGE = /<img(?=\s|\/?>)/i;
const SOUND = /\[sound:([^\]\r\n]+)\]/gi;
const FURIGANA =
  /(?:[\p{Script=Han}々〆][々\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]*)\[([\p{Script=Hiragana}\p{Script=Katakana}ー・]+)\]/gu;
const ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  middot: "·",
  hellip: "…",
};

function htmlToText(value: string): string {
  return value
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(HTML_TAG, (tag) =>
      /^<(?:br|hr)\b|^<\/(?:div|p|li|tr|h[1-6])\b/i.test(tag) ? "\n" : "",
    )
    .replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (entity, name: string) => {
      if (!name.startsWith("#")) return ENTITIES[name.toLowerCase()] ?? entity;
      const hex = name[1].toLowerCase() === "x";
      const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : "�";
    });
}

export function soundReferences(value: string): string[] {
  return [...htmlToText(value).matchAll(SOUND)].map((match) => match[1]);
}

export function restoreReading(value: string): string {
  return htmlToText(value).replace(SOUND, "").normalize("NFKC").replace(FURIGANA, "$1");
}

function cleanText(value: string) {
  const readings: string[] = [];
  const sounds: string[] = [];
  const text = value
    .replace(SOUND, (_, name: string) => {
      sounds.push(name);
      return "";
    })
    .normalize("NFKC")
    .replace(FURIGANA, (annotation, reading: string) => {
      readings.push(normalizeReading(reading));
      return annotation.slice(0, annotation.lastIndexOf("["));
    })
    .trim();
  return { text, readings, sounds };
}

export function cleanReading(value: string): string {
  return normalizeReading(restoreReading(value));
}

export function inspectField(value: string) {
  const text = htmlToText(value).normalize("NFKC");
  const image = IMAGE.test(value);
  return {
    sound: soundReferences(value).length > 0,
    image,
    html: [...value.matchAll(HTML_TAG)].length > 0,
    furigana: [...text.matchAll(FURIGANA)].length > 0,
    cloze: value.includes("{{c1::"),
    empty: !text.trim() && !image,
  };
}

export function cleanField(value: string) {
  return cleanText(htmlToText(value));
}

export function cleanFieldLines(value: string) {
  return htmlToText(value).split(/\r?\n/).map(cleanText);
}
