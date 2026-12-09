import { formatDateShort, formatMonthShort, formatMonthYearHeading, type Locale } from "@/i18n/formatting";
import type { HistoryPeriod } from "@/lib/analytics/history-series";

/**
 * Nombre de un período del household (#116). Con cierre el 1 es el mes ("Diciembre 2026");
 * con otro día es el rango completo ("25 nov – 24 dic"), porque el nombre del mes de inicio
 * sería ambiguo para quien cierra a mitad de mes.
 */
export function periodLabel(locale: Locale, period: Pick<HistoryPeriod, "start" | "end">, periodStartDay: number): string {
  if (periodStartDay === 1) return formatMonthYearHeading(locale, period.start);
  // `end` es exclusivo: el último día del período es el anterior.
  const lastDay = new Date(period.end.getFullYear(), period.end.getMonth(), period.end.getDate() - 1);
  return `${formatDateShort(locale, period.start)} – ${formatDateShort(locale, lastDay)}`;
}

/** Etiqueta corta del eje del gráfico: el mes de inicio del período. */
export function periodAxisLabel(locale: Locale, period: Pick<HistoryPeriod, "start">): string {
  return formatMonthShort(locale, period.start);
}
