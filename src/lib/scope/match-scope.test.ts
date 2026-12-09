import { describe, expect, it } from "vitest";
import { accountMatchesScope, scopeSwitchDiscriminates, scopeToResetWhenHidden } from "./match-scope";

describe("accountMatchesScope", () => {
  it("'all' incluye cualquier visibilidad", () => {
    expect(accountMatchesScope("private", "all")).toBe(true);
    expect(accountMatchesScope("household", "all")).toBe(true);
    expect(accountMatchesScope("custom", "all")).toBe(true);
  });

  it("'personal' solo incluye private", () => {
    expect(accountMatchesScope("private", "personal")).toBe(true);
    expect(accountMatchesScope("household", "personal")).toBe(false);
    expect(accountMatchesScope("custom", "personal")).toBe(false);
  });

  it("'household' excluye private, incluye household y custom", () => {
    expect(accountMatchesScope("private", "household")).toBe(false);
    expect(accountMatchesScope("household", "household")).toBe(true);
    expect(accountMatchesScope("custom", "household")).toBe(true);
  });
});

describe("scopeSwitchDiscriminates", () => {
  it("oculto con un solo miembro aunque haya cuentas privadas", () => {
    expect(scopeSwitchDiscriminates(1, ["private"])).toBe(false);
  });
  it("oculto mientras cargan las cuentas", () => {
    expect(scopeSwitchDiscriminates(2, undefined)).toBe(false);
  });
  it("oculto si todo es household (o no hay cuentas)", () => {
    expect(scopeSwitchDiscriminates(2, ["household", "household"])).toBe(false);
    expect(scopeSwitchDiscriminates(2, [])).toBe(false);
  });
  it("visible con 2+ miembros y alguna cuenta private", () => {
    expect(scopeSwitchDiscriminates(2, ["household", "private"])).toBe(true);
    expect(scopeSwitchDiscriminates(3, ["custom", "private"])).toBe(true);
  });
  it("oculto con solo household + custom: custom cae en Compartido y Personal queda vacío", () => {
    expect(scopeSwitchDiscriminates(3, ["custom"])).toBe(false);
    expect(scopeSwitchDiscriminates(2, ["household", "custom"])).toBe(false);
  });
});

describe("scopeToResetWhenHidden", () => {
  it("pasa a 'all' si el switch está oculto y el scope filtra", () => {
    expect(scopeToResetWhenHidden("personal", true, false)).toBe("all");
    expect(scopeToResetWhenHidden("household", true, false)).toBe("all");
  });
  it("no toca nada si ya es 'all', si discrimina o si todavía carga", () => {
    expect(scopeToResetWhenHidden("all", true, false)).toBeNull();
    expect(scopeToResetWhenHidden("personal", true, true)).toBeNull();
    expect(scopeToResetWhenHidden("personal", false, false)).toBeNull();
  });
});
