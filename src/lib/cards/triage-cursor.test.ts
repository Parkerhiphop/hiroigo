import { expect, test } from "vitest";

import { cursorFilter, parseTriageCursor } from "./triage-cursor";

const id = "00000000-0000-4000-8000-000000000028";
const createdAt = "2026-12-28T12:34:56.123456+00:00";

test("paginates within a shared timestamp by ascending ID, preserving microseconds", () => {
  const cursor = parseTriageCursor({ id, createdAt });
  expect(cursor).toEqual({ id, createdAt });
  expect(cursorFilter(cursor!)).toBe(
    `created_at.lt."${createdAt}",and(created_at.eq."${createdAt}",id.gt.${id})`,
  );
});

test("rejects malformed cursors before interpolating PostgREST logic", () => {
  expect(parseTriageCursor({ id: "1),id.gt.0", createdAt })).toBeNull();
  expect(parseTriageCursor({ id, createdAt: createdAt + ",id.eq.1" })).toBeNull();
  expect(parseTriageCursor({ id, createdAt: "2026-19-29T12:34:56Z" })).toBeNull();
});
