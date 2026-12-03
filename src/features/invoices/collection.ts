import type { InvoiceLeg, InvoiceRow, TransactionRow } from "@/lib/db/schema";
import { convert } from "@/lib/fx/rate";
import { money } from "@/lib/money/money";
import type { NewTransactionInput } from "@/lib/repos/transactions-repo";
import type { ResolvedFx } from "@/features/capture/save-transaction";

/**
 * Cobro de una factura — armado puro de las patas (E7-2b, `plan-v2.md` § 3.4). No toca Dexie ni la
 * red: `invoicesRepo.collect` resuelve el FX y la categoría afuera, abre UNA transacción y escribe
 * lo que este módulo describe.
 *
 * Modelado de las tres patas (verificado contra `classifyCashFlow`):
 *  - `own`: INGRESO de la parte propia en la cuenta de cobro → `inflow`, cuenta en Ingresos y patrimonio.
 *  - `tax` / `partner`: TRANSFERENCIA desde el pasivo hacia la cuenta de cobro → `structural` (ni
 *    ingreso ni gasto). El pasivo baja (queda debiendo) y la cuenta sube lo mismo: patrimonio
 *    neutro. Igual que `addToDebt` (préstamo → caja).
 * La cuenta de cobro sube exactamente `total = propio + impuesto + socio`.
 */

/** Una factura con todo lo que hace falta para cobrar (los `null` de un borrador ya no están). */
export interface CollectableInvoice {
  id: string;
  householdId: string;
  number: string;
  accountId: string;
  currencyCode: string;
  clientTagId: string | null;
  partnerId: string | null;
  netAmount: bigint;
  taxAmount: bigint;
  totalAmount: bigint;
  partnerAmount: bigint;
}

/** `null` si la factura no está emitida o le falta algo que la base exige fuera de borrador. */
export function toCollectableInvoice(row: InvoiceRow): CollectableInvoice | null {
  const { number, accountId, currencyCode, netAmount, taxAmount, totalAmount } = row;
  if (number === null || accountId === null || currencyCode === null || netAmount === null || taxAmount === null || totalAmount === null) return null;
  // La base garantiza `partner_amount` no nulo en una factura con socio fuera de borrador.
  const partnerAmount = row.partnerId === null ? 0n : (row.partnerAmount ?? 0n);
  return { id: row.id, householdId: row.householdId, number, accountId, currencyCode, clientTagId: row.clientTagId, partnerId: row.partnerId, netAmount, taxAmount, totalAmount, partnerAmount };
}

/** Ids de las cuentas de pasivo involucradas (deterministas, ver `liability-accounts.ts`). */
export interface LiabilityIds {
  tax: string;
  /** `null` si la factura no tiene socio. */
  partner: string | null;
}

/** Descripción mínima de una pata — lo que `diffLegs` compara contra lo que hay vivo. */
export interface LegSpec {
  leg: InvoiceLeg;
  kind: "income" | "transfer";
  accountId: string;
  counterAccountId: string | null;
  amount: bigint;
  counterAmount: bigint | null;
  currencyCode: string;
  occurredAt: string;
}

/**
 * Qué patas corresponden. Una pata en cero no se genera: exento → sin pata de impuesto; socio al
 * 100 % (o parte del socio 0) → sin pata de socio; socio al 100 % → sin ingreso propio.
 */
export function planLegs(invoice: CollectableInvoice, ids: LiabilityIds, occurredAt: string): LegSpec[] {
  const own = invoice.netAmount - invoice.partnerAmount;
  const legs: LegSpec[] = [];
  const base = { currencyCode: invoice.currencyCode, occurredAt };
  if (own > 0n) legs.push({ ...base, leg: "own", kind: "income", accountId: invoice.accountId, counterAccountId: null, amount: own, counterAmount: null });
  if (invoice.taxAmount > 0n) {
    legs.push({ ...base, leg: "tax", kind: "transfer", accountId: ids.tax, counterAccountId: invoice.accountId, amount: invoice.taxAmount, counterAmount: invoice.taxAmount });
  }
  if (invoice.partnerId !== null && invoice.partnerAmount > 0n && ids.partner !== null) {
    legs.push({ ...base, leg: "partner", kind: "transfer", accountId: ids.partner, counterAccountId: invoice.accountId, amount: invoice.partnerAmount, counterAmount: invoice.partnerAmount });
  }
  return legs;
}

