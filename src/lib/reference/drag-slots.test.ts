import { describe, expect, it } from "vitest";
import { closestSlot, slotOffset } from "./drag-slots";

const list = [
  { left: 0, top: 0, width: 300, height: 56 },
  { left: 0, top: 56, width: 300, height: 96 },
  { left: 0, top: 152, width: 300, height: 56 },
];
/** Dos columnas: 0 1 / 2 3. */
const grid = [0, 1, 2, 3].map((i) => ({ left: (i % 2) * 100, top: Math.floor(i / 2) * 80, width: 90, height: 70 }));

describe("closestSlot", () => {
  it("un recorrido corto se queda en su lugar", () => {
    expect(closestSlot(list, 0, { dx: 0, dy: 20 })).toBe(0);
  });
  it("pasado el final de la lista es el último lugar, y antes del principio el primero", () => {
    expect(closestSlot(list, 0, { dx: 0, dy: 900 })).toBe(2);
    expect(closestSlot(list, 2, { dx: 0, dy: -900 })).toBe(0);
  });
  it("en la grilla cuenta el desplazamiento en los dos ejes", () => {
    expect(closestSlot(grid, 0, { dx: 95, dy: 0 })).toBe(1);
    expect(closestSlot(grid, 0, { dx: 95, dy: 75 })).toBe(3);
  });
});

describe("slotOffset", () => {
  it("en la lista, los del medio se corren el alto de la fila levantada y el resto no se mueve", () => {
    expect(slotOffset(list, 0, 1, 0, "list")).toEqual({ dx: 0, dy: 96 });
    expect(slotOffset(list, 2, 1, 0, "list")).toEqual({ dx: 0, dy: 0 });
    expect(slotOffset(list, 2, 1, 2, "list")).toEqual({ dx: 0, dy: -96 });
  });
  it("en la grilla, el primero de una fila pasa al final de la anterior", () => {
    expect(slotOffset(grid, 2, 0, 3, "grid")).toEqual({ dx: 100, dy: -80 });
  });
});
