/** Un día calendario antes de `iso` (`YYYY-MM-DD`), en UTC — mismo criterio D10 que `todayIso()`: nunca resta sobre una hora local que pueda cruzar el día. */
export function dayBefore(iso: string): string {
  const d = new Date(`${iso}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
