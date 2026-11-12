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
