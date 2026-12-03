import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import { outbox } from "./outbox";

const drainOutbox = vi.fn();
const isLocalDemoData = vi.fn(() => false);

vi.mock("./sync-worker", () => ({ drainOutbox: (...args: unknown[]) => drainOutbox(...args) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
// #052 — la guarda usa la señal FUERTE (base de demo confirmada), no la cookie sola.
vi.mock("@/lib/demo/demo-session", () => ({ isLocalDemoData: () => isLocalDemoData() }));

import { ensureTransactionOnServer } from "./ensure-on-server";

/** Outbox fake: el drenaje "sube" las entradas pendientes (las borra), como lo haría `markSynced`. */
function drainSucceeds() {
  drainOutbox.mockImplementation(async () => {
    for (const entry of await outbox.listPending()) await outbox.markSynced(entry.id!);
    return { synced: 1, failed: 0, conflicts: 0 };
  });
}

describe("ensureTransactionOnServer", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-ensure-${crypto.randomUUID()}`);
    drainOutbox.mockReset();
    isLocalDemoData.mockReturnValue(false);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("sin entrada pendiente devuelve true y no drena nada", async () => {
    expect(await ensureTransactionOnServer("tx-1")).toBe(true);
    expect(drainOutbox).not.toHaveBeenCalled();
  });

  it("con el INSERT en el outbox drena y devuelve true cuando quedó confirmado", async () => {
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: {}, clientRev: 1 });
    drainSucceeds();

    expect(await ensureTransactionOnServer("tx-1")).toBe(true);
    expect(drainOutbox).toHaveBeenCalledTimes(1);
  });

  it("si el drenaje no confirma la entrada (falló, backoff) devuelve false", async () => {
    const id = await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: {}, clientRev: 1 });
    drainOutbox.mockImplementation(async () => {
      await outbox.markFailed(id, "network error");
      return { synced: 0, failed: 1, conflicts: 0 };
    });

    expect(await ensureTransactionOnServer("tx-1")).toBe(false);
  });

  it("si el drenaje tira (sin red) devuelve false y no propaga el error", async () => {
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: {}, clientRev: 1 });
    drainOutbox.mockRejectedValue(new Error("Failed to fetch"));

    expect(await ensureTransactionOnServer("tx-1")).toBe(false);
  });

  it("una entrada de OTRA transacción no cuenta", async () => {
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-2", payload: {}, clientRev: 1 });

    expect(await ensureTransactionOnServer("tx-1")).toBe(true);
    expect(drainOutbox).not.toHaveBeenCalled();
  });

  it("un UPDATE pendiente no bloquea: el INSERT ya subió y la FK se satisface", async () => {
    await outbox.enqueue({ table: "transactions", op: "update", entityId: "tx-1", payload: {}, clientRev: 2 });

    expect(await ensureTransactionOnServer("tx-1")).toBe(true);
    expect(drainOutbox).not.toHaveBeenCalled();
  });

  it("en modo demo devuelve false sin tocar el outbox ni la red", async () => {
    isLocalDemoData.mockReturnValue(true);
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: {}, clientRev: 1 });

    expect(await ensureTransactionOnServer("tx-1")).toBe(false);
    expect(drainOutbox).not.toHaveBeenCalled();
  });
});
