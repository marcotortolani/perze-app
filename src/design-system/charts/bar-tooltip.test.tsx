// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BarChart } from "./BarChart";
import { DivergingBar } from "./DivergingBar";
import { clampTooltipLeft, placeTooltip } from "./bar-tooltip";

afterEach(cleanup);

const tipBox = () => document.querySelector<HTMLElement>("[data-bar-tooltip]");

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

describe("placeTooltip (px CSS reales, escala del viewBox != 1)", () => {
  // 375 px de ancho: 343 de gráfico sobre un viewBox de 320 → escala ~1,07; con padding menor, 0,9.
  const scale = 0.9;
  const base = { barWidth: 22 * scale, tipWidth: 120, tipHeight: 28, containerWidth: 320 * scale };

  it("arriba entra: 48 px reales entre el borde inferior de la caja y el tope", () => {
    const barTop = 100 * scale;
    const r = placeTooltip({ ...base, tipHeight: 36, barCenter: 150, barTop });
    expect(barTop - (r.top + 36)).toBe(48);
  });

  it("arriba no entra con 48 px + alto de caja: al costado", () => {
    // barTop 80: 80 - (48 + 36) < 0 aunque 80 - 48 >= 0.
    const r = placeTooltip({ ...base, tipHeight: 36, barCenter: 280, barTop: 80 });
    expect(r.top).toBe(80);
    expect(r.left + 120).toBeLessThanOrEqual(280 - base.barWidth / 2);
  });

  it("barra alta sin lugar arriba: al costado izquierdo, fuera del ancho de la barra", () => {
    const barCenter = 280;
    const r = placeTooltip({ ...base, barCenter, barTop: 20 * scale });
    expect(r.left + 120).toBeLessThanOrEqual(barCenter - base.barWidth / 2);
    expect(r.left).toBeGreaterThanOrEqual(0);
  });

  it("sin lugar a la izquierda: al costado derecho", () => {
    const barCenter = 40;
    const r = placeTooltip({ ...base, barCenter, barTop: 20 * scale });
    expect(r.left).toBeGreaterThanOrEqual(barCenter + base.barWidth / 2);
  });
});

type Datum = { label: string; value: number };
const withData = (build: (tooltip: boolean, d?: Datum[]) => React.ReactElement, d: Datum[]) => build(true, d);

describe.each([
  ["DivergingBar", (tooltip: boolean, d: Datum[] = data) => <DivergingBar data={d} tooltip={tooltip} />],
  ["BarChart", (tooltip: boolean, d: Datum[] = data) => <BarChart data={d} tooltip={tooltip} />],
])("%s tooltip", (_name, ui) => {
  it("sin opt-in no agrega barras focusables ni tooltip", () => {
    render(ui(false));
    expect(screen.queryAllByRole("img", { name: /Octubre/ })).toHaveLength(0);
    expect(tipBox()).toBeNull();
  });

  it("cada barra es focusable con aria-label y el foco abre el tooltip", () => {
    render(ui(true));
    const bar = screen.getByRole("img", { name: "Octubre 2026: +$ 10" });
    expect(bar.getAttribute("tabindex")).toBe("0");
    fireEvent.focus(bar);
    expect(tipBox()!.textContent).toBe("Octubre 2026 · +$ 10");
  });

  it("hover con mouse abre y al salir cierra", () => {
    render(ui(true));
    const bar = screen.getByRole("img", { name: "Noviembre 2026: −$ 5" });
    fireEvent.pointerEnter(bar, { pointerType: "mouse" });
    expect(tipBox()!.textContent).toBe("Noviembre 2026 · −$ 5");
    fireEvent.pointerLeave(bar, { pointerType: "mouse" });
    expect(tipBox()).toBeNull();
  });

  it("tap abre y un segundo tap sobre la misma barra cierra", () => {
    render(ui(true));
    const bar = screen.getByRole("img", { name: "Octubre 2026: +$ 10" });
    fireEvent.pointerDown(bar, { pointerType: "touch" });
    expect(tipBox()!).toBeTruthy();
    fireEvent.pointerDown(bar, { pointerType: "touch" });
    expect(tipBox()).toBeNull();
  });

  it("cambiar los datos cierra el tooltip y la caja es aria-hidden", () => {
    const { rerender } = render(ui(true));
    fireEvent.focus(screen.getByRole("img", { name: "Octubre 2026: +$ 10" }));
    expect(tipBox()!.getAttribute("aria-hidden")).toBe("true");
    rerender(withData(ui, [{ label: "dic", value: 3 }]));
    expect(tipBox()).toBeNull();
  });

  it("Escape cierra", () => {
    render(ui(true));
    fireEvent.focus(screen.getByRole("img", { name: "Octubre 2026: +$ 10" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(tipBox()).toBeNull();
  });

  it("tap afuera del gráfico cierra", () => {
    render(ui(true));
    fireEvent.pointerDown(screen.getByRole("img", { name: "Octubre 2026: +$ 10" }), { pointerType: "touch" });
    fireEvent.pointerDown(document.body, { pointerType: "touch" });
    expect(tipBox()).toBeNull();
  });
});
