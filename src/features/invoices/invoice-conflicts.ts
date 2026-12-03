import type { InvoiceRow } from "@/lib/db/schema";
import type { RawInvoice } from "@/lib/offline/hydrate";

/** `code` es la clave de `invoicing.errors.<code>`. */
export class InvoicingConflictError extends Error {
  constructor(readonly code: "keepLocalBlocked" | "conflictMismatch") {
    super(`Conflicto de facturación: ${code}`);
    this.name = "InvoicingConflictError";
  }
}

const BIGINT_COLUMNS = ["net_amount", "tax_amount", "total_amount", "partner_amount"] as const;

/**
 * La fila del servidor de un conflicto puede traer los `bigint` como números JSON (un `select("*")`) en vez
 * de `::text`, y `invoiceFromRow` exige strings. Si un número ya excede el rango seguro, el valor se
 * perdió en el camino: no se adivina, se aborta.
 */
export function normalizeServerInvoiceRow(row: Record<string, unknown>): RawInvoice {
  const normalized: Record<string, unknown> = { ...row };
  for (const col of BIGINT_COLUMNS) {
    const v = row[col];
    if (typeof v === "number") {
      if (!Number.isSafeInteger(v)) throw new InvoicingConflictError("conflictMismatch");
      normalized[col] = String(v);
    }
  }
  return normalized as unknown as RawInvoice;
}

/** B4 — el conflicto tiene que ser de la fila y del hogar que dice ser, antes de escribir nada. */
export function assertConflictMatches(entityId: string, local: Record<string, unknown>, server: Record<string, unknown>, localRowHouseholdId?: string): void {
  const householdId = local.householdId;
  if (local.id !== entityId || server.id !== entityId) throw new InvoicingConflictError("conflictMismatch");
  if (typeof householdId !== "string" || server.household_id !== householdId) throw new InvoicingConflictError("conflictMismatch");
  if (localRowHouseholdId !== undefined && localRowHouseholdId !== householdId) throw new InvoicingConflictError("conflictMismatch");
}

/**
 * M1 — `keepLocal` de una factura. Si el servidor ya la tiene `collected` (otro dispositivo cobró) y la
 * local no, se bloquea: subir la edición local pisaría un cobro real con patas en el servidor. Si las dos
 * están cobradas, solo lo editable (número y nota) viene del local; estado, `collected_at`, montos, socio,
 * cuenta y moneda salen del servidor.
 */
export function mergeKeepLocalInvoice(local: InvoiceRow, server: InvoiceRow): InvoiceRow {
  if (server.status !== "collected") return local;
  if (local.status !== "collected") throw new InvoicingConflictError("keepLocalBlocked");
  return { ...server, number: local.number, note: local.note };
}

/** Una de las dos versiones de un conflicto de Facturación, lista para mostrar en Sincronización. */
export interface InvoiceConflictSide {
  /** Factura: su número. Socio: su nombre. `null` si no tiene. */
  title: string | null;
  /** Solo facturas: total en unidades mínimas, `null` si no viene o no es un entero. */
  total: bigint | null;
  currency: string | null;
  /** Solo facturas: `draft | issued | collected | void`. */
  status: string | null;
}

function asBigint(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if ((typeof value === "number" && Number.isSafeInteger(value)) || (typeof value === "string" && /^-?\d+$/.test(value))) return BigInt(value);
  return null;
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/**
 * La versión local del conflicto sale de Dexie (camelCase) y la del servidor de un `select` (snake_case):
 * se leen las dos formas. Sin esto, Sincronización mostraba una factura como un movimiento de "0" en pesos.
 */
export function summarizeInvoiceConflictSide(table: "invoices" | "invoice_partners", payload: Record<string, unknown>): InvoiceConflictSide {
  if (table === "invoice_partners") return { title: asText(payload.name), total: null, currency: null, status: null };
  return {
    title: asText(payload.number),
    total: asBigint(payload.totalAmount ?? payload.total_amount),
    currency: asText(payload.currencyCode ?? payload.currency_code),
    status: asText(payload.status),
  };
}
