// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OverviewContent from "../OverviewContent";

/** #050 — eliminar un portfolio vacío ofrece Deshacer que lo restaura. */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
// El botón de editar vive en el header del shell: se captura y se renderiza a mano.
let headerRight: ReactNode = null;
vi.mock("@/design-system", async (importActual) => ({
  ...(await importActual<typeof import("@/design-system")>()),
  usePageHeader: (config: { right?: ReactNode }) => { headerRight = config.right ?? null; },
}));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1", baseCurrency: "UYU" } }) }));
vi.mock("@/hooks/use-current-user", () => ({ useEffectiveUserId: () => "u-1" }));
const invalidate = vi.fn();
vi.mock("@/hooks/use-investments", () => ({
  usePortfolios: () => ({ data: [{ id: "pf1", householdId: "hh-1", name: "Largo plazo", baseCurrency: "USD", brokerAccountId: null }] }),
  useAssetClasses: () => ({ data: [] }),
  useInstruments: () => ({ data: [] }),
  useInvalidatePortfolios: () => invalidate,
  useTrades: () => ({ data: [] }),
  useTradeLotAllocations: () => ({ data: [] }),
  useLatestPrices: () => ({ data: undefined }),
  usePreviousClose: () => ({ data: undefined }),
}));
vi.mock("@/hooks/use-cached-latest-prices", () => ({ useCachedLatestPrices: () => new Map() }));
vi.mock("@/hooks/use-is-desktop", () => ({ SPLIT_BREAKPOINT: 1024, useIsDesktop: () => false }));
vi.mock("@/hooks/use-asset-class-label", () => ({ useAssetClassLabel: () => () => "" }));

// Cadena de imports de repos (fx, precios) que instancian Supabase al cargarse: nunca se usa acá.
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const softDelete = vi.fn().mockResolvedValue(undefined);
const restore = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/repos/portfolios-repo", () => ({ portfoliosRepo: { softDelete: (...a: unknown[]) => softDelete(...a), restore: (...a: unknown[]) => restore(...a), rename: vi.fn() } }));
const toast = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toast(...a) }));

const messages = {
  ds: { appHeader: { back: "Volver" } },
  common: { save: "Guardar" },
  investmentsPage: { editPortfolio: "Editar portfolio", portfolioName: "Nombre", deletePortfolio: "Eliminar portfolio", cannotDeletePortfolio: "No se puede", portfolioDeleted: "\"{name}\" eliminado", undo: "Deshacer" },
};

describe("OverviewContent — eliminar portfolio con Deshacer", () => {
  beforeEach(() => { vi.clearAllMocks(); headerRight = null; });
  afterEach(cleanup);

  it("softDelete, toast con Deshacer y Deshacer llama restore", async () => {
    const tree = () => (
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="es" messages={messages} onError={() => undefined} getMessageFallback={({ key }) => key}>
          {headerRight}
          <OverviewContent portfolioId="pf1" />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    let view: ReturnType<typeof render> | undefined;
    await act(async () => { view = render(tree()); });
    // El header se capturó durante el primer render: se vuelve a renderizar con el botón.
    await act(async () => { view?.rerender(tree()); });
    await act(async () => { fireEvent.click(screen.getByLabelText("Editar portfolio")); });
    await act(async () => { fireEvent.click(screen.getByText("Eliminar portfolio")); });
    expect(softDelete).toHaveBeenCalledWith("pf1");
    const [message, options] = toast.mock.calls[0] as [string, { action: { label: string; onClick: () => Promise<void> } }];
    expect(message).toBe("\"Largo plazo\" eliminado");
    expect(options.action.label).toBe("Deshacer");
    await act(async () => { await options.action.onClick(); });
    expect(restore).toHaveBeenCalledWith("pf1");
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
});
