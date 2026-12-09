import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getDb, resetDbForTests } from "../db/client";
import type { AccountRow, InvoiceLeg } from "../db/schema";
import { accountsRepo } from "../repos/accounts-repo";
import { INVOICE_OP, transactionsRepo, type NewTransactionInput } from "../repos/transactions-repo";
import { transactionTagsRepo } from "../repos/transaction-tags-repo";
import { DEAD_LETTER_THRESHOLD, outbox } from "./outbox";
import { drainOutbox } from "./sync-worker";

/**
 * #066 (E7-2a, C03/C06) — `sync-worker` contra un servidor en memoria que aplica las tres reglas
 * de la migración `20261203090000_invoicing.sql` que le importan al cliente: `UNIQUE (invoice_id,
 * invoice_leg) WHERE deleted_at IS NULL`, el `EXISTS` de `tx_insert` sobre la factura (42501) y
 * la FK de cuenta (23503). Es un doble acotado a lo que `sync-worker.ts` consulta.
 */
type Row = Record<string, unknown>;

interface ServerOptions {
  /** Cuántas veces falla el insert de `accounts` antes de aceptarlo. */
  failAccountInserts?: number;
  /** El insert de `invoices` lo rechaza RLS. */
  rejectInvoices?: boolean;
}

function makeServer(seed: Partial<Record<string, Row[]>> = {}, opts: ServerOptions = {}) {
  const tables: Record<string, Row[]> = {
    accounts: [],
    invoices: [],
    transactions: [],
    transaction_tags: [],
    ...Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, [...(v ?? [])]])),
  };
  let accountFailuresLeft = opts.failAccountInserts ?? 0;

  const isLive = (r: Row) => r.deleted_at === null || r.deleted_at === undefined;

  function insertError(table: string, row: Row): { code: string; message: string } | null {
    const rows = tables[table] ?? [];
    if (table === "transaction_tags") return null;
    if (rows.some((r) => r.id === row.id)) return { code: "23505", message: `duplicate key value violates unique constraint "${table}_pkey"` };
    if (table === "accounts" && accountFailuresLeft > 0) {
      accountFailuresLeft--;
      return { code: "08006", message: "connection failure" };
    }
    if (table === "invoices" && opts.rejectInvoices) return { code: "42501", message: "new row violates row-level security policy for table \"invoices\"" };
    if (table === "transactions") {
      if (typeof row.invoice_id === "string") {
        if (!tables.invoices!.some((i) => i.id === row.invoice_id)) return { code: "42501", message: "new row violates row-level security policy for table \"transactions\"" };
        if (rows.some((r) => r.invoice_id === row.invoice_id && r.invoice_leg === row.invoice_leg && isLive(r))) {
          return { code: "23505", message: 'duplicate key value violates unique constraint "transactions_invoice_leg_uniq"' };
        }
      }
      if (!tables.accounts!.some((a) => a.id === row.account_id)) return { code: "23503", message: "violates foreign key constraint \"transactions_account_id_fkey\"" };
    }
    return null;
  }

  function from(table: string) {
    return {
      insert: async (row: Row) => {
        const error = insertError(table, row);
        if (error) return { error };
        (tables[table] ??= []).push({ ...row });
        return { error: null };
      },
      update: (patch: Row) => ({
        eq: (_col: string, id: unknown) => {
          const target = (tables[table] ?? []).find((r) => r.id === id);
          if (target) Object.assign(target, patch);
          const result = { data: target ? [{ id }] : [], error: null };
          return { select: async () => result, then: (resolve: (v: typeof result) => void) => resolve(result) };
        },
      }),
      select: () => {
        const filters: Array<(r: Row) => boolean> = [];
        const chain = {
          eq: (col: string, val: unknown) => (filters.push((r) => r[col] === val), chain),
          is: (col: string, val: unknown) => (filters.push((r) => (r[col] ?? null) === val), chain),
          maybeSingle: async () => ({ data: (tables[table] ?? []).find((r) => filters.every((f) => f(r))) ?? null, error: null }),
        };
        return chain;
      },
    };
  }

  return { client: { from } as unknown as SupabaseClient, tables };
}

