import type { AccountRow, InvoicePartnerRow, InvoiceRow } from "@/lib/db/schema";
import { type Money, money } from "@/lib/money/money";
import { liabilityCredit, liabilityOwed } from "./pay-liability";
import { partnerLiabilityId, taxLiabilityId } from "./liability-accounts";

/** Facturación — agrupación y resumen de la lista M1 (#069). Puro: sin Dexie, sin React. */

export interface InvoiceGroups {
  drafts: InvoiceRow[];
  pending: InvoiceRow[];
  collected: InvoiceRow[];
  voided: InvoiceRow[];
}

/** Más nueva primero, igual que `invoicesRepo.list`; las cobradas por fecha de cobro. */
function newestFirst(a: InvoiceRow, b: InvoiceRow): number {
  const key = (i: InvoiceRow) => i.collectedAt ?? i.issuedOn ?? i.createdAt;
  const ka = key(a);
  const kb = key(b);
  return ka === kb ? 0 : ka < kb ? 1 : -1;
}

/**
 * Qué estados se pueden eliminar desde el detalle: borradores y anuladas. Una emitida primero se anula (queda el rastro) y
 * una cobrada primero se deshace el cobro. Es la regla de la UI; `invoicesRepo.softDelete` solo bloquea las cobradas.
 */
export function canDeleteInvoice(status: InvoiceRow["status"]): boolean {
  return status === "draft" || status === "void";
}

export function groupInvoices(rows: readonly InvoiceRow[]): InvoiceGroups {
  const live = rows.filter((i) => i.deletedAt === null).sort(newestFirst);
  return {
    drafts: live.filter((i) => i.status === "draft"),
    pending: live.filter((i) => i.status === "issued"),
    collected: live.filter((i) => i.status === "collected"),
    voided: live.filter((i) => i.status === "void"),
  };
}

export interface PendingSummary {
  /** Cantidad de facturas emitidas sin cobrar, de cualquier moneda. */
  count: number;
  /** El héroe: la moneda base si tiene pendientes; si no, la de mayor monto (C18). Sin conversión entre monedas. */
  hero: Money;
  /** El resto de las monedas con pendientes, de mayor a menor monto. */
  others: Money[];
  /** IVA de lo emitido sin cobrar por moneda (todavía no es deuda), con la del héroe primero. */
  tax: Money[];
}

function sumBy(rows: readonly InvoiceRow[], pick: (i: InvoiceRow) => bigint | null): Map<string, bigint> {
  const out = new Map<string, bigint>();
  for (const i of rows) {
    const amount = pick(i);
    if (amount === null || i.currencyCode === null) continue;
    out.set(i.currencyCode, (out.get(i.currencyCode) ?? 0n) + amount);
  }
  return out;
}

/** C18 — "pendiente de cobro" sin sumar monedas distintas: no hace falta FX ni `NeedsFxBanner`. `null` si no hay emitidas. */
export function summarizePending(pending: readonly InvoiceRow[], baseCurrency: string): PendingSummary | null {
  const totals = sumBy(pending, (i) => i.totalAmount);
  if (totals.size === 0) return null;
  const heroCurrency =
    (totals.get(baseCurrency) ?? 0n) > 0n ? baseCurrency : [...totals.entries()].sort(([, a], [, b]) => (a === b ? 0 : a < b ? 1 : -1))[0]![0];
  const others = [...totals.entries()]
    .filter(([currency]) => currency !== heroCurrency)
    .sort(([, a], [, b]) => (a === b ? 0 : a < b ? 1 : -1))
    .map(([currency, amount]) => money(amount, currency));
  const taxTotals = sumBy(pending, (i) => i.taxAmount);
  const tax = [...taxTotals.entries()]
    .filter(([, amount]) => amount > 0n)
    .sort(([a], [b]) => (a === heroCurrency ? -1 : b === heroCurrency ? 1 : a.localeCompare(b)))
    .map(([currency, amount]) => money(amount, currency));
  return { count: pending.length, hero: money(totals.get(heroCurrency) ?? 0n, heroCurrency), others, tax };
}

export interface LiabilityRow {
  account: AccountRow;
  kind: "tax" | "partner" | "other";
  /** Nombre del socio cuando `kind === "partner"`. */
  partnerName?: string;
  /** Lo que se debe, en positivo (el pasivo sube con cada cobro). 0 si el pasivo está a favor. */
  owed: bigint;
  /** Saldo a favor (pagaste de más, #073), en positivo. 0 si se debe algo. */
  credit: bigint;
}

/** Qué es un pasivo de Facturación: el impuesto, la parte de un socio u otro `payable` (id que no se reconoce). */
export function liabilityKindFor(account: Pick<AccountRow, "id" | "currencyCode">, partners: readonly InvoicePartnerRow[], householdId: string): Pick<LiabilityRow, "kind" | "partnerName"> {
  if (account.id === taxLiabilityId(householdId, account.currencyCode)) return { kind: "tax" };
  const partner = partners.find((p) => partnerLiabilityId(p.id, account.currencyCode) === account.id);
  return partner ? { kind: "partner", partnerName: partner.name } : { kind: "other" };
}

/**
 * Pasivos de Facturación con saldo, a pagar o a favor (la sección "A pagar"). Un pasivo sin saldo no se lista: la sección
 * solo aparece si ya hay algo que pagar. El impuesto y cada socio se reconocen por su id determinista (v5).
 */
export function liabilityRows(accounts: readonly AccountRow[], partners: readonly InvoicePartnerRow[], householdId: string): LiabilityRow[] {
  const rows: LiabilityRow[] = [];
  for (const account of accounts) {
    if (account.kind !== "payable" || account.deletedAt !== null || account.currentBalance === 0n) continue;
    const owed = liabilityOwed(account);
    const credit = liabilityCredit(account);
    const { kind, partnerName } = liabilityKindFor(account, partners, householdId);
    rows.push(partnerName !== undefined ? { account, kind, partnerName, owed, credit } : { account, kind, owed, credit });
  }
  const order = { tax: 0, partner: 1, other: 2 } as const;
  return rows.sort((a, b) => order[a.kind] - order[b.kind] || a.account.name.localeCompare(b.account.name));
}

/** Días enteros desde `issuedOn` (YYYY-MM-DD) hasta `today`; nunca negativo. Aritmética de día calendario en UTC. */
export function daysSince(issuedOn: string, today: string): number {
  const at = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.max(0, Math.round((at(today) - at(issuedOn)) / 86_400_000));
}
