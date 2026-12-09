import type { CaptureDraft } from "@/stores/capture-draft-store";

/** Monto "vacío" para el keypad: sin tipear nada o solo ceros / separador. */
function isZeroExpression(expression: string): boolean {
  return /^[0.,\s]*$/.test(expression);
}

/**
 * #129 — ¿el borrador tiene algo que valga la pena rescatar? Se compara contra
 * el borrador inicial: uno precargado por URL (share target, "pagar tarjeta")
 * cuenta como limpio hasta que se edita. Cuenta y moneda quedan afuera a
 * propósito: se autocompletan solas al abrir y no son algo que el usuario
 * "tipeó".
 */
export function isDraftDirty(draft: CaptureDraft, initial: CaptureDraft): boolean {
  const bothEmpty = isZeroExpression(draft.amountExpression) && isZeroExpression(initial.amountExpression);
  if (!bothEmpty && draft.amountExpression !== initial.amountExpression) return true;
  if (draft.categoryId !== initial.categoryId) return true;
  if (draft.note !== initial.note) return true;
  if (draft.payeeName !== initial.payeeName) return true;
  if (draft.occurredAt !== initial.occurredAt) return true;
  return draft.tagIds.length !== initial.tagIds.length || draft.tagIds.some((id, i) => id !== initial.tagIds[i]);
}
