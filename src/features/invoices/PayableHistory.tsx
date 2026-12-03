"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Amount, ListRow } from "@/design-system";
import { useAccounts } from "@/hooks/use-accounts";
import { useInvoices } from "@/hooks/use-invoices";
import { useTags } from "@/hooks/use-tags";
import { formatNumericDate, type Locale } from "@/i18n/formatting";
import { money } from "@/lib/money/money";
import { useDateFormatPreference } from "@/stores/format-preferences-store";
import type { TransactionRow } from "@/lib/db/schema";
import { invoiceEntryLabel, payableEntry } from "@/features/invoices/payable-history";

/** Cuántos movimientos se listan; el detalle de cuenta usa el mismo tope. */
const HISTORY_LIMIT = 20;

export interface PayableHistoryProps {
  /** Pasivo (`kind = 'payable'`) cuyo historial se muestra. */
  liabilityId: string;
  /** Moneda del pasivo: en la que se muestran todos los montos. */
  currency: string;
  householdId: string;
  /** Movimientos de la cuenta, del más nuevo al más viejo. */
  transactions: readonly TransactionRow[];
}

/**
 * M5 — historial de un pasivo de Facturación: cada cobro que subió lo que se debe ("Factura N · cliente",
 * con link a la factura) y cada pago que lo bajó ("Pago desde …"). El signo y la palabra llevan el sentido,
 * no el color. Se carga diferido desde el detalle de la cuenta, solo con el módulo prendido (C16).
 */
export function PayableHistory({ liabilityId, currency, householdId, transactions }: PayableHistoryProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const dateFormat = useDateFormatPreference();
  const { data: invoices = [] } = useInvoices(householdId);
  const { data: tags = [] } = useTags(householdId);
  const { data: accounts = [] } = useAccounts(householdId);

  const labels = {
    invoice: (number: string) => t("invoicing.history.invoice", { number }),
    invoiceWithClient: (number: string, client: string) => t("invoicing.history.invoiceClient", { number, client }),
    invoiceBare: t("invoicing.history.invoiceBare"),
  };

  const rows = transactions.flatMap((tx) => {
    const entry = payableEntry(tx, liabilityId);
    return entry === null ? [] : [{ tx, entry }];
  });

  if (rows.length === 0) {
    return <p className="t-body mt-2 text-text-muted">{t("accountsPage.detail.noTransactions")}</p>;
  }

  return (
    <div className="flex flex-col">
      {rows.slice(0, HISTORY_LIMIT).map(({ tx, entry }) => {
        const invoice = entry.invoiceId !== null ? invoices.find((i) => i.id === entry.invoiceId) : undefined;
        const client = invoice?.clientTagId ? tags.find((tag) => tag.id === invoice.clientTagId)?.name : undefined;
        const sourceName = tx.accountId !== liabilityId ? accounts.find((a) => a.id === tx.accountId)?.name : undefined;
        const label =
          entry.type === "invoice"
            ? invoiceEntryLabel(invoice, client, tx.note, labels)
            : entry.type === "payment"
              ? sourceName
                ? t("invoicing.history.paymentFrom", { account: sourceName })
                : t("invoicing.history.payment")
              : (tx.note ?? t("transactions.list.movement"));
        const kindWord = entry.type === "invoice" ? t("invoicing.history.kindCollect") : entry.type === "payment" ? t("invoicing.history.kindPayment") : t("invoicing.history.kindOther");
        const effectWord = entry.direction === "add" ? t("invoicing.history.adds") : t("invoicing.history.subtracts");
        const date = formatNumericDate(locale, new Date(tx.occurredAt), dateFormat);
        // Signo y palabra, nunca color: lo que se debe sube (+) o baja (−).
        const sign = entry.direction === "add" ? t("invoicing.history.signAdd") : t("invoicing.history.signSubtract");
        return (
          <ListRow
            key={tx.id}
            label={label}
            meta={`${date} · ${kindWord} · ${effectWord}`}
            variant="value"
            value={
              <span className="inline-flex items-baseline gap-1">
                <span aria-hidden="true">{sign}</span>
                <Amount value={money(entry.amount, currency)} size="label" showSign={false} polarity="neutral" tabular />
              </span>
            }
            chevron
            onClick={() => router.push(entry.invoiceId !== null ? `/invoices?invoice=${entry.invoiceId}` : `/transactions?tx=${tx.id}`)}
          />
        );
      })}
    </div>
  );
}
