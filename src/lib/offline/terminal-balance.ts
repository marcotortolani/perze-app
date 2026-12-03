import { getDb } from "../db/client";

/**
 * TEC-05 — marca, por movimiento, en qué cuentas el pull ya pisó el saldo
 * local con el del servidor MIENTRAS la entrada del outbox estaba en un
 * estado terminal (`dead`/`conflict`). Esa mutación nunca llegó al servidor,
 * así que el saldo pisado ya NO incluye su efecto optimista: revertirlo otra
 * vez (descartar) o sumar el de la fila del servidor (adoptarla) lo
 * descuadra. Vive en `meta` (Dexie) para que funcione offline, sin depender
 * de un `refreshAccounts` posterior. Sin marca = el saldo todavía lleva el
 * efecto local y el comportamiento de siempre es el correcto.
 */
export function terminalOverwrittenKey(entityId: string): string {
  return `terminalOverwritten:${entityId}`;
}

/** Sin transacción propia: el caller decide si la abre (necesita `db.meta` en sus tablas). */
export async function readOverwrittenAccounts(entityId: string): Promise<Set<string>> {
  const row = await getDb().meta.get(terminalOverwrittenKey(entityId));
  return new Set(Array.isArray(row?.value) ? (row.value as string[]) : []);
}

export async function markOverwrittenAccounts(entityId: string, accountIds: Iterable<string>): Promise<void> {
  const merged = await readOverwrittenAccounts(entityId);
  for (const id of accountIds) merged.add(id);
  if (merged.size === 0) return;
  await getDb().meta.put({ key: terminalOverwrittenKey(entityId), value: [...merged] });
}

export async function clearOverwrittenAccounts(entityId: string): Promise<void> {
  await getDb().meta.delete(terminalOverwrittenKey(entityId));
}
