import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ rpc })) }));
vi.mock("@/env", () => ({ env: {} }));

const URL_ = "http://localhost/api/capture/wallet";
const TOKEN = "perze_secrettoken123";

function req(body: unknown, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) {
  return new Request(URL_, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });
}

async function call(r: Request) {
  const { POST } = await import("./route");
  const res = await POST(r);
  return { res, json: await res.json() };
}

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: "tx-1", error: null });
});

describe("POST /api/capture/wallet", () => {
  it("201 { id } y normaliza el monto antes de la RPC", async () => {
    const { res, json } = await call(req({ merchant: "Café", amount: "$1.234,56", card: "Visa", date: "2026-05-01T10:00:00Z" }));
    expect(res.status).toBe(201);
    expect(json).toEqual({ id: "tx-1" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).toHaveBeenCalledWith("capture_wallet_expense", {
      p_token: TOKEN,
      p_merchant: "Café",
      p_amount: "1234.56",
      p_card: "Visa",
      p_occurred_at: "2026-05-01T10:00:00Z",
    });
  });

  it("acepta amount numérico y completa card=null y fecha por defecto", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-06-02T12:00:00Z"));
    try {
      const { res } = await call(req({ merchant: "Kiosco", amount: 12.5 }));
      expect(res.status).toBe(201);
      expect(rpc).toHaveBeenCalledWith("capture_wallet_expense", {
        p_token: TOKEN,
        p_merchant: "Kiosco",
        p_amount: "12.5",
        p_card: "",
        p_occurred_at: "2026-06-02T12:00:00.000Z",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("un amount numérico conserva su decimal: 1.234 llega como 1.234, no 1234", async () => {
    const { res } = await call(req({ merchant: "Kiosco", amount: 1.234 }));
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("capture_wallet_expense", expect.objectContaining({ p_amount: "1.234" }));
  });

  it.each([0, -5, 1e-7, 1e21])("422 INVALID_AMOUNT para el número %j sin llamar a la RPC", async (amount) => {
    const { res, json } = await call(req({ merchant: "Kiosco", amount }));
    expect(res.status).toBe(422);
    expect(json).toEqual({ error: "INVALID_AMOUNT" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([{}, { authorization: "Basic abc" }, { authorization: "Bearer" }, { authorization: "Bearer a b" }])("401 sin Bearer válido %j", async (headers) => {
    const { res, json } = await call(req({ merchant: "x", amount: "1" }, headers));
    expect(res.status).toBe(401);
    expect(json).toEqual({ error: "UNAUTHENTICATED" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("400 INVALID_JSON", async () => {
    const { res, json } = await call(req("{no json"));
    expect(res.status).toBe(400);
    expect(json).toEqual({ error: "INVALID_JSON" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    { amount: "1" },
    { merchant: "", amount: "1" },
    { merchant: "x".repeat(201), amount: "1" },
    { merchant: "x" },
    { merchant: "x", amount: "1", card: "c".repeat(101) },
    { merchant: "x", amount: "1", date: "ayer" },
  ])("400 PARAMS_INVALIDOS %j", async (body) => {
    const { res, json } = await call(req(body));
    expect(res.status).toBe(400);
    expect(json).toEqual({ error: "PARAMS_INVALIDOS" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["-", "$0", "abc"])("422 INVALID_AMOUNT del normalizador (%s)", async (amount) => {
    const { res, json } = await call(req({ merchant: "x", amount }));
    expect(res.status).toBe(422);
    expect(json).toEqual({ error: "INVALID_AMOUNT" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("RPC 28000 → 401", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "28000", message: "bad token" } });
    const { res, json } = await call(req({ merchant: "x", amount: "1" }));
    expect(res.status).toBe(401);
    expect(json).toEqual({ error: "UNAUTHENTICATED" });
  });

  it("RPC 22023 → 422", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "amount" } });
    const { res, json } = await call(req({ merchant: "x", amount: "1" }));
    expect(res.status).toBe(422);
    expect(json).toEqual({ error: "INVALID_AMOUNT" });
  });

  it("RPC P0002 → 409 NO_ACCOUNT", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "no account" } });
    const { res, json } = await call(req({ merchant: "x", amount: "1" }));
    expect(res.status).toBe(409);
    expect(json).toEqual({ error: "NO_ACCOUNT" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("never logs a token echoed by an upstream error", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: `failed for ${TOKEN}` } });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { res } = await call(req({ merchant: "x", amount: "1" }));
    expect(res.status).toBe(500);
    expect(spy).toHaveBeenCalled();
    expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN);
    spy.mockRestore();
  });

  it("RPC otro error → 500 sin loguear el token", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { res, json } = await call(req({ merchant: "x", amount: "1" }));
    expect(res.status).toBe(500);
    expect(json).toEqual({ error: "INTERNAL_ERROR" });
    expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN);
    spy.mockRestore();
  });
});
