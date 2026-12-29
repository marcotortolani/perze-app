// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HouseholdRow, TransactionRow } from "@/lib/db/schema";
import { parseRate } from "@/lib/fx/rate";
import es from "../../../messages/es.json";
import { ResolveCaptureFxSheet } from "./ResolveCaptureFxSheet";

const { resolve, resolvePendingCaptureFx } = vi.hoisted(() => ({ resolve: vi.fn(), resolvePendingCaptureFx: vi.fn() }));
vi.mock("@/lib/repos/fx-repo", () => ({ fxRepo: { resolve } }));
vi.mock("./resolve-pending-fx", async (original) => ({ ...(await original<object>()), resolvePendingCaptureFx }));

const transaction = {
  id: "tx-1",
  kind: "expense",
  occurredAt: "2026-07-27T12:00:00.000Z",
  currencyCode: "ARS",
  amount: 0n,
  originalAmount: 100_000n, // US$ 1.000,00
  originalCurrency: "USD",
  originalRate: null,
} as TransactionRow;

function renderSheet() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="es" messages={es}>
        <ResolveCaptureFxSheet open onClose={() => {}} transaction={transaction} account={undefined} household={{ id: "hh-1", baseCurrency: "ARS" } as HouseholdRow} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const confirmButton = () => screen.findByRole<HTMLButtonElement>("button", { name: "Confirmar tipo de cambio" });

beforeEach(() => {
  resolve.mockReset();
  resolvePendingCaptureFx.mockReset().mockResolvedValue(transaction);
});
afterEach(cleanup);

describe("ResolveCaptureFxSheet (#055)", () => {
  it("cambiar la dirección y volver no altera la tasa que se guarda", async () => {
    const rate = parseRate("1500.253");
    resolve.mockResolvedValue({ source: "api", rate, provider: "test", quoteKind: null, asOf: null, isStale: false });
    renderSheet();
    const confirm = await confirmButton();
    fireEvent.click(screen.getByText("1 ARS = USD"));
    fireEvent.click(screen.getByText("1 USD = ARS"));
    fireEvent.click(confirm);
    await waitFor(() => expect(resolvePendingCaptureFx).toHaveBeenCalledWith({ transactionId: "tx-1", baseCurrency: "ARS", rate }));
  });

  it("abrir el teclado y tocar Listo sin tipear no redondea la tasa", async () => {
    const rate = parseRate("1500.253");
    resolve.mockResolvedValue({ source: "api", rate, provider: "test", quoteKind: null, asOf: null, isStale: false });
    renderSheet();
    await confirmButton();
    fireEvent.click(screen.getByRole("button", { name: "Editar el tipo de cambio con el teclado" }));
    expect(screen.queryByText("1 ARS = USD")).toBeNull(); // la dirección no se cambia con dígitos a medio tipear
    fireEvent.click(screen.getByRole("button", { name: "Listo" }));
    fireEvent.click(await confirmButton());
    await waitFor(() => expect(resolvePendingCaptureFx).toHaveBeenCalledWith({ transactionId: "tx-1", baseCurrency: "ARS", rate }));
  });

  it("sin cotización no propone un 1 ni deja confirmar, en ninguna dirección", async () => {
    resolve.mockResolvedValue({ source: "pending", rate: null, provider: null, quoteKind: null, asOf: null, isStale: false });
    renderSheet();
    expect((await confirmButton()).disabled).toBe(true);
    fireEvent.click(screen.getByText("1 ARS = USD"));
    expect((await confirmButton()).disabled).toBe(true);
    expect(resolvePendingCaptureFx).not.toHaveBeenCalled();
  });
});
