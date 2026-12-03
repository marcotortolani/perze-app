import type { AccountKind } from "../db/schema";
import { LIABILITY_ACCOUNT_KINDS } from "./balances";

/**
 * ¿Una transferencia se bloquea por saldo insuficiente en el origen?
 * Solo las cuentas de liquidez tienen saldo mínimo 0. Una tarjeta o un
 * préstamo (`LIABILITY_ACCOUNT_KINDS`) puede ir más negativo: sacar plata
 * de un préstamo hacia una caja es justamente "me prestaron más", y el
 * guard viejo lo hacía imposible (el préstamo siempre tiene saldo <= 0).
 * `debit` en la moneda del origen; `null` (falta un dato) nunca bloquea.
 */
export function transferBlockedByBalance(source: { kind: AccountKind; currentBalance: bigint } | null | undefined, debit: bigint | null): boolean {
  if (!source || debit === null) return false;
  if (LIABILITY_ACCOUNT_KINDS.has(source.kind)) return false;
  return debit > source.currentBalance;
}
