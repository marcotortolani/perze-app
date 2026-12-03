// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import { FundsShortfallNotice, type FundsShortfallNoticeProps } from "./FundsShortfallNotice";

afterEach(cleanup);

const messages = {
  capture: {
    funds: {
      partial: "{account} tiene {available}. Te faltan {shortfall} para este gasto.",
      locked: "{account} no alcanza para este gasto. Cargá un ingreso o desbloqueá la app.",
      addIncome: "Cargar ingreso",
      adjustBalance: "Ajustar saldo",
      useAccount: "Usar {account}",
    },
  },
  ds: { banner: { warning: "Aviso" } },
};

const account = { id: "a", name: "Itaú", currencyCode: "UYU", currentBalance: 824000n } as AccountRow;
const other = { id: "b", name: "Prex", currencyCode: "UYU", currentBalance: 9000000n } as AccountRow;

function renderNotice(over: Partial<FundsShortfallNoticeProps> = {}) {
  const props: FundsShortfallNoticeProps = {
    shortfall: { available: 824000n, shortfall: 7999900n, isEmpty: false },
    account,
    debit: 8823900n,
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
    renderNotice({ shortfall: null });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
