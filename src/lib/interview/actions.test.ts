import { beforeEach, expect, test, vi } from "vitest";

import { createQuestion, updateQuestion } from "@/lib/interview/actions";

const db = vi.hoisted(() => ({
  insert: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/session", () => ({
  getUserId: vi.fn().mockResolvedValue("user-id"),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => ({
      select: () => ({ eq: db.eq }),
      insert: db.insert,
      update: db.update,
    }),
  })),
}));

beforeEach(() => {
  vi.clearAllMocks();
  db.insert.mockResolvedValue({ error: null });
  db.eq.mockResolvedValue({ count: 0, error: null });
  db.update.mockReturnValue({ eq: db.eq });
});

test.each(["", "   ", null])("create a question with category %j", async (category) => {
  const form = new FormData();
  if (category !== null) form.set("category", category);
  form.set("textJa", "強みを教えてください");

  expect(await createQuestion(null, form)).toMatchObject({ status: "ok" });
  expect(db.insert).toHaveBeenCalledWith(
    expect.objectContaining({ category: "未分類", text_ja: "強みを教えてください" }),
  );
  expect(db.eq).toHaveBeenCalledWith("category", "未分類");
});

test("clear the category on an existing question", async () => {
  const form = new FormData();
  form.set("id", "question-id");
  form.set("category", "   ");
  form.set("textJa", "強みを教えてください");

  expect(await updateQuestion(null, form)).toMatchObject({ status: "ok" });
  expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ category: "未分類" }));
});

test("still require a Japanese question", async () => {
  const form = new FormData();
  form.set("category", "");
  form.set("textJa", "   ");
  expect(await createQuestion(null, form)).toMatchObject({ status: "error" });
  expect(db.insert).not.toHaveBeenCalled();
});
