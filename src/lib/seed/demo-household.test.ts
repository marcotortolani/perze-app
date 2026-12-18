import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import { accountsRepo } from "../repos/accounts-repo";
import { transactionsRepo } from "../repos/transactions-repo";
import { outbox } from "../offline/outbox";
import { categoriesRepo } from "../repos/categories-repo";
import { rankRecentCategoriesByUsage } from "../analytics/category-usage";
import { seedDemoHousehold } from "./demo-household";

describe("seedDemoHousehold", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-seed-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("crea un household completo sin errores", async () => {
    const { householdId } = await seedDemoHousehold();
    expect(householdId).toBeTruthy();

    const accounts = await accountsRepo.list(householdId);
    expect(accounts.length).toBe(5);

    const transactions = await transactionsRepo.list(householdId);
    // 34 gastos + sueldo + gasto USD + gasto ARS + transferencia (el borrador no está en `list`)
    expect(transactions.length).toBe(38);
  });

  it("incluye un borrador por revisar que no mueve saldos (#087)", async () => {
    const { householdId } = await seedDemoHousehold();
    const drafts = await transactionsRepo.listDrafts(householdId);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.status).toBe("draft");
    expect(drafts[0]!.source).toBe("shortcut");
  });

  it("todas las cuentas tienen saldo consistente (ninguna quedó en NaN/undefined)", async () => {
    const { householdId } = await seedDemoHousehold();
    const accounts = await accountsRepo.list(householdId);
    for (const account of accounts) {
      expect(typeof account.currentBalance).toBe("bigint");
    }
  });

  // #132 — `e2e/expense-2-taps.spec.ts` toca el chip "Supermercado" en la
  // captura: tiene que estar siempre entre las 5 frecuentes del demo, no por
  // azar. Se siembra varias veces porque el resto del reparto es aleatorio.
  it("Supermercado siempre está entre las categorías frecuentes de gasto (#132)", async () => {
    for (let run = 0; run < 5; run++) {
      const { householdId } = await seedDemoHousehold();
      const categories = await categoriesRepo.list(householdId);
      const transactions = await transactionsRepo.list(householdId);
      const frequent = rankRecentCategoriesByUsage(categories, transactions, { kind: "expense", limit: 5, now: new Date() });
      expect(frequent.map((c) => c.name)).toContain("Supermercado");
    }
  });

  it("incluye al menos un movimiento needs_fx", async () => {
    const { householdId } = await seedDemoHousehold();
    const pending = await transactionsRepo.listNeedingFx(householdId);
    expect(pending.length).toBeGreaterThanOrEqual(1);
  });

  it("no encola nada en el outbox (B15 — el demo es 100% local y no sincroniza jamás)", async () => {
    await seedDemoHousehold();
    expect(await outbox.count()).toBe(0);
    expect(await outbox.listAll()).toHaveLength(0);
  });
});
