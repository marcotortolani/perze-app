// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PayeeRow, TagRow } from "@/lib/db/schema";
import TagsAndPayeesPage from "../page";

/** #050 — borrar un tag o un comercio (sin `archived_at`) ofrece Deshacer que reinserta la fila. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/design-system", async (importActual) => ({ ...(await importActual<typeof import("@/design-system")>()), usePageHeader: () => undefined }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1" } }) }));
const tag = { id: "t1", householdId: "hh-1", name: "viaje", color: null, clientRev: 1 } as TagRow;
const payee = { id: "p1", householdId: "hh-1", name: "Kiosco", clientRev: 1 } as PayeeRow;
const invalidateTags = vi.fn();
const invalidatePayees = vi.fn();
vi.mock("@/hooks/use-tags", () => ({ useTags: () => ({ data: [tag] }), useInvalidateTags: () => invalidateTags }));
vi.mock("@/hooks/use-payees", () => ({ usePayees: () => ({ data: [payee] }), useInvalidatePayees: () => invalidatePayees }));

const tagRemove = vi.fn().mockResolvedValue(undefined);
const tagRestore = vi.fn().mockResolvedValue(undefined);
const payeeRemove = vi.fn().mockResolvedValue(undefined);
const payeeRestore = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/repos/tags-repo", () => ({ tagsRepo: { remove: (...a: unknown[]) => tagRemove(...a), restore: (...a: unknown[]) => tagRestore(...a) } }));
vi.mock("@/lib/repos/payees-repo", () => ({ payeesRepo: { remove: (...a: unknown[]) => payeeRemove(...a), restore: (...a: unknown[]) => payeeRestore(...a) } }));
const toast = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toast(...a) }));

const messages = {
  ds: { appHeader: { back: "Volver" } },
  common: { delete: "Borrar", save: "Guardar" },
  tagsPayeesPage: { title: "Tags", tags: "Tags", payees: "Comercios", addTag: "Nuevo tag", addPayee: "Nuevo comercio", editTitle: "Editar", newTitle: "Nuevo", name: "Nombre", undo: "Deshacer", tagDeleted: "Tag \"{name}\" borrado", payeeDeleted: "Comercio \"{name}\" borrado" },
};

async function renderAndDelete(rowLabel: string) {
  await act(async () => {
    render(
      <NextIntlClientProvider locale="es" messages={messages}>
        <TagsAndPayeesPage />
      </NextIntlClientProvider>
    );
  });
  await act(async () => { fireEvent.click(screen.getByText(rowLabel)); });
  await act(async () => { fireEvent.click(screen.getByText("Borrar")); });
}

describe("TagsAndPayeesPage — borrar con Deshacer", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(cleanup);

  it("tag: borra, el toast trae Deshacer y Deshacer restaura la fila", async () => {
    await renderAndDelete("viaje");
    expect(tagRemove).toHaveBeenCalledWith("t1");
    const [message, options] = toast.mock.calls[0] as [string, { action: { label: string; onClick: () => Promise<void> } }];
    expect(message).toBe("Tag \"viaje\" borrado");
    expect(options.action.label).toBe("Deshacer");
    await act(async () => { await options.action.onClick(); });
    expect(tagRestore).toHaveBeenCalledWith(tag);
    expect(invalidateTags).toHaveBeenCalledTimes(2);
  });

  it("comercio: borra, el toast trae Deshacer y Deshacer restaura la fila", async () => {
    await renderAndDelete("Kiosco");
    expect(payeeRemove).toHaveBeenCalledWith("p1");
    const [, options] = toast.mock.calls[0] as [string, { action: { onClick: () => Promise<void> } }];
    await act(async () => { await options.action.onClick(); });
    expect(payeeRestore).toHaveBeenCalledWith(payee);
    expect(invalidatePayees).toHaveBeenCalledTimes(2);
  });
});
