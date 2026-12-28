// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import es from "../../../../messages/es.json";
import { defaultMovementsFilters } from "@/features/movements/MovementsFiltersSheet";
import { MovementsListContent } from "./TransactionsListContent";

const { push, refetch } = vi.hoisted(() => ({ push: vi.fn(), refetch: vi.fn() }));
const empty = vi.hoisted(() => () => ({ data: [], isLoading: false, isError: false }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams("cat=food") }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "h1", baseCurrency: "UYU", periodStartDay: 1 } }) }));
vi.mock("@/hooks/use-card-payment", () => ({ useIsCardPayment: () => () => false }));
vi.mock("@/hooks/use-scoped-transactions", () => ({ useScopedTransactions: empty, useScopedAccounts: () => ({ accounts: [], isLoading: false }) }));
vi.mock("@/hooks/use-transactions", () => ({ useTransactionYearRange: empty, useInvalidateAfterTransactionWrite: () => vi.fn() }));
vi.mock("@/hooks/use-transaction-tags", () => ({ useTransactionTagsFor: empty }));
vi.mock("@/hooks/use-categories", () => ({ useCategories: empty }));
vi.mock("@/hooks/use-tags", () => ({ useTags: empty }));
vi.mock("@/hooks/use-recurring-rules", () => ({ useRecurringRules: empty }));
vi.mock("@/hooks/use-category-directory", () => ({ useCategoryDirectory: () => () => "", useCategoryIndex: () => ({ index: undefined, isError: true, refetch }) }));
vi.mock("@/features/movements/use-delete-transaction", () => ({ useDeleteTransactionWithUndo: () => vi.fn() }));
vi.mock("@/features/invoices/use-generated-lock-notice", () => ({ useGeneratedLockNotice: () => vi.fn() }));
vi.mock("@/lib/offline", () => ({ usePendingMutations: () => 0 }));

afterEach(cleanup);

it("si falla la lectura de categorías con un foco activo, la lista ofrece reintentar o quitar el foco", () => {
  render(
    <NextIntlClientProvider locale="es" messages={es}>
      <MovementsListContent filters={defaultMovementsFilters()} onFiltersChange={vi.fn()} />
    </NextIntlClientProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(refetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Ver todas" }));
  expect(push).toHaveBeenCalledWith("/transactions", { scroll: false });
});
