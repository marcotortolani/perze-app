// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRow, GoalRow } from "@/lib/db/schema";
import GoalDetailPage from "../page";

/** #050 — "Eliminar meta" archiva y el toast ofrece Deshacer (`CLAUDE.md`: reversible, no confirmable). */

const back = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back }) }));
vi.mock("@/design-system", async (importActual) => ({ ...(await importActual<typeof import("@/design-system")>()), usePageHeader: () => undefined }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: { id: "hh-1", baseCurrency: "UYU" } }) }));
const goal = { id: "g1", name: "Viaje", targetAmount: 10_000_000n, currencyCode: "UYU", accountId: "a1" } as GoalRow;
const account = { id: "a1", currencyCode: "UYU", currentBalance: 200_000n } as AccountRow;
const invalidate = vi.fn();
vi.mock("@/hooks/use-goals", () => ({ useGoals: () => ({ data: [goal] }), useInvalidateGoals: () => invalidate }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({ data: [account] }) }));
vi.mock("@/hooks/use-transactions", () => ({ useTransactions: () => ({ data: [] }) }));
vi.mock("@/hooks/use-live-fx-rates", () => ({ useLiveFxRates: () => ({ rates: new Map(), isPending: false }) }));

const archive = vi.fn().mockResolvedValue(undefined);
const unarchive = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/repos/goals-repo", () => ({ goalsRepo: { archive: (...a: unknown[]) => archive(...a), unarchive: (...a: unknown[]) => unarchive(...a) } }));

const toast = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toast(...a) }));

const messages = { ds: { appHeader: { back: "Volver" } }, goalsPage: { delete: "Eliminar meta", deleted: "Meta eliminada", undo: "Deshacer", of: "de", remainingToTarget: "Falta", realPace: "Ritmo", estimatedArrival: "Llegada", arrivalUnknown: "-", noAccountLinked: "-", reached: "ok" } };

describe("GoalDetailPage — eliminar meta con Deshacer", () => {
  beforeEach(() => { archive.mockClear(); unarchive.mockClear(); toast.mockClear(); invalidate.mockClear(); });
  afterEach(cleanup);

  it("archiva y el toast trae Deshacer (5-8 s) que llama unarchive", async () => {
    const client = new QueryClient();
    await act(async () => {
      render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="es" messages={messages}>
            <GoalDetailPage params={Promise.resolve({ id: "g1" })} />
          </NextIntlClientProvider>
        </QueryClientProvider>
      );
    });
    await act(async () => { fireEvent.click(screen.getByText("Eliminar meta")); });
    expect(archive).toHaveBeenCalledWith("g1");
    const [message, options] = toast.mock.calls[0] as [string, { duration: number; action: { label: string; onClick: () => Promise<void> } }];
    expect(message).toBe("Meta eliminada");
    expect(options.duration).toBeGreaterThanOrEqual(5000);
    expect(options.duration).toBeLessThanOrEqual(8000);
    expect(options.action.label).toBe("Deshacer");
    await act(async () => { await options.action.onClick(); });
    expect(unarchive).toHaveBeenCalledWith("g1");
    // Una al archivar y otra al deshacer.
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
});
