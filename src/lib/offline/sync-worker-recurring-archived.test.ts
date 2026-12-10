import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb, resetDbForTests } from "../db/client";
import type { TransactionRow } from "../db/schema";
import { accountsRepo } from "../repos/accounts-repo";
import { transactionsRepo } from "../repos/transactions-repo";
import { outbox } from "./outbox";
import { drainOutbox } from "./sync-worker";

/**
 * S6 (`odd/tasks/recurrente-archivada.md`) — el trigger `guard_recurring_archived_insert` rechaza con
 * `PZ001` un movimiento recurrente de una regla archivada. Reintentar no lo arregla nunca: la fila local
 * se descarta al primer intento (igual que la carrera 23505 de recurrentes) y la entrada sale del outbox.
 */
const HOUSEHOLD = "hh-1";
const PZ001 = { code: "PZ001", message: "La regla recurrente está archivada: no se cargan ocurrencias posteriores a su archivado" };

function fakeSupabase(insertError: { code: string; message: string } | null) {
  let inserts = 0;
  const from = (table: string) => ({
    insert: async () => {
      if (table !== "transactions") return { error: null };
      inserts++;
      return { error: insertError };
    },
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
  });
  return { client: { from } as unknown as SupabaseClient, insertCount: () => inserts };
}

function account(): Parameters<typeof accountsRepo.create>[0] {
  return {
    householdId: HOUSEHOLD,
    ownerId: "user-1",
    name: "Cuenta",
    kind: "checking",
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
  };
}

function recurringTx(accountId: string, overrides: Partial<TransactionRow> = {}): Parameters<typeof transactionsRepo.create>[0] {
  return {
    householdId: HOUSEHOLD,
    createdBy: "user-1",
    kind: "expense",
    occurredAt: "2026-11-20T12:00:00.000Z",
    accountId,
    counterAccountId: null,
    amount: 10_000n,
    currencyCode: "UYU",
    originalAmount: null,
    originalCurrency: null,
    originalRate: null,
    fxRate: null,
    fxSource: "identity",
    fxProvider: null,
    fxQuoteKind: null,
    fxResolvedAt: null,
    amountBase: null,
    counterAmount: null,
    counterCurrencyCode: null,
    counterFxRate: null,
    categoryId: null,
    payeeId: null,
    note: null,
    attachments: [],
    location: null,
    status: "cleared",
    visibility: "household",
    recurringId: "rule-archivada",
    recurringOccurrenceDate: "2026-11-20",
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    source: "recurring",
    ...overrides,
  } as Parameters<typeof transactionsRepo.create>[0];
}

/** Cuenta ya sincronizada (sin entrada propia en el outbox) y un movimiento recurrente pendiente de subir. */
async function seed(overrides: Partial<TransactionRow> = {}) {
  const acc = await accountsRepo.create(account());
  for (const e of await outbox.listAll()) await outbox.discard(e.id!);
  const tx = await transactionsRepo.create(recurringTx(acc.id, overrides));
  return { acc, tx };
}

describe("drainOutbox — PZ001 de regla recurrente archivada (S6)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-sync-recurring-archived-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("descarta el movimiento local al primer intento, saca la entrada del outbox y revierte el saldo", async () => {
    const { acc, tx } = await seed();
    expect((await getDb().accounts.get(acc.id))?.currentBalance).toBe(90_000n);

    const { client, insertCount } = fakeSupabase(PZ001);
    const result = await drainOutbox(client);

    expect(insertCount()).toBe(1);
    expect(await outbox.listAll()).toHaveLength(0);
    expect(await getDb().transactions.get(tx.id)).toBeUndefined();
    expect((await getDb().accounts.get(acc.id))?.currentBalance).toBe(100_000n);
    expect(result).toEqual({ synced: 1, failed: 0, conflicts: 0 });

    // Un segundo drain no reintenta nada.
    await drainOutbox(client);
    expect(insertCount()).toBe(1);
  });

  it("un error genérico en el mismo insert recurrente sigue el reintento normal y no descarta", async () => {
    const { acc, tx } = await seed();
    const { client } = fakeSupabase({ code: "08006", message: "connection failure" });
    await drainOutbox(client);

    const all = await outbox.listAll();
    expect(all).toHaveLength(1);
    expect(all[0]!.status).toBe("failed");
    expect(all[0]!.attempts).toBe(1);
    expect(all[0]!.lastError).toBe("[08006] connection failure");
    expect(await getDb().transactions.get(tx.id)).toBeDefined();
    expect((await getDb().accounts.get(acc.id))?.currentBalance).toBe(90_000n);
  });

  it("la carrera 23505 de recurrentes sigue descartando como antes", async () => {
    const { acc, tx } = await seed();
    const { client } = fakeSupabase({ code: "23505", message: 'duplicate key value violates unique constraint "transactions_recurring_occurrence_uniq"' });
    await drainOutbox(client);

    expect(await outbox.listAll()).toHaveLength(0);
    expect(await getDb().transactions.get(tx.id)).toBeUndefined();
    expect((await getDb().accounts.get(acc.id))?.currentBalance).toBe(100_000n);
  });
});
