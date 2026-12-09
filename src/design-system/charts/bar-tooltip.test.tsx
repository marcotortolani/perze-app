// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BarChart } from "./BarChart";
import { DivergingBar } from "./DivergingBar";
import { clampTooltipLeft } from "./bar-tooltip";

afterEach(cleanup);

const data = [
  { label: "oct", value: 10, display: "+$ 10", tooltipLabel: "Octubre 2026" },
  { label: "nov", value: -5, display: "−$ 5", tooltipLabel: "Noviembre 2026" },
];

describe("clampTooltipLeft", () => {
  it("deja el centro si entra", () => expect(clampTooltipLeft(200, 80, 400)).toBe(200));
  it("lo acota al borde derecho (última barra)", () => expect(clampTooltipLeft(395, 80, 400)).toBe(360));
  it("lo acota al borde izquierdo", () => expect(clampTooltipLeft(5, 80, 400)).toBe(40));
  it("sin medidas devuelve el centro", () => expect(clampTooltipLeft(123, 0, 0)).toBe(123));
  it("tooltip más ancho que el gráfico: centrado", () => expect(clampTooltipLeft(10, 500, 400)).toBe(200));
});

describe.each([
  ["DivergingBar", (tooltip: boolean) => <DivergingBar data={data} tooltip={tooltip} />],
  ["BarChart", (tooltip: boolean) => <BarChart data={data} tooltip={tooltip} />],
])("%s tooltip", (_name, ui) => {
  it("sin opt-in no agrega barras focusables ni tooltip", () => {
    render(ui(false));
    expect(screen.queryAllByRole("img", { name: /Octubre/ })).toHaveLength(0);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("cada barra es focusable con aria-label y el foco abre el tooltip", () => {
    render(ui(true));
    const bar = screen.getByRole("img", { name: "Octubre 2026: +$ 10" });
    expect(bar.getAttribute("tabindex")).toBe("0");
    fireEvent.focus(bar);
    expect(screen.getByRole("status").textContent).toBe("Octubre 2026 · +$ 10");
  });

  it("hover con mouse abre y al salir cierra", () => {
    render(ui(true));
    const bar = screen.getByRole("img", { name: "Noviembre 2026: −$ 5" });
    fireEvent.pointerEnter(bar, { pointerType: "mouse" });
    expect(screen.getByRole("status").textContent).toBe("Noviembre 2026 · −$ 5");
    fireEvent.pointerLeave(bar, { pointerType: "mouse" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("tap abre y un segundo tap sobre la misma barra cierra", () => {
    render(ui(true));
    const bar = screen.getByRole("img", { name: "Octubre 2026: +$ 10" });
    fireEvent.pointerDown(bar, { pointerType: "touch" });
    expect(screen.getByRole("status")).toBeTruthy();
    fireEvent.pointerDown(bar, { pointerType: "touch" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("Escape cierra", () => {
    render(ui(true));
    fireEvent.focus(screen.getByRole("img", { name: "Octubre 2026: +$ 10" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("tap afuera del gráfico cierra", () => {
    render(ui(true));
    fireEvent.pointerDown(screen.getByRole("img", { name: "Octubre 2026: +$ 10" }), { pointerType: "touch" });
    fireEvent.pointerDown(document.body, { pointerType: "touch" });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
