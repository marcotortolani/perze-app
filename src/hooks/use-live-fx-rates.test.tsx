// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateFromInteger } from "@/lib/fx/rate";
import { todayIso } from "@/lib/repos/ids";
import { fxPairKey } from "@/lib/analytics/goal-progress";
import { useLiveFxRates } from "./use-live-fx-rates";

const resolve = vi.fn();
vi.mock("@/lib/repos/fx-repo", () => ({ fxRepo: { resolve: (...args: unknown[]) => resolve(...args) } }));

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return Wrapper;
}

describe("useLiveFxRates", () => {
  beforeEach(() => {
    resolve.mockReset();
    resolve.mockResolvedValue({ rate: rateFromInteger(40) });
  });

  it("una sola consulta por par distinto: 3 metas en USD y 1 en EUR hacen 2 (CA5)", async () => {
    const pairs = [
      { from: "USD", to: "UYU" },
      { from: "USD", to: "UYU" },
      { from: "USD", to: "UYU" },
      { from: "EUR", to: "UYU" },
    ];
    const { result } = renderHook(() => useLiveFxRates("hh-1", pairs), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(result.current.rates.get(fxPairKey("USD", "UYU"))).toBe(rateFromInteger(40));
    expect(result.current.rates.has(fxPairKey("EUR", "UYU"))).toBe(true);
  });

  it("cada llamada pide la cotización de hoy en vivo", async () => {
    const { result } = renderHook(() => useLiveFxRates("hh-1", [{ from: "USD", to: "UYU" }]), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(resolve).toHaveBeenCalledWith(expect.objectContaining({ householdId: "hh-1", base: "USD", quote: "UYU", date: todayIso(), liveRecalc: true }));
  });

  it("un par con from === to no consulta", async () => {
    const { result } = renderHook(() => useLiveFxRates("hh-1", [{ from: "UYU", to: "UYU" }]), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(resolve).not.toHaveBeenCalled();
    expect(result.current.rates.size).toBe(0);
  });

  it("rate null se propaga como null, no como undefined ni 1", async () => {
    resolve.mockResolvedValue({ rate: null });
    const { result } = renderHook(() => useLiveFxRates("hh-1", [{ from: "USD", to: "UYU" }]), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.rates.get(fxPairKey("USD", "UYU"))).toBeNull();
  });
});
