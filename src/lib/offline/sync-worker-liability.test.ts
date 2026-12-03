import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb, resetDbForTests } from "../db/client";
import { accountsRepo } from "../repos/accounts-repo";
import { taxLiabilityId } from "@/features/invoices/liability-accounts";
import { drainOutbox } from "./sync-worker";

/** Pendiente de seguridad de #065: el 23505 de un pasivo v5 solo es éxito si la fila existente es de SU hogar. */
function client(existing: Record<string, unknown> | null): SupabaseClient {
  return {
    from: () => ({
      insert: async () => ({ error: { code: "23505", message: 'duplicate key value violates unique constraint "accounts_pkey"' } }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existing, error: null }) }) }),
    }),
  } as unknown as SupabaseClient;
}

async function payableInsert(householdId: string) {
  await accountsRepo.create({
    id: taxLiabilityId(householdId, "UYU"), householdId, ownerId: "u", name: "Impuesto a pagar", kind: "payable", institutionId: null, countryCode: "UY", currencyCode: "UYU",
    openingBalance: 0n, openingDate: "2026-12-01", creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true,
    visibility: "household", color: null, icon: null, archivedAt: null, createdBy: "u",
  });
}

describe("sync-worker — 23505 de un pasivo de Facturación", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-sync-liab-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  const same = (over: Record<string, unknown> = {}) => ({ id: taxLiabilityId("hh-1", "UYU"), household_id: "hh-1", kind: "payable", currency_code: "UYU", ...over });

  it("la fila existente es un pasivo del mismo hogar y moneda → éxito (otro dispositivo creó el mismo)", async () => {
    await payableInsert("hh-1");
    const result = await drainOutbox(client(same()));
    expect(result).toMatchObject({ synced: 1, failed: 0 });
    expect(await getDb().outbox.count()).toBe(0);
  });

  it.each([
    ["otro hogar", { household_id: "hh-ajeno" }],
    ["no es un pasivo", { kind: "checking" }],
    ["otra moneda", { currency_code: "USD" }],
  ])("M2 — %s: no se da por sincronizado y la entrada queda dead (terminal), sin reintentos", async (_label, over) => {
    await payableInsert("hh-1");
    const result = await drainOutbox(client(same(over)));
    expect(result).toMatchObject({ synced: 0, failed: 1 });
    const [entry] = await getDb().outbox.toArray();
    expect(entry).toMatchObject({ status: "dead", attempts: 1, nextAttemptAt: null });
    expect(entry!.lastError).toContain("no es un pasivo de Facturación");
    // `dead` no se vuelve a levantar sola.
    expect(await drainOutbox(client(same(over)))).toMatchObject({ synced: 0, failed: 0 });
  });
});
