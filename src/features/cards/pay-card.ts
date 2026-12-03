import type { AccountGroupRow, AccountRow, HouseholdRow, TransactionRow } from "@/lib/db/schema";
import type { NumberLocale } from "@/lib/money/parse";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import { money } from "@/lib/money/money";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { cardStatementsRepo, type CardStatement } from "@/lib/repos/card-statements-repo";
import type { Debt } from "@/lib/repos/debts-repo";
import { ensureTransactionOnServer } from "@/lib/offline/ensure-on-server";
import { completeCardLink, deferCardLink, type PendingCardLink } from "@/features/cards/pending-card-links";
import { saveDraftAsTransaction, resolveFxForAccountCurrency } from "@/features/capture/save-transaction";
import { effectiveCardCycleConfig, isCreditCardAccount } from "@/lib/analytics/card-cycle";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { todayIso } from "@/lib/dates/today";
import { transferCreditAmount } from "@/lib/repos/balance-effects";

export class PayCardError extends Error {}

export interface PayCardParams {
  household: HouseholdRow;
  userId: string;
  card: AccountRow;
  /** Tanda 4 — `null` si `card` no está agrupada (tarjeta de una sola moneda, sin cambios). */
  cardGroup: AccountGroupRow | null;
  source: AccountRow;
  amountExpression: string;
  numberLocale: NumberLocale;
  /** Deudas/planes de cuotas asociados a esta tarjeta (`useDebtsByAccount(card.id)`), para marcar cuotas del ciclo como pagas. */
  installmentDebts: readonly Debt[];
  /**
   * `true` cuando el usuario confirmó "con esto queda saldada" pese a que
   * el monto no coincide con lo esperado (`PayCardSheet`, reconciliación)
   * — genera un `adjustment` sobre la cuenta de la tarjeta por la
   * diferencia y fuerza el resumen a `paid`. `false`/`undefined`: pago
   * parcial normal, sin ajuste.
   */
  declareSettled?: boolean | undefined;
  /** Delta a reconciliar (`expected - applied`), solo se usa si `declareSettled`. */
  reconciliationDelta?: bigint | undefined;
  /** Texto de la nota del `adjustment` de reconciliación — lo resuelve el caller con `useTranslations()` (`cardCyclePage.settlementAdjustmentNote`); este módulo no es un componente y no puede llamar `t()`. */
  adjustmentNote: string;
  /**
   * Origen y destino en monedas distintas: el rate que `PayCardSheet` ya
   * mostró y, si el usuario lo ajustó (a mano o editando el monto de
   * origen), el que efectivamente se usó — nunca se vuelve a resolver acá
   * "por las dudas", porque eso podría diferir de lo que la pantalla
   * mostró justo antes de confirmar (WYSIWYG). `undefined`/`null` en
   * misma moneda, donde no aplica.
   */
  rateOverride?: bigint | null | undefined;
}

export interface PayCardResult {
  transaction: TransactionRow;
  statement: CardStatement | null;
  adjustment: TransactionRow | null;
  /**
   * `true` si la transferencia quedó guardada pero el resumen y/o las cuotas
   * todavía no se vincularon (la transacción no subió al servidor, o la
   * vinculación falló): se completan solas en el próximo ciclo del sync.
   * No es un error — la UI avisa, no reintenta.
   */
  linkPending: boolean;
}

/**
 * Único lugar que puede registrar un pago de tarjeta — reemplaza los dos
 * caminos que había antes (`handleSettle` en `/accounts/[id]/card`, que
 * vinculaba el pago pero quedaba permanentemente inalcanzable sin un
 * resumen; y `handlePayCard` en `/accounts/[id]`, siempre alcanzable pero
 * que nunca vinculaba nada). Los dos puntos de entrada de la UI
 * (`PayCardSheet`, montado desde ambas pantallas) llaman a esta única
 * función.
 */
