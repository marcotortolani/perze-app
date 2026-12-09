import type { InvoiceLeg, TransactionRow as TransactionRecord } from "@/lib/db/schema";
import { isMissingRate } from "@/lib/fx/missing-rate";
import { transferCreditAmount } from "@/lib/repos/balance-effects";

/**
 * Cobro de factura en las listas (#113): las patas de un mismo cobro (`own` = ingreso, `tax`/`partner` =
 * transferencias desde los pasivos) se muestran como UNA fila por el total que entró en la cuenta de cobro.
 * Es solo presentación: los agregados (Ingresos, patrimonio, análisis) siguen sobre las patas crudas.
 *
 * Puro y sin imports de `features/invoices` (C16): con el módulo apagado las patas igual existen y esta
 * agrupación sale de ellas, no de la factura.
 */
export type TxLike = Pick<
  TransactionRecord,
  | "id"
  | "kind"
  | "amount"
  | "accountId"
  | "counterAccountId"
  | "counterAmount"
  | "currencyCode"
  | "counterCurrencyCode"
  | "amountBase"
  | "fxRate"
  | "invoiceId"
  | "invoiceLeg"
  | "categoryId"
  | "note"
  | "syncState"
  | "deletedAt"
>;

export type SyncState = TransactionRecord["syncState"];

export interface CollectionItem<T extends TxLike> {
  type: "collection";
  /** Estable para el `key` de React / la virtualización. */
  key: string;
  invoiceId: string;
  /** Cuenta de cobro (donde entró el total). */
  accountId: string;
  /** Pata a la que lleva el click: la `own`, o la primera por orden own → tax → partner. */
  anchor: T;
  legs: T[];
  /** Lo que entró en la cuenta de cobro, en su moneda. */
  total: bigint;
  currencyCode: string;
  /** Suma de `amountBase`; `null` si alguna pata no tiene (nunca se suma como 0). */
  totalBase: bigint | null;
  /** Alguna pata no tiene cotización (mismo predicado que la fila suelta, `isMissingRate`). */
  needsFx: boolean;
  /**
   * Parte propia (#122): lo que la pata `own` le suma a la cuenta, en `currencyCode`. `0n` si el cobro no tiene
   * pata propia (100% socio/impuesto). Es lo que el resto de la app cuenta como ingreso (`classifyCashFlow`).
   */
  own: bigint;
  /** `amountBase` de la pata propia; `null` si no tiene cotización (nunca 0); `0n` sin pata propia. */
  ownBase: bigint | null;
  /** La pata propia no tiene cotización: la fila "own" muestra `noRate` en vez de un convertido. */
  ownNeedsFx: boolean;
  /** El peor `syncState` de las patas. */
  syncState: SyncState;
  /** Categoría de la primera pata que la tenga (la `own`: Facturación). */
  categoryId: string | null;
}

export type CollapsedItem<T extends TxLike> = { type: "tx"; tx: T } | CollectionItem<T>;

const LEG_ORDER: Record<InvoiceLeg, number> = { own: 0, tax: 1, partner: 2 };
const SYNC_RANK: Record<SyncState, number> = { ok: 0, rejected: 1, conflict: 2 };

/** Cuenta de cobro de una pata de factura; `null` si el movimiento no es una pata. */
export function collectionAccountOf(tx: Pick<TxLike, "invoiceId" | "invoiceLeg" | "accountId" | "counterAccountId">): string | null {
  if (tx.invoiceId === null || tx.invoiceLeg === null) return null;
  return tx.invoiceLeg === "own" ? tx.accountId : tx.counterAccountId;
}

function groupKeyOf(tx: TxLike): string | null {
  const accountId = collectionAccountOf(tx);
  return tx.invoiceId !== null && accountId !== null ? `collection:${tx.invoiceId}:${accountId}` : null;
}

/** Lo que la pata le suma a la cuenta de cobro (misma regla que el saldo, `transferCreditAmount`). */
function legCredit(tx: TxLike): bigint {
  return tx.invoiceLeg === "own" ? tx.amount : transferCreditAmount(tx);
}

function legCurrency(tx: TxLike): string {
  return tx.invoiceLeg === "own" ? tx.currencyCode : (tx.counterCurrencyCode ?? tx.currencyCode);
}

function sortLegs<T extends TxLike>(legs: T[]): T[] {
  return [...legs].sort((a, b) => LEG_ORDER[a.invoiceLeg ?? "partner"] - LEG_ORDER[b.invoiceLeg ?? "partner"]);
}

