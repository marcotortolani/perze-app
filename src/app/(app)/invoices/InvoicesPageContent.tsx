"use client";

import { type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, Skeleton, usePageHeader } from "@/design-system";
import { Modal } from "@/components/modal";
import { DetailPanelTransition } from "@/components/motion";
import { useIsDesktop, SPLIT_BREAKPOINT } from "@/hooks/use-is-desktop";
import { useScrollOverflow } from "@/hooks/use-scroll-overflow";
import { useInvoice } from "@/hooks/use-invoices";

// Carga diferida: con el módulo apagado nada de Facturación llega al cliente (CLAUDE.md, módulos opcionales).
const InvoicesListContent = dynamic(() => import("./InvoicesListContent").then((m) => m.InvoicesListContent), { loading: () => <Skeleton width="100%" height={200} /> });
const InvoiceDetailContent = dynamic(() => import("./InvoiceDetailContent").then((m) => m.InvoiceDetailContent), { loading: () => <Skeleton width="100%" height={200} /> });

function SplitGrid({ left, right, overflowing, detailScrollerRef }: { left: ReactNode; right: ReactNode; overflowing: boolean; detailScrollerRef: (node: HTMLDivElement | null) => void }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(340px,504px)", gap: 32, height: "100%", minHeight: 0 }}>
      <div style={{ minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>{left}</div>
      {/* `paddingRight`: sin esto la barra de scroll de esta columna queda pegada contra el borde del contenido — ver la misma nota en `transactions/layout.tsx`.
          `minWidth: 0`: sin esto el ítem de grid vale `min-width: auto` y su
          ancho intrínseco (una cifra héroe larga, el chart) podía forzarlo
          más ancho que el track — y `overflow-y: auto` sin un `overflow-x`
          explícito activa `overflow-x: auto` implícito por regla de CSSOM
          (spec de `overflow`), de ahí el scroll horizontal. `overflowX:
          hidden` lo cierra del todo: el contenido de esta columna siempre
          tiene que entrar en su ancho. Tope subido un 20% (420 → 504). */}
      {/* `scroll-fade-bottom` en un wrapper propio (no en el scroller): el
          scroller de abajo ya tiene `overflowY:auto` sin `position:relative`
          propio, pero el patrón se mantiene igual que en la lista — el fade
          necesita un contenedor no-scrolleable como containing block.
          `paddingBottom: 32` adentro del scroller: aire real al final para
          el fade, mismo criterio que el resto. */}
      <div className="scroll-fade-bottom" data-scroll-overflow={overflowing} style={{ "--scroll-fade-inset-right": "12px", minWidth: 0, maxWidth: 504, minHeight: 0 } as CSSProperties}>
        <div
          ref={detailScrollerRef}
          style={{
            minWidth: 0,
            height: "100%",
            minHeight: 0,
            overflowY: "auto",
            overflowX: "hidden",
            overscrollBehavior: "contain",
            borderLeft: "1px solid var(--border)",
            paddingLeft: 32,
            paddingRight: 12,
            paddingBottom: 32,
          }}
        >
          {right}
        </div>
      </div>
    </div>
  );
}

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
  const { ref: detailScrollerRef, overflowing } = useScrollOverflow<HTMLDivElement>();

  const invoiceId = searchParams.get("invoice");
  // Misma query key que usa el detalle: sale del cache, no es un fetch extra.
  const { data: invoice } = useInvoice(invoiceId ?? undefined);
  const title = invoice ? (invoice.number && invoice.number.trim() !== "" ? t("invoicing.list.invoiceTitle", { number: invoice.number.trim() }) : t("invoicing.list.noNumber")) : undefined;

  const list = <InvoicesListContent activeId={invoiceId ?? undefined} />;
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
      <SplitGrid
        left={list}
        right={<DetailPanelTransition transitionKey={invoiceId ?? "__empty"}>{detail ?? <EmptyState message={t("invoicing.list.selectPrompt")} />}</DetailPanelTransition>}
        overflowing={overflowing}
        detailScrollerRef={detailScrollerRef}
      />
      {invoiceId ? <DetailHeaderBridge title={title} backLabel={t("invoicing.list.back")} onClose={() => router.back()} /> : null}
    </>
  );
}
