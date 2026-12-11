import { describe, expect, it } from "vitest";
import { cleanField, cleanReading, inspectField } from "./clean.ts";

describe("Anki field cleaning", () => {
  it("keeps line breaks and base text, collecting readings and sound references", () => {
    expect(
      cleanField("<div>漢字[カンジ] &amp; Ａ</div><div>犬［ｲﾇ］[sound:voice.mp3]</div>"),
    ).toEqual({
      text: "漢字 & A\n犬",
      readings: ["かんじ", "いぬ"],
      sounds: ["voice.mp3"],
    });
  });

  it("decodes numeric entities and normalizes fullwidth and halfwidth readings", () => {
    expect(cleanReading("　&#x30AB;ﾀｶﾅ&nbsp;")).toBe("かたかな");
    expect(cleanReading("取[ト]り戻[モド]す")).toBe("とりもどす");
  });

  it("keeps non-furigana bracketed annotations", () => {
    expect(cleanField("word[formal] 漢字[名詞]").text).toBe("word[formal] 漢字[名詞]");
  });

  it("counts raw field features independently and treats blank markup as empty", () => {
    expect(inspectField('<img src="a.png">{{c1::漢字[かんじ]}}[sound:a.mp3]')).toEqual({
      sound: true,
      image: true,
      html: true,
      furigana: true,
      cloze: true,
      empty: false,
    });
    expect(inspectField("<div>&nbsp;<br></div>").empty).toBe(true);
    expect(inspectField("[sound:a.mp3]").empty).toBe(false);
  });
});
