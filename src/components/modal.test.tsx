// @vitest-environment happy-dom
import { Activity, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Modal } from "./modal";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
  usePathname: () => "/add",
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/components/motion", () => ({ useMotionIntensity: () => "minimal" }));

afterEach(() => {
  cleanup();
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
