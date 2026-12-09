// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useSyncActivityStore } from "@/stores/sync-activity-store";

const mocks = vi.hoisted(() => ({
  pull: vi.fn(),
  demo: vi.fn(() => false),
}));

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/db/client", () => ({ getDb: () => ({ meta: { get: async () => ({ value: "hh-1" }) } }) }));
vi.mock("./outbox", () => ({ outbox: { count: async () => 0 } }));
vi.mock("./sync-worker", () => ({ drainOutbox: vi.fn() }));
vi.mock("./pull", () => ({ pullFromRemote: mocks.pull }));
vi.mock("./invalidate-after-pull", () => ({ invalidateAfterPull: vi.fn() }));
vi.mock("@/lib/repos/purge-household-repo", () => ({ retryPendingPurgeFinish: async () => {} }));
vi.mock("@/features/cards/pending-card-links", () => ({ processPendingCardLinks: async () => {} }));
vi.mock("@/features/debts/pending-debt-links", () => ({ processPendingDebtLinks: async () => {} }));
vi.mock("@/lib/demo/demo-session", () => ({
  clearDemoOutboxLeftovers: async () => {},
  hasDemoCookieWithoutSession: () => mocks.demo(),
  isLocalDemoData: () => mocks.demo(),
  refreshDemoDbFlag: async () => {},
}));

import { useSyncLoop } from "./use-sync-loop";

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("useSyncLoop -> pulling", () => {
  beforeEach(() => {
    mocks.pull.mockReset();
    mocks.demo.mockReturnValue(false);
    useSyncActivityStore.setState({ pulling: false });
  });

  it("pulling durante el pull y vuelve a false al terminar", async () => {
    let resolve!: (v: unknown) => void;
    mocks.pull.mockReturnValue(new Promise((r) => (resolve = r)));
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(useSyncActivityStore.getState().pulling).toBe(true));
    resolve({});
    await waitFor(() => expect(useSyncActivityStore.getState().pulling).toBe(false));
  });

  it("vuelve a false aunque el pull falle", async () => {
    mocks.pull.mockRejectedValue(new Error("network"));
    renderHook(() => useSyncLoop(), { wrapper });
    await waitFor(() => expect(mocks.pull).toHaveBeenCalled());
    await waitFor(() => expect(useSyncActivityStore.getState().pulling).toBe(false));
  });

  it("en demo no hace pull ni queda en pulling", async () => {
    mocks.demo.mockReturnValue(true);
    renderHook(() => useSyncLoop(), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(mocks.pull).not.toHaveBeenCalled();
    expect(useSyncActivityStore.getState().pulling).toBe(false);
  });
});
