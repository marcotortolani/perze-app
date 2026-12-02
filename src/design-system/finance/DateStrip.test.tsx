// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateStrip } from "./DateStrip";

afterEach(cleanup);

function renderStrip(value: string) {
  return render(
    <NextIntlClientProvider locale="es" messages={{}}>
      <DateStrip days={["2026-12-01", "2026-12-02", { date: "2027-01-02", label: "2 ene" }]} value={value} />
    </NextIntlClientProvider>
  );
}

describe("DateStrip", () => {
  it("lleva a la vista el día seleccionado (p. ej. una fecha sumada al final desde el calendario)", () => {
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy;
    const { rerender } = renderStrip("2026-12-02");
    rerender(
      <NextIntlClientProvider locale="es" messages={{}}>
        <DateStrip days={["2026-12-01", "2026-12-02", { date: "2027-01-02", label: "2 ene" }]} value="2027-01-02" />
      </NextIntlClientProvider>
    );
    const target = spy.mock.contexts.at(-1) as HTMLElement;
    expect(target.dataset.date).toBe("2027-01-02");
    expect(spy).toHaveBeenLastCalledWith({ inline: "nearest", block: "nearest" });
  });
});
