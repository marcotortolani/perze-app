/**
 * Fecha de un movimiento en la captura ("Otra fecha"). Todo es aritmética de
 * día calendario ("YYYY-MM-DD"), no de instantes: se queda en UTC de punta a
 * punta (`Date.UTC` + getters/setters `UTC*`) por el mismo motivo que D10 —
 * mezclarlo con la hora local corre un día en cualquier huso negativo.
 */

/** Decisión de Marco (2026-12-02): futuro hasta hoy + 31 días; el pasado no tiene límite. */
export const MAX_FUTURE_DAYS = 31;

const STRIP_SPAN = 3;

function parse(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

export function addDaysIso(iso: string, days: number): string {
  const date = new Date(parse(iso));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function maxAllowedIso(todayIso: string): string {
  return addDaysIso(todayIso, MAX_FUTURE_DAYS);
}

// Comparar strings ISO "YYYY-MM-DD" es comparar fechas: el orden léxico coincide.
export function isDateAllowed(iso: string, todayIso: string): boolean {
  return iso <= maxAllowedIso(todayIso);
}

export function isFutureDate(iso: string, todayIso: string): boolean {
  return iso > todayIso;
}

/** Mediodía UTC: medianoche UTC caería en el día anterior en cualquier huso negativo. */
export function toNoonUtcIso(iso: string): string {
  return `${iso}T12:00:00.000Z`;
}

/**
 * Días de la tira: ±3 alrededor de hoy. Si la fecha elegida cae fuera, se suma
 * (ordenada) en vez de recentrar, así "Hoy" sigue a un toque.
 */
export function stripDays(selectedIso: string, todayIso: string): string[] {
  const days = Array.from({ length: STRIP_SPAN * 2 + 1 }, (_, i) => addDaysIso(todayIso, i - STRIP_SPAN));
  if (days.includes(selectedIso)) return days;
  return [...days, selectedIso].sort();
}

/** `month` = "YYYY-MM". */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

/** El pasado no tiene tope; el futuro llega hasta el mes que contiene hoy + 31. */
export function canGoToMonth(month: string, todayIso: string): boolean {
  return month <= maxAllowedIso(todayIso).slice(0, 7);
}
