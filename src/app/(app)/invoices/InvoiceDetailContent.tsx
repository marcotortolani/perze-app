"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Button, EmptyState, ErrorState, Skeleton, SkeletonRow, StatusBadge } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useInvalidateInvoices, useInvoice, useInvoicePartner } from "@/hooks/use-invoices";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { useTags } from "@/hooks/use-tags";
import { decimalSeparatorForLocale, formatNumericDate, type Locale } from "@/i18n/formatting";
import { todayIso } from "@/lib/dates/today";
import { money } from "@/lib/money/money";
import { InvoiceError, invoicesRepo } from "@/lib/repos/invoices-repo";
import { showUndoToast } from "@/lib/undo-toast";
import { useDateFormatPreference } from "@/stores/format-preferences-store";
import { bpsToPercentText } from "@/features/invoices/invoice-format";
import { daysSince } from "@/features/invoices/invoice-list";
import { missingForIssue } from "@/features/invoices/invoice-math";

/**
 * M1 — detalle de una factura (solo lectura). No llama a `usePageHeader`: en desktop lista y detalle están
 * montados a la vez y el header lo registra `page.tsx` (receta de master-detail de CLAUDE.md).
 *
 * Acciones por estado: borrador → Completar / Borrar; pendiente → Editar / Anular; cobrada → solo número y
 * nota; anulada → Deshacer anulación. "Se cobró" es #070: queda marcado el lugar, sin botón muerto.
 */
