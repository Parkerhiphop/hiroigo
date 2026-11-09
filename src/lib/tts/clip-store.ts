import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { DuplicateClipError } from "@/lib/tts/clip-error";
import { studyDayStart } from "@/lib/tts/limits";
import { audioCharCount } from "@/lib/tts/normalize";
import type { ClipRecord, ClipStore, UsageEvent } from "@/lib/tts/resolve-clip";
import type { Database } from "@/lib/supabase/database.types";

type AppClient = SupabaseClient<Database>;
type ClipRow = Pick<
  Database["public"]["Tables"]["audio_clip"]["Row"],
  | "id"
  | "user_id"
  | "text"
  | "text_hash"
  | "provider"
  | "model"
  | "voice"
  | "r2_key"
  | "duration_ms"
  | "bytes"
>;

export function createSupabaseClipStore(supabase: AppClient): ClipStore {
  return {
    async find(input) {
      const { data, error } = await supabase
        .from("audio_clip")
        .select(
          "id, user_id, text, text_hash, provider, model, voice, r2_key, duration_ms, bytes",
        )
        .eq("user_id", input.userId)
        .eq("text_hash", input.textHash)
        .eq("voice", input.voice)
        .eq("model", input.model)
        .maybeSingle();
      if (error) throw new Error(error.code || "audio_clip read failed");
      return data ? toRecord(data) : null;
    },
    async insert(clip) {
      const { data, error } = await supabase
        .from("audio_clip")
        .insert({
          user_id: clip.userId,
          text: clip.text,
          text_hash: clip.textHash,
          provider: clip.provider,
          model: clip.model,
          voice: clip.voice,
          r2_key: clip.r2Key,
          duration_ms: clip.durationMs,
          bytes: clip.bytes,
        })
        .select(
          "id, user_id, text, text_hash, provider, model, voice, r2_key, duration_ms, bytes",
        )
        .single();
      if (error) {
        if (error.code === "23505") throw new DuplicateClipError();
        throw new Error(error.code || "audio_clip insert failed");
      }
      return toRecord(data);
    },
    async update(clip) {
      const { data, error } = await supabase
        .from("audio_clip")
        .update({
          text: clip.text,
          text_hash: clip.textHash,
          provider: clip.provider,
          model: clip.model,
          voice: clip.voice,
          r2_key: clip.r2Key,
          duration_ms: clip.durationMs,
          bytes: clip.bytes,
          created_at: new Date().toISOString(),
        })
        .eq("id", clip.id)
        .eq("user_id", clip.userId)
        .select(
          "id, user_id, text, text_hash, provider, model, voice, r2_key, duration_ms, bytes",
        )
        .single();
      if (error) throw new Error(error.code || "audio_clip update failed");
      return toRecord(data);
    },
    async listHashes(input) {
      if (input.hashes.length === 0) return [];
      const { data, error } = await supabase
        .from("audio_clip")
        .select("text_hash")
        .eq("user_id", input.userId)
        .eq("voice", input.voice)
        .eq("model", input.model)
        .in("text_hash", input.hashes);
      if (error) throw new Error(error.code || "audio_clip list failed");
      return data.map((row) => row.text_hash);
    },
    async charsUsedToday(userId) {
      const start = studyDayStart();
      const usage = await supabase
        .from("usage_event")
        .select("input_tokens")
        .eq("user_id", userId)
        .eq("kind", "tts")
        .gte("created_at", start);
      if (!usage.error && usage.data) {
        return usage.data.reduce((sum, row) => sum + (row.input_tokens ?? 0), 0);
      }
      // TODO: S2 may own usage_event. If its columns differ, count stored clips instead.
      console.error("usage_event read failed", usage.error?.code ?? "unknown");
      const clips = await supabase
        .from("audio_clip")
        .select("text")
        .eq("user_id", userId)
        .gte("created_at", start);
      if (clips.error || !clips.data) return null;
      return clips.data.reduce((sum, row) => sum + audioCharCount(row.text), 0);
    },
    async logUsage(event) {
      const { error } = await supabase.from("usage_event").insert({
        user_id: event.userId,
        kind: event.kind,
        provider: event.provider,
        model: event.model,
        input_tokens: event.inputTokens,
        output_tokens: event.outputTokens ?? 0,
        est_cost: event.estCost,
      });
      if (error) {
        // TODO: S2 may own usage_event. Generation still succeeds when this insert does not.
        console.error("usage_event insert failed", error.code);
      }
    },
  };
}

function toRecord(row: ClipRow): ClipRecord {
  return {
    id: row.id,
    userId: row.user_id,
    text: row.text,
    textHash: row.text_hash,
    provider: row.provider,
    model: row.model,
    voice: row.voice,
    r2Key: row.r2_key,
    durationMs: row.duration_ms,
    bytes: row.bytes,
  };
}

export type { UsageEvent };
