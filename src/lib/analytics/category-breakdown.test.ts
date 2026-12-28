import { describe, expect, it } from "vitest";
import { categoryBreakdown, matchesCategoryFocus, sharePercent, UNCATEGORIZED_ID, type BreakdownTransaction } from "./category-breakdown";

// food -> bakery, butcher · fun (root) · orphan child whose parent row does not exist
const parentById = new Map<string, string | null>([
  ["food", null],
  ["bakery", "food"],
  ["butcher", "food"],
  ["fun", null],
  ["orphan", "gone"],
]);

const tx = (categoryId: string | null, amountBase: bigint | null, kind: BreakdownTransaction["kind"] = "expense"): BreakdownTransaction => ({
  kind,
  categoryId,
  amountBase,
  occurredAt: "2026-07-10T12:00:00.000Z",
});

describe("categoryBreakdown", () => {
  it("groups children under their parent, keeping direct spend as its own part", () => {
    const result = categoryBreakdown([tx("bakery", 300n), tx("food", 200n), tx("butcher", 500n), tx("bakery", 100n), tx("fun", 50n)], parentById);
    expect(result.total).toBe(1150n);
    expect(result.roots).toEqual([
      {
        id: "food",
        total: 1100n,
        parts: [
          { id: "butcher", total: 500n },
          { id: "bakery", total: 400n },
          { id: "food", total: 200n },
        ],
      },
      { id: "fun", total: 50n, parts: [{ id: "fun", total: 50n }] },
    ]);
  });

  it("sends a null or unresolved categoryId to 'none', counted in the total", () => {
    const result = categoryBreakdown([tx(null, 300n), tx("deleted-uuid", 200n), tx("fun", 100n)], parentById);
    expect(result.total).toBe(600n);
    expect(result.roots).toEqual([
      { id: UNCATEGORIZED_ID, total: 500n, parts: [{ id: UNCATEGORIZED_ID, total: 500n }] },
      { id: "fun", total: 100n, parts: [{ id: "fun", total: 100n }] },
    ]);
  });

  it("treats a child whose parent row is missing as its own root", () => {
    expect(categoryBreakdown([tx("orphan", 10n)], parentById).roots).toEqual([{ id: "orphan", total: 10n, parts: [{ id: "orphan", total: 10n }] }]);
  });

  it("excludes needs_fx expenses from amounts and counts them", () => {
    const result = categoryBreakdown([tx("fun", 100n), tx("fun", null), tx("food", null)], parentById);
    expect(result.total).toBe(100n);
    expect(result.excludedCount).toBe(2);
    expect(result.roots.map((r) => r.id)).toEqual(["fun"]);
  });

  it("ignores income, transfers, adjustments and investing, also in the excluded count", () => {
    const result = categoryBreakdown(
      [tx("fun", 100n, "income"), tx("fun", null, "income"), tx("fun", 100n, "transfer"), tx("fun", 100n, "adjustment"), tx("fun", -100n, "investing"), tx("fun", null, "investing")],
      parentById
    );
    expect(result).toEqual({ total: 0n, excludedCount: 0, roots: [] });
  });

  it("orders ties by id so the ranking is stable", () => {
    expect(categoryBreakdown([tx("fun", 100n), tx("food", 100n)], parentById).roots.map((r) => r.id)).toEqual(["food", "fun"]);
  });
});

describe("sharePercent", () => {
  it("rounds to a whole percent with bigint arithmetic", () => {
    expect(sharePercent(1n, 3n)).toBe(33);
    expect(sharePercent(2n, 3n)).toBe(67);
    expect(sharePercent(5n, 1000n)).toBe(1);
    expect(sharePercent(10n ** 30n, 10n ** 30n)).toBe(100);
  });

  it("flags a non-zero share that rounds to 0 as below one", () => {
    expect(sharePercent(1n, 1000n)).toBe("lt1");
    expect(sharePercent(0n, 1000n)).toBe(0);
    expect(sharePercent(0n, 0n)).toBe(0);
  });
});

describe("matchesCategoryFocus", () => {
  const matches = (t: BreakdownTransaction, cat: string, sub: string | null = null) => matchesCategoryFocus(t, { cat, sub }, parentById);

  it("matches the parent and its children", () => {
    expect(matches(tx("food", 1n), "food")).toBe(true);
    expect(matches(tx("bakery", 1n), "food")).toBe(true);
    expect(matches(tx("fun", 1n), "food")).toBe(false);
  });

  it("narrows to an exact subcategory, or to direct spend when sub === cat", () => {
    expect(matches(tx("bakery", 1n), "food", "bakery")).toBe(true);
    expect(matches(tx("butcher", 1n), "food", "bakery")).toBe(false);
    expect(matches(tx("food", 1n), "food", "food")).toBe(true);
    expect(matches(tx("bakery", 1n), "food", "food")).toBe(false);
  });

  it("'none' matches null and unresolved ids", () => {
    expect(matches(tx(null, 1n), UNCATEGORIZED_ID)).toBe(true);
    expect(matches(tx("deleted-uuid", 1n), UNCATEGORIZED_ID)).toBe(true);
    expect(matches(tx("fun", 1n), UNCATEGORIZED_ID)).toBe(false);
  });

  it("only matches expenses, including the ones without a rate", () => {
    expect(matches(tx("fun", null), "fun")).toBe(true);
    expect(matches(tx("fun", 1n, "income"), "fun")).toBe(false);
    expect(matches(tx("fun", 1n, "transfer"), "fun")).toBe(false);
  });
});
