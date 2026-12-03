import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import { outbox } from "../offline/outbox";
import { budgetsRepo } from "./budgets-repo";
import { goalsRepo } from "./goals-repo";
import { payeesRepo } from "./payees-repo";
import { recurringRulesRepo } from "./recurring-rules-repo";
import { tagsRepo } from "./tags-repo";

/**
 * #050 — Deshacer al archivar: cada repo que archiva necesita su vuelta
 * (`archivedAt = null`, igual que `accountsRepo.unarchive`) por la misma
 * vía que ya usa (outbox de Dexie).
 */
describe("repos — unarchive / restore (#050)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-unarchive-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("goalsRepo.unarchive vuelve a listar la meta y encola el update", async () => {
    const goal = await goalsRepo.create({ householdId: "hh", name: "Viaje", icon: null, color: null, targetAmount: 100n, currencyCode: "UYU", targetDate: null, accountId: null, createdBy: "u" });
    await goalsRepo.archive(goal.id);
    expect(await goalsRepo.list("hh")).toHaveLength(0);
    await goalsRepo.unarchive(goal.id);
    expect(await goalsRepo.list("hh")).toHaveLength(1);
    const last = (await outbox.listAll()).at(-1);
    expect(last?.table).toBe("goals");
    expect(last?.op).toBe("update");
  });

  it("budgetsRepo.unarchive vuelve a listar el presupuesto", async () => {
    const budget = await budgetsRepo.create({
      householdId: "hh", categoryId: null, name: "Comida", amountLimit: 100n, currencyCode: "UYU", createdBy: "u",
      rolloverSurplus: false, rolloverDeficit: false, rolloverSince: null,
    });
    await budgetsRepo.archive(budget.id);
    expect(await budgetsRepo.list("hh")).toHaveLength(0);
    await budgetsRepo.unarchive(budget.id);
    expect(await budgetsRepo.list("hh")).toHaveLength(1);
  });

  it("recurringRulesRepo.unarchive vuelve a listar la regla", async () => {
    const rule = await recurringRulesRepo.create({
      householdId: "hh", name: "Alquiler", kind: "expense", categoryId: null, accountId: "a", fallbackAccountId: null,
      expectedAmount: 100n, currencyCode: "UYU", frequency: "monthly", anchorDate: "2026-01-01", dayOfMonth: 1,
      autoPost: true, endDate: null, createdBy: "u",
    });
    await recurringRulesRepo.archive(rule.id);
    expect(await recurringRulesRepo.list("hh")).toHaveLength(0);
    await recurringRulesRepo.unarchive(rule.id);
    expect(await recurringRulesRepo.list("hh")).toHaveLength(1);
  });

  it("tagsRepo.restore devuelve el tag borrado con su mismo id y encola un insert", async () => {
    const tag = await tagsRepo.create("hh", "viaje");
    await tagsRepo.remove(tag.id);
    expect(await tagsRepo.list("hh")).toHaveLength(0);
    await tagsRepo.restore(tag);
    const rows = await tagsRepo.list("hh");
    expect(rows.map((r) => r.id)).toEqual([tag.id]);
    const last = (await outbox.listAll()).at(-1);
    expect(last?.op).toBe("insert");
  });

  it("payeesRepo.restore devuelve el comercio borrado con su mismo id", async () => {
    const payee = await payeesRepo.create({ householdId: "hh", name: "Kiosco", defaultCategoryId: null, defaultAccountId: null, logoUrl: null, aliases: [] });
    await payeesRepo.remove(payee.id);
    expect(await payeesRepo.list("hh")).toHaveLength(0);
    await payeesRepo.restore(payee);
    expect((await payeesRepo.list("hh")).map((r) => r.id)).toEqual([payee.id]);
  });
});

const updateMock = vi.fn();
const eqMock = vi.fn();
vi.mock("../supabase/client", () => ({
  createClient: () => ({ from: () => ({ update: (patch: unknown) => { updateMock(patch); return { eq: (...args: unknown[]) => { eqMock(...args); return Promise.resolve({ error: null }); } }; } }) }),
}));

describe("portfoliosRepo.restore (#050)", () => {
  it("pone deleted_at en null por la misma vía directa de softDelete", async () => {
    const { portfoliosRepo } = await import("./portfolios-repo");
    await portfoliosRepo.restore("p-1");
    expect(updateMock).toHaveBeenCalledWith({ deleted_at: null });
    expect(eqMock).toHaveBeenCalledWith("id", "p-1");
  });
});
