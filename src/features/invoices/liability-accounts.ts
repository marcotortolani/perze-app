import { v5 as uuidv5 } from "uuid";
import { getDb } from "@/lib/db/client";
import type { AccountRow } from "@/lib/db/schema";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { todayIso } from "@/lib/repos/ids";

/**
 * Namespace de UUID v5 de PERZE. Es una constante fija: cambiarla cambiaría el id de todos los
 * pasivos ya creados (y dos dispositivos dejarían de converger a la misma fila). No es un secreto.
 */
export const PERZE_UUID_NAMESPACE = "2261aad4-d061-461f-9e49-1d638451dfb1";

/**
 * Excepción acotada a "IDs en el cliente = UUID v7" (`CLAUDE.md`): los pasivos de Facturación
 * usan v5 para que dos dispositivos offline creen la MISMA fila y el 23505 sea éxito, en vez de
 * dejar dos pasivos duplicados. Un pasivo de impuesto por (hogar, moneda).
 */
export function taxLiabilityId(householdId: string, currency: string): string {
  return uuidv5(`invoice-tax:${householdId}:${currency}`, PERZE_UUID_NAMESPACE);
}

/** Un pasivo de la parte del socio por (socio, moneda). */
export function partnerLiabilityId(partnerId: string, currency: string): string {
  return uuidv5(`invoice-partner:${partnerId}:${currency}`, PERZE_UUID_NAMESPACE);
}

/** El id determinista apunta a una fila de OTRO hogar o que no es un pasivo: nunca se toma como propia. */
export class LiabilityAccountOwnershipError extends Error {
  constructor(readonly accountId: string) {
    super(`La cuenta ${accountId} ya existe en el servidor, pero no es un pasivo de Facturación de este hogar y esta moneda: no se sincroniza.`);
    this.name = "LiabilityAccountOwnershipError";
  }
}

/**
 * Tras un 23505 al crear un pasivo con id determinista, la fila que ya existe en el servidor tiene que
 * ser un pasivo (`kind = 'payable'`) de ESTE hogar y de la misma moneda para tomarlo como éxito
 * (pendiente de seguridad de #065: el id v5 es predecible, y sin este chequeo alguien podría ocupar el id
 * de un pasivo ajeno). `sync-worker` lo llama con la fila existente; `null` o cualquier diferencia = error.
 */
export function assertLiabilityRowSameHousehold(
  serverRow: { household_id?: unknown; kind?: unknown; currency_code?: unknown } | null,
  expected: { householdId: string; currencyCode: string },
  accountId: string
): void {
  if (serverRow === null || serverRow.household_id !== expected.householdId || serverRow.kind !== "payable" || serverRow.currency_code !== expected.currencyCode) {
    throw new LiabilityAccountOwnershipError(accountId);
  }
}

export type EnsureLiabilityAction = "created" | "unarchived" | "restored" | "existing";

export interface EnsureLiabilityParams {
  /** `taxLiabilityId(...)` o `partnerLiabilityId(...)`. */
  id: string;
  householdId: string;
  /** Quien cobra. */
  ownerId: string;
  /** Ya localizado: el nombre de cara al usuario no se hardcodea acá. */
  name: string;
  currencyCode: string;
  countryCode: string | null;
}

/**
 * C07 — busca el pasivo por id y nunca hace un `add` a ciegas (un `add` sobre una fila archivada o
 * soft-borrada aborta toda la transacción del cobro con ConstraintError):
 *  - no existe → lo crea;
 *  - soft-borrado (versión vieja u otro camino) → lo restaura, y si estaba archivado también lo desarchiva;
 *  - archivado → lo desarchiva;
 *  - vivo → no escribe nada.
 * Debe correr dentro de una transacción Dexie que declare `accounts` y `outbox`.
 */
export async function ensureLiabilityAccount(params: EnsureLiabilityParams): Promise<{ account: AccountRow; action: EnsureLiabilityAction }> {
  const { id, householdId, ownerId, name, currencyCode, countryCode } = params;
  const db = getDb();
  const existing = await db.accounts.get(id);

  if (!existing) {
    const account = await accountsRepo.create({
      id,
      householdId,
      ownerId,
      name,
      kind: "payable",
      institutionId: null,
      countryCode,
      currencyCode,
      openingBalance: 0n,
      openingDate: todayIso(),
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
      createdBy: ownerId,
    });
    return { account, action: "created" };
  }

  if (existing.householdId !== householdId || existing.kind !== "payable") throw new LiabilityAccountOwnershipError(id);

  if (existing.deletedAt !== null) {
    await accountsRepo.restore(id);
    if (existing.archivedAt !== null) await accountsRepo.unarchive(id);
    return { account: (await db.accounts.get(id))!, action: "restored" };
  }
  if (existing.archivedAt !== null) {
    await accountsRepo.unarchive(id);
    return { account: (await db.accounts.get(id))!, action: "unarchived" };
  }
  return { account: existing, action: "existing" };
}
