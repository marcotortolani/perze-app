import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake mínimo del query builder de Supabase: registra cada UPDATE y devuelve
// lo que cada test declare en `mocks`.
const mocks = vi.hoisted(() => ({
  updates: [] as { table: string; values: Record<string, unknown>; id: unknown }[],
  error: null as Error | null,
  scheduleRows: [] as Record<string, unknown>[],
}));

vi.mock("../supabase/client", () => ({
  createClient: () => ({
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => ({
        eq: async (_col: string, id: unknown) => {
          mocks.updates.push({ table, values, id });
          return { error: mocks.error };
        },
      }),
      select: () => ({
        eq: () => ({
          order: async () => ({ data: mocks.scheduleRows, error: null }),
          is: () => ({ maybeSingle: async () => ({ data: DEBT_ROW, error: null }) }),
        }),
      }),
    }),
  }),
}));

const DEBT_ROW = {
  id: "d1", household_id: "h1", account_id: null, kind: "installment_plan", name: "Notebook", principal: "100000", currency_code: "USD",
  interest_rate: null, term_months: 4, start_date: "2026-12-01", counterpart: null, direction: "owe", origin_transaction_id: null,
  installment_count: 4, amortization_system: "none", created_by: "u1",
};

const { debtsRepo } = await import("./debts-repo");

describe("debtsRepo archive / restore", () => {
  beforeEach(() => {
    mocks.updates = [];
    mocks.error = null;
    mocks.scheduleRows = [];
  });

  it("archive marca deleted_at con una fecha", async () => {
    await debtsRepo.archive("d1");
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0]).toMatchObject({ table: "debts", id: "d1" });
    expect(typeof mocks.updates[0]!.values.deleted_at).toBe("string");
  });

  it("restore deja deleted_at en null", async () => {
    await debtsRepo.restore("d1");
    expect(mocks.updates[0]).toMatchObject({ table: "debts", id: "d1", values: { deleted_at: null } });
  });

  it("propaga el error de Supabase (la UI lo muestra, no se traga)", async () => {
    mocks.error = new Error("boom");
    await expect(debtsRepo.archive("d1")).rejects.toThrow("boom");
    await expect(debtsRepo.restore("d1")).rejects.toThrow("boom");
  });

  it("update rechaza cambiar el capital si hay cuotas pagas, sin escribir nada", async () => {
    mocks.scheduleRows = [{ id: "s1", debt_id: "d1", due_date: "2027-01-01", number: 1, principal_amount: "25000", interest_amount: "0", paid_at: "2026-12-02T00:00:00Z", transaction_id: null }];
    await expect(debtsRepo.update("d1", { principal: 200000n })).rejects.toThrow(/paid installments/);
    expect(mocks.updates).toHaveLength(0);
  });
});
