import type { Debt, DebtScheduleItem } from "../repos/debts-repo";
import type { AccountKind } from "../db/schema";
import { LIABILITY_ACCOUNT_KINDS } from "./balances";

/** Lo mínimo de una cuenta que hace falta para calcular el pendiente. */
export interface LinkedAccountForDebt {
  kind: AccountKind;
  currencyCode: string;
  currentBalance: bigint;
}

/**
 * Pendiente de una deuda, en SU moneda (`debt.currencyCode`) — la lista y el
 * detalle tienen que mostrar el mismo número. Orden de fuentes:
 * 0. deuda propia con cuenta de préstamo (`loan`) vinculada en su moneda: el saldo de esa cuenta;
 * 1. con cronograma: Σ de las cuotas sin pagar;
 * 2. sin cronograma y con cuenta pasiva vinculada en la misma moneda:
 *    `-currentBalance` (nunca negativo);
 * 3. sin nada más: el capital original (`principal`).
 *
 * Si la cuenta está en otra moneda NO se usa su saldo: convertirlo exige una
 * cotización y este helper es puro; se cae al capital, que sí está en la
 * moneda de la deuda.
 */
export function debtOutstanding(debt: Pick<Debt, "principal" | "currencyCode"> & { kind?: Debt["kind"] }, schedule: readonly DebtScheduleItem[], linkedAccount: LinkedAccountForDebt | null | undefined): bigint {
  // Una deuda respaldada por su cuenta de préstamo (no un plan de cuotas, cuya
  // cuenta es la tarjeta) debe lo que dice esa cuenta: incluye lo que se sumó
  // después con "Sumar a la deuda" y no depende de cuántas cuotas queden.
  // Solo una cuenta `loan`: una tarjeta (también pasiva) mezcla otras compras en
  // su saldo, que no son de esta deuda — ahí manda el cronograma.
  if (debt.kind !== undefined && debt.kind !== "installment_plan" && linkedAccount?.kind === "loan" && linkedAccount.currencyCode === debt.currencyCode) {
    return linkedAccount.currentBalance < 0n ? -linkedAccount.currentBalance : 0n;
  }
  if (schedule.length > 0) {
    return schedule.reduce((sum, item) => (item.paidAt === null ? sum + item.principalAmount + item.interestAmount : sum), 0n);
  }
  if (linkedAccount && LIABILITY_ACCOUNT_KINDS.has(linkedAccount.kind) && linkedAccount.currencyCode === debt.currencyCode) {
    return linkedAccount.currentBalance < 0n ? -linkedAccount.currentBalance : 0n;
  }
  return debt.principal;
}

/**
 * Moneda con la que nace una deuda: la del movimiento de origen (una compra
 * en USD pasada a cuotas es una deuda en USD), si no la de la cuenta
 * vinculada, y recién al final la base. Cada deuda guarda SU moneda; los
 * totales en base se convierten aparte, con `needs_fx` si falta cotización.
 */
export function resolveDebtCurrency(sourceCurrency: string | null | undefined, accountCurrency: string | null | undefined, baseCurrency: string): string {
  return sourceCurrency ?? accountCurrency ?? baseCurrency;
}
