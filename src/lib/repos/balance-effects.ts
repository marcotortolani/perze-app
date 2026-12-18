import type { TransactionKind, TransactionStatus } from "../db/schema";
import { isPendingTransfer } from "../fx/missing-rate";

export interface BalanceEffect {
  accountId: string;
  /** Delta a aplicar sobre `accounts.currentBalance`, en la moneda de esa cuenta. */
  delta: bigint;
}

export interface TransactionForEffects {
  kind: TransactionKind;
  amount: bigint;
  accountId: string;
  counterAccountId: string | null;
  counterAmount: bigint | null;
  /** Moneda de la cuenta origen / destino: con las dos se detecta el cruce de monedas (#020). */
  currencyCode: string;
  counterCurrencyCode: string | null;
  /** Un borrador ("Por revisar", #087) no mueve saldo hasta confirmarse. Sin `status`, cuenta como confirmado. */
  status?: TransactionStatus;
}

/**
 * Lo que recibe la cuenta destino de una transferencia, en su moneda. Con
 * cruce de monedas y sin `counterAmount` (sin cotización) es 0: acreditar
 * `amount` sería un rate 1 inventado (#020). Misma moneda: 1:1.
 *
 * Regla compartida con `recompute_account_balance` y `summary_account_balances`
 * en Postgres: cruza monedas si `counterCurrencyCode` (en SQL,
 * `COALESCE(t.counter_currency_code, <moneda de la cuenta destino>)`) difiere de
 * `currencyCode`. Si el destino no declara moneda (`counterCurrencyCode` null)
 * se trata como misma moneda (1:1), igual que antes.
 */
export function transferCreditAmount(tx: TransactionForEffects): bigint {
  if (tx.counterAmount !== null) return tx.counterAmount;
  return isPendingTransfer({ ...tx, amountBase: null }) ? 0n : tx.amount;
}

/**
 * Reemplaza el trigger de Postgres de `docs/01-arquitectura-datos.md`
 * § 2.7 ("Saldos: snapshot + delta") mientras el saldo se mantiene en
 * Dexie: qué le pasa a `current_balance` de cada cuenta involucrada.
 * Función pura — el repo la usa para aplicar (al crear) y revertir (al
 * editar/borrar) dentro de una transacción de Dexie.
 */
export function computeTransactionEffects(tx: TransactionForEffects): BalanceEffect[] {
  // Igual que `recompute_account_balance` (20261211090000): un borrador suma 0.
  if (tx.status === "draft") return [];
  switch (tx.kind) {
    case "expense":
      return [{ accountId: tx.accountId, delta: -tx.amount }];
    case "income":
      return [{ accountId: tx.accountId, delta: tx.amount }];
    case "adjustment":
      // `amount` ya trae el signo del ajuste (doc § 2.5).
      return [{ accountId: tx.accountId, delta: tx.amount }];
    case "investing":
      // Mismo criterio que `adjustment`: el signo ya viaja en `amount`
      // (negativo compra, positivo venta) — ver `recompute_account_balance`.
      return [{ accountId: tx.accountId, delta: tx.amount }];
    case "transfer": {
      if (!tx.counterAccountId) {
        throw new Error("Una transferencia necesita counterAccountId");
      }
      return [
        { accountId: tx.accountId, delta: -tx.amount },
        { accountId: tx.counterAccountId, delta: transferCreditAmount(tx) },
      ];
    }
  }
}

export function reverseEffects(effects: BalanceEffect[]): BalanceEffect[] {
  return effects.map((e) => ({ accountId: e.accountId, delta: -e.delta }));
}

/** Suma los deltas de varios efectos por cuenta, para aplicar un solo write por cuenta. */
export function mergeEffectsByAccount(effects: BalanceEffect[]): Map<string, bigint> {
  const merged = new Map<string, bigint>();
  for (const e of effects) {
    merged.set(e.accountId, (merged.get(e.accountId) ?? 0n) + e.delta);
  }
  return merged;
}