export interface BuildCollectionParams {
  invoice: CollectableInvoice;
  ids: LiabilityIds;
  /** Moneda base del hogar. */
  baseCurrency: string;
  /** FX cuenta → base de la fecha del cobro (`resolveFxForAccountCurrency`), resuelto UNA vez para las tres patas. */
  fx: ResolvedFx;
  createdBy: string;
  occurredAt: string;
  /** Categoría "Facturación" (solo la usa la pata `own`). */
  incomeCategoryId: string | null;
  /** Texto ya localizado: "Factura {número}". */
  note: string;
}

export interface BuiltLeg {
  leg: InvoiceLeg;
  input: NewTransactionInput;
  /** Tags de la pata: el cliente, solo en el ingreso propio. */
  tagIds: string[];
}

/** El mismo rate congelado para las tres patas; `amountBase` de cada una (nunca rate 1 inventado: sin cotización, `null`). */
function fxForAmount(fx: ResolvedFx, amount: bigint, currency: string, baseCurrency: string): ResolvedFx {
  if (fx.fxRate === null) return { ...fx, amountBase: null };
  if (fx.fxSource === "identity") return { ...fx, amountBase: amount };
  return { ...fx, amountBase: convert(money(amount, currency), baseCurrency, fx.fxRate).amount };
}

/**
 * Arma las patas listas para `transactionsRepo.create`. Cada una lleva `invoiceId` + `invoiceLeg`,
 * `visibility: 'household'` explícito (C19: no heredar el default de una cuenta ajena), la nota de la
 * factura y la fecha del cobro.
 */
export function buildCollection(params: BuildCollectionParams): BuiltLeg[] {
  const { invoice, ids, baseCurrency, fx, createdBy, occurredAt, incomeCategoryId, note } = params;
  return planLegs(invoice, ids, occurredAt).map((spec) => ({
    leg: spec.leg,
    tagIds: spec.leg === "own" && invoice.clientTagId !== null ? [invoice.clientTagId] : [],
    input: {
      householdId: invoice.householdId,
      createdBy,
      kind: spec.kind,
      occurredAt: spec.occurredAt,
      accountId: spec.accountId,
      counterAccountId: spec.counterAccountId,
      amount: spec.amount,
      currencyCode: spec.currencyCode,
      originalAmount: null,
      originalCurrency: null,
      originalRate: null,
      ...fxForAmount(fx, spec.amount, spec.currencyCode, baseCurrency),
      counterAmount: spec.counterAmount,
      counterCurrencyCode: spec.counterAmount === null ? null : spec.currencyCode,
      counterFxRate: null,
      categoryId: spec.leg === "own" ? incomeCategoryId : null,
      payeeId: null,
      note,
      attachments: [],
      location: null,
      status: "cleared",
      visibility: "household",
      recurringId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      source: "manual",
      invoiceId: invoice.id,
      invoiceLeg: spec.leg,
    },
  }));
}

export type LegDifferenceReason = "missing" | "unexpected" | "duplicate" | "changed";

export interface LegDifference {
  leg: InvoiceLeg;
  reason: LegDifferenceReason;
  /** Solo en `changed`: qué campos ya no coinciden. */
  fields?: string[];
}

type ActualLeg = Pick<TransactionRow, "invoiceLeg" | "kind" | "accountId" | "counterAccountId" | "amount" | "counterAmount" | "currencyCode" | "occurredAt">;

/**
 * Compara lo esperado con las patas vivas. Vacío = consistente. La guarda del repo cierra los
 * caminos de la app, pero no una PWA vieja ni el SQL (R7): esto los detecta y habilita "Rehacer cobro".
 */
