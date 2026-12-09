import type { routing } from "./routing";
import type { NumberLocale } from "@/lib/money/parse";
import { currentSeparators } from "@/lib/money/number-format";
import type { DateFormatPref } from "@/stores/format-preferences-store";

export type Locale = (typeof routing.locales)[number];

const NUMBER_LOCALE_BY_UI_LOCALE: Record<Locale, NumberLocale> = {
  es: "es-UY",
  en: "en-US",
  pt: "pt-BR",
};

/** Mapea el idioma de la UI al locale numérico que usa `lib/money` para separadores y `Intl.NumberFormat`. */
export function numberLocaleForUiLocale(locale: Locale): NumberLocale {
  return NUMBER_LOCALE_BY_UI_LOCALE[locale];
}

/**
 * Separador decimal — por default deriva del locale ("," en es/pt, "." en
 * en), pero Ajustes → Formato deja fijarlo sin importar el idioma. Lee el
 * store con `getState()` (no un hook): esta función la llaman ~20 lugares
 * fuera de componentes (helpers de parseo/keypad), así que hacerla
 * reactiva pediría convertir todos esos call sites en hooks para un ajuste
 * que se toca una vez y no cambia mientras se mira la misma pantalla.
 * Nunca toca cómo se guarda un monto — solo el carácter que se muestra/
 * que el keypad entiende como decimal.
 */
export function decimalSeparatorForLocale(locale: Locale): string {
  return currentSeparators(numberLocaleForUiLocale(locale) !== "en-US").decimal;
}

/**
 * Utilidades puras de fecha ligadas al locale explícito — para usar desde
 * Client/Server Components fuera del árbol de `next-intl` (loops, listas)
 * pásale el locale de `useLocale()`/`getLocale()`. Dentro de JSX que ya
 * tiene acceso a next-intl, preferir `useFormatter()`/`getFormatter()` de
 * `next-intl` en vez de agregar acá una envoltura redundante.
 */

export function formatWeekdayNarrow(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(date);
}

export function formatDateShort(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(date);
}

/**
 * Día de la semana y mes ABREVIADOS: "mié, 5 ago" · "Wed, Aug 5" · "qua., 5 de ago.".
 *
 * Existe para los lugares donde hace falta el día de la semana pero no hay
 * ancho para escribirlo entero. El caso que lo pidió es el chip de alcance del
 * calendario: con `formatDateLong` decía "miércoles, 5 de agosto", se partía
 * en dos renglones y quedaba más alto que los chips de al lado — en un iPhone
 * SE directamente roto.
 *
 * La abreviatura la resuelve `Intl` por locale, no una tabla propia: cada
 * idioma corta distinto (es "mié", en "Wed", pt "qua.") y el orden de los
 * campos también cambia.
 */
export function formatDateMedium(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(date);
}

export function formatDateLong(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
}

export function formatMonthYear(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(date);
}

/** Mes abreviado ("dic") — para las etiquetas del eje de un gráfico por período (#116). */
export function formatMonthShort(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, { month: "short" }).format(date);
}

/** Mes abreviado + año ("dic 2026") — para el encabezado de la ventana del historial (#116). */
export function formatMonthYearShort(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, { month: "short", year: "numeric" }).format(date);
}

/**
 * Nombre de mes suelto, sin año — para selectores mes→mes que ya conocen el
 * año por otro lado (ej. un dropdown "Enero"…"Diciembre" dentro de un año ya
 * elegido). El año de referencia sale del reloj real (`new Date()`, día 15
 * a mediodía UTC para no cruzar de mes en ningún huso): antes cada call site
 * hardcodeaba un año fijo ("2026") solo para tener una fecha válida que
 * alimentar a `Intl`, lo que en unos años queda mostrando el mes correcto
 * pero es una trampa que ningún test detecta hasta que alguien lee el año.
 */
export function formatMonthName(locale: Locale, month1: number): string {
  return new Intl.DateTimeFormat(locale, { month: "long" }).format(
    new Date(Date.UTC(new Date().getUTCFullYear(), month1 - 1, 15, 12)),
  );
}

/**
 * Mes + año para encabezados de navegación ("Septiembre 2026"), sin el
 * conector narrativo de `formatMonthYear` ("septiembre de 2026" — correcto
 * en una oración, pero no en un título). `text-transform: capitalize` de
 * CSS capitaliza cada palabra del string, incluida la preposición "de" —
 * por eso la mayúscula de la primera letra se hace acá, a mano, sobre el
 * nombre del mes solo.
 */
export function formatMonthYearHeading(locale: Locale, date: Date): string {
  const month = new Intl.DateTimeFormat(locale, { month: "long" }).format(date);
  const capitalized = month.charAt(0).toUpperCase() + month.slice(1);
  return `${capitalized} ${date.getFullYear()}`;
}

/**
 * Fecha puramente numérica (día/mes/año), para las pocas pantallas que
 * hoy muestran una — el resto de la app usa fechas "narrativas" (nombre
 * de mes/día, `formatDateShort`/`formatDateLong` arriba) a propósito, y
 * esa elección de diseño no cambia con este ajuste. `pref === "locale"`
 * es el default de `Intl.DateTimeFormat` sin opciones (comportamiento
 * previo a que existiera el ajuste); las otras tres son formatos fijos,
 * sin importar el idioma de la UI — es lo que pide "elegir el formato",
 * no que dependa del idioma.
 */
export function formatNumericDate(locale: Locale, date: Date, pref: DateFormatPref = "locale"): string {
  if (pref === "locale") return new Intl.DateTimeFormat(locale).format(date);
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = String(date.getFullYear());
  if (pref === "mdy") return `${mm}/${dd}/${yyyy}`;
  if (pref === "ymd") return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Hora del día — sin ajuste propio en Ajustes → Formato (no hay 12h/24h
 * elegible hoy), así que deriva del locale de la UI vía `Intl`, nunca un
 * `getHours()`/`getMinutes()` armado a mano — mismo criterio que las
 * fechas "narrativas" de arriba.
 */
export function formatTimeOfDay(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(date);
}

/** Medianoche LOCAL de una fecha, como epoch ms — para diferenciar días
 * calendario (no bloques de 24hs) al calcular un relativo. */
function localMidnightMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * "hoy" / "ayer" / "hace 3 días" / "hace 2 meses" — narrativo, igual que
 * `formatDateShort`/`formatDateLong`: sale de `Intl` vía locale, no del
 * ajuste numérico de Ajustes → Formato (esa es la excepción declarada en
 * CLAUDE.md, no le aplica el ajuste numérico).
 *
 * El diff se calcula sobre DÍAS CALENDARIO LOCALES, nunca sobre
 * milisegundos: 23:00 de ayer y 01:00 de hoy están a 2 horas de distancia
 * pero son "ayer" y "hoy", no "hace 0 días" los dos. Es el mismo criterio
 * de huso que ya fuerza `todayIso()` en vez de un slice de ISO — comparar
 * timestamps crudos corre el mismo riesgo de leer "hoy" como "ayer" (o
 * viceversa) en cualquier huso negativo (UY/AR: UTC-3).
 */
export function formatRelativeDay(locale: Locale, date: Date, now: Date = new Date()): string {
  const diffDays = Math.round((localMidnightMs(now) - localMidnightMs(date)) / 86_400_000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  if (Math.abs(diffDays) < 30) return rtf.format(-diffDays, "day");

  const diffMonths = Math.round(diffDays / 30);
  if (Math.abs(diffMonths) < 12) return rtf.format(-diffMonths, "month");

  const diffYears = Math.round(diffDays / 365);
  return rtf.format(-diffYears, "year");
}
