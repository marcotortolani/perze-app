// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { usePinStore } from "@/stores/pin-store";
import { DetailsSheet } from "./DetailsSheet";

afterEach(() => {
  cleanup();
  usePinStore.setState({ enabled: false });
});

function account(overrides: Partial<AccountRow>): AccountRow {
  return {
    id: "acc-1",
    householdId: "h-1",
    ownerId: "u-1",
    name: "Caja de ahorro",
    kind: "checking",
    currencyCode: "UYU",
    countryCode: null,
    currentBalance: 1_234_500n,
    archivedAt: null,
    sortOrder: 0,
    ...overrides,
  } as AccountRow;
}

const draft: CaptureDraft = {
  kind: "expense",
  amountExpression: "100",
  currency: "",
  accountId: "acc-1",
  counterAccountId: null,
  counterFxRateOverride: null,
  captureFxRateOverride: null,
  amountPinnedTo: "account",
  categoryId: null,
  occurredAt: "2026-12-02T12:00:00.000Z",
  payeeName: "",
  payeeId: null,
  note: "",
  tagIds: [],
  burstMode: false,
  burstCount: 0,
};

function renderSheet(accounts: AccountRow[]) {
  // Sin mensajes: next-intl cae a la clave y alcanza para este test.
  return render(
    <NextIntlClientProvider locale="es" messages={{}} onError={() => {}}>
      <DetailsSheet
        open
        onClose={() => {}}
        draft={draft}
        accounts={accounts}
        onSetField={() => {}}
        tags={[]}
        frequentTags={[]}
        onCreateTag={async () => {
          throw new Error("no usado");
        }}
        payees={[]}
        frequentPayees={[]}
      />
    </NextIntlClientProvider>
  );
}

const hiddenAmounts = (container: HTMLElement) => [...container.ownerDocument.querySelectorAll<HTMLElement>("*")].filter((el) => el.style.visibility === "hidden");

describe("DetailsSheet — captura pre-auth (UX-02)", () => {
  it("con el PIN bloqueado los saldos van en privacidad", () => {
    usePinStore.setState({ enabled: true });
    const { container } = renderSheet([account({})]);
    expect(hiddenAmounts(container).length).toBeGreaterThan(0);
  });

  it("sin PIN los saldos se ven", () => {
    const { container } = renderSheet([account({})]);
    expect(hiddenAmounts(container)).toHaveLength(0);
  });

  it("no ofrece cuentas archivadas", () => {
    renderSheet([account({}), account({ id: "acc-2", name: "Cuenta vieja", archivedAt: "2026-01-01T00:00:00.000Z" })]);
    expect(screen.queryByText("Cuenta vieja")).toBeNull();
    expect(screen.getAllByText("Caja de ahorro").length).toBeGreaterThan(0);
  });
});