const HOUSEHOLD = "hh-1";
const USER = "user-1";
const NOW = "2026-12-03T12:00:00.000Z";

async function makeAccount(kind: AccountRow["kind"], name: string): Promise<AccountRow> {
  return accountsRepo.create({
    householdId: HOUSEHOLD,
    ownerId: USER,
    name,
    kind,
    institutionId: null,
    countryCode: "UY",
    currencyCode: "UYU",
    openingBalance: 0n,
    openingDate: "2026-12-01",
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
    createdBy: USER,
  });
}

function legInput(accountId: string, invoiceId: string, invoiceLeg: InvoiceLeg): NewTransactionInput {
  return {
    householdId: HOUSEHOLD,
    createdBy: USER,
    kind: "income",
    occurredAt: NOW,
    accountId,
    counterAccountId: null,
    amount: 1000n,
    currencyCode: "UYU",
    originalAmount: null,
    originalCurrency: null,
    originalRate: null,
    fxRate: null,
    fxSource: "identity",
    fxProvider: null,
    fxQuoteKind: null,
    fxResolvedAt: null,
    amountBase: 1000n,
    counterAmount: null,
    counterCurrencyCode: null,
    counterFxRate: null,
    categoryId: null,
    payeeId: null,
    note: "Factura A-1",
    attachments: [],
    location: null,
    status: "cleared",
    visibility: "household",
    recurringId: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    source: "manual",
    invoiceId,
    invoiceLeg,
  };
}

/** Fila de servidor de una cuenta ya sincronizada. */
const serverAccount = (id: string): Row => ({ id, household_id: HOUSEHOLD, deleted_at: null });
const serverInvoice = (id: string, clientRev: number): Row => ({ id, household_id: HOUSEHOLD, status: "issued", client_rev: clientRev, deleted_at: null });
const serverLeg = (id: string, invoiceId: string, leg: InvoiceLeg, accountId: string, clientRev = 1): Row => ({
  id,
  household_id: HOUSEHOLD,
  invoice_id: invoiceId,
  invoice_leg: leg,
  account_id: accountId,
  client_rev: clientRev,
  deleted_at: null,
});

/** Saca del backoff todo lo `failed`, como si hubiera pasado el tiempo. */
async function skipBackoff(): Promise<void> {
  for (const e of await outbox.listAll()) if (e.status === "failed") await outbox.retry(e.id!);
}

