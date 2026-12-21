import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { payeesRepo } from "@/lib/repos/payees-repo";
import { seedManualOverride } from "@/lib/fx/__fixtures__/seed-manual-override";
import { invertRate, rateFromInteger } from "@/lib/fx/rate";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { computeExpenseDebitAmount,
  computeTransferDebitAmount, hasNonZeroAmount, saveDraftAsTransaction, saveDraftWithDetails } from "./save-transaction";

describe("hasNonZeroAmount — elegir categoría antes de tipear el monto no debería poder guardar en $0", () => {
  it("expresión vacía no es un monto válido", () => {
    expect(hasNonZeroAmount("", "UYU")).toBe(false);
  });

  it("'0' explícito tampoco lo es", () => {
    expect(hasNonZeroAmount("0", "UYU")).toBe(false);
  });

  it("una cuenta que evalúa a cero (\"5-5\") tampoco", () => {
    expect(hasNonZeroAmount("5-5", "UYU")).toBe(false);
  });

  it("un monto real sí", () => {
    expect(hasNonZeroAmount("1250", "UYU")).toBe(true);
  });

  it("una expresión inválida no revienta, cae a `false`", () => {
    expect(hasNonZeroAmount("++", "UYU")).toBe(false);
  });
});

const HOUSEHOLD_UYU: HouseholdRow = {
  id: "hh-1",
  name: "Casa",
  baseCurrency: "UYU",
  baseCountry: "UY",
  periodStartDay: 1,
  weekStart: 1,
  enabledModules: [],
  settings: {},
  createdBy: "user-1",
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
  clientRev: 1,
  purgedAt: null,
};

function baseDraft(overrides: Partial<CaptureDraft> = {}): CaptureDraft {
  return {
    kind: "expense",
    amountExpression: "1250",
    currency: "",
    accountId: null,
    counterAccountId: null,
    counterFxRateOverride: null,
    captureFxRateOverride: null,
    captureRateScope: "card",
    amountPinnedTo: "account",
    categoryId: "cat-1",
    occurredAt: "2026-07-27T12:00:00.000Z",
    payeeName: "",
    payeeId: null,
    note: "",
    tagIds: [],
    burstMode: false,
    burstCount: 0,
    ...overrides,
  };
}

describe("saveDraftAsTransaction", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-save-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("gasto en la moneda base: identity, sin conversión", async () => {
    const account = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Efectivo",
      kind: "cash",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      openingBalance: 100_000n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });

    const tx = await saveDraftAsTransaction({ draft: baseDraft(), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.amount).toBe(125_000n);
    expect(tx.fxSource).toBe("identity");
    expect(tx.amountBase).toBe(125_000n);
    expect((await accountsRepo.get(account.id))?.currentBalance).toBe(-25_000n);
  });

  it("gasto en una moneda distinta a la base: usa el override manual si existe", async () => {
    const account = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Ahorros USD",
      kind: "wallet",
      institutionId: null,
      countryCode: "US",
      currencyCode: "USD",
      openingBalance: 100_00n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });

    await seedManualOverride(HOUSEHOLD_UYU.id, "USD", "UYU", rateFromInteger(40));

    const tx = await saveDraftAsTransaction({ draft: baseDraft({ amountExpression: "10" }), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.amount).toBe(1000n); // USD 10.00
    expect(tx.fxSource).toBe("manual");
    expect(tx.amountBase).toBe(40_000n); // 10 USD * 40 = 400.00 UYU
  });

  it("sin ningún rate disponible: se guarda igual, needs_fx", async () => {
    const account = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Cuenta ARS",
      kind: "wallet",
      institutionId: null,
      countryCode: "AR",
      currencyCode: "ARS",
      openingBalance: 0n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });

    const tx = await saveDraftAsTransaction({ draft: baseDraft({ amountExpression: "500" }), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.amount).toBe(50_000n);
    expect(tx.fxSource).toBe("pending");
    expect(tx.fxRate).toBeNull();
    expect(tx.amountBase).toBeNull();
  });

  it("A3 — captura en otra moneda sin cotización: nunca reinterpreta el número tipeado", async () => {
    const account = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Cuenta ARS",
      kind: "wallet",
      institutionId: null,
      countryCode: "AR",
      currencyCode: "ARS",
      openingBalance: 0n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });

    // Se tipea "100" en USD (draft.currency), la cuenta es ARS, y no hay
    // ningún rate USD/ARS cargado (ni manual ni cache): antes de A3, esto
    // guardaba amount=10000 (100.00) reinterpretado como si ya fuera ARS.
    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "100", currency: "USD" }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });

    expect(tx.amount).toBe(0n); // nunca 10000n (el bug de A3)
    expect(tx.currencyCode).toBe("ARS");
    expect(tx.originalAmount).toBe(10_000n); // 100.00 USD, preservado tal cual se tipeó
    expect(tx.originalCurrency).toBe("USD");
    expect(tx.originalRate).toBeNull();
    expect((await accountsRepo.get(account.id))?.currentBalance).toBe(0n); // no corrompe el saldo
  });

  it("transferencia entre cuentas de la misma moneda", async () => {
    const from = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Origen",
      kind: "checking",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      openingBalance: 200_000n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });
    const to = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Destino",
      kind: "savings",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      openingBalance: 0n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ kind: "transfer", amountExpression: "500", categoryId: null }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account: from,
      counterAccount: to,
    });

    expect(tx.kind).toBe("transfer");
    expect(tx.counterAmount).toBe(50_000n);
    expect((await accountsRepo.get(from.id))?.currentBalance).toBe(150_000n);
    expect((await accountsRepo.get(to.id))?.currentBalance).toBe(50_000n);
  });
});

