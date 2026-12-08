import { describe, expect, it } from "vitest";
import { gateDecision } from "./gate-decision";

describe("gateDecision", () => {
  it("con sesión y household deja pasar", () => {
    expect(gateDecision({ ready: true, hasHousehold: true, userId: "u-1", demo: false })).toEqual({ blocked: false, orphanDemo: false });
  });

  it("sin sesión (fuera del demo) bloquea", () => {
    expect(gateDecision({ ready: true, hasHousehold: true, userId: null, demo: false }).blocked).toBe(true);
  });

  it("demo con household deja pasar sin sesión", () => {
    expect(gateDecision({ ready: true, hasHousehold: true, userId: null, demo: true })).toEqual({ blocked: false, orphanDemo: false });
  });

  it("cookie de demo sin household bloquea y se marca huérfano (antes: pantalla en blanco)", () => {
    expect(gateDecision({ ready: true, hasHousehold: false, userId: null, demo: true })).toEqual({ blocked: true, orphanDemo: true });
  });

  it("mientras carga no bloquea nada", () => {
    expect(gateDecision({ ready: false, hasHousehold: false, userId: undefined, demo: true }).blocked).toBe(false);
  });
});
