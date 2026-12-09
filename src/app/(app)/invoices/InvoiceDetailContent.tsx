"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Banner, Button, EmptyState, ErrorState, Icon, Skeleton, SkeletonRow, StatusBadge } from "@/design-system";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useAccounts } from "@/hooks/use-accounts";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { useHouseholdMembers } from "@/hooks/use-household-members";
import { useInvalidateInvoices, useInvoice, useInvoiceLegs, useInvoiceLegsCheck, useInvoicePartner, useInvoiceSyncStatus } from "@/hooks/use-invoices";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { useTags } from "@/hooks/use-tags";
import { decimalSeparatorForLocale, formatNumericDate, type Locale } from "@/i18n/formatting";
import { localDayIso, todayIso } from "@/lib/dates/today";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { invoicesRepo, type InvoiceActor, type InvoiceLabels } from "@/lib/repos/invoices-repo";
import { showUndoToast } from "@/lib/undo-toast";
import { useDateFormatPreference } from "@/stores/format-preferences-store";
import { bpsToPercentText } from "@/features/invoices/invoice-format";
import { canDeleteInvoice, daysSince } from "@/features/invoices/invoice-list";
import { invoiceErrorKey } from "@/features/invoices/invoice-errors";
import { missingForIssue } from "@/features/invoices/invoice-math";
import { undoAccess } from "@/features/invoices/undo-access";
import { toCollectableInvoice, type LiabilityIds } from "@/features/invoices/collection";
import { partnerLiabilityId, taxLiabilityId } from "@/features/invoices/liability-accounts";
import { CollectSheet } from "@/features/invoices/CollectSheet";

