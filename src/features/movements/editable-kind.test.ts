import { describe, expect, it } from "vitest";
import { isEditableKind } from "./editable-kind";

describe("isEditableKind", () => {
  it("gastos, ingresos y transferencias se editan", () => {
    expect(isEditableKind("expense")).toBe(true);
    expect(isEditableKind("income")).toBe(true);
    expect(isEditableKind("transfer")).toBe(true);
  });

  it("un ajuste no se edita: el flujo de edición lo convertía en gasto", () => {
    expect(isEditableKind("adjustment")).toBe(false);
  });

  it("una operación de inversión se edita desde Inversiones", () => {
    expect(isEditableKind("investing")).toBe(false);
  });
});
