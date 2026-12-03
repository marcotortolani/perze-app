"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, NeedsFxBanner, Skeleton, StatTile, usePageHeader } from "@/design-system";
import { Sparkline } from "@/design-system/charts";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useAccounts } from "@/hooks/use-accounts";
import { useTransactions } from "@/hooks/use-transactions";
import { useNetWorth } from "@/hooks/use-net-worth";
import { NetWorthSourcesNotice } from "@/components/net-worth-sources-notice";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { formatAmountCompact } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { classifyCashFlow } from "@/lib/analytics/cash-flow";

const DAYS = 30;

/**
 * H5 — patrimonio neto: tendencia de los últimos 30 días, construida a
 * partir del cashflow real (ingreso − gasto) día a día — no hay tabla de
 * snapshots históricos de patrimonio todavía, así que es una tendencia
 * genuina (tal como hace el hero de Home), no una serie inventada.
 */
export default function NetWorthAnalyticsPage() {
  const t = useTranslations();
  const router = useRouter();
  usePageHeader({ title: t("netWorthAnalyticsPage.title"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });
  const { data: household } = useCurrentHousehold();
  const accountsQuery = useAccounts(household?.id);
  const transactionsQuery = useTransactions(household?.id);
  const { data: accounts } = accountsQuery;
  const { data: transactions } = transactionsQuery;
  const netWorth = useNetWorth(household?.id, household?.baseCurrency, accounts ?? [], household?.enabledModules.includes("investments"));

  const errorState = useQueryErrorState(accountsQuery.isError ? accountsQuery : transactionsQuery, { what: t("netWorthAnalyticsPage.loadError") });
  if (errorState) return <ErrorState {...errorState} />;

  if (!household || !accounts || !transactions) return <Skeleton height={200} style={{ marginTop: 16 }} />;

  const now = new Date();
  const baseCurrency = household.baseCurrency;
  let running = 0n;
  const trend: number[] = [];
  let excludedCount = 0;
  for (let i = DAYS - 1; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    const dayTransactions = transactions.filter((tx) => new Date(tx.occurredAt) >= start && new Date(tx.occurredAt) < end);
    let dayNet = 0n;
    for (const tx of dayTransactions) {
      const { bucket, magnitude } = classifyCashFlow(tx);
      if (bucket === "needsFx") excludedCount += 1;
      else if (bucket === "inflow") dayNet += magnitude;
      else if (bucket === "outflow") dayNet -= magnitude;
    }
    running += dayNet;
    trend.push(Number(running));
  }

  const net30 = trend.at(-1)! - trend[0]!;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <NeedsFxBanner count={excludedCount} />
      <NetWorthSourcesNotice sources={netWorth.data?.unavailableSources} />
      <div style={{ paddingTop: 16, display: "flex", flexDirection: "column", gap: 20 }}>
        <StatTile label={t("netWorthAnalyticsPage.current")} value={formatAmountCompact(netWorth.data?.netWorth ?? money(0n, baseCurrency), { showSign: false })} />
        <div>
          <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("netWorthAnalyticsPage.last30", { amount: formatAmountCompact(money(BigInt(Math.round(net30)), baseCurrency), { showSign: true }) })}</div>
          <Sparkline values={trend} width={320} height={60} style={{ marginTop: 10, width: "100%" }} />
        </div>
      </div>
    </div>
  );
}
