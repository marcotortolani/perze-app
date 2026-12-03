import { getDb } from "../db/client";
import type { AccountRow } from "../db/schema";
import { outbox } from "../offline/outbox";
import { newId, nowIso } from "./ids";

export type NewAccountInput = Omit<
  AccountRow,
  "id" | "currentBalance" | "createdAt" | "updatedAt" | "deletedAt" | "sortOrder" | "clientRev" | "accountGroupId"
> & {
  sortOrder?: number;
  accountGroupId?: string | null;
  /**
   * Solo los pasivos de Facturación (`payable`) traen un id propio: UUID v5 determinista, para que
   * dos dispositivos offline creen la misma fila (`liability-accounts.ts`). El resto sigue con v7.
   */
  id?: string;
};

/**
 * C07 — una cuenta `payable` (pasivo de Facturación) no se borra: solo se archiva, y solo con saldo 0.
 * Borrarla dejaría patas de cobro apuntando a una cuenta inexistente y, si otro dispositivo cobra
 * offline, el id determinista chocaría con una fila borrada.
 */
export class PayableAccountProtectedError extends Error {
  constructor(
    readonly accountId: string,
    readonly reason: "delete" | "archive_with_balance"
  ) {
    super(reason === "delete" ? "Una cuenta de pasivo de Facturación no se borra: se archiva con saldo 0." : "Una cuenta de pasivo de Facturación solo se archiva con saldo 0.");
    this.name = "PayableAccountProtectedError";
  }
}

/**
 * Repositorio de cuentas. Ninguna pantalla toca Dexie directo — esta es la
 * costura que se reemplaza por llamadas a Supabase cuando exista backend.
 */
export const accountsRepo = {
  async list(householdId: string): Promise<AccountRow[]> {
    const rows = await getDb().accounts.where("householdId").equals(householdId).toArray();
    return rows.filter((a) => a.deletedAt === null);
  },

  /** `null`, no `undefined` — TanStack Query no acepta que un `queryFn` resuelva `undefined` (ver `useAccount`). */
  async get(id: string): Promise<AccountRow | null> {
    return (await getDb().accounts.get(id)) ?? null;
  },

  async create(input: NewAccountInput): Promise<AccountRow> {
    const db = getDb();
    const now = nowIso();
    const row: AccountRow = {
      ...input,
      id: input.id ?? newId(),
      currentBalance: input.openingBalance,
      sortOrder: input.sortOrder ?? 0,
      accountGroupId: input.accountGroupId ?? null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      clientRev: 1,
    };
    // C4 — el enqueue vive en la MISMA transacción que la escritura: un
    // crash entre el commit y el enqueue dejaba la cuenta local sin
    // entrada de outbox, sin reconciliación posible.
    await db.transaction("rw", db.accounts, db.outbox, async () => {
      await db.accounts.add(row);
      await outbox.enqueue({ table: "accounts", op: "insert", entityId: row.id, payload: row, clientRev: row.clientRev });
    });
    return row;
  },

  async update(id: string, patch: Partial<AccountRow>): Promise<void> {
    await enqueueAccountUpdate(id, patch);
  },

  async archive(id: string): Promise<void> {
    await enqueueAccountUpdate(id, { archivedAt: nowIso() });
  },

  async unarchive(id: string): Promise<void> {
    await enqueueAccountUpdate(id, { archivedAt: null });
  },

  async softDelete(id: string): Promise<void> {
    await enqueueAccountUpdate(id, { deletedAt: nowIso() });
  },

  /** Revierte un soft delete (`deletedAt = null`) con su entrada de outbox. Lo usa `ensureLiabilityAccount` (C07). */
  async restore(id: string): Promise<void> {
    await enqueueAccountUpdate(id, { deletedAt: null });
  },

  /**
   * Aplica un delta de saldo — lo usa `transactionsRepo` dentro de su
   * transacción de Dexie. Nunca encola: `current_balance` no se
   * sincroniza (lo recalcula el trigger de Postgres a partir de las
   * transactions ya sincronizadas), así que esto es puro bookkeeping local
   * para que la UI muestre el saldo correcto sin esperar una vuelta de red.
   * Tampoco toca `clientRev`: no es una edición del usuario, es el mismo
   * efecto contable que ya viaja en el outbox de la transacción.
   */
  async applyBalanceDelta(id: string, delta: bigint): Promise<void> {
    const account = await getDb().accounts.get(id);
    if (!account) throw new Error(`Cuenta ${id} no encontrada`);
    await getDb().accounts.update(id, {
      currentBalance: account.currentBalance + delta,
      updatedAt: nowIso(),
    });
  },
};

/**
 * C4 — el enqueue vive en la MISMA transacción que la escritura: un crash
 * entre el commit y el enqueue dejaba la fila local sin entrada de
 * outbox, sin reconciliación posible.
 *
 * C10 — `clientRev` real: se lee la fila actual, se incrementa, y el MISMO
 * valor incrementado es el que se persiste en Dexie y el que viaja en el
 * outbox — antes el outbox mandaba siempre `clientRev: 1`, así que
 * `detectRevisionConflict` (`conflict-detection.ts`) nunca podía detectar
 * nada real para esta tabla.
 */
async function enqueueAccountUpdate(id: string, patch: Partial<AccountRow>): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.accounts, db.outbox, async () => {
    const existing = await db.accounts.get(id);
    // Antes esto era `if (!existing) return;` — un `archive()` sobre una
    // fila que no está resolvía con éxito sin escribir nada ni encolar
    // nada: la UI mostraba el toast de "archivada", la cuenta seguía ahí,
    // y no quedaba rastro en ningún lado. Todos los call sites pasan el id
    // de una fila que acaban de leer, así que no encontrarla es un error
    // de verdad, no un caso esperado. Mismo criterio que
    // `applyBalanceDelta`, que ya lanzaba.
    if (!existing) throw new Error(`Cuenta ${id} no encontrada`);
    if (existing.kind === "payable") assertPayableEditAllowed(existing, patch);
    const nextRev = existing.clientRev + 1;
    const updated: AccountRow = { ...existing, ...patch, updatedAt: nowIso(), clientRev: nextRev };
    await db.accounts.put(updated);
    await outbox.enqueue({ table: "accounts", op: "update", entityId: id, payload: updated, clientRev: nextRev });
  });
}

/** C07 — guarda única de las cuentas `payable`: sin borrado, y archivar solo con saldo 0. */
function assertPayableEditAllowed(existing: AccountRow, patch: Partial<AccountRow>): void {
  if (patch.deletedAt != null && existing.deletedAt === null) throw new PayableAccountProtectedError(existing.id, "delete");
  if (patch.archivedAt != null && existing.archivedAt === null && existing.currentBalance !== 0n) {
    throw new PayableAccountProtectedError(existing.id, "archive_with_balance");
  }
}
