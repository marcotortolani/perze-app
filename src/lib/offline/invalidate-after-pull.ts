import type { QueryClient } from "@tanstack/react-query";
import type { PullResult } from "./pull";

/**
 * Qué refrescar después de un pull. Corre en cada tick de `use-sync-loop.ts`
 * (cada 30 s) y en cada evento de Realtime, así que el caso normal —nadie
 * cambió nada— tiene que ser barato.
 *
 * - **Hubo novedad** (`transactions`, `prunedTotal` o `changedTables` > 0, o el
 *   ciclo subió cambios locales): se invalida todo salvo `NEVER_TOUCHED_BY_PULL`.
 * - **No hubo novedad:** se saltean además las claves de `COMPARED_BY_PULL`. El
 *   resto se sigue refrescando porque el pull no sabe si cambió: lecturas
 *   directas al servidor (deudas, repartos, resúmenes) y cotizaciones.
 *
 * Los `count` de las tablas de fetch completo NO son señal de nada: dicen
 * cuántas filas hay en el servidor, no cuántas cambiaron.
 */
const NEVER_TOUCHED_BY_PULL: readonly (readonly unknown[])[] = [
  ["household", "current"],
  // Household switcher (PR 3) — lista remota de TODOS los households del
  // usuario, no una tabla que `pullFromRemote` sincronice.
  ["households", "mine"],
  ["auth"],
  ["asset-classes"],
  ["portfolios"],
  ["instruments"],
];

/**
 * Consultas que salen SOLO de tablas de Dexie que `pullFromRemote` compara fila
 * por fila. Agregar una clave acá exige que su tabla esté en esa comparación;
 * si no, los cambios de otro dispositivo no se verían.
 */
const COMPARED_BY_PULL: readonly (readonly unknown[])[] = [
  ["transactions"],
  ["transaction"],
  ["transaction-tags"],
  ["recurring-occurrences"],
  ["recurring-rule-history"],
  ["recurring-rules"],
  ["accounts"],
  ["account"],
  ["account-groups"],
  ["categories"],
  ["tags"],
  ["payees"],
  ["budgets"],
  ["goals"],
  ["categorization-rules"],
  ["household-members"],
  ["trades"],
  ["trade"],
];

function matchesPrefix(queryKey: readonly unknown[], prefix: readonly unknown[]): boolean {
  return prefix.every((segment, i) => queryKey[i] === segment);
}

const matchesAny = (queryKey: readonly unknown[], prefixes: readonly (readonly unknown[])[]) => prefixes.some((prefix) => matchesPrefix(queryKey, prefix));

/** `pushed`: este ciclo subió cambios, y el push también marca filas locales (rechazos, conflictos). */
export function invalidateAfterPull(queryClient: QueryClient, result: PullResult, { pushed = false }: { pushed?: boolean } = {}): void {
  const changed = pushed || result.transactions > 0 || result.prunedTotal > 0 || result.changedTables > 0;
  const skipped = changed ? NEVER_TOUCHED_BY_PULL : [...NEVER_TOUCHED_BY_PULL, ...COMPARED_BY_PULL];

  void queryClient.invalidateQueries({ predicate: (query) => !matchesAny(query.queryKey, skipped) });
}

/**
 * Un pull que falla a mitad de camino pudo haber escrito en Dexie antes del
 * error, y el siguiente ya no ve esas filas como novedad. Se refresca lo local;
 * lo remoto no, porque lo más probable es que no haya red.
 */
export function invalidateAfterFailedPull(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ predicate: (query) => matchesAny(query.queryKey, COMPARED_BY_PULL) });
}