describe("sync-worker — Facturación (#066)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-sync-invoicing-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("C06 — si el insert de la cuenta payable falla una vez, la pata de impuesto reintenta y las patas convergen", async () => {
    const own = await makeAccount("checking", "Cobro");
    const payable = await makeAccount("payable", "Impuesto a pagar");
    // La cuenta de cobro y la factura ya están en el servidor; el pasivo se crea en este cobro.
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const server = makeServer({ accounts: [serverAccount(own.id)], invoices: [serverInvoice("inv-1", 1)] }, { failAccountInserts: 1 });
    await transactionsRepo.create(legInput(own.id, "inv-1", "own"));
    await transactionsRepo.create(legInput(payable.id, "inv-1", "tax"));

    const first = await drainOutbox(server.client);
    // Cae el pasivo (08006) y la pata de impuesto (23503, el pasivo todavía no existe); la propia sube.
    expect(first.failed).toBe(2);
    expect(first.synced).toBe(1);
    expect(server.tables.transactions!.map((r) => r.invoice_leg)).toEqual(["own"]);

    await skipBackoff();
    const second = await drainOutbox(server.client);

    expect(second.failed).toBe(0);
    expect(server.tables.accounts!.map((r) => r.id).sort()).toEqual([own.id, payable.id].sort());
    expect(server.tables.transactions!.map((r) => r.invoice_leg).sort()).toEqual(["own", "tax"]);
    expect(await outbox.listAll()).toHaveLength(0);
    expect(await getDb().transactions.count()).toBe(2);
  });

  it("factura rechazada — su entrada queda visible en el outbox con el error real y termina dead; la pata no se pierde ni se marca rechazada", async () => {
    const own = await makeAccount("checking", "Cobro");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const server = makeServer({ accounts: [serverAccount(own.id)] }, { rejectInvoices: true });
    await outbox.enqueue({
      table: "invoices",
      op: "insert",
      entityId: "inv-1",
      payload: { id: "inv-1", householdId: HOUSEHOLD, status: "issued", number: "A-1", netAmount: 1000n, taxAmount: 220n, totalAmount: 1220n, createdBy: USER, clientRev: 1 },
      clientRev: 1,
    });
    const leg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));

    for (let i = 0; i < DEAD_LETTER_THRESHOLD; i++) {
      await skipBackoff();
      await drainOutbox(server.client);
    }

    const entries = await outbox.listAll();
    const invoiceEntry = entries.find((e) => e.table === "invoices");
    expect(invoiceEntry?.status).toBe("dead");
    expect(invoiceEntry?.lastError).toContain("row-level security");
    // La pata sigue en Dexie y su entrada sigue en el outbox para que el estado de sync la reporte.
    expect(entries.some((e) => e.table === "transactions" && e.entityId === leg.id)).toBe(true);
    expect(server.tables.transactions).toHaveLength(0);
  });

  it("C03 — doble cobro offline: el 23505 de la pata descarta las patas locales y sus tags, y la factura queda en conflicto", async () => {
    const own = await makeAccount("checking", "Cobro");
    const payable = await makeAccount("payable", "Impuesto a pagar");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === payable.id)!.id!);
    // Otro dispositivo ya cobró: factura en rev 3 y sus dos patas vivas.
    const server = makeServer({
      accounts: [serverAccount(own.id), serverAccount(payable.id)],
      invoices: [serverInvoice("inv-1", 3)],
      transactions: [serverLeg("leg-a-own", "inv-1", "own", own.id), serverLeg("leg-a-tax", "inv-1", "tax", payable.id)],
    });

    const ownLeg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));
    const taxLeg = await transactionsRepo.create(legInput(payable.id, "inv-1", "tax"));
    await transactionTagsRepo.setForTransaction(ownLeg.id, ["tag-cliente"]);
    // El patch de la factura de ESTE dispositivo: base rev 2 -> 3, pero el servidor ya está en 3.
    await outbox.enqueue({ table: "invoices", op: "update", entityId: "inv-1", payload: { id: "inv-1", status: "collected", clientRev: 3 }, clientRev: 3 });

    const result = await drainOutbox(server.client);

    expect(result.conflicts).toBe(1);
    expect(server.tables.transactions!.map((r) => r.id).sort()).toEqual(["leg-a-own", "leg-a-tax"]);
    const db = getDb();
    expect(await db.transactions.get(ownLeg.id)).toBeUndefined();
    expect(await db.transactions.get(taxLeg.id)).toBeUndefined();
    expect(await db.transactionTags.count()).toBe(0);
    // Los saldos optimistas de las patas se revirtieron.
    expect((await db.accounts.get(own.id))?.currentBalance).toBe(0n);
    expect((await db.accounts.get(payable.id))?.currentBalance).toBe(0n);
    const entries = await outbox.listAll();
    expect(entries.filter((e) => e.table === "transactions" || e.table === "transaction_tags")).toHaveLength(0);
    expect(entries.find((e) => e.table === "invoices")?.status).toBe("conflict");
    expect((await db.conflicts.toArray()).map((c) => c.table)).toEqual(["invoices"]);
  });

  it("deshacer + volver a cobrar con el soft delete atrasado — la pata nueva NO se descarta, reintenta y converge", async () => {
    const own = await makeAccount("checking", "Cobro");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const oldLeg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));
    // La pata vieja ya está en el servidor (su insert subió antes); sale del outbox.
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === oldLeg.id)!.id!);
    const server = makeServer({
      accounts: [serverAccount(own.id)],
      invoices: [serverInvoice("inv-1", 1)],
      transactions: [serverLeg(oldLeg.id, "inv-1", "own", own.id)],
    });
    // Deshacer: soft delete local, con su update atrasado (backoff) en el outbox.
    await transactionsRepo.softDelete(oldLeg.id, { invoiceOp: INVOICE_OP });
    const pendingDelete = (await outbox.listAll()).find((e) => e.entityId === oldLeg.id)!;
    await outbox.markFailed(pendingDelete.id!, "network error");
    // Volver a cobrar: pata nueva.
    const newLeg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));

    const first = await drainOutbox(server.client);

    expect(first.failed).toBe(1);
    expect(await getDb().transactions.get(newLeg.id)).toBeDefined();
    const newEntry = (await outbox.listAll()).find((e) => e.entityId === newLeg.id);
    expect(newEntry?.status).toBe("failed");
    expect(newEntry?.lastError).toContain("borrado pendiente");

    await skipBackoff();
    const second = await drainOutbox(server.client);

    expect(second.failed).toBe(0);
    const live = server.tables.transactions!.filter((r) => r.deleted_at === null || r.deleted_at === undefined);
    expect(live.map((r) => r.id)).toEqual([newLeg.id]);
    expect(await outbox.listAll()).toHaveLength(0);
  });

  it("pata antes que su factura — el 42501 de tx_insert es transitorio: reintenta con backoff, no se marca rechazada, y converge cuando sube la factura", async () => {
    const own = await makeAccount("checking", "Cobro");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const server = makeServer({ accounts: [serverAccount(own.id)] });
    const leg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));

    const first = await drainOutbox(server.client);

    expect(first).toEqual({ synced: 0, failed: 1, conflicts: 0 });
    const entry = (await outbox.listAll())[0]!;
    expect(entry.status).toBe("failed");
    expect(entry.attempts).toBe(1);
    expect(entry.lastError).toContain("todavía no está en el servidor");
    expect((await getDb().transactions.get(leg.id))?.syncState).toBe("ok");

    server.tables.invoices!.push(serverInvoice("inv-1", 1));
    await skipBackoff();
    const second = await drainOutbox(server.client);

    expect(second.synced).toBe(1);
    expect(server.tables.transactions!.map((r) => r.id)).toEqual([leg.id]);
  });

  it("un 42501 con la factura ya en el servidor es un rechazo real: se propaga el error original", async () => {
    const own = await makeAccount("checking", "Cobro");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const server = makeServer({ accounts: [serverAccount(own.id)], invoices: [serverInvoice("inv-1", 1)] });
    // Una cuenta de otro hogar no pasa el WITH CHECK: se simula con el 42501 directo del insert.
    const rejecting = server.client.from.bind(server.client);
    const client = {
      from: (table: string) => {
        const real = rejecting(table);
        return table === "transactions" ? { ...real, insert: async () => ({ error: { code: "42501", message: "permiso denegado para transactions" } }) } : real;
      },
    } as unknown as SupabaseClient;
    await transactionsRepo.create(legInput(own.id, "inv-1", "own"));

    await drainOutbox(client);

    expect((await outbox.listAll())[0]?.lastError).toBe("[42501] permiso denegado para transactions");
  });
  /** Cliente que fuerza el resultado del insert de `transactions` y deja el resto del servidor intacto. */
  function withLegInsertError(server: ReturnType<typeof makeServer>, error: { code: string; message: string }): SupabaseClient {
    const client = server.client;
    return { from: (table: string) => (table === "transactions" ? { ...client.from(table), insert: async () => ({ error }) } : client.from(table)) } as unknown as SupabaseClient;
  }

  it("23505 de la PK en una pata (insert ya subido) — éxito, sin descartar nada", async () => {
    const own = await makeAccount("checking", "Cobro");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const server = makeServer({ accounts: [serverAccount(own.id)], invoices: [serverInvoice("inv-1", 1)] });
    const leg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));
    // Un intento anterior interrumpido ya la subió: el servidor tiene esta misma fila.
    server.tables.transactions!.push(serverLeg(leg.id, "inv-1", "own", own.id));

    const result = await drainOutbox(server.client);

    expect(result).toEqual({ synced: 1, failed: 0, conflicts: 0 });
    expect(await getDb().transactions.get(leg.id)).toBeDefined();
    expect(server.tables.transactions).toHaveLength(1);
  });

  it("23505 del índice de pata viva sin pata viva visible — reintenta, no descarta", async () => {
    const own = await makeAccount("checking", "Cobro");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const server = makeServer({ accounts: [serverAccount(own.id)], invoices: [serverInvoice("inv-1", 1)] });
    const leg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));
    const client = withLegInsertError(server, { code: "23505", message: 'duplicate key value violates unique constraint "transactions_invoice_leg_uniq"' });

    const result = await drainOutbox(client);

    expect(result.failed).toBe(1);
    expect(await getDb().transactions.get(leg.id)).toBeDefined();
    expect((await outbox.listAll())[0]?.status).toBe("failed");
  });

  it("23505 de otro constraint — reintenta con el error original, no descarta aunque haya una pata viva", async () => {
    const own = await makeAccount("checking", "Cobro");
    await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
    const server = makeServer({
      accounts: [serverAccount(own.id)],
      invoices: [serverInvoice("inv-1", 1)],
      transactions: [serverLeg("leg-a-own", "inv-1", "own", own.id)],
    });
    const leg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));
    const client = withLegInsertError(server, { code: "23505", message: 'duplicate key value violates unique constraint "transactions_recurring_occurrence_uniq"' });

    await drainOutbox(client);

    expect(await getDb().transactions.get(leg.id)).toBeDefined();
    const entry = (await outbox.listAll())[0]!;
    expect(entry.status).toBe("failed");
    expect(entry.lastError).toContain("transactions_recurring_occurrence_uniq");
  });

  describe.each([
    ["dead", async (id: number) => { for (let i = 0; i < DEAD_LETTER_THRESHOLD; i++) await outbox.markFailed(id, "network error"); }],
    ["conflict", async (id: number) => outbox.markConflict(id)],
  ] as const)("deshacer + recobrar con el soft delete en %s", (status, park) => {
    it("no descarta la pata nueva: queda en conflicto, visible para resolver", async () => {
      const own = await makeAccount("checking", "Cobro");
      await outbox.discard((await outbox.listAll()).find((e) => e.entityId === own.id)!.id!);
      const oldLeg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));
      await outbox.discard((await outbox.listAll()).find((e) => e.entityId === oldLeg.id)!.id!);
      const server = makeServer({
        accounts: [serverAccount(own.id)],
        invoices: [serverInvoice("inv-1", 1)],
        transactions: [serverLeg(oldLeg.id, "inv-1", "own", own.id)],
      });
      await transactionsRepo.softDelete(oldLeg.id, { invoiceOp: INVOICE_OP });
      const del = (await outbox.listAll()).find((e) => e.entityId === oldLeg.id)!;
      await park(del.id!);
      expect((await outbox.listAll()).find((e) => e.id === del.id)?.status).toBe(status);
      const newLeg = await transactionsRepo.create(legInput(own.id, "inv-1", "own"));

      const result = await drainOutbox(server.client);

      expect(result.conflicts).toBe(1);
      const db = getDb();
      expect(await db.transactions.get(newLeg.id)).toBeDefined();
      expect((await db.transactions.get(newLeg.id))?.syncState).toBe("conflict");
      expect((await outbox.listAll()).find((e) => e.entityId === newLeg.id)?.status).toBe("conflict");
      const conflicts = await db.conflicts.toArray();
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0]?.entityId).toBe(newLeg.id);
      expect(conflicts[0]?.serverPayload.id).toBe(oldLeg.id);
      expect(server.tables.transactions).toHaveLength(1);
    });
  });
});
