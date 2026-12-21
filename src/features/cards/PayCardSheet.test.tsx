// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import { rateFromInteger } from "@/lib/fx/rate";
import messages from "../../../messages/es.json";
import { PayCardSheet } from "./PayCardSheet";

const state = vi.hoisted(() => ({ rate: null as bigint | null, unlocked: true, push: vi.fn(), payCard: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@/components/pin-gate", () => ({ usePinUnlocked: () => state.unlocked }));
vi.mock("@/hooks/use-fx-rate", () => ({
  useSuggestedFxRate: (_household: string, base?: string, quote?: string) =>
    base && quote && base !== quote ? { data: { rate: state.rate }, isLoading: false } : { data: undefined, isLoading: false },
}));
vi.mock("@/hooks/use-transactions", () => ({ useTransactions: () => ({ data: [] }) }));
vi.mock("@/lib/repos/fx-repo", () => ({ fxRepo: { resolve: async () => ({ rate: state.rate }) } }));
vi.mock("@/features/cards/pay-card", () => ({
  payCard: state.payCard,
  isValidPayAmount: (expr: string) => Number(expr) > 0,
}));

beforeEach(() => {
  state.rate = null;
  state.unlocked = true;
  state.push.mockReset();
  state.payCard.mockReset().mockResolvedValue({ linkPending: false });
});
afterEach(cleanup);

const account = (over: Partial<AccountRow> & { id: string }) =>
  ({ name: over.id, kind: "checking", currencyCode: "UYU", currentBalance: 0n, archivedAt: null, sortOrder: 0, color: null, ...over }) as AccountRow;

const card = account({ id: "Visa", kind: "credit_card" });

function renderSheet(accounts: AccountRow[], expectedDue = 5_000n) {
  const sheet = (list: AccountRow[]) => (
    <NextIntlClientProvider locale="es" messages={messages}>
      <PayCardSheet
        open
        card={card}
        cardGroup={null}
        accounts={[card, ...list]}
        expectedDue={expectedDue}
        installmentDebts={[]}
        household={{ id: "h-1", baseCurrency: "UYU" } as HouseholdRow}
        userId="u-1"
        numberLocale="es-UY"
        locale="es"
        onClose={() => {}}
        onPaid={() => {}}
      />
    </NextIntlClientProvider>
  );
  const view = render(sheet(accounts));
  fireEvent.click(screen.getByText(accounts[0]!.name));
  return { update: (list: AccountRow[]) => view.rerender(sheet(list)) };
}

const confirmButton = () => screen.getByRole("button", { name: messages.cardCyclePage.confirmSettle }) as HTMLButtonElement;
const button = (name: string) => screen.queryByRole("button", { name });

describe("#057 PayCardSheet sin saldo en el origen", () => {
  const short = account({ id: "Itaú", currentBalance: 1_000n });
  const rich = account({ id: "Prex", currentBalance: 9_000_000n });

  it("muestra el aviso con salidas y bloquea confirmar", () => {
    renderSheet([short, rich]);
    expect(screen.getByRole("status").textContent).toContain("para este pago");
    expect(button("Cargar ingreso")).toBeTruthy();
    expect(button("Ajustar saldo")).toBeTruthy();
    expect(button("Usar Prex")).toBeTruthy();
    expect(confirmButton().disabled).toBe(true);
  });

  it("'Usar X' cambia el origen y conserva el monto", () => {
    renderSheet([short, rich]);
    fireEvent.click(button("Usar Prex")!);
    expect(screen.queryByRole("status")).toBeNull();
    expect(confirmButton().disabled).toBe(false);
    fireEvent.click(confirmButton());
    expect(state.payCard).toHaveBeenCalledWith(expect.objectContaining({ source: rich, amountExpression: "50" }));
  });

  it("el origen refleja el saldo actualizado de la cuenta", () => {
    const view = renderSheet([short]);
    view.update([{ ...short, currentBalance: 5_000n }]);
    expect(screen.queryByRole("status")).toBeNull();
    expect(confirmButton().disabled).toBe(false);
  });

  it("Cargar ingreso va a /add con la cuenta, la moneda y el faltante", () => {
    renderSheet([short]);
    fireEvent.click(button("Cargar ingreso")!);
    expect(state.push).toHaveBeenCalledWith("/add?prefillKind=income&prefillAccountId=Ita%C3%BA&prefillCurrency=UYU&prefillAmountExpression=40");
  });

  it("con PIN bloqueado: sin cifras, solo Cargar ingreso y sin monto en la URL", () => {
    state.unlocked = false;
    renderSheet([short, rich]);
    expect(screen.getByRole("status").textContent).not.toMatch(/\d/);
    expect(button("Ajustar saldo")).toBeNull();
    expect(button("Usar Prex")).toBeNull();
    fireEvent.click(button("Cargar ingreso")!);
    expect(state.push).toHaveBeenCalledWith("/add?prefillKind=income&prefillAccountId=Ita%C3%BA&prefillCurrency=UYU");
  });

  it("un origen pasivo sigue bloqueado y no ofrece ajustar saldo", () => {
    renderSheet([account({ id: "Préstamo", kind: "loan" })]);
    expect(confirmButton().disabled).toBe(true);
    expect(button("Ajustar saldo")).toBeNull();
  });
});

describe("#057 PayCardSheet sin cotización", () => {
  const usd = (currentBalance: bigint) => account({ id: "Dólares", currencyCode: "USD", currentBalance });

  it("saldo 0: bloquea; Cargar ingreso sin monto", () => {
    renderSheet([usd(0n)]);
    expect(confirmButton().disabled).toBe(true);
    fireEvent.click(button("Cargar ingreso")!);
    expect(state.push).toHaveBeenCalledWith("/add?prefillKind=income&prefillAccountId=D%C3%B3lares&prefillCurrency=USD");
  });

  it("con saldo: no bloquea, y 'Indicar cuánto sale' activa el campo de origen", () => {
    renderSheet([usd(100n), account({ id: "Prex", currentBalance: 9_000n })]);
    expect(confirmButton().disabled).toBe(false);
    expect(button("Usar Prex")).toBeTruthy();
    fireEvent.click(button("Indicar cuánto sale")!);
    fireEvent.click(button("2")!);
    expect(confirmButton().disabled).toBe(true);
  });

  it("confirmar con el campo de origen activo manda la tasa implícita a payCard", async () => {
    state.rate = rateFromInteger(40);
    renderSheet([usd(1_000n)], 4_000n);
    fireEvent.click(screen.getByText(messages.cardCyclePage.sourceAmount));
    // Precargado con 1 (40 UYU a 40); se reemplaza por 2 → tasa implícita 20.
    fireEvent.click(button(messages.ds.keypad.backspace)!);
    fireEvent.click(button("2")!);
    fireEvent.click(confirmButton());
    await waitFor(() => expect(state.payCard).toHaveBeenCalledWith(expect.objectContaining({ rateOverride: rateFromInteger(20) })));
  });

  it("un origen tipeado que supera el saldo bloquea", () => {
    state.rate = rateFromInteger(40);
    renderSheet([usd(150n)], 4_000n);
    fireEvent.click(screen.getByText(messages.cardCyclePage.sourceAmount));
    fireEvent.click(button("9")!);
    expect(confirmButton().disabled).toBe(true);
  });

  it("con el monto de la tarjeta vacío, tipear el origen no rompe y no se puede confirmar", () => {
    renderSheet([usd(1_000n)], 4_000n);
    fireEvent.click(button(messages.ds.keypad.backspace)!);
    fireEvent.click(button(messages.ds.keypad.backspace)!);
    fireEvent.click(screen.getByText(messages.cardCyclePage.sourceAmount));
    fireEvent.click(button("2")!);
    expect(confirmButton().disabled).toBe(true);
    fireEvent.click(screen.getByText(messages.cardCyclePage.cardAmount));
    expect(confirmButton().disabled).toBe(true);
  });

  it("si el origen desaparece a mitad del pago, se vuelve a elegir", () => {
    const view = renderSheet([usd(1_000n), account({ id: "Prex", currentBalance: 9_000n })]);
    view.update([account({ id: "Prex", currentBalance: 9_000n })]);
    expect(screen.getByRole("heading", { name: messages.cardCyclePage.settlePickAccount })).toBeTruthy();
    expect(screen.getByText("Prex")).toBeTruthy();
  });
});
