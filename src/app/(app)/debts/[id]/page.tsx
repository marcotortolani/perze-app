"use client";

import { use, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Button, EmptyState, ListRow, ProgressBar, Sheet, Skeleton, StatTile, usePageHeader } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useAccounts, useInvalidateAccounts } from "@/hooks/use-accounts";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { useInvalidateAfterTransactionWrite } from "@/hooks/use-transactions";
import { useDebt, useDebtSchedule, useDebts, useInvalidateDebt, useInvalidateDebts } from "@/hooks/use-debts";
import { debtsRepo, type DebtScheduleItem } from "@/lib/repos/debts-repo";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";
import { AddToDebtSheet } from "@/features/debts/AddToDebtSheet";
import { LinkDebtAccountSheet } from "@/features/debts/LinkDebtAccountSheet";
import { PayDebtSheet } from "@/features/debts/PayDebtSheet";
import { debtAccountOutstanding, isDebtAccountSettled } from "@/features/debts/pay-debt";
import { pendingScheduleIds } from "@/features/debts/pending-debt-links";
import { formatDateShort } from "@/i18n/formatting";
import type { Locale } from "@/i18n/formatting";
import { money } from "@/lib/money/money";
import { debtOutstanding } from "@/lib/analytics/debt-outstanding";
import { formatAmountCompact } from "@/lib/money/format";
import { DEBT_KIND_MESSAGE_KEY } from "@/lib/reference/debt-labels";

/**
 * G5 — detalle de una deuda: cronograma de cuotas, progreso
 * pagado/pendiente y acciones de pago. Una deuda respaldada por una cuenta
 * de préstamo se paga con una transferencia (capital) más un gasto
 * (interés): tocar una cuota pendiente abre "Pagar cuota". Marcarla pagada
 * sin registrar pago sigue existiendo como acción secundaria y no mueve
 * saldo — reversible con Deshacer por `sonner`, nunca un diálogo.
 */
