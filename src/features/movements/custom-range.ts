import { formatDateShort, type Locale } from "@/i18n/formatting";
import { localMidnightIso } from "./calendar-scope";

/**
 * Rango personalizado del filtro Período (#123).
 *
 * Vive en la URL como `from`/`to` (los mismos params que ya usan el calendario, el historial y los
 * deep links del home), así que sobrevive al recargar. La UI trabaja en días calendario inclusivos
 * ("YYYY-MM-DD" ambos); la URL guarda lo que entiende el filtro de la lista: medianoche LOCAL de
 * `from` y medianoche LOCAL del día SIGUIENTE a `to` (límite exclusivo). Las dos direcciones pasan
 * por `localMidnightIso`, para que no se corran el huso (UTC-3) respecto de `periodStartFor`.
 */
export interface DayRange {
  /** `"YYYY-MM-DD"`, inclusivo. */
  from: string;
  /** `"YYYY-MM-DD"`, inclusivo. */
  to: string;
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDay(day: string): [number, number, number] | null {
  const m = DAY_RE.exec(day);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const probe = new Date(y, mo, d);
  // `Date` normaliza 2026-02-31 a marzo: se rechaza en vez de aceptarlo en silencio.
  return probe.getFullYear() === y && probe.getMonth() === mo && probe.getDate() === d ? [y, mo, d] : null;
}

/**
 * Ordena los extremos: si el usuario elige un "Hasta" anterior al "Desde" (o al revés), se invierten
 * en vez de mostrar un error. Es reversible —se vuelve a tocar la fila— y evita un rango vacío.
 */
export function orderDayRange(a: string, b: string): DayRange {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** Días inclusivos → params `from`/`to` de la URL. `null` si algún día no es válido. */
export function dayRangeToParams(range: DayRange): { from: string; to: string } | null {
  const f = parseDay(range.from);
  const t = parseDay(range.to);
  if (!f || !t) return null;
  const { from, to } = orderDayRange(range.from, range.to);
  const [fy, fm, fd] = parseDay(from)!;
  const [ty, tm, td] = parseDay(to)!;
  return { from: localMidnightIso(fy, fm, fd), to: localMidnightIso(ty, tm, td + 1) };
}

/**
 * Inversa de `dayRangeToParams`: `null` si `from`/`to` faltan, no son fechas, están invertidos o no
 * son EXACTAMENTE medianoche local de un día y la del siguiente (un `to` a mitad de día no es un
 * rango de días). Así un param roto en la URL no rompe la pantalla: simplemente no hay chip.
 */
export function dayRangeFromParams(from: string | null | undefined, to: string | null | undefined): DayRange | null {
  if (!from || !to) return null;
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
  const range = { from: dayKey(start), to: dayKey(last) };
  if (range.from > range.to) return null;
  const params = dayRangeToParams(range);
  return params && params.from === from && params.to === to ? range : null;
}

/**
 * "3 mar – 20 jun" si los dos extremos son del año en curso; con año en los dos si alguno no lo es
 * ("3 mar 2025 – 20 jun 2025"): un solo año suelto dejaría ambiguo el otro extremo.
 */
export function formatDayRange(locale: Locale, range: DayRange, currentYear: number): string {
  const [fy, fm, fd] = parseDay(range.from) ?? [currentYear, 0, 1];
  const [ty, tm, td] = parseDay(range.to) ?? [currentYear, 0, 1];
  const withYear = fy !== currentYear || ty !== currentYear;
  const fmt = (y: number, m: number, d: number) => {
    const date = new Date(y, m, d);
    return withYear ? `${formatDateShort(locale, date)} ${y}` : formatDateShort(locale, date);
  };
  return `${fmt(fy, fm, fd)} – ${fmt(ty, tm, td)}`;
}

/** Un solo día con la misma regla del año, para las filas Desde/Hasta. */
export function formatDayWithYear(locale: Locale, day: string, currentYear: number): string {
  const parsed = parseDay(day);
  if (!parsed) return day;
  const [y, m, d] = parsed;
  const date = new Date(y, m, d);
  return y === currentYear ? formatDateShort(locale, date) : `${formatDateShort(locale, date)} ${y}`;
}
