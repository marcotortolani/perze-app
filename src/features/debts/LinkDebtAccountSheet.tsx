"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { ListRow, Sheet } from "@/design-system";
import { formatAmountCompact } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { debtsRepo, type Debt } from "@/lib/repos/debts-repo";
import { accountsRepo } from "@/lib/repos/accounts-repo";
import { createDebtAccount } from "@/features/debts/debt-account";
import type { Locale } from "@/i18n/formatting";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";

export interface LinkDebtAccountSheetProps {
  debt: Debt;
  /** Lo que se debe hoy, en la moneda de la deuda: saldo inicial `-pendiente`. */
  outstanding: bigint;
  /** Cuentas de préstamo ya existentes, en la moneda de la deuda y sin otra deuda vinculada. */
  candidates: readonly AccountRow[];
  household: HouseholdRow;
  userId: string;
  locale: Locale;
  onClose: () => void;
  onLinked: () => void;
}

/** Deudas viejas sin cuenta: crea el préstamo con saldo `-pendiente` o vincula uno existente. Se monta solo mientras está abierta. */
export function LinkDebtAccountSheet({ debt, outstanding, candidates, household, userId, locale, onClose, onLinked }: LinkDebtAccountSheetProps) {
  const t = useTranslations();
  const [saving, setSaving] = useState(false);

  const afterLinked = () => {
    toast(t("debtPayment.linked"));
    onClose();
    onLinked();
  };

  const link = async (accountId: string) => {
    await debtsRepo.update(debt.id, { accountId });
    afterLinked();
  };

  const run = async (action: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    try {
      await action();
    } catch {
      toast.error(t("debtPayment.linkError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open title={t("debtPayment.linkTitle")} onClose={onClose} height={480}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <p className="t-caption" style={{ color: "var(--text-muted)", margin: "0 0 8px" }}>{t("debtDetailPage.linkHint")}</p>
        <ListRow
          icon="plus"
          label={t("debtPayment.linkCreate")}
          meta={t("debtPayment.linkCreateMeta", { amount: formatAmountCompact(money(outstanding, debt.currencyCode), { showSign: false }) })}
          disabled={saving}
          onClick={() =>
            void run(async () => {
              const account = await createDebtAccount({
                household,
                fullHousehold: household,
                userId,
                name: debt.name,
                currencyCode: debt.currencyCode,
                interestRate: debt.interestRate,
                termMonths: debt.termMonths,
                owed: outstanding,
                receivedInto: null,
                locale,
                note: "",
              });
              try {
                await debtsRepo.update(debt.id, { accountId: account.id });
              } catch (error) {
                // `debts` va directo a Supabase y puede fallar: sin vínculo la cuenta
                // nueva sería un pasivo huérfano que además se duplicaría al reintentar.
                // El rollback cubre SOLO el update: si fallara algo después, la cuenta
                // ya quedó vinculada y archivarla rompería la deuda.
                await accountsRepo.archive(account.id).catch(() => {});
                throw error;
              }
              afterLinked();
            })
          }
        />
        <div className="t-caption" style={{ color: "var(--text-muted)", margin: "12px 0 4px" }}>{t("debtPayment.linkExisting")}</div>
        {candidates.length === 0 ? (
          <p className="t-body" style={{ color: "var(--text-muted)", margin: 0 }}>{t("debtPayment.linkNone", { currency: debt.currencyCode })}</p>
        ) : (
          candidates.map((a) => <ListRow key={a.id} label={a.name} meta={a.currencyCode} disabled={saving} onClick={() => void run(() => link(a.id))} />)
        )}
      </div>
    </Sheet>
  );
}
