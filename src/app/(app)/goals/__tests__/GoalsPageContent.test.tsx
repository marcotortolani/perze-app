// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rateFromInteger } from "@/lib/fx/rate";
import type { AccountRow, GoalRow } from "@/lib/db/schema";
import GoalsPageContent from "../GoalsPageContent";

/**
 * TEC-10 / UX-04 — una meta en UYU respaldada por una cuenta en USD tiene que
 * mostrar el saldo convertido, no el número crudo de la cuenta.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock("@/design-system", async (importActual) => ({ ...(await importActual<typeof import("@/design-system")>()), usePageHeader: () => undefined }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1", baseCurrency: "UYU" } }) }));

const goal = { id: "g1", name: "Viaje", targetAmount: 10_000_000n, currencyCode: "UYU", accountId: "a1" } as GoalRow;
const account = { id: "a1", currencyCode: "USD", currentBalance: 200_000n } as AccountRow;
vi.mock("@/hooks/use-goals", () => ({ useGoals: () => ({ data: [goal], isError: false }) }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({ data: [account], isError: false }) }));

const resolve = vi.fn();
vi.mock("@/lib/repos/fx-repo", () => ({ fxRepo: { resolve: (...args: unknown[]) => resolve(...args) } }));

const messages = {
  morePage: { goals: "Metas" },
  ds: { appHeader: { back: "Volver" } },
  goalsPage: {
    loadError: "error",
    newGoal: "Nueva meta",
    ofTarget: "{percent}% del objetivo",
    needsFx: "Sin cotización {from} → {to}",
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="es" messages={messages}>
        <GoalsPageContent />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe("GoalsPageContent — meta en otra moneda", () => {
  beforeEach(() => resolve.mockReset());
  afterEach(cleanup);

  it("con cotización muestra el progreso convertido (80%)", async () => {
    resolve.mockResolvedValue({ rate: rateFromInteger(40) });
    renderPage();
    expect(await screen.findByText("80% del objetivo")).toBeTruthy();
  });

  it("sin cotización no muestra porcentaje: muestra el badge y el saldo nativo", async () => {
    resolve.mockResolvedValue({ rate: null });
    renderPage();
    expect(await screen.findByText("Sin cotización USD → UYU")).toBeTruthy();
    expect(screen.queryByText(/% del objetivo/)).toBeNull();
    expect(screen.getByText(/USD/)).toBeTruthy();
  });
});
