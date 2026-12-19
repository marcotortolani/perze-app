import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpcCalls: [] as { fn: string; args: unknown }[],
  rpcResult: { data: "perze_abc" as string | null, error: null as Error | null },
  calls: [] as { op: string; args: unknown[] }[],
  selectResult: { data: null as unknown, error: null as Error | null },
  writeError: null as Error | null,
  session: { user: { id: "u1" } } as { user: { id: string } } | null,
}));

function chain(table: string, result: () => unknown) {
  const b: Record<string, unknown> = {};
  for (const op of ["select", "eq", "is", "order", "insert", "delete"]) {
    b[op] = (...args: unknown[]) => {
      mocks.calls.push({ op: `${table}.${op}`, args });
      return op === "insert" || op === "delete" ? Object.assign(Promise.resolve({ error: mocks.writeError }), b) : b;
    };
  }
  b.maybeSingle = async () => result();
  b.then = (resolve: (v: unknown) => void) => resolve(result());
  return b;
}

vi.mock("../supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: unknown) => {
      mocks.rpcCalls.push({ fn, args });
      return mocks.rpcResult;
    },
    auth: { getSession: async () => ({ data: { session: mocks.session }, error: null }) },
    from: (table: string) => chain(table, () => mocks.selectResult),
  }),
}));

const { walletCaptureRepo } = await import("./wallet-capture-repo");

describe("walletCaptureRepo", () => {
  beforeEach(() => {
    mocks.rpcCalls = [];
    mocks.calls = [];
    mocks.rpcResult = { data: "perze_abc", error: null };
    mocks.selectResult = { data: null, error: null };
    mocks.writeError = null;
    mocks.session = { user: { id: "u1" } };
  });

  it("createCaptureToken llama a la RPC y devuelve el token en claro", async () => {
    await expect(walletCaptureRepo.createCaptureToken("h1", "a1")).resolves.toBe("perze_abc");
    expect(mocks.rpcCalls).toEqual([{ fn: "create_capture_token", args: { p_household_id: "h1", p_default_account_id: "a1" } }]);
  });

  it("createCaptureToken propaga el error de la RPC", async () => {
    mocks.rpcResult = { data: null, error: new Error("boom") };
    await expect(walletCaptureRepo.createCaptureToken("h1", "a1")).rejects.toThrow("boom");
  });

  it("revokeCaptureToken llama a la RPC", async () => {
    mocks.rpcResult = { data: null, error: null };
    await walletCaptureRepo.revokeCaptureToken("h1");
    expect(mocks.rpcCalls).toEqual([{ fn: "revoke_capture_token", args: { p_household_id: "h1" } }]);
  });

  it("getActiveCaptureToken filtra por perfil, hogar y no revocado, y mapea la fila", async () => {
    mocks.selectResult = { data: { id: "t1", default_account_id: "a1", created_at: "2026-01-01T00:00:00Z", last_used_at: null }, error: null };
    await expect(walletCaptureRepo.getActiveCaptureToken("h1")).resolves.toEqual({ id: "t1", defaultAccountId: "a1", createdAt: "2026-01-01T00:00:00Z", lastUsedAt: null });
    expect(mocks.calls).toEqual([
      { op: "capture_tokens.select", args: ["id, default_account_id, created_at, last_used_at"] },
      { op: "capture_tokens.eq", args: ["profile_id", "u1"] },
      { op: "capture_tokens.eq", args: ["household_id", "h1"] },
      { op: "capture_tokens.is", args: ["revoked_at", null] },
    ]);
  });

  it("getActiveCaptureToken devuelve null sin token activo", async () => {
    await expect(walletCaptureRepo.getActiveCaptureToken("h1")).resolves.toBeNull();
  });

  it("getActiveCaptureToken falla sin sesión", async () => {
    mocks.session = null;
    await expect(walletCaptureRepo.getActiveCaptureToken("h1")).rejects.toThrow("Sin sesión");
  });

  it("listWalletCards mapea las filas", async () => {
    mocks.selectResult = { data: [{ id: "c1", card_name: "Visa", account_id: "a1" }], error: null };
    await expect(walletCaptureRepo.listWalletCards("h1")).resolves.toEqual([{ id: "c1", cardName: "Visa", accountId: "a1" }]);
    expect(mocks.calls[1]).toEqual({ op: "wallet_card_accounts.eq", args: ["household_id", "h1"] });
  });

  it("addWalletCard inserta con el nombre recortado y created_by del usuario", async () => {
    await walletCaptureRepo.addWalletCard("h1", "  Visa  ", "a1");
    expect(mocks.calls).toEqual([{ op: "wallet_card_accounts.insert", args: [{ household_id: "h1", card_name: "Visa", account_id: "a1", created_by: "u1" }] }]);
  });

  it("addWalletCard propaga el error (p. ej. tarjeta duplicada)", async () => {
    mocks.writeError = new Error("dup");
    await expect(walletCaptureRepo.addWalletCard("h1", "Visa", "a1")).rejects.toThrow("dup");
  });

  it("removeWalletCard borra por id", async () => {
    await walletCaptureRepo.removeWalletCard("c1");
    expect(mocks.calls).toEqual([
      { op: "wallet_card_accounts.delete", args: [] },
      { op: "wallet_card_accounts.eq", args: ["id", "c1"] },
    ]);
  });
});
