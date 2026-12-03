import type { ReactNode } from "react";
import { ModuleGate } from "@/components/module-gate";

/**
 * Facturación — gate del módulo `invoicing` para la lista y el detalle (`/invoices`). Layout de servidor
 * delgado; `ModuleGate` (cliente) decide si `children` llega a montarse, y la página carga su contenido con
 * `next/dynamic`, así que con el módulo apagado el código de Facturación no llega al cliente. Las pantallas
 * completas (`new`, `[id]/edit`) viven fuera de `(app)` y tienen su propio gate en `src/app/invoices/layout.tsx`.
 */
export default function InvoicesLayout({ children }: { children: ReactNode }) {
  return <ModuleGate module="invoicing">{children}</ModuleGate>;
}
