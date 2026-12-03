"use client";

import { useQuery } from "@tanstack/react-query";
import { fxRepo } from "@/lib/repos/fx-repo";
import { todayIso } from "@/lib/repos/ids";

/**
 * Rate sugerido entre dos monedas — usado por `AmountStep` para mostrar
 * `FxEditor` en una transferencia entre cuentas de distinta moneda. Misma
 * resolución que cualquier otra parte de la app (`fxRepo.resolve`):
 * override manual → cotización del día → última conocida → `pending`.
 *
 * #018: `date` (default hoy) es la fecha del movimiento — el override de un
 * día no rige en otro — y `scope: "credit_card"` pide además la tasa de
 * tarjeta de ese día (solo para la primera conversión de una cuenta
 * tarjeta; nunca para patrimonio ni otras cuentas).
 */
export function useSuggestedFxRate(
  householdId: string | undefined,
  base: string | undefined,
  quote: string | undefined,
  opts: { date?: string | undefined; scope?: "credit_card" | undefined } = {},
) {
  const date = opts.date ?? todayIso();
  const scope = opts.scope;
  return useQuery({
    queryKey: ["fx-suggested-rate", householdId, base, quote, date, scope ?? "all"],
    queryFn: () => fxRepo.resolve({ householdId: householdId!, base: base!, quote: quote!, date, ...(scope ? { scope } : {}) }),
    enabled: !!householdId && !!base && !!quote && base !== quote,
  });
}
