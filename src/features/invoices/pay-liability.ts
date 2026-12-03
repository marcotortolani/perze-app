import type { AccountRow } from "@/lib/db/schema";
import { transferBlockedByBalance } from "@/lib/analytics/transfer-guard";
import { convert, invertRate } from "@/lib/fx/rate";
import { money } from "@/lib/money/money";

/** Qué impide pagar con lo que hay cargado en la hoja. Siempre con el dato para proponer la corrección. */
export type LiabilityPaymentIssue =
  | { kind: "zero" }
  /** Otra moneda y sin cotización: no se paga con rate 1 inventado (`needs_fx`). */
  | { kind: "noRate" }
  /** La cuenta de liquidez quedaría bajo 0: lo máximo que alcanza, en la moneda del pasivo. */
  | { kind: "insufficient"; available: bigint };

export interface CheckLiabilityPaymentInput {
  liabilityAccount: Pick<AccountRow, "currentBalance" | "currencyCode">;
  source: Pick<AccountRow, "kind" | "currentBalance" | "currencyCode">;
  /** En la moneda del pasivo. */
  amount: bigint;
  /** Unidades de la moneda del pasivo por 1 del origen; `null` = sin cotización. */
  rate: bigint | null;
}

/** Cuánto sale del origen (su moneda) para bajar el pasivo en `amount`. `null` si falta la cotización. */
function sourceDebit(input: CheckLiabilityPaymentInput, amount: bigint): bigint | null {
  const { liabilityAccount, source, rate } = input;
  if (source.currencyCode === liabilityAccount.currencyCode) return amount;
  if (rate === null) return null;
  return convert(money(amount, liabilityAccount.currencyCode), source.currencyCode, invertRate(rate)).amount;
}

/** Lo máximo que se puede pagar desde `source` sin dejarla bajo 0, en la moneda del pasivo. */
function maxAffordable(input: CheckLiabilityPaymentInput): bigint {
  const { liabilityAccount, source, rate } = input;
  if (source.currentBalance <= 0n) return 0n;
  let available =
    source.currencyCode === liabilityAccount.currencyCode
      ? source.currentBalance
      : rate === null
        ? 0n
        : convert(money(source.currentBalance, source.currencyCode), liabilityAccount.currencyCode, rate).amount;
  // El redondeo de la conversión puede pasarse por una unidad mínima: se baja hasta que el débito entre.
  for (let guard = 0; guard < 1000 && available > 0n; guard++) {
    const debit = sourceDebit(input, available);
    if (debit === null || !transferBlockedByBalance(source, debit)) break;
    available -= 1n;
  }
  return available;
}

/**
 * Valida un pago a un pasivo sin tocar nada (la hoja lo usa para habilitar el botón y para decir qué hacer).
 * Mismo criterio que `payLiabilityAccount`, que lo vuelve a validar antes de escribir. Orden: monto,
 * cotización, liquidez. Pagar de más ya no es un error (#073): queda a favor, ver `creditAfterPayment`.
 */
export function checkLiabilityPayment(input: CheckLiabilityPaymentInput): LiabilityPaymentIssue | null {
  if (input.amount <= 0n) return { kind: "zero" };
  const debit = sourceDebit(input, input.amount);
  if (debit === null) return { kind: "noRate" };
  if (transferBlockedByBalance(input.source, debit)) return { kind: "insufficient", available: maxAffordable(input) };
  return null;
}

/**
 * El aviso "falta cotización" solo tiene sentido cuando la query de la tasa sugerida terminó: mientras carga, la tasa es
 * `null` y `checkLiabilityPayment` devuelve `noRate` un instante, lo que mostraría un aviso falso (B5). El pago sigue
 * bloqueado mientras tanto; solo el aviso espera.
 */
export function shouldShowNoRateNotice(issue: LiabilityPaymentIssue | null, rateLoading: boolean): boolean {
  return issue?.kind === "noRate" && !rateLoading;
}

/** Saldo a favor de un pasivo (saldo positivo), nunca negativo. 0 si no hay o si se debe algo. */
export function liabilityCredit(liabilityAccount: Pick<AccountRow, "currentBalance">): bigint {
  return liabilityAccount.currentBalance > 0n ? liabilityAccount.currentBalance : 0n;
}

/**
 * Lo que se debe de un pasivo (saldo negativo), en positivo. 0 si no se debe nada.
 * Misma regla que `debtAccountOutstanding`; no se importa de `debts/pay-debt` porque arrastra
 * el cliente de base (env) a este módulo puro.
 */
export function liabilityOwed(liabilityAccount: Pick<AccountRow, "currentBalance">): bigint {
  return liabilityAccount.currentBalance < 0n ? -liabilityAccount.currentBalance : 0n;
}

/** Cuánto queda a favor después de pagar `amount` (en la moneda del pasivo). 0 si el pago no llega a cubrir lo que se debe. */
export function creditAfterPayment(liabilityAccount: Pick<AccountRow, "currentBalance">, amount: bigint): bigint {
  const balance = liabilityAccount.currentBalance + amount;
  return balance > 0n ? balance : 0n;
}
