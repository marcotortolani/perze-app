"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/design-system";

// Carga diferida del contenedor entero (incluido `useInvoice`, que arrastra el repo): con el módulo apagado
// nada de Facturación llega al cliente (CLAUDE.md, módulos opcionales). Mismo patrón que metas y deudas.
const InvoicesPageContent = dynamic(() => import("./InvoicesPageContent"), { loading: () => <Skeleton width="100%" height={200} /> });

/** M1 — lista de facturas y detalle de la seleccionada (`?invoice=<id>`); ver `InvoicesPageContent`. */
export default function InvoicesPage() {
  return <InvoicesPageContent />;
}
