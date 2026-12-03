"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/design-system";
import { useAccounts } from "@/hooks/use-accounts";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useHouseholdMembers } from "@/hooks/use-household-members";
import { useInvoicePartners } from "@/hooks/use-invoices";
import { useTransactions } from "@/hooks/use-transactions";
import type { Locale } from "@/i18n/formatting";
import type { AccountRow } from "@/lib/db/schema";
import { debtAccountOutstanding, debtPaymentSources } from "@/features/debts/pay-debt";
import { defaultPaymentSourceId } from "@/features/invoices/default-payment-source";
import { liabilityKindFor } from "@/features/invoices/invoice-list";
import { PayLiabilitySheet } from "@/features/invoices/PayLiabilitySheet";

export interface PayLiabilityButtonProps {
  /** Pasivo `payable` a pagar. */
  account: AccountRow;
  /** En la lista de facturas va secundario (el primario es "Nueva factura"); en el detalle del pasivo, primario. */
  variant: "primary" | "secondary";
  size?: "sm" | "md" | "lg" | undefined;
  fullWidth?: boolean | undefined;
}

/**
 * "Pagar" de un pasivo de Facturación: el botón y el sheet M4 con sus datos. Se carga diferido (C16) desde el
 * detalle de cuenta y la lista de facturas, solo con el módulo prendido. No se dibuja si no hay nada que pagar
 * o si quien mira es solo lector (un viewer no escribe).
 */
export function PayLiabilityButton({ account, variant, size, fullWidth }: PayLiabilityButtonProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const userId = useEffectiveUserId();
  const { data: household } = useCurrentHousehold();
  const { data: accounts = [] } = useAccounts(household?.id);
  const { data: transactions = [] } = useTransactions(household?.id);
  const { data: partners = [] } = useInvoicePartners(household?.id, true);
  const { data: members } = useHouseholdMembers(household?.id);

  const sources = useMemo(() => debtPaymentSources(accounts, account), [accounts, account]);
  const defaultSourceId = useMemo(() => defaultPaymentSourceId(account.id, transactions, sources), [account.id, transactions, sources]);

  const role = members?.find((m) => m.profileId === userId)?.role;
  if (!household || typeof userId !== "string" || role === undefined || role === "viewer") return null;
  if (debtAccountOutstanding(account) === 0n) return null;

  const kind = liabilityKindFor(account, partners, household.id);
  const label = kind.kind === "tax" ? t("invoicing.list.liabilityTax") : kind.kind === "partner" ? t("invoicing.list.liabilityPartner", { name: kind.partnerName ?? "" }) : t("invoicing.list.liabilityOther", { name: account.name });

  return (
    <>
      <Button variant={variant} {...(size ? { size } : {})} {...(fullWidth !== undefined ? { fullWidth } : {})} onClick={() => setOpen(true)}>
        {t("invoicing.pay.button")}
      </Button>
      {open ? <PayLiabilitySheet liabilityAccount={account} label={label} sources={sources} defaultSourceId={defaultSourceId} household={household} userId={userId} locale={locale} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
