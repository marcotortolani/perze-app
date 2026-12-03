// @vitest-environment happy-dom
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType, ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EnabledModule } from "@/lib/db/schema";
import BudgetsLayout from "../(app)/budgets/layout";
import DebtsLayout from "../(app)/debts/layout";
import FamilyLayout from "../(app)/family/layout";
import GoalsLayout from "../(app)/goals/layout";
import InvestmentsLayout from "../(app)/investments/layout";
import InvoicesLayout from "../(app)/invoices/layout";
import RecurringLayout from "../(app)/recurring/layout";
import InvoicesFullScreenLayout from "../invoices/layout";

/**
 * TEC-11 — con el módulo apagado, NINGUNA sub-página del módulo (deep link,
 * historial de la PWA, buscador) puede montar su contenido ni correr sus
 * queries. El gate vive en un `layout.tsx` por módulo; este test cubre las
 * dos mitades: (1) el layout real no monta `children` con el módulo apagado
 * y sí con el módulo prendido, (2) toda `page.tsx` bajo la carpeta de un
 * módulo tiene su `layout.tsx` (si alguien suma una sub-carpeta fuera de
 * este árbol, o borra el layout, falla acá).
 */

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
// #075: el provider del segmento `invoices` es un server component async; acá solo importa el gate.
vi.mock("@/components/segment-intl-provider", () => ({
  SegmentIntlProvider: ({ children }: { children: React.ReactNode }) => children,
}));

let enabledModules: EnabledModule[] = [];
vi.mock("@/hooks/use-current-household", () => ({
  useCurrentHousehold: () => ({ data: { id: "h1", enabledModules } }),
}));

const MODULES: readonly EnabledModule[] = ["budgets", "goals", "recurring", "debts", "investments", "family", "invoicing"];

/** Carpeta de cada módulo bajo `(app)/` cuando no se llama igual que el módulo (Facturación → `invoices`). */
const MODULE_DIR: Partial<Record<EnabledModule, string>> = { invoicing: "invoices" };
const APP_DIR = join(__dirname, "../(app)");

/** Marca si el contenido de una sub-página llegó a renderizarse. */
function Probe() {
  return <div data-testid="subpage-content" />;
}

const LAYOUTS: Record<EnabledModule, ComponentType<{ children: ReactNode }>> = {
  budgets: BudgetsLayout,
  goals: GoalsLayout,
  recurring: RecurringLayout,
  debts: DebtsLayout,
  investments: InvestmentsLayout,
  family: FamilyLayout,
  invoicing: InvoicesLayout,
};

function pagesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return pagesUnder(full);
    return entry === "page.tsx" ? [full] : [];
  });
}

describe("layout por módulo (TEC-11)", () => {
  beforeEach(() => replace.mockClear());
  afterEach(cleanup);

  describe.each(MODULES)("%s", (moduleName) => {
    it("con el módulo apagado no monta la sub-página y redirige al home", () => {
      enabledModules = MODULES.filter((m) => m !== moduleName);
      const Layout = LAYOUTS[moduleName];
      render(
        <Layout>
          <Probe />
        </Layout>,
      );
      expect(screen.queryByTestId("subpage-content")).toBeNull();
      expect(replace).toHaveBeenCalledWith("/");
    });

    it("con el módulo prendido monta la sub-página", () => {
      enabledModules = [moduleName];
      const Layout = LAYOUTS[moduleName];
      render(
        <Layout>
          <Probe />
        </Layout>,
      );
      expect(screen.getByTestId("subpage-content")).toBeTruthy();
      expect(replace).not.toHaveBeenCalled();
    });

    it("tiene layout.tsx y todas sus page.tsx quedan bajo él", () => {
      const moduleDir = join(APP_DIR, MODULE_DIR[moduleName] ?? moduleName);
      expect(existsSync(join(moduleDir, "layout.tsx"))).toBe(true);
      expect(pagesUnder(moduleDir).length).toBeGreaterThan(0);
    });
  });

  // Las pantallas de pantalla completa viven fuera de `(app)/` (convención de rutas de CLAUDE.md) y por eso
  // no heredan el layout de arriba: necesitan su propio gate.
  describe("Facturación — rutas de pantalla completa (/invoices/new, /invoices/[id]/edit)", () => {
    it("con el módulo apagado no monta el formulario y redirige al home", () => {
      enabledModules = [];
      render(
        <InvoicesFullScreenLayout>
          <Probe />
        </InvoicesFullScreenLayout>,
      );
      expect(screen.queryByTestId("subpage-content")).toBeNull();
      expect(replace).toHaveBeenCalledWith("/");
    });

    it("con el módulo prendido monta el formulario", () => {
      enabledModules = ["invoicing"];
      render(
        <InvoicesFullScreenLayout>
          <Probe />
        </InvoicesFullScreenLayout>,
      );
      expect(screen.getByTestId("subpage-content")).toBeTruthy();
    });

    it("las rutas new y [id]/edit existen bajo ese layout", () => {
      const dir = join(__dirname, "../invoices");
      expect(existsSync(join(dir, "layout.tsx"))).toBe(true);
      expect(existsSync(join(dir, "new/page.tsx"))).toBe(true);
      expect(existsSync(join(dir, "[id]/edit/page.tsx"))).toBe(true);
    });
  });
});
