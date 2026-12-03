import { invertRate, type ScaledRate } from "./rate";

export type OverrideScope = "all" | "credit_card";

/** Un override (general o de tarjeta) en la forma que necesita la regla de desempate. */
export interface PickableOverride {
  /** Se compara como string en el último desempate, igual que `uuid` en SQL. */
  id: string;
  base: string;
  quote: string;
  rate: ScaledRate;
  /** `YYYY-MM-DD`. */
  validFrom: string;
  /** `null` = vigente sin fin; `validTo < validFrom` = anulado. */
  validTo: string | null;
  scope: OverrideScope;
  /** ISO en cualquier formato (`…Z` local o `…+00:00` del servidor): se compara con `Date.parse`. */
  createdAt: string;
}

export interface PickedOverride {
  id: string;
  /** En la dirección pedida (`from → to`), ya invertida si la fila estaba guardada al revés. */
  rate: ScaledRate;
  scope: OverrideScope;
}

/**
 * #018 — espejo en TypeScript de `public.fx_override_rate` (SQL), la ÚNICA
 * regla de desempate de overrides de FX: el cron, `/api/fx` y el cliente
 * tienen que elegir la misma fila. Se prueba con el fixture compartido
 * (`__fixtures__/override-resolution-cases.ts`), el mismo del pgTAP 35.
 *
 * Candidatas: el par en cualquiera de las dos direcciones, `rate > 0`,
 * vigentes en `day`, con `scope` en (`'all'`, `scope`). Orden: alcance
 * específico primero (solo si se pide uno distinto de `'all'`), después
 * `validFrom` desc, `createdAt` desc, `id` desc.
 */
export function pickOverride(
  rows: readonly PickableOverride[],
  query: { from: string; to: string; day: string; scope: OverrideScope },
): PickedOverride | null {
  const { from, to, day, scope } = query;
  const candidates = rows.filter(
    (r) =>
      ((r.base === from && r.quote === to) || (r.base === to && r.quote === from)) &&
      r.rate > 0n &&
      r.validFrom <= day &&
      (r.validTo === null || r.validTo >= day) &&
      (r.scope === "all" || r.scope === scope),
  );
  if (candidates.length === 0) return null;

  const specific = (r: PickableOverride) => (scope !== "all" && r.scope === scope ? 1 : 0);
  const sorted = [...candidates].sort((a, b) => {
    if (specific(a) !== specific(b)) return specific(b) - specific(a);
    if (a.validFrom !== b.validFrom) return a.validFrom < b.validFrom ? 1 : -1;
    const byCreated = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (byCreated !== 0) return byCreated;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
  const winner = sorted[0]!;
  return {
    id: winner.id,
    // Inversa half-even; `fx_override_rate` (SQL) usa `round()` half-up. Solo difieren en un
    // empate exacto en el decimal 13 (1 unidad en el 12.º): ver docs/01-arquitectura-datos.md § 2.6.
    rate: winner.base === from ? winner.rate : invertRate(winner.rate),
    scope: winner.scope,
  };
}
