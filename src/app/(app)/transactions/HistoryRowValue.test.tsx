// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import es from "../../../../messages/es.json";
import { BALANCE_TONE, HistoryRowValue } from "./HistoryRowValue";
import type { HistoryViewMode } from "@/lib/analytics/history-series";

afterEach(cleanup);

function renderValue(view: HistoryViewMode, value: bigint) {
  return render(
    <NextIntlClientProvider locale="es" messages={es}>
      <HistoryRowValue view={view} value={value} currency="UYU" />
    </NextIntlClientProvider>
  );
}

describe("HistoryRowValue", () => {
  it("balance positivo: color de la barra aqua y signo +", () => {
    const { container } = renderValue("balance", 12_300n);
    expect(container.firstElementChild?.className).toBe(BALANCE_TONE.positive);
    expect(container.textContent).toContain("+");
  });

  it("balance negativo: color de la barra naranja y signo −", () => {
    const { container } = renderValue("balance", -12_300n);
    expect(container.firstElementChild?.className).toBe(BALANCE_TONE.negative);
    expect(container.textContent).toContain("−");
  });

  it("balance cero: neutro, sin clase de tono", () => {
    const { container } = renderValue("balance", 0n);
    expect(container.querySelector("[class*='diverge']")).toBeNull();
  });

  it("egresos: neutro (nunca naranja)", () => {
    const { container } = renderValue("expense", 500n);
    expect(container.querySelector("[class*='diverge']")).toBeNull();
    expect((container.firstElementChild as HTMLElement).style.color).toBe("var(--money-negative)");
  });

  it("ingresos: aqua de polaridad", () => {
    const { container } = renderValue("income", 500n);
    expect((container.firstElementChild as HTMLElement).style.color).toBe("var(--money-positive)");
  });

  it("nunca usa los tokens verde/rojo del home en balance", () => {
    for (const v of [100n, -100n]) {
      const { container, unmount } = renderValue("balance", v);
      expect(container.innerHTML).not.toContain("money-positive");
      expect(container.innerHTML).not.toContain("money-negative-emphasis");
      unmount();
    }
  });
});
