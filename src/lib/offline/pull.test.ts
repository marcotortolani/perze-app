import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { AccountRow, CategoryRow, HouseholdMemberRow, InvoiceRow, TagRow, TradeRow, TransactionRow } from "../db/schema";
import { outbox } from "./outbox";
import { transactionsRepo } from "../repos/transactions-repo";
import { conflictsRepo } from "../repos/conflicts-repo";
import { discardOutboxEntry, undoDiscardOutboxEntry } from "./outbox-actions";
import { readOverwrittenAccounts } from "./terminal-balance";

/**
 * AC-14 (`docs/plan-sync-incremental.md`) — doble mínimo de Supabase, mismo
 * espíritu que `sync-worker.test.ts`: un store en memoria por tabla, con
 * los únicos métodos de query builder que `pull.ts` de verdad usa
 * (`eq`/`is`/`gt`/`or`/`order`/`range`/`maybeSingle`). El `.or()` acá NO es
 * un parser genérico de PostgREST — solo entiende el patrón de keyset
 * exacto que `pull.ts` genera (`updated_at.gt.A,and(updated_at.eq.A,id.gt.B)`),
 * que es lo único que este doble necesita reconocer.
 */
function parseKeysetOr(expr: string): (row: Record<string, unknown>) => boolean {
  const m = /^updated_at\.gt\.(.+?),and\(updated_at\.eq\.\1,id\.gt\.(.+?)\)$/.exec(expr);
  if (!m) throw new Error(`doble no reconoce este .or(): ${expr}`);
  const [, a, b] = m as unknown as [string, string, string];
  return (row) => (row.updated_at as string) > a || ((row.updated_at as string) === a && (row.id as string) > b);
}

