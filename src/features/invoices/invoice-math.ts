import type { InvoiceRow } from "@/lib/db/schema";
import { roundHalfEven } from "@/lib/money/money";

/**
 * Facturación — cálculos puros sobre `bigint` (E7-2b, `plan-v2.md` § 3.2).
 * Nada de acá toca Dexie ni la red: lo usan el formulario, `invoicesRepo` y los tests.
 */

/** 100 % en puntos básicos. */
export const BPS_DENOMINATOR = 10_000n;

/** Tasas de impuesto de preset (bps): 22 %, 10 % y exento. Las demás son "a medida". */
export const TAX_RATE_PRESETS_BPS: readonly number[] = [2200, 1000, 0];

/** Participación del socio por defecto (50 %), en bps. */
export const DEFAULT_PARTNER_SHARE_BPS = 5000;

export function isValidTaxRateBps(bps: number): boolean {
  return Number.isInteger(bps) && bps >= 0 && bps <= 10_000;
}

/** El socio cobra entre 0,01 % y 100 % (CHECK `partner_share_bps` de la base). */
export function isValidShareBps(bps: number): boolean {
  return Number.isInteger(bps) && bps >= 1 && bps <= 10_000;
}

/**
 * Tasas a medida reutilizables: las `tax_rate_bps` de facturas no borradas que no son preset,
 * sin repetir y de menor a mayor.
 */
export function customTaxRates(invoices: readonly Pick<InvoiceRow, "taxRateBps" | "deletedAt">[]): number[] {
  const seen = new Set<number>();
  for (const inv of invoices) {
    if (inv.deletedAt !== null || inv.taxRateBps === null) continue;
    if (TAX_RATE_PRESETS_BPS.includes(inv.taxRateBps)) continue;
    seen.add(inv.taxRateBps);
  }
  return [...seen].sort((a, b) => a - b);
}

/** Un porcentaje en bps tiene que ser un entero entre 0 y 10000: `BigInt(2200.5)` tiraría un RangeError opaco. */
export class InvalidBpsError extends Error {
  constructor(readonly bps: number) {
    super(`Los puntos básicos tienen que ser un entero entre 0 y 10000 (llegó ${String(bps)}).`);
    this.name = "InvalidBpsError";
  }
}

function assertBps(bps: number): void {
  if (!isValidTaxRateBps(bps)) throw new InvalidBpsError(bps);
}

/** Impuesto calculado: `net × tasa`, half-even (nunca pasa por `number`). */
export function computeTax(net: bigint, taxRateBps: number): bigint {
  assertBps(taxRateBps);
  return roundHalfEven(net * BigInt(taxRateBps), BPS_DENOMINATOR);
}

/**
 * Parte del socio: `net × participación`, half-even. Puede dar 0 con netos chicos (C04);
 * la base lo admite en una factura emitida.
 */
export function computePartnerAmount(net: bigint, shareBps: number): bigint {
  assertBps(shareBps);
  return roundHalfEven(net * BigInt(shareBps), BPS_DENOMINATOR);
}

/** Entradas que determinan el impuesto. `taxOverride = null` = impuesto calculado. */
export interface TaxState {
  netAmount: bigint | null;
  taxRateBps: number | null;
  /** Impuesto corregido a mano (>= 0), o `null` si rige el calculado. */
  taxOverride: bigint | null;
}

export interface TaxChange {
  netAmount?: bigint | null;
  taxRateBps?: number | null;
}

export interface TaxChangeResult {
  state: TaxState;
  /** La corrección a mano se descartó porque cambió el neto o la tasa: la UI avisa "Se recalculó el impuesto". */
  overrideDropped: boolean;
}

/**
 * `tax_overridden` se resetea al cambiar el neto o la tasa: el valor corregido correspondía a otros
 * datos. Un "cambio" al mismo valor no resetea nada.
 */
export function applyTaxChange(state: TaxState, change: TaxChange): TaxChangeResult {
  const netAmount = change.netAmount !== undefined ? change.netAmount : state.netAmount;
  const taxRateBps = change.taxRateBps !== undefined ? change.taxRateBps : state.taxRateBps;
  const changed = netAmount !== state.netAmount || taxRateBps !== state.taxRateBps;
  const overrideDropped = changed && state.taxOverride !== null;
  return {
    state: { netAmount, taxRateBps, taxOverride: changed ? null : state.taxOverride },
    overrideDropped,
  };
}

export class InvalidTaxOverrideError extends Error {
  constructor() {
    super("El impuesto corregido no puede ser negativo.");
    this.name = "InvalidTaxOverrideError";
  }
}

