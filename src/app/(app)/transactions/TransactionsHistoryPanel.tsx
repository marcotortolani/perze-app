"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Amount, EmptyState, ErrorState, IconButton, ListRow, NeedsFxBanner, SegmentedControl, Skeleton, SkeletonBlock } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useTransactionYearRange } from "@/hooks/use-transactions";
import { useScopedTransactions } from "@/hooks/use-scoped-transactions";
import { useTransactionTagsFor } from "@/hooks/use-transaction-tags";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { defaultMovementsFilters, type MovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { matchesNonDateFilters } from "@/features/movements/filter-predicate";
import { closedPeriodsCount, daysOfHistory } from "@/lib/analytics/history";
import {
  effectiveHistoryView,
  HISTORY_MIN_DAYS,
  HISTORY_WINDOW_SIZE,
  historyBuckets,
  historyPeriods,
  parseHistoryView,
  periodsSinceFirst,
  seriesValue,
  type HistoryBucket,
  type HistoryPeriod,
  type HistoryViewMode,
} from "@/lib/analytics/history-series";
import { money } from "@/lib/money/money";
import { todayIso } from "@/lib/dates/today";
import { formatMonthYearShort, type Locale } from "@/i18n/formatting";
import { periodAxisLabel, periodLabel } from "./history-labels";
import { TransactionsHistoryChart, type HistoryEntry } from "./TransactionsHistoryChart";
import { TransactionsHistoryFilterChips } from "./TransactionsHistoryFilterChips";

/** Techo compartido con `TransactionsMonthCalendar` — las dos vistas ocupan la misma columna. */
const PANEL_MAX_WIDTH = 480;

/**
 * Mismo valor y misma técnica que `SELECTION_BLEED` en `TransactionsListContent.tsx`: el resalte
 * de la fila elegida sangra hacia afuera del ancho de la fila (`ListRow` no tiene padding
 * horizontal propio) para verse como el mismo "chip flotante" con el que se marca la selección
 * en todos lados. `marginInline: -BLEED` ensancha la caja; `paddingInline: BLEED` devuelve el
 * contenido a su lugar.
 */
const SELECTION_BLEED = 12;

export interface TransactionsHistoryPanelProps {
  /** El período del household que `from`/`to` representan, o `null` si no hay uno elegido. */
  selectedPeriod: HistoryPeriod | null;
  periodStartDay: number;
  /** Vista del gráfico (`?hview=`). No filtra la lista. */
  view: HistoryViewMode;
  onViewChange: (view: HistoryViewMode) => void;
  onSelectPeriod: (period: HistoryPeriod) => void;
  /** Los MISMOS filtros que la lista: lo que el panel suma es lo que la lista va a mostrar al tocar un período. */
  filters: MovementsFilters;
  onFiltersChange: (filters: MovementsFilters) => void;
  /** `?payee=` del buscador — no vive en `filters`. */
  payeeId: string | null;
  onClearPayee: () => void;
}

/**
 * Historial como VISTA de `/transactions` (segunda columna en escritorio, arriba de la lista en
 * mobile — ver `page.tsx`): los últimos 12 períodos del household con su gráfico, su tabla y una
 * fila por período.
 *
 * Respeta TODOS los filtros de la lista con `matchesNonDateFilters` (el mismo predicado) y suma
 * con `classifyCashFlow` (`history-series.ts`), así que el período que se toca coincide con el
 * resumen de la lista. La fecha queda afuera a propósito: el panel ES el selector de período.
 * Elegir un período aplica su rango a la lista (`useHistoryView().selectPeriod`).
 *
 * Sin `usePageHeader`: es un panel, no una pantalla (mismo criterio que `TransactionsMonthCalendar`).
 */
export function TransactionsHistoryPanel({ selectedPeriod, periodStartDay, view: hview, onViewChange, onSelectPeriod, filters, onFiltersChange, payeeId, onClearPayee }: TransactionsHistoryPanelProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();

  const { data: household } = useCurrentHousehold();
  const { data: yearRange, isLoading: yearsLoading } = useTransactionYearRange(household?.id);
  const baseCurrency = household?.baseCurrency ?? "UYU";

  // `todayIso()` y no `new Date()`: el "hoy" del usuario, no el de UTC (D10). Mediodía local para que
  // `periodBoundsAt` (que lee getFullYear/getMonth/getDate) no cruce de día por un husos raro.
  const today = todayIso();
  const now = useMemo(() => new Date(`${today}T12:00:00`), [today]);

  const firstIso = yearRange?.firstOccurredAt;
  const totalPeriods = periodsSinceFirst(firstIso, periodStartDay, now);

  // Ventana: 0 = la que termina en el período en curso; cada flecha corre 12 períodos. Si hay un período
  // elegido desde afuera (el chip del home, por ejemplo) el panel abre mostrando LA ventana que lo contiene.
  const [pickedWindow, setPickedWindow] = useState<number | null>(null);
  const selectedWindow = selectedPeriod ? Math.floor(closedPeriodsCount(selectedPeriod.start.toISOString(), periodStartDay, now) / HISTORY_WINDOW_SIZE) : 0;
  const windowIndex = pickedWindow ?? selectedWindow;
  const canGoPrev = (windowIndex + 1) * HISTORY_WINDOW_SIZE < totalPeriods;
  const canGoNext = windowIndex > 0;

  const windowPeriods = useMemo(() => historyPeriods({ periodStartDay, now, endOffset: -HISTORY_WINDOW_SIZE * windowIndex }), [periodStartDay, now, windowIndex]);

  // La tabla lista todos los períodos con datos, así que solo en esa vista se trae el historial completo;
  // si no, alcanza con la ventana (un rango acotado sobre el índice de Dexie).
  const [chartView, setChartView] = useState<"chart" | "table">("chart");
  const allPeriods = useMemo(() => (chartView === "table" ? historyPeriods({ periodStartDay, now, size: totalPeriods }) : []), [chartView, periodStartDay, now, totalPeriods]);
  const firstWindow = windowPeriods[0];
  const lastWindow = windowPeriods[windowPeriods.length - 1];
  const txQuery = useScopedTransactions(household?.id, chartView === "table" || !firstWindow || !lastWindow ? {} : { from: firstWindow.start.toISOString(), to: lastWindow.end.toISOString() });
  const { data: transactions, isLoading: txLoading } = txQuery;

  // Los vínculos de etiquetas de TODO el conjunto solo si hay un filtro de etiqueta: con `[]` la query queda
  // deshabilitada y no se paga el costo en el caso común.
  const { data: tagLinks } = useTransactionTagsFor(filters.tagIds.length > 0 ? transactions.map((tx) => tx.id) : []);
  const tagIdsByTx = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of tagLinks ?? []) map.set(link.transactionId, [...(map.get(link.transactionId) ?? []), link.tagId]);
    return map;
  }, [tagLinks]);

  const visible = useMemo(() => transactions.filter((tx) => matchesNonDateFilters(tx, filters, tagIdsByTx, payeeId)), [transactions, filters, tagIdsByTx, payeeId]);

  const { entries, windowEntries, excludedCount } = useMemo(() => {
    const computed = chartView === "table" ? allPeriods : windowPeriods;
    const { buckets } = historyBuckets(computed, visible, transactions);
    const byKey = new Map<string, HistoryBucket>(buckets.map((b) => [b.key, b]));
    const empty = (key: string): HistoryBucket => ({ key, inflow: 0n, outflow: 0n, net: 0n, count: 0, excluded: 0 });
    const inWindow: HistoryEntry[] = windowPeriods.map((period) => ({ period, bucket: byKey.get(period.key) ?? empty(period.key) }));
    return {
      entries: computed.map((period) => ({ period, bucket: byKey.get(period.key) ?? empty(period.key) })),
      windowEntries: inWindow,
      // El conteo declarado es el de la ventana visible bajo los filtros activos.
      excludedCount: inWindow.reduce((sum, e) => sum + e.bucket.excluded, 0),
    };
  }, [chartView, allPeriods, windowPeriods, visible, transactions]);

  const errorState = useQueryErrorState(txQuery, { what: t("transactions.history.loadError"), next: t("transactions.history.loadErrorNext") });

  if (!household || yearsLoading) {
    return <Skeleton height={260} style={{ maxWidth: PANEL_MAX_WIDTH, marginInline: "auto" }} />;
  }
  if (!yearRange) {
    return <EmptyState message={t("transactions.history.empty")} />;
  }
  if (errorState) return <ErrorState {...errorState} />;

  const effective = effectiveHistoryView(filters.kind, hview);
  const view = effective.view;
  const hasFilters = filters.kind !== "all" || filters.accountIds.length > 0 || filters.categoryIds.length > 0 || filters.tagIds.length > 0 || filters.recurringIds.length > 0 || filters.onlyPending || payeeId !== null;
  const windowHasRows = windowEntries.some((e) => e.bucket.count > 0);
  const enoughHistory = daysOfHistory(firstIso, now) >= HISTORY_MIN_DAYS;
  const currentEntry = windowIndex === 0 ? windowEntries[windowEntries.length - 1] : undefined;
  // Con cierre distinto de 1 el mes de inicio solo es ambiguo: se agrega el rango ("nov (25 nov – 24 dic)").
  const currentLabel = currentEntry ? (periodStartDay === 1 ? periodAxisLabel(locale, currentEntry.period) : `${periodAxisLabel(locale, currentEntry.period)} (${periodLabel(locale, currentEntry.period, periodStartDay)})`) : null;
  const tableEntries = [...entries].filter((e) => e.bucket.count > 0).reverse();
  const windowRange = firstWindow && lastWindow ? t("transactions.history.windowLabel", { from: formatMonthYearShort(locale, firstWindow.start), to: formatMonthYearShort(locale, lastWindow.start) }) : "";

  const clearFilters = () => {
    onFiltersChange({ ...defaultMovementsFilters(), datePreset: filters.datePreset });
    if (payeeId) onClearPayee();
  };

  const rowValue = (bucket: HistoryBucket) => {
    if (view === null) return undefined;
    const value = seriesValue(bucket, view);
    if (view === "income") return <Amount value={money(value, baseCurrency)} size="body" polarity="positive" tabular />;
    // Egresos y balance en tinta neutra con signo, como el strip: el color nunca porta el significado solo.
    return <Amount value={money(view === "expense" ? -value : value, baseCurrency)} size="body" polarity="neutral" tabular />;
  };

  return (
    <div className="flex w-full flex-col gap-4" style={{ maxWidth: PANEL_MAX_WIDTH, marginInline: "auto" }}>
      {effective.showSelector ? (
        <SegmentedControl
          size="md"
          options={[
            { id: "balance", label: t("transactions.history.viewBalance") },
            { id: "income", label: t("transactions.history.viewIncome") },
            { id: "expense", label: t("transactions.history.viewExpense") },
          ]}
          value={hview}
          onChange={(id) => onViewChange(parseHistoryView(id))}
          style={{ alignSelf: "stretch", display: "flex" }}
        />
      ) : view !== null ? (
        <p className="t-caption text-text-muted" style={{ margin: 0 }}>
          {view === "income" ? t("transactions.history.fixedIncome") : t("transactions.history.fixedExpense")}
        </p>
      ) : null}

      <div className="flex items-center justify-between">
        <IconButton icon="chevron-left" ariaLabel={t("transactions.history.prevWindow")} disabled={!canGoPrev} onClick={() => setPickedWindow(windowIndex + 1)} />
        <span className="t-label text-text-primary" aria-live="polite">
          {windowRange}
        </span>
        <IconButton icon="chevron" ariaLabel={t("transactions.history.nextWindow")} disabled={!canGoNext} onClick={() => setPickedWindow(windowIndex - 1)} />
      </div>

      <TransactionsHistoryFilterChips filters={filters} onFiltersChange={onFiltersChange} payeeId={payeeId} onClearPayee={onClearPayee} />

      <NeedsFxBanner count={excludedCount} variant="excluded" onResolve={() => router.push("/accounts/resolve-fx")} />

      {txLoading ? (
        <>
          <SkeletonBlock variant="chart" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} height={56} style={{ marginBottom: 4 }} />
          ))}
        </>
      ) : (
        <>
          {view === null ? (
            <EmptyState message={t("transactions.history.structuralOnly")} />
          ) : !windowHasRows && hasFilters ? (
            <EmptyState message={t("transactions.history.emptyFiltered")} actionLabel={t("transactions.history.clearFilters")} onAction={clearFilters} />
          ) : enoughHistory ? (
            <TransactionsHistoryChart
              view={view}
              windowEntries={windowEntries}
              tableEntries={tableEntries}
              currency={baseCurrency}
              periodStartDay={periodStartDay}
              chartView={chartView}
              onChartViewChange={setChartView}
              currentLabel={currentLabel}
            />
          ) : (
            <div className="rounded-card bg-surface-1 p-5" role="status">
              <p className="t-body text-text-primary" style={{ margin: 0 }}>
                {t("transactions.history.needsHistory", { days: HISTORY_MIN_DAYS - daysOfHistory(firstIso, now) })}
              </p>
              <p className="t-caption text-text-muted" style={{ margin: "8px 0 0" }}>
                {t("transactions.history.needsHistoryBody", { days: daysOfHistory(firstIso, now), min: HISTORY_MIN_DAYS })}
              </p>
            </div>
          )}

          <div className="flex flex-col">
            <span className="t-caption text-text-muted" style={{ textTransform: "uppercase", paddingBottom: 4 }}>
              {t("transactions.history.periods")}
            </span>
            {windowEntries.map(({ period, bucket }) => {
              const hasData = bucket.count > 0;
              const isSelected = selectedPeriod?.key === period.key;
              const isCurrent = windowIndex === 0 && period.key === windowEntries[windowEntries.length - 1]?.period.key;
              const count = t("transactions.list.dayCount", { count: bucket.count });
              return (
                <div
                  key={period.key}
                  aria-current={isSelected ? "true" : undefined}
                  style={
                    isSelected
                      ? {
                          background: "var(--selection-surface)",
                          boxShadow: "inset 0 0 0 1px var(--selection-ring)",
                          borderRadius: "var(--radius-card)",
                          marginInline: -SELECTION_BLEED,
                          paddingInline: SELECTION_BLEED,
                        }
                      : undefined
                  }
                >
                  <ListRow
                    icon="calendar"
                    label={periodLabel(locale, period, periodStartDay)}
                    meta={isCurrent ? `${count} · ${t("transactions.history.currentTag")}` : count}
                    variant="value"
                    disabled={!hasData}
                    onClick={hasData ? () => onSelectPeriod(period) : undefined}
                    value={hasData ? rowValue(bucket) : undefined}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
