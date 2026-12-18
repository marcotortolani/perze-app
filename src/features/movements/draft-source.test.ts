import { describe, expect, it } from "vitest";
import es from "../../../messages/es.json";
import { DRAFT_SOURCE_KEY } from "./draft-source";

describe("DRAFT_SOURCE_KEY", () => {
  it("cada origen apunta a una etiqueta existente en es.json", () => {
    for (const key of Object.values(DRAFT_SOURCE_KEY)) {
      const leaf = key.replace("transactions.review.source.", "");
      expect((es.transactions.review.source as Record<string, string>)[leaf]).toBeTruthy();
    }
  });

  it("atajo, OCR y MCP se rotulan distinto de manual", () => {
    const s = es.transactions.review.source;
    expect(new Set([s.manual, s.shortcut, s.ocr, s.mcp]).size).toBe(4);
  });
});
