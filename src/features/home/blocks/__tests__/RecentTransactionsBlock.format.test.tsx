// @vitest-environment happy-dom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFormatPreferencesStore } from "@/stores/format-preferences-store";
import type { TransactionRow } from "@/lib/db/schema";
import { RecentTransactionsBlock } from "../RecentTransactionsBlock";

/** REC-07 / #047 — la fila del Home (monto + secundario en moneda base) usa un solo separador. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/features/movements/SwipeableRow", () => ({ SwipeableRow: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => () => "Comida" }));

const tx = {
  id: "t1",
  accountId: "a1",
  categoryId: null,
  kind: "expense",
  amount: 12_345_67n,
  currencyCode: "USD",
  amountBase: 49_382_68n,
  fxRate: 1n,
  fxSource: "api",
  syncState: "ok",
  note: null,
} as unknown as TransactionRow;

vi.mock("../../home-data", () => ({
  useHomeData: () => ({
    recentTransactions: [{ type: "tx", tx }],
    accountById: new Map([["a1", { name: "Cuenta" }]]),
    categoryById: new Map(),
    tagNamesByTx: new Map(),
    isCardPayment: () => false,
    baseCurrency: "UYU",
    deleteTransaction: vi.fn(),
  }),
}));

function renderBlock() {
  return render(
    <NextIntlClientProvider locale="en" messages={{}} onError={() => undefined} getMessageFallback={({ key }) => key}>
      <RecentTransactionsBlock />
    </NextIntlClientProvider>
  );
}

describe("RecentTransactionsBlock — separador decimal", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.lang = "";
    useFormatPreferencesStore.setState({ decimalSeparator: "locale" });
  });

  it("ajuste 'coma' + idioma EN: monto y secundario con coma decimal", () => {
    document.documentElement.lang = "en";
    useFormatPreferencesStore.setState({ decimalSeparator: "comma" });
    const { container } = renderBlock();
    expect(container.textContent).toContain("12.345,67");
    expect(container.textContent).toMatch(/\$U 49,3 K/);
  });

  it("ajuste 'locale' + idioma EN: monto y secundario con punto decimal", () => {
    document.documentElement.lang = "en";
    const { container } = renderBlock();
    expect(container.textContent).toContain("12,345.67");
    expect(container.textContent).toMatch(/\$U 49\.3 K/);
  });
});
