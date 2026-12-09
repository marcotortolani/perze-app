"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Amount } from "@/design-system";
import { money } from "@/lib/money/money";
import type { AccountRow } from "@/lib/db/schema";
import type { CollectionBreakdown as Breakdown } from "./invoice-collection-rows";

interface LineProps {
  label: string;
  amount: bigint;
  currency: string;
  emphasis?: boolean;
  /** Cuenta a la que lleva la línea (los pasivos). */
  href?: string;
}

function Line({ label, amount, currency, emphasis = false, href }: LineProps) {
  const labelClass = emphasis ? "t-body font-semibold text-text-primary" : "t-body text-text-secondary";
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      {href ? (
        <Link href={href} className={`${labelClass} flex min-h-11 items-center underline-offset-2 hover:underline`}>
          {label}
        </Link>
      ) : (
        <span className={labelClass}>{label}</span>
      )}
      <Amount value={money(amount, currency)} size="body" showSign={false} polarity="neutral" tabular />
    </div>
  );
}

/**
 * Desglose de un cobro de factura (#113), en el detalle de cualquiera de sus patas: lo que entró en la cuenta
 * de cobro y de dónde sale (parte propia, impuesto y socio). Sale de las patas, no de la factura, así que
 * funciona con el módulo apagado. Omite las líneas en cero.
 */
export function CollectionBreakdown({ breakdown, accounts }: { breakdown: Breakdown; accounts: readonly AccountRow[] }) {
  const t = useTranslations();
  const nameOf = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? "—";
  const { currencyCode } = breakdown;
  return (
    <section className="flex flex-col rounded-card bg-surface-1 px-4 py-3" aria-label={t("transactions.collection.breakdown.title")}>
      <span className="t-label text-text-muted">{t("transactions.collection.breakdown.title")}</span>
      <Line label={t("transactions.collection.breakdown.entered", { account: nameOf(breakdown.accountId) })} amount={breakdown.total} currency={currencyCode} emphasis />
      {breakdown.own > 0n ? <Line label={t("transactions.collection.breakdown.own")} amount={breakdown.own} currency={currencyCode} /> : null}
      {breakdown.tax ? <Line label={t("transactions.collection.breakdown.tax")} amount={breakdown.tax.amount} currency={currencyCode} href={`/accounts?account=${breakdown.tax.accountId}`} /> : null}
      {breakdown.partner ? (
        <Line label={t("transactions.collection.breakdown.partner", { name: nameOf(breakdown.partner.accountId) })} amount={breakdown.partner.amount} currency={currencyCode} href={`/accounts?account=${breakdown.partner.accountId}`} />
      ) : null}
    </section>
  );
}
