"use client";

import { useQuery } from "@tanstack/react-query";
import { computeNetWorth, LIABILITY_ACCOUNT_KINDS, type NetWorthAccountInput, type NetWorthResult } from "@/lib/analytics/balances";
import { computeInvestmentsValue } from "@/lib/investments/net-worth-value";
import { convert } from "@/lib/fx/rate";
import { fxRepo } from "@/lib/repos/fx-repo";
import type { Money } from "@/lib/money/money";
import { todayIso } from "@/lib/repos/ids";
import type { AccountRow } from "@/lib/db/schema";

/** Mismo valor que el `staleTime` global de `providers.tsx`. */
const DEFAULT_STALE_MS = 5 * 60 * 1000;

/** Fuentes opcionales del patrimonio (módulos aparte de las cuentas) que pueden fallar al cargar. */
export type NetWorthSource = "investments";

export type NetWorthWithSources = NetWorthResult & {
  /** Fuentes que fallaron y NO están sumadas en `netWorth` — la UI avisa en vez de mostrar un total que parece completo. */
  unavailableSources: NetWorthSource[];
};

/**
 * Patrimonio neto reactivo: junta las cotizaciones que hagan falta (una por
 * moneda distinta a la base) y arma un `convert` síncrono para
 * `computeNetWorth` — `fxRepo.resolve` es async, así que se resuelve todo
 * antes, no dentro del loop puro de `lib/analytics/balances`.
 *
 * `investmentsEnabled` (`household.enabledModules.includes("investments")`,
 * chequeo obligatorio de CLAUDE.md antes de tocar cualquier cosa del
 * módulo): sin el módulo prendido, el patrimonio neto no suma posiciones —
 * ni siquiera las consulta, para no pagar el costo de fetchearlas en un
 * household que nunca las usó.
 *
 * REC-02: si la carga de inversiones falla (REST caído, 401, sin red), el
 * patrimonio se calcula SOLO con las cuentas y `unavailableSources` lo
 * declara. Antes la query entera quedaba en error y los consumidores caían
 * a `0` (analytics) o a un Home sin cifra. Mientras carga sigue sin `data`
 * (skeleton): un 0 transitorio sería igual de engañoso.
 */
export function useNetWorth(householdId: string | undefined, baseCurrency: string | undefined, accounts: AccountRow[], investmentsEnabled = false) {
  const currencies = [...new Set(accounts.map((a) => a.currencyCode))].filter((c) => c !== baseCurrency).sort();

  return useQuery({
    queryKey: ["net-worth", householdId, baseCurrency, currencies, accounts.map((a) => `${a.id}:${a.currentBalance}`), investmentsEnabled],
    // Fase 3 del plan de fluidez — la key incluye el saldo de cada cuenta,
    // así que cada cambio de saldo arma una entrada de cache nueva; con el
    // `gcTime` largo del resto de la app (24h) esas entradas viejas nunca
    // se vuelven a pedir y solo se acumulan. `gcTime` corto acá, propio de
    // esta query, en vez de tocar el default global.
    gcTime: 5 * 60 * 1000,
    // Un resultado degradado (falta una fuente) no puede quedar como bueno
    // durante el `staleTime` global de 5 min: con 0 se vuelve a pedir al
    // montar o al recuperar el foco, y se recupera solo cuando la fuente vuelve.
    staleTime: (q) => ((q.state.data?.unavailableSources.length ?? 0) > 0 ? 0 : DEFAULT_STALE_MS),
    queryFn: async (): Promise<NetWorthWithSources> => {
      const date = todayIso();
      const rates = new Map<string, bigint | null>();
      await Promise.all(
        currencies.map(async (currency) => {
          const resolution = await fxRepo.resolve({ householdId: householdId!, base: currency, quote: baseCurrency!, date, liveRecalc: true });
          rates.set(currency, resolution.rate);
        })
      );

      const convertToBase = (amount: Money, toCurrency: string): Money | null => {
        const rate = rates.get(amount.currency);
        if (!rate) return null;
        return convert(amount, toCurrency, rate);
      };

      const inputs: NetWorthAccountInput[] = accounts.map((a) => ({
        id: a.id,
        currentBalance: a.currentBalance,
        currencyCode: a.currencyCode,
        includeInNetWorth: a.includeInNetWorth,
        isLiability: LIABILITY_ACCOUNT_KINDS.has(a.kind),
      }));

      const unavailableSources: NetWorthSource[] = [];
      let investments: Awaited<ReturnType<typeof computeInvestmentsValue>> | null = null;
      if (investmentsEnabled) {
        try {
          investments = await computeInvestmentsValue(householdId!, baseCurrency!);
        } catch {
          unavailableSources.push("investments");
        }
      }

      const result = computeNetWorth({ accounts: inputs, baseCurrency: baseCurrency!, convert: convertToBase, ...(investments ? { investmentsValue: investments.value } : {}) });
      return { ...result, unavailableSources };
    },
    enabled: !!householdId && !!baseCurrency && accounts.length > 0,
  });
}
