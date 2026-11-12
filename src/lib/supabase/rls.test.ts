import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, test } from "vitest";

const migrationsDir = path.join(process.cwd(), "supabase/migrations");

function migrationSql(): string {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readFileSync(path.join(migrationsDir, name), "utf8"))
    .join("\n");
}

function publicTables(sql: string): string[] {
  return [...sql.matchAll(/create table(?: if not exists)?\s+public\.(\w+)/gi)].map(
    (match) => match[1]?.toLowerCase() ?? "",
  );
}

describe("row level security", () => {
  test("enables RLS on every public table", () => {
    const sql = migrationSql().toLowerCase();
    const tables = publicTables(sql).filter(Boolean);
    expect(tables).toContain("profiles");
    for (const table of tables) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
  });

  test("grants card tables to authenticated only and keys rows by user_id", () => {
    const sql = migrationSql().toLowerCase();
    for (const table of ["deck", "card", "card_context"]) {
      expect(sql).toContain(`create table public.${table}`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(
        `revoke all on table public.${table} from public, anon, authenticated`,
      );
      expect(sql).toContain(
        `grant select, insert, update, delete on table public.${table} to authenticated`,
      );
    }
    expect(sql).toContain("user_id = (select auth.uid())");
    expect(sql).toContain("unique (user_id, dedupe_key)");
    expect(sql).toContain("create table if not exists public.source");
    expect(sql).toContain("create table if not exists public.usage_event");
    for (const table of ["source", "usage_event"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(
        `revoke all on table public.${table} from public, anon, authenticated`,
      );
    }
    expect(sql).toContain(
      "grant select, insert, update, delete on table public.source to authenticated",
    );
    expect(sql).toContain(
      "grant select, insert on table public.usage_event to authenticated",
    );
    expect(sql).not.toContain(
      "grant update on table public.usage_event to authenticated",
    );
    expect(sql).not.toContain(
      "grant delete on table public.usage_event to authenticated",
    );
    expect(sql).toContain("card_source_same_user");
    expect(sql).toContain("card_context_source_same_user");
    expect(sql).toContain("drop policy if exists source_select_own on public.source");
    expect(sql).toContain("insert into public.deck (user_id, name, is_default)");
    expect(sql).not.toContain(
      "grant select, insert, update, delete on table public.card to anon",
    );
  });

  test("stores audio clips per user and widens usage_event checks after S2", () => {
    const sql = migrationSql().toLowerCase();
    expect(sql).toContain("create table public.audio_clip");
    expect(sql).toContain("unique (user_id, text_hash, voice, model)");
    expect(sql).toContain("alter table public.audio_clip enable row level security");
    expect(sql).toContain(
      "grant select, insert, update, delete on table public.audio_clip to authenticated",
    );
    expect(sql).toContain("constraint audio_clip_r2_key_owner");
    expect(sql).not.toContain(
      "grant select, insert, update, delete on table public.audio_clip to anon",
    );
    expect(sql).toContain("create table if not exists public.usage_event");
    expect(sql).toContain("kind in ('analyze', 'tts')");
    expect(sql).toContain("provider in ('gemini', 'fake', 'chirp3')");
    expect(sql).toContain("alter table public.usage_event enable row level security");
    expect(sql).toContain(
      "grant select, insert on table public.usage_event to authenticated",
    );
    const widen = readFileSync(
      path.join(migrationsDir, "20261109130100_usage_event_if_absent.sql"),
      "utf8",
    ).toLowerCase();
    expect(widen).not.toContain("create table");
    expect(widen).toContain("drop constraint if exists usage_event_kind_valid");
    expect(widen).toContain("drop constraint if exists usage_event_provider_valid");
  });

  test("keeps the interview bank and reading history on the signed-in user", () => {
    const sql = migrationSql().toLowerCase();
    for (const table of [
      "interview_question",
      "interview_answer_version",
      "reading_session",
    ]) {
      expect(sql).toContain(`create table public.${table}`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(
        `revoke all on table public.${table} from public, anon, authenticated`,
      );
      expect(sql).toContain(
        `grant select, insert, update, delete on table public.${table} to authenticated`,
      );
    }
    expect(sql).toContain(
      "interview_question_user_category_ja unique (user_id, category, text_ja)",
    );
    expect(sql).toContain("interview_answer_one_current");
    expect(sql).toContain("where is_current");
    expect(sql).toContain("constraint reading_session_char_count_matches");
    expect(sql).toContain("reading_session_user_text_hash_idx");
    expect(sql).toContain("constraint reading_session_text_hash_format");
    expect(sql).toContain("reading_session_set_text_hash");
    const passageHash = readFileSync(
      path.join(migrationsDir, "20261112120300_reading_session_text_hash.sql"),
      "utf8",
    ).toLowerCase();
    expect(passageHash).not.toContain("create table");
    expect(passageHash).toContain("row_number()");
    expect(passageHash).toContain("last_played_at desc, created_at desc, id desc");
    expect(passageHash).toContain(
      "grant select, insert, update, delete on table public.reading_session to authenticated",
    );
    const kinds = readFileSync(
      path.join(migrationsDir, "20261112120200_widen_ai_kinds.sql"),
      "utf8",
    ).toLowerCase();
    expect(kinds).not.toContain("create table");
    expect(kinds).toContain("drop constraint if exists source_kind_valid");
    expect(kinds).toContain("drop constraint if exists usage_event_kind_valid");
    expect(kinds).toContain("kind in ('analyze', 'interview')");
    expect(kinds).toContain(
      "kind in ('analyze', 'tts', 'interview_rewrite', 'transcribe')",
    );
  });

  test("keeps profile rows on the auth user and creates the signup trigger", () => {
    const sql = migrationSql().toLowerCase();
    expect(sql).toContain("id = (select auth.uid())");
    expect(sql).toContain("revoke all on table public.profiles from anon, authenticated");
    expect(sql).toContain("after insert on auth.users");
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = ''");
    expect(sql).not.toMatch(/create policy[\s\S]{0,200}\bto anon\b/);
  });
});
