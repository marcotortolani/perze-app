import { collapseInvoiceCollections, type TxLike } from "@/features/movements/invoice-collection-rows";
import { classifyCashFlow } from "./cash-flow";
import { closedPeriodsCount, periodBoundsAt } from "./history";

/**
 * Serie por período del panel Historial de `/transactions` (#116).
 *
 * Lógica pura, sin React ni Dexie: el panel filtra con `matchesNonDateFilters` (el mismo
 * predicado que la lista) y acá solo se agrupa por período con `classifyCashFlow` (el mismo
 * que el resumen de la lista). Así un período del panel y el strip de la lista después de
 * tocarlo no pueden divergir: no hay una segunda cuenta que mantener.
 */

/** Cuántos períodos muestra la ventana del gráfico (decisión de Marco, 2026-12-09). */
export const HISTORY_WINDOW_SIZE = 12;

/** Días de historial que pide el gráfico — el mismo mínimo que Tendencias (CLAUDE.md § mínimos de historial). */
export const HISTORY_MIN_DAYS = 30;

export type HistoryViewMode = "balance" | "income" | "expense";

/** Filtro de tipo de la lista (`MovementsFilters.kind`), sin importar el sheet para no acoplar la lógica a la UI. */
export type HistoryKindFilter = "all" | "expense" | "income" | "investing" | "transfer" | "adjustment";

export interface HistoryPeriod {
  /** `"YYYY-MM-DD"` del día LOCAL en que arranca el período — estable y único. */
  key: string;
  /** Inicio inclusivo (medianoche local). */
  start: Date;
  /** Fin exclusivo (medianoche local del arranque del siguiente). */
  end: Date;
}

export interface HistoryBucket {
  key: string;
  inflow: bigint;
  outflow: bigint;
  /** `inflow − outflow`. */
  net: bigint;
  /** Filas que la lista muestra para el período (un cobro de factura agrupado cuenta como UNA, #113). */
  count: number;
  /** Movimientos sin cotización que quedaron fuera de los montos (cuentan para `count`, nunca suman). */
  excluded: number;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** `"YYYY-MM-DD"` en hora local — `toISOString()` daría el día en UTC y corre la clave en husos negativos. */
export function periodKeyOf(start: Date): string {
  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
}

/**
 * Los `size` períodos del household que terminan `endOffset` períodos antes del actual
 * (`0` = termina en el período en curso), ordenados del más viejo al más nuevo. Usa
 * `periodBoundsAt` — que clampa el día de cierre al último día de cada mes (cierre 29-31 en febrero) — así que con
 * `periodStartDay = 1` da exactamente `monthRange` de cada mes.
 */
export function historyPeriods({ periodStartDay, now, endOffset = 0, size = HISTORY_WINDOW_SIZE }: { periodStartDay: number; now: Date; endOffset?: number; size?: number }): HistoryPeriod[] {
  const periods: HistoryPeriod[] = [];
  for (let i = size - 1; i >= 0; i--) {
    const { start, end } = periodBoundsAt(periodStartDay, now, endOffset - i);
    periods.push({ key: periodKeyOf(start), start, end });
  }
  return periods;
}

/** Cuántos períodos hay desde el del primer movimiento hasta el en curso, ambos incluidos (mínimo 1). */
export function periodsSinceFirst(firstIso: string | undefined, periodStartDay: number, now: Date): number {
  return closedPeriodsCount(firstIso, periodStartDay, now) + 1;
}

/** Índice del último período cuyo inicio es ≤ `iso` (comparación de strings ISO, igual que el filtro de fecha de la lista); -1 si es anterior a todos. */
function periodIndexOf(startIsos: readonly string[], iso: string): number {
  let lo = 0;
  let hi = startIsos.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((startIsos[mid] as string) <= iso) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/**
 * Un bucket por período, en el orden recibido (`periods` tiene que venir ordenado y sin huecos).
 *
 * - `visible`: lo que pasó los filtros (`matchesNonDateFilters`) — de ahí salen montos y conteos.
 * - `all`: el universo scoped sin filtrar, solo para decidir qué cobros de factura se colapsan
 *   (`collapseInvoiceCollections` agrupa si todas las patas vivas están visibles, igual que la lista).
 *
 * El signo sale únicamente de `classifyCashFlow`: transferencias y ajustes no suman a nada,
 * compras/ventas de instrumentos sí, y lo sin cotización se cuenta en `excluded` pero nunca
 * suma (CLAUDE.md § needs_fx). Los bordes son `[start, end)` por string ISO, como el filtro de la lista.
 */
export function historyBuckets<T extends TxLike & { occurredAt: string }>(periods: readonly HistoryPeriod[], visible: readonly T[], all: readonly T[] = visible): { buckets: HistoryBucket[]; excludedCount: number } {
  const startIsos = periods.map((p) => p.start.toISOString());
  const endIsos = periods.map((p) => p.end.toISOString());
  const inPeriod: T[][] = periods.map(() => []);
  const sums = periods.map(() => ({ inflow: 0n, outflow: 0n, excluded: 0 }));

  for (const tx of visible) {
    if (tx.deletedAt !== null) continue;
    const idx = periodIndexOf(startIsos, tx.occurredAt);
    if (idx < 0 || tx.occurredAt >= (endIsos[idx] as string)) continue;
    (inPeriod[idx] as T[]).push(tx);
    const sum = sums[idx] as (typeof sums)[number];
    const { bucket, magnitude } = classifyCashFlow(tx);
    if (bucket === "inflow") sum.inflow += magnitude;
    else if (bucket === "outflow") sum.outflow += magnitude;
    else if (bucket === "needsFx") sum.excluded += 1;
  }

  let excludedCount = 0;
  const buckets = periods.map<HistoryBucket>((period, i) => {
    const sum = sums[i] as (typeof sums)[number];
    excludedCount += sum.excluded;
    const rows = collapseInvoiceCollections(inPeriod[i] as T[], all);
    return { key: period.key, inflow: sum.inflow, outflow: sum.outflow, net: sum.inflow - sum.outflow, count: rows.length, excluded: sum.excluded };
  });
  return { buckets, excludedCount };
}

/** El valor que el gráfico y las filas muestran para la vista activa. */
export function seriesValue(bucket: HistoryBucket, view: HistoryViewMode): bigint {
  if (view === "balance") return bucket.net;
  return view === "income" ? bucket.inflow : bucket.outflow;
}

/** Vista del param `?hview=`: cualquier valor desconocido o ausente es `balance`. */
export function parseHistoryView(param: string | null | undefined): HistoryViewMode {
  return param === "income" || param === "expense" ? param : "balance";
}

export interface EffectiveHistoryView {
  /** La vista que se dibuja; `null` con transferencias/ajustes, que no suman a ingresos ni egresos. */
  view: HistoryViewMode | null;
  /** `false` cuando el filtro de tipo ya determina la vista y el selector no tiene nada que elegir. */
  showSelector: boolean;
}

/**
 * Regla filtro de tipo contra vista. `hview` no se toca: al sacar el filtro vuelve la vista
 * que el usuario había elegido.
 */
export function effectiveHistoryView(kind: HistoryKindFilter, hview: HistoryViewMode): EffectiveHistoryView {
  switch (kind) {
    case "expense":
      return { view: "expense", showSelector: false };
    case "income":
      return { view: "income", showSelector: false };
    case "transfer":
    case "adjustment":
      return { view: null, showSelector: false };
    default:
      // `all` e `investing` (compras = egreso, ventas = ingreso) dejan elegir.
      return { view: hview, showSelector: true };
  }
}
