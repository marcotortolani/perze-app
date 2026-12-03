// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BudgetRow } from "@/lib/db/schema";
import BudgetDetailPage from "../page";

/** #050 — eliminar un presupuesto lo archiva y el toast ofrece Deshacer. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/design-system", async (importActual) => ({ ...(await importActual<typeof import("@/design-system")>()), usePageHeader: () => undefined }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1", baseCurrency: "UYU", periodStartDay: 1 } }) }));
const budget = { id: "b1", name: "Comida", categoryId: null, amountLimit: 1_000_000n, currencyCode: "UYU", rolloverSurplus: false, rolloverDeficit: false, rolloverSince: null } as BudgetRow;
const invalidate = vi.fn();
vi.mock("@/hooks/use-budgets", () => ({ useBudgets: () => ({ data: [budget] }), useInvalidateBudgets: () => invalidate }));
vi.mock("@/hooks/use-categories", () => ({ useCategories: () => ({ data: [] }) }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => () => "" }));
vi.mock("@/hooks/use-transactions", () => ({ useTransactions: () => ({ data: [] }) }));
vi.mock("@/components/budget-closure-banner", () => ({ BudgetClosureBanner: () => null }));
vi.mock("@/lib/analytics/budget-closure", () => ({ computeBudgetClosureStatus: () => ({ periodEnd: new Date("2026-01-31T12:00:00Z") }) }));

const archive = vi.fn().mockResolvedValue(undefined);
const unarchive = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/repos/budgets-repo", () => ({ budgetsRepo: { archive: (...a: unknown[]) => archive(...a), unarchive: (...a: unknown[]) => unarchive(...a) } }));
const toast = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toast(...a) }));

const messages = { ds: { appHeader: { back: "Volver" } }, budgetsPage: { delete: "Eliminar presupuesto", deleted: "Presupuesto eliminado", undo: "Deshacer" } };

describe("BudgetDetailPage — eliminar con Deshacer", () => {
  beforeEach(() => { archive.mockClear(); unarchive.mockClear(); toast.mockClear(); invalidate.mockClear(); });
  afterEach(cleanup);

  it("archiva, muestra el toast con Deshacer y Deshacer llama unarchive", async () => {
    await act(async () => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <NextIntlClientProvider locale="es" messages={messages} onError={() => undefined}>
            <BudgetDetailPage params={Promise.resolve({ id: "b1" })} />
          </NextIntlClientProvider>
        </QueryClientProvider>
      );
    });
    await act(async () => { fireEvent.click(screen.getByText("Eliminar presupuesto")); });
    expect(archive).toHaveBeenCalledWith("b1");
    const [message, options] = toast.mock.calls[0] as [string, { duration: number; action: { label: string; onClick: () => Promise<void> } }];
    expect(message).toBe("Presupuesto eliminado");
    expect(options.action.label).toBe("Deshacer");
    await act(async () => { await options.action.onClick(); });
    expect(unarchive).toHaveBeenCalledWith("b1");
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
});
