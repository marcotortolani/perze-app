import { describe, expect, it } from "vitest";
import { periodStartFor } from "./calendar-scope";
import { effectiveDateRange } from "./effective-date-range";

const now = new Date("2026-07-15T12:00:00");
const range = (query: string, preset: Parameters<typeof effectiveDateRange>[0]["preset"] = "this-month", periodStartDay = 1) =>
  effectiveDateRange({ params: new URLSearchParams(query), preset, now, periodStartDay });

const FROM = "2026-03-03T03:00:00.000Z";
const TO = "2026-06-21T03:00:00.000Z";

describe("effectiveDateRange", () => {
  it("custom range wins over the preset, with optional ends", () => {
    expect(range(`range=custom&from=${FROM}&to=${TO}`)).toEqual({ from: FROM, to: TO });
    expect(range(`range=custom&to=${TO}`)).toEqual({ to: TO });
    expect(range(`range=custom&from=${FROM}`)).toEqual({ from: FROM });
  });

  it("from/to without range=custom wins over the preset", () => {
    expect(range(`from=${FROM}&to=${TO}`, "last-month")).toEqual({ from: FROM, to: TO });
    expect(range(`from=${FROM}`, "last-month")).toEqual({ from: FROM });
  });

  it("falls back to the preset, honoring the household closing day", () => {
    expect(range("", "last-month", 25)).toEqual(periodStartFor("last-month", now, 25));
    expect(range("", "all")).toEqual({});
  });

  it("a lone `to` without range=custom is ignored, as the list always did", () => {
    expect(range(`to=${TO}`, "this-month")).toEqual(periodStartFor("this-month", now, 1));
  });

  it("range=custom without any end falls back to the preset", () => {
    expect(range("range=custom", "last-7")).toEqual(periodStartFor("last-7", now, 1));
  });
});
