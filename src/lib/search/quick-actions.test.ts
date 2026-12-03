import { describe, expect, it } from "vitest";
import { moduleQuickActions } from "./quick-actions";

describe("moduleQuickActions", () => {
  it("sin módulos no hay atajos de módulo", () => {
    expect(moduleQuickActions([])).toEqual([]);
  });

  it("Facturación aparece solo con el módulo encendido, y apunta a /invoices", () => {
    expect(moduleQuickActions(["budgets"]).map((a) => a.id)).not.toContain("invoicing");
    expect(moduleQuickActions(["invoicing"])).toEqual([{ id: "invoicing", labelKey: "morePage.invoicing", route: "/invoices" }]);
  });

  it("mantiene el orden de /more con todos encendidos", () => {
    const ids = moduleQuickActions(["family", "invoicing", "budgets", "goals", "recurring", "debts", "investments"]).map((a) => a.id);
    expect(ids).toEqual(["budgets", "goals", "recurring", "debts", "investments", "invoicing", "family"]);
  });
});
