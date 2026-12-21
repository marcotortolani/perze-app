// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { rateFromInteger } from "@/lib/fx/rate";
import messages from "../../../messages/es.json";
import { AmountStep, type AmountStepProps } from "./AmountStep";

const fx = vi.hoisted(() => ({ rate: null as bigint | null, isLoading: false }));

vi.mock("@/hooks/use-fx-rate", () => ({
  useSuggestedFxRate: (_household: string, base?: string, quote?: string) =>
    base && quote && base !== quote ? { data: fx.isLoading ? undefined : { rate: fx.rate }, isLoading: fx.isLoading } : { data: undefined, isLoading: false },
}));
vi.mock("@/hooks/use-tracked-currencies", () => ({ useTrackedCurrencies: () => ({ currencies: ["UYU", "USD"] }) }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => (c: { name: string }) => c.name }));
vi.mock("./use-card-overrides-sync", () => ({ useCardOverridesSync: () => {} }));
vi.mock("@/components/pin-gate", () => ({ usePinUnlocked: () => true }));

afterEach(() => {
  cleanup();
  fx.rate = null;
  fx.isLoading = false;
});

const account = (over: Partial<AccountRow> & { id: string }) =>
  ({ name: over.id, kind: "checking", currencyCode: "UYU", currentBalance: 0n, archivedAt: null, sortOrder: 0, color: null, ...over }) as AccountRow;

const source = account({ id: "Itaú", currentBalance: 1_000n });
const dest = account({ id: "Destino", currentBalance: 9_000_000n });
const other = account({ id: "Prex", currentBalance: 9_000_000n });

function renderStep(draftOver: Partial<CaptureDraft> = {}, props: Partial<AmountStepProps> = {}) {
  const draft = {
    kind: "transfer",
    amountExpression: "50",
    currency: "",
    accountId: source.id,
    counterAccountId: dest.id,
    counterFxRateOverride: null,
    captureFxRateOverride: null,
    captureRateScope: "card",
    amountPinnedTo: "account",
    categoryId: null,
    occurredAt: "2026-12-21T12:00:00.000Z",
    ...draftOver,
  } as CaptureDraft;
  const noop = () => {};
  const onAddIncome = vi.fn();
  render(
    <NextIntlClientProvider locale="es" messages={messages}>
      <AmountStep
        draft={draft}
        accounts={[source, dest, other]}
        frequent={[]}
        categories={[]}
        account={source}
        counterAccount={dest}
        householdId="h-1"
        baseCurrency="UYU"
        transactions={[]}
        onCounterFxRateChange={noop}
        onCaptureFxRateChange={noop}
        onUseMarketRate={noop}
        onOpenCurrencyPicker={noop}
        onKindChange={noop}
        onAmountKey={noop}
        onAmountChange={noop}
        onOpenAccountPicker={noop}
        onSelectAccount={noop}
        onAddIncome={onAddIncome}
        onOpenCounterAccountPicker={noop}
        onInvertTransfer={noop}
        onQuickCategory={noop}
        onOpenCategoryPicker={noop}
        onOpenDetails={noop}
        onVoice={noop}
        {...props}
      />
    </NextIntlClientProvider>
  );
  return { onAddIncome };
}

const button = (name: string) => screen.queryByRole("button", { name });

describe("#057 AmountStep: transferencia sin saldo", () => {
  it("muestra el aviso con las tres salidas; Cargar ingreso pasa el faltante", () => {
    const { onAddIncome } = renderStep();
    expect(screen.getByText(/para esta transferencia/)).toBeTruthy();
    expect(button("Ajustar saldo")).toBeTruthy();
    expect(button("Usar Prex")).toBeTruthy();
    expect(button("Usar Destino")).toBeNull();
    expect(button(messages.capture.voiceLabel)).toBeNull();
    fireEvent.click(button("Cargar ingreso")!);
    expect(onAddIncome).toHaveBeenCalledWith(4_000n);
  });

  it("en edición queda la línea de siempre, sin salidas", () => {
    renderStep({}, { onAddIncome: undefined });
    expect(screen.getByText("Saldo insuficiente en Itaú")).toBeTruthy();
    expect(button("Cargar ingreso")).toBeNull();
  });

  it("sin anclar y en otra moneda usa la tasa de captura", () => {
    fx.rate = rateFromInteger(40);
    renderStep({ currency: "USD", amountExpression: "1" });
    expect(screen.getByText(/Esta transferencia descuenta/)).toBeTruthy();
  });
});

describe("#057 AmountStep: sin cotización", () => {
  it("con saldo: avisa, ofrece cargar la tasa y no compacta ni duplica el botón", () => {
    renderStep({ kind: "expense", counterAccountId: null, currency: "USD" }, { counterAccount: undefined });
    expect(button("Cargar tipo de cambio")).toBeTruthy();
    expect(screen.queryByText(messages.capture.captureRateSetManually)).toBeNull();
    expect(button(messages.capture.voiceLabel)).toBeTruthy();
    fireEvent.click(button("Cargar tipo de cambio")!);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("mientras la tasa carga no avisa", () => {
    fx.isLoading = true;
    renderStep({ currency: "USD" });
    expect(button("Cargar tipo de cambio")).toBeNull();
  });
});
