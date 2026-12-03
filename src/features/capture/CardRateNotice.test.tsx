// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import es from "../../../messages/es.json";
import { CardRateNotice } from "./CardRateNotice";

afterEach(cleanup);

describe("CardRateNotice", () => {
  it("muestra el aviso y 'Usar la habitual' llama al callback", () => {
    const onUseMarketRate = vi.fn();
    render(
      <NextIntlClientProvider locale="es" messages={es}>
        <CardRateNotice onUseMarketRate={onUseMarketRate} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Tasa de tarjeta de este día")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Usar la habitual" }));
    expect(onUseMarketRate).toHaveBeenCalledOnce();
  });
});