function makeFakeSupabase(tables: Record<string, Record<string, unknown>[]>) {
  function from(tableName: string) {
    const rows = tables[tableName] ?? [];
    const filters: Array<(r: Record<string, unknown>) => boolean> = [];
    const orders: Array<{ col: string; asc: boolean }> = [];
    let limitN: number | null = null;

    function resolve(): { data: Record<string, unknown>[]; error: null } {
      let result = rows.filter((r) => filters.every((f) => f(r)));
      for (const { col, asc } of [...orders].reverse()) {
        result = [...result].sort((a, b) => {
          const av = String(a[col]);
          const bv = String(b[col]);
          return asc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (limitN !== null) result = result.slice(0, limitN);
      return { data: result, error: null };
    }

    const builder = {
      select: () => builder,
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      is: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      gt: (col: string, val: unknown) => {
        filters.push((r) => (r[col] as string) > (val as string));
        return builder;
      },
      or: (expr: string) => {
        filters.push(parseKeysetOr(expr));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orders.push({ col, asc: opts?.ascending !== false });
        return builder;
      },
      limit: (n: number) => {
        limitN = n;
        return builder;
      },
      range: async (from: number, to: number) => {
        const { data } = resolve();
        return { data: data.slice(from, to + 1), error: null };
      },
      maybeSingle: async () => {
        const { data } = resolve();
        return { data: data[0] ?? null, error: null };
      },
      // `pullTransactions` (`pull.ts`) no llama a `.range()` — pagina por
      // keyset con `.limit()` y awaitea el builder directo, igual que el
      // query builder real de supabase-js (que es PromiseLike). Sin esto,
      // `await base.gt(...)` resuelve al objeto builder tal cual (no es una
      // promesa), nunca a `{ data, error }`.
      then: (onFulfilled: (value: { data: Record<string, unknown>[]; error: null }) => unknown) => {
        return Promise.resolve(resolve()).then(onFulfilled);
      },
    };
    return builder;
  }
  return { from } as unknown as ReturnType<typeof import("@supabase/supabase-js").createClient>;
}

vi.mock("../supabase/client", () => ({ createClient: () => currentFakeSupabase }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- reasignado por cada test antes de llamar pullFromRemote
let currentFakeSupabase: any;

const { pullFromRemote, resetSeenByTabForTests } = await import("./pull");

const HOUSEHOLD_ID = "hh-1";

function rawTx(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    id: "tx-1",
    household_id: HOUSEHOLD_ID,
    created_by: "u1",
    kind: "expense",
    occurred_at: "2026-07-01T12:00:00.000Z",
    account_id: "acc-1",
    counter_account_id: null,
    amount: "-1000",
    currency_code: "UYU",
    original_amount: null,
    original_currency: null,
    original_rate: null,
    fx_rate: "1000000000000",
    fx_source: "identity",
    fx_provider: null,
    fx_quote_kind: null,
    fx_resolved_at: null,
    amount_base: "-1000",
    counter_amount: null,
    counter_currency_code: null,
    counter_fx_rate: null,
    category_id: null,
    payee_id: null,
    note: null,
    attachments: [],
    location: null,
    status: "cleared",
    visibility: "household",
    recurring_id: null,
    installment_group_id: null,
    installment_number: null,
    installment_total: null,
    created_at: "2026-07-01T12:00:00.000Z",
    updated_at: "2026-07-01T12:00:00.000Z",
    deleted_at: null,
    client_rev: 1,
    source: "manual",
    ...overrides,
  };
}

function localTx(id: string, updatedAt: string, note: string): TransactionRow {
  return {
    id,
    householdId: HOUSEHOLD_ID,
    createdBy: "u1",
    kind: "expense",
    occurredAt: updatedAt,
    accountId: "acc-1",
    counterAccountId: null,
    amount: -1000n,
    currencyCode: "UYU",
    originalAmount: null,
    originalCurrency: null,
    originalRate: null,
    fxRate: 1_000_000_000_000n,
    fxSource: "identity",
    fxProvider: null,
    fxQuoteKind: null,
    fxResolvedAt: null,
    amountBase: -1000n,
    counterAmount: null,
    counterCurrencyCode: null,
    counterFxRate: null,
    categoryId: null,
    payeeId: null,
    note,
    attachments: [],
    location: null,
    status: "cleared",
    visibility: "household",
    recurringId: null,
    recurringOccurrenceDate: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    tradeId: null,
    invoiceId: null,
    invoiceLeg: null,
    createdAt: updatedAt,
    updatedAt,
    deletedAt: null,
    clientRev: 1,
    source: "manual",
    syncState: "ok",
    syncError: null,
  };
}

function localAccount(overrides: Partial<AccountRow> = {}): AccountRow {
  return {
    id: "acc-1",
    householdId: HOUSEHOLD_ID,
    ownerId: "u1",
    name: "Efectivo",
    kind: "cash",
    institutionId: null,
    countryCode: "UY",
    currencyCode: "UYU",
    openingBalance: 0n,
    openingDate: "2026-01-01",
    currentBalance: 10_000n,
    creditLimit: null,
    statementDay: null,
    dueDay: null,
    accountGroupId: null,
    interestRate: null,
    termMonths: null,
    includeInNetWorth: true,
    visibility: "household",
    color: null,
    icon: null,
    sortOrder: 0,
    archivedAt: null,
    createdBy: "u1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
    ...overrides,
  };
}

function localTag(id: string, name: string): TagRow {
  return { id, householdId: HOUSEHOLD_ID, name, color: null, clientRev: 1 };
}

function localCategory(id: string, name: string, timestamps: { createdAt: string; updatedAt: string }): CategoryRow {
  return {
    id,
    householdId: HOUSEHOLD_ID,
    parentId: null,
    name,
    i18nKey: null,
    icon: "tag",
    color: "var(--data-1)",
    kind: "expense",
    nature: "variable",
    isSystem: false,
    sortOrder: 0,
    archivedAt: null,
    visibility: "household",
    ownerId: null,
    createdBy: "u1",
    createdAt: timestamps.createdAt,
    updatedAt: timestamps.updatedAt,
    deletedAt: null,
    clientRev: 1,
  };
}

function rawCategory(id: string, name: string, updatedAt: string): Record<string, unknown> {
  return {
    id,
    household_id: HOUSEHOLD_ID,
    parent_id: null,
    name,
    icon: "tag",
    color: "var(--data-1)",
    kind: "expense",
    nature: "variable",
    is_system: false,
    sort_order: 0,
    archived_at: null,
    visibility: "household",
    owner_id: null,
    created_by: "u1",
    created_at: updatedAt,
    updated_at: updatedAt,
    deleted_at: null,
    client_rev: 1,
  };
}

function localTrade(id: string, note: string): TradeRow {
  return {
    id,
    portfolioId: "pf-1",
    instrumentId: "inst-1",
    createdBy: "u1",
    kind: "buy",
    executedAt: "2026-07-01T12:00:00.000Z",
    quantity: 1,
    price: 10,
    currencyCode: "USD",
    grossAmount: 1000n,
    netAmount: 1000n,
    settlementAccountId: null,
    fxRate: null,
    fxSource: "pending",
    fxResolvedAt: null,
    amountBase: null,
    note,
    createdAt: "2026-07-01T12:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
  };
}

function rawTrade(id: string, note: string): Record<string, unknown> {
  return {
    id,
    portfolio_id: "pf-1",
    instrument_id: "inst-1",
    created_by: "u1",
    kind: "buy",
    executed_at: "2026-07-01T12:00:00.000Z",
    quantity: 1,
    price: 10,
    currency_code: "USD",
    gross_amount: "1000",
    net_amount: "1000",
    settlement_account_id: null,
    fx_rate: null,
    fx_source: "pending",
    fx_resolved_at: null,
    amount_base: null,
    note,
    created_at: "2026-07-01T12:00:00.000Z",
    deleted_at: null,
    client_rev: 1,
  };
}

const EMPTY_TABLES = {
  households: [],
  household_members: [],
  accounts: [],
  categories: [],
  tags: [],
  payees: [],
  budgets: [],
  goals: [],
  recurring_rules: [],
  rules: [],
  transactions: [],
};

function rawInvoiceRow(id: string): InvoiceRow {
  return {
    id,
    householdId: HOUSEHOLD_ID,
    status: "issued",
    number: id,
    clientTagId: null,
    issuedOn: "2026-12-03",
    accountId: "acc-1",
    currencyCode: "UYU",
    netAmount: 100_000n,
    taxRateBps: 2200,
    taxAmount: 22_000n,
    taxOverridden: false,
    totalAmount: 122_000n,
    partnerId: null,
    partnerShareBps: null,
    partnerAmount: null,
    note: null,
    collectedAt: null,
    createdBy: "u1",
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T12:00:00.000Z",
    deletedAt: null,
    clientRev: 1,
  };
}

describe("pullFromRemote", () => {
  beforeEach(() => {
    resetSeenByTabForTests();
    resetDbForTests(`perze-test-pull-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("baja transactions nuevas y avanza el watermark con el solape de 5s", async () => {
    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [],
      categories: [],
      tags: [],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z" }), rawTx({ id: "tx-2", updated_at: "2026-07-01T12:05:00.000Z" })],
    });

    const result = await pullFromRemote(HOUSEHOLD_ID);

    expect(result.transactions).toBe(2);
    const rows = await getDb().transactions.toArray();
    expect(rows.map((r) => r.id).sort()).toEqual(["tx-1", "tx-2"]);

    const watermark = (await getDb().meta.get(`pullWatermark:${HOUSEHOLD_ID}`))?.value as string;
    // max(updated_at) - 5s: 12:05:00 - 5s = 12:04:55.
    expect(watermark).toBe("2026-07-01T12:04:55.000Z");
  });

  it("un pull sin novedades no cuenta la fila que el solape de 5s vuelve a bajar", async () => {
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z" })] });
    expect((await pullFromRemote(HOUSEHOLD_ID)).transactions).toBe(1);

    const quiet = await pullFromRemote(HOUSEHOLD_ID);
    expect(quiet).toMatchObject({ transactions: 0, prunedTotal: 0, changedTables: 0 });

    // Misma `updated_at`, otro contenido (p. ej. un trigger del servidor): sí es novedad y se aplica.
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z", note: "editada" })] });
    expect((await pullFromRemote(HOUSEHOLD_ID)).transactions).toBe(1);
    expect((await getDb().transactions.get("tx-1"))?.note).toBe("editada");
  });

  it("un tag renombrado en otro dispositivo cuenta como novedad aunque la fila no tenga timestamp", async () => {
    const tag = { id: "tag-1", household_id: HOUSEHOLD_ID, name: "viaje", color: null };
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, tags: [tag] });
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);

    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, tags: [{ ...tag, name: "vacaciones" }] });
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);
  });

  it("un cambio que aplicó otra pestaña también es novedad para esta, una sola vez", async () => {
    const dbName = `perze-test-tabs-${crypto.randomUUID()}`;
    resetDbForTests(dbName);
    vi.resetModules();
    const otherTab = await import("./pull");
    (await import("../db/client")).resetDbForTests(dbName);

    const before = rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z" });
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, transactions: [before] });
    await otherTab.pullFromRemote(HOUSEHOLD_ID);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);

    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, transactions: [before, rawTx({ id: "tx-2", updated_at: "2026-07-01T13:00:00.000Z" })] });
    expect((await otherTab.pullFromRemote(HOUSEHOLD_ID)).transactions).toBe(1);
    expect(await pullFromRemote(HOUSEHOLD_ID)).toMatchObject({ transactions: 0, changedTables: 1 });
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);

    // Lo mismo si la otra pestaña aplicó un cambio de contenido que no movió `updated_at`.
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, transactions: [before, rawTx({ id: "tx-2", updated_at: "2026-07-01T13:00:00.000Z", note: "editada" })] });
    expect((await otherTab.pullFromRemote(HOUSEHOLD_ID)).transactions).toBe(1);
    expect(await pullFromRemote(HOUSEHOLD_ID)).toMatchObject({ transactions: 0, changedTables: 1 });
  });

  it("que una fila vieja salga de la ventana de solape no es novedad", async () => {
    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z" }), rawTx({ id: "tx-2", updated_at: "2026-07-01T13:00:00.000Z" })],
    });
    expect((await pullFromRemote(HOUSEHOLD_ID)).transactions).toBe(2);
    expect(await pullFromRemote(HOUSEHOLD_ID)).toMatchObject({ transactions: 0, changedTables: 0 });
  });

  it("un miembro local distinto que el pull pisa es novedad aunque el servidor no haya cambiado", async () => {
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, household_members: [{ household_id: HOUSEHOLD_ID, profile_id: "u2", role: "member", status: "active" }] });
    await pullFromRemote(HOUSEHOLD_ID);
    await getDb().householdMembers.toCollection().modify({ role: "owner" });

    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);
  });

  it("un rechazo en el outbox es novedad; una entrada que sigue esperando reintento, no", async () => {
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES });
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-9", payload: {}, clientRev: 1 });
    await pullFromRemote(HOUSEHOLD_ID);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);

    await getDb().outbox.toCollection().modify({ status: "dead" });
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);
  });

  it("un miembro nuevo cuenta como novedad, y solo la primera vez", async () => {
    const member = { household_id: HOUSEHOLD_ID, profile_id: "u2", role: "member", status: "active" };
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, household_members: [member] });
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);
  });

  it("un segundo pull no pierde una fila vieja fuera de la ventana de solape, y sí trae la nueva", async () => {
    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [],
      categories: [],
      tags: [],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z" })],
    });
    await pullFromRemote(HOUSEHOLD_ID);
    expect((await getDb().transactions.toArray()).map((r) => r.id)).toEqual(["tx-1"]);

    // Nueva fila del lado del servidor. El watermark quedó en 11:59:55 (5s
    // de solape), así que este segundo pull vuelve a pedir tx-1 también —
    // a propósito (§ 3 del plan): el re-download es idempotente vía
    // `bulkPut`, y es el precio de no perder una fila por skew de reloj.
    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [],
      categories: [],
      tags: [],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z" }), rawTx({ id: "tx-2", updated_at: "2026-07-01T13:00:00.000Z" })],
    });

    await pullFromRemote(HOUSEHOLD_ID);
    expect((await getDb().transactions.toArray()).map((r) => r.id).sort()).toEqual(["tx-1", "tx-2"]);
  });

  it("regla de merge: una transaction con entrada en el outbox no se pisa, y el watermark no avanza más allá de ella", async () => {
    await getDb().transactions.add(localTx("tx-1", "2026-07-01T12:00:00.000Z", "mi nota local sin subir"));
    await outbox.enqueue({ table: "transactions", op: "update", entityId: "tx-1", payload: {}, clientRev: 2 });

    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [],
      categories: [],
      tags: [],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z", note: "la del servidor" })],
    });

    const result = await pullFromRemote(HOUSEHOLD_ID);
    expect(result.transactions).toBe(0); // se vio, pero no se contó como aplicada

    const local = await getDb().transactions.get("tx-1");
    expect(local?.note).toBe("mi nota local sin subir"); // NO se pisó

    // El watermark no avanzó (0 - 5s por debajo del epoch se trunca a la
    // misma fila): el próximo pull la vuelve a pedir.
    const watermark = (await getDb().meta.get(`pullWatermark:${HOUSEHOLD_ID}`))?.value as string;
    expect(new Date(watermark).getTime()).toBeLessThan(new Date("2026-07-01T12:00:00.000Z").getTime());
  });

  it("una vez que el outbox se vacía, el próximo pull sí aplica la fila que antes estaba bloqueada", async () => {
    await getDb().transactions.add(localTx("tx-1", "2026-07-01T12:00:00.000Z", "vieja"));
    const entryId = await outbox.enqueue({ table: "transactions", op: "update", entityId: "tx-1", payload: {}, clientRev: 2 });

    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [],
      categories: [],
      tags: [],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z", note: "consolidada por el servidor" })],
    });

    await pullFromRemote(HOUSEHOLD_ID);
    expect((await getDb().transactions.get("tx-1"))?.note).toBe("vieja");

    await outbox.markSynced(entryId); // el push la consolidó — sale de la cola

    await pullFromRemote(HOUSEHOLD_ID);
    expect((await getDb().transactions.get("tx-1"))?.note).toBe("consolidada por el servidor");
  });

  it("poda tags que ya no vienen del refresh completo, salvo que tengan una entrada de outbox en camino", async () => {
    await getDb().tags.bulkAdd([localTag("tag-borrada", "vieja"), localTag("tag-pendiente", "en camino"), localTag("tag-viva", "sigue")]);
    await outbox.enqueue({ table: "tags", op: "insert", entityId: "tag-pendiente", payload: {}, clientRev: 1 });

    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [],
      categories: [],
      tags: [{ id: "tag-viva", household_id: HOUSEHOLD_ID, name: "sigue", color: null, client_rev: 1 }],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: [],
    });

    await pullFromRemote(HOUSEHOLD_ID);

    const localIds = (await getDb().tags.toArray()).map((t) => t.id).sort();
    // "tag-borrada" no vino del servidor y no tiene outbox → se poda.
    // "tag-pendiente" no vino del servidor pero SÍ tiene outbox → sobrevive.
    expect(localIds).toEqual(["tag-pendiente", "tag-viva"]);
  });

  it("excepción de accounts.currentBalance: con transactions pendientes en el outbox, el saldo local no se pisa", async () => {
    await getDb().accounts.add(localAccount({ currentBalance: 5_000n }));
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-nueva", payload: { accountId: "acc-1" }, clientRev: 1 });

    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [
        {
          id: "acc-1",
          household_id: HOUSEHOLD_ID,
          owner_id: "u1",
          name: "Efectivo",
          kind: "cash",
          institution_id: null,
          country_code: "UY",
          currency_code: "UYU",
          opening_balance: "0",
          opening_date: "2026-01-01",
          current_balance: "999999", // lo que el servidor cree que vale SIN la transaction todavía en vuelo
          credit_limit: null,
          statement_day: null,
          due_day: null,
          interest_rate: null,
          term_months: null,
          include_in_net_worth: true,
          visibility: "household",
          color: null,
          icon: null,
          sort_order: 0,
          archived_at: null,
          created_by: "u1",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z",
          deleted_at: null,
          client_rev: 1,
        },
      ],
      categories: [],
      tags: [],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: [],
    });

    await pullFromRemote(HOUSEHOLD_ID);
    const local = await getDb().accounts.get("acc-1");
    expect(local?.currentBalance).toBe(5_000n); // preservado, no 999999n

    // Se resuelve el outbox de transactions — el próximo pull SÍ actualiza el saldo.
    const [entry] = await outbox.listAll();
    await outbox.markSynced(entry!.id!);
    await pullFromRemote(HOUSEHOLD_ID);
    expect((await getDb().accounts.get("acc-1"))?.currentBalance).toBe(999_999n);
  });

  it("no poda una fila local más nueva que el inicio del fetch, aunque el outbox ya no la bloquee (la carrera de las subcategorías)", async () => {
    // Simula la carrera: la subcategoría se creó MIENTRAS el SELECT de
    // categorías viajaba, un push concurrente la insertó en el servidor y
    // vació su entrada de outbox. La foto del fetch es anterior al insert,
    // así que no la trae — y su timestamp queda por delante del inicio del
    // fetch de este pull (acá, unos segundos en el futuro para representar
    // "creada durante el fetch" de forma determinística).
    const duringFetch = new Date(Date.now() + 5_000).toISOString();
    await getDb().categories.add(localCategory("cat-nueva", "Ferry", { createdAt: duringFetch, updatedAt: duringFetch }));

    const oldTs = "2026-01-01T00:00:00.000Z";
    await getDb().categories.add(localCategory("cat-fantasma", "Borrada en otro lado", { createdAt: oldTs, updatedAt: oldTs }));

    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, categories: [] });
    const result = await pullFromRemote(HOUSEHOLD_ID);

    const ids = (await getDb().categories.toArray()).map((c) => c.id);
    // "cat-nueva" sobrevive por la guarda de timestamp; "cat-fantasma" es
    // una poda legítima (vieja, sin outbox, ausente del servidor).
    expect(ids).toEqual(["cat-nueva"]);
    expect(result.prunedTotal).toBe(1);
  });

  it("una fila con entrada de outbox no se pisa con la versión del servidor (edición optimista en camino)", async () => {
    const ts = "2026-07-01T00:00:00.000Z";
    await getDb().categories.add(localCategory("cat-1", "Nombre local recién tipeado", { createdAt: ts, updatedAt: ts }));
    await outbox.enqueue({ table: "categories", op: "update", entityId: "cat-1", payload: {}, clientRev: 2 });

    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, categories: [rawCategory("cat-1", "Nombre viejo del servidor", "2026-06-30T00:00:00.000Z")] });
    await pullFromRemote(HOUSEHOLD_ID);

    expect((await getDb().categories.get("cat-1"))?.name).toBe("Nombre local recién tipeado");
  });

  it("Facturación (C01) — no baja facturas ni socios con deleted_at, y poda los que ya estaban locales", async () => {
    const rawInvoice = (id: string, overrides: Partial<Record<string, unknown>> = {}) => ({
      id,
      household_id: HOUSEHOLD_ID,
      status: "issued",
      number: id,
      client_tag_id: null,
      issued_on: "2026-12-03",
      account_id: "acc-1",
      currency_code: "UYU",
      net_amount: "100000",
      tax_rate_bps: 2200,
      tax_amount: "22000",
      tax_overridden: false,
      total_amount: "122000",
      partner_id: null,
      partner_share_bps: null,
      partner_amount: null,
      note: null,
      collected_at: null,
      created_by: "u1",
      created_at: "2026-12-03T12:00:00.000Z",
      updated_at: "2026-12-03T12:00:00.000Z",
      deleted_at: null,
      client_rev: 1,
      ...overrides,
    });
    const rawPartner = (id: string, deleted_at: string | null) => ({
      id,
      household_id: HOUSEHOLD_ID,
      name: id,
      default_share_bps: 5000,
      archived_at: null,
      created_by: "u1",
      created_at: "2026-12-03T12:00:00.000Z",
      updated_at: "2026-12-03T12:00:00.000Z",
      deleted_at,
      client_rev: 1,
    });
    // Estaba local de un pull anterior y entre tanto otro dispositivo la anuló (soft delete).
    await getDb().invoices.add({ ...(rawInvoiceRow("inv-borrada")) });

    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      invoices: [rawInvoice("inv-viva"), rawInvoice("inv-borrada", { deleted_at: "2026-12-03T13:00:00.000Z" })],
      invoice_partners: [rawPartner("socio-vivo", null), rawPartner("socio-borrado", "2026-12-03T13:00:00.000Z")],
    });
    const result = await pullFromRemote(HOUSEHOLD_ID);

    expect((await getDb().invoices.toArray()).map((i) => i.id)).toEqual(["inv-viva"]);
    expect((await getDb().invoices.get("inv-viva"))?.totalAmount).toBe(122_000n);
    expect((await getDb().invoicePartners.toArray()).map((p) => p.id)).toEqual(["socio-vivo"]);
    expect(result.invoices).toBe(1);
    expect(result.invoicePartners).toBe(1);
    expect(result.prunedTotal).toBeGreaterThanOrEqual(1);
  });

  it("Facturación — una factura con entrada en el outbox no se pisa con la versión del servidor", async () => {
    await getDb().invoices.add({ ...rawInvoiceRow("inv-1"), note: "nota local recién tipeada" });
    await outbox.enqueue({ table: "invoices", op: "update", entityId: "inv-1", payload: {}, clientRev: 2 });
    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      invoices: [{ id: "inv-1", household_id: HOUSEHOLD_ID, status: "issued", note: "vieja", tax_overridden: false, created_by: "u1", created_at: "x", updated_at: "x", deleted_at: null, client_rev: 1 }],
    });
    await pullFromRemote(HOUSEHOLD_ID);

    expect((await getDb().invoices.get("inv-1"))?.note).toBe("nota local recién tipeada");
  });

  it("TEC-09: un trade con edición pendiente en el outbox no se pisa; uno sin pendiente sí se actualiza", async () => {
    await getDb().trades.bulkAdd([localTrade("trade-pendiente", "nota local recién tipeada"), localTrade("trade-limpio", "nota vieja")]);
    await outbox.enqueue({ table: "trades", op: "update", entityId: "trade-pendiente", payload: {}, clientRev: 2 });

    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      portfolios: [{ id: "pf-1", household_id: HOUSEHOLD_ID, deleted_at: null }],
      trades: [rawTrade("trade-pendiente", "nota vieja del servidor"), rawTrade("trade-limpio", "nota nueva del servidor")],
    });
    await pullFromRemote(HOUSEHOLD_ID);

    expect((await getDb().trades.get("trade-pendiente"))?.note).toBe("nota local recién tipeada");
    expect((await getDb().trades.get("trade-limpio"))?.note).toBe("nota nueva del servidor");
  });

  it("TEC-09: un miembro con edición pendiente en el outbox no se pisa; uno sin pendiente sí se actualiza", async () => {
    const base = { householdId: HOUSEHOLD_ID, role: "member", status: "active" } as unknown as Omit<HouseholdMemberRow, "profileId">;
    await getDb().householdMembers.bulkAdd([
      { ...base, profileId: "p-pendiente", role: "owner" } as HouseholdMemberRow,
      { ...base, profileId: "p-limpio", role: "owner" } as HouseholdMemberRow,
    ]);
    await outbox.enqueue({ table: "household_members", op: "update", entityId: `${HOUSEHOLD_ID}:p-pendiente`, payload: {}, clientRev: 2 });

    const rawMember = (profileId: string) => ({ household_id: HOUSEHOLD_ID, profile_id: profileId, role: "member", status: "active" });
    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      household_members: [rawMember("p-pendiente"), rawMember("p-limpio")],
    });
    await pullFromRemote(HOUSEHOLD_ID);

    expect((await getDb().householdMembers.get([HOUSEHOLD_ID, "p-pendiente"]))?.role).toBe("owner");
    expect((await getDb().householdMembers.get([HOUSEHOLD_ID, "p-limpio"]))?.role).toBe("member");
  });

  it("señala novedad (`changedTables`) ante un alta remota o una edición remota, y no la señala en un tick sin cambios", async () => {
    const ts = "2026-07-01T00:00:00.000Z";
    await getDb().categories.add(localCategory("cat-1", "Transporte", { createdAt: ts, updatedAt: ts }));

    // Tick sin cambios: el servidor devuelve exactamente lo local. El primer pull de la pestaña no
    // tiene con qué comparar y avisa una vez; el "sin cambios" se mide en el segundo.
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, categories: [rawCategory("cat-1", "Transporte", ts)] });
    await pullFromRemote(HOUSEHOLD_ID);
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(0);

    // Alta remota: aparece una categoría creada en otro dispositivo.
    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      categories: [rawCategory("cat-1", "Transporte", ts), rawCategory("cat-2", "Ferry", "2026-07-02T00:00:00.000Z")],
    });
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);

    // Edición remota: mismo id, timestamp distinto.
    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      categories: [rawCategory("cat-1", "Transporte y viajes", "2026-07-03T00:00:00.000Z"), rawCategory("cat-2", "Ferry", "2026-07-02T00:00:00.000Z")],
    });
    expect((await pullFromRemote(HOUSEHOLD_ID)).changedTables).toBe(1);
  });

  it("dos dispositivos: lo que A empuja al servidor, B lo ve en su próximo pull (sin outbox propio de por medio)", async () => {
    // El "servidor" es el mismo store en memoria que comparten los dos pulls.
    const serverTransactions = [rawTx({ id: "tx-de-a", updated_at: "2026-07-05T09:00:00.000Z", note: "cargado desde el dispositivo A" })];
    currentFakeSupabase = makeFakeSupabase({
      households: [],
      household_members: [],
      accounts: [],
      categories: [],
      tags: [],
      payees: [],
      budgets: [],
      goals: [],
      recurring_rules: [],
      rules: [],
      transactions: serverTransactions,
    });

    // Dispositivo B nunca escribió nada — su outbox está vacío por definición.
    expect(await outbox.count()).toBe(0);

    const result = await pullFromRemote(HOUSEHOLD_ID);

    expect(result.transactions).toBe(1);
    const seenByB = await getDb().transactions.get("tx-de-a");
    expect(seenByB?.note).toBe("cargado desde el dispositivo A");
  });
});

/**
 * TEC-05 — una entrada terminal (`dead`/`conflict`) deja de bloquear el
 * saldo: el pull lo pisa con el del servidor, que no lleva el efecto
 * optimista. Resolver la entrada después no debe volver a ajustarlo.
 */
describe("TEC-05: saldo con entradas terminales ya pisadas por el pull", () => {
  const ACC = "acc-1";
  const SERVER_BALANCE = 100_000n;

  function rawAccount(balance: bigint): Record<string, unknown> {
    return {
      id: ACC, household_id: HOUSEHOLD_ID, owner_id: "u1", name: "Efectivo", kind: "cash", institution_id: null,
      country_code: "UY", currency_code: "UYU", opening_balance: "0", opening_date: "2026-01-01",
      current_balance: balance.toString(), credit_limit: null, statement_day: null, due_day: null,
      interest_rate: null, term_months: null, include_in_net_worth: true, visibility: "household",
      color: null, icon: null, sort_order: 0, archived_at: null, created_by: "u1",
      created_at: "2026-01-01T00:00:00.000Z", updated_at: "2099-01-01T00:00:00.000Z", deleted_at: null, client_rev: 1,
    };
  }

  function newTx(amount: bigint): Parameters<typeof transactionsRepo.create>[0] {
    return {
      householdId: HOUSEHOLD_ID, createdBy: "u1", kind: "expense", occurredAt: "2026-07-01T12:00:00.000Z",
      accountId: ACC, counterAccountId: null, amount, currencyCode: "UYU",
      originalAmount: null, originalCurrency: null, originalRate: null,
      fxRate: null, fxSource: "pending", fxProvider: null, fxQuoteKind: null, fxResolvedAt: null,
      amountBase: null, counterAmount: null, counterCurrencyCode: null, counterFxRate: null,
      categoryId: null, payeeId: null, note: null, attachments: [], location: null,
      status: "cleared", visibility: "household", recurringId: null,
      installmentGroupId: null, installmentNumber: null, installmentTotal: null, source: "manual",
    };
  }

  async function balance(): Promise<bigint | undefined> {
    return (await getDb().accounts.get(ACC))?.currentBalance;
  }

  async function pullWithServerBalance(serverBalance: bigint) {
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, accounts: [rawAccount(serverBalance)] });
    await pullFromRemote(HOUSEHOLD_ID);
  }

  async function terminalise(status: "dead" | "conflict") {
    const [entry] = await outbox.listAll();
    await getDb().outbox.update(entry!.id!, { status });
    return { ...entry!, status };
  }

  beforeEach(() => {
    resetDbForTests(`perze-test-tec05-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("dead -> pull -> descartar: el saldo queda en el del servidor", async () => {
    await getDb().accounts.add(localAccount({ currentBalance: SERVER_BALANCE }));
    await transactionsRepo.create(newTx(10_000n)); // saldo local 90.000
    const entry = await terminalise("dead");
    await pullWithServerBalance(SERVER_BALANCE);
    expect(await balance()).toBe(SERVER_BALANCE);

    await discardOutboxEntry(entry);
    expect(await balance()).toBe(SERVER_BALANCE);
  });

  it("sin pull de por medio, descartar sigue revirtiendo el efecto optimista", async () => {
    await getDb().accounts.add(localAccount({ currentBalance: SERVER_BALANCE }));
    await transactionsRepo.create(newTx(10_000n));
    const entry = await terminalise("dead");
    expect(await balance()).toBe(90_000n);

    await discardOutboxEntry(entry);
    expect(await balance()).toBe(SERVER_BALANCE);
  });

  describe("update en conflicto (servidor: gasto de 10.000; local: 25.000)", () => {
    async function setup() {
      await getDb().accounts.add(localAccount({ currentBalance: SERVER_BALANCE }));
      const tx = await transactionsRepo.create(newTx(10_000n));
      const serverRaw = rawTx({ id: tx.id, account_id: ACC, amount: "10000", amount_base: null, fx_rate: null, client_rev: 1 });
      await getDb().outbox.clear();
      const edited = await transactionsRepo.update(tx.id, { amount: 25_000n }); // saldo local 75.000
      const entry = await terminalise("conflict");
      const conflict = {
        id: "c-1", table: "transactions", entityId: tx.id,
        localPayload: edited as unknown as Record<string, unknown>, serverPayload: serverRaw, detectedAt: "2026-07-02T00:00:00.000Z",
      };
      await getDb().conflicts.add(conflict);
      // El servidor ya cuenta el gasto original de 10.000.
      await pullWithServerBalance(90_000n);
      expect(await balance()).toBe(90_000n);
      return { conflict, entry };
    }

    it("keepServer: el saldo queda en el del servidor", async () => {
      const { conflict } = await setup();
      await conflictsRepo.keepServer(conflict);
      expect(await balance()).toBe(90_000n);
    });

    it("keepLocal: re-aplica el delta local (25.000 - 10.000) sobre el saldo pisado", async () => {
      const { conflict } = await setup();
      await conflictsRepo.keepLocal(conflict);
      expect(await balance()).toBe(75_000n);
    });
  });

  it("keepServer sin pull de por medio: comportamiento de siempre (el saldo vuelve al del servidor)", async () => {
    await getDb().accounts.add(localAccount({ currentBalance: SERVER_BALANCE }));
    const tx = await transactionsRepo.create(newTx(10_000n));
    const serverRaw = rawTx({ id: tx.id, account_id: ACC, amount: "10000", amount_base: null, fx_rate: null, client_rev: 1 });
    await getDb().outbox.clear();
    const edited = await transactionsRepo.update(tx.id, { amount: 25_000n });
    await terminalise("conflict");
    expect(await balance()).toBe(75_000n);
    await conflictsRepo.keepServer({
      id: "c-2", table: "transactions", entityId: tx.id,
      localPayload: edited as unknown as Record<string, unknown>, serverPayload: serverRaw, detectedAt: "2026-07-02T00:00:00.000Z",
    });
    expect(await balance()).toBe(90_000n);
  });

  it("deshacer un descarte con marca: el saldo no cambia y la marca se repone", async () => {
    await getDb().accounts.add(localAccount({ currentBalance: SERVER_BALANCE }));
    const tx = await transactionsRepo.create(newTx(10_000n));
    const entry = await terminalise("dead");
    await pullWithServerBalance(SERVER_BALANCE);

    const snapshot = await discardOutboxEntry(entry);
    expect(snapshot).not.toBeNull();
    expect((await readOverwrittenAccounts(tx.id)).size).toBe(0);

    await undoDiscardOutboxEntry(snapshot!);
    expect(await balance()).toBe(SERVER_BALANCE);
    expect([...(await readOverwrittenAccounts(tx.id))]).toEqual([ACC]);
  });

  it("dead -> pull -> reintentar -> sync OK -> nueva edición dead -> descartar: la marca no sobrevive y el saldo es correcto", async () => {
    await getDb().accounts.add(localAccount({ currentBalance: SERVER_BALANCE }));
    const tx = await transactionsRepo.create(newTx(10_000n));
    const first = await terminalise("dead");
    await pullWithServerBalance(SERVER_BALANCE);
    expect((await readOverwrittenAccounts(tx.id)).size).toBe(1);

    await outbox.retry(first.id!);
    await outbox.markSynced(first.id!);
    expect((await readOverwrittenAccounts(tx.id)).size).toBe(0);

    // El servidor ya cuenta el gasto de 10.000; saldo local = 90.000 tras el pull siguiente.
    await pullWithServerBalance(90_000n);
    await transactionsRepo.update(tx.id, { amount: 25_000n }); // 75.000 optimista
    const second = await terminalise("dead");
    expect(await balance()).toBe(75_000n);

    // La fila existe en el servidor: el descarte la re-adopta (efecto -10.000 sobre 100.000).
    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      transactions: [rawTx({ id: tx.id, account_id: ACC, amount: "10000", amount_base: null, fx_rate: null })],
    });
    await discardOutboxEntry(second);
    expect(await balance()).toBe(90_000n);
  });
});

describe("#061: las entradas terminales no congelan filas", () => {
  async function addTerminal(entry: { table: string; op: "insert" | "update" | "delete"; entityId: string; payload?: unknown }, status: "dead" | "conflict") {
    const id = await outbox.enqueue({ table: entry.table, op: entry.op, entityId: entry.entityId, payload: entry.payload ?? {}, clientRev: 2 });
    await getDb().outbox.update(id, { status, lastError: "boom" });
    return id;
  }

  function rawAccountRow(name: string, balance: string): Record<string, unknown> {
    return {
      id: "acc-1", household_id: HOUSEHOLD_ID, owner_id: "u1", name, kind: "cash", institution_id: null,
      country_code: "UY", currency_code: "UYU", opening_balance: "0", opening_date: "2026-01-01",
      current_balance: balance, credit_limit: null, statement_day: null, due_day: null,
      interest_rate: null, term_months: null, include_in_net_worth: true, visibility: "household",
      color: null, icon: null, sort_order: 0, archived_at: null, created_by: "u1",
      created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-02-01T00:00:00.000Z", deleted_at: null, client_rev: 3,
    };
  }

  beforeEach(() => {
    resetDbForTests(`perze-test-061-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it.each(["dead", "conflict"] as const)("accounts con update %s: se aplica el servidor (nombre y saldo) y la entrada sigue en el outbox", async (status) => {
    await getDb().accounts.add(localAccount({ name: "Nombre local", currentBalance: 1n }));
    await addTerminal({ table: "accounts", op: "update", entityId: "acc-1", payload: { name: "Nombre local" } }, status);

    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, accounts: [rawAccountRow("Nombre del servidor", "50000")] });
    await pullFromRemote(HOUSEHOLD_ID);

    const acc = await getDb().accounts.get("acc-1");
    expect(acc?.name).toBe("Nombre del servidor");
    expect(acc?.currentBalance).toBe(50_000n);
    const entries = await outbox.listAll();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.status).toBe(status);
  });

  it("una entrada activa sigue bloqueando la fila (no cambia lo existente)", async () => {
    await getDb().accounts.add(localAccount({ name: "Nombre local" }));
    await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-1", payload: {}, clientRev: 2 });
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, accounts: [rawAccountRow("Nombre del servidor", "1")] });
    await pullFromRemote(HOUSEHOLD_ID);
    expect((await getDb().accounts.get("acc-1"))?.name).toBe("Nombre local");
  });

  it("un insert terminal ausente en el servidor no se poda (única copia) y su entrada sigue", async () => {
    await getDb().categories.add(localCategory("cat-1", "Solo local", { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }));
    await addTerminal({ table: "categories", op: "insert", entityId: "cat-1" }, "dead");
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES });
    await pullFromRemote(HOUSEHOLD_ID);
    expect(await getDb().categories.get("cat-1")).toBeDefined();
    expect(await outbox.listAll()).toHaveLength(1);
  });

  it("un update terminal ausente en el servidor se poda y la entrada queda", async () => {
    await getDb().categories.add(localCategory("cat-1", "Ya no existe", { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }));
    await addTerminal({ table: "categories", op: "update", entityId: "cat-1" }, "dead");
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES });
    await pullFromRemote(HOUSEHOLD_ID);
    expect(await getDb().categories.get("cat-1")).toBeUndefined();
    expect(await outbox.listAll()).toHaveLength(1);
  });

  it("un delete terminal cuya fila ya no existe en el servidor se limpia solo (con su conflicto)", async () => {
    await getDb().categories.add(localCategory("cat-gone", "x", { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }));
    await addTerminal({ table: "categories", op: "delete", entityId: "cat-gone" }, "dead");
    await addTerminal({ table: "categories", op: "update", entityId: "cat-otro" }, "dead");
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES });
    await pullFromRemote(HOUSEHOLD_ID);
    const left = await outbox.listAll();
    expect(left.map((e) => e.entityId)).toEqual(["cat-otro"]); // los update nunca se borran solos
  });

  it("un delete terminal de OTRO hogar del mismo usuario sobrevive (no está en el fetch de este hogar)", async () => {
    await getDb().categories.add({ ...localCategory("cat-otro-hogar", "x", { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }), householdId: "hh-2" });
    await addTerminal({ table: "categories", op: "delete", entityId: "cat-otro-hogar" }, "dead");
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES });
    await pullFromRemote(HOUSEHOLD_ID);
    expect((await outbox.listAll()).map((e) => e.entityId)).toEqual(["cat-otro-hogar"]);
  });

  it("un delete terminal cuya fila viene con deleted_at también se limpia", async () => {
    await getDb().categories.add(localCategory("cat-1", "x", { createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }));
    await addTerminal({ table: "categories", op: "delete", entityId: "cat-1" }, "conflict");
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, categories: [{ ...rawCategory("cat-1", "x", "2026-02-01T00:00:00.000Z"), deleted_at: "2026-02-01T00:00:00.000Z" }] });
    await pullFromRemote(HOUSEHOLD_ID);
    expect(await outbox.listAll()).toHaveLength(0);
  });

  it("transactions con entrada dead: la fila local no se pisa pero el watermark avanza", async () => {
    await getDb().transactions.add(localTx("tx-1", "2026-07-01T12:00:00.000Z", "local"));
    await addTerminal({ table: "transactions", op: "update", entityId: "tx-1", payload: { accountId: "acc-1" } }, "dead");
    currentFakeSupabase = makeFakeSupabase({ ...EMPTY_TABLES, transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-01T12:00:00.000Z", note: "servidor" })] });
    await pullFromRemote(HOUSEHOLD_ID);

    expect((await getDb().transactions.get("tx-1"))?.note).toBe("local");
    const watermark = (await getDb().meta.get(`pullWatermark:${HOUSEHOLD_ID}`))?.value as string;
    expect(new Date(watermark).getTime()).toBe(new Date("2026-07-01T12:00:00.000Z").getTime() - 5_000);
  });

  it("transactions: un delete dead de una fila que llegó con deleted_at se limpia y la fila se aplica", async () => {
    await getDb().transactions.add(localTx("tx-1", "2026-07-01T12:00:00.000Z", "local"));
    await addTerminal({ table: "transactions", op: "delete", entityId: "tx-1" }, "dead");
    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      transactions: [rawTx({ id: "tx-1", updated_at: "2026-07-02T12:00:00.000Z", deleted_at: "2026-07-02T12:00:00.000Z" })],
    });
    await pullFromRemote(HOUSEHOLD_ID);
    expect(await outbox.listAll()).toHaveLength(0);
    expect((await getDb().transactions.get("tx-1"))?.deletedAt).toBe("2026-07-02T12:00:00.000Z");
  });

  it("trades y miembros con entrada terminal reciben la versión del servidor", async () => {
    await getDb().trades.add(localTrade("trade-1", "local"));
    await addTerminal({ table: "trades", op: "update", entityId: "trade-1" }, "dead");
    const base = { householdId: HOUSEHOLD_ID, role: "owner", status: "active" } as unknown as HouseholdMemberRow;
    await getDb().householdMembers.add({ ...base, profileId: "p1" });
    await addTerminal({ table: "household_members", op: "update", entityId: `${HOUSEHOLD_ID}:p1` }, "conflict");

    currentFakeSupabase = makeFakeSupabase({
      ...EMPTY_TABLES,
      portfolios: [{ id: "pf-1", household_id: HOUSEHOLD_ID, deleted_at: null }],
      trades: [rawTrade("trade-1", "servidor")],
      household_members: [{ household_id: HOUSEHOLD_ID, profile_id: "p1", role: "member", status: "active" }],
    });
    await pullFromRemote(HOUSEHOLD_ID);
    expect((await getDb().trades.get("trade-1"))?.note).toBe("servidor");
    expect((await getDb().householdMembers.get([HOUSEHOLD_ID, "p1"]))?.role).toBe("member");
  });
});
