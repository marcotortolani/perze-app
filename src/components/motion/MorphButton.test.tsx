// @vitest-environment happy-dom
import { Activity, StrictMode, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MorphButton } from "./MorphButton";

// Mismo total que documenta el componente: 240 (morph) + 200 (check) +
// 260 (hold) = 700ms — recorrer eso con fake timers deja la secuencia en
// "idle" de nuevo, lista para un segundo click.
const FULL_SEQUENCE_MS = 700;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * Reproduce lo que hace `cacheComponents` de Next 16 con la captura: la
 * oculta con `<Activity>` (corre los cleanups) en vez de desmontarla, y al
 * volver a abrirla corre los setups de nuevo sobre el mismo estado.
 */
function ActivityHost({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const [mode, setMode] = useState<"visible" | "hidden">("visible");
  return (
    <>
      <button type="button" onClick={() => setMode((m) => (m === "visible" ? "hidden" : "visible"))}>
        alternar
      </button>
      <Activity mode={mode}>
        <MorphButton onConfirm={onConfirm}>Guardar</MorphButton>
      </Activity>
    </>
  );
}

function clickSave() {
  fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
}

/** Oculta o vuelve a mostrar la captura, como hace Next al cerrar y reabrir la ruta. */
function toggleActivity() {
  fireEvent.click(screen.getByRole("button", { name: "alternar" }));
}

describe("MorphButton", () => {
  it("un segundo guardado, después de que el primero completó la secuencia, vuelve a llamar a onConfirm", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<MorphButton onConfirm={onConfirm}>Guardar</MorphButton>);

    await act(async () => clickSave());
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // Botón deshabilitado mientras corre la secuencia — un segundo click
    // en el medio no dispara un segundo onConfirm.
    fireEvent.click(screen.getByRole("button"));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(FULL_SEQUENCE_MS);
    });

    // De vuelta en "idle": habilitado y respondiendo a un segundo click.
    // Esto es exactamente lo que fallaba antes del fix — el botón quedaba
    // con `disabled={phase !== "idle"}` para siempre tras la primera vez.
    expect(screen.getByRole("button")).not.toBeDisabled();
    await act(async () => clickSave());
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("onComplete se llama exactamente una vez por guardado", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onComplete = vi.fn();
    render(
      <MorphButton onConfirm={onConfirm} onComplete={onComplete}>
        Guardar
      </MorphButton>
    );

    await act(async () => clickSave());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FULL_SEQUENCE_MS);
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("un onConfirm que rechaza deja el botón habilitado, no lo mata en 'morphing'", async () => {
    const onConfirm = vi.fn().mockRejectedValue(new Error("guardado falló"));
    render(<MorphButton onConfirm={onConfirm}>Guardar</MorphButton>);

    // El componente relanza el error a propósito (no lo decide él, solo
    // se cuida de no quedar inutilizable) — el `onClick` de React no
    // espera esa promesa, así que el rechazo llega como unhandled
    // rejection del proceso, no como una excepción que este test pueda
    // capturar con un try/catch normal. Se intercepta acá para
    // verificar que ocurrió sin dejar que tire la suite.
    const onUnhandledRejection = vi.fn();
    process.on("unhandledRejection", onUnhandledRejection);
    try {
      await act(async () => {
        clickSave();
        await vi.advanceTimersByTimeAsync(0);
      });
    } finally {
      process.off("unhandledRejection", onUnhandledRejection);
    }

    expect(onUnhandledRejection).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button")).not.toBeDisabled();

    // Puede reintentar de inmediato.
    onConfirm.mockResolvedValueOnce(undefined);
    await act(async () => clickSave());
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("desmontar durante 'morphing' no tira al completar los timers pendientes", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(<MorphButton onConfirm={onConfirm}>Guardar</MorphButton>);

    await act(async () => clickSave());
    unmount();

    expect(() => {
      act(() => {
        vi.advanceTimersByTime(FULL_SEQUENCE_MS);
      });
    }).not.toThrow();
  });

  it("en StrictMode (montaje doble) vuelve a idle después de la secuencia", async () => {
    render(
      <StrictMode>
        <MorphButton onConfirm={vi.fn().mockResolvedValue(undefined)}>Guardar</MorphButton>
      </StrictMode>
    );
    await act(async () => clickSave());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FULL_SEQUENCE_MS);
    });
    expect(screen.getByRole("button")).not.toBeDisabled();
  });

  it("si la pantalla se oculta entre el tilde y el reset, al volver el botón está listo (no queda trabado)", async () => {
    render(<ActivityHost onConfirm={vi.fn().mockResolvedValue(undefined)} />);
    await act(async () => clickSave());
    // A los 500 ms se ve el tilde; el modal cierra (~680 ms) antes del reset a idle (700 ms).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await act(async () => toggleActivity());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    await act(async () => toggleActivity());

    const button = screen.getByRole("button", { name: "Guardar" });
    expect(button).not.toBeDisabled();
    expect(button).toHaveTextContent("Guardar");
  });

  it("después de ocultarse y volver a mostrarse, el siguiente guardado vuelve a idle", async () => {
    render(<ActivityHost onConfirm={vi.fn().mockResolvedValue(undefined)} />);
    await act(async () => toggleActivity());
    await act(async () => toggleActivity());
    await act(async () => clickSave());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FULL_SEQUENCE_MS);
    });
    expect(screen.getByRole("button", { name: "Guardar" })).not.toBeDisabled();
  });

  it("dos toques en el mismo frame guardan una sola vez", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<MorphButton onConfirm={onConfirm}>Guardar</MorphButton>);
    await act(async () => {
      clickSave();
      clickSave();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
