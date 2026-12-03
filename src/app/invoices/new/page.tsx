"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/design-system";

// Carga diferida: con el módulo apagado el formulario no llega al cliente (CLAUDE.md, módulos opcionales).
const InvoiceFormRoute = dynamic(() => import("@/features/invoices/InvoiceFormRoute").then((m) => m.InvoiceFormRoute), {
  loading: () => <Skeleton width="100%" height={200} />,
});

/** M2 — nueva factura. Ruta de pantalla completa, mismo patrón que `/accounts/new`. */
export default function NewInvoicePage() {
  return <InvoiceFormRoute />;
}
