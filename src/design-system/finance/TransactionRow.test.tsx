// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { money } from "@/lib/money/money";
import { rowRateDisplay } from "@/lib/fx/row-rate";
import { TransactionRow } from "./TransactionRow";

afterEach(cleanup);

const messages = { ds: { transactionRow: { noRate: "Sin cotización", syncIssue: { conflict: "c", rejected: "r" } } } };

describe("TransactionRow — sin cotización", () => {
  it("muestra el monto original y la marca, no $U 0", () => {
    const { value, noRate } = rowRateDisplay(
      { kind: "expense", originalAmount: 18_000n, originalCurrency: "ARS", originalRate: null, fxRate: null, amountBase: null },
      money(0n, "UYU")
    );
    const { container } = render(
      <NextIntlClientProvider locale="es" messages={messages}>
        <TransactionRow merchant="Restaurants" value={value} noRate={noRate} polarity="negative" />
      </NextIntlClientProvider>
    );
    expect(screen.getByText("Sin cotización")).toBeTruthy();
    expect(container.textContent).toMatch(/180/);
    expect(container.textContent).not.toMatch(/\$U\s?0/);
  });

  it("sin la marca cuando hay cotización", () => {
    render(
      <NextIntlClientProvider locale="es" messages={messages}>
        <TransactionRow merchant="Groceries" value={money(-45_000n, "UYU")} />
      </NextIntlClientProvider>
    );
    expect(screen.queryByText("Sin cotización")).toBeNull();
  });
});
