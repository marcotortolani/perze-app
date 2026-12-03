/**
 * D10 — la fecha "de hoy" del usuario, no la de UTC. `new Date().toISOString()
 * .slice(0, 10)` (el bug original, repetido en 14 sitios) toma el día en UTC:
 * para alguien en UTC−3, todo lo cargado entre las 21:00 y las 00:00 local
 * queda fechado "mañana" — cae en el período equivocado en los cortes de
 * mes y el snapshot de FX se pide para una fecha sin cotización.
 *
 * `Intl.DateTimeFormat` con la zona horaria real del dispositivo (o una
 * explícita, para tests) da el día calendario correcto sin arrastrar una
 * dependencia de fechas nueva.
 */
export function todayIso(timeZone?: string): string {
  return localDayIso(new Date(), timeZone);
}

/**
 * El día calendario (YYYY-MM-DD) de un instante en el huso del dispositivo (o uno explícito, para tests).
 * Para derivar "el día" de un timestamp guardado en UTC: `iso.slice(0, 10)` toma el día en UTC y se
 * equivoca entre las 21:00 y las 00:00 locales en cualquier huso negativo (mismo bug que explica `todayIso`).
 */
export function localDayIso(instant: string | Date, timeZone?: string): string {
  const tz = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(typeof instant === "string" ? new Date(instant) : instant);
  const byType = Object.fromEntries(parts.map((p) => [p.type, p.value])) as Record<string, string>;
  return `${byType.year}-${byType.month}-${byType.day}`;
}
