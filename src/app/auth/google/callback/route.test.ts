import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeGoogleOAuthCookie } from "@/lib/auth/google-oauth";

const mocks = vi.hoisted(() => ({
  env: { GOOGLE_CLIENT_ID: "cid" as string | undefined, GOOGLE_CLIENT_SECRET: "secret" as string | undefined },
  signInWithIdToken: vi.fn(),
}));

vi.mock("@/env", () => ({ env: mocks.env }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { signInWithIdToken: mocks.signInWithIdToken } }),
}));

import { GET } from "./route";

const ORIGIN = "https://perze.tortolani.cc";
const FAIL = `${ORIGIN}/onboarding?error=link_invalido`;

function call(query: string, cookie: { state: string; nonce: string; next: string } | null = { state: "st", nonce: "nn", next: "/accounts" }) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", `perze_google_oauth=${encodeGoogleOAuthCookie(cookie)}`);
  return GET(new Request(`${ORIGIN}/auth/google/callback?${query}`, { headers }));
}

describe("GET /auth/google/callback", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.restoreAllMocks();
    fetchMock.mockReset();
    mocks.signInWithIdToken.mockReset();
    mocks.env.GOOGLE_CLIENT_ID = "cid";
    mocks.env.GOOGLE_CLIENT_SECRET = "secret";
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("camino feliz: canjea el code, abre la sesión con el nonce crudo y va a `next`", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id_token: "idt" }), { status: 200 }));
    mocks.signInWithIdToken.mockResolvedValue({ error: null });

    const res = await call("state=st&code=abc");

    expect(res.headers.get("location")).toBe(`${ORIGIN}/accounts`);
    expect(mocks.signInWithIdToken).toHaveBeenCalledWith({ provider: "google", token: "idt", nonce: "nn" });
    const [url, init] = fetchMock.mock.calls[0] as [string, { body: URLSearchParams }];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = init.body;
    expect(body.get("code")).toBe("abc");
    expect(body.get("redirect_uri")).toBe(`${ORIGIN}/auth/google/callback`);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(res.headers.get("set-cookie")).toContain("perze_google_oauth=;");
  });

  it("`next` de la cookie con open redirect cae al destino seguro", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id_token: "idt" }), { status: 200 }));
    mocks.signInWithIdToken.mockResolvedValue({ error: null });
    const res = await call("state=st&code=abc", { state: "st", nonce: "nn", next: "//evil.com" });
    expect(res.headers.get("location")).toBe(`${ORIGIN}/onboarding/profile`);
  });

  it("state distinto: link_invalido, sin llamar a Google ni a Supabase", async () => {
    const res = await call("state=otro&code=abc");
    expect(res.headers.get("location")).toBe(FAIL);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("state distinto: NO borra la cookie del otro intento en curso", async () => {
    const res = await call("state=otro&code=abc");
    expect(res.headers.get("set-cookie") ?? "").not.toContain("perze_google_oauth");
  });

  it("sin cookie: link_invalido", async () => {
    const res = await call("state=st&code=abc", null);
    expect(res.headers.get("location")).toBe(FAIL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Google devuelve error (acceso denegado): link_invalido", async () => {
    const res = await call("state=st&error=access_denied");
    expect(res.headers.get("location")).toBe(FAIL);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sin code: link_invalido", async () => {
    const res = await call("state=st");
    expect(res.headers.get("location")).toBe(FAIL);
  });

  it("el canje responde 400: link_invalido, sin llamar a Supabase", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 400 }));
    const res = await call("state=st&code=abc");
    expect(res.headers.get("location")).toBe(FAIL);
    expect(mocks.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("el canje responde sin id_token: link_invalido", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    const res = await call("state=st&code=abc");
    expect(res.headers.get("location")).toBe(FAIL);
  });

  it("el canje tira (red/timeout): link_invalido", async () => {
    fetchMock.mockRejectedValue(new Error("boom"));
    const res = await call("state=st&code=abc");
    expect(res.headers.get("location")).toBe(FAIL);
  });

  it("Supabase rechaza el id_token: link_invalido", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id_token: "idt" }), { status: 200 }));
    mocks.signInWithIdToken.mockResolvedValue({ error: { message: "bad" } });
    const res = await call("state=st&code=abc");
    expect(res.headers.get("location")).toBe(FAIL);
  });

  it("sin credenciales de Google en el servidor: link_invalido", async () => {
    mocks.env.GOOGLE_CLIENT_ID = undefined;
    const res = await call("state=st&code=abc");
    expect(res.headers.get("location")).toBe(FAIL);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
