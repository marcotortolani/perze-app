"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { AccountRow as AccountRowUi, Button, Keypad, Sheet } from "@/design-system";
import { usePinUnlocked } from "@/components/pin-gate";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { numberLocaleForUiLocale, type Locale } from "@/i18n/formatting";
import { addToDebt, debtPaymentSources } from "@/features/debts/pay-debt";
import { ACCOUNT_KIND_ICON } from "@/lib/reference/account-kind-labels";
import { accountColorVar } from "@/lib/reference/account-colors";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import type { Debt } from "@/lib/repos/debts-repo";

export interface AddToDebtSheetProps {
  debt: Debt;
  debtAccount: AccountRow;
  accounts: readonly AccountRow[];
  household: HouseholdRow;
  userId: string;
  locale: Locale;
  onClose: () => void;
  onAdded: () => void;
}

/**
 * "Sumar a la deuda": llegó más plata prestada. Se registra como
 * transferencia préstamo → cuenta elegida (ver `planAddToDebt`). Se monta
 * solo mientras está abierta.
 */
export function AddToDebtSheet({ debt, debtAccount, accounts, household, userId, locale, onClose, onAdded }: AddToDebtSheetProps) {
  const t = useTranslations();
  const pinUnlocked = usePinUnlocked();
  const [target, setTarget] = useState<AccountRow | null>(null);
  const [expr, setExpr] = useState("");
  const [saving, setSaving] = useState(false);
  const numberLocale = numberLocaleForUiLocale(locale);

  let amount = 0n;
  try {
    amount = evaluateKeypadExpression(expr || "0", debt.currencyCode, numberLocale).amount;
  } catch {
    amount = 0n;
  }

  const confirm = async () => {
    if (!target || saving || amount <= 0n) return;
    setSaving(true);
    try {
      // Otra moneda: la cotización la resuelve el guardado (del día o `pending`), nunca un 1 inventado.
      await addToDebt({ household, userId, debtAccount, target, amount, rate: null, occurredAt: new Date().toISOString(), note: t("debtPayment.addNote", { name: debt.name }), locale });
      toast(t("debtPayment.added"));
      onClose();
      onAdded();
    } catch {
      toast.error(t("debtPayment.error"));
    } finally {
      setSaving(false);
    }
  };

  if (!target) {
    return (
      <Sheet open title={t("debtPayment.addPickTarget")} onClose={onClose} height={560}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <p className="t-caption" style={{ color: "var(--text-muted)", margin: "0 0 8px" }}>{t("debtPayment.addHint")}</p>
          {debtPaymentSources(accounts, debtAccount).map((a) => (
            <AccountRowUi key={a.id} name={a.name} meta={a.currencyCode} balance={money(a.currentBalance, a.currencyCode)} icon={ACCOUNT_KIND_ICON[a.kind]} iconBackground={accountColorVar(a.color)} privacy={!pinUnlocked} onClick={() => setTarget(a)} />
          ))}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open title={t("debtPayment.addTitle")} onClose={onClose}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ textAlign: "center", fontFamily: "var(--font-mono)", fontSize: 28 }}>{debt.currencyCode} {formatAmount(money(amount, debt.currencyCode), { showSign: false, showSymbol: false })}</div>
        {target.currencyCode !== debtAccount.currencyCode ? <p className="t-caption" style={{ textAlign: "center", color: "var(--text-muted)", margin: 0 }}>{t("debtPayment.addFxHint")}</p> : null}
        <Keypad operators={false} onKey={(k) => setExpr((s) => (k === "backspace" ? s.slice(0, -1) : s + k))} onClear={() => setExpr("")} />
        <Button disabled={saving || amount <= 0n} onClick={() => void confirm()}>{t("debtPayment.addConfirm")}</Button>
      </div>
    </Sheet>
  );
}
