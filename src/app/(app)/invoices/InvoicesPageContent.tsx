"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, Skeleton, usePageHeader } from "@/design-system";
import { Modal } from "@/components/modal";
import { MasterDetailSplit } from "@/components/master-detail-split";
import { useIsDesktop, SPLIT_BREAKPOINT } from "@/hooks/use-is-desktop";
import { useInvoice } from "@/hooks/use-invoices";

// Carga diferida: con el módulo apagado nada de Facturación llega al cliente (CLAUDE.md, módulos opcionales).
const InvoicesListContent = dynamic(() => import("./InvoicesListContent").then((m) => m.InvoicesListContent), { loading: () => <Skeleton width="100%" height={200} /> });
const InvoiceDetailContent = dynamic(() => import("./InvoiceDetailContent").then((m) => m.InvoiceDetailContent), { loading: () => <Skeleton width="100%" height={200} /> });

/**
 * Registra el header del shell para el detalle abierto en desktop (título =
 * número de la factura, más el botón de volver que la deselecciona).
 *
 * Vive en un componente propio, montado solo cuando corresponde, porque
 * `usePageHeader` no se puede llamar condicionalmente y porque
 * `InvoicesListContent` también lo llama: los dos escriben el mismo config en
 * cada render, sin cleanup (ver `design-system/nav/page-header-context.tsx`),
 * así que gana el último efecto en correr. Montado DESPUÉS de la lista en el
 * JSX, ese último es este — que es lo que se quiere cuando hay una factura
 * seleccionada. En mobile no se monta: ahí el detalle va adentro de `Modal`,
 * que tapa el header del shell y dibuja su propio botón de volver.
 */
function DetailHeaderBridge({ title, backLabel, onClose }: { title: string | undefined; backLabel: string; onClose: () => void }) {
  usePageHeader({ onBack: onClose, backLabel, ...(title ? { title } : {}) });
  return null;
}

/**
 * M1 — lista de facturas y detalle de la seleccionada, con la receta de master-detail de CLAUDE.md
 * (`accounts/page.tsx` es la referencia): el detalle se elige con `?invoice=<id>`, se abre con `push` desde
 * la lista y se cierra con `router.back()`. Los sub-flujos (`new`, `[id]/edit`) son rutas de pantalla completa.
 */
export default function InvoicesPageContent() {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSplit = useIsDesktop(SPLIT_BREAKPOINT);

  const invoiceId = searchParams.get("invoice");
  // Misma query key que usa el detalle: sale del cache, no es un fetch extra.
  const { data: invoice } = useInvoice(invoiceId ?? undefined);
  const title = invoice ? (invoice.number && invoice.number.trim() !== "" ? t("invoicing.list.invoiceTitle", { number: invoice.number.trim() }) : t("invoicing.list.noNumber")) : undefined;

  const list = <InvoicesListContent activeId={invoiceId ?? undefined} headerEnabled={!(isSplit && invoiceId)} />;
  // `key`: al cambiar de factura se remonta el detalle, así el estado local no se arrastra de una a otra.
  const detail = invoiceId ? <InvoiceDetailContent key={invoiceId} id={invoiceId} /> : null;

  if (!isSplit) {
    return (
      <>
        {list}
        {detail ? <Modal contained title={title}>{detail}</Modal> : null}
      </>
    );
  }

  return (
    <>
      <MasterDetailSplit
        left={list}
        right={detail ?? <EmptyState message={t("invoicing.list.selectPrompt")} />}
        transitionKey={invoiceId ?? "__empty"}
      />
      {invoiceId ? <DetailHeaderBridge title={title} backLabel={t("invoicing.list.back")} onClose={() => router.back()} /> : null}
    </>
  );
}
