import { describe, expect, it } from "vitest";
import { dayRangeFromParams, dayRangeToParams, formatDayRange, formatDayWithYear, orderDayRange, withEdge } from "./custom-range";

const open = { since: (d: string) => `From ${d}`, until: (d: string) => `Until ${d}` };

describe("orderDayRange / withEdge (#123)", () => {
  it("deja un rango ordenado como está", () => {
    expect(orderDayRange("2026-03-03", "2026-06-20")).toEqual({ from: "2026-03-03", to: "2026-06-20" });
  });
  it("invierte un Hasta anterior al Desde", () => {
    expect(orderDayRange("2026-06-20", "2026-03-03")).toEqual({ from: "2026-03-03", to: "2026-06-20" });
  });
  it("el primer extremo elegido deja el otro abierto", () => {
    expect(withEdge(null, "from", "2026-03-03")).toEqual({ from: "2026-03-03", to: null });
    expect(withEdge(null, "to", "2026-03-03")).toEqual({ from: null, to: "2026-03-03" });
  });
  it("armar Desde y después Hasta conserva los dos", () => {
    const first = withEdge(null, "from", "2026-03-03");
    expect(withEdge(first, "to", "2026-06-20")).toEqual({ from: "2026-03-03", to: "2026-06-20" });
  });
  it("un extremo que pasa al otro invierte el rango", () => {
    expect(withEdge({ from: "2026-03-03", to: "2026-06-20" }, "from", "2026-07-01")).toEqual({ from: "2026-06-20", to: "2026-07-01" });
  });
  it("Desde = Hasta es un rango de un día válido", () => {
    expect(withEdge({ from: "2026-03-03", to: null }, "to", "2026-03-03")).toEqual({ from: "2026-03-03", to: "2026-03-03" });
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
  it("un extremo abierto no escribe su param", () => {
    expect(dayRangeToParams({ from: "2026-03-03", to: null })).toEqual({ from: "2026-03-03T03:00:00.000Z" });
    expect(dayRangeToParams({ from: null, to: "2026-03-03" })).toEqual({ to: "2026-03-04T03:00:00.000Z" });
  });
  it("rechaza días inexistentes y rangos vacíos", () => {
    expect(dayRangeToParams({ from: "2026-02-31", to: "2026-03-03" })).toBeNull();
    expect(dayRangeToParams({ from: "nope", to: null })).toBeNull();
    expect(dayRangeToParams({ from: null, to: null })).toBeNull();
  });
  it("ida y vuelta, también con un solo día y con extremos abiertos", () => {
    for (const range of [
      { from: "2026-03-03", to: "2026-06-20" },
      { from: "2026-03-03", to: "2026-03-03" },
      { from: "2026-03-03", to: null },
      { from: null, to: "2026-06-20" },
    ]) {
      const params = dayRangeToParams(range)!;
      expect(dayRangeFromParams(params.from, params.to)).toEqual(range);
    }
  });
  it("parseo de URL: sin params o con basura no hay rango; con un extremo legible, queda abierto el otro", () => {
    expect(dayRangeFromParams(null, undefined)).toBeNull();
    expect(dayRangeFromParams("garbage", "garbage")).toBeNull();
    expect(dayRangeFromParams("garbage", "2026-06-21T03:00:00.000Z")).toEqual({ from: null, to: "2026-06-20" });
  });
  it("parseo de URL: extremos invertidos se ordenan", () => {
    expect(dayRangeFromParams("2026-06-21T03:00:00.000Z", "2026-03-03T03:00:00.000Z")).toEqual({ from: "2026-03-02", to: "2026-06-21" });
  });
});

describe("formatDayRange (#123)", () => {
  it("sin año si los dos extremos son del año en curso", () => {
    expect(formatDayRange("en", { from: "2026-03-03", to: "2026-06-20" }, 2026, open)).toBe("Mar 3 – Jun 20");
  });
  it("con año en los dos extremos si alguno no es del año en curso", () => {
    expect(formatDayRange("en", { from: "2025-11-03", to: "2026-06-20" }, 2026, open)).toBe("Nov 3 2025 – Jun 20 2026");
  });
  it("un extremo abierto usa sus palabras", () => {
    expect(formatDayRange("en", { from: "2026-03-03", to: null }, 2026, open)).toBe("From Mar 3");
    expect(formatDayRange("en", { from: null, to: "2025-06-20" }, 2026, open)).toBe("Until Jun 20 2025");
  });
  it("una fila Desde/Hasta lleva año solo si no es el actual", () => {
    expect(formatDayWithYear("en", "2026-03-03", 2026)).toBe("Mar 3");
    expect(formatDayWithYear("en", "2025-03-03", 2026)).toBe("Mar 3 2025");
  });
});
