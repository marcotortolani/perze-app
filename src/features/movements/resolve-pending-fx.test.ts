import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "@/lib/db/client";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { rateFromInteger } from "@/lib/fx/rate";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { saveDraftAsTransaction } from "@/features/capture/save-transaction";
import type { HouseholdRow } from "@/lib/db/schema";
import {
  buildCaptureFxUndoPatch,
  canResolveCaptureFx,
  resolvePendingCaptureFx,
  resolvePendingFx,
  resolvePendingTransferFx,
} from "./resolve-pending-fx";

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

describe("resolvePendingFx (A4)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-resolve-fx-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("resuelve un movimiento pending con el rate dado", async () => {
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

    const tx = await saveDraftAsTransaction({
      draft: {
        kind: "expense",
        amountExpression: "500",
        currency: "",
        accountId: account.id,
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
      },
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });
    expect(tx.fxRate).toBeNull();

    const resolved = await resolvePendingFx({ transactionId: tx.id, baseCurrency: "UYU", rate: rateFromInteger(10) });

    expect(resolved.fxRate).toBe(rateFromInteger(10));
    expect(resolved.fxSource).toBe("manual");
    expect(resolved.amountBase).toBe(500_000n); // 500.00 ARS * 10 = 5000.00 UYU
  });

  it("nunca pisa un rate ya congelado", async () => {
    const account = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: "Cuenta UYU",
      kind: "wallet",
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
      draft: {
        kind: "expense",
        amountExpression: "500",
        currency: "",
        accountId: account.id,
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
      },
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });
    expect(tx.fxRate).not.toBeNull(); // identity, ya resuelto

    const result = await resolvePendingFx({ transactionId: tx.id, baseCurrency: "UYU", rate: rateFromInteger(999) });
    expect(result.fxRate).toBe(tx.fxRate); // sin cambios
  });
});

describe("resolvePendingTransferFx (#020)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-resolve-transfer-${crypto.randomUUID()}`);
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

  async function pendingTransfer() {
    const from = await makeAccount("Pesos", "UYU", 100_000n);
    const to = await makeAccount("Dólares", "USD", 0n);
    const tx = await saveDraftAsTransaction({
      draft: {
        kind: "transfer",
        amountExpression: "400",
        currency: "",
        accountId: from.id,
        counterAccountId: to.id,
        counterFxRateOverride: null,
        captureFxRateOverride: null,
        captureRateScope: "card",
        amountPinnedTo: "account",
        categoryId: null,
        occurredAt: "2026-07-27T12:00:00.000Z",
        payeeName: "",
        payeeId: null,
        note: "",
        tagIds: [],
        burstMode: false,
        burstCount: 0,
      },
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account: from,
      counterAccount: to,
    });
    return { from, to, tx };
  }

  it("completa counterAmount con la tasa y acredita el destino", async () => {
    const { from, to, tx } = await pendingTransfer();
    expect(tx.counterAmount).toBeNull();
    expect((await accountsRepo.get(to.id))?.currentBalance).toBe(0n);

    const resolved = await resolvePendingTransferFx({ transactionId: tx.id, rate: rateFromInteger(1) / 40n });

    expect(resolved.counterAmount).toBe(1_000n); // 400,00 UYU a 40 UYU/USD = 10,00 USD
    expect(resolved.counterFxRate).toBe(rateFromInteger(1) / 40n);
    expect((await accountsRepo.get(to.id))?.currentBalance).toBe(1_000n);
    expect((await accountsRepo.get(from.id))?.currentBalance).toBe(60_000n); // el origen no se toca
  });

  it("nunca pisa un counterAmount ya resuelto", async () => {
    const { to, tx } = await pendingTransfer();
    await resolvePendingTransferFx({ transactionId: tx.id, rate: rateFromInteger(1) / 40n });
    const again = await resolvePendingTransferFx({ transactionId: tx.id, rate: rateFromInteger(1) / 10n });

    expect(again.counterAmount).toBe(1_000n);
    expect((await accountsRepo.get(to.id))?.currentBalance).toBe(1_000n);
  });
});

