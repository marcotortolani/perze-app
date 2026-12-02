// @vitest-environment happy-dom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useCurrentHousehold: vi.fn(),
  useInstruments: vi.fn(),
  refreshFromProvider: vi.fn(),
}));
vi.mock("./use-current-household", () => ({ useCurrentHousehold: mocks.useCurrentHousehold }));
vi.mock("./use-investments", () => ({ useInstruments: mocks.useInstruments }));
vi.mock("@/lib/repos/price-snapshots-repo", () => ({ priceSnapshotsRepo: { refreshFromProvider: mocks.refreshFromProvider } }));

import { useBackgroundPriceSync } from "./use-background-price-sync";
import { BACKGROUND_REFRESH_MS } from "@/lib/prices/refresh-cadence";

function setHousehold(enabledModules: string[]) {
  mocks.useCurrentHousehold.mockReturnValue({ data: { id: "hh-1", enabledModules } });
}

describe("useBackgroundPriceSync (PERF-06)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.useInstruments.mockReturnValue({ data: [{ id: "i-1", priceProvider: "yahoo" }] });
    mocks.refreshFromProvider.mockResolvedValue(null);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("con inversiones apagado no pide instrumentos ni sincroniza precios", () => {
    setHousehold(["budgets"]);
    renderHook(() => useBackgroundPriceSync());
    vi.advanceTimersByTime(BACKGROUND_REFRESH_MS * 2);
    expect(mocks.useInstruments).toHaveBeenCalledWith(undefined);
    expect(mocks.useInstruments).not.toHaveBeenCalledWith("hh-1");
    expect(mocks.refreshFromProvider).not.toHaveBeenCalled();
  });

  it("con inversiones encendido pide instrumentos y sincroniza", () => {
    setHousehold(["investments"]);
    renderHook(() => useBackgroundPriceSync());
    vi.advanceTimersByTime(BACKGROUND_REFRESH_MS);
    expect(mocks.useInstruments).toHaveBeenCalledWith("hh-1");
    expect(mocks.refreshFromProvider).toHaveBeenCalledWith("i-1");
  });
});
