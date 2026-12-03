// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { HouseholdRow } from "../db/schema";
import { DEMO_USER_ID } from "../demo-user";
import { outbox } from "../offline/outbox";
import { clearDemoOutboxLeftovers, hasDemoCookieWithoutSession, invalidateDemoDbFlag, isLocalDemoData, refreshDemoDbFlag } from "./demo-session";

vi.mock("@/env", () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijkl.supabase.co" } }));

const REAL_USER_ID = "11111111-1111-4111-8111-111111111111";

function clearCookies(): void {
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
}

function setDemoCookie(): void {
  document.cookie = "perze-demo=1";
}

function setSessionCookie(): void {
  const payload = Buffer.from(JSON.stringify({ user: { id: REAL_USER_ID } }), "utf-8").toString("base64url");
  document.cookie = `sb-abcdefghijkl-auth-token=${encodeURIComponent(`base64-${payload}`)}`;
}

async function putHousehold(id: string, createdBy: string): Promise<void> {
  await getDb().households.put({ id, createdBy } as HouseholdRow);
}

async function enqueueOne(entityId: string): Promise<number> {
  return outbox.enqueue({ table: "transactions", op: "insert", entityId, payload: {}, clientRev: 1 });
}

beforeEach(() => {
  clearCookies();
  invalidateDemoDbFlag();
  resetDbForTests("perze");
});

afterEach(async () => {
  await getDb().delete();
});

describe("señal débil", () => {
  it("solo con cookie de demo y sin sesión", () => {
    expect(hasDemoCookieWithoutSession()).toBe(false);
    setDemoCookie();
    expect(hasDemoCookieWithoutSession()).toBe(true);
    setSessionCookie();
    expect(hasDemoCookieWithoutSession()).toBe(false);
  });
});

describe("señal fuerte", () => {
  it("vale false hasta que se calcula la marca", async () => {
    setDemoCookie();
    await putHousehold("h1", DEMO_USER_ID);
    expect(isLocalDemoData()).toBe(false);
    await refreshDemoDbFlag();
    expect(isLocalDemoData()).toBe(true);
  });

  it("false sin cookie de demo, aunque la base sea de demo", async () => {
    await putHousehold("h1", DEMO_USER_ID);
    await refreshDemoDbFlag();
    expect(isLocalDemoData()).toBe(false);
  });

  it("false con un household real, mezclado o con la base vacía", async () => {
    setDemoCookie();
    await refreshDemoDbFlag();
    expect(isLocalDemoData()).toBe(false); // vacía

    await putHousehold("real", REAL_USER_ID);
    await refreshDemoDbFlag();
    expect(isLocalDemoData()).toBe(false); // solo real (legacy "perze")

    await putHousehold("demo", DEMO_USER_ID);
    await refreshDemoDbFlag();
    expect(isLocalDemoData()).toBe(false); // mezclado
  });

  it("false en una base perze-<uid>, aunque tenga un household de demo", async () => {
    resetDbForTests(`perze-${REAL_USER_ID}`);
    setDemoCookie();
    await putHousehold("h1", DEMO_USER_ID);
    await refreshDemoDbFlag();
    expect(isLocalDemoData()).toBe(false);
    await getDb().delete();
  });
});

describe("outbox.enqueue (C01, nunca descarta)", () => {
  it("en demo, enqueue escribe y la limpieza del tick lo borra sin drenar", async () => {
    setDemoCookie();
    await putHousehold("h1", DEMO_USER_ID);
    await refreshDemoDbFlag();
    expect(await enqueueOne("tx-1")).toBeGreaterThan(0);
    expect(await outbox.count()).toBe(1);
    await clearDemoOutboxLeftovers();
    expect(await outbox.count()).toBe(0);
  });

  it("caché viejo en true y entra un household real: enqueue escribe y la limpieza no borra", async () => {
    setDemoCookie();
    await putHousehold("h1", DEMO_USER_ID);
    await refreshDemoDbFlag();
    await putHousehold("real", REAL_USER_ID);
    expect(await enqueueOne("tx-1")).toBeGreaterThan(0);
    await clearDemoOutboxLeftovers();
    expect(await outbox.count()).toBe(1);
  });

  it("base legacy 'perze' con un household REAL, cookie de demo y sin sesión: encola", async () => {
    setDemoCookie();
    await putHousehold("real", REAL_USER_ID);
    await refreshDemoDbFlag();
    expect(await enqueueOne("tx-1")).toBeGreaterThan(0);
    expect(await outbox.count()).toBe(1);
  });

  it("con la marca sin calcular: encola", async () => {
    setDemoCookie();
    await putHousehold("h1", DEMO_USER_ID);
    expect(await enqueueOne("tx-1")).toBeGreaterThan(0);
  });

  it("sin cookie de demo: encola", async () => {
    await putHousehold("h1", DEMO_USER_ID);
    await refreshDemoDbFlag();
    expect(await enqueueOne("tx-1")).toBeGreaterThan(0);
  });
});

describe("clearDemoOutboxLeftovers", () => {
  it("borra outbox y marcas de push de un demo viejo", async () => {
    await putHousehold("h1", DEMO_USER_ID);
    await enqueueOne("tx-1");
    await getDb().meta.bulkPut([
      { key: "fxOverridePush:h1|USD|UYU", value: {} },
      { key: "fxPrefPush:h1|USD/UYU", value: {} },
      { key: "currentHouseholdId", value: "h1" },
    ]);
    await clearDemoOutboxLeftovers();
    expect(await outbox.count()).toBe(0);
    expect(await getDb().meta.get("fxOverridePush:h1|USD|UYU")).toBeUndefined();
    expect(await getDb().meta.get("fxPrefPush:h1|USD/UYU")).toBeUndefined();
    expect(await getDb().meta.get("currentHouseholdId")).toBeDefined();
  });

  it("legacy con un household real: no borra nada (C06)", async () => {
    await putHousehold("real", REAL_USER_ID);
    await enqueueOne("tx-1");
    await clearDemoOutboxLeftovers();
    expect(await outbox.count()).toBe(1);
  });

  it("marca en true pero entra un household real antes de la transacción: no borra (segunda verificación)", async () => {
    setDemoCookie();
    await putHousehold("h1", DEMO_USER_ID);
    await refreshDemoDbFlag();
    expect(isLocalDemoData()).toBe(true);
    await getDb().households.put({ id: "real", createdBy: REAL_USER_ID } as HouseholdRow);
    await getDb().outbox.add({ table: "transactions", op: "insert", entityId: "tx-1", payload: {}, clientRev: 1, createdAt: "", status: "pending", attempts: 0, lastError: null, nextAttemptAt: null });
    await clearDemoOutboxLeftovers();
    expect(await getDb().outbox.count()).toBe(1);
  });
});
