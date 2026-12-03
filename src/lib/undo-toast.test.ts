import { beforeEach, describe, expect, it, vi } from "vitest";
import { showUndoToast, UNDO_TOAST_MS } from "./undo-toast";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Options = { duration: number; action: { label: string; onClick: () => Promise<void> } };

describe("showUndoToast", () => {
  beforeEach(() => { toast.mockClear(); toast.error.mockClear(); });

  it("muestra el mensaje con Deshacer y la duración acordada", () => {
    showUndoToast("Hecho", "Deshacer", async () => undefined, "falló");
    const [message, options] = toast.mock.calls[0] as [string, Options];
    expect(message).toBe("Hecho");
    expect(options.duration).toBe(UNDO_TOAST_MS);
    expect(options.action.label).toBe("Deshacer");
  });

  it("si Deshacer falla, avisa con un toast de error y no deja la promesa rechazada", async () => {
    showUndoToast("Hecho", "Deshacer", () => Promise.reject(new Error("boom")), "No pudimos deshacer");
    const [, options] = toast.mock.calls[0] as [string, Options];
    await expect(options.action.onClick()).resolves.toBeUndefined();
    expect(toast.error).toHaveBeenCalledWith("No pudimos deshacer");
  });
});
