// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import es from "../../../../messages/es.json";
import { money } from "@/lib/money/money";
import { TransactionsSummaryStrip } from "./TransactionsSummaryStrip";

afterEach(cleanup);

function renderStrip(excludedCount?: number) {
  return render(
    <NextIntlClientProvider locale="es" messages={es}>
      <TransactionsSummaryStrip income={money(0n, "UYU")} expense={money(0n, "UYU")} balance={money(0n, "UYU")} {...(excludedCount === undefined ? {} : { excludedCount })} />
    </NextIntlClientProvider>
  );
}

describe("TransactionsSummaryStrip", () => {
  it("con excluidos muestra el aviso con el conteo", () => {
    renderStrip(2);
    expect(screen.getByText("2 sin cotización, fuera del total")).toBeTruthy();
  });

  it("sin excluidos no muestra el aviso", () => {
    renderStrip(0);
    expect(screen.queryByText(/fuera del total/)).toBeNull();
  });
});
