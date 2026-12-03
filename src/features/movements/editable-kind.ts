import type { TransactionKind } from "@/lib/db/schema";

/**
 * Qué movimientos se editan con `EditTransactionFlow`. Es la única fuente
 * para el "Editar" del detalle, el swipe a la derecha de la lista y la ruta
 * `/transactions/[id]/edit`: antes cada uno decidía por su cuenta y el swipe
 * se olvidaba del ajuste.
 *
 * - `investing`: se edita desde Inversiones (es el settlement de un trade).
 * - `adjustment`: `EditTransactionFlow` no tiene modo ajuste y lo abría como
 *   gasto. Al guardar, una conciliación pasaba a contar como consumo, y si era
 *   negativa el servidor la rechazaba por `amount_sign`. Un ajuste mal hecho
 *   se borra y se vuelve a conciliar.
 */
export function isEditableKind(kind: TransactionKind): boolean {
  return kind !== "investing" && kind !== "adjustment";
}
