"use client";

import { useTranslations } from "next-intl";
import { Amount, StatusBadge } from "@/design-system";
import { money } from "@/lib/money/money";
import type { InvoiceAmounts } from "./invoice-math";
import type { SummaryStatus } from "./invoice-form";

export interface InvoiceSummaryProps {
  currency: string;
  netAmount: bigint | null;
  amounts: InvoiceAmounts;
  partnerName: string | null;
  status: SummaryStatus;
  /** Fecha del cobro ya formateada; solo con status collected. */
  collectedDate?: string | undefined;
}

function Line({ label, amount, currency, emphasis = false }: { label: string; amount: bigint | null; currency: string; emphasis?: boolean }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <span className={emphasis ? "t-body font-semibold text-text-primary" : "t-body text-text-secondary"}>{label}</span>
      <Amount value={money(amount ?? 0n, currency)} size="body" showSign={false} polarity="neutral" tabular />
    </div>
  );
}

/**
 * M2, solo desktop — el resumen en vivo a la derecha del formulario. En mobile son las mismas líneas, pero
 * dentro del formulario (`TaxOverrideRow` y la parte del socio), así que acá no hay nada que no se vea ya.
 */
export function InvoiceSummary({ currency, netAmount, amounts, partnerName, status, collectedDate }: InvoiceSummaryProps) {
  const t = useTranslations();
  const shared = partnerName !== null;
  return (
    <aside className="flex flex-col gap-2 rounded-card bg-surface-1 p-5" aria-label={t("invoicing.form.summary.title")}>
      <span className="t-label text-text-muted">{t("invoicing.form.summary.title")}</span>
      <Line label={t("invoicing.form.summary.net")} amount={netAmount} currency={currency} />
      <Line label={amounts.taxOverridden ? t("invoicing.form.summary.taxCorrected") : t("invoicing.form.summary.tax")} amount={amounts.taxAmount} currency={currency} />
      <Line label={t("invoicing.form.summary.total")} amount={amounts.totalAmount} currency={currency} emphasis />
      {shared || status === "collected" ? (
        <div className="mt-2 flex flex-col gap-1">
          {shared ? <Line label={t("invoicing.form.partner.part", { name: partnerName })} amount={amounts.partnerAmount} currency={currency} /> : null}
          {/* #113 — cobrada se lee igual que el desglose del movimiento: "Tu parte" siempre, con o sin socio. */}
          <Line label={t("invoicing.form.partner.own")} amount={amounts.ownAmount} currency={currency} />
        </div>
      ) : null}
      <div className="mt-2">
        {status === "collected" ? (
          <StatusBadge status="neutral" icon="check">{t("invoicing.form.collectedBadge", { date: collectedDate ?? "" })}</StatusBadge>
        ) : (
          <StatusBadge status="neutral" icon={status === "issued" ? "clock" : "edit"}>
            {status === "issued" ? t("invoicing.form.willBeIssued") : t("invoicing.form.willBeDraft")}
          </StatusBadge>
        )}
      </div>
    </aside>
  );
}
