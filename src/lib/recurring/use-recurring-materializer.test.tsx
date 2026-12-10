// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useSyncActivityStore } from "@/stores/sync-activity-store";

const HOUSEHOLD = { id: "hh-1" };

const mocks = vi.hoisted(() => ({
  materialize: vi.fn(async () => [] as unknown[]),
  toast: vi.fn(),
}));

// Dexie mínimo: sin throttle guardado, sin movimientos ni reglas locales.
const emptyQuery = () => ({ equals: () => ({ filter: () => ({ toArray: async () => [] }), toArray: async () => [] }) });
vi.mock("@/lib/db/client", () => ({
  getDb: () => ({
    meta: { get: async () => undefined, put: async () => {} },
    transactions: { where: emptyQuery },
    recurringRules: { where: emptyQuery, get: async () => undefined },
  }),
}));
vi.mock("./materialize", () => ({ materializeDueRecurring: mocks.materialize }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/repos/transactions-repo", () => ({ transactionsRepo: { softDelete: vi.fn() } }));
vi.mock("@/hooks/use-current-household", () => ({ useCurrentHousehold: () => ({ data: HOUSEHOLD }) }));
vi.mock("@/hooks/use-current-user", () => ({ useEffectiveUserId: () => "user-1" }));
vi.mock("@/hooks/use-transactions", () => ({ useInvalidateTransactions: () => () => {} }));

import { useRecurringMaterializer } from "./use-recurring-materializer";

const settle = () => new Promise((r) => setTimeout(r, 20));

describe("useRecurringMaterializer -> espera al pull", () => {
  afterEach(cleanup);

  beforeEach(() => {
    mocks.materialize.mockClear();
    mocks.toast.mockClear();
    useSyncActivityStore.setState({ pulledHouseholdId: null });
  });

  it("no materializa antes del primer pull del hogar y sí después", async () => {
    renderHook(() => useRecurringMaterializer());
    await settle();
    expect(mocks.materialize).not.toHaveBeenCalled();

    act(() => useSyncActivityStore.getState().markPulled(HOUSEHOLD.id));
    await waitFor(() => expect(mocks.materialize).toHaveBeenCalledTimes(1));
    expect(mocks.materialize).toHaveBeenCalledWith(HOUSEHOLD, "user-1", expect.any(String));
  });

  it("un pull de otro hogar no lo destraba", async () => {
    renderHook(() => useRecurringMaterializer());
    act(() => useSyncActivityStore.getState().markPulled("hh-otro"));
    await settle();
    expect(mocks.materialize).not.toHaveBeenCalled();
  });

  it("volver de background antes del pull tampoco materializa", async () => {
    renderHook(() => useRecurringMaterializer());
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(mocks.materialize).not.toHaveBeenCalled();
  });
});
