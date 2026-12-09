import { describe, expect, it } from "vitest";
import { summarizeAccountFilter, summarizeCategoryFilter } from "./filter-summary";

const cat = (id: string, parentId: string | null) => ({ id, parentId });
const categories = [cat("food", null), cat("super", "food"), cat("rest", "food"), cat("rent", null)];
const label = (id: string) => id.toUpperCase();

describe("summarizeCategoryFilter (#124)", () => {
  it("sin selección no hay filtro", () => {
    expect(summarizeCategoryFilter([], categories, label)).toEqual({ kind: "none" });
  });
  it("un grupo completo (padre + hijas) es 'Comida · todas'", () => {
    expect(summarizeCategoryFilter(["food", "super", "rest"], categories, label)).toEqual({ kind: "group", label: "FOOD" });
  });
  it("una sola subcategoría", () => {
    expect(summarizeCategoryFilter(["super"], categories, label)).toEqual({ kind: "single", label: "SUPER" });
  });
  it("un grupo parcial cuenta cada hija suelta", () => {
    expect(summarizeCategoryFilter(["super", "rest"], categories, label)).toEqual({ kind: "count", count: 2 });
  });
  it("el grupo completo cuenta como uno más otra categoría", () => {
    expect(summarizeCategoryFilter(["food", "super", "rest", "rent"], categories, label)).toEqual({ kind: "count", count: 2 });
  });
});

const acc = (id: string, currencyCode: string) => ({ id, currencyCode });
const accounts = [acc("a1", "UYU"), acc("a2", "UYU"), acc("u1", "USD")];

describe("summarizeAccountFilter (#124)", () => {
  it("sin selección no hay filtro", () => {
    expect(summarizeAccountFilter([], accounts, label)).toEqual({ kind: "none" });
  });
  it("todas las cuentas de una moneda con 2+ cuentas es 'UYU · todas'", () => {
    expect(summarizeAccountFilter(["a1", "a2"], accounts, label)).toEqual({ kind: "group", label: "UYU" });
  });
  it("una moneda con una sola cuenta se muestra como la cuenta", () => {
    expect(summarizeAccountFilter(["u1"], accounts, label)).toEqual({ kind: "single", label: "U1" });
  });
  it("una cuenta de un grupo de dos", () => {
    expect(summarizeAccountFilter(["a1"], accounts, label)).toEqual({ kind: "single", label: "A1" });
  });
  it("varias cuentas sueltas", () => {
    expect(summarizeAccountFilter(["a1", "u1"], accounts, label)).toEqual({ kind: "count", count: 2 });
  });
});
