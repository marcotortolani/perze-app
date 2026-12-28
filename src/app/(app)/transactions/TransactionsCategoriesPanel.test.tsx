// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import es from "../../../../messages/es.json";
import { defaultMovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { TransactionsCategoriesPanel } from "./TransactionsCategoriesPanel";

const state = vi.hoisted(() => ({ firstOccurredAt: "" }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("view=categories") }));
vi.mock("@/lib/dates/today", () => ({ todayIso: () => "2026-07-15" }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "h1", baseCurrency: "UYU", periodStartDay: 1 } }) }));
vi.mock("@/hooks/use-transactions", () => ({ useTransactionYearRange: () => ({ data: { firstOccurredAt: state.firstOccurredAt }, isLoading: false }) }));
vi.mock("@/hooks/use-scoped-transactions", () => ({
  useScopedTransactions: () => ({
    data: [{ id: "t1", kind: "expense", categoryId: null, amountBase: 1000n, fxRate: "1", occurredAt: "2026-07-10T12:00:00.000Z", accountId: "a1", invoiceId: null, originalAmount: null, originalCurrency: null, originalRate: null }],
    isLoading: false,
  }),
}));
vi.mock("@/hooks/use-transaction-tags", () => ({ useTransactionTagsFor: () => ({ data: [] }) }));
vi.mock("@/hooks/use-query-error-state", () => ({ useQueryErrorState: () => null }));
vi.mock("@/hooks/use-category-directory", () => ({
  useCategoryDirectory: () => () => "Sin categoría",
  useCategoryIndex: () => ({ parentById: new Map(), iconById: new Map() }),
}));
vi.mock("./TransactionsHistoryFilterChips", () => ({ TransactionsHistoryFilterChips: () => null }));

afterEach(cleanup);
beforeEach(() => {
  state.firstOccurredAt = "2026-05-02T12:00:00.000Z";
});

function renderPanel() {
  return render(
    <NextIntlClientProvider locale="es" messages={es}>
      <TransactionsCategoriesPanel focus={null} onSelectCategory={vi.fn()} onToggleSubcategory={vi.fn()} onClearFocus={vi.fn()} filters={defaultMovementsFilters()} onFiltersChange={vi.fn()} payeeId={null} onClearPayee={vi.fn()} />
    </NextIntlClientProvider>
  );
}

describe("TransactionsCategoriesPanel — mínimo de historial (S8)", () => {
  it("sin un período cerrado muestra cuánto falta y no el ranking", () => {
    state.firstOccurredAt = "2026-07-02T12:00:00.000Z";
    renderPanel();
    expect(screen.getByText("Faltan 17 días para ver tus categorías")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Sin categoría/ })).toBeNull();
  });

  it("con un período cerrado muestra el ranking, incluido el mes en curso", () => {
    renderPanel();
    expect(screen.getByRole("button", { name: /Sin categoría/ }).textContent).toContain("100 %");
    expect(screen.queryByText(/para ver tus categorías/)).toBeNull();
  });
});
