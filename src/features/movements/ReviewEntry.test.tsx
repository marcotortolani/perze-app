// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import es from "../../../messages/es.json";
import { ReviewEntry } from "./ReviewEntry";

const push = vi.fn();
let drafts: unknown[] | undefined = [];

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "h1" } }) }));
vi.mock("@/hooks/use-draft-transactions", () => ({ useDraftTransactions: () => ({ data: drafts }) }));

afterEach(() => {
  cleanup();
  push.mockClear();
});

function renderEntry() {
  return render(
    <NextIntlClientProvider locale="es" messages={es}>
      <ReviewEntry />
    </NextIntlClientProvider>
  );
}

describe("ReviewEntry", () => {
  it("con borradores muestra el conteo y lleva a la bandeja", () => {
    drafts = [{ id: "a" }, { id: "b" }];
    renderEntry();
    fireEvent.click(screen.getByRole("button", { name: /2 por revisar/ }));
    expect(push).toHaveBeenCalledWith("/transactions/review");
  });

  it("sin borradores no dibuja nada", () => {
    drafts = [];
    const { container } = renderEntry();
    expect(container.innerHTML).toBe("");
  });

  it("mientras carga (sin data) no dibuja nada", () => {
    drafts = undefined;
    const { container } = renderEntry();
    expect(container.innerHTML).toBe("");
  });
});
