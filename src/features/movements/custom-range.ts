import { formatDateShort, type Locale } from "@/i18n/formatting";
import { localMidnightIso } from "./calendar-scope";

/**
 * Rango personalizado del filtro Período (#123).
 *
 * Vive en la URL: `range=custom` + `from`/`to`. El param explícito es lo que lo distingue de un día
 * del calendario (`from`/`to` de un solo día) o de un período del Historial, que usan los mismos
 * `from`/`to`; sin él, armar "Desde" = "Hasta" se leía como día de calendario y desarmaba el rango.
 *
 * Cada extremo es opcional: solo Desde = desde ese día sin tope (hasta hoy y lo fechado a futuro);
 * solo Hasta = sin inicio hasta ese día. La UI trabaja en días calendario inclusivos ("YYYY-MM-DD");
 * la URL guarda lo que entiende el filtro de la lista: medianoche LOCAL de `from` y medianoche LOCAL
 * del día SIGUIENTE a `to` (límite exclusivo), siempre vía `localMidnightIso` para no correrse el huso.
 */
export const CUSTOM_RANGE_PARAM = "range";
export const CUSTOM_RANGE_VALUE = "custom";

export interface DayRange {
  /** `"YYYY-MM-DD"`, inclusivo; `null` = sin inicio. */
  from: string | null;
  /** `"YYYY-MM-DD"`, inclusivo; `null` = sin fin (hasta hoy). */
  to: string | null;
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
export function orderDayRange(a: string, b: string): { from: string; to: string } {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** Cambia un extremo y, si los dos quedan puestos, los ordena. */
export function withEdge(range: DayRange | null, edge: "from" | "to", day: string): DayRange {
  const next: DayRange = { from: range?.from ?? null, to: range?.to ?? null, [edge]: day };
  return next.from !== null && next.to !== null ? orderDayRange(next.from, next.to) : next;
}

/**
 * Días inclusivos → params `from`/`to` de la URL (sin la clave del extremo abierto). `null` si algún
 * día puesto no es válido o si no hay ningún extremo.
 */
export function dayRangeToParams(range: DayRange): { from?: string; to?: string } | null {
  if (range.from === null && range.to === null) return null;
  const f = range.from === null ? null : parseDay(range.from);
  const t = range.to === null ? null : parseDay(range.to);
  if ((range.from !== null && !f) || (range.to !== null && !t)) return null;
  const ordered = f && t ? orderDayRange(range.from!, range.to!) : range;
  const fp = ordered.from === null ? null : parseDay(ordered.from)!;
  const tp = ordered.to === null ? null : parseDay(ordered.to)!;
  return { ...(fp && { from: localMidnightIso(fp[0], fp[1], fp[2]) }), ...(tp && { to: localMidnightIso(tp[0], tp[1], tp[2] + 1) }) };
}

/**
 * Inversa de `dayRangeToParams`, extremo por extremo: un param ausente o ilegible es un extremo
 * abierto. `null` si no queda ninguno (no hay rango que mostrar).
 */
export function dayRangeFromParams(from: string | null | undefined, to: string | null | undefined): DayRange | null {
  const start = from ? new Date(from) : null;
  const end = to ? new Date(to) : null;
  const fromDay = start && !Number.isNaN(start.getTime()) ? dayKey(start) : null;
  const toDay = end && !Number.isNaN(end.getTime()) ? dayKey(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1)) : null;
  if (fromDay === null && toDay === null) return null;
  return fromDay !== null && toDay !== null ? orderDayRange(fromDay, toDay) : { from: fromDay, to: toDay };
}

/**
 * "3 mar – 20 jun" si los dos extremos son del año en curso; con año en los dos si alguno no lo es
 * ("3 mar 2025 – 20 jun 2025"): un solo año suelto dejaría ambiguo el otro extremo. Un extremo
 * abierto se escribe con las palabras que recibe en `open` ("Desde 3 mar" / "Hasta 20 jun").
 */
export function formatDayRange(locale: Locale, range: DayRange, currentYear: number, open: { since: (d: string) => string; until: (d: string) => string }): string {
  const years = [range.from, range.to].flatMap((d) => (d ? [Number(d.slice(0, 4))] : []));
  const withYear = years.some((y) => y !== currentYear);
  const fmt = (day: string) => {
    const parsed = parseDay(day);
    if (!parsed) return day;
    const date = new Date(parsed[0], parsed[1], parsed[2]);
    return withYear ? `${formatDateShort(locale, date)} ${parsed[0]}` : formatDateShort(locale, date);
  };
  if (range.from !== null && range.to !== null) return `${fmt(range.from)} – ${fmt(range.to)}`;
  if (range.from !== null) return open.since(fmt(range.from));
  return open.until(fmt(range.to!));
}

/** Un solo día con la misma regla del año, para las filas Desde/Hasta. */
export function formatDayWithYear(locale: Locale, day: string, currentYear: number): string {
  const parsed = parseDay(day);
  if (!parsed) return day;
  const [y, m, d] = parsed;
  const date = new Date(y, m, d);
  return y === currentYear ? formatDateShort(locale, date) : `${formatDateShort(locale, date)} ${y}`;
}
