import {
  readingCharCount,
  readingLengthGuide,
  READING_SOFT_CHAR_LIMIT,
} from "@/lib/read-aloud/session";

export function ReadingLengthGuide({ value }: { value: string }) {
  const count = readingCharCount(value);
  const guide = readingLengthGuide(count);
  const base = `${count} 字 · 一分半約 ${READING_SOFT_CHAR_LIMIT} 字`;
  return (
    <p className="text-xs text-muted-foreground">
      {[
        base,
        guide.warning ? (
          <span key="warning" className="text-destructive">
            {guide.warning}
          </span>
        ) : null,
      ]}
    </p>
  );
}
