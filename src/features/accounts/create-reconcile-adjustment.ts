import type { AccountRow, HouseholdRow, TransactionRow } from "@/lib/db/schema";
import type { Money } from "@/lib/money/money";
import { todayIso } from "@/lib/dates/today";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { resolveFxForAccountCurrency } from "@/features/capture/save-transaction";

/**
 * Crea el movimiento `adjustment` de una conciliación (E5). Lo comparten la
 * pantalla `/accounts/[id]/reconcile` y el sheet "Ajustar saldo" de la
 * captura (#031), para que los dos escriban exactamente el mismo ajuste.
 *
 * Un ajuste no es una compra en otra moneda — es una corrección del saldo,
 * en la moneda de la cuenta, de punta a punta. Igual necesita `amount_base`
 * para entrar en agregados en la moneda base, así que pasa por la MISMA
 * cadena de resolución (override → cotización del día → última conocida →
 * `pending`) que cualquier captura normal — nunca "identity o pending" a
 * mano. `todayIso()`, no un slice de `toISOString()`: ese toma el día en
 * UTC y en un huso negativo adelanta la fecha entre las 21:00 y las 00:00
 * locales (D10).
 */
export async function createReconcileAdjustment(input: {
  household: HouseholdRow;
  userId: string;
  account: AccountRow;
  /** Diferencia con signo (`computeReconcileDiff`), en la moneda de la cuenta. */
  diff: Money;
  note: string;
}): Promise<TransactionRow> {
  const { household, userId, account, diff, note } = input;
  const fx = await resolveFxForAccountCurrency(household, account.currencyCode, diff, todayIso());
  return transactionsRepo.create({
    householdId: household.id,
    createdBy: userId,
    kind: "adjustment",
    occurredAt: new Date().toISOString(),
    accountId: account.id,
    counterAccountId: null,
    amount: diff.amount,
    currencyCode: account.currencyCode,
    originalAmount: null,
    originalCurrency: null,
    originalRate: null,
    ...fx,
    counterAmount: null,
    counterCurrencyCode: null,
    counterFxRate: null,
    categoryId: null,
    payeeId: null,
    note,
    attachments: [],
    location: null,
    status: "cleared",
    // Las transacciones no admiten "custom" (solo la cuenta puede
    // serlo) — cae a "private" en vez de "household" para no filtrar
    // el movimiento a miembros que no tienen grant sobre la cuenta.
    visibility: account.visibility === "custom" ? "private" : account.visibility,
    recurringId: null,
    installmentGroupId: null,
    installmentNumber: null,
    installmentTotal: null,
    source: "manual",
  });
}
