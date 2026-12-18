import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/env", () => ({
  env: { NEXT_PUBLIC_SUPABASE_URL: "https://ref.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "pk", NODE_ENV: "test" },
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => ({ data: null }) } }),
}));

import { proxy } from "./proxy";

// Sin sesión: el proxy no debe redirigir ni reescribir el arranque/callback de Google.
describe("proxy sin sesión en /auth/google/*", () => {
  it("/auth/google/start pasa sin redirect", async () => {
    const res = await proxy(new NextRequest("https://perze.tortolani.cc/auth/google/start?next=/accounts"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("/auth/google/callback?code&state pasa sin redirect y sin tocar el query", async () => {
    const url = "https://perze.tortolani.cc/auth/google/callback?code=abc&state=st";
    const res = await proxy(new NextRequest(url));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
  });
});
