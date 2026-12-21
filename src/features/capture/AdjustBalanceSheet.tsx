"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Button, Keypad, Sheet } from "@/design-system";
import { useHaptics } from "@/components/motion";
import { usePinUnlocked } from "@/components/pin-gate";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { useInvalidateAccounts } from "@/hooks/use-accounts";
import { useInvalidateAfterTransactionWrite } from "@/hooks/use-transactions";
import { computeReconcileDiff } from "@/features/accounts/reconcile-diff";
import { createReconcileAdjustment } from "@/features/accounts/create-reconcile-adjustment";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { showUndoToast } from "@/lib/undo-toast";
import { numberLocaleForUiLocale, type Locale } from "@/i18n/formatting";
import type { AccountRow } from "@/lib/db/schema";

export interface AdjustBalanceSheetProps {
  open: boolean;
  onClose: () => void;
  /** La cuenta de origen (de liquidez: los pasivos nunca llegan acá). */
  account: AccountRow | undefined;
  /** Cuánto se descuenta, en la moneda de la cuenta — solo para la pista. `null` = sin cotización, sin pista. */
  debit: bigint | null;
  purpose: "expense" | "transfer" | "cardPayment";
}

/**
 * #031 — "Ajustar saldo" dentro de la captura. Misma mecánica que
 * `/accounts/[id]/reconcile` (mismo cálculo, mismos textos, mismo ajuste
 * `kind: "adjustment"`), pero como sheet: ir a esa ruta desmontaría la
 * captura y se perdería el borrador. El ajuste es auditable y se puede
 * deshacer desde el toast.
 */
export function AdjustBalanceSheet({ open, onClose, account, debit, purpose }: AdjustBalanceSheetProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const haptic = useHaptics();
  const pinUnlocked = usePinUnlocked();
  const { data: household } = useCurrentHousehold();
  const userId = useEffectiveUserId();
  const invalidateAccounts = useInvalidateAccounts(household?.id);
  const invalidateTransactions = useInvalidateAfterTransactionWrite(household?.id);
  const [expr, setExpr] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const close = () => {
    setExpr("");
    setFailed(false);
    onClose();
  };

  if (!account) return null;

  const currentBalance = money(account.currentBalance, account.currencyCode);
  const bankBalance = evaluateKeypadExpression(expr || "0", account.currencyCode, numberLocaleForUiLocale(locale));
  const { diff, hasDiff, negativeLiquidity } = computeReconcileDiff({ bankBalance, currentBalance, expr });
  const canConfirm = hasDiff && !negativeLiquidity && !!household && !!userId && !saving;

  const handleConfirm = async () => {
    if (!canConfirm || !household || !userId) return;
    setSaving(true);
    setFailed(false);
    try {
      const adjustment = await createReconcileAdjustment({ household, userId, account, diff, note: t("accountsPage.reconcile.adjustmentNote") });
      invalidateAccounts();
      invalidateTransactions();
      haptic("success");
      setExpr("");
      onClose();
      // Reversible, no confirmable: el ajuste ya está hecho y se puede deshacer.
      showUndoToast(
        t("accountsPage.reconcile.reconciled"),
        t("capture.undo"),
        async () => {
          await transactionsRepo.softDelete(adjustment.id);
          invalidateAccounts();
          invalidateTransactions();
        },
        t("common.undoFailed")
      );
    } catch {
      // El sheet queda abierto y el borrador intacto: se puede reintentar.
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={open} title={t("capture.funds.adjustTitle", { account: account.name })} onClose={close}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ textAlign: "center" }}>
          <span className="t-label" style={{ color: "var(--text-secondary)" }}>
            {t("accountsPage.reconcile.prompt", { account: account.name })}
          </span>
          <div style={{ marginTop: 8, fontFamily: "var(--font-mono)", fontSize: 32 }}>
            {account.currencyCode} {expr || "0"}
          </div>
          <div style={{ marginTop: 8, fontSize: 13, color: "var(--text-muted)" }}>
            {t("accountsPage.reconcile.yourRecord")}{" "}
            <Amount value={currentBalance} size="label" showSign={false} polarity="neutral" tabular privacy={!pinUnlocked} />
          </div>
          {debit !== null ? (
            <div style={{ marginTop: 4, fontSize: 13, color: "var(--text-muted)" }}>
              {t("capture.funds.adjustHint", { purpose, debit: formatAmount(money(debit, account.currencyCode), { showSign: false }) })}
            </div>
          ) : null}
          {negativeLiquidity ? (
            <p role="alert" style={{ marginTop: 8, fontSize: 14, color: "var(--text-primary)" }}>
              {t("accountsPage.reconcile.liquidityNegative")}
            </p>
          ) : null}
          {failed ? (
            <p role="alert" style={{ marginTop: 8, fontSize: 14, color: "var(--text-primary)" }}>
              {t("capture.funds.adjustFailed", { purpose })}
            </p>
          ) : null}
        </div>
        <Keypad onKey={(k) => setExpr((s) => (k === "backspace" ? s.slice(0, -1) : s + (k === "," ? "," : k)))} onClear={() => setExpr("")} onSubmit={canConfirm ? handleConfirm : undefined} />
        {/* Pegado al pie del área que scrollea: a 375×667 el keypad no entra
            junto con el resto, y "Crear ajuste" no puede quedar cortado. */}
        <div style={{ position: "sticky", bottom: 0, background: "var(--surface-2)", paddingTop: 8 }}>
          <Button disabled={!canConfirm} onClick={handleConfirm}>
            {hasDiff ? t("accountsPage.reconcile.createAdjustment") : t("accountsPage.reconcile.noDifference")}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
