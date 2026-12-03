import type { ReactNode } from "react";
import { ModuleGate } from "@/components/module-gate";

/**
 * TEC-11 — un solo gate para TODAS las rutas del módulo `investments`: la raíz y
 * cada sub-página (`new`, `[id]`, etc.). Sin esto, un deep link o el
 * historial de la PWA con el módulo apagado renderizaba la pantalla y
 * corría sus queries. Layout de servidor delgado; `ModuleGate` (cliente)
 * decide si `children` llega a montarse.
 */
export default function InvestmentsLayout({ children }: { children: ReactNode }) {
  return <ModuleGate module="investments">{children}</ModuleGate>;
}
