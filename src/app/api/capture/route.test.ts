import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * #088 — `POST /api/capture`. La ruta no tiene sesión: llama la RPC
 * `capture_draft` con la clave publicable y traduce su resultado a HTTP.
 * Se mockea el cliente de Supabase y se mira qué le manda la ruta y qué
 * responde.
 */
const rpcMock = vi.fn();
vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({ rpc: rpcMock })),
}));
vi.mock("@/env", () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" } }));
vi.mock("@/lib/supabase/keys", () => ({ supabasePublishableKey: () => "publishable" }));

const TOKEN = `perze_${"a".repeat(64)}`;
const ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";
const DRAFT_ID = "22222222-2222-4222-8222-222222222222";

function request(body: unknown, token: string | null = TOKEN): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return new Request("http://localhost/api/capture", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const valid = { amount: 12.5, currency: "UYU", merchant: "Tienda Inglesa", date: "2026-12-05", account_id: ACCOUNT_ID };

async function post(req: Request) {
  const { POST } = await import("./route");
  const res = await POST(req);
  return { status: res.status, body: (await res.json()) as Record<string, unknown>, headers: res.headers };
}

describe("POST /api/capture (#088)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it("token válido: crea el borrador y devuelve 201 con su id", async () => {
    rpcMock.mockResolvedValue({ data: { ok: true, id: DRAFT_ID }, error: null });
    const res = await post(request(valid));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: DRAFT_ID });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(rpcMock).toHaveBeenCalledWith("capture_draft", {
      p_token: TOKEN,
      p_amount: 12.5,
      p_currency: "UYU",
      p_merchant: "Tienda Inglesa",
      p_date: "2026-12-05",
      p_account_id: ACCOUNT_ID,
      p_source: "shortcut",
    });
  });

  it("sin cuenta ni fecha: la RPC elige la cuenta y la fecha es la de hoy (UTC); source mcp pasa", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-09T12:00:00.000Z") });
    rpcMock.mockResolvedValue({ data: { ok: true, id: DRAFT_ID }, error: null });
    const res = await post(request({ amount: 300, currency: "UYU", merchant: "Kiosco", source: "mcp" }));
    vi.useRealTimers();
    expect(res.status).toBe(201);
    expect(rpcMock).toHaveBeenCalledWith("capture_draft", {
      p_token: TOKEN,
      p_amount: 300,
      p_currency: "UYU",
      p_merchant: "Kiosco",
      p_date: "2026-12-09",
      p_source: "mcp",
    });
  });

  it("sin token: 401 y no llama a la base", async () => {
    const res = await post(request(valid, null));
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "UNAUTHENTICATED" });
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("token con otro formato: 401 y no llama a la base", async () => {
    const res = await post(request(valid, "otra-cosa"));
    expect(res.status).toBe(401);
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("token inválido o revocado (la RPC dice unauthorized): 401", async () => {
    rpcMock.mockResolvedValue({ data: { error: "unauthorized" }, error: null });
    const res = await post(request(valid));
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "UNAUTHENTICATED" });
  });

  it("cuenta de otro hogar (forbidden): 403", async () => {
    rpcMock.mockResolvedValue({ data: { error: "forbidden" }, error: null });
    const res = await post(request(valid));
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "FORBIDDEN" });
  });

  it("rate limit: 429 con Retry-After", async () => {
    rpcMock.mockResolvedValue({ data: { error: "rate_limited" }, error: null });
    const res = await post(request(valid));
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: "RATE_LIMITED" });
    expect(res.headers.get("retry-after")).toBe("60");
  });

  it("la RPC rechaza el payload (moneda distinta de la cuenta, sin cuenta): 422 con el campo", async () => {
    rpcMock.mockResolvedValue({ data: { error: "invalid", field: "currency" }, error: null });
    const res = await post(request(valid));
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: "INVALID", field: "currency" });
  });

  it.each([
    ["JSON roto", "{no es json"],
    ["monto negativo", { ...valid, amount: -5 }],
    ["monto cero", { ...valid, amount: 0 }],
    ["monto como texto", { ...valid, amount: "12" }],
    ["sin comercio", { ...valid, merchant: "  " }],
    ["comercio de más de 120", { ...valid, merchant: "x".repeat(121) }],
    ["moneda mal formada", { ...valid, currency: "u$s" }],
    ["fecha mal formada", { ...valid, date: "05/12/2026" }],
    ["fecha inexistente", { ...valid, date: "2026-02-30" }],
    ["29 de febrero en año no bisiesto", { ...valid, date: "2025-02-29" }],
    ["mes 13", { ...valid, date: "2026-13-01" }],
    ["cuenta no uuid", { ...valid, account_id: "abc" }],
    ["source desconocido", { ...valid, source: "ocr" }],
  ])("payload malo (%s): 400 y no llama a la base", async (_name, body) => {
    const res = await post(request(body));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("PARAMS_INVALIDOS");
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("error de la base: 500", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "boom" } });
    const res = await post(request(valid));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "INTERNAL_ERROR" });
  });
});
