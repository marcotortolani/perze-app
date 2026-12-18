// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import es from "../../../../../messages/es.json";
import type { TransactionRow } from "@/lib/db/schema";
import { ReviewInboxContent } from "./ReviewInboxContent";

const push = vi.fn();
const confirmDraft = vi.fn(async () => undefined);
const discardDraft = vi.fn(async () => true);
let drafts: Partial<TransactionRow>[] = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/design-system", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/design-system")>()), usePageHeader: vi.fn() }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "h1" } }) }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({ data: [{ id: "a1", name: "Itaú" }] }) }));
vi.mock("@/hooks/use-categories", () => ({ useCategories: () => ({ data: [] }) }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => () => "Comida" }));
vi.mock("@/hooks/use-draft-transactions", () => ({
  useDraftTransactions: () => ({ data: drafts, isLoading: false, isError: false, refetch: vi.fn() }),
  useConfirmDraft: () => confirmDraft,
}));
vi.mock("@/features/movements/use-delete-transaction", () => ({ useDeleteTransactionWithUndo: () => discardDraft }));

function draft(over: Partial<TransactionRow>): Partial<TransactionRow> {
  return { id: "d1", accountId: "a1", categoryId: null, kind: "expense", amount: 32_000n, currencyCode: "UYU", amountBase: 32_000n, fxRate: 1n, fxSource: "identity", note: "Café", status: "draft", source: "shortcut", syncState: "ok", ...over };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderInbox() {
  return render(
    <NextIntlClientProvider locale="es" messages={es}>
      <ReviewInboxContent />
    </NextIntlClientProvider>
  );
}

describe("ReviewInboxContent", () => {
  it("lista los borradores con su origen", () => {
    drafts = [draft({}), draft({ id: "d2", note: "Taxi", source: "ocr" })];
    renderInbox();
    expect(screen.getByText("Café")).toBeTruthy();
    expect(screen.getByText("Itaú · Atajo")).toBeTruthy();
    expect(screen.getByText("Itaú · Escaneo")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Confirmar" })).toHaveLength(2);
  });

  it("Confirmar llama a confirmDraft con el id", async () => {
    drafts = [draft({})];
    renderInbox();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(confirmDraft).toHaveBeenCalledWith("d1"));
  });

  it("Editar va a la edición existente y Descartar usa el borrado con deshacer", () => {
    drafts = [draft({})];
    renderInbox();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(push).toHaveBeenCalledWith("/transactions/d1/edit");
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(discardDraft).toHaveBeenCalledWith("d1");
  });

  it("sin borradores muestra el estado vacío", () => {
    drafts = [];
    renderInbox();
    expect(screen.getByText(/No tenés nada por revisar/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
  });
});
