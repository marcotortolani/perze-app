import type { AccountRow, TransactionRow } from "@/lib/db/schema";
import { LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";
import { rankRecentAccountsByUsage } from "@/lib/analytics/account-usage";
import type { NumberLocale } from "@/lib/money/parse";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { computeExpenseDebitAmount, computeTransferDebitAmount, hasNonZeroAmount, resolveAmountCurrency } from "./save-transaction";

/** #031/#057 — lógica pura del aviso de saldo insuficiente (gasto, transferencia y pago de tarjeta). Todo en `bigint`, en la moneda de la cuenta. */

export interface FundsShortfall {
  /** Nunca negativo: un saldo viejo bajo cero se muestra como "sin saldo". */
  available: bigint;
  shortfall: bigint;
  /** Sin saldo (disponible ≤ 0): el faltante es el débito completo. */
  isEmpty: boolean;
}

/** `null` si el saldo alcanza. Misma condición que el gate de `CaptureFlow` (débito > saldo). */
export function computeFundsShortfall({ debit, available }: { debit: bigint; available: bigint }): FundsShortfall | null {
  if (debit <= 0n || debit <= available) return null;
  const shown = available > 0n ? available : 0n;
  return { available: shown, shortfall: debit - shown, isEmpty: shown === 0n };
}

/**
 * #057 — `emptyNoRate` / `unknownNoRate`: falta la cotización, así que no hay
 * débito que comparar (nunca rate 1). Lo único que se sabe es el saldo contra 0.
 */
export type FundsCheck =
  | { status: "short"; debit: bigint; shortfall: FundsShortfall }
  | { status: "emptyNoRate" }
  | { status: "unknownNoRate" };

/** `null` = alcanza, o no hay monto. `debit: null` con monto = falta la tasa. Los pasivos los filtra quien llama. */
export function checkFunds({ debit, available, hasAmount }: { debit: bigint | null; available: bigint; hasAmount: boolean }): FundsCheck | null {
  if (!hasAmount) return null;
  if (debit === null) return { status: available > 0n ? "unknownNoRate" : "emptyNoRate" };
  const shortfall = computeFundsShortfall({ debit, available });
  return shortfall ? { status: "short", debit, shortfall } : null;
}

/** Sin tasa y con saldo nunca se bloquea: falta de cotización no impide guardar. */
export function fundsCheckBlocks(check: FundsCheck | null): boolean {
  return check?.status === "short" || check?.status === "emptyNoRate";
}

/**
 * El chequeo del borrador de captura, compartido por el aviso (`AmountStep`)
 * y el guardado (`CaptureFlow`): gasto o transferencia desde una cuenta de
 * liquidez. Ingresos y pasivos (pueden ir en negativo) no se chequean.
 */
export function checkDraftFunds(input: {
  draft: CaptureDraft;
  account: AccountRow | undefined;
  counterAccount: AccountRow | undefined;
  /** Rate sugerido origen → destino de una transferencia. */
  transferRate: bigint | null;
  /** Rate sugerido moneda tipeada → moneda de la cuenta. */
  captureRate: bigint | null;
  numberLocale: NumberLocale;
}): FundsCheck | null {
  const { draft, account, counterAccount, transferRate, captureRate, numberLocale } = input;
  if (draft.kind === "income" || !account || LIABILITY_ACCOUNT_KINDS.has(account.kind)) return null;
  const debit =
    draft.kind === "transfer"
      ? computeTransferDebitAmount(draft, account, counterAccount, transferRate, numberLocale, captureRate)
      : computeExpenseDebitAmount(draft, account, captureRate, numberLocale);
  const hasAmount = hasNonZeroAmount(draft.amountExpression, resolveAmountCurrency(draft, account, counterAccount), numberLocale);
  return checkFunds({ debit, available: account.currentBalance, hasAmount });
}

/**
 * La única candidata de "Usar {cuenta}": otra cuenta activa, de liquidez,
 * de la MISMA moneda (evita convertir y fijar una tasa en silencio) que
 * cubra el monto. Sin cotización se busca en `currency`, la moneda del monto. Gana la de uso más reciente; no se ofrece una lista.
 */
export function pickAlternativeAccount(input: {
  accounts: AccountRow[];
  current: AccountRow;
  debit: bigint;
  currency?: string | undefined;
  transactions: Pick<TransactionRow, "accountId" | "createdAt">[];
  now: Date;
}): AccountRow | null {
  const { accounts, current, debit, currency = current.currencyCode, transactions, now } = input;
  const ranked = rankRecentAccountsByUsage(accounts, transactions, { limit: accounts.length, now });
  return (
    ranked.find(
      (a) =>
        a.id !== current.id &&
        a.currencyCode === currency &&
        !LIABILITY_ACCOUNT_KINDS.has(a.kind) &&
        a.currentBalance >= debit
    ) ?? null
  );
}

export interface FundsActions {
  addIncome: boolean;
  adjustBalance: boolean;
  useAccount: boolean;
  /** Cargar la cotización que falta. */
  setRate: boolean;
}

/**
 * Con el PIN bloqueado la captura no muestra cifras ("escribir no revela,
 * leer sí"): ajustar saldo y ofrecer otra cuenta insinuarían saldos. Sin
 * tasa pero con saldo (`unknownNoRate`) no se sabe si falta plata: se
 * ofrece cargar la tasa, no un ingreso ni un ajuste.
 */
export function resolveFundsActions({ locked, hasAlternative, status = "short" }: { locked: boolean; hasAlternative: boolean; status?: FundsCheck["status"] }): FundsActions {
  const unknown = status === "unknownNoRate";
  return { addIncome: !unknown, adjustBalance: !unknown && !locked, useAccount: !locked && hasAlternative, setRate: unknown };
}

export type FundsMessageKey = "partial" | "empty" | "partialConverted" | "emptyConverted" | "locked" | "emptyNoRate" | "unknownNoRate";

/** Variante del mensaje (`capture.funds.<key>`). Ninguna de las que se usan bloqueado lleva cifras. */
export function resolveFundsMessage({ status = "short", empty, converted, locked }: { status?: FundsCheck["status"]; empty: boolean; converted: boolean; locked: boolean }): FundsMessageKey {
  if (status === "unknownNoRate") return "unknownNoRate";
  if (locked) return "locked";
  if (status === "emptyNoRate") return "emptyNoRate";
  if (converted) return empty ? "emptyConverted" : "partialConverted";
  return empty ? "empty" : "partial";
}

/**
 * Borrador de ingreso que reemplaza al gasto estacionado: misma fecha, en
 * la cuenta con poco saldo y el faltante ya cargado (`""` si no se puede
 * mostrar). Sin categoría, nota ni ráfaga: eso es del gasto.
 */
export function buildIncomeDraftForShortfall(input: { parked: CaptureDraft; accountId: string; amountExpression: string }): CaptureDraft {
  const { parked, accountId, amountExpression } = input;
  return {
    ...parked,
    kind: "income",
    amountExpression,
    // `""` = moneda de la cuenta.
    currency: "",
    accountId,
    counterAccountId: null,
    counterFxRateOverride: null,
    captureFxRateOverride: null,
    captureRateScope: "card",
    amountPinnedTo: "account",
    categoryId: null,
    payeeName: "",
    payeeId: null,
    note: "",
    tagIds: [],
    burstMode: false,
    burstCount: 0,
  };
}
