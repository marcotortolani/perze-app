"use client";

import { useQueries } from "@tanstack/react-query";
import { fxPairKey } from "@/lib/analytics/goal-progress";
import type { ScaledRate } from "@/lib/fx/rate";
import { fxRepo } from "@/lib/repos/fx-repo";
import { todayIso } from "@/lib/repos/ids";

export interface FxPair {
  from: string;
  to: string;
}

export interface LiveFxRates {
  /** Clave `fxPairKey(from, to)`; `null` = consultado y sin cotización. Un par ausente aún no respondió. */
  rates: ReadonlyMap<string, ScaledRate | null>;
  isPending: boolean;
}

/**
 * TEC-10 / UX-04 — cotización de HOY para un saldo actual (no un movimiento),
 * una query por par distinto: 5 metas sobre cuentas USD hacen una sola
 * consulta. Lista, detalle y creación comparten cache por la misma key.
 *
 * `networkMode: "always"`: `fxRepo.resolve` no necesita red para responder
 * (sirve el cache de Dexie o `null`), así que sin esto una query offline
 * quedaría en `paused` sin datos. `staleTime: 0` + `refetchOnMount: true`
 * pisan el default global para que, tras cargar la cotización en
 * `/currencies`, no quede un `null` viejo; recalcular lee Dexie y solo va a
 * la red si está `pending` o venció el TTL.
 */
export function useLiveFxRates(householdId: string | undefined, pairs: readonly FxPair[]): LiveFxRates {
  const unique = [...new Map(pairs.filter((p) => p.from !== p.to).map((p) => [fxPairKey(p.from, p.to), p])).values()];

  return useQueries({
    queries: unique.map(({ from, to }) => ({
      queryKey: ["live-fx-rate", householdId, from, to],
      queryFn: async (): Promise<ScaledRate | null> => {
        const resolution = await fxRepo.resolve({ householdId: householdId!, base: from, quote: to, date: todayIso(), liveRecalc: true });
        return resolution.rate ?? null;
      },
      enabled: !!householdId,
      networkMode: "always" as const,
      staleTime: 0,
      refetchOnMount: true,
    })),
    combine: (results): LiveFxRates => {
      const rates = new Map<string, ScaledRate | null>();
      results.forEach((r, i) => {
        const pair = unique[i];
        if (pair && r.data !== undefined) rates.set(fxPairKey(pair.from, pair.to), r.data);
      });
      return { rates, isPending: results.some((r) => r.isPending) };
    },
  });
}
