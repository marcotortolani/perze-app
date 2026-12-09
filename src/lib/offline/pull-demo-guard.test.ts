// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { AccountRow, HouseholdRow } from "../db/schema";
import { DEMO_USER_ID } from "../demo-user";
import { invalidateDemoDbFlag, refreshDemoDbFlag } from "../demo/demo-session";
import { hydrateFromRemote } from "./hydrate";
import { pullFromRemote } from "./pull";

vi.mock("@/env", () => ({
  env: { NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijkl.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key" },
}));

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  invalidateDemoDbFlag();
  document.cookie = "perze-demo=1";
  resetDbForTests("perze");
  fetchSpy = vi.fn(async () => new Response("[]", { status: 200 }));
  vi.stubGlobal("fetch", fetchSpy);
  await getDb().households.put({ id: "h1", createdBy: DEMO_USER_ID } as HouseholdRow);
  await getDb().accounts.put({ id: "a1", householdId: "h1" } as AccountRow);
  await refreshDemoDbFlag();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  document.cookie = "perze-demo=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  await getDb().delete();
});

describe("pull / hydrate con datos de demo locales (C02)", () => {
  it("pullFromRemote no poda ninguna fila ni sale a la red", async () => {
    const result = await pullFromRemote("h1");
    expect(result.prunedTotal).toBe(0);
    expect(await getDb().accounts.count()).toBe(1);
    expect(await getDb().households.count()).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("marca sin calcular (pull manual tras recargar): calcula antes de evaluar y no poda", async () => {
    invalidateDemoDbFlag();
    const result = await pullFromRemote("h1");
    expect(result.prunedTotal).toBe(0);
    expect(await getDb().accounts.count()).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("hydrateFromRemote con la marca sin calcular también vuelve sin red", async () => {
    invalidateDemoDbFlag();
    await hydrateFromRemote({ householdId: "h1" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("hydrateFromRemote vuelve sin tocar Dexie ni la red", async () => {
    const result = await hydrateFromRemote({ householdId: "h1" });
    expect(result.households).toBe(0);
    expect(await getDb().households.count()).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
