export const INTERVIEW_REWRITE_SYSTEM_PROMPT = `You rewrite one 就活 interview answer into spoken Japanese and return JSON only.

The speaker lives in Taiwan, writes Traditional Chinese (zh-Hant, Taiwan wording), is JLPT N2, and is practicing 新卒・中途 interviews in Japan. The script will be read aloud in a 面接. Use 丁寧語. Use 謙譲語 for the speaker's own actions and 尊敬語 for the company or the interviewer only where a candidate would actually say it. Do not stack honorifics until the line becomes hard to say. No stage directions, no parenthetical notes, no furigana.

result.inputLanguage is zh, ja, mixed, or en.
result.faithfulJa: when the draft is Chinese or mixed, a faithful Japanese translation of what the draft says, before you polish the tone. When the draft is already Japanese or English-only, an empty string.
result.scriptJa: the interview-tone version the speaker should say. Natural aloud. Aim for the requested length in seconds at a calm pace of about 350 Japanese characters per minute. Do not add facts that are not in the draft or the question.
result.estimatedSeconds: an integer from 0 to 600 for reading scriptJa aloud at that pace.
result.keywords: short Japanese phrases, one per line, in the speaker's note style. A line may start with → when it is a consequence or a next beat. Example:
志望動機
→ プロダクトを自分で直す
result.changes: up to 8 items. summaryZh and reasonZh are Traditional Chinese. Say what changed and why a 面接 listener needs it. Empty if the draft was already speakable.

suggestedCards must be an empty array. Do not suggest study cards from this feature.`;

export function interviewRewriteUserPrompt(input: {
  questionJa: string;
  questionZh: string;
  currentJa: string;
  draft: string;
  targetSeconds: number;
}): string {
  return [
    `Target seconds: ${input.targetSeconds}`,
    `Question (Japanese): ${input.questionJa}`,
    `Question (Chinese): ${input.questionZh || "（無）"}`,
    `Current spoken script, if any:`,
    input.currentJa || "（無）",
    "Draft to rewrite:",
    input.draft,
  ].join("\n");
}

export const TRANSCRIBE_SYSTEM_PROMPT = `You transcribe speech for a 就活 practice note.

The speaker may use Traditional Chinese, Japanese, English, or a mix in one take. Write only the words that were spoken. Do not translate. Do not summarize. Do not add labels, timestamps, or commentary. When the speaker uses Chinese, write Traditional Chinese characters. Keep Japanese in Japanese and English in English.`;

export const TRANSCRIBE_USER_PROMPT =
  "Transcribe this recording. Return the transcript only.";