export function InvoiceDetailContent({ id }: { id: string }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const dateFormat = useDateFormatPreference();
  const separator = decimalSeparatorForLocale(locale);
  const { data: household } = useCurrentHousehold();
  const query = useInvoice(id);
  const { data: invoice } = query;
  const { data: tags = [] } = useTags(household?.id);
  const { data: partner } = useInvoicePartner(invoice?.partnerId ?? undefined);
  const invalidate = useInvalidateInvoices(household?.id);
  const [busy, setBusy] = useState(false);
  const errorState = useQueryErrorState(query, { what: t("invoicing.detail.errorWhat"), next: t("invoicing.detail.errorNext") });

  if (errorState) return <ErrorState {...errorState} />;
  if (query.isLoading || !household) {
    return (
      <div className="flex flex-col gap-3 pt-4">
        <Skeleton width={160} height={40} />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  }
  if (!invoice || invoice.deletedAt !== null) {
    return <EmptyState message={t("invoicing.errors.notFound")} actionLabel={t("invoicing.detail.backToList")} onAction={() => router.back()} />;
  }

  const currency = invoice.currencyCode ?? household.baseCurrency;
  const amount = (value: bigint | null) => <Amount value={money(value ?? 0n, currency)} size="body" showSign={false} polarity="neutral" tabular />;
  const client = tags.find((tag) => tag.id === invoice.clientTagId)?.name;
  const dayLabel = (iso: string) => formatNumericDate(locale, new Date(`${iso}T12:00:00`), dateFormat);
  const instantLabel = (iso: string) => formatNumericDate(locale, new Date(iso), dateFormat);
  const number = invoice.number?.trim() ?? "";
  const rate = invoice.taxRateBps === null ? null : `${bpsToPercentText(invoice.taxRateBps, separator)} %`;

  const missing = missingForIssue({ number: invoice.number, clientTagId: invoice.clientTagId, issuedOn: invoice.issuedOn, accountId: invoice.accountId, netAmount: invoice.netAmount, taxRateBps: invoice.taxRateBps, partnerId: invoice.partnerId, partnerShareBps: invoice.partnerShareBps });
  const fields = new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(missing.map((m) => t(`invoicing.form.missing.${m}`)));
  const days = invoice.issuedOn ? daysSince(invoice.issuedOn, todayIso()) : 0;

  const badge = (() => {
    switch (invoice.status) {
      case "draft":
        return <StatusBadge status="neutral" icon="edit">{t("invoicing.detail.badgeDraft", { fields })}</StatusBadge>;
      case "issued":
        return days >= 1 ? <StatusBadge status="neutral" ageDays={days} icon="clock">{t("invoicing.detail.badgePendingAge", { days })}</StatusBadge> : <StatusBadge status="neutral" icon="clock">{t("invoicing.detail.badgePending")}</StatusBadge>;
      case "collected":
        return <StatusBadge status="neutral" icon="check">{t("invoicing.detail.badgeCollected", { date: invoice.collectedAt ? instantLabel(invoice.collectedAt) : "" })}</StatusBadge>;
      case "void":
        return <StatusBadge status="neutral" icon="close">{t("invoicing.detail.badgeVoid", { date: invoice.issuedOn ? dayLabel(invoice.issuedOn) : "" })}</StatusBadge>;
    }
  })();

  const heroLabel = { draft: t("invoicing.detail.heroDraft"), issued: t("invoicing.detail.heroPending"), collected: t("invoicing.detail.heroCollected"), void: t("invoicing.detail.heroVoid") }[invoice.status];
  const heroValue = invoice.status === "draft" ? invoice.netAmount : invoice.totalAmount;
  const subtitle = invoice.issuedOn && client ? t("invoicing.detail.subtitleIssued", { client, date: dayLabel(invoice.issuedOn) }) : client ? t("invoicing.detail.subtitleClient", { client }) : null;
  const note = invoice.status === "void" ? t("invoicing.detail.voidNote") : invoice.status === "draft" ? t("invoicing.detail.draftNote") : null;

  /** Ejecuta la acción; un `InvoiceError` se explica con su mensaje, cualquier otro es genérico. */
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast.error(e instanceof InvoiceError ? t(`invoicing.errors.${e.code}`) : t("invoicing.detail.actionFailed"));
    } finally {
      setBusy(false);
    }
  };

  const voidInvoice = () =>
    run(async () => {
      await invoicesRepo.markVoid(invoice.id);
      invalidate();
      showUndoToast(
        t("invoicing.detail.voided", { number }),
        t("common.undo"),
        async () => {
          await invoicesRepo.unvoid(invoice.id);
          invalidate();
        },
        t("common.undoFailed")
      );
    });
  const unvoidInvoice = () =>
    run(async () => {
      await invoicesRepo.unvoid(invoice.id);
      invalidate();
      showUndoToast(t("invoicing.detail.unvoided"), t("common.undo"), async () => {
        await invoicesRepo.markVoid(invoice.id);
        invalidate();
      }, t("common.undoFailed"));
    });
  const deleteDraft = () =>
    run(async () => {
      await invoicesRepo.softDelete(invoice.id);
      invalidate();
      showUndoToast(
        t("invoicing.detail.draftDeleted"),
        t("common.undo"),
        async () => {
          await invoicesRepo.restore(invoice.id);
          invalidate();
        },
        t("common.undoFailed")
      );
      router.back();
    });

  const edit = () => router.push(`/invoices/${invoice.id}/edit`);

  return (
    <div className="flex flex-col gap-5 pb-6 pt-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="t-caption text-text-muted">{heroLabel}</span>
        <Amount value={money(heroValue ?? 0n, currency)} size="hero" fit showSign={false} polarity="neutral" />
        {badge}
        {subtitle ? <span className="t-label text-text-secondary">{subtitle}</span> : null}
        {note ? <span className="t-label text-text-muted">{note}</span> : null}
      </div>

      <section className="flex flex-col gap-1" aria-label={t("invoicing.detail.invoiceCaption")}>
        <span className="t-caption text-text-muted">{number === "" ? t("invoicing.detail.invoiceCaption") : t("invoicing.list.invoiceTitle", { number })}</span>
        <div className="flex min-h-9 items-center justify-between">
          <span className="t-body text-text-secondary">{t("invoicing.detail.net")}</span>
          {amount(invoice.netAmount)}
        </div>
        <div className="flex min-h-9 items-center justify-between gap-2">
          <span className="t-body text-text-secondary">
            {invoice.taxRateBps === 0 ? t("invoicing.detail.taxExempt") : rate ? t("invoicing.detail.tax", { rate }) : t("invoicing.detail.taxExempt")}
            {invoice.taxOverridden ? ` · ${t("invoicing.detail.taxCorrected")}` : ""}
          </span>
          {amount(invoice.taxAmount)}
        </div>
        <div className="flex min-h-9 items-center justify-between">
          <span className="t-body font-semibold text-text-primary">{t("invoicing.detail.total")}</span>
          {amount(invoice.totalAmount)}
        </div>
      </section>

      {invoice.partnerId !== null && invoice.partnerShareBps !== null ? (
        <section className="flex flex-col gap-1" aria-label={t("invoicing.detail.splitCaption")}>
          <span className="t-caption text-text-muted">{t("invoicing.detail.splitCaption")}</span>
          <div className="flex min-h-9 items-center justify-between gap-2">
            <span className="t-body text-text-secondary">{t("invoicing.detail.partnerLine", { name: partner?.name ?? "", percent: `${bpsToPercentText(invoice.partnerShareBps, separator)} %` })}</span>
            {amount(invoice.partnerAmount)}
          </div>
          <div className="flex min-h-9 items-center justify-between">
            <span className="t-body text-text-secondary">{t("invoicing.detail.ownLine")}</span>
            {amount(invoice.netAmount !== null && invoice.partnerAmount !== null ? invoice.netAmount - invoice.partnerAmount : null)}
          </div>
        </section>
      ) : null}

      {invoice.note && invoice.note.trim() !== "" ? <p className="t-body text-text-secondary">{invoice.note}</p> : null}

      <div className="flex flex-col gap-2 pt-2">
        {invoice.status === "draft" ? (
          <>
            <Button size="lg" onClick={edit}>{t("invoicing.detail.complete")}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void deleteDraft()}>{t("invoicing.detail.deleteDraft")}</Button>
          </>
        ) : null}
        {invoice.status === "issued" ? (
          <>
            {/* "Se cobró" va acá como acción primaria: es #070 (E7-4). Hasta entonces no hay botón, para no dejar uno muerto. */}
            <Button variant="secondary" onClick={edit}>{t("invoicing.detail.edit")}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => void voidInvoice()}>{t("invoicing.detail.void")}</Button>
          </>
        ) : null}
        {invoice.status === "collected" ? <Button variant="secondary" onClick={edit}>{t("invoicing.detail.editNumberNote")}</Button> : null}
        {invoice.status === "void" ? <Button variant="secondary" disabled={busy} onClick={() => void unvoidInvoice()}>{t("invoicing.detail.unvoid")}</Button> : null}
      </div>
    </div>
  );
}
