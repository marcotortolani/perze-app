"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Amount, DataList, EmptyState, ErrorState, IconButton, ListRow, NeedsFxBanner, Skeleton, SkeletonBlock } from "@/design-system";
import { ChartCard } from "@/design-system/charts/ChartCard";
import type { IconName } from "@/design-system/core/Icon";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useTransactionYearRange } from "@/hooks/use-transactions";
import { useScopedTransactions } from "@/hooks/use-scoped-transactions";
import { useTransactionTagsFor } from "@/hooks/use-transaction-tags";
import { useCategoryDirectory, useCategoryIndex } from "@/hooks/use-category-directory";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { defaultMovementsFilters, type MovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { matchesNonDateFilters } from "@/features/movements/filter-predicate";
import { effectiveDateRange } from "@/features/movements/effective-date-range";
import { categoryBreakdown, matchesCategoryFocus, sharePercent, UNCATEGORIZED_ID, type CategoryFocus, type CategoryPart } from "@/lib/analytics/category-breakdown";
import { closedPeriodsCount, daysUntilPeriodCloses } from "@/lib/analytics/history";
import { todayIso } from "@/lib/dates/today";
import { formatAmountCompact } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { TransactionsHistoryFilterChips } from "./TransactionsHistoryFilterChips";

// Mismo patrón que `TransactionsHistoryChart`: los gráficos van en su propio chunk.
const Donut = dynamic(() => import("@/design-system/charts/Donut").then((m) => m.Donut), { ssr: false });

/** Techo de 480 px compartido con el calendario y el historial — las tres vistas ocupan la misma columna. */
const PANEL_CLASS = "mx-auto flex w-full max-w-[480px] flex-col gap-4";
/** Los 5 slots de la paleta de datos, en el orden en que los asigna `Donut`; del sexto en adelante, "Otros". */
const SLOT_COLORS = ["var(--data-1)", "var(--data-2)", "var(--data-3)", "var(--data-4)", "var(--data-5)"];
const OTHER_COLOR = "var(--data-other)";

export interface TransactionsCategoriesPanelProps {
  focus: CategoryFocus | null;
  onSelectCategory: (id: string) => void;
  onToggleSubcategory: (id: string) => void;
  onClearFocus: () => void;
  /** Los MISMOS filtros que la lista. */
  filters: MovementsFilters;
  onFiltersChange: (filters: MovementsFilters) => void;
  /** `?payee=` del buscador — no vive en `filters`. */
  payeeId: string | null;
  onClearPayee: () => void;
}

/**
 * "Por categoría" como VISTA de `/transactions` (#133): el gasto que dejan los filtros activos y el
 * rango de fecha de la lista, por categoría padre, con entrada a las subcategorías. Mismo lugar y
 * ancho que `TransactionsHistoryPanel`. Las filas son la leyenda del gráfico.
 */
export function TransactionsCategoriesPanel({ focus, onSelectCategory, onToggleSubcategory, onClearFocus, filters, onFiltersChange, payeeId, onClearPayee }: TransactionsCategoriesPanelProps) {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();

  const { data: household } = useCurrentHousehold();
  const { data: yearRange, isLoading: yearsLoading } = useTransactionYearRange(household?.id);
  const directoryLabel = useCategoryDirectory(household?.id);
  const categoryQuery = useCategoryIndex(household?.id);
  const categoryIndex = categoryQuery.index;
  const baseCurrency = household?.baseCurrency ?? "UYU";
  const periodStartDay = household?.periodStartDay || 1;
  // El mismo "hoy" que la lista (D10).
  const now = new Date(`${todayIso()}T12:00:00`);

  const { from, to } = effectiveDateRange({ params: searchParams, preset: filters.datePreset, now, periodStartDay });
  const txQuery = useScopedTransactions(household?.id, { ...(from !== undefined && { from }), ...(to !== undefined && { to }) });
  const { data: transactions, isLoading: txLoading } = txQuery;

  const { data: tagLinks } = useTransactionTagsFor(filters.tagIds.length > 0 ? transactions.map((tx) => tx.id) : []);
  const tagIdsByTx = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const link of tagLinks ?? []) map.set(link.transactionId, [...(map.get(link.transactionId) ?? []), link.tagId]);
    return map;
  }, [tagLinks]);

  const visible = useMemo(
    () => transactions.filter((tx) => (!from || tx.occurredAt >= from) && (!to || tx.occurredAt < to) && matchesNonDateFilters(tx, filters, tagIdsByTx, payeeId)),
    [transactions, from, to, filters, tagIdsByTx, payeeId]
  );

  const [chartView, setChartView] = useState<"chart" | "table">("chart");
  const errorCopy = { what: t("transactions.categories.loadError"), next: t("transactions.categories.loadErrorNext") };
  const errorState = useQueryErrorState(txQuery, errorCopy);
  const categoryErrorState = useQueryErrorState(categoryQuery, errorCopy);

  if (errorState) return <ErrorState {...errorState} />;
  if (!categoryIndex && categoryErrorState) return <ErrorState {...categoryErrorState} />;
  if (!household || yearsLoading || txLoading || !categoryIndex) {
    return (
      <div className={PANEL_CLASS}>
        <SkeletonBlock variant="chart" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} height={56} />
        ))}
      </div>
    );
  }

  const { parentById, iconById } = categoryIndex;
  // El ranking se calcula sin el foco, así los porcentajes no se mueven al tocar.
  const breakdown = categoryBreakdown(visible, parentById);
  const root = focus ? breakdown.roots.find((r) => r.id === focus.cat) : undefined;
  const excludedCount = focus ? categoryBreakdown(visible.filter((tx) => matchesCategoryFocus(tx, { cat: focus.cat, sub: null }, parentById)), parentById).excludedCount : breakdown.excludedCount;

  const categoryName = (id: string) => directoryLabel(id === UNCATEGORIZED_ID ? null : id);
  const partName = (id: string) => (focus && id === focus.cat && id !== UNCATEGORIZED_ID ? t("transactions.categories.direct") : categoryName(id));
  const entries: CategoryPart[] = focus ? (root?.parts ?? []) : breakdown.roots;
  const total = focus ? (root?.total ?? 0n) : breakdown.total;
  const nameOf = focus ? partName : categoryName;

  const shareOf = (amount: bigint) => {
    const share = sharePercent(amount, total);
    return share === "lt1" ? t("transactions.categories.shareLessThanOne") : t("transactions.categories.share", { value: share });
  };
  const fmt = (amount: bigint) => formatAmountCompact(money(amount, baseCurrency), { showSign: false });

  // El gráfico muestra las 5 mayores más "Otros"; las filas, todas.
  const rest = entries.slice(SLOT_COLORS.length).reduce((sum, e) => sum + e.total, 0n);
  const slices = [
    ...entries.slice(0, SLOT_COLORS.length).map((e, i) => ({ label: nameOf(e.id), total: e.total, color: SLOT_COLORS[i] })),
    ...(rest > 0n ? [{ label: t("transactions.categories.other"), total: rest, color: OTHER_COLOR }] : []),
  ];

  const hasFilters = filters.kind !== "all" || filters.accountIds.length > 0 || filters.categoryIds.length > 0 || filters.tagIds.length > 0 || filters.recurringIds.length > 0 || filters.onlyPending || payeeId !== null;
  const clearFilters = () => {
    onFiltersChange({ ...defaultMovementsFilters(), datePreset: filters.datePreset });
    if (payeeId) onClearPayee();
  };

  // S8 — medido sobre el historial del hogar, no sobre lo filtrado.
  const enoughHistory = closedPeriodsCount(yearRange?.firstOccurredAt, periodStartDay, now) >= 1;
  const expenseKind = filters.kind === "all" || filters.kind === "expense";

  const content = () => {
    if (!expenseKind) {
      return <EmptyState message={t("transactions.categories.notExpense")} actionLabel={t("transactions.categories.showExpenses")} onAction={() => onFiltersChange({ ...filters, kind: "expense" })} />;
    }
    if (!enoughHistory) {
      return (
        <div className="rounded-card bg-surface-1 p-5" role="status">
          <p className="t-body m-0 text-text-primary">{t("transactions.categories.needsHistory", { days: daysUntilPeriodCloses(periodStartDay, now) })}</p>
          <p className="t-caption mt-2 mb-0 text-text-muted">{t("transactions.categories.needsHistoryBody")}</p>
        </div>
      );
    }
    return (
      <>
        <NeedsFxBanner count={excludedCount} variant="excluded" onResolve={() => router.push("/accounts/resolve-fx")} />
        {focus ? (
          <div className="flex items-center gap-2">
            <IconButton icon="chevron-left" ariaLabel={t("transactions.categories.back")} onClick={onClearFocus} />
            <h2 className="t-label m-0 min-w-0 flex-1 truncate text-text-primary">{categoryName(focus.cat)}</h2>
            <Amount value={money(total, baseCurrency)} size="body" polarity="neutral" showSign={false} tabular />
          </div>
        ) : null}
        {entries.length === 0 ? (
          focus ? (
            <EmptyState message={t("transactions.categories.focusEmpty")} actionLabel={t("transactions.categories.seeAll")} onAction={onClearFocus} />
          ) : hasFilters ? (
            <EmptyState message={t("transactions.categories.emptyFiltered")} actionLabel={t("transactions.categories.clearFilters")} onAction={clearFilters} />
          ) : (
            <EmptyState message={t("transactions.categories.empty")} />
          )
        ) : (
          <>
            {entries.length > 1 ? (
              <ChartCard
                title={focus ? categoryName(focus.cat) : t("transactions.categories.title")}
                view={chartView}
                onViewChange={setChartView}
                chartLabel={t("ds.chartCard.chartView")}
                tableLabel={t("ds.chartCard.tableView")}
                table={
                  <DataList
                    columns={[
                      { key: "category", label: t("transactions.categories.tableCategory"), width: 2 },
                      { key: "amount", label: t("transactions.categories.tableAmount") },
                      { key: "share", label: t("transactions.categories.tableShare") },
                    ]}
                    rows={slices.map((s) => ({ category: s.label, amount: fmt(s.total), share: shareOf(s.total) }))}
                  />
                }
              >
                <div className="flex justify-center">
                  <Donut
                    // `number` SOLO para dibujar los arcos; todo texto sale de `bigint`.
                    slices={slices.map((s) => ({ label: s.label, value: Number(s.total), color: s.color }))}
                    dimension={fmt(total)}
                    ariaLabel={slices.map((s) => `${s.label}: ${shareOf(s.total)}`).join(", ")}
                  />
                </div>
              </ChartCard>
            ) : null}
            <div className="flex flex-col">
              {entries.map((entry, i) => {
                const selected = focus?.sub === entry.id;
                return (
                  <div key={entry.id} aria-current={selected ? "true" : undefined} className={selected ? "-mx-3 rounded-card bg-[var(--selection-surface)] px-3 shadow-[inset_0_0_0_1px_var(--selection-ring)]" : undefined}>
                    <ListRow
                      icon={(iconById.get(entry.id) as IconName | undefined) ?? "tag"}
                      iconBackground={SLOT_COLORS[i] ?? OTHER_COLOR}
                      label={nameOf(entry.id)}
                      maxLines={2}
                      // Una subcategoría se selecciona, no abre otro nivel.
                      chevron={!focus}
                      meta={shareOf(entry.total)}
                      value={<Amount value={money(entry.total, baseCurrency)} size="body" polarity="neutral" showSign={false} tabular />}
                      onClick={() => (focus ? onToggleSubcategory(entry.id) : onSelectCategory(entry.id))}
                    />
                  </div>
                );
              })}
            </div>
          </>
        )}
      </>
    );
  };

  return (
    <div data-testid="categories-panel" className={PANEL_CLASS}>
      <TransactionsHistoryFilterChips filters={filters} onFiltersChange={onFiltersChange} payeeId={payeeId} onClearPayee={onClearPayee} />
      {content()}
    </div>
  );
}
