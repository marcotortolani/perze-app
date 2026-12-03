"use client";

import { use } from "react";
import dynamic from "next/dynamic";
import { Skeleton } from "@/design-system";

const InvoiceFormRoute = dynamic(() => import("@/features/invoices/InvoiceFormRoute").then((m) => m.InvoiceFormRoute), {
  loading: () => <Skeleton width="100%" height={200} />,
});

/** M2 — editar una factura. Ruta de pantalla completa, mismo patrón que `/accounts/[id]/edit`. */
export default function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <InvoiceFormRoute invoiceId={id} />;
}
