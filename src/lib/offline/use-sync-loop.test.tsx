// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSyncActivityStore } from "@/stores/sync-activity-store";

const mocks = vi.hoisted(() => ({
  pull: vi.fn(),
  demo: vi.fn(() => false),
  refreshDemo: vi.fn(async () => {}),
}));

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({ meta: { get: async () => ({ value: "hh-1" }) } }) }));
vi.mock("./outbox", () => ({ outbox: { count: async () => 0 } }));
vi.mock("./sync-worker", () => ({ drainOutbox: vi.fn() }));
vi.mock("./pull", () => ({ pullFromRemote: mocks.pull }));
vi.mock("./invalidate-after-pull", () => ({ invalidateAfterPull: vi.fn(), invalidateAfterFailedPull: vi.fn() }));
vi.mock("@/lib/repos/purge-household-repo", () => ({ retryPendingPurgeFinish: async () => {} }));
vi.mock("@/features/cards/pending-card-links", () => ({ processPendingCardLinks: async () => {} }));
vi.mock("@/features/debts/pending-debt-links", () => ({ processPendingDebtLinks: async () => {} }));
vi.mock("@/lib/demo/demo-session", () => ({
  clearDemoOutboxLeftovers: async () => {},
  hasDemoCookieWithoutSession: () => mocks.demo(),
  isLocalDemoData: () => mocks.demo(),
  refreshDemoDbFlag: mocks.refreshDemo,
}));

import { useSyncLoop } from "./use-sync-loop";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const pulls = () => useSyncActivityStore.getState().pulls;

describe("useSyncLoop -> pulls", () => {
  afterEach(cleanup);

  beforeEach(() => {
    mocks.pull.mockReset();
    mocks.refreshDemo.mockClear();
    mocks.demo.mockReturnValue(false);
    useSyncActivityStore.setState({ pulls: 0, pulledHouseholdId: null });
  });

  it("un pull exitoso marca el hogar como sincronizado", async () => {
    mocks.pull.mockResolvedValue({});
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(useSyncActivityStore.getState().pulledHouseholdId).toBe("hh-1"));
  });

  it("un pull que falla no marca el hogar", async () => {
    mocks.pull.mockRejectedValue(new Error("network"));
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(mocks.pull).toHaveBeenCalled());
    await waitFor(() => expect(pulls()).toBe(0));
    expect(useSyncActivityStore.getState().pulledHouseholdId).toBeNull();
  });

  it("hay pull en curso mientras corre y vuelve a 0 al terminar", async () => {
    let resolve!: (v: unknown) => void;
    mocks.pull.mockReturnValue(new Promise((r) => (resolve = r)));
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(pulls()).toBe(1));
    resolve({});
    await waitFor(() => expect(pulls()).toBe(0));
  });

  it("vuelve a 0 aunque el pull falle", async () => {
    mocks.pull.mockRejectedValue(new Error("network"));
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(mocks.pull).toHaveBeenCalled());
    await waitFor(() => expect(pulls()).toBe(0));
  });

  it("dos pulls solapados: cada uno resta solo lo suyo", async () => {
    const resolvers: Array<(v: unknown) => void> = [];
    mocks.pull.mockImplementation(() => new Promise((r) => resolvers.push(r)));
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(pulls()).toBe(1));
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(pulls()).toBe(2));
    resolvers[0]!({});
    await waitFor(() => expect(pulls()).toBe(1));
    resolvers[1]!({});
    await waitFor(() => expect(pulls()).toBe(0));
  });

  it("unmount a mitad de pull: libera lo suyo sin tocar el pull de otro loop", async () => {
    const resolvers: Array<(v: unknown) => void> = [];
    mocks.pull.mockImplementation(() => new Promise((r) => resolvers.push(r)));
    const first = renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(pulls()).toBe(1));
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(pulls()).toBe(2));
    first.unmount();
    expect(pulls()).toBe(1);
    // el pull viejo termina después: no debe restar de nuevo
    resolvers[0]!({});
    await new Promise((r) => setTimeout(r, 20));
    expect(pulls()).toBe(1);
  });

  it("en demo no hace pull ni suma", async () => {
    mocks.demo.mockReturnValue(true);
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(mocks.refreshDemo).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.pull).not.toHaveBeenCalled();
    expect(pulls()).toBe(0);
    // demo: los datos locales son la verdad, el hogar queda listo sin pull
    expect(useSyncActivityStore.getState().pulledHouseholdId).toBe("hh-1");
  });
});
