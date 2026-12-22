// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ModalDismissHandler, ModalDismissRef } from "@/components/modal";
import type { AccountRow } from "@/lib/db/schema";
import messages from "../../../messages/es.json";
import { accountDraftSlot, initialAccountDraft } from "./account-draft";
import { AccountFormFlow } from "./AccountFormFlow";

/** Card #136 — descartar "Nueva cuenta" con campos tocados ofrece Deshacer. */

const { push, showUndoToast, create } = vi.hoisted(() => ({ push: vi.fn(), showUndoToast: vi.fn(), create: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back: vi.fn() }), usePathname: () => "/accounts/new" }));
vi.mock("@/lib/undo-toast", () => ({ showUndoToast }));
vi.mock("@/lib/repos/accounts-repo", () => ({ accountsRepo: { create } }));
vi.mock("@/lib/repos/account-groups-repo", () => ({ accountGroupsRepo: {} }));
vi.mock("@/lib/repos/currencies-repo", () => ({ currenciesRepo: {} }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({ data: [] }) }));
vi.mock("@/hooks/use-account-groups", () => ({ useAccountGroups: () => ({ data: [] }), useInvalidateAccountGroups: () => vi.fn() }));
vi.mock("@/hooks/use-currencies", () => ({ useCurrencies: () => ({ data: [] }), useInvalidateCurrencies: () => vi.fn() }));
vi.mock("@/features/invoices/account-visibility-guard", () => ({ useAccountHasInvoices: () => false, visibilityChangeBlocked: () => false }));

function renderForm(props: { dismissRef?: ModalDismissRef; existing?: AccountRow } = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  const view = render(
    <NextIntlClientProvider locale="es" messages={messages}>
      <AccountFormFlow householdId="hh-1" userId="u1" onClose={onClose} onSaved={onSaved} {...props} />
    </NextIntlClientProvider>
  );
  return { onClose, onSaved, ...view };
}

const nameInput = () => screen.getByLabelText<HTMLInputElement>("Nombre");
const typeName = (value: string) => fireEvent.change(nameInput(), { target: { value } });
const undo = () => act(() => (showUndoToast.mock.calls[0]![2] as () => Promise<void>)());

describe("AccountFormFlow — descartar y deshacer", () => {
  afterEach(() => {
    cleanup();
    accountDraftSlot.clear();
    vi.clearAllMocks();
  });

  it("la X sin campos tocados cierra sin toast", () => {
    const { onClose } = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(showUndoToast).not.toHaveBeenCalled();
  });

  it("la X del flujo con campos tocados descarta, y Deshacer reabre en detalles con los datos", async () => {
    const { onClose, unmount } = renderForm();
    fireEvent.click(screen.getByText("Caja de ahorro"));
    typeName("Viaje");
    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(showUndoToast).toHaveBeenCalledExactlyOnceWith("Borrador descartado", "Deshacer", expect.any(Function), expect.any(String));
    unmount();

    await undo();
    expect(push).toHaveBeenCalledExactlyOnceWith("/accounts/new");
    renderForm();
    expect(nameInput().value).toBe("Viaje");
    expect(screen.getByText(/Caja de ahorro · cambiar/)).toBeTruthy();
  });

  it("un borrador restaurado sigue contando como tocado", async () => {
    accountDraftSlot.stash({ ...initialAccountDraft(undefined, "es"), name: "Viaje" });
    const dismissRef = createRef<ModalDismissHandler>() as ModalDismissRef;
    renderForm({ dismissRef });
    expect(dismissRef.current("backdrop")).toBe("block");
    expect(dismissRef.current("esc")).toBe("close");
    expect(showUndoToast).toHaveBeenCalledOnce();
    expect(accountDraftSlot.peek()).toBeNull();
  });

  it("guardar limpia el borrador restaurado", async () => {
    create.mockResolvedValue({ id: "a1" });
    accountDraftSlot.stash({ ...initialAccountDraft(undefined, "es"), name: "Viaje" });
    const { onSaved } = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Crear cuenta" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(accountDraftSlot.peek()).toBeNull();
  });

  it("editar una cuenta no toma el borrador de 'Nueva cuenta' ni ofrece deshacer", async () => {
    accountDraftSlot.stash({ ...initialAccountDraft(undefined, "es"), name: "Viaje" });
    const existing = { id: "a1", name: "Brou", kind: "checking", countryCode: "UY", currencyCode: "UYU", openingBalance: 0n } as AccountRow;
    const { onClose } = renderForm({ existing });
    expect(nameInput().value).toBe("Brou");
    typeName("Brou 2");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(showUndoToast).not.toHaveBeenCalled();
  });

  it("un cierre limpio con click afuera también olvida el borrador restaurado", () => {
    accountDraftSlot.stash({ ...initialAccountDraft(undefined, "es"), name: "Viaje" });
    const dismissRef = createRef<ModalDismissHandler>() as ModalDismissRef;
    const { unmount } = renderForm({ dismissRef });
    typeName("");
    expect(dismissRef.current("backdrop")).toBe("close");
    unmount();
    renderForm();
    expect(screen.queryByLabelText("Nombre")).toBeNull();
  });

  it("editar dentro de una ventana: el click afuera bloquea, Esc y la X cierran sin deshacer ni tocar el borrador pendiente", () => {
    const pending = { ...initialAccountDraft(undefined, "es"), name: "Viaje" };
    accountDraftSlot.stash(pending);
    const existing = { id: "a1", name: "Brou", kind: "checking", countryCode: "UY", currencyCode: "UYU", openingBalance: 0n } as AccountRow;
    const dismissRef = createRef<ModalDismissHandler>() as ModalDismissRef;
    renderForm({ existing, dismissRef });
    typeName("Brou 2");
    expect(dismissRef.current("backdrop")).toBe("block");
    expect(dismissRef.current("esc")).toBe("close");
    expect(dismissRef.current("close")).toBe("close");
    expect(showUndoToast).not.toHaveBeenCalled();
    expect(accountDraftSlot.peek()).toBe(pending);
  });
});
