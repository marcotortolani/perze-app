import { describe, expect, it } from "vitest";
import { radarGeometry } from "./radar-geometry";

const SIZE = { width: 300, height: 200, radiusRatio: 0.7, labelOffset: 14, rings: 4 };
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 5);

describe("radarGeometry", () => {
  it("devuelve geometría vacía con menos de 3 ejes", () => {
    const g = radarGeometry([{ value: 1 }, { value: 2 }], SIZE);
    expect(g.points).toEqual([]);
    expect(g.axes).toEqual([]);
    expect(g.rings).toEqual([]);
  });

  it("centra el radar y limita el radio por el lado menor", () => {
    const g = radarGeometry([{ value: 1 }, { value: 1 }, { value: 1 }], SIZE);
    expect(g.cx).toBe(150);
    expect(g.cy).toBe(100);
    close(g.radius, 70); // min(300, 200) / 2 * 0.7
  });

  it("el primer eje apunta arriba y los siguientes giran en sentido horario", () => {
    const g = radarGeometry([{ value: 4 }, { value: 4 }, { value: 4 }, { value: 4 }], SIZE);
    close(g.points[0]!.x, 150);
    close(g.points[0]!.y, 30);
    close(g.points[1]!.x, 220);
    close(g.points[1]!.y, 100);
    close(g.points[2]!.x, 150);
    close(g.points[2]!.y, 170);
    close(g.points[3]!.x, 80);
    close(g.points[3]!.y, 100);
  });

  it("escala cada valor contra el máximo: el mayor toca el radio, el resto proporcional", () => {
    const g = radarGeometry([{ value: 100 }, { value: 50 }, { value: 0 }], SIZE);
    close(g.points[0]!.r, 70);
    close(g.points[1]!.r, 35);
    close(g.points[2]!.r, 0);
  });

  it("valores negativos o NaN no sacan el punto del centro hacia afuera", () => {
    const g = radarGeometry([{ value: 10 }, { value: -5 }, { value: Number.NaN }], SIZE);
    close(g.points[1]!.r, 0);
    close(g.points[2]!.r, 0);
  });

  it("con todos los valores en cero no divide por cero", () => {
    const g = radarGeometry([{ value: 0 }, { value: 0 }, { value: 0 }], SIZE);
    for (const p of g.points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it("genera anillos concéntricos equiespaciados hasta el radio completo", () => {
    const g = radarGeometry([{ value: 1 }, { value: 1 }, { value: 1 }], SIZE);
    expect(g.rings).toHaveLength(4);
    close(g.rings[0]!.radius, 17.5);
    close(g.rings[3]!.radius, 70);
    expect(g.rings[3]!.path.startsWith("M")).toBe(true);
    expect(g.rings[3]!.path.endsWith("Z")).toBe(true);
  });

  it("arma el path del polígono cerrado con un vértice por eje", () => {
    const g = radarGeometry([{ value: 1 }, { value: 1 }, { value: 1 }], SIZE);
    expect(g.polygonPath.match(/[ML]/g)).toHaveLength(3);
    expect(g.polygonPath.endsWith("Z")).toBe(true);
  });

  it("ubica las etiquetas fuera del radio, ancladas según el lado", () => {
    const g = radarGeometry([{ value: 1 }, { value: 1 }, { value: 1 }, { value: 1 }], SIZE);
    expect(g.axes[0]!.anchor).toBe("middle");
    expect(g.axes[1]!.anchor).toBe("start");
    expect(g.axes[3]!.anchor).toBe("end");
    close(g.axes[1]!.labelX, 150 + 70 + 14);
    close(g.axes[0]!.labelY, 100 - 70 - 14);
  });

  it("mantiene las cajas de las etiquetas largas dentro del viewBox", () => {
    const labels = ["Supermercado", "Transporte", "Entretenimiento", "Salud", "Otros", "Alquiler y servicios"];
    const g = radarGeometry(labels.map((label, i) => ({ label, value: i + 1 })), { ...SIZE, width: 320, height: 240, charWidth: 6.6, labelHeight: 14 });
    for (const a of g.axes) {
      expect(a.box.x0).toBeGreaterThanOrEqual(0);
      expect(a.box.x1).toBeLessThanOrEqual(320);
      expect(a.box.y0).toBeGreaterThanOrEqual(0);
      expect(a.box.y1).toBeLessThanOrEqual(240);
    }
    expect(g.radius).toBeGreaterThan(0);
  });
});
