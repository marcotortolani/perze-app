import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseRate } from "../fx/rate";
import { fxOverridesRepo } from "./fx-overrides-repo";

const { query, result } = vi.hoisted(() => {
  const result = { data: [] as unknown[], error: null as unknown };
  const query = { select: vi.fn(), eq: vi.fn(), or: vi.fn(), returns: vi.fn(async () => result) };
  for (const fn of [query.select, query.eq, query.or]) fn.mockReturnValue(query);
  return { query, result };
});
vi.mock("../supabase/client", () => ({ createClient: () => ({ from: () => query }) }));

const serverRow = (id: string, validFrom: string, validTo: string | null) => ({
  id, household_id: "hh", base_currency: "USD", quote_currency: "UYU", rate: "41.000000000000",
  valid_from: validFrom, valid_to: validTo, created_by: null, created_at: `${validFrom}T09:00:00+00:00`,
});

describe("fxOverridesRepo.listGeneralSince (#060)", () => {
  beforeEach(() => {
    result.data = [];
    result.error = null;
  });

  it("pide los generales abiertos o cerrados dentro de la ventana y descarta los anulados", async () => {
    result.data = [serverRow("open", "2026-12-10", null), serverRow("closed", "2026-11-01", "2026-12-09"), serverRow("voided", "2026-12-10", "2026-12-09")];
    const rows = await fxOverridesRepo.listGeneralSince("hh", "2026-10-20");

    expect(query.eq).toHaveBeenCalledWith("household_id", "hh");
    expect(query.eq).toHaveBeenCalledWith("scope", "all");
    expect(query.or).toHaveBeenCalledWith("valid_to.is.null,valid_to.gte.2026-10-20");
    expect(rows.map((r) => [r.id, r.validTo])).toEqual([["open", null], ["closed", "2026-12-09"]]);
    expect(rows[1]!.rate).toBe(parseRate("41"));
  });

  it("propaga el error de Supabase", async () => {
    result.error = new Error("offline");
    await expect(fxOverridesRepo.listGeneralSince("hh", "2026-10-20")).rejects.toThrow("offline");
  });
});