describe("resolvePendingCaptureFx (#055)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-resolve-capture-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  /** Captura de USD 10,00 sin cotización: `amount` queda en 0 y lo tipeado en `original_*`. */
  async function pendingCapture(currencyCode: string, kind: "expense" | "income" = "expense") {
    const account = await accountsRepo.create({
      householdId: HOUSEHOLD_UYU.id,
      ownerId: "user-1",
      name: `Cuenta ${currencyCode}`,
      kind: "checking",
      institutionId: null,
      countryCode: "UY",
      currencyCode,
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
    const tx = await saveDraftAsTransaction({
      draft: {
        kind,
        amountExpression: "10",
        currency: "USD",
        accountId: account.id,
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
      },
      household: HOUSEHOLD_UYU,
      userId: "user-1",
      account,
    });
    return { account, tx };
  }

  const balanceOf = async (id: string) => (await accountsRepo.get(id))?.currentBalance;
  const resolve = (transactionId: string, rate = rateFromInteger(40)) =>
    resolvePendingCaptureFx({ transactionId, baseCurrency: "UYU", rate });

  it("gasto: escribe originalRate, amount y amountBase, debita la cuenta y encola", async () => {
    const { account, tx } = await pendingCapture("UYU");
    expect(tx.amount).toBe(0n);
    expect(canResolveCaptureFx(tx)).toBe(true);

    const resolved = await resolve(tx.id);

    expect(resolved.originalRate).toBe(rateFromInteger(40));
    expect(resolved.originalAmount).toBe(1_000n);
    expect(resolved.amount).toBe(40_000n);
    expect(resolved.amountBase).toBe(40_000n);
    expect(resolved.fxRate).toBe(tx.fxRate);
    expect(await balanceOf(account.id)).toBe(60_000n);
    const entry = (await getDb().outbox.toArray()).at(-1);
    expect(entry).toMatchObject({ table: "transactions", entityId: tx.id });
    expect(entry?.payload).toMatchObject({ amount: 40_000n, originalRate: rateFromInteger(40) });
    expect(canResolveCaptureFx(resolved)).toBe(false);
  });

  it("ingreso: acredita la cuenta", async () => {
    const { account, tx } = await pendingCapture("UYU", "income");

    const resolved = await resolve(tx.id);

    expect(resolved.amount).toBe(40_000n);
    expect(await balanceOf(account.id)).toBe(140_000n);
  });

  it("cuenta en otra moneda sin fxRate: amountBase sigue null", async () => {
    const { account, tx } = await pendingCapture("ARS");

    const resolved = await resolve(tx.id, rateFromInteger(1_000));

    expect(resolved.amount).toBe(1_000_000n);
    expect(resolved.fxRate).toBeNull();
    expect(resolved.amountBase).toBeNull();
    expect(await balanceOf(account.id)).toBe(-900_000n);
  });

  it("cuenta en otra moneda con fxRate: amountBase usa el rate congelado", async () => {
    const { tx } = await pendingCapture("ARS");
    await resolvePendingFx({ transactionId: tx.id, baseCurrency: "UYU", rate: rateFromInteger(1) / 40n });

    const resolved = await resolve(tx.id, rateFromInteger(1_000));

    expect(resolved.fxRate).toBe(rateFromInteger(1) / 40n);
    expect(resolved.amountBase).toBe(25_000n);
  });

  it("nunca pisa un originalRate", async () => {
    const { account, tx } = await pendingCapture("UYU");
    const first = await resolve(tx.id);

    const again = await resolve(tx.id, rateFromInteger(50));

    expect(again).toEqual(first);
    expect(await balanceOf(account.id)).toBe(60_000n);
  });

  it("si el monto da 0 falla y no escribe nada", async () => {
    const { account, tx } = await pendingCapture("UYU");
    const queued = await getDb().outbox.toArray();

    await expect(resolve(tx.id, 1n)).rejects.toThrow();

    expect(await transactionsRepo.get(tx.id)).toEqual(tx);
    expect(await balanceOf(account.id)).toBe(100_000n);
    expect(await getDb().outbox.toArray()).toEqual(queued);
  });

  it("una transferencia no se resuelve", async () => {
    const { account, tx } = await pendingCapture("UYU");
    const transfer = await transactionsRepo.update(tx.id, { kind: "transfer", counterAccountId: account.id });

    expect(canResolveCaptureFx(transfer)).toBe(false);
    expect(await resolve(tx.id)).toEqual(transfer);
  });

  it("deshacer restaura fila y saldo, incluidos los fx* resueltos en el medio", async () => {
    const { account, tx } = await pendingCapture("ARS");
    const undo = buildCaptureFxUndoPatch(tx);
    await resolve(tx.id, rateFromInteger(1_000));
    await resolvePendingFx({ transactionId: tx.id, baseCurrency: "UYU", rate: rateFromInteger(1) / 40n });

    const undone = await transactionsRepo.update(tx.id, undo);

    expect(undone).toMatchObject({
      amount: 0n,
      originalRate: null,
      amountBase: null,
      fxRate: null,
      fxSource: tx.fxSource,
      fxProvider: null,
      fxQuoteKind: null,
      fxResolvedAt: null,
    });
    expect(await balanceOf(account.id)).toBe(100_000n);
  });
});
