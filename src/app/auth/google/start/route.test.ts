import { beforeEach, describe, expect, it, vi } from "vitest";
import { decodeGoogleOAuthCookie } from "@/lib/auth/google-oauth";

const mocks = vi.hoisted(() => ({
  env: { GOOGLE_CLIENT_ID: "cid" as string | undefined, GOOGLE_CLIENT_SECRET: "secret" as string | undefined },
  signInWithOAuth: vi.fn(),
}));

vi.mock("@/env", () => ({ env: mocks.env }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithOAuth: mocks.signInWithOAuth } }),
}));

import { GET } from "./route";

const ORIGIN = "https://test.perze.tortolani.cc";

function cookieValue(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  return /perze_google_oauth=([^;]*)/.exec(raw)?.[1] ?? "";
}

describe("GET /auth/google/start", () => {
  beforeEach(() => {
    mocks.signInWithOAuth.mockReset();
    mocks.env.GOOGLE_CLIENT_ID = "cid";
    mocks.env.GOOGLE_CLIENT_SECRET = "secret";
  });

  it("con credenciales: guarda state+nonce+next en cookie httpOnly y va a Google con el redirect_uri propio", async () => {
    const res = await GET(new Request(`${ORIGIN}/auth/google/start?next=/onboarding/profile`));
    const location = new URL(res.headers.get("location") ?? "");
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/auth/google/callback`);

    const stored = decodeGoogleOAuthCookie(cookieValue(res));
    expect(stored?.state).toBe(location.searchParams.get("state"));
    expect(stored?.next).toBe("/onboarding/profile");
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Path=\/auth\/google/);
    expect(setCookie).toMatch(/Max-Age=600/);
    expect(mocks.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("`next` con open redirect se guarda como el destino seguro", async () => {
    const res = await GET(new Request(`${ORIGIN}/auth/google/start?next=//evil.com`));
    expect(decodeGoogleOAuthCookie(cookieValue(res))?.next).toBe("/onboarding/profile");
  });

  it("sin credenciales: cae a signInWithOAuth de Supabase con el callback viejo", async () => {
    mocks.env.GOOGLE_CLIENT_SECRET = undefined;
    mocks.signInWithOAuth.mockResolvedValue({ data: { url: "https://ref.supabase.co/auth/v1/authorize?x=1" }, error: null });

    const res = await GET(new Request(`${ORIGIN}/auth/google/start`));

    expect(res.headers.get("location")).toBe("https://ref.supabase.co/auth/v1/authorize?x=1");
    expect(mocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${ORIGIN}/auth/callback?next=%2Fonboarding%2Fprofile`, skipBrowserRedirect: true },
    });
    expect(res.headers.get("set-cookie") ?? "").not.toContain("perze_google_oauth");
  });

  it("fallback: un `next` con & y # sobrevive en el redirectTo", async () => {
    mocks.env.GOOGLE_CLIENT_SECRET = undefined;
    mocks.signInWithOAuth.mockResolvedValue({ data: { url: "https://ref.supabase.co/auth/v1/authorize?x=1" }, error: null });

    await GET(new Request(`${ORIGIN}/auth/google/start?next=${encodeURIComponent("/accounts?a=1&b=2#x")}`));

    const redirectTo = (mocks.signInWithOAuth.mock.calls[0]![0] as { options: { redirectTo: string } }).options.redirectTo;
    const parsed = new URL(redirectTo);
    expect(parsed.origin + parsed.pathname).toBe(`${ORIGIN}/auth/callback`);
    expect(parsed.searchParams.get("next")).toBe("/accounts?a=1&b=2#x");
  });

  it("el fallback falla: vuelve a /onboarding?error=link_invalido", async () => {
    mocks.env.GOOGLE_CLIENT_ID = undefined;
    mocks.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: { message: "x" } });
    const res = await GET(new Request(`${ORIGIN}/auth/google/start`));
    expect(res.headers.get("location")).toBe(`${ORIGIN}/onboarding?error=link_invalido`);
  });
});
