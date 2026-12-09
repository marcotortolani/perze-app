// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import { outbox } from "@/lib/offline/outbox";
import type { OutboxStatus } from "@/lib/db/schema";
import { useStuckSyncCount } from "./use-stuck-sync-count";

async function addEntry(table: string, entityId: string, status: OutboxStatus, payload: unknown = {}) {
  const id = await outbox.enqueue({ table, op: "update", entityId, payload, clientRev: 2 });
  await getDb().outbox.update(id, { status });
}

describe("useStuckSyncCount (#061)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-stuck-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("cuenta dead de cualquier tabla y conflict de tablas que no son transactions; excluye pending/failed/syncing", async () => {
    await addEntry("accounts", "a1", "dead");
    await addEntry("transactions", "t1", "dead");
    await addEntry("accounts", "a2", "conflict");
    await addEntry("transactions", "t2", "conflict"); // lo cuenta useConflicts
    await addEntry("accounts", "a3", "pending");
    await addEntry("accounts", "a4", "failed");
    await addEntry("accounts", "a5", "syncing");

    const { result } = renderHook(() => useStuckSyncCount("hh-1"));
    await waitFor(() => expect(result.current).toBe(3));
  });

  it("filtra por householdId del payload cuando viene; sin payload.householdId la cuenta igual", async () => {
    await addEntry("accounts", "a1", "dead", { householdId: "hh-1" });
    await addEntry("accounts", "a2", "dead", { householdId: "hh-otro" });
    await addEntry("accounts", "a3", "dead", {});

    const { result } = renderHook(() => useStuckSyncCount("hh-1"));
    await waitFor(() => expect(result.current).toBe(2));
  });

  it("es 0 sin entradas atascadas (el aviso queda oculto)", async () => {
    await addEntry("accounts", "a1", "pending");
    const { result } = renderHook(() => useStuckSyncCount("hh-1"));
    await waitFor(() => expect(result.current).toBe(0));
  });
});
