import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb, resetDbForTests } from "../db/client";
import { outbox } from "./outbox";
import { drainOutbox } from "./sync-worker";

/**
 * #061 — clasificación de errores del push: lo que reintentar no arregla pasa a `dead` en el primer
 * intento (con paso y código), y un movimiento cuya cuenta todavía sube espera sin gastar intentos.
 */
interface FakeOptions {
  updateError?: { code: string; message: string };
  /** El UPDATE afecta 0 filas y el SELECT de existencia no ve nada (RLS). */
  emptyUpdate?: boolean;
  insertError?: { code: string; message: string };
}

function fakeSupabase(opts: FakeOptions = {}) {
  const from = () => ({
    insert: async () => ({ error: opts.insertError ?? null }),
    update: () => ({
      eq: () => {
        const result = opts.updateError ? { data: null, error: opts.updateError } : { data: opts.emptyUpdate ? [] : [{ id: "x" }], error: null };
        return { select: async () => result, then: (resolve: (v: unknown) => void) => resolve(result) };
      },
    }),
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
  });
  return { from } as unknown as SupabaseClient;
}

const FK_ACCOUNT = { code: "23503", message: 'insert or update on table "transactions" violates foreign key constraint "transactions_account_id_fkey"' };
const txPayload = { id: "tx-1", householdId: "hh-1", accountId: "acc-1", counterAccountId: null, amount: -100n, currencyCode: "UYU" };

async function onlyEntry() {
  const all = await outbox.listAll();
  expect(all).toHaveLength(1);
  return all[0]!;
}

describe("drainOutbox — errores terminales (#061)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-sync-terminal-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("update vacío + insert 23505: dead en el primer intento, con paso y código", async () => {
    await outbox.enqueue({ table: "tags", op: "update", entityId: "tag-1", payload: { id: "tag-1", householdId: "hh-1", name: "x", color: null }, clientRev: 2 });
    await drainOutbox(fakeSupabase({ emptyUpdate: true, insertError: { code: "23505", message: "duplicate key value" } }));
    const entry = await onlyEntry();
    expect(entry.status).toBe("dead");
    expect(entry.attempts).toBe(1);
    expect(entry.lastError).toContain("23505");
    expect(entry.lastError).toContain("insert tras update vacío");
  });

  it("update vacío + insert 42501: dead en el primer intento", async () => {
    await outbox.enqueue({ table: "tags", op: "update", entityId: "tag-1", payload: { id: "tag-1", householdId: "hh-1", name: "x", color: null }, clientRev: 2 });
    await drainOutbox(fakeSupabase({ emptyUpdate: true, insertError: { code: "42501", message: "new row violates row-level security policy" } }));
    const entry = await onlyEntry();
    expect(entry.status).toBe("dead");
    expect(entry.lastError).toContain("42501");
  });

  it("UPDATE rechazado con 42501: dead en el primer intento", async () => {
    await outbox.enqueue({ table: "tags", op: "update", entityId: "tag-1", payload: { id: "tag-1", householdId: "hh-1", name: "x", color: null }, clientRev: 2 });
    await drainOutbox(fakeSupabase({ updateError: { code: "42501", message: "new row violates row-level security policy" } }));
    const entry = await onlyEntry();
    expect(entry.status).toBe("dead");
    expect(entry.attempts).toBe(1);
    expect(entry.lastError).toContain("fuera de tu alcance");
    expect(entry.lastError).toContain("42501");
  });

  it("un error transitorio (sin código terminal) sigue reintentando con el código en el mensaje", async () => {
    await outbox.enqueue({ table: "tags", op: "update", entityId: "tag-1", payload: { id: "tag-1", householdId: "hh-1", name: "x", color: null }, clientRev: 2 });
    await drainOutbox(fakeSupabase({ updateError: { code: "08006", message: "connection failure" } }));
    const entry = await onlyEntry();
    expect(entry.status).toBe("failed");
    expect(entry.lastError).toBe("[08006] connection failure");
  });

  it("insert de transactions con 23503 y el insert de su cuenta activo: espera sin gastar intentos", async () => {
    await outbox.enqueue({ table: "accounts", op: "insert", entityId: "acc-1", payload: {}, clientRev: 1 });
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: txPayload, clientRev: 1 });
    // Solo el insert de la transacción falla con la FK; la cuenta (otra tabla) no se toca en este doble.
    const client = fakeSupabase({ insertError: FK_ACCOUNT });
    await drainOutbox(client);
    const tx = (await outbox.listAll()).find((e) => e.table === "transactions")!;
    expect(tx.status).toBe("failed");
    expect(tx.attempts).toBe(0);
    expect(tx.nextAttemptAt).not.toBeNull();
    expect(tx.lastError).toContain("todavía no subió");
  });

  it("insert de transactions con 23503 sin la cuenta en la cola: dead con mensaje claro", async () => {
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: txPayload, clientRev: 1 });
    await drainOutbox(fakeSupabase({ insertError: FK_ACCOUNT }));
    const entry = await onlyEntry();
    expect(entry.status).toBe("dead");
    expect(entry.lastError).toContain("no existe en el servidor");
    expect(entry.lastError).toContain("23503");
  });

  it("23503 de transactions_counter_account_id_fkey usa la cuenta contraparte", async () => {
    await outbox.enqueue({ table: "accounts", op: "insert", entityId: "acc-2", payload: {}, clientRev: 1 });
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: { ...txPayload, counterAccountId: "acc-2" }, clientRev: 1 });
    await drainOutbox(fakeSupabase({ insertError: { code: "23503", message: 'violates foreign key constraint "transactions_counter_account_id_fkey"' } }));
    const tx = (await outbox.listAll()).find((e) => e.table === "transactions")!;
    expect(tx.status).toBe("failed");
    expect(tx.attempts).toBe(0);
    expect(tx.lastError).toContain("acc-2");
  });

  it("una FK con 'account' en el nombre pero que no es la de la cuenta NO se clasifica como cuenta faltante", async () => {
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: txPayload, clientRev: 1 });
    await drainOutbox(fakeSupabase({ insertError: { code: "23503", message: 'violates foreign key constraint "transactions_other_account_ref_fkey"' } }));
    const entry = await onlyEntry();
    expect(entry.status).toBe("failed");
    expect(entry.attempts).toBe(1);
  });

  it("un 23503 de otra FK (no la cuenta) sigue el reintento normal", async () => {
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: txPayload, clientRev: 1 });
    await drainOutbox(fakeSupabase({ insertError: { code: "23503", message: 'violates foreign key constraint "transactions_category_id_fkey"' } }));
    const entry = await onlyEntry();
    expect(entry.status).toBe("failed");
    expect(entry.attempts).toBe(1);
  });
});
