import { describe, expect, it } from "vitest";
import es from "../../../messages/es.json";
import en from "../../../messages/en.json";
import pt from "../../../messages/pt.json";
import { INVOICE_INCOME_CATEGORY_LABELS } from "./ensure-invoice-income-category";

describe("INVOICE_INCOME_CATEGORY_LABELS", () => {
  it("coincide con invoicing.incomeCategoryName de es, en y pt", () => {
    expect([...INVOICE_INCOME_CATEGORY_LABELS]).toEqual([es, en, pt].map((m) => m.invoicing.incomeCategoryName));
  });
});
