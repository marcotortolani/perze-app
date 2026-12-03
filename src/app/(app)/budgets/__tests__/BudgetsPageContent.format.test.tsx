// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFormatPreferencesStore } from "@/stores/format-preferences-store";
import BudgetsPageContent from "../BudgetsPageContent";

/** REC-07 / #047 — Budgets: "gastado of límite" con el mismo separador en las dos cifras. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/design-system", async (importActual) => ({ ...(await importActual<typeof import("@/design-system")>()), usePageHeader: () => undefined }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh", baseCurrency: "UYU", periodStartDay: 1 } }) }));
vi.mock("@/hooks/use-budgets", () => ({ useBudgets: () => ({ data: [{ id: "b1", name: "Comida", categoryId: null, currencyCode: "UYU", amountLimit: 500_00n }], isError: false }) }));
vi.mock("@/hooks/use-categories", () => ({ useCategories: () => ({ data: [], isError: false }) }));
vi.mock("@/hooks/use-transactions", () => ({ useTransactions: () => ({ data: [], isError: false }) }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => () => "Comida" }));
vi.mock("@/lib/analytics/budget-rollover", () => ({
  computeBudgetProgressWithRollover: () => ({ spent: 455_00n, carry: 0n, progress: 0.91, excludedCount: 0 }),
}));

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ budgetsPage: { of: "of" } }} onError={() => undefined} getMessageFallback={({ key }) => key}>
      <BudgetsPageContent />
    </NextIntlClientProvider>
  );
}

describe("BudgetsPageContent — separador decimal", () => {
  afterEach(() => {
    cleanup();
    useFormatPreferencesStore.setState({ decimalSeparator: "locale" });
  });

  it("ajuste 'coma' + idioma EN: ambas cifras con coma", () => {
    useFormatPreferencesStore.setState({ decimalSeparator: "comma" });
    const { container } = renderPage();
    expect(container.textContent?.replace(/ /g, " ")).toContain("$U 455,00 of $U 500,00");
  });
});
