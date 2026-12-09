// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import messages from "../../../messages/es.json";
import { InvoiceForm } from "./InvoiceForm";

/** #114 — la fila Moneda y el estado "sin cuentas en esa moneda" del formulario de factura. */

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back: vi.fn() }) }));
vi.mock("@/hooks/use-is-desktop", () => ({ useIsDesktop: () => false }));
vi.mock("@/hooks/use-tags", () => ({ useTags: () => ({ data: [] }), useInvalidateTags: () => vi.fn() }));
vi.mock("@/hooks/use-invoices", () => ({
  useInvoices: () => ({ data: [] }),
  useInvoicePartners: () => ({ data: [] }),
  useInvalidateInvoices: () => vi.fn(),
}));

let accounts: Partial<AccountRow>[] = [];
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({ data: accounts }) }));

const household = { id: "hh-1", baseCurrency: "UYU" } as HouseholdRow;
const acc = (id: string, currencyCode: string, patch: Partial<AccountRow> = {}): Partial<AccountRow> => ({
  id,
  name: `Cuenta ${id}`,
  currencyCode,
  visibility: "household",
  deletedAt: null,
  archivedAt: null,
  kind: "checking",
  ...patch,
});

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" messages={messages}>
        <InvoiceForm household={household} userId="u1" />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe("InvoiceForm — moneda de la factura", () => {
  afterEach(cleanup);

  it("con cuentas en una sola moneda no muestra la fila Moneda", () => {
    accounts = [acc("a", "UYU")];
    renderForm();
    expect(screen.queryByText("Moneda")).toBeNull();
    expect(screen.getByText("Cuenta a")).toBeTruthy();
  });

  it("con varias monedas muestra la fila Moneda con la sugerida (la base)", () => {
    accounts = [acc("a", "UYU"), acc("b", "USD")];
    renderForm();
    expect(screen.getByText("Moneda")).toBeTruthy();
    expect(screen.getByText(/^UYU · /)).toBeTruthy();
  });

  it("al elegir una moneda sin cuentas compartidas, avisa y propone crear una cuenta en esa moneda", () => {
    accounts = [acc("a", "UYU"), acc("b", "USD", { visibility: "private" })];
    renderForm();
    fireEvent.click(screen.getByText("Moneda"));
    fireEvent.click(screen.getByText("USD"));
    expect(screen.getByText(/No tenés cuentas compartidas en USD/)).toBeTruthy();
    fireEvent.click(screen.getByText("Crear cuenta en USD"));
    expect(push).toHaveBeenCalledWith("/accounts/new");
    expect(screen.queryByText("Cuenta a")).toBeNull();
  });
});
