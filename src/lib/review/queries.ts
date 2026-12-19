import "server-only";

import { quotePostgrestValue } from "@/lib/cards/search";
import { LOOKED_LABEL, type ReviewFocus } from "@/lib/review/focus";
import { savedLookupMatcher } from "@/lib/lookup/saved";
import { isCardType } from "@/lib/cards/types";
import { templateFor } from "@/lib/review/faces";
import {
  buildReviewPayload,
  emptyPayload,
  introducedToday,
  summarizeLogs,
  tomorrowRange,
} from "@/lib/review/payload";
import { isDueToday, remainingNewCards } from "@/lib/review/queue";
import type { ReviewPayload, ReviewSummary } from "@/lib/review/schema";
import { selectAll } from "@/lib/supabase/select-all";
import { createClient } from "@/lib/supabase/server";
import { formatAppDayLabel, studyDayStart } from "@/lib/time";

export async function loadReviewOverview(now = new Date()) {
  const supabase = await createClient();
  const [deck, cards, states, logs] = await Promise.all([
    supabase.from("deck").select("new_per_day").eq("is_default", true).maybeSingle(),
    selectAll(supabase.from("card").select("id, type"), [{ column: "id" }]),
    selectAll(supabase.from("review_state").select("card_id, template, state, due"), [
      { column: "id" },
    ]),
    selectAll(
      supabase
        .from("review_log")
        .select("state_before, reviewed_at")
        .eq("state_before", 0)
        .gte("reviewed_at", studyDayStart(now))
        // Quick-sort ratings do not use the daily new-card quota or count as reviews.
        .neq("source", "triage"),
      [{ column: "id" }],
    ),
  ]);
  if (deck.error || cards.error || states.error || logs.error) return null;
  const stateByCard = new Map(
    states.data.map((state) => [`${state.card_id}:${state.template}`, state]),
  );
  let dueCount = 0;
  let available = 0;
  for (const card of cards.data) {
    if (!isCardType(card.type)) continue;
    const state = stateByCard.get(`${card.id}:${templateFor(card.type)}`);
    if (!state) available += 1;
    else if (isDueToday(state, now)) dueCount += 1;
  }
  const introduced = introducedToday(logs.data, now);
  return {
    dueCount,
    newCount: remainingNewCards(available, deck.data?.new_per_day ?? 10, introduced),
  };
}

export type { ReviewFocus } from "@/lib/review/focus";

export async function loadReview(
  now = new Date(),
  focus: ReviewFocus | null = null,
): Promise<ReviewPayload> {
  const supabase = await createClient();
  const dayLabel = formatAppDayLabel(now);
  const empty = emptyPayload(dayLabel);

  let cardQuery = supabase
    .from("card")
    .select(
      "id, type, lemma, reading, pattern, text, meaning_zh, notes, created_at, source_id, audio_clip_id, dedupe_key",
    );
  if (focus && "tag" in focus) {
    cardQuery = cardQuery.filter("tags", "cs", `{${quotePostgrestValue(focus.tag)}}`);
  } else if (focus && "level" in focus) {
    cardQuery = cardQuery.eq("jlpt_level", focus.level);
  }

  const [deck, cards, contexts, states, lookups, logs] = await Promise.all([
    supabase.from("deck").select("new_per_day").eq("is_default", true).maybeSingle(),
    selectAll(cardQuery, [{ column: "created_at" }, { column: "id" }]),
    selectAll(
      supabase
        .from("card_context")
        .select("card_id, snippet, translation, created_at, audio_clip_id"),
      [{ column: "created_at" }, { column: "id" }],
    ),
    selectAll(
      supabase
        .from("review_state")
        .select(
          "card_id, template, state, due, stability, difficulty, elapsed_days, scheduled_days, reps, lapses, learning_steps, last_review",
        ),
      [{ column: "id" }],
    ),
    selectAll(
      supabase
        .from("word_lookup")
        .select("card_id, kind, lemma_key, reading_key, lookup_count, last_looked_up_at"),
      [{ column: "id" }],
    ),
    selectAll(
      supabase
        .from("review_log")
        .select("card_id, rating, state_before, reviewed_at, duration_ms")
        .gte("reviewed_at", studyDayStart(now))
        // Quick-sort ratings do not use the daily new-card quota or count as reviews.
        .neq("source", "triage"),
      [{ column: "id" }],
    ),
  ]);
  if (
    deck.error ||
    cards.error ||
    contexts.error ||
    states.error ||
    lookups.error ||
    logs.error
  ) {
    return { ...empty, error: "複習沒有載入成功。" };
  }

  const match = savedLookupMatcher(cards.data);
  const lookedIds = new Set(lookups.data.flatMap(match));
  const looked = focus !== null && "looked" in focus;
  const lookedCards = cards.data.filter((card) => lookedIds.has(card.id));
  const payload = buildReviewPayload({
    now,
    newPerDay: deck.data?.new_per_day ?? 10,
    cards: looked ? lookedCards : cards.data,
    contexts: contexts.data ?? [],
    states: states.data ?? [],
    lookups: lookups.data ?? [],
    logs: logs.data ?? [],
    focusLabel: focus
      ? "tag" in focus
        ? focus.tag
        : "level" in focus
          ? `N${focus.level}`
          : LOOKED_LABEL
      : null,
  });
  if (looked && payload.focus) payload.focus.looked = true;
  if (!focus) {
    const stateByCard = new Map(
      states.data.map((state) => [`${state.card_id}:${state.template}`, state]),
    );
    payload.lookedSummary = {
      cardCount: lookedCards.length,
      dueCount: lookedCards.filter((card) => {
        const state = stateByCard.get(`${card.id}:${templateFor(card.type)}`);
        return state && isDueToday(state, now);
      }).length,
    };
  }
  return payload;
}

export async function loadReviewSummary(now = new Date()): Promise<ReviewSummary | null> {
  const supabase = await createClient();
  const { start, end } = tomorrowRange(now);
  const [logs, tomorrow] = await Promise.all([
    selectAll(
      supabase
        .from("review_log")
        .select("rating, duration_ms, reviewed_at")
        .gte("reviewed_at", studyDayStart(now))
        // Quick-sort ratings do not use the daily new-card quota or count as reviews.
        .neq("source", "triage"),
      [{ column: "id" }],
    ),
    supabase
      .from("review_state")
      .select("id", { count: "exact", head: true })
      .gte("due", start.toISOString())
      .lt("due", end.toISOString()),
  ]);
  if (logs.error || tomorrow.error || tomorrow.count === null) return null;
  return summarizeLogs(logs.data, tomorrow.count);
}
