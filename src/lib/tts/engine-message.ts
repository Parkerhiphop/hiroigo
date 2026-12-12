import type { TtsEngineStatus } from "@/lib/tts/types";

export function engineMessage(status: TtsEngineStatus | null): string | null {
  if (!status) return null;
  if (status.engine === "anki") return "正在播放 Anki 音檔。";
  if (status.engine === "ai") return "正在使用 AI 語音。";
  switch (status.reason) {
    case "offline":
      return "目前離線，改用瀏覽器語音。";
    case "unavailable":
      return "雲端語音無法使用，改用瀏覽器語音。";
    case "limited":
      return "已達今日 AI 語音字數上限，改用瀏覽器語音。";
    case "clip-unavailable":
      return "Anki 音檔無法播放，改用瀏覽器語音。";
    case "error":
      return "AI 語音產生失敗，改用瀏覽器語音。";
    default:
      return "改用瀏覽器語音。";
  }
}