function buildCollection<T extends TxLike>(key: string, invoiceId: string, accountId: string, legsInOrder: T[]): CollectionItem<T> | null {
  const legs = sortLegs(legsInOrder);
  const anchor = legs[0];
  if (anchor === undefined) return null;
  const currencyCode = legCurrency(anchor);
  // Patas en monedas distintas serían un cobro inconsistente: sumarlas daría un número sin significado.
  if (legs.some((leg) => legCurrency(leg) !== currencyCode)) return null;

  let total = 0n;
  let totalBase: bigint | null = 0n;
  let syncState: SyncState = "ok";
  let own = 0n;
  let ownBase: bigint | null = 0n;
  let ownNeedsFx = false;
  for (const leg of legs) {
    if (leg.invoiceLeg === "own") {
      own += legCredit(leg);
      ownBase = ownBase === null || leg.amountBase === null ? null : ownBase + leg.amountBase;
      if (isMissingRate(leg)) ownNeedsFx = true;
    }
    total += legCredit(leg);
    totalBase = totalBase === null || leg.amountBase === null ? null : totalBase + leg.amountBase;
    if (SYNC_RANK[leg.syncState] > SYNC_RANK[syncState]) syncState = leg.syncState;
  }
  return {
    type: "collection",
    key,
    invoiceId,
    accountId,
    anchor,
    legs,
    total,
    currencyCode,
    totalBase,
    needsFx: legs.some((leg) => isMissingRate(leg)),
    own,
    ownBase,
    ownNeedsFx,
    syncState,
    categoryId: legs.find((leg) => leg.categoryId !== null)?.categoryId ?? null,
  };
}

/**
 * Colapsa las patas de cada cobro en una fila. `visible` es lo que la pantalla va a listar (ya filtrado) y
 * `all` el universo del que sale: un cobro se colapsa SOLO si todas sus patas vivas presentes en `all` están
 * en `visible` y son al menos dos. Si un filtro (tipo, categoría, tag, cuenta pasivo) deja pasar solo parte
 * del cobro, las patas salen sueltas: nunca un total que no corresponde a lo que se ve.
 *
 * El grupo ocupa la posición de su primera pata, así que el orden de `visible` se conserva.
 */
export function collapseInvoiceCollections<T extends TxLike>(visible: readonly T[], all: readonly T[]): CollapsedItem<T>[] {
  const totalByKey = new Map<string, number>();
  for (const tx of all) {
    if (tx.deletedAt !== null) continue;
    const key = groupKeyOf(tx);
    if (key !== null) totalByKey.set(key, (totalByKey.get(key) ?? 0) + 1);
  }

  const visibleByKey = new Map<string, T[]>();
  for (const tx of visible) {
    const key = groupKeyOf(tx);
    if (key !== null) visibleByKey.set(key, [...(visibleByKey.get(key) ?? []), tx]);
  }

  const result: CollapsedItem<T>[] = [];
  const emitted = new Set<string>();
  for (const tx of visible) {
    const key = groupKeyOf(tx);
    const members = key === null ? undefined : visibleByKey.get(key);
    if (key === null || members === undefined || members.length < 2 || members.length !== totalByKey.get(key)) {
      result.push({ type: "tx", tx });
      continue;
    }
    if (emitted.has(key)) continue;
    const accountId = collectionAccountOf(tx);
    const collection = tx.invoiceId !== null && accountId !== null ? buildCollection(key, tx.invoiceId, accountId, members) : null;
    if (collection === null) {
      result.push({ type: "tx", tx });
      continue;
    }
    emitted.add(key);
    result.push(collection);
  }
  return result;
}

/** "Factura N · cliente" a partir de la nota que escribió el cobro y el tag del cliente; sin nota, solo "Factura". */
export function collectionTitle(note: string | null, clientName: string | undefined, bareLabel: string): string {
  const base = note !== null && note.trim() !== "" ? note.trim() : bareLabel;
  return clientName ? `${base} · ${clientName}` : base;
}

export interface CollectionBreakdown {
  /** Cuenta de cobro. */
  accountId: string | null;
  currencyCode: string;
  /** Total que entró en la cuenta de cobro. */
  total: bigint;
  /** Parte propia (ingreso). */
  own: bigint;
  tax: { accountId: string; amount: bigint } | null;
  partner: { accountId: string; amount: bigint } | null;
}

/** Desglose de un cobro para el detalle, a partir de sus patas. Las líneas en cero no existen (`null` / 0n). */
export function collectionBreakdown(legs: readonly TxLike[]): CollectionBreakdown | null {
  const first = sortLegs([...legs])[0];
  if (first === undefined) return null;
  let own = 0n;
  let taxAmount = 0n;
  let taxAccountId: string | null = null;
  let partnerAmount = 0n;
  let partnerAccountId: string | null = null;
  for (const leg of legs) {
    const credit = legCredit(leg);
    if (leg.invoiceLeg === "own") own += credit;
    else if (leg.invoiceLeg === "tax") {
      taxAmount += credit;
      taxAccountId ??= leg.accountId;
    } else if (leg.invoiceLeg === "partner") {
      partnerAmount += credit;
      partnerAccountId ??= leg.accountId;
    }
  }
  return {
    accountId: collectionAccountOf(first),
    currencyCode: legCurrency(first),
    total: legs.reduce((sum, leg) => sum + legCredit(leg), 0n),
    own,
    tax: taxAccountId !== null && taxAmount > 0n ? { accountId: taxAccountId, amount: taxAmount } : null,
    partner: partnerAccountId !== null && partnerAmount > 0n ? { accountId: partnerAccountId, amount: partnerAmount } : null,
  };
}
