import { periodStartFor } from "./calendar-scope";
import { CUSTOM_RANGE_PARAM, CUSTOM_RANGE_VALUE, dayRangeFromParams } from "./custom-range";
import type { DatePreset } from "./MovementsFiltersSheet";

export interface EffectiveDateRangeInput {
  params: Pick<URLSearchParams, "get">;
  preset: DatePreset;
  now: Date;
  periodStartDay: number;
}

/**
 * El rango de fecha que la lista de movimientos aplica: rango personalizado (`range=custom`, extremos
 * opcionales) > `from`/`to` de la URL (calendario, historial, home) > preset del sheet. Lo comparten la
 * lista y el panel Por categoría (#133) para que sumen el mismo conjunto. `to` es exclusivo.
 */
export function effectiveDateRange({ params, preset, now, periodStartDay }: EffectiveDateRangeInput): { from?: string; to?: string } {
  const from = params.get("from");
  const to = params.get("to");
  const custom = params.get(CUSTOM_RANGE_PARAM) === CUSTOM_RANGE_VALUE && dayRangeFromParams(from, to) !== null;
  // Sin rango personalizado, un `to` suelto no alcanza: manda el preset.
  if (custom || from) return { ...(from !== null && { from }), ...(to !== null && { to }) };
  return periodStartFor(preset, now, periodStartDay);
}
