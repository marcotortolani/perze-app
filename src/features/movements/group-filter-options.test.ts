import { describe, expect, it } from "vitest";
import { groupAccountsByCurrency, groupCategoriesByParent, groupCategoryIds, hasCategoryHierarchy, summarizeCategorySelection, toggleAll } from "./group-filter-options";

const cat = (id: string, parentId: string | null = null) => ({ id, parentId });
const acc = (id: string, currencyCode: string) => ({ id, currencyCode });

describe("groupCategoriesByParent", () => {
  it("agrupa hijas bajo su padre y deja las raíces sin hijas al final", () => {
    const groups = groupCategoriesByParent([cat("food"), cat("solo"), cat("rest", "food"), cat("home"), cat("rent", "home"), cat("market", "food")]);
    expect(groups.map((g) => [g.parent?.id ?? null, g.children.map((c) => c.id)])).toEqual([
      ["food", ["rest", "market"]],
      ["home", ["rent"]],
      [null, ["solo"]],
    ]);
  });

  it("sin jerarquía devuelve un único grupo suelto y hasCategoryHierarchy es false", () => {
    const groups = groupCategoriesByParent([cat("a"), cat("b")]);
    expect(groups).toHaveLength(1);
    expect(hasCategoryHierarchy(groups)).toBe(false);
  });

  it("una hija con padre ausente no se pierde", () => {
    const groups = groupCategoriesByParent([cat("orphan", "gone"), cat("food"), cat("rest", "food")]);
    expect(groups[groups.length - 1]).toEqual({ parent: null, children: [cat("orphan", "gone")] });
    expect(hasCategoryHierarchy(groups)).toBe(true);
  });

  it("lista vacía no genera grupos", () => {
    expect(groupCategoriesByParent([])).toEqual([]);
  });
});

describe("groupCategoryIds / toggleAll", () => {
  const group = groupCategoriesByParent([cat("food"), cat("rest", "food")])[0]!;
  it("incluye al padre y a sus hijas", () => {
    expect(groupCategoryIds(group)).toEqual(["food", "rest"]);
  });
  it("completa lo que falta y luego quita todo", () => {
    const ids = groupCategoryIds(group);
    const added = toggleAll(["rest", "x"], ids);
    expect(added.sort()).toEqual(["food", "rest", "x"]);
    expect(toggleAll(added, ids)).toEqual(["x"]);
  });
});

describe("groupAccountsByCurrency", () => {
  const accounts = [acc("1", "USD"), acc("2", "UYU"), acc("3", "USD"), acc("4", "ARS"), acc("5", "USD")];
  it("ordena por cantidad de cuentas y conserva el orden interno", () => {
    const groups = groupAccountsByCurrency(accounts);
    expect(groups.map((g) => [g.currency, g.accounts.map((a) => a.id)])).toEqual([
      ["USD", ["1", "3", "5"]],
      ["UYU", ["2"]],
      ["ARS", ["4"]],
    ]);
  });
  it("pone la moneda base primero", () => {
    expect(groupAccountsByCurrency(accounts, "ARS").map((g) => g.currency)).toEqual(["ARS", "USD", "UYU"]);
  });
  it("una sola moneda da un único grupo", () => {
    expect(groupAccountsByCurrency([acc("1", "UYU"), acc("2", "UYU")])).toHaveLength(1);
  });
});

describe("summarizeCategorySelection", () => {
  const cats = [cat("food"), cat("rest", "food"), cat("market", "food"), cat("solo")];
  it("colapsa un grupo completo en un ítem", () => {
    expect(summarizeCategorySelection(["solo", "food", "rest", "market"], cats)).toEqual([
      { type: "group", parentId: "food", ids: ["food", "rest", "market"] },
      { type: "single", id: "solo" },
    ]);
  });
  it("un grupo parcial queda en chips individuales", () => {
    expect(summarizeCategorySelection(["food", "rest"], cats)).toEqual([
      { type: "single", id: "food" },
      { type: "single", id: "rest" },
    ]);
  });
  it("un padre solo (p. ej. desde la URL) es un chip individual", () => {
    expect(summarizeCategorySelection(["food"], cats)).toEqual([{ type: "single", id: "food" }]);
  });
});
