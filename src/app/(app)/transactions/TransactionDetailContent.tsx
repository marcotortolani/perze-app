"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Button, EmptyState, FxEditor, Keypad, ListRow, Sheet, Skeleton, StatusBadge } from "@/design-system";
import type { IconName } from "@/design-system/core/Icon";
import { useModalWindow } from "@/components/modal";
import { useCurrentHousehold } from "@/hooks/use-current-household";
import { useAccounts } from "@/hooks/use-accounts";
import { useCategories } from "@/hooks/use-categories";
import { usePayees } from "@/hooks/use-payees";
import { useTags } from "@/hooks/use-tags";
import { useTagIdsForTransaction } from "@/hooks/use-transaction-tags";
import { useHouseholdMembers } from "@/hooks/use-household-members";
import { useEffectiveUserId } from "@/hooks/use-current-user";
import { useInvalidateAfterTransactionWrite, useTransaction, useTransactions } from "@/hooks/use-transactions";
import { useCategoryLabel } from "@/hooks/use-category-label";
import { useConfirmDraft } from "@/hooks/use-draft-transactions";
import { useRecurringRule } from "@/hooks/use-recurring-rules";
import { useTrade } from "@/hooks/use-investments";
import { isCreditCardAccount } from "@/lib/analytics/card-cycle";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { canResolveCaptureFx, resolvePendingFx } from "@/features/movements/resolve-pending-fx";
import { ResolveCaptureFxSheet } from "@/features/movements/ResolveCaptureFxSheet";
import { useGeneratedLockNotice } from "@/features/invoices/use-generated-lock-notice";
import { useDeleteTransactionWithUndo } from "@/features/movements/use-delete-transaction";
import { fxRepo } from "@/lib/repos/fx-repo";
import { todayIso } from "@/lib/dates/today";
import { formatRateTrimmed, invertRate, rateFromInteger, roundRateForDisplay, RATE_SCALE, type ScaledRate } from "@/lib/fx/rate";
import { appendKeypadRateDigit, parseKeypadRate } from "@/lib/fx/rate-keypad";
import { money } from "@/lib/money/money";
import { decimalSeparatorForLocale, formatNumericDate, formatTimeOfDay, type Locale } from "@/i18n/formatting";
import { useDateFormatPreference } from "@/stores/format-preferences-store";
import { TransactionHeroAmount } from "./TransactionHeroAmount";
import { isEditableKind } from "@/features/movements/editable-kind";
import { buildAdjustmentPatch, buildAdjustmentUndoPatch, canConvertToAdjustment, canMarkAsPayment } from "@/features/movements/convert-to-adjustment";
import { useHasSplitChildren } from "@/features/movements/use-has-split-children";
import { CollectionBreakdown } from "@/features/movements/CollectionBreakdown";
import { collectionAccountOf, collectionBreakdown } from "@/features/movements/invoice-collection-rows";

/**
 * "1 <moneda fuerte> = N <moneda débil>", que es como se lee un tipo de
 * cambio. `rate` viene siempre en la dirección `quote` por 1 de `base`; si
 * es menor a 1 se invierte SOLO para mostrar — "1 USD = 1.520 ARS", nunca
 * "1 ARS = 0,000506072874 USD", que es lo que da el rate crudo. El valor
 * guardado no se toca: `fx_rate` se congela (`CLAUDE.md`).
 *
 * Sirve para las dos conversiones —la de captura y la de moneda base—
 * porque las dos guardan el rate con el mismo criterio.
 */
function formatRateLine(rate: ScaledRate, base: string, quote: string, locale: Locale): string {
  const inverted = rate < RATE_SCALE;
  const displayRate = roundRateForDisplay(inverted ? invertRate(rate) : rate);
  const [from, to] = inverted ? [quote, base] : [base, quote];
  const [intPart, fracPart = ""] = formatRateTrimmed(displayRate).split(".");
  const formatted = fracPart ? `${intPart}${decimalSeparatorForLocale(locale)}${fracPart}` : intPart;
  return `1 ${from} = ${formatted} ${to}`;
}

