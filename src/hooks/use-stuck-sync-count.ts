"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/lib/db/client";
import type { OutboxEntryRow } from "@/lib/db/schema";

/**
 * #061 — cambios que NO subieron y esperan al usuario: entradas `dead` de cualquier tabla más las
 * `conflict` de tablas que no son `transactions` (los conflictos de `transactions` ya los cuenta
 * `useConflicts`, así que sumarlos acá los duplicaría en el aviso).
 *
 * El outbox no lleva `householdId`: se filtra por el del payload cuando viene y, si no viene, la
 * entrada se cuenta igual (Dexie es por usuario; en multi-hogar puede sumar entradas de otro hogar
 * del mismo usuario, y es aceptable: siguen siendo suyas). `undefined` mientras Dexie lee.
 */
export function isStuckEntry(e: OutboxEntryRow, householdId: string | undefined): boolean {
  const stuck = e.status === "dead" || (e.status === "conflict" && e.table !== "transactions");
  if (!stuck) return false;
  const entryHousehold = (e.payload as { householdId?: unknown } | null)?.householdId;
  return !householdId || typeof entryHousehold !== "string" || entryHousehold === householdId;
}

export function useStuckSyncCount(householdId: string | undefined): number | undefined {
  return useLiveQuery(
    async () => (await getDb().outbox.where("status").anyOf("dead", "conflict").toArray()).filter((e) => isStuckEntry(e, householdId)).length,
    [householdId]
  );
}
