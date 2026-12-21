// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import messages from "../../../messages/es.json";
import { FundsShortfallNotice, type FundsShortfallNoticeProps } from "./FundsShortfallNotice";

afterEach(cleanup);

const account = { id: "a", name: "Itaú", currencyCode: "UYU", currentBalance: 824000n } as AccountRow;
const other = { id: "b", name: "Prex", currencyCode: "UYU", currentBalance: 9000000n } as AccountRow;

function renderNotice(over: Partial<FundsShortfallNoticeProps> = {}) {
  const props: FundsShortfallNoticeProps = {
    check: { status: "short", debit: 8823900n, shortfall: { available: 824000n, shortfall: 7999900n, isEmpty: false } },
    purpose: "expense",
    account,
    converted: false,
    locked: false,
    alternative: other,
    pulse: 0,
    onAddIncome: () => {},
    onAdjustBalance: () => {},
    onUseAccount: () => {},
    ...over,
  };
  return render(
    <NextIntlClientProvider locale="es" messages={messages}>
      <FundsShortfallNotice {...props} />
    </NextIntlClientProvider>
  );
}

describe("FundsShortfallNotice", () => {
  it("desbloqueado: ofrece las tres salidas y muestra el faltante exacto, sin abreviar", () => {
    renderNotice();
    expect(screen.getByRole("button", { name: "Cargar ingreso" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ajustar saldo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Usar Prex" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).not.toMatch(/\bK\b/);
  });

  it("con PIN bloqueado queda solo Cargar ingreso y el texto no lleva ninguna cifra", () => {
    renderNotice({ locked: true });
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Cargar ingreso"]);
    expect(screen.getByRole("status").textContent).not.toMatch(/\d/);
  });

  it("sin faltante no dibuja nada", () => {
    renderNotice({ check: null });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it.each([
    ["transfer", "esta transferencia"],
    ["cardPayment", "este pago"],
    ["expense", "este gasto"],
  ] as const)("nombra lo que se está haciendo (%s)", (purpose, words) => {
    renderNotice({ purpose });
    expect(screen.getByRole("status").textContent).toContain(words);
  });

  it("sin cotización y con saldo: ofrece cargar la tasa y usar otra cuenta", () => {
    const onClick = vi.fn();
    renderNotice({ check: { status: "unknownNoRate" }, rateAction: { label: "Cargar tipo de cambio", onClick } });
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Cargar tipo de cambio", "Usar Prex"]);
    fireEvent.click(screen.getByRole("button", { name: "Cargar tipo de cambio" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it.each([{ status: "emptyNoRate" }, { status: "unknownNoRate" }] as const)("bloqueado ($status): sin cifras ni salidas que insinúen saldos", (check) => {
    renderNotice({ check, locked: true });
    expect(screen.getByRole("status").textContent).not.toMatch(/\d/);
    expect(screen.queryByRole("button", { name: "Ajustar saldo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Usar Prex" })).toBeNull();
  });
});
