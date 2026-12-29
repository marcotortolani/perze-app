// Completa las filas de `summary_transactions` con los datos de captura (#055).
// Sin `Deno` ni imports `npm:`, como `auth-core.ts`: así se testea con vitest.

/** Fila de `transactions` con `needs_capture_fx`; `bigint` y `numeric` vienen como `::text`. */
export interface CaptureRow {
  kind: string;
  occurred_at: string;
  category_id: string | null;
  fx_rate: string | null;
  original_amount: string | null;
  original_currency: string | null;
  original_rate: string | null;
}

export interface CaptureFields {
  fxRate: string | null;
  originalAmount: string | null;
  originalCurrency: string | null;
  originalRate: string | null;
}

interface SummaryRow {
  kind: string;
  amount_base: string | null;
  occurred_at: string;
  category_id: string | null;
}

const keyOf = (row: Pick<SummaryRow, "kind" | "occurred_at" | "category_id">) => JSON.stringify([row.kind, row.occurred_at, row.category_id]);

/**
 * Devuelve, en el orden de `rows`, los datos de captura de cada fila (`null` si
 * no es una captura). `captures` llega ya filtrado a lo que el miembro ve, y
 * acá nunca se agrega una fila. Solo se emparejan las de `amount_base` "0", y
 * cada captura se usa una sola vez. Una captura sin `fx_rate` se saltea: su
 * fila tiene `amount_base` null, que ya se excluye y se cuenta sola.
 */
export function matchCaptures(rows: readonly SummaryRow[], captures: readonly CaptureRow[]): (CaptureFields | null)[] {
  const pending = new Map<string, CaptureRow[]>();
  for (const capture of captures) {
    if (capture.fx_rate === null) continue;
    const key = keyOf(capture);
    const queue = pending.get(key);
    if (queue) queue.push(capture);
    else pending.set(key, [capture]);
  }

  return rows.map((row) => {
    if (row.amount_base !== "0") return null;
    const capture = pending.get(keyOf(row))?.shift();
    if (!capture) return null;
    return {
      fxRate: capture.fx_rate,
      originalAmount: capture.original_amount,
      originalCurrency: capture.original_currency,
      originalRate: capture.original_rate,
    };
  });
}
