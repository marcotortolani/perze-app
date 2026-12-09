import type { AccountRow, InvoicePartnerRow, InvoiceRow } from "@/lib/db/schema";
import { decimalsFor } from "@/lib/money/decimals";
import { type Money, money } from "@/lib/money/money";
import { type NumberLocale, parseAmountString } from "@/lib/money/parse";
import { normalize } from "@/lib/search/rank";
import { liabilityCredit, liabilityOwed } from "./pay-liability";
import { partnerLiabilityId, taxLiabilityId } from "./liability-accounts";

/** Facturación — agrupación y resumen de la lista M1 (#069). Puro: sin Dexie, sin React. */

export interface InvoiceGroups {
  drafts: InvoiceRow[];
  pending: InvoiceRow[];
  collected: InvoiceRow[];
  voided: InvoiceRow[];
}

/**
 * Qué estados se pueden eliminar desde el detalle: borradores y anuladas. Una emitida primero se anula (queda el rastro) y
 * una cobrada primero se deshace el cobro. Es la regla de la UI; `invoicesRepo.softDelete` solo bloquea las cobradas.
 */
export function canDeleteInvoice(status: InvoiceRow["status"]): boolean {
  return status === "draft" || status === "void";
}

export type InvoiceSortField = "number" | "issuedOn" | "collectedAt" | "amount" | "client";
export type InvoiceSortDir = "asc" | "desc";
export interface InvoiceSort {
  field: InvoiceSortField;
  dir: InvoiceSortDir;
}

export const INVOICE_SORT_FIELDS: readonly InvoiceSortField[] = ["number", "issuedOn", "collectedAt", "amount", "client"];
/** Número natural, el más nuevo (el más alto) arriba. Es el valor que NO se escribe en la URL. */
export const DEFAULT_INVOICE_SORT: InvoiceSort = { field: "number", dir: "desc" };

/** Lo que el orden y la búsqueda necesitan del entorno, para que este módulo siga puro (sin React ni stores). */
export interface InvoiceListContext {
  /** `new Intl.Collator(locale, { numeric: true, sensitivity: "base" })`: "A4" < "A35", "0001A" < "0002". */
  collator: Intl.Collator;
  /** Nombre del cliente (tag) de la factura, o `null` si no tiene. */
  clientName: (invoice: InvoiceRow) => string | null;
  /** Moneda base del household: en el orden por importe va primera (C18: nunca se mezclan monedas). */
  baseCurrency: string;
  /** Separadores con los que se lee el importe tipeado: sale del ajuste de formato, no solo del idioma. */
  numberLocale: NumberLocale;
}

/** `?sort=<campo>-<dir>`; cualquier valor desconocido cae al default. */
export function parseInvoiceSort(raw: string | null): InvoiceSort {
  if (!raw) return DEFAULT_INVOICE_SORT;
  const [field, dir] = raw.split("-");
  if (!INVOICE_SORT_FIELDS.includes(field as InvoiceSortField) || (dir !== "asc" && dir !== "desc")) return DEFAULT_INVOICE_SORT;
  return { field: field as InvoiceSortField, dir };
}

export function serializeInvoiceSort(sort: InvoiceSort): string | null {
  return sort.field === DEFAULT_INVOICE_SORT.field && sort.dir === DEFAULT_INVOICE_SORT.dir ? null : `${sort.field}-${sort.dir}`;
}

const cmp = <T extends string | bigint>(a: T, b: T): number => (a === b ? 0 : a < b ? -1 : 1);

/** Un valor ausente va siempre al final, en cualquier dirección (mismo criterio que los `null` de `filter-users.ts`). */
function compareNullable<T>(a: T | null, b: T | null, dir: InvoiceSortDir, compare: (x: T, y: T) => number): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir === "asc" ? compare(a, b) : compare(b, a);
}

const amountOf = (i: InvoiceRow): bigint | null => (i.status === "draft" ? (i.netAmount ?? i.totalAmount) : (i.totalAmount ?? i.netAmount));
const numberOf = (i: InvoiceRow): string | null => (i.number && i.number.trim() !== "" ? i.number.trim() : null);

