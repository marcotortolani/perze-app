export interface RadarGeometryInput {
  value: number;
  /** Texto de la etiqueta del eje; se usa solo para estimar su ancho. */
  label?: string;
}

export interface RadarGeometryOptions {
  width: number;
  height: number;
  /** Fracción del lado menor (mitad) que ocupa el radio exterior; el resto queda para las etiquetas. */
  radiusRatio: number;
  /** Distancia entre el vértice del eje y su etiqueta. */
  labelOffset: number;
  /** Cantidad de anillos concéntricos de la grilla. */
  rings: number;
  /** Ancho estimado por carácter de la etiqueta (≈ 0.6 × fontSize). */
  charWidth?: number;
  /** Alto de la caja de la etiqueta. */
  labelHeight?: number;
}

export interface RadarLabelBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface RadarPoint {
  x: number;
  y: number;
  /** Distancia al centro, ya escalada. */
  r: number;
}

export interface RadarAxis {
  /** Extremo del eje (a radio completo). */
  x: number;
  y: number;
  labelX: number;
  labelY: number;
  anchor: "start" | "middle" | "end";
  /** Caja estimada de la etiqueta, para garantizar que cae dentro del viewBox. */
  box: RadarLabelBox;
}

export interface RadarRing {
  radius: number;
  path: string;
}

export interface RadarGeometry {
  cx: number;
  cy: number;
  radius: number;
  points: RadarPoint[];
  axes: RadarAxis[];
  rings: RadarRing[];
  polygonPath: string;
}

const EMPTY: RadarGeometry = { cx: 0, cy: 0, radius: 0, points: [], axes: [], rings: [], polygonPath: "" };

/** Una cifra por vértice con 2 decimales: suficiente para SVG y estable para tests. */
const fmt = (n: number) => n.toFixed(2);

function closedPath(vertices: ReadonlyArray<{ x: number; y: number }>): string {
  return `${vertices.map((v, i) => `${i ? "L" : "M"}${fmt(v.x)} ${fmt(v.y)}`).join(" ")} Z`;
}

/**
 * Geometría pura del radar: sin React ni DOM. El primer eje apunta arriba
 * y los demás giran en sentido horario. La escala es lineal contra el
 * máximo de la serie (el mayor toca el radio exterior); negativos y
 * valores no finitos caen al centro. Con menos de 3 ejes no hay polígono.
 */
export function radarGeometry(data: ReadonlyArray<RadarGeometryInput>, opts: RadarGeometryOptions): RadarGeometry {
  const n = data.length;
  if (n < 3) return EMPTY;

  const cx = opts.width / 2;
  const cy = opts.height / 2;
  const charWidth = opts.charWidth ?? 0;
  const labelHeight = opts.labelHeight ?? 0;
  const angleOf = (i: number) => -Math.PI / 2 + (i / n) * 2 * Math.PI;
  // El radio se achica lo necesario para que ninguna etiqueta se salga del viewBox.
  let radius = (Math.min(opts.width, opts.height) / 2) * opts.radiusRatio;
  data.forEach((d, i) => {
    const w = (d.label?.length ?? 0) * charWidth;
    const cos = Math.cos(angleOf(i));
    const sin = Math.sin(angleOf(i));
    if (Math.abs(cos) > 0.01) radius = Math.min(radius, (opts.width / 2 - w) / Math.abs(cos) - opts.labelOffset);
    if (Math.abs(sin) > 0.01) radius = Math.min(radius, (opts.height / 2 - labelHeight / 2) / Math.abs(sin) - opts.labelOffset);
  });
  radius = Math.max(radius, 0);
  const safe = data.map((d) => (Number.isFinite(d.value) && d.value > 0 ? d.value : 0));
  const max = Math.max(...safe);
  const at = (i: number, r: number) => {
    const angle = angleOf(i);
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  };

  const points = safe.map((v, i): RadarPoint => {
    const r = max > 0 ? (v / max) * radius : 0;
    return { ...at(i, r), r };
  });

  const axes = data.map((d, i): RadarAxis => {
    const end = at(i, radius);
    const label = at(i, radius + opts.labelOffset);
    // Tolerancia para que los ejes casi verticales no queden anclados a un lado.
    const dx = label.x - cx;
    const anchor = Math.abs(dx) < 0.5 ? "middle" : dx > 0 ? "start" : "end";
    const w = (d.label?.length ?? 0) * charWidth;
    const x0 = anchor === "start" ? label.x : anchor === "end" ? label.x - w : label.x - w / 2;
    const box = { x0, x1: x0 + w, y0: label.y - labelHeight / 2, y1: label.y + labelHeight / 2 };
    return { x: end.x, y: end.y, labelX: label.x, labelY: label.y, anchor, box };
  });

  const rings = Array.from({ length: opts.rings }, (_, k): RadarRing => {
    const ringRadius = (radius * (k + 1)) / opts.rings;
    return { radius: ringRadius, path: closedPath(data.map((_, i) => at(i, ringRadius))) };
  });

  return { cx, cy, radius, points, axes, rings, polygonPath: closedPath(points) };
}
