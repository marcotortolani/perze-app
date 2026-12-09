"use client";

import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { DataList } from "@/design-system";
import { ChartCard } from "@/design-system/charts/ChartCard";
import { formatAmountCompact } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import type { Locale } from "@/i18n/formatting";
import { seriesValue, type HistoryBucket, type HistoryPeriod, type HistoryViewMode } from "@/lib/analytics/history-series";
import { periodAxisLabel, periodLabel } from "./history-labels";

// Mismo patrón que `analytics/trends/page.tsx`: los gráficos van en su propio chunk.
const BarChart = dynamic(() => import("@/design-system/charts/BarChart").then((m) => m.BarChart), { ssr: false });
const DivergingBar = dynamic(() => import("@/design-system/charts/DivergingBar").then((m) => m.DivergingBar), { ssr: false });

/** Alto máximo de la tabla "todos los períodos" antes de scrollear (mismo patrón que `AccountDetailContent`). */
const TABLE_MAX_HEIGHT = 320;

export interface HistoryEntry {
  period: HistoryPeriod;
  bucket: HistoryBucket;
}

export interface TransactionsHistoryChartProps {
  view: HistoryViewMode;
  /** Los 12 períodos de la ventana, del más viejo al más nuevo. */
  windowEntries: HistoryEntry[];
  /** Todos los períodos con datos, el más reciente primero — alimenta la tabla. */
  tableEntries: HistoryEntry[];
  currency: string;
  periodStartDay: number;
  chartView: "chart" | "table";
  onChartViewChange: (view: "chart" | "table") => void;
  /** Etiqueta del período en curso si cae dentro de la ventana (para el pie). */
  currentLabel: string | null;
}

/**
 * Gráfico + tabla del panel Historial (#116): una sola serie por vista, sin leyenda ni eje dual.
 * Los `bigint` pasan a `number` SOLO para dibujar las barras; todo texto sale de `formatAmountCompact`.
 */
export function TransactionsHistoryChart({ view, windowEntries, tableEntries, currency, periodStartDay, chartView, onChartViewChange, currentLabel }: TransactionsHistoryChartProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;

  const fmt = (value: bigint, showSign: boolean) => formatAmountCompact(money(value, currency), { showSign });
  const title = view === "balance" ? t("transactions.history.viewBalance") : view === "income" ? t("transactions.history.viewIncome") : t("transactions.history.viewExpense");

  const data = windowEntries.map(({ period, bucket }) => ({ label: periodAxisLabel(locale, period), fullLabel: periodLabel(locale, period, periodStartDay), raw: seriesValue(bucket, view), bucket }));
  // `BarChart` centra la etiqueta del máximo sobre su barra: en el último slot se sale del borde derecho del viewBox.
  // No se toca el componente del DS; en ese caso el valor queda en la tabla y en el resumen accesible.
  const maxValue = data.reduce((max, d) => (d.raw > max ? d.raw : max), data[0]?.raw ?? 0n);
  const maxIdx = data.findIndex((d) => d.raw === maxValue);
  const ariaLabel = data.map((d) => `${d.label}: ${d.bucket.count === 0 ? t("transactions.history.noMovements") : fmt(d.raw, view === "balance")}`).join(", ");

  // Con Gasto o Ingreso fijado las otras columnas serían todo ceros: la tabla muestra solo la que importa.
  const single = view === "income" || view === "expense";
  const columns = single
    ? [
        { key: "period", label: periodStartDay === 1 ? t("transactions.history.tableMonth") : t("transactions.history.tablePeriod") },
        { key: "value", label: title },
      ]
    : [
        { key: "period", label: periodStartDay === 1 ? t("transactions.history.tableMonth") : t("transactions.history.tablePeriod"), width: 2 },
        { key: "inflow", label: t("transactions.list.income") },
        { key: "outflow", label: t("transactions.list.outflows") },
        { key: "net", label: t("transactions.list.balance") },
      ];
  const rows = tableEntries.map(({ period, bucket }) => {
    const label = periodLabel(locale, period, periodStartDay);
    return single
      ? { period: label, value: fmt(seriesValue(bucket, view), false) }
      : { period: label, inflow: fmt(bucket.inflow, false), outflow: fmt(bucket.outflow, false), net: fmt(bucket.net, true) };
  });

  return (
    <ChartCard
      title={title}
      view={chartView}
      onViewChange={onChartViewChange}
      chartLabel={t("ds.chartCard.chartView")}
      tableLabel={t("ds.chartCard.tableView")}
      footnote={currentLabel ? t("transactions.history.inProgress", { period: currentLabel }) : undefined}
      table={
        <div style={{ maxHeight: TABLE_MAX_HEIGHT, overflowY: "auto" }}>
          <DataList columns={columns} rows={rows} />
        </div>
      }
    >
      {view === "balance" ? (
        <DivergingBar data={data.map((d) => ({ label: d.label, value: Number(d.raw), display: fmt(d.raw, true), tooltipLabel: d.fullLabel }))} ariaLabel={ariaLabel} tooltip />
      ) : (
        <BarChart
          data={data.map((d) => ({ label: d.label, value: Number(d.raw), display: fmt(d.raw, false), tooltipLabel: d.fullLabel }))}
          labelExtremes={maxIdx < data.length - 1}
          color={view === "income" ? "var(--money-positive)" : "var(--text-secondary)"}
          ariaLabel={ariaLabel}
          tooltip
          height={140}
        />
      )}
    </ChartCard>
  );
}
