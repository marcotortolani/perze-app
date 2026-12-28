// @vitest-environment happy-dom
import { useState, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isInTopLayer, Overlay } from "./Overlay";
import { Sheet } from "./Sheet";

let desktop = false;

vi.mock("@/hooks/use-is-desktop", () => ({ useIsDesktop: () => desktop }));
vi.mock("@/components/motion/use-motion-intensity", () => ({ useMotionIntensity: () => "minimal" }));

// happy-dom no hace layout: sin esto ningún control cuenta como visible para el trap de Tab.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  desktop = false;
});

/** El camino real: el sheet ya está montado cerrado y un botón lo abre. */
function Host({ children, variant = "sheet" }: { children: ReactNode; variant?: "sheet" | "dialog" }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        abrir
      </button>
      {variant === "sheet" ? (
        <Sheet open={open} title="Título" onClose={close}>
          {children}
        </Sheet>
      ) : (
        <Overlay open={open} onClose={close}>
          {children}
        </Overlay>
      )}
    </>
  );
}

function openFromTrigger(): HTMLElement {
  const trigger = screen.getByRole("button", { name: "abrir" });
  trigger.focus();
  fireEvent.click(trigger);
  return trigger;
}

async function closeWithEscape() {
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

const twoButtons = (
  <>
    <button type="button">uno</button>
    <button type="button">dos</button>
    <button type="button" disabled>
      apagado
    </button>
  </>
);

describe.each([
  ["mobile", false],
  ["desktop", true],
])("Overlay — foco (%s)", (_name, isDesktop) => {
  beforeEach(() => {
    desktop = isDesktop;
  });

  it.each([
    ["sheet con botones", "sheet", twoButtons],
    ["sheet con solo texto", "sheet", <p key="p">sin controles</p>],
    ["sheet con input sin autoFocus", "sheet", <input key="i" aria-label="buscar" />],
    ["dialog con botones", "dialog", twoButtons],
  ] as const)("%s: el foco entra al panel al abrir y vuelve al disparador al cerrar, también al reabrir", async (_case, variant, children) => {
    render(<Host variant={variant}>{children}</Host>);
    for (let i = 0; i < 2; i++) {
      const trigger = openFromTrigger();
      expect(document.activeElement).toBe(screen.getByRole("dialog"));
      await closeWithEscape();
      expect(document.activeElement).toBe(trigger);
    }
  });

  it("respeta el autoFocus del contenido y devuelve el foco al disparador", async () => {
    render(
      <Host>
        <button type="button">uno</button>
        <input aria-label="nombre" autoFocus />
      </Host>
    );
    const trigger = openFromTrigger();
    expect(document.activeElement).toBe(screen.getByLabelText("nombre"));
    await closeWithEscape();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("Overlay — panel abierto", () => {
  it("un sheet que se monta ya abierto también recibe el foco", () => {
    render(<Sheet title="Título">{twoButtons}</Sheet>);
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("Tab no se escapa: desde el panel hacia atrás va al último control habilitado y desde ahí vuelve al primero", () => {
    render(<Host>{twoButtons}</Host>);
    openFromTrigger();
    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "dos" }));
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "uno" }));
  });

  it("sin ningún control habilitado, Tab no sale del panel", () => {
    render(<Host>texto</Host>);
    openFromTrigger();
    // `fireEvent` devuelve `false` cuando el handler hizo `preventDefault`.
    expect(fireEvent.keyDown(document.activeElement!, { key: "Tab" })).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("un textarea cuenta como control del ciclo de Tab", () => {
    render(
      <Host>
        <textarea aria-label="nota" />
      </Host>
    );
    openFromTrigger();
    // Desde el panel, Tab lo mueve el navegador: el handler no lo cancela.
    expect(fireEvent.keyDown(document.activeElement!, { key: "Tab" })).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByLabelText("nota"));
  });

  it("un sheet que se remonta ya abierto (por `key`) con autoFocus devuelve el foco al disparador", async () => {
    function KeyedHost() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            abrir
          </button>
          <Sheet key={String(open)} open={open} title="Título" onClose={() => setOpen(false)}>
            <input aria-label="nombre" autoFocus />
          </Sheet>
        </>
      );
    }
    render(<KeyedHost />);
    const trigger = openFromTrigger();
    expect(document.activeElement).toBe(screen.getByLabelText("nombre"));
    await closeWithEscape();
    expect(document.activeElement).toBe(trigger);
  });

  it("el contenido del sheet cuenta como capa de arriba", () => {
    render(<Host>{twoButtons}</Host>);
    const trigger = openFromTrigger();
    expect(isInTopLayer(screen.getByRole("button", { name: "uno" }))).toBe(true);
    expect(isInTopLayer(trigger)).toBe(false);
  });
});
