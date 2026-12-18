import type { CaptureDraft } from "@/stores/capture-draft-store";
import type { AccountRow } from "@/lib/db/schema";
import type { NumberLocale } from "@/lib/money/parse";
import { LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";
import { computeExpenseDebitAmount, hasNonZeroAmount, resolveAmountCurrency } from "./save-transaction";

/** #085 — un borrador de la lista de voz multi-gasto, ya editado por el usuario. */
export interface VoiceBatchItem {
  amountExpression: string;
  payeeName: string;
  categoryId: string | null;
  accountId: string;
  /** Moneda dicha en el tramo; `null` = la de la cuenta. */
  currencyCode: string | null;
}

/** "" = la moneda de la cuenta (convención de `CaptureDraft.currency`). */
function itemCurrency(item: VoiceBatchItem, account: AccountRow): string {
  return item.currencyCode && item.currencyCode !== account.currencyCode ? item.currencyCode : "";
}

/**
 * Arma el `CaptureDraft` de un gasto del lote sobre el borrador en curso: se
 * conserva la fecha elegida y se limpia todo lo que es de UN movimiento
 * (overrides de tasa, contracuenta, comercio confirmado, nota, tags) para
 * que el lote no herede nada del borrador del keypad.
 */
export function voiceBatchDraft(base: CaptureDraft, item: VoiceBatchItem, account: AccountRow): CaptureDraft {
  return {
    ...base,
    kind: "expense",
    amountExpression: item.amountExpression,
    currency: itemCurrency(item, account),
    accountId: account.id,
    counterAccountId: null,
    counterFxRateOverride: null,
    captureFxRateOverride: null,
    captureRateScope: "card",
    amountPinnedTo: "account",
    categoryId: item.categoryId,
    payeeName: item.payeeName,
    payeeId: null,
    note: "",
    tagIds: [],
  };
}

/** Mismas reglas que el guardado de un gasto: monto distinto de cero, categoría elegida y cuenta existente. */
export function voiceBatchItemReady(item: VoiceBatchItem, accounts: readonly AccountRow[], numberLocale: NumberLocale): boolean {
  const account = accounts.find((a) => a.id === item.accountId);
  if (!account || !item.categoryId) return false;
  const currency = resolveAmountCurrency({ kind: "expense", currency: itemCurrency(item, account), amountPinnedTo: "account" }, account, undefined);
  return hasNonZeroAmount(item.amountExpression, currency, numberLocale);
}

/**
 * La misma regla de saldo insuficiente que un gasto suelto (`expenseInsufficientFunds`
 * en `CaptureFlow`), sumando todo lo que el lote saca de cada cuenta de liquidez:
 * dos gastos que entran por separado pueden no entrar juntos. Un gasto en otra
 * moneda sin tasa conocida no suma (mismo criterio que el gasto suelto con
 * `captureRate` todavía sin resolver). Devuelve los ids de las cuentas que no alcanzan.
 */
export function voiceBatchShortAccounts(items: readonly VoiceBatchItem[], accounts: readonly AccountRow[], numberLocale: NumberLocale): string[] {
  const debits = new Map<string, bigint>();
  for (const item of items) {
    const account = accounts.find((a) => a.id === item.accountId);
    if (!account || LIABILITY_ACCOUNT_KINDS.has(account.kind)) continue;
    const draft = { kind: "expense" as const, amountExpression: item.amountExpression, currency: itemCurrency(item, account), amountPinnedTo: "account" as const, captureFxRateOverride: null };
    const debit = computeExpenseDebitAmount(draft, account, null, numberLocale);
    if (debit !== null) debits.set(account.id, (debits.get(account.id) ?? 0n) + debit);
  }
  return [...debits].filter(([id, total]) => total > (accounts.find((a) => a.id === id)?.currentBalance ?? 0n)).map(([id]) => id);
}

/**
 * Guarda el lote en orden, todo o nada: si un gasto falla, se deshacen
 * (`softDelete`) los que ya habían entrado y se relanza el error — "guardarlos
 * juntos" no puede dejar medio lote guardado sin que el usuario lo sepa.
 * Devuelve los ids guardados, para el Deshacer del lote.
 */
export async function saveVoiceBatch<T extends { id: string }>(drafts: readonly CaptureDraft[], save: (draft: CaptureDraft) => Promise<T>, softDelete: (id: string) => Promise<unknown>): Promise<T[]> {
  const saved: T[] = [];
  try {
    for (const draft of drafts) saved.push(await save(draft));
  } catch (error) {
    for (const tx of saved) await softDelete(tx.id).catch(() => undefined);
    throw error;
  }
  return saved;
}
