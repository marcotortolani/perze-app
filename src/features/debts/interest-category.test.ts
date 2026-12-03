import { describe, expect, it } from "vitest";
import es from "../../../messages/es.json";
import en from "../../../messages/en.json";
import pt from "../../../messages/pt.json";
import { INTEREST_CATEGORY_LABELS } from "./interest-category";

describe("INTEREST_CATEGORY_LABELS", () => {
  it("coincide con debtPayment.interestCategoryName de los tres catálogos", () => {
    expect([...INTEREST_CATEGORY_LABELS]).toEqual([es, en, pt].map((m) => m.debtPayment.interestCategoryName));
  });
});
