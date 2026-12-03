import type { ReactNode } from "react";
import { ModuleGate } from "@/components/module-gate";

/**
 * Facturación — gate del módulo `invoicing` para las rutas de pantalla completa (`/invoices/new`,
 * `/invoices/[id]/edit`), que viven fuera de `(app)/` (convención de rutas de CLAUDE.md) y por eso no
 * heredan el layout de `(app)/invoices`. Sin esto, un deep link con el módulo apagado montaba el formulario.
 */
export default function InvoicesFullScreenLayout({ children }: { children: ReactNode }) {
  return <ModuleGate module="invoicing">{children}</ModuleGate>;
}
