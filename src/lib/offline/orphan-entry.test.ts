import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { OutboxEntryRow } from "../db/schema";
import { isOrphanedEntry } from "./orphan-entry";

function entry(over: Partial<OutboxEntryRow>): OutboxEntryRow {
  return { table: "tags", op: "update", entityId: "tag-1", payload: {}, clientRev: 2, createdAt: "2026-01-01T00:00:00.000Z", status: "dead", attempts: 1, lastError: null, nextAttemptAt: null, ...over };
}

describe("isOrphanedEntry (#061)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-orphan-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("update terminal sin fila local: huérfana", async () => {
    expect(await isOrphanedEntry(entry({}))).toBe(true);
    expect(await isOrphanedEntry(entry({ status: "conflict" }))).toBe(true);
  });

  it("con fila local, insert, estado activo o tabla desconocida: no", async () => {
    await getDb().tags.add({ id: "tag-1", householdId: "hh-1", name: "x", color: null, clientRev: 1 });
    expect(await isOrphanedEntry(entry({}))).toBe(false);
    expect(await isOrphanedEntry(entry({ op: "insert", entityId: "tag-9" }))).toBe(false);
    expect(await isOrphanedEntry(entry({ status: "failed", entityId: "tag-9" }))).toBe(false);
    expect(await isOrphanedEntry(entry({ table: "algo_nuevo", entityId: "z" }))).toBe(false);
  });
});
