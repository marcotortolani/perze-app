import { afterEach, describe, expect, it, vi } from "vitest";
import { todayIso } from "./today";
import { addDaysIso, canGoToMonth, isDateAllowed, isFutureDate, maxAllowedIso, shiftMonth, stripDays, toNoonUtcIso } from "./capture-date";

afterEach(() => {
  vi.useRealTimers();
});

describe("capture-date", () => {
  it("el tope es hoy + 31 días, cruzando mes y año", () => {
    expect(maxAllowedIso("2026-12-02")).toBe("2027-01-02");
    expect(maxAllowedIso("2026-01-31")).toBe("2026-03-03");
  });

  it("addDaysIso no se corre por huso horario en el borde de mes", () => {
    expect(addDaysIso("2026-08-01", -1)).toBe("2026-07-31");
    expect(addDaysIso("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("acepta pasado sin límite y futuro hasta el tope inclusive", () => {
    expect(isDateAllowed("1999-05-10", "2026-12-02")).toBe(true);
    expect(isDateAllowed("2027-01-02", "2026-12-02")).toBe(true);
    expect(isDateAllowed("2027-01-03", "2026-12-02")).toBe(false);
  });

  it("isFutureDate es estricto: hoy no es futuro", () => {
    expect(isFutureDate("2026-12-02", "2026-12-02")).toBe(false);
    expect(isFutureDate("2026-12-03", "2026-12-02")).toBe(true);
  });

  it("guarda la fecha a mediodía UTC", () => {
    expect(toNoonUtcIso("2026-12-02")).toBe("2026-12-02T12:00:00.000Z");
  });

  it("la tira es ±3 días de hoy cuando la elegida está adentro", () => {
    const days = stripDays("2026-12-03", "2026-12-02");
    expect(days).toHaveLength(7);
    expect(days[0]).toBe("2026-11-29");
    expect(days[6]).toBe("2026-12-05");
  });

  it("si la elegida cae fuera, la tira la suma ordenada y conserva hoy", () => {
    const far = stripDays("2026-10-01", "2026-12-02");
    expect(far).toHaveLength(8);
    expect(far[0]).toBe("2026-10-01");
    expect(far).toContain("2026-12-02");
    const future = stripDays("2027-01-02", "2026-12-02");
    expect(future[future.length - 1]).toBe("2027-01-02");
  });

  it("shiftMonth cruza el año", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("no se puede navegar a un mes completamente fuera del rango", () => {
    expect(canGoToMonth("2027-01", "2026-12-02")).toBe(true);
    expect(canGoToMonth("2027-02", "2026-12-02")).toBe(false);
    expect(canGoToMonth("2001-01", "2026-12-02")).toBe(true);
  });

  it("a las 23:30 en Montevideo (02:30Z del día siguiente) hoy sigue siendo el día local", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T02:30:00.000Z"));
    const today = todayIso("America/Montevideo");
    expect(today).toBe("2026-12-02");
    expect(maxAllowedIso(today)).toBe("2027-01-02");
    expect(isFutureDate("2026-12-03", today)).toBe(true);
    expect(toNoonUtcIso(today)).toBe("2026-12-02T12:00:00.000Z");
  });
});
