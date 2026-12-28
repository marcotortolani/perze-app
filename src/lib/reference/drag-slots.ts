/** Caja de un ítem medida al levantar la fila, en el orden de la lista. */
export interface Slot {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Offset {
  dx: number;
  dy: number;
}

/** Índice del lugar cuyo centro queda más cerca del ítem `from` desplazado `offset`. */
export function closestSlot(slots: readonly Slot[], from: number, offset: Offset): number {
  const moving = slots[from];
  if (!moving) return from;
  const x = moving.left + moving.width / 2 + offset.dx;
  const y = moving.top + moving.height / 2 + offset.dy;
  const distances = slots.map((s) => Math.hypot(s.left + s.width / 2 - x, s.top + s.height / 2 - y));
  return distances.indexOf(Math.min(...distances));
}

/** Cuánto se corre el ítem `index` para hacerle lugar al que va de `from` a `to`. */
export function slotOffset(slots: readonly Slot[], index: number, from: number, to: number, layout: "list" | "grid"): Offset {
  const step = index > from && index <= to ? -1 : index < from && index >= to ? 1 : 0;
  const own = slots[index];
  const moving = slots[from];
  const next = slots[index + step];
  if (step === 0 || !own || !moving || !next) return { dx: 0, dy: 0 };
  // En la lista las filas pueden medir distinto (nombre en dos líneas): el hueco mide lo que mide la que se levantó.
  if (layout === "list") return { dx: 0, dy: step * moving.height };
  return { dx: next.left - own.left, dy: next.top - own.top };
}
