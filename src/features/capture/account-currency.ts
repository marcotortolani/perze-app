import { lastCaptureCurrencyFor } from "@/lib/analytics/account-usage";
import type { AccountRow, TransactionRow } from "@/lib/db/schema";

type CurrencyTx = Pick<TransactionRow, "accountId" | "createdAt" | "kind" | "currencyCode" | "originalCurrency" | "deletedAt">;

/**
 * Valor de `draft.currency` que le corresponde a una cuenta: la moneda en que
 * se cargó su último movimiento, o `""` ("la de la cuenta") cuando coincide
 * con la suya o no hay historial. `""` y la moneda de la cuenta resuelven lo
 * mismo, así que no se fija una moneda de sobra (evita un chip innecesario).
 */
export function currencyForAccount(account: Pick<AccountRow, "id" | "currencyCode">, transactions: readonly CurrencyTx[]): string {
  const last = lastCaptureCurrencyFor(account.id, transactions as CurrencyTx[]);
  return last && last !== account.currencyCode ? last : "";
}

/**
 * Qué moneda queda al cambiar de cuenta. Si la persona eligió la moneda a
 * mano en esta captura se respeta; si no, la captura "recuerda" la moneda
 * con la que suele cargar en la cuenta nueva.
 */
export function currencyAfterAccountChange(opts: {
  touchedByHand: boolean;
  current: string;
  account: Pick<AccountRow, "id" | "currencyCode">;
  transactions: readonly CurrencyTx[];
}): string {
  return opts.touchedByHand ? opts.current : currencyForAccount(opts.account, opts.transactions);
}