/**
 * Corrige el impuesto a mano. Un valor igual al calculado no es una corrección (queda en `null`),
 * así `tax_overridden` solo es `true` cuando el monto de verdad difiere.
 */
export function setTaxOverride(state: TaxState, amount: bigint): TaxState {
  if (amount < 0n) throw new InvalidTaxOverrideError();
  if (state.netAmount === null || state.taxRateBps === null) return { ...state, taxOverride: amount };
  return { ...state, taxOverride: amount === computeTax(state.netAmount, state.taxRateBps) ? null : amount };
}

export interface InvoiceAmounts {
  /** Impuesto half-even; `null` si falta neto o tasa. */
  computedTax: bigint | null;
  /** El corregido a mano o, si no hay, el calculado. */
  taxAmount: bigint | null;
  taxOverridden: boolean;
  /** `net + taxAmount`, exacto: el total nunca se redondea aparte. */
  totalAmount: bigint | null;
  /** `0n` sin socio; `null` si hay socio pero falta el neto (un borrador puede tenerlo). */
  partnerAmount: bigint | null;
  /** `net − partnerAmount`, de modo que parte propia + parte del socio = neto exacto. */
  ownAmount: bigint | null;
}

export interface InvoiceAmountsInput extends TaxState {
  partnerId: string | null;
  partnerShareBps: number | null;
}

export function computeInvoiceAmounts(input: InvoiceAmountsInput): InvoiceAmounts {
  const { netAmount, taxRateBps, taxOverride, partnerId, partnerShareBps } = input;
  const computedTax = netAmount !== null && taxRateBps !== null ? computeTax(netAmount, taxRateBps) : null;
  const taxAmount = taxOverride ?? computedTax;
  const totalAmount = netAmount !== null && taxAmount !== null ? netAmount + taxAmount : null;

  const shared = partnerId !== null && partnerShareBps !== null;
  let partnerAmount: bigint | null;
  if (!shared) partnerAmount = 0n;
  else partnerAmount = netAmount === null ? null : computePartnerAmount(netAmount, partnerShareBps);
  const ownAmount = netAmount !== null && partnerAmount !== null ? netAmount - partnerAmount : null;

  return { computedTax, taxAmount, taxOverridden: taxOverride !== null, totalAmount, partnerAmount, ownAmount };
}

/** Lo que el usuario carga de una factura (todo opcional mientras sea borrador). */
export interface InvoiceDraftFields {
  number: string | null;
  clientTagId: string | null;
  issuedOn: string | null;
  accountId: string | null;
  netAmount: bigint | null;
  taxRateBps: number | null;
  partnerId: string | null;
  partnerShareBps: number | null;
}

/**
 * Un borrador es guardable con al menos uno de: número, cliente o neto (decisión de Marco,
 * 2026-12-03). El resto puede faltar.
 */
export function hasMinimumForDraft(fields: Pick<InvoiceDraftFields, "number" | "clientTagId" | "netAmount">): boolean {
  const hasNumber = fields.number !== null && fields.number.trim() !== "";
  return hasNumber || fields.clientTagId !== null || (fields.netAmount !== null && fields.netAmount > 0n);
}

export type InvoiceMissingField = "number" | "client" | "issuedOn" | "account" | "net" | "taxRate" | "partnerShare";

/**
 * Qué falta para emitir (`plan-v2.md` § 3.1): número, cliente, fecha, cuenta, neto > 0 y tasa; y el
 * % del socio si hay socio (la base los exige juntos: `invoice_partner_pair`). Vacío = emitible.
 */
export function missingForIssue(fields: InvoiceDraftFields): InvoiceMissingField[] {
  const missing: InvoiceMissingField[] = [];
  if (fields.number === null || fields.number.trim() === "") missing.push("number");
  if (fields.clientTagId === null) missing.push("client");
  if (fields.issuedOn === null) missing.push("issuedOn");
  if (fields.accountId === null) missing.push("account");
  if (fields.netAmount === null || fields.netAmount <= 0n) missing.push("net");
  if (fields.taxRateBps === null) missing.push("taxRate");
  if (fields.partnerId !== null && fields.partnerShareBps === null) missing.push("partnerShare");
  return missing;
}

/**
 * `draft ↔ issued` es automático al guardar, según completitud. Una factura que ya estaba emitida y
 * queda sin cliente (se borró su tag) sigue emitida: la base no exige cliente (§ 3.1, decisión de Doc).
 * Solo un borrador necesita el cliente para emitirse.
 */
export function deriveDraftOrIssued(fields: InvoiceDraftFields, wasIssued = false): "draft" | "issued" {
  const missing = missingForIssue(fields).filter((m) => !(wasIssued && m === "client"));
  return missing.length === 0 ? "issued" : "draft";
}
