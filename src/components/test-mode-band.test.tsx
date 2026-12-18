// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/hooks/use-current-user", () => ({ useCurrentUserEmail: () => null }));
vi.mock("@/design-system", () => ({
  ListRow: () => null,
  Sheet: () => null,
}));

async function loadBand(perzeEnv: string | undefined) {
  vi.resetModules();
  vi.doMock("@/env", () => ({ env: { NEXT_PUBLIC_PERZE_ENV: perzeEnv, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" } }));
  return (await import("./test-mode-band")).TestModeBand;
}

afterEach(() => {
  cleanup();
  vi.doUnmock("@/env");
});

describe("TestModeBand — detalle de cinta de peligro (#096)", () => {
  it("en TEST renderiza la franja superior y el filo inferior decorativo (no interactivo)", async () => {
    const TestModeBand = await loadBand("dev");
    render(<TestModeBand />);
    expect(screen.getByRole("button", { name: "bandAria" })).toBeInTheDocument();
    const edge = screen.getByTestId("test-mode-edge");
    expect(edge).toHaveAttribute("aria-hidden", "true");
    expect(edge.className).toContain("pointer-events-none");
    expect(edge.style.background).toContain("var(--env-dev)");
  });

  it("fuera de TEST no renderiza nada", async () => {
    for (const value of [undefined, "prod"]) {
      const TestModeBand = await loadBand(value);
      const { container } = render(<TestModeBand />);
      expect(container).toBeEmptyDOMElement();
      cleanup();
    }
  });
});
