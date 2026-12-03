import { describe, expect, it } from "vitest";
import { undoAccess } from "./undo-access";

const members = [
  { profileId: "ana", displayName: "Ana" },
  { profileId: "beto", displayName: "Beto" },
];
const legs = [{ createdBy: "ana" }, { createdBy: "ana" }];

describe("undoAccess — C11 (opción A)", () => {
  it("quien cobró puede deshacer", () => {
    expect(undoAccess(legs, { userId: "ana", role: "member" }, members)).toEqual({ allowed: true, collectorNames: [] });
  });

  it("owner y admin pueden aunque no hayan cobrado", () => {
    expect(undoAccess(legs, { userId: "beto", role: "owner" }, members).allowed).toBe(true);
    expect(undoAccess(legs, { userId: "beto", role: "admin" }, members).allowed).toBe(true);
  });

  it("otro miembro no puede y se nombra a quien sí", () => {
    expect(undoAccess(legs, { userId: "beto", role: "member" }, members)).toEqual({ allowed: false, collectorNames: ["Ana"] });
  });

  it("un viewer nunca puede, ni siquiera sobre sus propias patas", () => {
    expect(undoAccess([{ createdBy: "beto" }], { userId: "beto", role: "viewer" }, members).allowed).toBe(false);
  });

  it("si cobraron dos personas, se nombran las dos", () => {
    const mixed = [{ createdBy: "ana" }, { createdBy: "beto" }];
    expect(undoAccess(mixed, { userId: "cami", role: "member" }, [...members, { profileId: "cami", displayName: "Cami" }]).collectorNames).toEqual(["Ana", "Beto"]);
  });

  it("sin actor conocido no se ofrece nada", () => {
    expect(undoAccess(legs, null, members)).toEqual({ allowed: false, collectorNames: [] });
  });

  it("un autor que ya no es miembro no rompe: simplemente no se nombra", () => {
    expect(undoAccess([{ createdBy: "fantasma" }], { userId: "beto", role: "member" }, members)).toEqual({ allowed: false, collectorNames: [] });
  });
});
