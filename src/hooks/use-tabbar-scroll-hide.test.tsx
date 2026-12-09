// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTabBarScrollHide } from "./use-tabbar-scroll-hide";

const LOCK = 320;

interface Fixture {
  root: HTMLDivElement;
  main: HTMLElement;
  scroller: HTMLDivElement;
}

/** Columna > main > scroller con medidas fijas: happy-dom no hace layout. */
function mount(): Fixture {
  const root = document.createElement("div");
  const main = document.createElement("main");
  const scroller = document.createElement("div");
  main.appendChild(scroller);
  root.appendChild(main);
  document.body.appendChild(root);
  defineMetrics(scroller);
  return { root, main, scroller };
}

function defineMetrics(el: HTMLElement, scrollHeight = 5000) {
  Object.defineProperty(el, "clientHeight", { value: 600, configurable: true });
  Object.defineProperty(el, "scrollHeight", { value: scrollHeight, configurable: true });
  let top = 0;
  Object.defineProperty(el, "scrollTop", {
    get: () => top,
    set: (v: number) => {
      top = v;
    },
    configurable: true,
  });
}

function scrollTo(el: HTMLElement, top: number) {
  el.scrollTop = top;
  el.dispatchEvent(new Event("scroll")); // no burbuja, igual que en el navegador
}

let frameCallbacks: FrameRequestCallback[] = [];
function runFrame() {
  const cbs = frameCallbacks;
  frameCallbacks = [];
  act(() => cbs.forEach((cb) => cb(0)));
}

let nowMs = 0;

