// @vitest-environment happy-dom
import { Activity, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerOverlay } from "@/design-system/core/Overlay";
import { Modal, type ModalDismissHandler } from "./modal";

const back = vi.fn();
let desktop = false;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back, push: vi.fn() }),
  usePathname: () => "/add",
}));
vi.mock("@/hooks/use-is-desktop", () => ({ useIsDesktop: () => desktop }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/components/motion", () => ({ useMotionIntensity: () => "minimal" }));

afterEach(() => {
  cleanup();
  back.mockClear();
  desktop = false;
});

let mountCount = 0;

/** Un hijo con estado propio: si el `Modal` lo remonta, el número cambia. */
function Child() {
  const [mountNumber] = useState(() => ++mountCount);
  return <p>montaje {mountNumber}</p>;
}

/** Reproduce lo que hace `cacheComponents` con la ruta interceptada: la oculta con `<Activity>` en vez de desmontarla. */
function Host() {
  const [mode, setMode] = useState<"visible" | "hidden">("visible");
  return (
    <>
      <button type="button" onClick={() => setMode((m) => (m === "visible" ? "hidden" : "visible"))}>
        alternar
      </button>
      <Activity mode={mode}>
        <Modal>
          <Child />
        </Modal>
      </Activity>
    </>
  );
}

describe("Modal", () => {
  it("cada reapertura (ocultar y volver a mostrar) monta los hijos de cero", async () => {
    mountCount = 0;
    render(<Host />);
    expect(screen.getByText("montaje 1")).toBeInTheDocument();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "alternar" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "alternar" })));

    expect(screen.getByText("montaje 2")).toBeInTheDocument();
  });

  it("sin cerrarse, los hijos no se remontan", async () => {
    mountCount = 0;
    const { rerender } = render(<Host />);
    rerender(<Host />);
    expect(screen.getByText("montaje 1")).toBeInTheDocument();
  });
});

describe("Modal como ventana de desktop", () => {
  function renderWindow(onDismiss?: ModalDismissHandler) {
    desktop = true;
    return render(
      <Modal height="fixed" title="Ventana" onDismiss={onDismiss}>
        <p>contenido</p>
      </Modal>
    );
  }

  it("se dibuja como diálogo modal con título y X", () => {
    renderWindow();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "ds.modal.close" })).toBeInTheDocument();
  });

  it("reporta la fuente del cierre: Escape, X y click afuera", async () => {
    const onDismiss = vi.fn<ModalDismissHandler>(() => "close");
    renderWindow(onDismiss);

    await act(async () => fireEvent.keyDown(document, { key: "Escape" }));
    expect(onDismiss).toHaveBeenLastCalledWith("esc");

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "ds.modal.close" })));
    expect(onDismiss).toHaveBeenLastCalledWith("close");

    const scrim = screen.getByRole("dialog").parentElement!;
    await act(async () => fireEvent.click(scrim));
    expect(onDismiss).toHaveBeenLastCalledWith("backdrop");
    expect(back).toHaveBeenCalledTimes(3);
  });

  it("un click adentro de la ventana no cierra", async () => {
    const onDismiss = vi.fn<ModalDismissHandler>(() => "close");
    renderWindow(onDismiss);
    await act(async () => fireEvent.click(screen.getByText("contenido")));
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("si onDismiss devuelve \"block\" (borrador con datos), el click afuera no cierra", async () => {
    renderWindow((source) => (source === "backdrop" ? "block" : "close"));
    await act(async () => fireEvent.click(screen.getByRole("dialog").parentElement!));
    expect(back).not.toHaveBeenCalled();

    await act(async () => fireEvent.keyDown(document, { key: "Escape" }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("con otra capa encima (un Sheet), Escape no cierra la ventana", async () => {
    const onDismiss = vi.fn<ModalDismissHandler>(() => "close");
    renderWindow(onDismiss);
    const upper = registerOverlay(null);

    await act(async () => fireEvent.keyDown(document, { key: "Escape" }));
    expect(onDismiss).not.toHaveBeenCalled();

    upper.unregister();
    await act(async () => fireEvent.keyDown(document, { key: "Escape" }));
    expect(onDismiss).toHaveBeenCalledWith("esc");
  });

  it("atrapa el foco: Tab desde el último control vuelve al primero", async () => {
    desktop = true;
    render(
      <Modal height="auto" title="Ventana">
        <button type="button">uno</button>
        <button type="button">dos</button>
      </Modal>
    );
    const dos = screen.getByRole("button", { name: "dos" });
    dos.focus();
    await act(async () => fireEvent.keyDown(document, { key: "Tab" }));
    expect(screen.getByRole("button", { name: "ds.modal.close" })).toHaveFocus();
  });

  it("el trap ignora los controles deshabilitados: con el último botón disabled, Tab desde el último habilitado vuelve al primero", async () => {
    desktop = true;
    render(
      <Modal height="fixed" title="Ventana">
        <button type="button">uno</button>
        <button type="button">dos</button>
        <button type="button" disabled>
          siguiente
        </button>
      </Modal>
    );
    screen.getByRole("button", { name: "dos" }).focus();
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    await act(async () => {
      document.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByRole("button", { name: "ds.modal.close" })).toHaveFocus();
  });

  it("Shift+Tab desde el primero va al último habilitado, no al deshabilitado", async () => {
    desktop = true;
    render(
      <Modal height="fixed" title="Ventana">
        <button type="button">uno</button>
        <button type="button" disabled>
          siguiente
        </button>
      </Modal>
    );
    screen.getByRole("button", { name: "ds.modal.close" }).focus();
    await act(async () => fireEvent.keyDown(document, { key: "Tab", shiftKey: true }));
    expect(screen.getByRole("button", { name: "uno" })).toHaveFocus();
  });
});
