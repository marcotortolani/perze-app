// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import { AccountPickerSheet } from "./AccountPickerSheet";

afterEach(cleanup);

function account(overrides: Partial<AccountRow>): AccountRow {
  return {
    id: "acc-1",
    householdId: "h-1",
    ownerId: "u-1",
    name: "Caja de ahorro",
    kind: "checking",
    currencyCode: "UYU",
    countryCode: null,
    currentBalance: 1_000n,
    archivedAt: null,
    sortOrder: 0,
    color: null,
    ...overrides,
  } as AccountRow;
}

describe("AccountPickerSheet — cuentas payable (C02)", () => {
  it("no ofrece una cuenta payable", () => {
    render(
      <NextIntlClientProvider locale="es" messages={{}} onError={() => {}}>
        <AccountPickerSheet
          open
          title="Cuenta"
          accounts={[account({}), account({ id: "acc-pay", name: "Impuestos a pagar", kind: "payable" })]}
          transactions={[]}
          baseCurrency="UYU"
          onSelect={() => {}}
          onClose={() => {}}
        />
      </NextIntlClientProvider>
    );
    expect(screen.queryByText("Impuestos a pagar")).toBeNull();
    expect(screen.getByText("Caja de ahorro")).toBeTruthy();
  });
});