/**
 * Comparador de una sección de la lista (se aplica dentro de cada sección, no entre estados).
 * Importe: primero agrupa por moneda (la base primero, el resto por código, sin moneda al final) y recién adentro
 * compara montos: nunca se comparan montos de monedas distintas (C18). Desempate estable: la más reciente por `createdAt`.
 */
export function compareInvoices(a: InvoiceRow, b: InvoiceRow, sort: InvoiceSort, ctx: InvoiceListContext): number {
  const { field, dir } = sort;
  let result = 0;
  if (field === "number") result = compareNullable(numberOf(a), numberOf(b), dir, (x, y) => ctx.collator.compare(x, y));
  else if (field === "issuedOn") result = compareNullable(a.issuedOn, b.issuedOn, dir, cmp);
  else if (field === "collectedAt") result = compareNullable(a.collectedAt ?? a.issuedOn, b.collectedAt ?? b.issuedOn, dir, cmp);
  else if (field === "client") result = compareNullable(ctx.clientName(a), ctx.clientName(b), dir, (x, y) => ctx.collator.compare(x, y));
  else {
    const rank = (i: InvoiceRow) => (i.currencyCode === null ? 2 : i.currencyCode === ctx.baseCurrency ? 0 : 1);
    result = rank(a) - rank(b);
    if (result === 0 && a.currencyCode !== null && a.currencyCode !== b.currencyCode) result = cmp(a.currencyCode as string, b.currencyCode as string);
    if (result === 0) result = compareNullable(amountOf(a), amountOf(b), dir, cmp);
  }
  return result !== 0 ? result : cmp(b.createdAt, a.createdAt) || cmp(a.id, b.id);
}

export function groupInvoices(rows: readonly InvoiceRow[], sort: InvoiceSort, ctx: InvoiceListContext): InvoiceGroups {
  const live = rows.filter((i) => i.deletedAt === null).sort((a, b) => compareInvoices(a, b, sort, ctx));
  return {
    drafts: live.filter((i) => i.status === "draft"),
    pending: live.filter((i) => i.status === "issued"),
    collected: live.filter((i) => i.status === "collected"),
    voided: live.filter((i) => i.status === "void"),
  };
}

/** Solo dígitos y separadores: así "a4" se busca como texto y no como el importe 4. */
const AMOUNT_NEEDLE = /^[\d.,\s]*\d[\d.,\s]*$/;

/**
 * Un único buscador para cliente, número, nota e importe. Texto: sin acentos ni mayúsculas (`normalize`).
 * Importe (bigint, nunca `parseFloat`): el needle se lee con el separador del ajuste y la precisión de la moneda de CADA
 * factura; coincide exacto con el total o el neto, o, sin decimales tipeados, como prefijo de la parte entera del total
 * ("15" encuentra 15.400).
 */
export function matchesInvoiceQuery(invoice: InvoiceRow, query: string, ctx: InvoiceListContext): boolean {
  const needle = normalize(query);
  if (needle === "") return true;
  const haystack = [numberOf(invoice), ctx.clientName(invoice), invoice.note].filter((v): v is string => typeof v === "string").map(normalize);
  if (haystack.some((h) => h.includes(needle))) return true;

  const currency = invoice.currencyCode;
  if (currency === null || !AMOUNT_NEEDLE.test(needle)) return false;
  const exact = parseAmountString(needle, currency, ctx.numberLocale).amount;
  if (exact === invoice.totalAmount || exact === invoice.netAmount) return true;

  const decimalChar = ctx.numberLocale === "en-US" ? "." : ",";
  const total = amountOf(invoice);
  if (total === null || needle.includes(decimalChar)) return false;
  const digits = needle.replace(/\D/g, "");
  const integerPart = (total < 0n ? -total : total) / 10n ** BigInt(decimalsFor(currency));
  return integerPart.toString().startsWith(digits);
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