type PayTarget = { kind: "installment"; item: DebtScheduleItem } | { kind: "free" } | { kind: "settle" };
export default function DebtDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { data: debt, isLoading: debtLoading } = useDebt(id);
  const { data: schedule, isLoading: scheduleLoading } = useDebtSchedule(id);
  const invalidateDebt = useInvalidateDebt(id);
  const { data: household } = useCurrentHousehold();
  const { data: accounts = [] } = useAccounts(household?.id);
  const invalidateDebts = useInvalidateDebts(household?.id);
  const invalidateAccounts = useInvalidateAccounts(household?.id);
  const invalidateAfterWrite = useInvalidateAfterTransactionWrite(household?.id);
  const userId = useEffectiveUserId();
  const queryClient = useQueryClient();
  // Cuotas con pago ya registrado pero vínculo aún sin completar: se ven como "en proceso" y no se pagan de nuevo.
  const { data: syncingIds } = useQuery({ queryKey: ["pending-debt-links"], queryFn: pendingScheduleIds });
  const { data: allDebts = [] } = useDebts(household?.id);
  const [installmentSheet, setInstallmentSheet] = useState<DebtScheduleItem | null>(null);
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  usePageHeader({ ...(debt ? { title: debt.name } : {}), onBack: () => router.back(), backLabel: t("ds.appHeader.back") });

  // Una cuota pagada con un movimiento real (`transactionId`) no se "desmarca"
  // a mano: el movimiento seguiría existiendo y la cuota quedaría inconsistente.
  const unmarkInstallment = async (scheduleId: string) => {
    try {
      await debtsRepo.unmarkInstallmentPaid(scheduleId);
    } catch {
      toast.error(t("debtDetailPage.installmentError"));
      return;
    }
    invalidateDebt();
    toast(t("debtDetailPage.installmentUnmarked"));
  };

  const markInstallmentWithoutPayment = async (scheduleId: string) => {
    setInstallmentSheet(null);
    try {
      await debtsRepo.markInstallmentPaidManually(scheduleId);
    } catch {
      toast.error(t("debtDetailPage.installmentError"));
      return;
    }
    invalidateDebt();
    toast(t("debtDetailPage.installmentMarked"), {
      duration: 5000,
      action: {
        label: t("transactions.list.undo"),
        onClick: async () => {
          await debtsRepo.unmarkInstallmentPaid(scheduleId);
          invalidateDebt();
        },
      },
    });
  };

  // Eliminar = archivar, reversible con Deshacer (nunca un diálogo de
  // confirmación, mismo patrón que borrar un movimiento). Se invalida
  // también `["debts-by-account"]` (dentro de `invalidateDebts`) para que la
  // pantalla de la cuenta vinculada deje de mostrar la deuda.
  const deleteDebt = async () => {
    try {
      await debtsRepo.archive(id);
    } catch {
      toast.error(t("debtDetailPage.deleteError"));
      return;
    }
    invalidateDebts();
    invalidateDebt();
    toast(t("debtDetailPage.deleted"), {
      duration: 5000,
      action: {
        label: t("transactions.list.undo"),
        onClick: async () => {
          try {
            await debtsRepo.restore(id);
            invalidateDebts();
            invalidateDebt();
          } catch {
            toast.error(t("debtDetailPage.restoreError"));
          }
        },
      },
    });
    router.replace("/debts");
  };

  if (debtLoading || scheduleLoading) return <Skeleton height={300} style={{ marginTop: 16 }} />;
  if (!debt) return <EmptyState message={t("debtDetailPage.notFound")} actionLabel={t("recurringPage.back")} onAction={() => router.push("/debts")} />;

  const items = schedule ?? [];
  const paid = items.filter((i) => i.paidAt !== null);
  const isSyncing = (item: DebtScheduleItem) => item.paidAt === null && (syncingIds?.has(item.id) ?? false);
  // Una cuota con pago en proceso no cuenta como pendiente: no se ofrece ni se paga de nuevo.
  const pending = items.filter((i) => i.paidAt === null && !isSyncing(i));
  const paidTotal = paid.reduce((s, i) => s + i.principalAmount + i.interestAmount, 0n);
  const linkedAccount = debt.accountId ? accounts.find((a) => a.id === debt.accountId) : undefined;
  // Mismo cálculo que la lista (`debtOutstanding`): con cuenta de préstamo
  // vinculada manda el saldo de la cuenta, que incluye lo sumado después.
  const remainingTotal = debtOutstanding(debt, items, linkedAccount);
  const progress = items.length > 0 ? paid.length / items.length : 0;
  const nextInstallment = [...pending].sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

  // Pagar con transferencia exige una cuenta pasiva en la MISMA moneda que la
  // deuda (cada deuda respeta la suya). Un plan de cuotas se paga desde su tarjeta.
  const isInstallmentPlan = debt.kind === "installment_plan";
  const debtAccount = linkedAccount && LIABILITY_ACCOUNT_KINDS.has(linkedAccount.kind) && linkedAccount.currencyCode === debt.currencyCode ? linkedAccount : undefined;
  const canPay = !isInstallmentPlan && !!debtAccount && !!household && !!userId;
  const needsLink = !isInstallmentPlan && !debtAccount;
  const linkCandidates = accounts.filter(
    (a) => a.kind === "loan" && a.archivedAt === null && a.currencyCode === debt.currencyCode && !allDebts.some((d) => d.id !== debt.id && d.accountId === a.id)
  );
  // Alta de una cuenta para una deuda vieja: solo el capital pendiente. El
  // interés futuro no es deuda actual e inflaría pasivo y patrimonio.
  const outstandingPrincipal = items.length > 0 ? pending.reduce((sum, i) => sum + i.principalAmount, 0n) : remainingTotal;
  // Con cuenta, el saldo del préstamo es la fuente de verdad del capital (incluye lo acumulado).
  const settlePrincipal = debtAccount ? debtAccountOutstanding(debtAccount) : 0n;

  const min = (a: bigint, b: bigint) => (a < b ? a : b);

  const afterWrite = () => {
    invalidateAfterWrite();
    invalidateAccounts();
    invalidateDebts();
    invalidateDebt();
  };

  const onPaid = (principalPaid: bigint) => {
    afterWrite();
    void queryClient.invalidateQueries({ queryKey: ["pending-debt-links"] });
    if (debtAccount && isDebtAccountSettled(debtAccount, principalPaid)) {
      toast(t("debtPayment.settledArchive"), {
        duration: 8000,
        action: {
          label: t("debtPayment.archiveAccount"),
          onClick: async () => {
            await accountsRepo.archive(debtAccount.id);
            invalidateAccounts();
          },
        },
      });
    }
  };

  const payTargetProps = (target: PayTarget) => {
    if (target.kind === "installment") {
      return { title: t("debtPayment.payInstallmentTitle", { number: target.item.number }), confirmLabel: t("debtPayment.confirm"), initialPrincipal: min(target.item.principalAmount, settlePrincipal), initialInterest: target.item.interestAmount, principalEditable: false, scheduleIds: [target.item.id] };
    }
    if (target.kind === "settle") {
      return { title: t("debtPayment.settleTitle"), confirmLabel: t("debtPayment.confirmSettle"), initialPrincipal: settlePrincipal, initialInterest: 0n, principalEditable: false, scheduleIds: pending.map((i) => i.id) };
    }
    return { title: t("debtPayment.payTitle"), confirmLabel: t("debtPayment.confirm"), initialPrincipal: 0n, initialInterest: 0n, principalEditable: true, scheduleIds: [] as string[] };
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <div style={{ paddingTop: 16, display: "flex", flexDirection: "column", gap: 20, paddingBottom: 24 }}>
        <div style={{ textAlign: "center" }}>
          <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t(DEBT_KIND_MESSAGE_KEY[debt.kind])}</div>
          <Amount value={money(remainingTotal, debt.currencyCode)} size="hero" fit showSign={false} polarity="neutral" tabular style={{ marginTop: 6 }} />
          <div className="t-caption" style={{ color: "var(--text-muted)", marginTop: 4 }}>{t("debtDetailPage.remaining")}</div>
        </div>

        {items.length > 0 ? (
          <div>
            <ProgressBar value={progress} height={8} />
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>
              {t("debtDetailPage.installmentsProgress", { paid: paid.length, total: items.length })}
            </div>
          </div>
        ) : null}

        <div style={{ display: "flex", gap: 16 }}>
          <StatTile label={t("debtDetailPage.paidSoFar")} value={formatAmountCompact(money(paidTotal, debt.currencyCode), { showSign: false })} style={{ flex: 1 }} />
          {nextInstallment ? (
            <StatTile label={t("debtDetailPage.nextDue")} value={formatDateShort(locale, new Date(nextInstallment.dueDate))} style={{ flex: 1 }} />
          ) : null}
        </div>

        <div>
          <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("debtDetailPage.schedule")}</div>
          {items.length === 0 ? (
            <p className="t-body" style={{ color: "var(--text-muted)", marginTop: 8 }}>{t("debtDetailPage.noSchedule")}</p>
          ) : (
            [...items].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((item) => {
              const isPaid = item.paidAt !== null;
              const syncing = isSyncing(item);
              return (
                <ListRow
                  key={item.id}
                  label={t("debtDetailPage.installmentNumber", { number: item.number, total: debt.installmentCount ?? items.length })}
                  meta={isPaid ? t("debtDetailPage.installmentPaidOn", { date: formatDateShort(locale, new Date(item.paidAt!)) }) : syncing ? t("debtDetailPage.installmentSyncing") : formatDateShort(locale, new Date(item.dueDate))}
                  variant="value"
                  icon={isPaid || syncing ? "check" : undefined}
                  iconBackground={isPaid || syncing ? "var(--good)" : undefined}
                  value={<Amount value={money(item.principalAmount + item.interestAmount, debt.currencyCode)} size="body" showSign={false} polarity="neutral" tabular />}
                  onClick={() => {
                    if (syncing) return;
                    if (!isPaid) setInstallmentSheet(item);
                    else if (item.transactionId === null) void unmarkInstallment(item.id);
                    // Pagada con un movimiento real: se abre ese movimiento en vez de desmarcarla a ciegas.
                    else router.push(`/transactions?tx=${item.transactionId}`);
                  }}
                />
              );
            })
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {canPay && remainingTotal > 0n ? (
            <>
              {/* Único primario de la pantalla: con cronograma paga la próxima cuota, sin él abre el pago libre. */}
              <Button fullWidth onClick={() => setPayTarget(nextInstallment ? { kind: "installment", item: nextInstallment } : { kind: "free" })}>
                {t("debtDetailPage.payAction")}
              </Button>
              <Button variant="secondary" fullWidth onClick={() => setPayTarget({ kind: "settle" })}>
                {t("debtDetailPage.settleAction")}
              </Button>
            </>
          ) : null}
          {canPay ? (
            <Button variant="secondary" fullWidth onClick={() => setAddOpen(true)}>
              {t("debtDetailPage.addAction")}
            </Button>
          ) : null}
          {needsLink ? (
            <>
              {linkedAccount ? <p className="t-caption" style={{ color: "var(--text-muted)", margin: 0 }}>{t("debtDetailPage.accountMismatch", { currency: debt.currencyCode })}</p> : null}
              <Button variant="secondary" fullWidth onClick={() => setLinkOpen(true)}>
                {t("debtDetailPage.linkAction")}
              </Button>
            </>
          ) : null}
          <Button variant="secondary" fullWidth={false} onClick={() => router.push(`/debts/${debt.id}/edit`)}>
            {t("debtDetailPage.editDebt")}
          </Button>
          {/* Destructiva pero neutra (borde, sin relleno): no suma violeta ni compite con "Editar". */}
          <Button variant="danger" fullWidth={false} onClick={deleteDebt}>
            {t("debtDetailPage.deleteDebt")}
          </Button>
        </div>
      </div>

      {installmentSheet ? (
        <Sheet open title={t("debtDetailPage.installmentSheetTitle", { number: installmentSheet.number })} onClose={() => setInstallmentSheet(null)} height={320}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {canPay ? (
              <ListRow icon="check" label={t("debtDetailPage.payInstallment")} onClick={() => { setPayTarget({ kind: "installment", item: installmentSheet }); setInstallmentSheet(null); }} />
            ) : null}
            {isInstallmentPlan ? <p className="t-caption" style={{ color: "var(--text-muted)", margin: "0 0 8px" }}>{t("debtDetailPage.installmentFromCard")}</p> : null}
            <ListRow label={t("debtDetailPage.markPaidWithoutPayment")} meta={t("debtDetailPage.markPaidHint")} onClick={() => void markInstallmentWithoutPayment(installmentSheet.id)} />
          </div>
        </Sheet>
      ) : null}

      {payTarget && canPay && debtAccount && household && userId ? (
        <PayDebtSheet
          {...payTargetProps(payTarget)}
          debt={debt}
          debtAccount={debtAccount}
          accounts={accounts}
          household={household}
          userId={userId}
          locale={locale}
          onClose={() => setPayTarget(null)}
          onPaid={(_result, principalPaid) => onPaid(principalPaid)}
        />
      ) : null}

      {addOpen && canPay && debtAccount && household && userId ? (
        <AddToDebtSheet debt={debt} debtAccount={debtAccount} accounts={accounts} household={household} userId={userId} locale={locale} onClose={() => setAddOpen(false)} onAdded={afterWrite} />
      ) : null}

      {linkOpen && needsLink && household && userId ? (
        <LinkDebtAccountSheet debt={debt} outstanding={outstandingPrincipal} candidates={linkCandidates} household={household} userId={userId} locale={locale} onClose={() => setLinkOpen(false)} onLinked={afterWrite} />
      ) : null}
    </div>
  );
}
