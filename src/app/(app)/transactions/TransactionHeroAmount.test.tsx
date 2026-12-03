// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { TransactionHeroAmount } from "./TransactionHeroAmount";

type HeroTx = React.ComponentProps<typeof TransactionHeroAmount>["transaction"];

afterEach(cleanup);

const base: HeroTx = { kind: "expense", amount: 0n, currencyCode: "UYU", originalAmount: 18_000n, originalCurrency: "ARS", originalRate: null, fxRate: null, amountBase: null };

function renderHero(tx: HeroTx) {
  return render(
    <NextIntlClientProvider locale="es" messages={{}}>
      <TransactionHeroAmount transaction={tx} polarity="negative" />
    </NextIntlClientProvider>
  );
}

describe("TransactionHeroAmount", () => {
  it("sin cotización: el principal es el monto original y no aparece $U 0", () => {
    const { container } = renderHero(base);
    expect(container.textContent).toMatch(/180/);
    expect(container.textContent).not.toMatch(/\$U\s?0/);
    expect(container.textContent?.match(/180/g)).toHaveLength(1);
  });

  it("con cotización: sigue el monto de la cuenta como principal", () => {
    const { container } = renderHero({ ...base, amount: 45_000n, originalRate: 1n, fxRate: 1n, amountBase: 45_000n });
    expect(container.textContent).toMatch(/450/);
  });
});