describe("saveDraftAsTransaction — transferencia entre monedas (#020)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-save-transfer-xc-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  async function makeAccount(name: string, currencyCode: string, openingBalance: bigint) {
    return accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name,
      kind: "checking",
      institutionId: null,
      countryCode: "UY",
      currencyCode,
      openingBalance,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });
  }

  it("UYU 7 -> cuenta USD sin cotización: no acredita 1:1, el destino queda en 0", async () => {
    const from = await makeAccount("Pesos", "UYU", 100_000n);
    const to = await makeAccount("Dólares", "USD", 0n);

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ kind: "transfer", amountExpression: "7", categoryId: null }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account: from,
      counterAccount: to,
    });

    expect(tx.counterAmount).toBeNull(); // nunca 700n (USD 7 inventados)
    expect(tx.counterFxRate).toBeNull();
    expect(tx.counterCurrencyCode).toBe("USD");
    expect((await accountsRepo.get(from.id))?.currentBalance).toBe(99_300n);
    expect((await accountsRepo.get(to.id))?.currentBalance).toBe(0n);
  });

  it("con cotización: acredita el monto convertido", async () => {
    await seedManualOverride(HOUSEHOLD_UYU.id, "UYU", "USD", rateFromInteger(1) / 40n);
    const from = await makeAccount("Pesos", "UYU", 100_000n);
    const to = await makeAccount("Dólares", "USD", 0n);

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ kind: "transfer", amountExpression: "400", categoryId: null }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account: from,
      counterAccount: to,
    });

    expect(tx.counterAmount).toBe(1_000n); // USD 10,00
    expect((await accountsRepo.get(to.id))?.currentBalance).toBe(1_000n);
  });
});