beforeEach(() => {
  frameCallbacks = [];
  nowMs = 10_000;
  vi.spyOn(performance, "now").mockImplementation(() => nowMs);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frameCallbacks.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function render(fx: Fixture, opts: Partial<Parameters<typeof useTabBarScrollHide>[1]> = {}) {
  return renderHook(() =>
    useTabBarScrollHide({ current: fx.root }, {
      enabled: true,
      lockMs: LOCK,
      resetKey: "/transactions",
      measureTabBar: () => 64,
      ...opts,
    }),
  );
}

describe("useTabBarScrollHide", () => {
  it("oculta al bajar y muestra al subir", () => {
    const fx = mount();
    const { result } = render(fx);
    scrollTo(fx.scroller, 500);
    runFrame();
    scrollTo(fx.scroller, 520);
    runFrame();
    expect(result.current.hidden).toBe(true);

    nowMs += LOCK + 1;
    scrollTo(fx.scroller, 520);
    runFrame();
    scrollTo(fx.scroller, 505);
    runFrame();
    expect(result.current.hidden).toBe(false);
  });

  it("salto único hasta arriba de todo dentro del bloqueo deja la barra visible", () => {
    const fx = mount();
    const { result } = render(fx);
    scrollTo(fx.scroller, 500);
    runFrame();
    scrollTo(fx.scroller, 520);
    runFrame();
    expect(result.current.hidden).toBe(true);
    nowMs += 50; // dentro del bloqueo de 320 ms
    scrollTo(fx.scroller, 0);
    runFrame();
    expect(result.current.hidden).toBe(false);
  });

  it("con el alto de tab bar + header (#115) no oculta cerca del final", () => {
    const fx = mount();
    const { result } = render(fx, { measureTabBar: () => 132 });
    // máx = 4400; a 130 px del final (< 132 + 12) no se oculta.
    scrollTo(fx.scroller, 4250);
    runFrame();
    scrollTo(fx.scroller, 4270);
    runFrame();
    expect(result.current.hidden).toBe(false);
  });

  it("un solo estado para ambas barras: reveal() muestra todo", () => {
    const fx = mount();
    const { result } = render(fx);
    scrollTo(fx.scroller, 500);
    runFrame();
    scrollTo(fx.scroller, 520);
    runFrame();
    expect(result.current.hidden).toBe(true);
    act(() => result.current.reveal());
    expect(result.current.hidden).toBe(false);
  });

  it("varios eventos en el mismo frame: una sola lectura y un solo render", () => {
    const fx = mount();
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useTabBarScrollHide({ current: fx.root }, {
        enabled: true,
        lockMs: LOCK,
        resetKey: "/",
        measureTabBar: () => 64,
      });
    });
    scrollTo(fx.scroller, 500);
    runFrame();
    const before = renders;
    const reads = vi.fn(() => 520);
    Object.defineProperty(fx.scroller, "scrollTop", { get: reads, configurable: true });
    for (let i = 0; i < 10; i++) fx.scroller.dispatchEvent(new Event("scroll"));
    expect(frameCallbacks).toHaveLength(1);
    runFrame();
    expect(reads).toHaveBeenCalledTimes(1);
    expect(renders - before).toBe(1);
    expect(result.current.hidden).toBe(true);
  });

  it("ignora scrolls fuera de <main> y dentro de un diálogo", () => {
    const fx = mount();
    const { result } = render(fx);
    const outside = document.createElement("div");
    fx.root.appendChild(outside);
    defineMetrics(outside);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const inner = document.createElement("div");
    dialog.appendChild(inner);
    fx.main.appendChild(dialog);
    defineMetrics(inner);

    for (const el of [outside, inner]) {
      scrollTo(el, 500);
      runFrame();
      scrollTo(el, 540);
      runFrame();
    }
    expect(frameCallbacks).toHaveLength(0);
    expect(result.current.hidden).toBe(false);
  });

  it("con un input enfocado queda congelado", () => {
    const fx = mount();
    const input = document.createElement("input");
    fx.main.appendChild(input);
    const { result } = render(fx);
    scrollTo(fx.scroller, 500);
    runFrame();
    input.focus();
    scrollTo(fx.scroller, 540);
    runFrame();
    expect(result.current.hidden).toBe(false);
    input.blur();
    scrollTo(fx.scroller, 560);
    runFrame();
    scrollTo(fx.scroller, 580);
    runFrame();
    expect(result.current.hidden).toBe(true);
  });

  it("enabled: false no escucha y nunca oculta", () => {
    const fx = mount();
    const add = vi.spyOn(fx.root, "addEventListener");
    const { result } = render(fx, { enabled: false });
    expect(add).not.toHaveBeenCalledWith("scroll", expect.anything(), expect.anything());
    scrollTo(fx.scroller, 500);
    scrollTo(fx.scroller, 540);
    expect(frameCallbacks).toHaveLength(0);
    expect(result.current.hidden).toBe(false);
  });

  it("reveal() muestra la barra", () => {
    const fx = mount();
    const { result } = render(fx);
    scrollTo(fx.scroller, 500);
    runFrame();
    scrollTo(fx.scroller, 520);
    runFrame();
    expect(result.current.hidden).toBe(true);
    act(() => result.current.reveal());
    expect(result.current.hidden).toBe(false);
  });

  it("al cambiar resetKey (ruta) vuelve a visible", () => {
    const fx = mount();
    let key = "/transactions";
    const { result, rerender } = renderHook(() =>
      useTabBarScrollHide({ current: fx.root }, {
        enabled: true,
        lockMs: LOCK,
        resetKey: key,
        measureTabBar: () => 64,
      }),
    );
    scrollTo(fx.scroller, 500);
    runFrame();
    scrollTo(fx.scroller, 520);
    runFrame();
    expect(result.current.hidden).toBe(true);
    key = "/accounts";
    rerender();
    expect(result.current.hidden).toBe(false);
  });

  it("saca el listener al desmontar", () => {
    const fx = mount();
    const remove = vi.spyOn(fx.root, "removeEventListener");
    const { unmount } = render(fx);
    unmount();
    expect(remove).toHaveBeenCalledWith("scroll", expect.anything(), expect.anything());
  });
});
