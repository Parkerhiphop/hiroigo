"use client";

import { Volume2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useJapaneseVoices, useTts } from "@/components/tts/tts-provider";

const CARD_RATES = [0.75, 1, 1.25] as const;

export { CARD_RATES };

export function SpeakButton({
  text,
  rate,
  voiceURI,
  label,
  synthesize,
  audioClipId,
}: {
  text: string;
  rate: number;
  voiceURI?: string;
  label?: string;
  synthesize?: boolean;
  audioClipId?: string | null;
}) {
  const tts = useTts();
  const { voices } = useJapaneseVoices();
  const spoken = text.trim();
  const voice = voiceURI || voices[0]?.voiceURI;

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-11"
      aria-label={label ?? (spoken ? `朗讀：${spoken}` : "朗讀")}
      disabled={!spoken}
      onClick={() =>
        tts.speak(spoken, {
          rate,
          lang: "ja-JP",
          voiceURI: voice,
          synthesize,
          audioClipId,
        })
      }
    >
      <Volume2 aria-hidden="true" />
    </Button>
  );
}

export function RegenerateButton({ text, rate }: { text: string; rate: number }) {
  const tts = useTts();
  const spoken = text.trim();
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11"
      disabled={!spoken}
      aria-label={spoken ? `重新生成：${spoken}` : "重新生成"}
      onClick={() => tts.speak(spoken, { rate, lang: "ja-JP", regenerate: true })}
    >
      重新生成
    </Button>
  );
}

export function RateControl({
  value,
  onChange,
  rates = CARD_RATES,
}: {
  value: number;
  onChange: (rate: number) => void;
  rates?: readonly number[];
}) {
  return (
    <div role="group" aria-label="語速" className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-muted-foreground">語速</span>
      {rates.map((rate) => (
        <Button
          key={rate}
          type="button"
          size="sm"
          variant={value === rate ? "default" : "outline"}
          aria-pressed={value === rate}
          onClick={() => onChange(rate)}
        >
          {formatRate(rate)}
        </Button>
      ))}
    </div>
  );
}

export function JapaneseVoiceNotice() {
  const { voices, ready } = useJapaneseVoices();
  if (!ready || voices.length > 0) return null;
  return (
    <p
      role="status"
      className="rounded-xl border border-dashed border-border bg-card px-4 py-3 text-sm leading-6 text-muted-foreground"
    >
      這台裝置沒有日文瀏覽器語音。AI 語音仍可播放；離線或雲端失敗時，才需要安裝日文語音。
    </p>
  );
}

export function JapaneseVoiceSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (voiceURI: string) => void;
}) {
  const { voices } = useJapaneseVoices();
  if (voices.length < 2) return null;
  const selected = voices.some((voice) => voice.voiceURI === value)
    ? value
    : voices[0]?.voiceURI;

  return (
    <label className="flex flex-col gap-2 text-sm font-medium">
      瀏覽器語音
      <select
        value={selected}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-lg border border-input bg-transparent px-2.5 text-base font-normal md:text-sm"
      >
        {voices.map((voice) => (
          <option key={voice.voiceURI} value={voice.voiceURI}>
            {voice.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function formatRate(rate: number): string {
  const label = Number.isInteger(rate) ? String(rate) : String(rate);
  return `${label}×`;
}
