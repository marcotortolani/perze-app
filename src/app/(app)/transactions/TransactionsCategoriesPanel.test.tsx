// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import es from "../../../../messages/es.json";
import { defaultMovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import type { CategoryFocus } from "@/lib/analytics/category-breakdown";
import { TransactionsCategoriesPanel } from "./TransactionsCategoriesPanel";

const state = vi.hoisted(() => ({ firstOccurredAt: "", directoryFailed: false, refetch: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams("view=categories") }));
vi.mock("@/lib/dates/today", () => ({ todayIso: () => "2026-07-15" }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "h1", baseCurrency: "UYU", periodStartDay: 1 } }) }));
vi.mock("@/hooks/use-transactions", () => ({ useTransactionYearRange: () => ({ data: { firstOccurredAt: state.firstOccurredAt }, isLoading: false }) }));
vi.mock("@/hooks/use-scoped-transactions", () => ({
  useScopedTransactions: () => ({
    data: [{ id: "t1", kind: "expense", categoryId: null, amountBase: 1000n, fxRate: "1", occurredAt: "2026-07-10T12:00:00.000Z", accountId: "a1", invoiceId: null, originalAmount: null, originalCurrency: null, originalRate: null }],
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("@/hooks/use-transaction-tags", () => ({ useTransactionTagsFor: () => ({ data: [] }) }));
vi.mock("@/hooks/use-category-directory", () => ({
  useCategoryDirectory: () => () => "Sin categoría",
  useCategoryIndex: () => ({ index: state.directoryFailed ? undefined : { parentById: new Map(), iconById: new Map() }, isError: state.directoryFailed, refetch: state.refetch }),
}));
vi.mock("./TransactionsHistoryFilterChips", () => ({ TransactionsHistoryFilterChips: () => null }));

afterEach(cleanup);
beforeEach(() => {
  state.firstOccurredAt = "2026-05-02T12:00:00.000Z";
  state.directoryFailed = false;
});

function renderPanel(focus: CategoryFocus | null = null) {
  return render(
    <NextIntlClientProvider locale="es" messages={es}>
      <TransactionsCategoriesPanel focus={focus} onSelectCategory={vi.fn()} onToggleSubcategory={vi.fn()} onClearFocus={vi.fn()} filters={defaultMovementsFilters()} onFiltersChange={vi.fn()} payeeId={null} onClearPayee={vi.fn()} />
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

describe("TransactionsCategoriesPanel — error al leer las categorías", () => {
  it("con un foco activo muestra el error con reintento en vez de quedar cargando", () => {
    state.directoryFailed = true;
    renderPanel({ cat: "food", sub: null });
    expect(screen.getByText("No pudimos cargar el gasto por categoría.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });
});