describe("saveDraftAsTransaction — comercio (payeeId)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-save-payee-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  async function makeAccount() {
    return accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Efectivo",
      kind: "cash",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "UYU",
      openingBalance: 100_000n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });
  }

  it("comercio nuevo (texto libre, sin payeeId): se crea y la transacción queda con su id", async () => {
    const account = await makeAccount();

    const tx = await saveDraftAsTransaction({ draft: baseDraft({ payeeName: "Tienda Inglesa" }), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.payeeId).not.toBeNull();
    const payee = (await payeesRepo.list(HOUSEHOLD_UYU.id)).find((p) => p.id === tx.payeeId);
    expect(payee?.name).toBe("Tienda Inglesa");
    expect(payee?.defaultCategoryId).toBe("cat-1"); // sembrado con la categoría del movimiento
  });

  it("comercio existente por nombre (case-insensitive): reusa el que hay, no duplica", async () => {
    const account = await makeAccount();
    const existing = await payeesRepo.create({ householdId: HOUSEHOLD_UYU.id, name: "Disco", defaultCategoryId: null, defaultAccountId: null, logoUrl: null, aliases: [] });

    const tx = await saveDraftAsTransaction({ draft: baseDraft({ payeeName: "disco" }), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.payeeId).toBe(existing.id);
    expect((await payeesRepo.list(HOUSEHOLD_UYU.id)).length).toBe(1);
  });

  it("comercio existente por alias: reusa el que hay", async () => {
    const account = await makeAccount();
    const existing = await payeesRepo.create({ householdId: HOUSEHOLD_UYU.id, name: "Pedidos Ya", defaultCategoryId: null, defaultAccountId: null, logoUrl: null, aliases: ["PedidosYa"] });

    const tx = await saveDraftAsTransaction({ draft: baseDraft({ payeeName: "PedidosYa" }), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.payeeId).toBe(existing.id);
  });

  it("`payeeId` ya elegido en el draft (chip de sugerencia): se usa tal cual, sin buscar por nombre", async () => {
    const account = await makeAccount();
    const existing = await payeesRepo.create({ householdId: HOUSEHOLD_UYU.id, name: "Farmashop", defaultCategoryId: null, defaultAccountId: null, logoUrl: null, aliases: [] });

    const tx = await saveDraftAsTransaction({ draft: baseDraft({ payeeName: "Farmashop", payeeId: existing.id }), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.payeeId).toBe(existing.id);
  });

  it("comercio vacío: payeeId queda null, no crea nada", async () => {
    const account = await makeAccount();

    const tx = await saveDraftAsTransaction({ draft: baseDraft({ payeeName: "  " }), household: HOUSEHOLD_UYU, userId: "user-1", account });

    expect(tx.payeeId).toBeNull();
    expect((await payeesRepo.list(HOUSEHOLD_UYU.id)).length).toBe(0);
  });
});

/**
 * Gastar en la moneda del ticket con una cuenta en otra moneda: pagar 4.200
 * pesos uruguayos con una tarjeta emitida en dólares. El usuario tipea lo
 * que dice el ticket y la conversión la hace la app, dejando registrado lo
 * uno y lo otro (`CLAUDE.md` § "son dos conversiones, no una").
 */
describe("moneda de captura distinta a la de la cuenta", () => {
  // Misma base aislada por test que el bloque de `saveDraftAsTransaction`:
  // sin esto Dexie queda cerrada de la suite anterior.
  beforeEach(() => {
    resetDbForTests(`perze-test-capture-fx-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  async function usdAccount() {
    return accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Itau USD",
      kind: "savings",
      institutionId: null,
      countryCode: "UY",
      currencyCode: "USD",
      openingBalance: 100_000n,
      openingDate: "2026-07-01",
      creditLimit: null,
      statementDay: null,
      dueDay: null,
      interestRate: null,
      termMonths: null,
      includeInNetWorth: true,
      visibility: "household",
      color: null,
      icon: null,
      archivedAt: null,
      createdBy: "user-1",
    });
  }

  /** 1 UYU = 0,025 USD, o sea 1 USD = 40 UYU. */
  const UYU_PER_USD_40 = rateFromInteger(1) / 40n;
  const UYU_PER_USD_50 = rateFromInteger(1) / 50n;

  it("convierte a la moneda de la cuenta y preserva lo tipeado en original_*", async () => {
    const account = await usdAccount();
    await seedManualOverride(HOUSEHOLD_UYU.id, "UYU", "USD", UYU_PER_USD_40);

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "4200", currency: "UYU" }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });

    // `amount`/`currency_code` SIEMPRE en la moneda de la cuenta.
    expect(tx.currencyCode).toBe("USD");
    expect(tx.amount).toBe(10_500n);
    // Y lo que decía el ticket, intacto.
    expect(tx.originalAmount).toBe(420_000n);
    expect(tx.originalCurrency).toBe("UYU");
    expect(tx.originalRate).not.toBeNull();
  });

  it("una tasa tocada a mano le gana a la resuelta", async () => {
    const account = await usdAccount();
    await seedManualOverride(HOUSEHOLD_UYU.id, "UYU", "USD", UYU_PER_USD_40);

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "4200", currency: "UYU", captureFxRateOverride: UYU_PER_USD_50 }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });

    expect(tx.amount).toBe(8_400n);
    expect(tx.originalRate).toBe(UYU_PER_USD_50);
  });

  it("la tasa a mano vale incluso sin ninguna cotizacion disponible", async () => {
    // Sin `setManualOverride` no hay nada que resolver. Un rate que escribió
    // el usuario no es un 1 inventado, que es lo único que `needs_fx` prohíbe.
    const account = await usdAccount();

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "4200", currency: "UYU", captureFxRateOverride: UYU_PER_USD_50 }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });

    expect(tx.amount).toBe(8_400n);
    expect(tx.originalAmount).toBe(420_000n);
    expect(tx.originalRate).toBe(UYU_PER_USD_50);
  });

  it("sin cotizacion y sin tasa a mano: guarda igual, sin reinterpretar el numero tipeado", async () => {
    const account = await usdAccount();

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "4200", currency: "UYU" }),
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });

    // Lo que NO puede pasar: que 4.200 UYU se guarden como USD 4.200.
    expect(tx.amount).toBe(0n);
    expect(tx.originalAmount).toBe(420_000n);
    expect(tx.originalCurrency).toBe("UYU");
    expect(tx.originalRate).toBeNull();
  });
});

describe("computeExpenseDebitAmount", () => {
  const account = { id: "acc-1", currencyCode: "USD", currentBalance: 100_000n, kind: "savings" } as never;

  it("sin conversion, devuelve el monto tipeado", () => {
    expect(computeExpenseDebitAmount(baseDraft({ amountExpression: "50" }), account, null, "es-UY")).toBe(5_000n);
  });

  it("convierte a la moneda de la cuenta antes de compararlo contra el saldo", () => {
    // El bug que esto cubre: devolvía 420.000 (UYU) y el llamador lo
    // comparaba contra un saldo en USD, avisando "saldo insuficiente" sobre
    // una cuenta con plata de sobra.
    expect(computeExpenseDebitAmount(baseDraft({ amountExpression: "4200", currency: "UYU" }), account, rateFromInteger(1) / 40n, "es-UY")).toBe(10_500n);
  });

  it("sin rate devuelve null en vez de un numero comparable con el saldo", () => {
    expect(computeExpenseDebitAmount(baseDraft({ amountExpression: "4200", currency: "UYU" }), account, null, "es-UY")).toBeNull();
  });
});

describe("saveDraftAsTransaction — tasa de tarjeta del día (#018)", () => {
  // UYU tipeado en una tarjeta USD, hogar en UYU. Tarjeta del día: 1 USD = 42 UYU;
  // habitual (override general del hogar): 1 USD = 40 UYU.
  const DAY = "2026-07-27";
  const CARD_UYU_TO_USD = invertRate(rateFromInteger(42));
  const GENERAL_UYU_TO_USD = rateFromInteger(1) / 40n;
  const GENERAL_USD_TO_UYU = rateFromInteger(40);

  beforeEach(() => {
    resetDbForTests(`perze-test-save-card-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  async function usdAccountOfKind(kind: "credit_card" | "savings") {
    return accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id, ownerId: "user-1", name: "Cuenta USD", kind, institutionId: null, countryCode: "UY",
      currencyCode: "USD", openingBalance: 0n, openingDate: "2026-07-01", creditLimit: null, statementDay: null, dueDay: null,
      interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null,
      archivedAt: null, createdBy: "user-1",
    });
  }

  async function seed() {
    await seedManualOverride(HOUSEHOLD_UYU.id, "UYU", "USD", GENERAL_UYU_TO_USD);
    await seedManualOverride(HOUSEHOLD_UYU.id, "USD", "UYU", GENERAL_USD_TO_UYU);
    await getDb().fxCardOverrides.put({
      id: "card-1", householdId: HOUSEHOLD_UYU.id, base: "USD", quote: "UYU", day: DAY, rate: rateFromInteger(42),
      createdAt: "2026-07-27T10:00:00.000Z", voided: false,
    });
  }

  it("tarjeta USD, tipeado UYU, override del día: originalRate = tarjeta y fxRate (cuenta -> base) = general", async () => {
    const account = await usdAccountOfKind("credit_card");
    await seed();

    const { transaction: tx, resolvedCaptureRate } = await saveDraftWithDetails({
      draft: baseDraft({ amountExpression: "1000", currency: "UYU" }), household: HOUSEHOLD_UYU, userId: "user-1", account,
    });

    expect(tx.originalRate).toBe(CARD_UYU_TO_USD);
    expect(resolvedCaptureRate).toBe(CARD_UYU_TO_USD);
    expect(tx.fxRate).toBe(GENERAL_USD_TO_UYU); // la tasa de tarjeta nunca entra en la 2ª conversión
  });

  it("captureRateScope 'market': usa la habitual y no toca el override", async () => {
    const account = await usdAccountOfKind("credit_card");
    await seed();

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "1000", currency: "UYU", captureRateScope: "market" }), household: HOUSEHOLD_UYU, userId: "user-1", account,
    });

    expect(tx.originalRate).toBe(GENERAL_UYU_TO_USD);
    expect((await getDb().fxCardOverrides.toArray())).toHaveLength(1);
  });

  it("cuenta que no es tarjeta: ignora la tasa de tarjeta", async () => {
    const account = await usdAccountOfKind("savings");
    await seed();

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "1000", currency: "UYU" }), household: HOUSEHOLD_UYU, userId: "user-1", account,
    });

    expect(tx.originalRate).toBe(GENERAL_UYU_TO_USD);
  });

  it("otra fecha: no aplica la tasa de otro día", async () => {
    const account = await usdAccountOfKind("credit_card");
    await seed();

    const tx = await saveDraftAsTransaction({
      draft: baseDraft({ amountExpression: "1000", currency: "UYU", occurredAt: "2026-07-28T12:00:00.000Z" }), household: HOUSEHOLD_UYU, userId: "user-1", account,
    });

    expect(tx.originalRate).toBe(GENERAL_UYU_TO_USD);
  });
});

