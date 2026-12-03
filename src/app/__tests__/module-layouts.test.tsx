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
import RecurringLayout from "../(app)/recurring/layout";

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

let enabledModules: EnabledModule[] = [];
vi.mock("@/hooks/use-current-household", () => ({
  useCurrentHousehold: () => ({ data: { id: "h1", enabledModules } }),
}));

const MODULES: readonly Exclude<EnabledModule, "invoicing">[] = ["budgets", "goals", "recurring", "debts", "investments", "family"];
const APP_DIR = join(__dirname, "../(app)");

/** Marca si el contenido de una sub-página llegó a renderizarse. */
function Probe() {
  return <div data-testid="subpage-content" />;
}

const LAYOUTS: Record<Exclude<EnabledModule, "invoicing">, ComponentType<{ children: ReactNode }>> = {
  budgets: BudgetsLayout,
  goals: GoalsLayout,
  recurring: RecurringLayout,
  debts: DebtsLayout,
  investments: InvestmentsLayout,
  family: FamilyLayout,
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
      const moduleDir = join(APP_DIR, moduleName);
      expect(existsSync(join(moduleDir, "layout.tsx"))).toBe(true);
      expect(pagesUnder(moduleDir).length).toBeGreaterThan(0);
    });
  });
});
