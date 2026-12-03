import type { AccountRow, CategoryRow, HouseholdRow, TransactionRow } from "@/lib/db/schema";
import { isSpendableAccount, LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";
import { transferBlockedByBalance } from "@/lib/analytics/transfer-guard";
import { convert, invertRate } from "@/lib/fx/rate";
import { money } from "@/lib/money/money";
import { numberLocaleForUiLocale, type Locale } from "@/i18n/formatting";
import { amountToExpression } from "@/features/capture/AmountStep";
import { saveDraftAsTransaction } from "@/features/capture/save-transaction";
import { ensureTransactionOnServer } from "@/lib/offline/ensure-on-server";
import { completeDebtLink, deferDebtLink, pendingScheduleIds } from "@/features/debts/pending-debt-links";
import { ensureInterestCategory } from "@/features/debts/interest-category";
import type { Debt } from "@/lib/repos/debts-repo";
import type { CaptureDraft } from "@/stores/capture-draft-store";

export class PayDebtError extends Error {}

/** Cuentas de las que se puede pagar: liquidez, no archivada y distinta de la cuenta de la deuda. */
export function debtPaymentSources(accounts: readonly AccountRow[], debtAccount: Pick<AccountRow, "id">): AccountRow[] {
  return accounts.filter((a) => a.id !== debtAccount.id && a.archivedAt === null && !LIABILITY_ACCOUNT_KINDS.has(a.kind));
}

function baseDraft(overrides: Partial<CaptureDraft>): CaptureDraft {
  return {
    kind: "transfer",
    amountExpression: "",
    currency: "",
    accountId: null,
    counterAccountId: null,
    counterFxRateOverride: null,
    captureFxRateOverride: null,
    captureRateScope: "card",
    amountPinnedTo: "account",
    categoryId: null,
    occurredAt: new Date().toISOString(),
    payeeName: "",
    payeeId: null,
    note: "",
    tagIds: [],
    burstMode: false,
    burstCount: 0,
    ...overrides,
  };
}

export interface PlanDebtPaymentInput {
  /** Moneda de la deuda: la de la cuenta del préstamo. Capital e interés se tipean en ella. */
  debtCurrency: string;
  source: AccountRow;
  debtAccount: AccountRow;
  /** Capital que baja la deuda. Mayor a cero. */
  principal: bigint;
  /** Interés pagado, opcional (0n = ninguno). Va como gasto, no como transferencia. */
  interest: bigint;
  /**
   * Origen y deuda en monedas distintas: unidades de `debtCurrency` por 1
   * del origen (misma dirección que `counterFxRateOverride`). `null` = sin
   * cotización: se guarda pendiente de resolver, nunca con rate 1.
   */
  rate: bigint | null;
  interestCategoryId: string | null;
  occurredAt: string;
  note: string;
  locale: Locale;
}

export interface DebtPaymentPlan {
  /** Capital: origen → cuenta del préstamo. Estructural (no es consumo). */
  transfer: CaptureDraft;
  /** Interés: gasto en la categoría "Intereses", `null` si no hay. */
  interestExpense: CaptureDraft | null;
  /** Cuánto sale en total del origen, en la moneda del origen. `null` si falta la cotización. */
  sourceDebit: bigint | null;
  /** Liquidez insuficiente: el pago se bloquea (saldo mínimo 0). */
  insufficientFunds: boolean;
  /** Otra moneda y sin cotización: se guarda sin conversión, pendiente de resolver. */
  fxPending: boolean;
}

/**
 * Arma, sin tocar nada, los dos movimientos de un pago de deuda: la
 * transferencia del capital y el gasto del interés. Una deuda no es un
 * gasto: pagar capital mueve plata entre cuentas y el patrimonio no cambia;
 * solo el interés es consumo.
 */
export function planDebtPayment(input: PlanDebtPaymentInput): DebtPaymentPlan {
  const { debtCurrency, source, debtAccount, principal, interest, rate, interestCategoryId, occurredAt, note, locale } = input;
  const crossCurrency = source.currencyCode !== debtAccount.currencyCode;

  const transfer = baseDraft({
    kind: "transfer",
    amountExpression: amountToExpression(principal, debtCurrency, locale),
    currency: debtCurrency,
    accountId: source.id,
    counterAccountId: debtAccount.id,
    counterFxRateOverride: crossCurrency ? rate : null,
    // Pineado al destino, como `payCard`: lo tipeado es cuánto baja la deuda.
    amountPinnedTo: "counterAccount",
    occurredAt,
    note,
  });

  const interestExpense =
    interest > 0n
      ? baseDraft({
          kind: "expense",
          amountExpression: amountToExpression(interest, debtCurrency, locale),
          currency: debtCurrency,
          accountId: source.id,
          // "unidades del origen por 1 de la deuda": la inversa del rate de la transferencia.
          captureFxRateOverride: crossCurrency && rate !== null ? invertRate(rate) : null,
          categoryId: interestCategoryId,
          occurredAt,
          note,
        })
      : null;

  const total = principal + interest;
  let sourceDebit: bigint | null;
  if (!crossCurrency) sourceDebit = total;
  else if (rate === null) sourceDebit = null;
  else sourceDebit = convert(money(total, debtCurrency), source.currencyCode, invertRate(rate)).amount;

  return {
    transfer,
    interestExpense,
    sourceDebit,
    insufficientFunds: transferBlockedByBalance(source, sourceDebit),
    fxPending: crossCurrency && rate === null,
  };
}

export interface PayDebtParams {
  household: HouseholdRow;
  userId: string;
  debt: Debt;
  debtAccount: AccountRow;
  source: AccountRow;
  principal: bigint;
  interest: bigint;
  rate: bigint | null;
  /** Cuotas del cronograma que este pago cubre (puede ser vacío: pago libre). */
  scheduleIds: readonly string[];
  note: string;
  /** Nombre localizado de la categoría de intereses (se busca o se crea al primer uso). */
  interestCategoryLabel: string;
  locale: Locale;
}

export interface PayDebtResult {
  transfer: TransactionRow;
  interestTransaction: TransactionRow | null;
  /** Transferencia guardada, pero las cuotas se marcan cuando suba al servidor (no es un error). */
  linkPending: boolean;
  /** El capital quedó registrado pero el gasto de interés no se pudo guardar: hay que cargarlo a mano (nunca reintentar el pago entero). */
  interestFailed: boolean;
}

/** El capital de un pago no puede superar lo que la cuenta del préstamo debe. */
export function principalExceedsOutstanding(principal: bigint, debtAccount: Pick<AccountRow, "currentBalance">): boolean {
  return principal > debtAccountOutstanding(debtAccount);
}

/** Error de un pago a un pasivo (deuda o pasivo de Facturación). Es un `PayDebtError`: los llamadores de deudas siguen atrapando uno solo. */
export class PayLiabilityError extends PayDebtError {}

export interface PayLiabilityAccountParams {
  household: HouseholdRow;
  userId: string;
  /** Cuenta pasivo que baja: la de un préstamo o un pasivo `payable` de Facturación. */
  liabilityAccount: AccountRow;
  /** Cuenta gastable de la que sale la plata. */
  source: AccountRow;
  /** Cuánto baja el pasivo, en la moneda del pasivo. Mayor a cero; sin pasar de lo que se debe salvo `allowOverpay` en un `payable`. */
  amount: bigint;
  /**
   * Origen y pasivo en monedas distintas: unidades de la moneda del pasivo por 1 del origen.
   * `null` = sin cotización: el pago se rechaza, nunca se asume rate 1.
   */
  rate: bigint | null;
  note: string;
  locale: Locale;
  /** Para que el pago y el gasto de interés de una deuda compartan instante. Por defecto, ahora. */
  occurredAt?: string | undefined;
  /**
   * Pagar de más: el pasivo pasa a saldo positivo ("a favor") en vez de rechazarse. Solo se respeta en una
   * cuenta `payable` de Facturación (#073); un préstamo o una tarjeta siguen con el tope de lo que se debe.
   */
  allowOverpay?: boolean | undefined;
}

/**
 * Transferencia de una cuenta gastable hacia una cuenta pasivo, con su FX si las monedas difieren. Es lo
 * que comparten pagar una deuda (`payDebt`, que además suma interés y cuotas) y pagar el impuesto o al
 * socio de Facturación (#071). No es un gasto: el patrimonio no cambia, solo se mueve plata entre cuentas.
 * Valida antes de escribir; si algo falla no queda nada guardado.
 */
export async function payLiabilityAccount(params: PayLiabilityAccountParams): Promise<TransactionRow> {
  const { household, userId, liabilityAccount, source, amount, rate, note, locale, allowOverpay = false } = params;

  if (!LIABILITY_ACCOUNT_KINDS.has(liabilityAccount.kind)) throw new PayLiabilityError("debt account must be a liability account");
  if (LIABILITY_ACCOUNT_KINDS.has(source.kind)) throw new PayLiabilityError("source must be a liquidity account");
  if (source.id === liabilityAccount.id) throw new PayLiabilityError("source and debt account must differ");
  if (amount <= 0n) throw new PayLiabilityError("principal must be positive");
  // Sin tope solo para un `payable` que lo pide: el sobrepago queda como saldo a favor y el próximo cobro lo netea.
  const overpayAllowed = allowOverpay && liabilityAccount.kind === "payable";
  if (!overpayAllowed && principalExceedsOutstanding(amount, liabilityAccount)) throw new PayLiabilityError("principal exceeds outstanding");

  const occurredAt = params.occurredAt ?? new Date().toISOString();
  const plan = planDebtPayment({ debtCurrency: liabilityAccount.currencyCode, source, debtAccount: liabilityAccount, principal: amount, interest: 0n, rate, interestCategoryId: null, occurredAt, note, locale });
  if (plan.insufficientFunds) throw new PayLiabilityError("insufficient funds");
  // Sin cotización entre monedas no se paga: con el monto anclado al destino quedaría el origen en 0 y el
  // pasivo bajaría entero. Nunca rate 1 (needs_fx): la UI pide la tasa antes de habilitar el pago.
  if (plan.fxPending) throw new PayLiabilityError("rate required across currencies");

  return saveDraftAsTransaction({ draft: plan.transfer, household, userId, account: source, counterAccount: liabilityAccount, numberLocale: numberLocaleForUiLocale(locale) });
}

/**
 * Único lugar que registra un pago de deuda (cuota, pago libre o saldar).
 * Orden: validar → categoría de intereses → transferencia → gasto de
 * interés → marcar cuotas. Si marcar las cuotas no se puede todavía (FK a
 * una transacción que sigue en el outbox) queda un vínculo pendiente: el
 * reintento es sobre el vínculo, nunca sobre la transferencia, para no
 * pagar dos veces.
 */
export async function payDebt(params: PayDebtParams): Promise<PayDebtResult> {
  const { household, userId, debt, debtAccount, source, principal, interest, rate, scheduleIds, note, interestCategoryLabel, locale } = params;

  // Invariantes de programación: la UI ya filtra esto.
  if (!LIABILITY_ACCOUNT_KINDS.has(debtAccount.kind)) throw new PayDebtError("debt account must be a liability account");
  // Los pasivos de Facturación se pagan por `payLiabilityAccount` (#071), no por una deuda.
  if (!isSpendableAccount(debtAccount)) throw new PayDebtError("debt account must not be a payable account");
  if (LIABILITY_ACCOUNT_KINDS.has(source.kind)) throw new PayDebtError("source must be a liquidity account");
  if (source.id === debtAccount.id) throw new PayDebtError("source and debt account must differ");
  // `payLiabilityAccount` baja el pasivo en la moneda de SU cuenta: la moneda de la deuda (en la que se tipean
  // capital e interés) tiene que ser la misma, o el monto se leería en otra moneda.
  if (debt.currencyCode !== debtAccount.currencyCode) throw new PayDebtError("debt currency must match the debt account");
  if (principal <= 0n) throw new PayDebtError("principal must be positive");
  if (interest < 0n) throw new PayDebtError("interest cannot be negative");

  if (principalExceedsOutstanding(principal, debtAccount)) throw new PayDebtError("principal exceeds outstanding");
  // Una cuota con un pago ya registrado (vínculo pendiente) no se paga otra vez.
  if (scheduleIds.length > 0) {
    const locked = await pendingScheduleIds();
    if (scheduleIds.some((id) => locked.has(id))) throw new PayDebtError("installment payment already registered");
  }

  const occurredAt = new Date().toISOString();
  const plan = planDebtPayment({ debtCurrency: debt.currencyCode, source, debtAccount, principal, interest, rate, interestCategoryId: null, occurredAt, note, locale });
  // Primero los fondos: no se crea la categoría "Intereses" para un pago que se va a rechazar.
  if (plan.insufficientFunds) throw new PayDebtError("insufficient funds");
  // Sin cotización entre monedas no se paga: `saveDraftAsTransaction` con el
  // monto anclado al destino dejaría el origen en 0 y bajaría la deuda entera
  // (no queda "pendiente" en el sentido de #020). La UI pide la tasa antes.
  if (plan.fxPending) throw new PayDebtError("rate required across currencies");
  let category: CategoryRow | null = null;
  if (interest > 0n) category = await ensureInterestCategory({ household, userId, label: interestCategoryLabel });

  const numberLocale = numberLocaleForUiLocale(locale);
  // El capital es una transferencia a un pasivo: lo registra `payLiabilityAccount` (mismo instante que el interés).
  const transfer = await payLiabilityAccount({ household, userId, liabilityAccount: debtAccount, source, amount: principal, rate, note, locale, occurredAt });
  // Desde acá el capital YA está registrado: nada de lo que siga puede tirar,
  // o la UI diría "no se guardó" y un reintento duplicaría la transferencia.
  let interestTransaction: TransactionRow | null = null;
  let interestFailed = false;
  if (plan.interestExpense) {
    try {
      interestTransaction = await saveDraftAsTransaction({ draft: { ...plan.interestExpense, categoryId: category?.id ?? null }, household, userId, account: source, numberLocale });
    } catch {
      interestFailed = true;
    }
  }

  let linkPending = false;
  if (scheduleIds.length > 0) {
    const link = { transactionId: transfer.id, scheduleIds: [...scheduleIds] };
    // Mismo criterio que el interés: el capital ya se guardó, así que un fallo
    // acá (Dexie o red) no puede llegar a la UI como "no se guardó" — un
    // reintento duplicaría la transferencia. Se informa como vínculo pendiente.
    try {
      if (await ensureTransactionOnServer(transfer.id)) {
        linkPending = !(await completeDebtLink(link));
      } else {
        await deferDebtLink(link);
        linkPending = true;
      }
    } catch {
      linkPending = true;
    }
  }
  return { transfer, interestTransaction, linkPending, interestFailed };
}

/**
 * Cuánto capital queda por pagar según la cuenta del préstamo (la fuente de
 * verdad cuando no hay cronograma: ahí también cae lo que se acumuló). Nunca negativo.
 */
export function debtAccountOutstanding(debtAccount: Pick<AccountRow, "currentBalance">): bigint {
  return debtAccount.currentBalance < 0n ? -debtAccount.currentBalance : 0n;
}

/** Después de saldar, ¿la cuenta del préstamo quedó en 0 y se puede ofrecer archivarla? */
export function isDebtAccountSettled(debtAccount: Pick<AccountRow, "currentBalance">, principalPaid: bigint): boolean {
  return debtAccount.currentBalance + principalPaid >= 0n;
}

export interface AddToDebtInput {
  debtAccount: AccountRow;
  target: AccountRow;
  amount: bigint;
  /** `target` en otra moneda que la deuda: unidades de `target` por 1 de la deuda (conversión de transferencia, nunca 1 inventado). */
  rate: bigint | null;
  occurredAt: string;
  note: string;
  locale: Locale;
}

/**
 * "Sumar a la deuda": llegó más plata prestada. Es una transferencia
 * préstamo → cuenta elegida: el préstamo baja (más negativo) y la caja sube.
 * No es ingreso (no mejora el patrimonio) ni toca el capital histórico
 * (`debts.principal`). Para una compra pagada con la deuda no hace falta
 * nada nuevo: se carga un gasto normal eligiendo la cuenta del préstamo.
 */
export function planAddToDebt(input: AddToDebtInput): CaptureDraft {
  const { debtAccount, target, amount, rate, occurredAt, note, locale } = input;
  return baseDraft({
    kind: "transfer",
    amountExpression: amountToExpression(amount, debtAccount.currencyCode, locale),
    currency: debtAccount.currencyCode,
    accountId: debtAccount.id,
    counterAccountId: target.id,
    counterFxRateOverride: target.currencyCode !== debtAccount.currencyCode ? rate : null,
    occurredAt,
    note,
  });
}

export async function addToDebt(params: AddToDebtInput & { household: HouseholdRow; userId: string }): Promise<TransactionRow> {
  const { household, userId, debtAccount, target, amount } = params;
  if (!LIABILITY_ACCOUNT_KINDS.has(debtAccount.kind)) throw new PayDebtError("debt account must be a liability account");
  if (!isSpendableAccount(debtAccount)) throw new PayDebtError("debt account must not be a payable account");
  if (LIABILITY_ACCOUNT_KINDS.has(target.kind)) throw new PayDebtError("target must be a liquidity account");
  if (amount <= 0n) throw new PayDebtError("amount must be positive");
  return saveDraftAsTransaction({ draft: planAddToDebt(params), household, userId, account: debtAccount, counterAccount: target, numberLocale: numberLocaleForUiLocale(params.locale) });
}
