// @vitest-environment happy-dom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { HouseholdRow } from "../db/schema";
import { DEMO_USER_ID } from "../demo-user";
import { invalidateDemoDbFlag, refreshDemoDbFlag } from "../demo/demo-session";
import { createClient } from "./client";
import { AUTH_PASSTHROUGH_TIMEOUT_MS, resetFailOpenLogForTests, withAuthPassthrough } from "./demo-fetch";
import { isLocalDemoData } from "../demo/demo-session";

vi.mock("@/env", () => ({
  env: { NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijkl.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key" },
}));

const REAL_USER_ID = "11111111-1111-4111-8111-111111111111";

function clearCookies(): void {
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }
}

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  clearCookies();
  invalidateDemoDbFlag();
  resetFailOpenLogForTests();
  fetchSpy = vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await getDb().delete();
});

async function enterStrongDemo(): Promise<void> {
  resetDbForTests("perze");
  document.cookie = "perze-demo=1";
  await getDb().households.put({ id: "h1", createdBy: DEMO_USER_ID } as HouseholdRow);
  await refreshDemoDbFlag();
}

describe("guardia del fetch — señal fuerte", () => {
  it("select, maybeSingle, insert, rpc, getUser y functions.invoke: 0 llamadas al fetch real", async () => {
    await enterStrongDemo();
    const supabase = createClient();

    const list = await supabase.from("goals").select("id");
    expect(list.error).toBeNull();
    expect(list.data).toEqual([]);

    const one = await supabase.from("goals").select("id").maybeSingle();
    expect(one.error).toBeNull();
    expect(one.data).toBeNull();

    const insert = await supabase.from("goals").insert({} as never);
    expect(insert.error).not.toBeNull();

    const rpc = await supabase.rpc("add_currency", {} as never);
    expect(rpc.error).not.toBeNull();

    await supabase.auth.getUser();
    await supabase.functions.invoke("anything");

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("dentro de withAuthPassthrough: signInWithOtp sale y select sigue bloqueado", async () => {
    await enterStrongDemo();
    const supabase = createClient();

    await withAuthPassthrough(async () => {
      await supabase.auth.signInWithOtp({ email: "a@b.com" });
      await supabase.from("goals").select("id");
    });

    const urls = fetchSpy.mock.calls.map((c) => String(c[0]));
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain("/auth/v1/otp");
  });
});

describe("registrarse desde el demo (C03)", () => {
  it("demo + hash con tokens: setSession y su getUser salen bajo withAuthPassthrough y el demo sigue vivo", async () => {
    await enterStrongDemo();
    const supabase = createClient();
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const accessToken = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: REAL_USER_ID, exp: Math.floor(Date.now() / 1000) + 3600, aud: "authenticated", role: "authenticated" })}.sig`;
    fetchSpy.mockImplementation(async () => new Response(JSON.stringify({ code: "bad_jwt" }), { status: 400 }));

    await withAuthPassthrough(async () => {
      await supabase.auth.setSession({ access_token: accessToken, refresh_token: "refresh" });
      await supabase.auth.getUser();
    });

    expect(fetchSpy.mock.calls.some((c) => String(c[0]).includes("/auth/v1/user"))).toBe(true);
    expect(document.cookie).toContain("perze-demo=1");
  });

  it("si signInWithOtp falla, el usuario sigue en el demo", async () => {
    await enterStrongDemo();
    fetchSpy.mockImplementation(async () => new Response(JSON.stringify({ code: "over_email_send_rate_limit", message: "rate" }), { status: 429 }));

    const { error } = await withAuthPassthrough(() => createClient().auth.signInWithOtp({ email: "a@b.com" }));

    expect(error).not.toBeNull();
    expect(document.cookie).toContain("perze-demo=1");
    expect(isLocalDemoData()).toBe(true);
  });
});

describe("withAuthPassthrough — timeout", () => {
  it("si fn cuelga, la ventana se cierra sola a los 30 s", async () => {
    await enterStrongDemo();
    const supabase = createClient();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      void withAuthPassthrough(() => new Promise<never>(() => {}));
      await supabase.auth.signInWithOtp({ email: "a@b.com" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(AUTH_PASSTHROUGH_TIMEOUT_MS);
      await supabase.auth.signInWithOtp({ email: "a@b.com" });
      expect(fetchSpy).toHaveBeenCalledTimes(1); // ya bloqueado de nuevo
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("guardia del fetch — señal débil sola (fail-open, C06)", () => {
  it("perze-<uid> con cookie de demo y sin sesión: el pedido sale y se registra console.error", async () => {
    resetDbForTests(`perze-${REAL_USER_ID}`);
    document.cookie = "perze-demo=1";
    await refreshDemoDbFlag();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await createClient().from("goals").select("id");

    await createClient().from("goals").select("id");

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledTimes(1); // una sola vez por carga
  });

  it("legacy 'perze' con household real y cookie de demo: el pedido sale", async () => {
    resetDbForTests("perze");
    document.cookie = "perze-demo=1";
    await getDb().households.put({ id: "real", createdBy: REAL_USER_ID } as HouseholdRow);
    await refreshDemoDbFlag();
    vi.spyOn(console, "error").mockImplementation(() => {});

    await createClient().from("goals").select("id");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe("guardia del fetch — sin demo", () => {
  it("sin cookie de demo pasa directo", async () => {
    resetDbForTests("perze");
    await createClient().from("goals").select("id");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
