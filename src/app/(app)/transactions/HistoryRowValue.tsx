import { Amount } from "@/design-system";
import { money } from "@/lib/money/money";
import type { HistoryViewMode } from "@/lib/analytics/history-series";

/** Texto del balance por signo, mismo matiz que `DivergingBar` (aqua / naranja). Clases completas para que Tailwind las vea. */
export const BALANCE_TONE = {
  positive: "text-[color:var(--diverge-aqua-3)] dark:text-[color:var(--diverge-aqua-1)]",
  negative: "text-[color:var(--diverge-orange-3)] dark:text-[color:var(--diverge-orange-1)]",
} as const;

export interface HistoryRowValueProps {
  view: HistoryViewMode;
  value: bigint;
  currency: string;
}

/**
 * Monto de una fila de período del Historial (#118). Ingresos en aqua (regla de polaridad), egresos en
 * tinta neutra, balance con el color de su barra. Nunca `--money-positive`/`--money-negative-emphasis`:
 * verde/rojo son del home.
 */
export function HistoryRowValue({ view, value, currency }: HistoryRowValueProps) {
  if (view === "income") return <Amount value={money(value, currency)} size="body" polarity="positive" tabular />;
  if (view === "expense") return <Amount value={money(-value, currency)} size="body" polarity="neutral" tabular />;
  // Los tokens de barra (`-2`) no dan AA como texto en claro (~3,8:1): tinta oscura (`-3`, 6,5:1) en claro
  // y clara (`-1`, 8,3:1) en oscuro, mismo matiz. El signo repite el significado: el color nunca va solo. Cero, neutro.
  const tone = value > 0n ? BALANCE_TONE.positive : value < 0n ? BALANCE_TONE.negative : null;
  const amount = <Amount value={money(value, currency)} size="body" polarity="neutral" tabular style={tone ? { color: "inherit" } : undefined} />;
  return tone ? <span className={tone}>{amount}</span> : amount;
}