export function diffLegs(expected: readonly LegSpec[], actual: readonly ActualLeg[]): LegDifference[] {
  const diffs: LegDifference[] = [];
  const byLeg = new Map<InvoiceLeg, ActualLeg[]>();
  for (const a of actual) {
    if (a.invoiceLeg === null) continue;
    byLeg.set(a.invoiceLeg, [...(byLeg.get(a.invoiceLeg) ?? []), a]);
  }
  for (const spec of expected) {
    const found = byLeg.get(spec.leg) ?? [];
    byLeg.delete(spec.leg);
    if (found.length === 0) {
      diffs.push({ leg: spec.leg, reason: "missing" });
      continue;
    }
    if (found.length > 1) {
      diffs.push({ leg: spec.leg, reason: "duplicate" });
      continue;
    }
    const a = found[0]!;
    const fields: string[] = [];
    if (a.kind !== spec.kind) fields.push("kind");
    if (a.accountId !== spec.accountId) fields.push("accountId");
    if (a.counterAccountId !== spec.counterAccountId) fields.push("counterAccountId");
    if (a.amount !== spec.amount) fields.push("amount");
    if (a.counterAmount !== spec.counterAmount) fields.push("counterAmount");
    if (a.currencyCode !== spec.currencyCode) fields.push("currencyCode");
    if (a.occurredAt !== spec.occurredAt) fields.push("occurredAt");
    if (fields.length > 0) diffs.push({ leg: spec.leg, reason: "changed", fields });
  }
  for (const leg of byLeg.keys()) diffs.push({ leg, reason: "unexpected" });
  return diffs;
}

/** Lo que el cobro deja en cada lado, en la moneda de la factura. `null` = esa pata no se genera. */
export interface CollectionSummary {
  /** Lo que sube la cuenta de cobro: la suma de todas las patas. */
  accountTotal: bigint;
  /** Ingreso propio ("Facturación"). */
  own: bigint | null;
  /** IVA a pagar. */
  tax: bigint | null;
  /** Parte del socio. */
  partner: bigint | null;
}

/** Resume las patas de `planLegs`; es la única fuente de los montos que muestra la hoja "Se cobró". */
export function summarizeLegs(legs: readonly LegSpec[]): CollectionSummary {
  const amountOf = (leg: InvoiceLeg): bigint | null => legs.find((l) => l.leg === leg)?.amount ?? null;
  return { accountTotal: legs.reduce((sum, l) => sum + l.amount, 0n), own: amountOf("own"), tax: amountOf("tax"), partner: amountOf("partner") };
}

/**
 * Vista previa del cobro: pasa por `planLegs`, la MISMA función que usa `buildCollection` (y por lo tanto
 * `invoicesRepo.collect`) y `checkLegs`. Así la hoja no puede mostrar algo distinto de lo que se guarda.
 */
export function planCollection(invoice: CollectableInvoice, ids: LiabilityIds, occurredAt: string): { legs: LegSpec[]; summary: CollectionSummary } {
  const legs = planLegs(invoice, ids, occurredAt);
  return { legs, summary: summarizeLegs(legs) };
}

/** Una pata que cambió, con el monto esperado y el que hay vivo (`null` = no existe / no corresponde). */
export interface LegDifferenceRow {
  leg: InvoiceLeg;
  reason: LegDifferenceReason;
  expected: bigint | null;
  actual: bigint | null;
}

/** Para el aviso de "Rehacer cobro": los montos esperados salen de `planLegs`, los actuales de las patas vivas. */
export function describeLegDifferences(differences: readonly LegDifference[], expected: readonly LegSpec[], actual: readonly ActualLeg[]): LegDifferenceRow[] {
  return differences.map((d) => {
    const exp = expected.find((s) => s.leg === d.leg)?.amount ?? null;
    const live = actual.filter((a) => a.invoiceLeg === d.leg);
    return { leg: d.leg, reason: d.reason, expected: exp, actual: live.length === 0 ? null : live.reduce((sum, a) => sum + a.amount, 0n) };
  });
}
