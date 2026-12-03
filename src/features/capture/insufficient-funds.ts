import type { AccountRow, TransactionRow } from "@/lib/db/schema";
import { LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";
import { rankRecentAccountsByUsage } from "@/lib/analytics/account-usage";
import type { CaptureDraft } from "@/stores/capture-draft-store";

/** #031 — lógica pura del aviso de saldo insuficiente en la captura de un gasto. Todo en `bigint`, en la moneda de la cuenta. */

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
 * La única candidata de "Usar {cuenta}": otra cuenta activa, de liquidez,
 * de la MISMA moneda (evita convertir y fijar una tasa en silencio) que
 * cubra el gasto. Gana la de uso más reciente; no se ofrece una lista.
 */
export function pickAlternativeAccount(input: {
  accounts: AccountRow[];
  current: AccountRow;
  debit: bigint;
  transactions: Pick<TransactionRow, "accountId" | "createdAt">[];
  now: Date;
}): AccountRow | null {
  const { accounts, current, debit, transactions, now } = input;
  const ranked = rankRecentAccountsByUsage(accounts, transactions, { limit: accounts.length, now });
  return (
    ranked.find(
      (a) =>
        a.id !== current.id &&
        a.currencyCode === current.currencyCode &&
        !LIABILITY_ACCOUNT_KINDS.has(a.kind) &&
        a.currentBalance >= debit
    ) ?? null
  );
}

export interface FundsActions {
  addIncome: boolean;
  adjustBalance: boolean;
  useAccount: boolean;
}

/**
 * Con el PIN bloqueado la captura no muestra cifras ("escribir no revela,
 * leer sí"): ajustar saldo y ofrecer otra cuenta insinuarían saldos, así
 * que queda solo "Cargar ingreso".
 */
export function resolveFundsActions({ locked, hasAlternative }: { locked: boolean; hasAlternative: boolean }): FundsActions {
  if (locked) return { addIncome: true, adjustBalance: false, useAccount: false };
  return { addIncome: true, adjustBalance: true, useAccount: hasAlternative };
}

export type FundsMessageKey = "partial" | "empty" | "partialConverted" | "emptyConverted" | "locked";

/** Variante del mensaje (`capture.funds.<key>`). Bloqueado nunca lleva cifras. */
export function resolveFundsMessage({ empty, converted, locked }: { empty: boolean; converted: boolean; locked: boolean }): FundsMessageKey {
  if (locked) return "locked";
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
