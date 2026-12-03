// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { usePinStore } from "@/stores/pin-store";
import { DetailsSheet } from "./DetailsSheet";

afterEach(() => {
  vi.useRealTimers();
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
  captureRateScope: "card",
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

function renderSheet(accounts: AccountRow[], occurredAt = draft.occurredAt, handlers: { onClose?: () => void; onSetField?: (key: string, value: unknown) => void } = {}) {
  // Sin mensajes: next-intl cae a la clave y alcanza para este test.
  return render(
    <NextIntlClientProvider locale="es" messages={{}} onError={() => {}}>
      <DetailsSheet
        open
        onClose={handlers.onClose ?? (() => {})}
        draft={{ ...draft, occurredAt }}
        accounts={accounts}
        onSetField={handlers.onSetField ?? (() => {})}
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

/** "Hoy" fijo en 2026-12-02 (mediodía UTC: ese día en cualquier huso razonable). Solo se falsea `Date`; los timers reales siguen para las animaciones del `Overlay`. */
function freezeToday() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-02T12:00:00.000Z"));
}

const topDialog = () => within(screen.getAllByRole("dialog").at(-1)!);

describe("DetailsSheet — otra fecha", () => {
  it("ofrece el botón y abre el calendario con flechas de mes accesibles", () => {
    renderSheet([account({})]);
    fireEvent.click(screen.getByText("capture.details_sheet.otherDate"));
    expect(screen.getByRole("button", { name: "capture.details_sheet.prevMonth" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "capture.details_sheet.nextMonth" })).toBeTruthy();
  });

  it("avisa solo cuando la fecha es futura", () => {
    const { unmount } = renderSheet([account({})], "2099-01-01T12:00:00.000Z");
    expect(screen.getAllByText("capture.details_sheet.futureDateNotice").length).toBe(1);
    unmount();
    renderSheet([account({})], "2000-01-01T12:00:00.000Z");
    expect(screen.queryByText("capture.details_sheet.futureDateNotice")).toBeNull();
  });

  it("deshabilita los días después de hoy + 31 y la flecha de mes siguiente en el tope", () => {
    freezeToday();
    renderSheet([account({})]);
    fireEvent.click(screen.getByText("capture.details_sheet.otherDate"));
    const next = screen.getByRole("button", { name: "capture.details_sheet.nextMonth" }) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    fireEvent.click(next); // enero 2027: el tope es el 2
    expect((topDialog().getByRole("button", { name: "2" }) as HTMLButtonElement).disabled).toBe(false);
    expect((topDialog().getByRole("button", { name: "3" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "capture.details_sheet.nextMonth" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("elegir un día guarda mediodía UTC y cierra el calendario", async () => {
    freezeToday();
    const onSetField = vi.fn();
    renderSheet([account({})], draft.occurredAt, { onSetField });
    fireEvent.click(screen.getByText("capture.details_sheet.otherDate"));
    fireEvent.click(topDialog().getByRole("button", { name: "15" }));
    expect(onSetField).toHaveBeenCalledWith("occurredAt", "2026-12-15T12:00:00.000Z");
    vi.useRealTimers();
    await waitFor(() => expect(screen.queryByRole("button", { name: "capture.details_sheet.prevMonth" })).toBeNull());
  });

  it("Escape cierra solo el calendario y el foco vuelve al botón", async () => {
    const onClose = vi.fn();
    renderSheet([account({})], draft.occurredAt, { onClose });
    const trigger = screen.getByText("capture.details_sheet.otherDate").closest("button")!;
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "capture.details_sheet.prevMonth" })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("DetailsSheet — cuentas payable (C02)", () => {
  it("no ofrece una cuenta payable en el selector de cuenta", () => {
    renderSheet([account({}), account({ id: "acc-pay", name: "Impuestos a pagar", kind: "payable" })]);
    expect(screen.queryByText("Impuestos a pagar")).toBeNull();
    expect(screen.getByText("Caja de ahorro")).toBeTruthy();
  });
});
