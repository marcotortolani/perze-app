"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Button, EmptyState, ProgressBar, Skeleton, StatusBadge, usePageHeader } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useGoals, useInvalidateGoals } from "@/hooks/use-goals";
import { useAccounts } from "@/hooks/use-accounts";
import { useTransactions } from "@/hooks/use-transactions";
import { showUndoToast } from "@/lib/undo-toast";
import { goalsRepo } from "@/lib/repos/goals-repo";
import { computeContributionRate, projectArrivalDate } from "@/lib/analytics/goal-projection";
import { formatDateShort } from "@/i18n/formatting";
import type { Locale } from "@/i18n/formatting";
import { useLiveFxRates } from "@/hooks/use-live-fx-rates";
import { computeGoalProgress, fxPairKey, goalFxPair } from "@/lib/analytics/goal-progress";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";

const CONTRIBUTION_WINDOW_MONTHS = 6;

/** F6 — detalle de una meta: progreso contra el objetivo, respaldado por el saldo real de la cuenta. */
export default function GoalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { data: household } = useCurrentHousehold();
  const { data: goals } = useGoals(household?.id);
  const { data: accounts } = useAccounts(household?.id);
  const { data: transactions } = useTransactions(household?.id);
  const invalidateGoals = useInvalidateGoals(household?.id);
  const goal = household && goals ? goals.find((g) => g.id === id) : undefined;
  const goalAccount = goal?.accountId ? accounts?.find((a) => a.id === goal.accountId) : undefined;
  const pair = goal ? goalFxPair(goal, goalAccount) : null;
  const { rates, isPending: ratesPending } = useLiveFxRates(household?.id, pair ? [pair] : []);
  usePageHeader({ ...(goal ? { title: goal.name } : {}), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });

  if (!household || !goals || !accounts || !transactions) return <Skeleton height={260} style={{ marginTop: 16 }} />;

  if (!goal) return <EmptyState message={t("goalsPage.notFound")} actionLabel={t("goalsPage.back")} onAction={() => router.push("/goals")} />;

  const account = goalAccount;
  const rate = pair ? rates.get(fxPairKey(pair.from, pair.to)) : undefined;
  // Par pedido que todavía no respondió (y no es offline sin dato): skeleton, no el estado sin cotización.
  if (pair && rate === undefined && ratesPending) return <Skeleton height={260} style={{ marginTop: 16 }} />;

  const monthlyRateNative = account ? computeContributionRate(transactions, account.id, new Date(), CONTRIBUTION_WINDOW_MONTHS) : undefined;
  const result = computeGoalProgress({ goal, account, rate, ...(monthlyRateNative !== undefined ? { monthlyRateNative } : {}) });
  const needsFx = result.status === "needs-fx";
  const saved = result.status === "ok" ? result.saved : money(0n, goal.currencyCode);
  const progress = result.status === "ok" ? result.progress : 0;
  const remaining = result.status === "ok" ? result.remaining : goal.targetAmount;
  // Ritmo y llegada en la moneda de la meta, para compararlos contra el objetivo.
  const monthlyRate = result.status === "ok" ? (result.monthlyRate ?? 0n) : 0n;
  const arrivalDate = result.status === "ok" ? projectArrivalDate(saved.amount, goal.targetAmount, monthlyRate, new Date()) : null;

  const handleDelete = async () => {
    await goalsRepo.archive(goal.id);
    invalidateGoals();
    // #050 — "Eliminar" ya era un archivo (`archivedAt`), no un hard delete: Deshacer lo restaura.
    showUndoToast(t("goalsPage.deleted"), t("goalsPage.undo"), async () => {
      await goalsRepo.unarchive(goal.id);
      invalidateGoals();
    }, t("common.undoFailed"));
    // `back()`, no `replace`/`push` — la lista ya está en el historial
    // justo debajo. `replace("/goals")` duplicaba esa misma entrada.
    router.back();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ paddingTop: 24, display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ textAlign: "center" }}>
          <Amount value={result.status === "needs-fx" ? result.native : saved} size="hero" fit showSign={false} polarity="neutral" tabular />
          <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
            {t("goalsPage.of")} <Amount value={money(goal.targetAmount, goal.currencyCode)} size="label" showSign={false} polarity="neutral" tabular />
          </div>
        </div>
        {result.status === "ok" && result.native ? (
          <div className="t-caption" style={{ color: "var(--text-muted)", textAlign: "center", marginTop: -12 }}>
            {t("goalsPage.convertedFrom", { amount: formatAmount(result.native, { showSign: false }), account: account?.name ?? "" })}
          </div>
        ) : null}
        {result.status === "needs-fx" ? (
          // Sin cotización: ni barra, ni porcentaje, ni ritmo. Nunca rate 1.
          <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "center" }}>
            <StatusBadge status="neutral" icon="alert">{t("goalsPage.needsFx", { from: result.from, to: result.to })}</StatusBadge>
            <p className="t-body" style={{ margin: 0, color: "var(--text-muted)", textAlign: "center", fontSize: 13 }}>{t("goalsPage.needsFxHint")}</p>
            <Button variant="secondary" fullWidth={false} onClick={() => router.push("/currencies")}>{t("goalsPage.needsFxResolve")}</Button>
          </div>
        ) : (
          <ProgressBar value={progress} height={10} />
        )}
        {needsFx ? null : remaining > 0n ? (
          <p className="t-body" style={{ margin: 0, color: "var(--text-secondary)", textAlign: "center" }}>
            {t("goalsPage.remainingToTarget")} <Amount value={money(remaining, goal.currencyCode)} size="label" showSign={false} tabular />
          </p>
        ) : (
          <p className="t-body" style={{ margin: 0, color: "var(--good)", textAlign: "center" }}>{t("goalsPage.reached")}</p>
        )}
        {needsFx ? null : !account ? (
          <p className="t-body" style={{ margin: 0, color: "var(--text-muted)", textAlign: "center", fontSize: 13 }}>{t("goalsPage.noAccountLinked")}</p>
        ) : remaining > 0n ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}>
            <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("goalsPage.realPace")}</div>
            <Amount value={money(monthlyRate, goal.currencyCode)} size="label" showSign tabular polarity={monthlyRate >= 0n ? "positive" : "negative"} />
            <div className="t-caption" style={{ color: "var(--text-muted)", marginTop: 8 }}>{t("goalsPage.estimatedArrival")}</div>
            <div style={{ fontSize: 15, color: "var(--text-primary)" }}>{arrivalDate ? formatDateShort(locale, arrivalDate) : t("goalsPage.arrivalUnknown")}</div>
          </div>
        ) : null}
        <Button variant="danger" fullWidth={false} onClick={handleDelete} style={{ alignSelf: "center", marginTop: 12 }}>
          {t("goalsPage.delete")}
        </Button>
      </div>
    </div>
  );
}
