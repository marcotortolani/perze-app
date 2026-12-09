import { describe, expect, it } from "vitest";
import { dayRangeFromParams, dayRangeToParams, formatDayRange, formatDayWithYear, orderDayRange } from "./custom-range";

describe("orderDayRange (#123)", () => {
  it("deja un rango ordenado como está", () => {
    expect(orderDayRange("2026-03-03", "2026-06-20")).toEqual({ from: "2026-03-03", to: "2026-06-20" });
  });
  it("invierte un Hasta anterior al Desde", () => {
    expect(orderDayRange("2026-06-20", "2026-03-03")).toEqual({ from: "2026-03-03", to: "2026-06-20" });
  });
  it("acepta un solo día", () => {
    expect(orderDayRange("2026-03-03", "2026-03-03")).toEqual({ from: "2026-03-03", to: "2026-03-03" });
  });
});

describe("dayRangeToParams / dayRangeFromParams (#123)", () => {
  it("el límite superior es la medianoche local del día siguiente (UTC−3)", () => {
    expect(dayRangeToParams({ from: "2026-03-03", to: "2026-06-20" })).toEqual({ from: "2026-03-03T03:00:00.000Z", to: "2026-06-21T03:00:00.000Z" });
  });
  it("cruza el fin de año sin caso especial", () => {
    expect(dayRangeToParams({ from: "2026-12-01", to: "2026-12-31" })?.to).toBe("2027-01-01T03:00:00.000Z");
  });
  it("invierte si llegan al revés", () => {
    expect(dayRangeToParams({ from: "2026-06-20", to: "2026-03-03" })).toEqual(dayRangeToParams({ from: "2026-03-03", to: "2026-06-20" }));
  });
  it("rechaza días inexistentes", () => {
    expect(dayRangeToParams({ from: "2026-02-31", to: "2026-03-03" })).toBeNull();
    expect(dayRangeToParams({ from: "nope", to: "2026-03-03" })).toBeNull();
  });
  it("ida y vuelta", () => {
    const range = { from: "2026-03-03", to: "2026-06-20" };
    const params = dayRangeToParams(range)!;
    expect(dayRangeFromParams(params.from, params.to)).toEqual(range);
  });
  it("un solo día", () => {
    const params = dayRangeToParams({ from: "2026-03-03", to: "2026-03-03" })!;
    expect(dayRangeFromParams(params.from, params.to)).toEqual({ from: "2026-03-03", to: "2026-03-03" });
  });
  it("parseo de URL: faltantes, basura, invertidos o fuera de medianoche dan null", () => {
    expect(dayRangeFromParams(null, "2026-06-21T03:00:00.000Z")).toBeNull();
    expect(dayRangeFromParams("2026-03-03T03:00:00.000Z", undefined)).toBeNull();
    expect(dayRangeFromParams("garbage", "garbage")).toBeNull();
    expect(dayRangeFromParams("2026-06-21T03:00:00.000Z", "2026-03-03T03:00:00.000Z")).toBeNull();
    expect(dayRangeFromParams("2026-03-03T10:00:00.000Z", "2026-06-21T03:00:00.000Z")).toBeNull();
  });
});

describe("formatDayRange (#123)", () => {
  it("sin año si los dos extremos son del año en curso", () => {
    const label = formatDayRange("en", { from: "2026-03-03", to: "2026-06-20" }, 2026);
    expect(label).toBe("Mar 3 – Jun 20");
  });
  it("con año en los dos extremos si alguno no es del año en curso", () => {
    const label = formatDayRange("en", { from: "2025-11-03", to: "2026-06-20" }, 2026);
    expect(label).toBe("Nov 3 2025 – Jun 20 2026");
  });
  it("una fila Desde/Hasta lleva año solo si no es el actual", () => {
    expect(formatDayWithYear("en", "2026-03-03", 2026)).toBe("Mar 3");
    expect(formatDayWithYear("en", "2025-03-03", 2026)).toBe("Mar 3 2025");
  });
});
