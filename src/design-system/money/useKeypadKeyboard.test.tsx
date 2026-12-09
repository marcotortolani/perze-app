// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useKeypadKeyboard, type UseKeypadKeyboardOptions } from "./useKeypadKeyboard";

/** happy-dom no hace layout: `getClientRects` vacío = "oculto", así que lo simulamos visible. */
function makeContainer(visible = true): HTMLDivElement {
  const el = document.createElement("div");
  Object.defineProperty(el, "getClientRects", { value: () => (visible ? [{}] : []), configurable: true });
  document.body.appendChild(el);
  return el;
}

function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

function setup(container: HTMLElement, overrides: Partial<UseKeypadKeyboardOptions> = {}) {
  const onKey = vi.fn();
  const hook = renderHook(() => useKeypadKeyboard({ containerRef: { current: container }, onKey, decimalSeparator: ",", ...overrides }));
  return { onKey, ...hook };
}

describe("useKeypadKeyboard", () => {
  let container: HTMLDivElement;
  beforeEach(() => {
    container = makeContainer();
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("mapea dígitos y Backspace a la misma onKey que el tap", () => {
    const { onKey } = setup(container);
    press("7");
    press("0");
    press("Backspace");
    expect(onKey.mock.calls).toEqual([["7"], ["0"], ["backspace"]]);
  });

  it("mapea , y . al separador del locale", () => {
    const { onKey } = setup(container, { decimalSeparator: "." });
    press(",");
    press(".");
    expect(onKey.mock.calls).toEqual([["."], ["."]]);
  });

  it("ignora , y . sin separador (PinKeypad)", () => {
    const { onKey } = setup(container, { decimalSeparator: undefined });
    press(",");
    press(".");
    expect(onKey).not.toHaveBeenCalled();
  });

  it("ignora letras y Esc (Esc es del contenedor)", () => {
    const { onKey } = setup(container);
    press("a");
    press("Escape");
    expect(onKey).not.toHaveBeenCalled();
  });

  it("ignora teclas con modificadores", () => {
    const { onKey } = setup(container);
    press("1", { metaKey: true });
    press("1", { ctrlKey: true });
    press("1", { altKey: true });
    expect(onKey).not.toHaveBeenCalled();
  });

  it("ignora teclas de un IME en composición", () => {
    const { onKey } = setup(container);
    press("1", { isComposing: true });
    press("Process");
    expect(onKey).not.toHaveBeenCalled();
  });

  it("ignora teclas con el foco en input, textarea, select o contenteditable", () => {
    const { onKey } = setup(container);
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    editable.tabIndex = 0;
    document.body.append(input, textarea, select, editable);
    for (const el of [input, textarea, select, editable]) {
      el.focus();
      press("5");
    }
    expect(onKey).not.toHaveBeenCalled();
  });

  it("ignora el auto-repeat cuando allowRepeat es false, pero no por defecto", () => {
    const pin = setup(container, { allowRepeat: false });
    press("1", { repeat: true });
    expect(pin.onKey).not.toHaveBeenCalled();
    pin.unmount();

    const amount = setup(container);
    press("Backspace", { repeat: true });
    expect(amount.onKey).toHaveBeenCalledWith("backspace");
  });

  it("Enter llama a onSubmit solo si existe, y no repite", () => {
    const onSubmit = vi.fn();
    const { unmount } = setup(container, { onSubmit });
    const first = press("Enter");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(first.defaultPrevented).toBe(true);
    press("Enter", { repeat: true });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    unmount();

    const disabled = setup(container, { onSubmit: undefined });
    const ev = press("Enter");
    expect(ev.defaultPrevented).toBe(false);
    expect(disabled.onKey).not.toHaveBeenCalled();
  });

  it("Enter respeta un botón enfocado fuera del keypad", () => {
    const onSubmit = vi.fn();
    setup(container, { onSubmit });
    const other = document.createElement("button");
    document.body.appendChild(other);
    other.focus();
    press("Enter");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("no escucha si el keypad está oculto", () => {
    const { onKey } = setup(makeContainer(false));
    press("3");
    expect(onKey).not.toHaveBeenCalled();
  });

  it("se apaga si el keypad quedó dentro de un diálogo que ya no es la capa de arriba", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    const covered = makeContainer();
    dialog.appendChild(covered);
    document.body.appendChild(dialog);
    const { onKey } = setup(covered);
    press("3");
    expect(onKey).not.toHaveBeenCalled();
  });

  it("con dos keypads visibles escucha solo el último montado", () => {
    const first = setup(container);
    const second = setup(makeContainer());
    press("9");
    expect(first.onKey).not.toHaveBeenCalled();
    expect(second.onKey).toHaveBeenCalledWith("9");
  });

  it("devuelve la tecla presionada ~100 ms", () => {
    vi.useFakeTimers();
    const { result } = setup(container);
    press("4");
    expect(result.current).toBe("4");
    act(() => {
      vi.advanceTimersByTime(110);
    });
    expect(result.current).toBeNull();
  });

  it("deja de escuchar al desmontar", () => {
    const { onKey, unmount } = setup(container);
    unmount();
    press("1");
    expect(onKey).not.toHaveBeenCalled();
  });
});