export async function payCard(params: PayCardParams): Promise<PayCardResult> {
  const { household, userId, card, cardGroup, source, amountExpression, numberLocale, installmentDebts, declareSettled, reconciliationDelta, adjustmentNote, rateOverride } = params;

  // Mensajes de guarda en inglés técnico a propósito: son invariantes de
  // programación (`payCard()` solo se llama desde `PayCardSheet`, que ya
  // filtra las cuentas elegibles antes de que el usuario pueda tipear un
  // monto) — nunca deberían llegar a la UI. Si alguna vez lo hacen, es un
  // bug, no un mensaje que el usuario tenga que leer traducido.
  if (!isCreditCardAccount(card)) throw new PayCardError("card must be a credit_card account");
  if (isCreditCardAccount(source)) throw new PayCardError("source cannot be a credit_card account");
  if (source.id === card.id) throw new PayCardError("source and card must differ");
  if (source.archivedAt !== null) throw new PayCardError("source account is archived");

  // Si no hay resumen del ciclo actual todavía (el cron no corrió hoy, o la
  // cuenta es nueva), se abre acá mismo — pero si falla (offline:
  // `card_statements` vive solo en Supabase, sin espejo en Dexie) NO se
  // aborta: la transferencia se guarda igual, misma regla que rige
  // `needs_fx` ("guardar no puede fallar").
  const statement = await cardStatementsRepo.ensureCurrentCycle(card, effectiveCardCycleConfig(card, cardGroup));

  // Pineado al DESTINO (la tarjeta): el monto tipeado es "cuánto tengo que
  // cubrir de la tarjeta", no "cuánto sale de mi cuenta de origen" — así
  // se compara en la misma moneda contra `statement.statementBalance`.
  // `handleSettle` pineaba al origen antes de esta unificación: en una
  // tarjeta en otra moneda que la cuenta de origen, el monto tipeado se
  // interpretaba en la moneda equivocada antes de compararlo.
  const draft: CaptureDraft = {
    kind: "transfer",
    amountExpression,
    currency: card.currencyCode,
    accountId: source.id,
    counterAccountId: card.id,
    counterFxRateOverride: rateOverride ?? null,
    captureFxRateOverride: null,
    captureRateScope: "card",
    amountPinnedTo: "counterAccount",
    categoryId: null,
    occurredAt: new Date().toISOString(),
    payeeName: "",
    payeeId: null,
    note: "",
    tagIds: [],
    burstMode: false,
    burstCount: 0,
  };

  const transaction = await saveDraftAsTransaction({ draft, household, userId, account: source, counterAccount: card, numberLocale });
  // Sin cotización el destino no recibió nada todavía (#020): 0, no `amount`.
  const appliedToCard = transferCreditAmount(transaction);

  let adjustment: TransactionRow | null = null;
  let linkPending = false;
  if (statement) {
    if (declareSettled && reconciliationDelta !== undefined && reconciliationDelta !== 0n) {
      // El ajuste es una transacción local más (Dexie + outbox): no tiene
      // FK desde tablas solo-Supabase, así que se crea SIEMPRE y ANTES de
      // vincular el resumen — que la vinculación quede pendiente no puede
      // dejar la tarjeta sin conciliar.
      // Mismo literal `adjustment` que `/accounts/[id]/reconcile/page.tsx`
      // — no se inventa un mecanismo nuevo, se reusa el ya cerrado. Va
      // sobre la cuenta de la TARJETA (donde está la discrepancia), no la
      // de origen.
      // Mismo criterio que `/accounts/[id]/reconcile`: la resolución de FX
      // pasa por la cadena real (override → cotización del día → última
      // conocida → `pending`), nunca por un ternario "identity o pending"
      // a mano — este ajuste tampoco es una compra en otra moneda.
      // `todayIso()`, no `new Date().toISOString().slice(0,10)` — mismo
      // motivo que en `/accounts/[id]/reconcile/page.tsx` (D10): el slice
      // toma el día en UTC y pide la cotización de mañana en cualquier
      // huso negativo entre las 21:00 y las 00:00 locales.
      const adjustmentFx = await resolveFxForAccountCurrency(household, card.currencyCode, money(reconciliationDelta, card.currencyCode), todayIso());
      adjustment = await transactionsRepo.create({
        householdId: household.id,
        createdBy: userId,
        kind: "adjustment",
        occurredAt: new Date().toISOString(),
        accountId: card.id,
        counterAccountId: null,
        amount: reconciliationDelta,
        currencyCode: card.currencyCode,
        originalAmount: null,
        originalCurrency: null,
        originalRate: null,
        ...adjustmentFx,
        counterAmount: null,
        counterCurrencyCode: null,
        counterFxRate: null,
        categoryId: null,
        payeeId: null,
        note: adjustmentNote,
        attachments: [],
        location: null,
        status: "cleared",
        visibility: card.visibility === "custom" ? "private" : card.visibility,
        recurringId: null,
        installmentGroupId: null,
        installmentNumber: null,
        installmentTotal: null,
        source: "manual",
      });
    }

    // `card_statements.settlement_transaction_id` y `debt_schedule.transaction_id`
    // tienen FK a `transactions`, pero la transferencia recién guardada vive
    // en el outbox y sube cada 30 s: apuntarle antes da `23503` y dejaba el
    // pago a medias (con la transferencia ya guardada, el usuario reintentaba
    // y pagaba dos veces). Primero se asegura que exista en el servidor; si no
    // se puede, el vínculo queda pendiente y lo completa el sync.
    const link: PendingCardLink = {
      statementId: statement.id,
      transactionId: transaction.id,
      appliedToCard,
      declareSettled: declareSettled === true,
      statementLinked: false,
      installmentPlanIds: installmentDebts.filter((d) => d.kind === "installment_plan").map((d) => d.id),
      periodStart: statement.periodStart,
      periodEnd: statement.periodEnd,
    };
    if (await ensureTransactionOnServer(transaction.id)) {
      linkPending = !(await completeCardLink(link));
    } else {
      await deferCardLink(link);
      linkPending = true;
    }
  }

  return { transaction, statement, adjustment, linkPending };
}

/** `true` si el monto tipeado hoy es válido (mayor a cero) — mismo criterio que ya usaba `evaluateSettleAmount` en `card/page.tsx`. */
export function isValidPayAmount(expr: string, currency: string, numberLocale: NumberLocale): boolean {
  if (expr.trim() === "") return false;
  try {
    return evaluateKeypadExpression(expr, currency, numberLocale).amount > 0n;
  } catch {
    return false;
  }
}