describe("#057 computeTransferDebitAmount sin anclar", () => {
  const usd = { currencyCode: "USD" } as AccountRow;
  const uyu = { currencyCode: "UYU" } as AccountRow;
  const draft = (over: Partial<CaptureDraft> = {}) => baseDraft({ kind: "transfer", amountExpression: "4200", currency: "UYU", ...over });
  const USD_PER_UYU = rateFromInteger(1) / 40n;

  it("convierte la moneda tipeada a la de la cuenta de origen", () => {
    expect(computeTransferDebitAmount(draft(), usd, uyu, null, "es-UY", USD_PER_UYU)).toBe(10_500n);
    expect(computeTransferDebitAmount(draft({ captureFxRateOverride: rateFromInteger(1) / 50n }), usd, uyu, null, "es-UY", USD_PER_UYU)).toBe(8_400n);
  });

  it("sin tasa es null, nunca 1", () => {
    expect(computeTransferDebitAmount(draft(), usd, uyu, rateFromInteger(1), "es-UY")).toBeNull();
  });

  it("en la moneda de la cuenta no cambia nada", () => {
    expect(computeTransferDebitAmount(draft({ currency: "" }), usd, uyu, null, "es-UY")).toBe(420_000n);
    expect(computeTransferDebitAmount(draft(), uyu, usd, null, "es-UY", USD_PER_UYU)).toBe(420_000n);
  });
});
