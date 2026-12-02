import { describe, expect, it } from "vitest";
import { mergeMessages, pickMessages } from "./segment-messages";

const base = {
  a: { x: "ax", y: { deep: "ay" } },
  b: { z: "bz" },
  c: "cc",
};

describe("pickMessages", () => {
  it("copia un namespace entero", () => {
    expect(pickMessages(base, ["a"])).toEqual({ a: base.a });
  });

  it("copia una sub-ruta sin arrastrar a sus hermanas", () => {
    expect(pickMessages(base, ["a.y"])).toEqual({ a: { y: { deep: "ay" } } });
  });

  it("ignora rutas inexistentes", () => {
    expect(pickMessages(base, ["nope", "a.nope.deep"])).toEqual({});
  });

  it("combina rutas que comparten ancestro", () => {
    expect(pickMessages(base, ["a.x", "a.y"])).toEqual({ a: base.a });
  });

  it("no muta la entrada ni comparte referencias", () => {
    const snapshot = structuredClone(base);
    const picked = pickMessages(base, ["a"]);
    expect(base).toEqual(snapshot);
    expect(picked.a).not.toBe(base.a);
  });
});

describe("mergeMessages", () => {
  it("fusiona en profundidad y gana el hijo", () => {
    const merged = mergeMessages(
      { a: { x: "padre", y: "padre" }, b: "padre" },
      { a: { x: "hijo", w: "hijo" }, c: "hijo" },
    );
    expect(merged).toEqual({
      a: { x: "hijo", y: "padre", w: "hijo" },
      b: "padre",
      c: "hijo",
    });
  });

  it("no muta ninguna de las dos entradas", () => {
    const parent = { a: { x: "1" } };
    const child = { a: { y: "2" } };
    const ps = structuredClone(parent);
    const cs = structuredClone(child);
    mergeMessages(parent, child);
    expect(parent).toEqual(ps);
    expect(child).toEqual(cs);
  });
});
