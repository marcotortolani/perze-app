import type { TransactionSource } from "@/lib/db/schema";

/**
 * #087 — clave i18n (`transactions.review.source.<x>`) del origen de un movimiento, para mostrar de dónde
 * vino un borrador en la bandeja. Es un mapa exhaustivo: un `source` nuevo no compila hasta que se le da etiqueta.
 */
export const DRAFT_SOURCE_KEY = {
  manual: "transactions.review.source.manual",
  voice: "transactions.review.source.voice",
  import: "transactions.review.source.import",
  recurring: "transactions.review.source.recurring",
  rule: "transactions.review.source.rule",
  shortcut: "transactions.review.source.shortcut",
  ocr: "transactions.review.source.ocr",
  mcp: "transactions.review.source.mcp",
} as const satisfies Record<TransactionSource, string>;
