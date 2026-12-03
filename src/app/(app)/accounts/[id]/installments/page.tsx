"use client";

import { use, useMemo } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { EmptyState, ListRow, Skeleton, usePageHeader } from "@/design-system";

// C15/auditoría — ver el mismo comentario en `analytics/trends/page.tsx`.
const BarChart = dynamic(() => import("@/design-system/charts/BarChart").then((m) => m.BarChart), { ssr: false });
import { useAccount } from "@/hooks/use-accounts";
import { useDebtsByAccount } from "@/hooks/use-debts";
import { debtsRepo } from "@/lib/repos/debts-repo";
import { useQuery } from "@tanstack/react-query";
import { computeInstallmentProjection, convertScheduleForProjection } from "@/lib/analytics/installment-projection";
import { fxPairKey } from "@/lib/analytics/goal-progress";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useLiveFxRates } from "@/hooks/use-live-fx-rates";
import { formatAmount, formatAmountCompact } from "@/lib/money/format";
import { formatMonthYear } from "@/i18n/formatting";
import { useLocale } from "next-intl";
import type { Locale } from "@/i18n/formatting";
import { money } from "@/lib/money/money";

const MONTHS_AHEAD = 6;

/** E4.2 — cuotas y proyección: lo ya comprometido en planes de cuotas de esta tarjeta, sin estimar consumo nuevo. */
export default function CardInstallmentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  usePageHeader({ title: t("cardInstallmentsPage.title"), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });
  const { data: account, isLoading: accountLoading } = useAccount(id);
  const { data: debtsForAccount, isLoading: plansLoading } = useDebtsByAccount(id);
  const plans = useMemo(() => (debtsForAccount ?? []).filter((d) => d.kind === "installment_plan"), [debtsForAccount]);

  const scheduleQuery = useQuery({
    queryKey: ["debt-schedules-by-account", id, plans.map((p) => p.id)],
    queryFn: async () => {
      const all = await Promise.all(plans.map((p) => debtsRepo.listSchedule(p.id)));
      return all.flat();
    },
    enabled: !!debtsForAccount,
  });

  const { data: household } = useCurrentHousehold();
  // Un par por moneda de plan distinta a la de la tarjeta; con una sola moneda no hay consultas.
  const fxPairs = useMemo(
    () => (account ? [...new Set(plans.map((p) => p.currencyCode))].filter((c) => c !== account.currencyCode).map((from) => ({ from, to: account.currencyCode })) : []),
    [plans, account]
  );
  const { rates, isPending: ratesPending } = useLiveFxRates(household?.id, fxPairs);
  const ratesReady = fxPairs.length === 0 || !ratesPending || fxPairs.every((p) => rates.has(fxPairKey(p.from, p.to)));

  // #051: las filas van en la moneda de cada plan (cronograma crudo); total, resumen y barras en la de la tarjeta.
  const projection = useMemo(() => {
    if (!scheduleQuery.data) return null;
    return computeInstallmentProjection(scheduleQuery.data, new Date(), MONTHS_AHEAD);
  }, [scheduleQuery.data]);

  const converted = useMemo(() => {
    if (!scheduleQuery.data || !account) return null;
    const currencyById = new Map(plans.map((p) => [p.id, p.currencyCode]));
    const { items, excludedDebtIds } = convertScheduleForProjection(scheduleQuery.data, currencyById, account.currencyCode, rates);
    return { projection: computeInstallmentProjection(items, new Date(), MONTHS_AHEAD), excludedDebtIds };
  }, [scheduleQuery.data, account, plans, rates]);

  if (accountLoading || plansLoading || !account || !projection || !converted || !ratesReady) return <Skeleton height={320} style={{ marginTop: 16 }} />;

  if (projection.plans.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
        <EmptyState message={t("cardInstallmentsPage.empty")} />
      </div>
    );
  }

  const totals = converted.projection;
  const allExcluded = totals.plans.length === 0;
  const barData = totals.monthBars.map((bar) => ({
    label: formatMonthYear(locale, new Date(`${bar.month}-01`)).slice(0, 3),
    value: Number(bar.amount),
    display: formatAmountCompact(money(bar.amount, account.currencyCode), { showSign: false }),
  }));

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ paddingTop: 8, display: "flex", flexDirection: "column", gap: 24, paddingBottom: 24 }}>
        <div>
          <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("cardInstallmentsPage.committed")}</div>
          <div style={{ marginTop: 6, fontFamily: "var(--font-sans)", fontSize: 44, fontWeight: 600, letterSpacing: "-.02em" }}>
            {allExcluded ? "—" : formatAmountCompact(money(totals.totalCommitted, account.currencyCode), { showSign: false })}
          </div>
          {allExcluded ? null : (
            <div style={{ marginTop: 6, fontSize: 13, color: "var(--text-secondary)" }}>
              {t("cardInstallmentsPage.summary", {
                count: totals.plans.length,
                monthly: formatAmount(money(totals.monthlyTotal, account.currencyCode), { showSign: false }),
                date: totals.lastDueDate ? formatMonthYear(locale, new Date(totals.lastDueDate)) : "—",
              })}
            </div>
          )}
          {converted.excludedDebtIds.length > 0 ? (
            <div className="t-caption" style={{ marginTop: 6, color: "var(--text-muted)" }}>
              {t("cardInstallmentsPage.excludedPlans", { count: converted.excludedDebtIds.length })}
            </div>
          ) : null}
        </div>

        <div>
          <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("cardInstallmentsPage.activePlans")}</div>
          {projection.plans.map((plan) => {
            const debt = plans.find((p) => p.id === plan.debtId);
            if (!debt) return null;
            return (
              <ListRow
                key={plan.debtId}
                label={debt.name}
                meta={t("cardInstallmentsPage.installmentMeta", { left: plan.installmentsLeft, total: plan.installmentsTotal, monthly: formatAmount(money(plan.monthlyAmount, debt.currencyCode), { showSign: false }) })}
                variant="value"
                value={formatAmount(money(plan.remaining, debt.currencyCode), { showSign: false })}
                onClick={() => router.push(`/debts/${plan.debtId}`)}
              />
            );
          })}
        </div>

        {allExcluded ? null : (
          <div>
            <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("cardInstallmentsPage.upcomingCycles")}</div>
            <div style={{ marginTop: 12 }}>
              <BarChart data={barData} height={140} color="var(--text-secondary)" labelExtremes />
            </div>
            <p className="t-caption" style={{ color: "var(--text-muted)", marginTop: 16 }}>{t("cardInstallmentsPage.noEstimate")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
