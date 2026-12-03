// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountRow } from "@/lib/db/schema";
import { useNetWorth } from "./use-net-worth";

const computeInvestmentsValue = vi.fn();
vi.mock("@/lib/investments/net-worth-value", () => ({
  computeInvestmentsValue: (...args: unknown[]) => computeInvestmentsValue(...args),
}));
// Las cuentas de estos tests están en moneda base: no se resuelve ninguna cotización.
vi.mock("@/lib/repos/fx-repo", () => ({ fxRepo: { resolve: vi.fn() } }));

function account(id: string, currentBalance: bigint): AccountRow {
  return { id, currencyCode: "UYU", currentBalance, includeInNetWorth: true, kind: "checking" } as AccountRow;
}

// Cliente estable por render del hook: crearlo dentro del wrapper lo recrearía en cada re-render.
function makeWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("useNetWorth — degradación cuando una fuente opcional falla", () => {
  beforeEach(() => {
    // Con llaves: devolver el mock desde el hook lo haría pasar por función de limpieza y la ejecutaría.
    computeInvestmentsValue.mockReset();
  });

  it("si portfolios falla, el patrimonio es el de las cuentas y marca inversiones como no disponible (REC-02)", async () => {
    computeInvestmentsValue.mockRejectedValue(new Error("portfolios 401"));
    const { result } = renderHook(() => useNetWorth("hh", "UYU", [account("a", 10_000n), account("b", 5_000n)], true), { wrapper: makeWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.netWorth.amount).toBe(15_000n);
    expect(result.current.data?.unavailableSources).toEqual(["investments"]);
  });

  it("si inversiones carga, las suma y no marca fuentes faltantes", async () => {
    computeInvestmentsValue.mockResolvedValue({ value: 2_000n, excludedCount: 0 });
    const { result } = renderHook(() => useNetWorth("hh", "UYU", [account("a", 10_000n)], true), { wrapper: makeWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.netWorth.amount).toBe(12_000n);
    expect(result.current.data?.unavailableSources).toEqual([]);
  });

  it("mientras carga, no hay data (los consumidores muestran skeleton, no un 0)", () => {
    computeInvestmentsValue.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useNetWorth("hh", "UYU", [account("a", 10_000n)], true), { wrapper: makeWrapper() });
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
  });

  it("un resultado degradado queda stale: al volver a montar se vuelve a pedir y se recupera", async () => {
    computeInvestmentsValue.mockImplementation(async () => {
      throw new Error("portfolios 401");
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const accounts = [account("a", 10_000n)];

    const first = renderHook(() => useNetWorth("hh", "UYU", accounts, true), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data?.unavailableSources).toEqual(["investments"]);
    first.unmount();

    computeInvestmentsValue.mockResolvedValue({ value: 2_000n, excludedCount: 0 });
    const second = renderHook(() => useNetWorth("hh", "UYU", accounts, true), { wrapper });
    await waitFor(() => expect(second.result.current.data?.unavailableSources).toEqual([]));
    expect(second.result.current.data?.netWorth.amount).toBe(12_000n);
  });
});
