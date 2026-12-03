"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppHeader, EmptyState, ErrorState, Skeleton, SkeletonRow } from "@/design-system";
import { ScreenShell } from "@/components/screen-shell";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { useInvoice } from "@/hooks/use-invoices";
import { useQueryErrorState } from "@/hooks/use-query-error-state";
import { InvoiceForm } from "./InvoiceForm";

/**
 * Carga lo que el formulario de factura necesita (hogar, usuario y, al editar, la factura) y resuelve los
 * estados que M2 dibuja: cargando, error al abrir, no encontrada y anulada (no se edita). El offline no
 * necesita pantalla propia: todo sale de Dexie y guardar encola en el outbox.
 *
 * `userId` es tri-estado (`useEffectiveUserId`): `null` = sin sesión, se manda a onboarding como `/accounts/new`.
 */
export function InvoiceFormRoute({ invoiceId }: { invoiceId?: string | undefined }) {
  const t = useTranslations();
  const router = useRouter();
  const { data: household } = useCurrentHousehold();
  const userId = useEffectiveUserId();
  const invoiceQuery = useInvoice(invoiceId);
  const errorState = useQueryErrorState(invoiceQuery, { what: t("invoicing.form.errorWhat"), next: t("invoicing.form.errorNext") });

  useEffect(() => {
    if (userId === null) router.replace("/onboarding");
  }, [userId, router]);

  if (userId === null) return null;

  // Cargando o en error todavía no hay número: al editar el título ya es el de edición, no el de "nueva".
  const header = <AppHeader title={invoiceId !== undefined ? t("invoicing.form.titleEditing") : t("invoicing.form.titleNew")} onBack={() => router.back()} backLabel={t("invoicing.form.back")} showScope={false} />;

  if (errorState) {
    return (
      <ScreenShell>
        {header}
        <ErrorState {...errorState} />
      </ScreenShell>
    );
  }

  const loadingInvoice = invoiceId !== undefined && invoiceQuery.isLoading;
  if (!household || !userId || loadingInvoice) {
    return (
      <ScreenShell>
        {header}
        <div className="flex flex-col gap-4 px-screen-padding pt-4">
          <Skeleton width={60} height={11} />
          <Skeleton width={200} height={40} radius={12} />
          <Skeleton width="100%" height={44} radius={20} />
          <Skeleton width="100%" height={96} radius={20} />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </ScreenShell>
    );
  }

  const invoice = invoiceQuery.data ?? undefined;
  if (invoiceId !== undefined && (!invoice || invoice.deletedAt !== null)) {
    return (
      <ScreenShell>
        {header}
        <EmptyState message={t("invoicing.errors.notFound")} actionLabel={t("invoicing.form.backToList")} onAction={() => router.push("/invoices")} />
      </ScreenShell>
    );
  }
  if (invoice?.status === "void") {
    return (
      <ScreenShell>
        {header}
        <EmptyState message={t("invoicing.form.voidNotEditable")} actionLabel={t("invoicing.form.backToList")} onAction={() => router.push("/invoices")} />
      </ScreenShell>
    );
  }

  return <InvoiceForm household={household} userId={userId} existing={invoice} />;
}