const FX_SOURCE_MESSAGE_KEY = {
  identity: "transactions.detail.fxSource.identity",
  manual: "transactions.detail.fxSource.manual",
  api: "transactions.detail.fxSource.api",
  inherited: "transactions.detail.fxSource.inherited",
  pending: "transactions.detail.fxSource.pending",
} as const;

/**
 * D3 — detalle de transacción. Bloque D, Fase 7.
 *
 * Recibe el id por prop, no por `params`: el detalle dejó de ser una ruta
 * propia y pasó a ser una selección dentro de `/transactions?tx=<id>` (ver la
 * nota larga en `page.tsx`).
 *
 * NO llama a `usePageHeader`: lo hace el contenedor (`page.tsx`), igual que
 * `AccountDetailContent`. En desktop la lista y el detalle están montados a la
 * vez, y `usePageHeader` sobrescribe el config en cada render sin cleanup, así
 * que dos consumidores se pisan.
 */
export function TransactionDetailContent({ id }: { id: string }) {
  const t = useTranslations();
  const inWindow = useModalWindow();
  const locale = useLocale() as Locale;
  const dateFormat = useDateFormatPreference();
  const categoryLabel = useCategoryLabel();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: household } = useCurrentHousehold();
  const { data: accounts = [] } = useAccounts(household?.id);
  const { data: categories = [] } = useCategories(household?.id);
  const { data: payees = [] } = usePayees(household?.id);
  const { data: tags = [] } = useTags(household?.id);
  const { data: tagIds = [] } = useTagIdsForTransaction(id);
  const { data: members = [] } = useHouseholdMembers(household?.id);
  const userId = useEffectiveUserId();
  const { data: transaction, isLoading } = useTransaction(id);
  const { data: recurringRule } = useRecurringRule(transaction?.recurringId ?? undefined);
  const { data: linkedTrade } = useTrade(transaction?.tradeId);
  // #113 — las patas hermanas de un cobro de factura, para el desglose. Solo se pide la lista si este movimiento es una pata.
  const { data: householdTransactions = [] } = useTransactions(transaction?.invoiceId != null ? household?.id : undefined);
  const invalidateTransactions = useInvalidateAfterTransactionWrite(household?.id);
  const deleteTransaction = useDeleteTransactionWithUndo(household?.id);
  const confirmDraft = useConfirmDraft(household?.id);
  const noticeIfGenerated = useGeneratedLockNotice();
  const decimalSeparator = decimalSeparatorForLocale(locale);
  // Splits/shares: hasta saberlo no se ofrece "Convertir en ajuste".
  const hasChildren = useHasSplitChildren(
    id,
    !!transaction && (transaction.kind === "expense" || transaction.kind === "income"),
    household?.enabledModules.includes("family") ?? false
  );

  // Resolver FX de ESTE movimiento puntual — mismo patrón que
  // `/accounts/resolve-fx` (E8, bulk), pero sin agrupar por moneda: acá
  // solo hay una transacción, así que no hace falta `setManualOverride`
  // ni tocar las demás pendientes de la misma moneda.
  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveRate, setResolveRate] = useState<ScaledRate>(rateFromInteger(1));
  const [resolveKeypadDigits, setResolveKeypadDigits] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  // #055 — la otra conversión (moneda tipeada → cuenta) tiene su propia hoja.
  const [captureFxOpen, setCaptureFxOpen] = useState(false);

  if (isLoading || !household) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 24 }}>
        <Skeleton height={48} />
        <Skeleton height={200} />
      </div>
    );
  }

  if (!transaction) {
    return (
      <EmptyState message={t("transactions.detail.notFound")} actionLabel={t("transactions.detail.backToList")} onAction={() => router.push("/transactions")} />
    );
  }

  const collectionLegs =
    transaction.invoiceId !== null
      ? householdTransactions.filter((tx) => tx.invoiceId === transaction.invoiceId && collectionAccountOf(tx) === collectionAccountOf(transaction))
      : [];
  const breakdown = collectionLegs.length > 1 ? collectionBreakdown(collectionLegs) : null;
  const account = accounts.find((a) => a.id === transaction.accountId);
  const counterAccount = transaction.counterAccountId ? accounts.find((a) => a.id === transaction.counterAccountId) : undefined;
  // Un `transfer` cuyo destino es una tarjeta de crédito ES un pago de
  // tarjeta, por definición — se deriva acá, no depende de que exista un
  // vínculo a `card_statements` (los pagos hechos antes de esta
  // distinción, o hechos offline, nunca lo tuvieron). Es el lugar de la
  // app donde más confunde ver "Transferencia" sin más contexto.
  const cardPayment = transaction.kind === "transfer" && !!counterAccount && isCreditCardAccount(counterAccount);
  const category = transaction.categoryId ? categories.find((c) => c.id === transaction.categoryId) : undefined;
  const payee = transaction.payeeId ? payees.find((p) => p.id === transaction.payeeId) : undefined;
  const tagNames = tagIds.map((tagId) => tags.find((tag) => tag.id === tagId)?.name).filter((name): name is string => !!name);
  const polarity = transaction.kind === "income" ? "positive" : transaction.kind === "transfer" || transaction.kind === "adjustment" || transaction.kind === "investing" ? "neutral" : "negative";

  const handleDelete = async () => {
    // No volver si no se borró (movimiento generado por una factura): la persona tiene que leer el aviso acá.
    if (!(await deleteTransaction(transaction.id))) return;
    // `back()`, no `replace`/`push` — este detalle se abre con push
    // desde varios lugares (lista, home, calendario, tarjeta, cuenta), que
    // ya está en el historial justo debajo en cualquiera de los casos.
    // `replace("/transactions")` no solo duplicaba esa entrada — también
    // ignoraba los otros 4 puntos de entrada y mandaba siempre a la lista
    // aunque se hubiera llegado desde otro lado. `back()` vuelve a donde
    // realmente se estaba.
    router.back();
  };

  const handleDuplicate = async () => {
    const copy = await transactionsRepo.create({
      householdId: transaction.householdId,
      createdBy: transaction.createdBy,
      kind: transaction.kind,
      occurredAt: new Date().toISOString(),
      accountId: transaction.accountId,
      counterAccountId: transaction.counterAccountId,
      amount: transaction.amount,
      currencyCode: transaction.currencyCode,
      originalAmount: transaction.originalAmount,
      originalCurrency: transaction.originalCurrency,
      originalRate: transaction.originalRate,
      fxRate: transaction.fxRate,
      fxSource: transaction.fxSource,
      fxProvider: transaction.fxProvider,
      fxQuoteKind: transaction.fxQuoteKind,
      fxResolvedAt: transaction.fxResolvedAt,
      amountBase: transaction.amountBase,
      counterAmount: transaction.counterAmount,
      counterCurrencyCode: transaction.counterCurrencyCode,
      counterFxRate: transaction.counterFxRate,
      categoryId: transaction.categoryId,
      payeeId: transaction.payeeId,
      note: transaction.note,
      attachments: [],
      location: null,
      status: "cleared",
      visibility: transaction.visibility,
      recurringId: null,
      installmentGroupId: null,
      installmentNumber: null,
      installmentTotal: null,
      source: "manual",
    });
    invalidateTransactions();
    // La copia se abre como selección, conservando los filtros que ya
    // estuvieran en la URL — mismo criterio que `openTransaction` en la lista.
    const next = new URLSearchParams(searchParams);
    next.set("tx", copy.id);
    router.push(`/transactions?${next.toString()}`, { scroll: false });
    toast(t("transactions.detail.duplicated"));
  };

  // Reversible, no confirmable: se aplica y se ofrece "Deshacer" con el
  // patch inverso en memoria. Pasa por `transactionsRepo.update`, que
  // revierte y reaplica los efectos de saldo (en este caso, neto cero).
  const handleConvertToAdjustment = async () => {
    const undoPatch = buildAdjustmentUndoPatch(transaction);
    try {
      await transactionsRepo.update(transaction.id, buildAdjustmentPatch(transaction, t("accountsPage.reconcile.adjustmentNote")));
    } catch (error) {
      // C10: cambia el `kind`, así que un movimiento generado por una factura se rechaza.
      if (await noticeIfGenerated(error)) return;
      throw error;
    }
    invalidateTransactions();
    toast(t("transactions.detail.convertedToAdjustment"), {
      duration: 5000,
      action: {
        label: t("transactions.list.undo"),
        onClick: async () => {
          await transactionsRepo.update(transaction.id, undoPatch);
          invalidateTransactions();
        },
      },
    });
  };

  const openResolveFx = async () => {
    const resolution = await fxRepo.resolve({ householdId: household.id, base: transaction.currencyCode, quote: household.baseCurrency, date: todayIso() });
    setResolveRate(resolution.rate ?? rateFromInteger(1));
    setResolveOpen(true);
  };

  const openResolveKeypad = () => {
    const [wholePart, decPart] = formatRateTrimmed(resolveRate).split(".");
    setResolveKeypadDigits(decPart ? `${wholePart}${decimalSeparator}${decPart}` : wholePart!);
  };

  const commitResolveKeypad = () => {
    if (resolveKeypadDigits !== null) {
      const parsed = parseKeypadRate(resolveKeypadDigits, decimalSeparator);
      if (parsed !== null) setResolveRate(parsed);
    }
    setResolveKeypadDigits(null);
  };

  const applyResolveFx = async () => {
    if (resolving) return;
    setResolving(true);
    try {
      await resolvePendingFx({ transactionId: transaction.id, baseCurrency: household.baseCurrency, rate: resolveRate });
      invalidateTransactions();
      toast(t("transactions.detail.fxResolved"));
      setResolveOpen(false);
    } finally {
      setResolving(false);
    }
  };

  return (
      // `maxWidth`: el techo de lectura del detalle es cosa del detalle, no de
      // la columna. Vivía en el wrapper del `SplitGrid`, pero esa columna ahora
      // también aloja el calendario, que quiere más ancho — y hacer que el
      // grid cambie de geometría según el ocupante daría un salto al abrir un
      // movimiento desde el calendario. Mismo criterio que ya está escrito en
      // `(app)/app-shell.tsx` sobre el ancho de lectura de cada pantalla.
      // Dentro de la ventana de `Modal` (1024-1279, #129) el ancho ya lo pone
      // la ventana (520 útiles): con el tope la columna quedaba pegada a la
      // izquierda y la cifra héroe descentrada, a diferencia de cuenta y factura.
      <div style={{ display: "flex", flexDirection: "column", gap: 24, paddingTop: 16, paddingBottom: 24, maxWidth: inWindow ? undefined : 420 }}>
      <div style={{ textAlign: "center" }}>
        {/* Lo que te cobraron, en la moneda en que te lo cobraron. Va ARRIBA
            del héroe porque respeta el orden en que pasaron las cosas: te
            cobraron $U 10.000 → salieron US$ 240,96 de tu cuenta → eso vale
            X en tu moneda base (la línea de abajo, cuando aplica).

            El héroe sigue siendo lo que salió de la cuenta: es la plata que
            de verdad se movió y lo único que cuadra con el saldo. Estos dos
            números son accesorios para el saldo, pero son los únicos que
            dicen qué precio pagaste en el mercado donde compraste — y sin
            ellos no hay forma de auditar si la tasa aplicada fue la
            correcta. */}
        {/* #122 — en un cobro de factura el héroe es TU PARTE (igual que la fila de Movimientos, que es una vista
            personal); el total que entró en la cuenta y las partes del socio/impuesto van en el desglose de abajo.
            Sin pata propia (100% socio/impuesto) la parte es 0: neutro. Las patas sueltas no cambian. */}
        {breakdown ? (
          <>
            <span className="t-label text-text-muted">{t("transactions.collection.breakdown.own")}</span>
            <Amount value={money(breakdown.own, breakdown.currencyCode)} size="hero-xl" fit fitFloor={0.4} polarity={breakdown.own > 0n ? "positive" : "neutral"} mutedDecimals />
          </>
        ) : (
          <TransactionHeroAmount transaction={transaction} polarity={polarity} />
        )}
        {/* El valor en tu moneda base. NO es un cambio que hiciste: nadie
            convirtió esta plata. Es cuánto representaba este movimiento en la
            moneda con la que mirás todos tus números, calculado con la
            cotización del día en que ocurrió y congelado ahí — un hecho
            registrado de ese momento, no un render que cambia con el dólar de
            hoy. Por eso la tasa se muestra acá, chiquita y sin nombrarla
            "tipo de cambio usado": ese título queda para la conversión real,
            la que sí movió plata entre dos monedas. */}
        {!breakdown && transaction.amountBase !== null && transaction.currencyCode !== household.baseCurrency ? (
          <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 2, alignItems: "center" }}>
            <Amount value={money(transaction.kind === "expense" ? -transaction.amountBase : transaction.amountBase, household.baseCurrency)} size="body" polarity={polarity} tabular />
            {transaction.fxRate !== null ? (
              <span className="t-caption" style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums", color: "var(--text-muted)" }}>
                {formatRateLine(transaction.fxRate, transaction.currencyCode, household.baseCurrency, locale)}
              </span>
            ) : null}
          </div>
        ) : null}
        {/* #087 — un borrador (atajo, OCR, MCP) no cuenta en saldos ni análisis hasta que se confirma. */}
        {transaction.status === "draft" ? (
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
            <StatusBadge status="neutral">{t("transactions.review.badge")}</StatusBadge>
            <Button
              variant="secondary"
              size="sm"
              fullWidth={false}
              onClick={async () => {
                await confirmDraft(transaction.id);
                toast(t("transactions.review.confirmed"));
              }}
            >
              {t("transactions.review.confirm")}
            </Button>
          </div>
        ) : null}
        {!breakdown && (transaction.kind === "transfer" || transaction.kind === "adjustment" || transaction.kind === "investing") ? (
          <div style={{ marginTop: 8 }}>
            <StatusBadge status="neutral">{t("transactions.detail.notIncludedInTotal")}</StatusBadge>
          </div>
        ) : null}
      </div>

      {breakdown ? <CollectionBreakdown breakdown={breakdown} accounts={accounts} /> : null}

      <div>
        <ListRow
          icon={(category?.icon as IconName) ?? (transaction.kind === "investing" ? "trend" : transaction.kind === "adjustment" ? "target" : cardPayment ? "credit-card" : "cart")}
          label={
            category
              ? categoryLabel(category)
              : transaction.kind === "investing"
                ? (transaction.note ?? t("transactions.list.investing"))
                : transaction.kind === "adjustment"
                  ? t("transactions.list.reconciliation")
                  : cardPayment
                    ? t("transactions.list.cardPayment")
                    : transaction.kind === "transfer"
                      ? t("transactions.list.transfer")
                      : t("transactions.detail.noCategory")
          }
          meta={t("transactions.detail.category")}
          variant="value"
        />
        <ListRow
          icon="wallet"
          label={account ? `${account.name} · ${account.currencyCode}` : "—"}
          meta={counterAccount ? t("transactions.detail.toAccount", { account: counterAccount.name }) : t("transactions.detail.account")}
          variant="value"
        />
        {transaction.recurringId ? (
          <ListRow
            icon="clock"
            label={recurringRule?.name ?? "—"}
            meta={t("transactions.detail.recurringRule")}
            variant="value"
            onClick={() => router.push(`/recurring/${transaction.recurringId}`)}
          />
        ) : null}
        <ListRow icon="calendar" label={formatNumericDate(locale, new Date(transaction.occurredAt), dateFormat)} meta={t("transactions.detail.date")} variant="value" />
        {/* K2b — quién cargó el movimiento. Solo con más de un miembro
            activo: en un household de una sola persona "cargado por vos"
            es ruido, no información (presupuesto de ruido de CLAUDE.md). */}
        {members.length > 1
          ? (() => {
              const creator = members.find((m) => m.profileId === transaction.createdBy);
              const label = transaction.createdBy === userId ? t("familyPage.you") : creator?.displayName?.trim() || t("transactions.detail.unknownMember");
              return <ListRow icon={(creator?.icon as IconName | undefined) ?? "user"} label={label} meta={t("transactions.detail.createdBy")} variant="value" />;
            })()
          : null}
        {tagNames.length > 0 ? <ListRow icon="tag" label={tagNames.join(", ")} meta={t("transactions.detail.tags")} variant="value" /> : null}
        {payee ? <ListRow icon="storefront" label={payee.name} meta={t("transactions.detail.payee")} variant="value" /> : null}
        {transaction.note ? <ListRow icon="edit" label={transaction.note} meta={t("transactions.detail.note")} variant="value" /> : null}
        {/* #113 — solo con Facturación prendida: apagada la pantalla no existe. Es un link de navegación, no código del módulo. */}
        {transaction.invoiceId !== null && household.enabledModules.includes("invoicing") ? (
          <ListRow icon="receipt" label={t("transactions.collection.breakdown.viewInvoice")} onClick={() => router.push(`/invoices?invoice=${transaction.invoiceId}`)} />
        ) : null}
        {cardPayment && counterAccount ? (
          <ListRow icon="credit-card" label={t("transactions.detail.cardStatement")} onClick={() => router.push(`/accounts/${counterAccount.id}/card`)} />
        ) : null}
      </div>

      {/* "Tipo de cambio usado" = la conversión que MOVIÓ PLATA de verdad:
          te cobraron en una moneda y el banco debitó otra. Es la única que
          se "usó" en el sentido literal, y la única editable — la tasa que
          te aplicó tu banco casi nunca es la cotización de mercado del día.

          Antes esta tarjeta mostraba la conversión a moneda base, que es
          otra cosa: nadie cambió nada ahí. Un gasto en pesos argentinos con
          una cuenta en pesos argentinos mostraba "1 USD = 1580,7 ARS" como
          si hubieras hecho un cambio que nunca hiciste. Esa conversión ahora
          vive como caption debajo del héroe. */}
      {transaction.originalCurrency !== null ? (
        <div style={{ background: "var(--surface-1)", borderRadius: "var(--radius-card)", padding: 16, display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="t-label" style={{ color: "var(--text-secondary)" }}>
            {t("transactions.detail.fxRateUsed")}
          </span>
          {transaction.originalRate !== null ? (
            <span style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums", fontSize: 15, color: "var(--text-primary)" }}>
              {formatRateLine(transaction.originalRate, transaction.originalCurrency, transaction.currencyCode, locale)}
            </span>
          ) : (
            <StatusBadge status="neutral">
              {t("transactions.detail.fxUnresolved", { from: transaction.originalCurrency, to: transaction.currencyCode })}
            </StatusBadge>
          )}
          {canResolveCaptureFx(transaction) ? (
            <Button variant="secondary" onClick={() => setCaptureFxOpen(true)} style={{ marginTop: 4 }}>
              {t("transactions.detail.resolveFx")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* La conversión a moneda base SIN resolver sí se queda prominente:
          mientras no haya cotización, este movimiento queda afuera de todos
          los agregados. No es decoración, es una acción pendiente — y
          esconderla dejaría los totales incompletos sin que nada lo diga. */}
      {transaction.currencyCode !== household.baseCurrency && transaction.fxRate === null ? (
        <div style={{ background: "var(--surface-1)", borderRadius: "var(--radius-card)", padding: 16, display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="t-label" style={{ color: "var(--text-secondary)" }}>
            {t("transactions.detail.fxRateUsed")}
          </span>
          <StatusBadge status="neutral">
            {t("transactions.detail.fxUnresolved", { from: transaction.currencyCode, to: household.baseCurrency })}
          </StatusBadge>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {t(FX_SOURCE_MESSAGE_KEY[transaction.fxSource])}
            {transaction.fxProvider ? ` · ${transaction.fxProvider}` : ""}
          </span>
          {transaction.fxRate === null ? (
            <Button variant="secondary" onClick={() => void openResolveFx()} style={{ marginTop: 4 }}>
              {t("transactions.detail.resolveFx")}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
        {t("transactions.detail.createdOn", {
          date: `${formatNumericDate(locale, new Date(transaction.createdAt), dateFormat)} ${formatTimeOfDay(locale, new Date(transaction.createdAt))}`,
        })}
        {transaction.updatedAt !== transaction.createdAt
          ? t("transactions.detail.editedOn", {
              date: `${formatNumericDate(locale, new Date(transaction.updatedAt), dateFormat)} ${formatTimeOfDay(locale, new Date(transaction.updatedAt))}`,
            })
          : ""}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {/* Una conciliación (`kind === "adjustment"`) no tiene categoría ni
            encaja en gasto/ingreso/transferencia — el editor genérico
            (`EditTransactionFlow`) no sabe representarla: forzaba elegir
            categoría y, si se guardaba, convertía el ajuste en un gasto
            de forma permanente (corrompía el dato: perdía la exclusión de
            agregados que hoy le corresponde, y podía violar la regla de
            monto positivo si el ajuste era negativo). Corregir el monto
            de una conciliación ya creada es borrar y volver a conciliar,
            no reabrir este editor. "Dividir en categorías" tampoco tiene
            sentido para un ajuste ni para una transferencia — no hay con
            quién repartir "el ajuste de $500" o "la transferencia entre
            mis propias cuentas". */}
        {/* `investing` (settlement de un trade): el editor genérico tampoco
            sabe representarla (mismo motivo que `adjustment` arriba —
            categoría y monto/moneda no son cosas que se editen acá, se
            derivan del trade), así que "Editar" entra directo a
            `trades/[tradeId]/edit`, la única fuente de verdad. Sin
            `linkedTrade` (todavía cargando, o el trade se borró) no hay
            adónde mandar — la fila directamente no se ofrece. */}
        {/* `investing` (settlement de un trade) no ofrece Editar, Duplicar,
            Convertir en recurrente, Dividir ni Borrar en esta pantalla —
            ninguna de las cinco sabe qué hacer con una fila que existe
            porque un trade la generó (`tradeId`), no porque alguien la
            haya tipeado: editar el monto/la fecha/la cuenta acá la
            desincroniza del trade, y borrarla deja el trade sin
            settlement, huérfano. Las dos acciones reales (editar/borrar)
            viven en Inversiones, sobre el trade — acá solo el link para
            llegar ahí. */}
        {transaction.kind === "investing" ? (
          <>
            <p className="t-caption" style={{ color: "var(--text-muted)", margin: "4px 0" }}>{t("transactions.detail.investingManagedElsewhere")}</p>
            {linkedTrade ? (
              <ListRow icon="trend" label={t("transactions.detail.viewInInvestments")} onClick={() => router.push(`/investments/${linkedTrade.portfolioId}?position=${linkedTrade.instrumentId}`)} />
            ) : null}
          </>
        ) : (
          <>
            {isEditableKind(transaction.kind) ? (
              <ListRow icon="edit" label={t("transactions.detail.edit")} onClick={() => router.push(`/transactions/${transaction.id}/edit`)} />
            ) : null}
            {/* "Era un pago": abre la edición ya en Transferencia, con el
                destino limitado a tarjetas y préstamos (`?as=payment`). */}
            {canMarkAsPayment(transaction, accounts) ? (
              <ListRow icon="credit-card" label={t("transactions.detail.markAsPayment")} onClick={() => router.push(`/transactions/${transaction.id}/edit?as=payment`)} />
            ) : null}
            {hasChildren !== undefined && canConvertToAdjustment(transaction, hasChildren) ? (
              <ListRow icon="circle-half-tilt" label={t("transactions.detail.convertToAdjustment")} onClick={() => void handleConvertToAdjustment()} />
            ) : null}
            <ListRow icon="refresh" label={t("transactions.detail.duplicate")} onClick={handleDuplicate} />
            {/* "Convertir en recurrente" no tiene sentido para un movimiento
                que YA viene de un recurrente — el `ListRow` de arriba ya
                lleva a esa regla. Ofrecerla igual invitaba a crear una
                segunda regla duplicada para el mismo gasto. */}
            {transaction.recurringId === null ? (
              <ListRow icon="clock" label={t("transactions.detail.recurring")} onClick={() => router.push(`/recurring/new?fromTransaction=${transaction.id}`)} />
            ) : null}
            {transaction.kind !== "transfer" && transaction.kind !== "adjustment" ? (
              <ListRow icon="chart" label={t("transactions.detail.split")} onClick={() => router.push(`/transactions/${transaction.id}/split`)} />
            ) : null}
            <ListRow icon="trash" label={t("transactions.detail.delete")} destructive onClick={handleDelete} />
          </>
        )}
      </div>

      {transaction.originalCurrency !== null ? (
        <ResolveCaptureFxSheet
          key={transaction.id}
          open={captureFxOpen}
          onClose={() => setCaptureFxOpen(false)}
          transaction={transaction}
          account={account}
          household={household}
        />
      ) : null}

      <Sheet
        open={resolveOpen}
        title={`${transaction.currencyCode} → ${household.baseCurrency}`}
        onClose={() => {
          setResolveOpen(false);
          setResolveKeypadDigits(null);
        }}
        height="auto"
      >
        {resolveKeypadDigits !== null ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontFamily: "var(--font-sans)", fontSize: "var(--text-hero-size)", lineHeight: "var(--text-hero-line)", fontWeight: 600, marginTop: 4 }}>
                {resolveKeypadDigits === "" ? "0" : resolveKeypadDigits}
              </div>
            </div>
            {/* Sin operadores: un tipo de cambio no se suma ni se multiplica. */}
            <Keypad operators={false} onKey={(key) => setResolveKeypadDigits((d) => appendKeypadRateDigit(d ?? "", key, decimalSeparator))} onClear={() => setResolveKeypadDigits("")} />
            <div style={{ display: "flex", gap: 12 }}>
              <Button variant="secondary" onClick={() => setResolveKeypadDigits(null)}>
                {t("currenciesPage.keypadCancel")}
              </Button>
              <Button variant="primary" onClick={commitResolveKeypad} disabled={parseKeypadRate(resolveKeypadDigits, decimalSeparator) === null}>
                {t("currenciesPage.keypadDone")}
              </Button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <FxEditor from={transaction.currencyCode} to={household.baseCurrency} rate={resolveRate} onChange={setResolveRate} onOpenKeypad={openResolveKeypad} />
            <Button variant="primary" onClick={() => void applyResolveFx()} disabled={resolving}>
              {t("transactions.detail.confirmResolveFx")}
            </Button>
          </div>
        )}
      </Sheet>
      </div>
  );
}