/**
 * M1 — detalle de una factura (solo lectura). No llama a `usePageHeader`: en desktop lista y detalle están
 * montados a la vez y el header lo registra `page.tsx` (receta de master-detail de CLAUDE.md).
 *
 * Acciones por estado (E7-4): borrador → Completar / Borrar; pendiente → Se cobró (primaria, con fecha) /
 * Editar / Anular; cobrada → Deshacer cobro (quien cobró o un owner/admin; para el resto, una línea que
 * explica quién puede) / Rehacer cobro si los movimientos cambiaron / Editar número y nota; anulada →
 * Deshacer anulación. Nada pide confirmación: se ejecuta y se ofrece Deshacer.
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
  const { data: accounts = [] } = useAccounts(household?.id);
  const { data: members } = useHouseholdMembers(household?.id);
  const userId = useEffectiveUserId();
  const isCollected = invoice?.status === "collected";
  const { data: legs } = useInvoiceLegs(isCollected ? id : undefined);
  const { data: legsCheck } = useInvoiceLegsCheck(isCollected ? id : undefined);
  const { data: sync } = useInvoiceSyncStatus(invoice && invoice.status !== "draft" ? id : undefined);
  const [busy, setBusy] = useState(false);
  const [collectOpen, setCollectOpen] = useState(false);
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
  const amount = (value: bigint | null, bold = false) => <Amount value={money(value ?? 0n, currency)} size="body" showSign={false} polarity="neutral" tabular {...(bold ? { style: { fontWeight: "var(--weight-semibold)" } } : {})} />;
  const client = tags.find((tag) => tag.id === invoice.clientTagId)?.name;
  const dayLabel = (iso: string) => formatNumericDate(locale, new Date(`${iso}T12:00:00`), dateFormat);
  const instantLabel = (iso: string) => formatNumericDate(locale, new Date(iso), dateFormat);
  const number = invoice.number?.trim() ?? "";
  const rate = invoice.taxRateBps === null ? null : t("invoicing.form.percent", { value: bpsToPercentText(invoice.taxRateBps, separator) });

  const missing = missingForIssue({ number: invoice.number, clientTagId: invoice.clientTagId, issuedOn: invoice.issuedOn, accountId: invoice.accountId, netAmount: invoice.netAmount, taxRateBps: invoice.taxRateBps, partnerId: invoice.partnerId, partnerShareBps: invoice.partnerShareBps });
  const fields = new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(missing.map((m) => t(`invoicing.form.missing.${m}`)));
  const days = invoice.issuedOn ? daysSince(invoice.issuedOn, todayIso()) : 0;

  // Rol real del miembro (no se asume): decide si se ofrece cobrar, y quién puede deshacer. Sin miembros
  // cargados todavía no se muestra ni una cosa ni la otra, para que no parpadee la línea de "no podés".
  const member = members?.find((m) => m.profileId === userId);
  const actor: InvoiceActor | null = typeof userId === "string" && member ? { userId, role: member.role } : null;
  const canWrite = actor !== null && actor.role !== "viewer";
  const access = undoAccess(legs ?? [], actor, members ?? []);
  const collectorId = legs?.[0]?.createdBy;
  const collectedBy = collectorId && collectorId !== userId ? members?.find((m) => m.profileId === collectorId)?.displayName : undefined;
  const badge = (() => {
    switch (invoice.status) {
      case "draft":
        return <StatusBadge status="neutral" icon="edit">{t("invoicing.detail.badgeDraft", { fields })}</StatusBadge>;
      case "issued":
        return days >= 1 ? <StatusBadge status="neutral" ageDays={days} icon="clock">{t("invoicing.detail.badgePendingAge", { days })}</StatusBadge> : <StatusBadge status="neutral" icon="clock">{t("invoicing.detail.badgePending")}</StatusBadge>;
      case "collected": {
        const date = invoice.collectedAt ? instantLabel(invoice.collectedAt) : "";
        return <StatusBadge status="neutral" icon="check">{collectedBy ? t("invoicing.detail.badgeCollectedBy", { date, name: collectedBy }) : t("invoicing.detail.badgeCollected", { date })}</StatusBadge>;
      }
      case "void":
        return <StatusBadge status="neutral" icon="close">{t("invoicing.detail.badgeVoid")}</StatusBadge>;
    }
  })();

  const heroLabel = { draft: t("invoicing.detail.heroDraft"), issued: t("invoicing.detail.heroPending"), collected: t("invoicing.detail.heroCollected"), void: t("invoicing.detail.heroVoid") }[invoice.status];
  const heroValue = invoice.status === "draft" ? invoice.netAmount : invoice.totalAmount;
  const accountName = accounts.find((a) => a.id === invoice.accountId)?.name ?? "";
  const subtitle = invoice.status === "collected" && (client || accountName) ? (client && accountName ? t("invoicing.detail.subtitleCollected", { client, account: accountName }) : client || accountName) : invoice.issuedOn && client ? t("invoicing.detail.subtitleIssued", { client, date: dayLabel(invoice.issuedOn) }) : client ? t("invoicing.detail.subtitleClient", { client }) : null;
  const note = invoice.status === "void" ? t("invoicing.detail.voidNote") : invoice.status === "draft" ? t("invoicing.detail.draftNote") : null;


  const labels: InvoiceLabels = {
    incomeCategoryName: t("invoicing.incomeCategoryName"),
    taxLiabilityName: t("invoicing.taxLiabilityName"),
    partnerLiabilityName: (name) => t("invoicing.partnerLiabilityName", { name }),
    legNote: (n) => t("invoicing.legNote", { number: n }),
  };
  const collectable = invoice.status === "issued" ? toCollectableInvoice(invoice) : null;
  const liabilityIds: LiabilityIds = {
    tax: taxLiabilityId(invoice.householdId, currency),
    partner: invoice.partnerId === null ? null : partnerLiabilityId(invoice.partnerId, currency),
  };
  // Nombre de cada pata en el aviso de "Rehacer cobro" (mismos textos que la hoja "Se cobró").
  const legLabel = (leg: "own" | "tax" | "partner") =>
    leg === "own" ? t("invoicing.collectSheet.own", { category: t("invoicing.incomeCategoryName") }) : leg === "tax" ? t("invoicing.collectSheet.tax") : t("invoicing.collectSheet.partner", { name: partner?.name ?? "" });
  const fmt = (value: bigint | null) => formatAmount(money(value ?? 0n, currency), { showSign: false });
  // C06 — estado de sync de la factura (y, si está cobrada, de sus movimientos y pasivos), leído del outbox.
  const syncLine = (() => {
    if (!sync) return null;
    if (sync.state === "attention") {
      const message = sync.conflictCount > 0 ? t("invoicing.detail.syncConflict") : invoice.status === "collected" ? t("invoicing.detail.syncFailedCollect") : t("invoicing.detail.syncFailed");
      return <Banner status="error" message={message} action={{ label: t("invoicing.detail.syncOpen"), onClick: () => router.push("/more/sync") }} />;
    }
    return <span className="t-label text-text-muted">{sync.state === "syncing" ? t("invoicing.detail.syncPending", { count: sync.pendingCount }) : t("invoicing.detail.syncDone")}</span>;
  })();

  /** Ejecuta la acción; un `InvoiceError` se explica con su mensaje, cualquier otro es genérico. */
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      const key = invoiceErrorKey(e);
      toast.error(key !== null ? t(`invoicing.errors.${key}`) : t("invoicing.detail.actionFailed"));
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

  // "Se cobró": optimista (todo es local, el outbox lo sube), con toast y Deshacer. Deshacer del cobro recién
  // hecho lo pasa por `undoCollect` con el mismo actor: si fuera otro, el repo lo rechaza antes de escribir.
  const collect = (collectedOn: string) =>
    run(async () => {
      if (typeof userId !== "string" || actor === null) throw new Error("sin sesión");
      await invoicesRepo.collect(invoice.id, { household, userId, collectedOn, labels });
      invalidate();
      setCollectOpen(false);
      showUndoToast(
        t("invoicing.detail.collectedToast", { number, account: accountName, amount: fmt(invoice.totalAmount) }),
        t("common.undo"),
        async () => {
          await invoicesRepo.undoCollect(invoice.id, actor);
          invalidate();
        },
        t("common.undoFailed")
      );
    });
  const undoCollect = () =>
    run(async () => {
      if (actor === null) return;
      const collectedOn = invoice.collectedAt ? localDayIso(invoice.collectedAt) : todayIso();
      await invoicesRepo.undoCollect(invoice.id, actor);
      invalidate();
      // Deshacer del deshacer: vuelve a cobrar con la fecha original.
      showUndoToast(
        t("invoicing.detail.collectUndone", { number }),
        t("common.undo"),
        async () => {
          if (typeof userId !== "string") return;
          await invoicesRepo.collect(invoice.id, { household, userId, collectedOn, labels });
          invalidate();
        },
        t("common.undoFailed")
      );
    });
  const redoCollect = () =>
    run(async () => {
      if (actor === null) return;
      await invoicesRepo.redoCollect(invoice.id, { household, actor, labels });
      invalidate();
      toast(t("invoicing.detail.collectRedone"));
    });
  // Borrador o anulada (`canDeleteInvoice`): soft delete con deshacer, sin diálogo de confirmación.
  const deleteInvoice = () =>
    run(async () => {
      await invoicesRepo.softDelete(invoice.id);
      invalidate();
      // Si venía de anular, el aviso "Factura X anulada" sigue en pantalla: el nuevo lo reemplaza, no se apila.
      toast.dismiss();
      showUndoToast(
        invoice.status === "void" ? t("invoicing.detail.invoiceDeleted") : t("invoicing.detail.draftDeleted"),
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
    <div className="flex flex-col gap-5 pb-10 pt-4">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="t-label text-text-muted">{heroLabel}</span>
        <Amount value={money(heroValue ?? 0n, currency)} size="hero" fit showSign={false} polarity="neutral" />
        {badge}
        {subtitle ? <span className="t-label text-text-secondary">{subtitle}</span> : null}
        {note ? <span className="t-label text-text-muted">{note}</span> : null}
      </div>

      <section className="flex flex-col gap-1" aria-label={t("invoicing.detail.invoiceCaption")}>
        <span className="t-label text-text-muted">{number === "" ? t("invoicing.detail.invoiceCaption") : t("invoicing.list.invoiceTitle", { number })}</span>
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
          {amount(invoice.totalAmount, true)}
        </div>
      </section>

      {invoice.partnerId !== null && invoice.partnerShareBps !== null ? (
        <section className="flex flex-col gap-1" aria-label={t("invoicing.detail.splitCaption")}>
          <span className="t-label text-text-muted">{t("invoicing.detail.splitCaption")}</span>
          <div className="flex min-h-9 items-center justify-between gap-2">
            <span className="t-body text-text-secondary">{t("invoicing.detail.partnerLine", { name: partner?.name ?? "", percent: t("invoicing.form.percent", { value: bpsToPercentText(invoice.partnerShareBps, separator) }) })}</span>
            {amount(invoice.partnerAmount)}
          </div>
          <div className="flex min-h-9 items-center justify-between">
            <span className="t-body text-text-secondary">{t("invoicing.detail.ownLine")}</span>
            {amount(invoice.netAmount !== null && invoice.partnerAmount !== null ? invoice.netAmount - invoice.partnerAmount : null)}
          </div>
        </section>
      ) : null}

      {invoice.note && invoice.note.trim() !== "" ? <p className="t-body text-text-secondary">{invoice.note}</p> : null}

      {syncLine}

      <div className="flex flex-col gap-2 pt-2">
        {invoice.status === "draft" ? (
          <>
            <Button size="lg" onClick={edit}>{t("invoicing.detail.complete")}</Button>
          </>
        ) : null}
        {invoice.status === "issued" ? (
          <>
            {canWrite ? (
              <>
                {/* La fecha y la vista previa de las patas viven en la hoja: el botón la abre, "Confirmar" cobra. */}
                <Button size="lg" disabled={busy} onClick={() => setCollectOpen(true)}>{t("invoicing.detail.collect")}</Button>
              </>
            ) : null}
            {/* Un solo violeta: con "Se cobró" como primaria, Editar y Anular son dos ghost lado a lado debajo (M3). */}
            <div className="flex gap-2">
              <div className="flex-1"><Button variant="ghost" size="sm" onClick={edit}>{t("invoicing.detail.edit")}</Button></div>
              <div className="flex-1"><Button variant="ghost" size="sm" disabled={busy} onClick={() => void voidInvoice()}>{t("invoicing.detail.void")}</Button></div>
            </div>
          </>
        ) : null}
        {invoice.status === "collected" ? (
          <>
            {legsCheck && !legsCheck.consistent ? (
              <div className="flex flex-col items-start gap-2 pb-1">
                <StatusBadge status="warning" icon="alert">{t("invoicing.detail.legsChangedBadge")}</StatusBadge>
                <span className="t-label text-text-secondary">{t("invoicing.detail.legsChangedHint")}</span>
                {legsCheck.rows.map((row) => (
                  <div key={row.leg} className="flex w-full flex-col gap-0.5 py-1">
                    <span className="t-label text-text-primary">{legLabel(row.leg)}</span>
                    <span className="t-label text-text-secondary">
                      {t("invoicing.detail.legsDiffRow", {
                        expected: row.expected === null ? t("invoicing.detail.legsDiffNone") : fmt(row.expected),
                        actual: row.actual === null ? t("invoicing.detail.legsDiffNone") : fmt(row.actual),
                      })}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
            {legs === undefined || actor === null ? null : access.allowed ? (
              legsCheck && !legsCheck.consistent ? (
                <>
                  <Button size="lg" disabled={busy} onClick={() => void redoCollect()}>{t("invoicing.detail.redoCollect")}</Button>
                  <Button variant="secondary" disabled={busy} onClick={() => void undoCollect()}>{t("invoicing.detail.undoCollect")}</Button>
                </>
              ) : (
                <Button variant="secondary" size="lg" disabled={busy} onClick={() => void undoCollect()}>{t("invoicing.detail.undoCollect")}</Button>
              )
            ) : (
              <div className="flex items-start gap-2.5 pb-2 pt-1">
                <Icon name="lock" size={18} />
                <span className="t-label text-text-secondary">
                  {access.collectorNames.length > 0 ? t("invoicing.detail.undoBlockedNames", { names: new Intl.ListFormat(locale, { style: "long", type: "disjunction" }).format(access.collectorNames) }) : t("invoicing.detail.undoBlockedAdmin")}
                </span>
              </div>
            )}
            <Button variant="ghost" onClick={edit}>{t("invoicing.detail.editNumberNote")}</Button>
          </>
        ) : null}
        {invoice.status === "void" ? <Button variant="secondary" disabled={busy} onClick={() => void unvoidInvoice()}>{t("invoicing.detail.unvoid")}</Button> : null}
        {canDeleteInvoice(invoice.status) && (invoice.status === "draft" || canWrite) ? (
          <Button variant="ghost" disabled={busy} onClick={() => void deleteInvoice()}>{invoice.status === "draft" ? t("invoicing.detail.deleteDraft") : t("invoicing.detail.deleteInvoice")}</Button>
        ) : null}
      </div>

      {collectable && collectOpen ? (
        <CollectSheet open invoice={collectable} ids={liabilityIds} accountName={accountName} partnerName={partner?.name ?? ""} busy={busy} onClose={() => setCollectOpen(false)} onConfirm={(date) => void collect(date)} />
      ) : null}
    </div>
  );
}
