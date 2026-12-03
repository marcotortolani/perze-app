import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import {
  LiabilityAccountOwnershipError,
  PERZE_UUID_NAMESPACE,
  assertLiabilityRowSameHousehold,
  ensureLiabilityAccount,
  partnerLiabilityId,
  taxLiabilityId,
} from "./liability-accounts";

const HH = "hh-1";
const params = (id: string) => ({ id, householdId: HH, ownerId: "user-1", name: "Impuesto a pagar", currencyCode: "UYU", countryCode: "UY" });

describe("liability-accounts — ids v5", () => {
  it("son deterministas y distintos por hogar, socio y moneda", () => {
    expect(taxLiabilityId(HH, "UYU")).toBe(taxLiabilityId(HH, "UYU"));
    expect(taxLiabilityId(HH, "UYU")).not.toBe(taxLiabilityId(HH, "USD"));
    expect(taxLiabilityId(HH, "UYU")).not.toBe(taxLiabilityId("hh-2", "UYU"));
    expect(partnerLiabilityId("p-1", "UYU")).not.toBe(partnerLiabilityId("p-2", "UYU"));
    expect(partnerLiabilityId("p-1", "UYU")).not.toBe(taxLiabilityId("p-1", "UYU"));
    // UUID v5: la versión va en el primer dígito del tercer grupo.
    expect(taxLiabilityId(HH, "UYU")[14]).toBe("5");
    expect(PERZE_UUID_NAMESPACE).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("valores fijos: cambiar el namespace o la receta rompería la convergencia entre dispositivos", () => {
    expect(taxLiabilityId("hh-1", "UYU")).toBe("e996c084-a15c-5d2a-992d-8956b94a8aa9");
    expect(partnerLiabilityId("p-1", "UYU")).toBe("0fb30388-666d-524f-8228-f4f2552c49c1");
  });
});

describe("ensureLiabilityAccount — C07", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-liab-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  const run = (id: string) => {
    const db = getDb();
    return db.transaction("rw", db.accounts, db.outbox, () => ensureLiabilityAccount(params(id)));
  };

  it("no existe → la crea (payable, compartida, en net worth, con el id v5)", async () => {
    const id = taxLiabilityId(HH, "UYU");
    const { account, action } = await run(id);
    expect(action).toBe("created");
    expect(account).toMatchObject({ id, kind: "payable", visibility: "household", includeInNetWorth: true, currencyCode: "UYU", openingBalance: 0n, archivedAt: null, deletedAt: null });
    expect((await getDb().outbox.toArray()).map((e) => `${e.table}:${e.op}`)).toEqual(["accounts:insert"]);
  });

  it("existe vivo → no escribe nada", async () => {
    const id = taxLiabilityId(HH, "UYU");
    await run(id);
    await getDb().outbox.clear();
    expect((await run(id)).action).toBe("existing");
    expect(await getDb().outbox.count()).toBe(0);
  });

  it("archivada → la desarchiva, con su entrada de outbox", async () => {
    const id = taxLiabilityId(HH, "UYU");
    await run(id);
    await accountsRepo.archive(id);
    await getDb().outbox.clear();
    const { action, account } = await run(id);
    expect(action).toBe("unarchived");
    expect(account.archivedAt).toBeNull();
    expect((await getDb().outbox.toArray()).map((e) => `${e.table}:${e.op}`)).toEqual(["accounts:update"]);
  });

  it("soft-borrada → la restaura (y la desarchiva si también lo estaba), sin abortar", async () => {
    const id = taxLiabilityId(HH, "UYU");
    await run(id);
    await getDb().accounts.update(id, { deletedAt: "2026-12-01T00:00:00.000Z", archivedAt: "2026-12-01T00:00:00.000Z" });
    await getDb().outbox.clear();
    const { action, account } = await run(id);
    expect(action).toBe("restored");
    expect(account.deletedAt).toBeNull();
    expect(account.archivedAt).toBeNull();
    // restore (deletedAt = null) y unarchive: las dos pasan por `accountsRepo`, cada una con su entrada.
    expect((await getDb().outbox.toArray()).map((e) => `${e.table}:${e.op}`)).toEqual(["accounts:update", "accounts:update"]);
  });

  it("el id apunta a una fila de otro hogar o que no es un pasivo → error", async () => {
    const id = taxLiabilityId(HH, "UYU");
    await accountsRepo.create({
      id, householdId: "otro", ownerId: "x", name: "Ajena", kind: "payable", institutionId: null, countryCode: null, currencyCode: "UYU", openingBalance: 0n, openingDate: null,
      creditLimit: null, statementDay: null, dueDay: null, interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null, archivedAt: null, createdBy: "x",
    });
    await expect(run(id)).rejects.toBeInstanceOf(LiabilityAccountOwnershipError);
  });
});

describe("assertLiabilityRowSameHousehold — pendiente de seguridad de #065", () => {
  const expected = { householdId: HH, currencyCode: "UYU" };
  const ok = { household_id: HH, kind: "payable", currency_code: "UYU" };

  it("la fila existente tiene que ser un pasivo del mismo hogar y la misma moneda", () => {
    expect(() => assertLiabilityRowSameHousehold(ok, expected, "a")).not.toThrow();
    expect(() => assertLiabilityRowSameHousehold({ ...ok, household_id: "otro" }, expected, "a")).toThrow(LiabilityAccountOwnershipError);
    expect(() => assertLiabilityRowSameHousehold({ ...ok, kind: "checking" }, expected, "a")).toThrow(LiabilityAccountOwnershipError);
    expect(() => assertLiabilityRowSameHousehold({ ...ok, currency_code: "USD" }, expected, "a")).toThrow(LiabilityAccountOwnershipError);
    expect(() => assertLiabilityRowSameHousehold({}, expected, "a")).toThrow(LiabilityAccountOwnershipError);
    expect(() => assertLiabilityRowSameHousehold(null, expected, "a")).toThrow(LiabilityAccountOwnershipError);
  });
});
