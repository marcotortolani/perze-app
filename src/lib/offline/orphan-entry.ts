import type { OutboxEntryRow } from "../db/schema";
import { getDb } from "../db/client";

/** Tabla del outbox (nombre de Postgres) -> tabla de Dexie con PK `id`, para las que una entrada puede quedar huérfana. */
const LOCAL_TABLE_BY_OUTBOX_TABLE = {
  accounts: "accounts",
  account_groups: "accountGroups",
  categories: "categories",
  tags: "tags",
  payees: "payees",
  transactions: "transactions",
  budgets: "budgets",
  goals: "goals",
  recurring_rules: "recurringRules",
  rules: "categorizationRules",
  invoices: "invoices",
  invoice_partners: "invoicePartners",
  trades: "trades",
} as const;

/**
 * #061 (D2) — una entrada terminal (`dead`/`conflict`) que NO es un `insert` y cuya fila ya no existe
 * en este dispositivo (la podó el pull porque el servidor tampoco la tiene): reintentar caería en el
 * fallback a insert y chocaría. Solo se ofrece Descartar. Se calcula al renderizar: no hay campo nuevo
 * en el outbox ni cambio de versión de Dexie. Tabla desconocida => no es huérfana (no se arriesga).
 */
export async function isOrphanedEntry(entry: OutboxEntryRow): Promise<boolean> {
  if (entry.op === "insert" || (entry.status !== "dead" && entry.status !== "conflict")) return false;
  const localTable = (LOCAL_TABLE_BY_OUTBOX_TABLE as Record<string, string | undefined>)[entry.table];
  if (!localTable) return false;
  const row = await (getDb() as unknown as Record<string, { get: (id: string) => Promise<unknown> }>)[localTable]!.get(entry.entityId);
  return row === undefined;
}
