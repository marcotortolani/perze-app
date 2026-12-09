// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { HouseholdRow } from "../db/schema";
import { DEMO_USER_ID } from "../demo-user";
import { parseRate } from "../fx/rate";
import { currenciesRepo } from "../repos/currencies-repo";
import { fxRepo } from "../repos/fx-repo";
import { clearHousehold } from "../seed/demo-household";
import { invalidateDemoDbFlag, refreshDemoDbFlag } from "./demo-session";
import { readDemoTable } from "./demo-store";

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
  await refreshDemoDbFlag();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  document.cookie = "perze-demo=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  await getDb().delete();
});

describe("fx-repo en demo local", () => {
  it("override y preferencia quedan en local, sin marca pendiente y sin fetch", async () => {
    await fxRepo.setManualOverride("h1", "USD", "UYU", parseRate("40"), "custom", DEMO_USER_ID);
    await fxRepo.setPreference("h1", "USD/UYU", "manual", "custom");
    await fxRepo.clearManualOverride("h1", "USD", "UYU");
    await fxRepo.clearPreference("h1", "USD/UYU");
    await fxRepo.syncFromServer("h1");

    const pending = await getDb().meta.filter((m) => m.key.startsWith("fxOverridePush:") || m.key.startsWith("fxPrefPush:")).count();
    expect(pending).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("el override manual se aplica en local", async () => {
    await fxRepo.setManualOverride("h1", "USD", "UYU", parseRate("40"), "custom", DEMO_USER_ID);
    expect(await fxRepo.getManualOverride("h1", "USD", "UYU")).not.toBeNull();
  });
});

describe("currencies-repo en demo local", () => {
  it("lista el catálogo estático y persiste lo agregado, sin fetch", async () => {
    const base = await currenciesRepo.list();
    expect(base.length).toBeGreaterThan(0);
    await currenciesRepo.add({ code: "XYZ", name: "Moneda demo", symbol: "X", decimals: 2, kind: "fiat" });
    const after = await currenciesRepo.list();
    expect(after.map((c) => c.code)).toContain("XYZ");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("clearHousehold borra las claves demo:*", async () => {
    await currenciesRepo.add({ code: "XYZ", name: "Moneda demo", symbol: "X", decimals: 2, kind: "fiat" });
    expect(await readDemoTable("currencies")).toHaveLength(1);
    await clearHousehold("h1");
    expect(await readDemoTable("currencies")).toHaveLength(0);
  });
});
