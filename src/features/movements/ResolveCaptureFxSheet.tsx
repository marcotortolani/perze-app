"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { Amount, Button, FxEditor, Keypad, SegmentedControl, Sheet, Skeleton } from "@/design-system";
import { captureScopeFor } from "@/features/capture/card-rate-override";
import { buildCaptureFxUndoPatch, resolvePendingCaptureFx } from "@/features/movements/resolve-pending-fx";
import { useInvalidateAfterTransactionWrite } from "@/hooks/use-transactions";
import { decimalSeparatorForLocale, type Locale } from "@/i18n/formatting";
import type { AccountRow, HouseholdRow, TransactionRow } from "@/lib/db/schema";
import { convert, formatRateTrimmed, invertRate, roundRateForDisplay, shouldInvertRateForDisplay, type ScaledRate } from "@/lib/fx/rate";
import { appendKeypadRateDigit, parseKeypadRate } from "@/lib/fx/rate-keypad";
import type { FxResolution } from "@/lib/fx/resolve";
import { money } from "@/lib/money/money";
import { fxRepo } from "@/lib/repos/fx-repo";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { showUndoToast } from "@/lib/undo-toast";

export interface ResolveCaptureFxSheetProps {
  open: boolean;
  onClose: () => void;
  transaction: TransactionRow;
  account: AccountRow | undefined;
  household: HouseholdRow;
}

/**
 * #055 — resolver desde el detalle la conversión de captura (moneda tipeada →
 * cuenta). Mismo patrón que `/accounts/resolve-fx`, para un solo movimiento.
 */
export function ResolveCaptureFxSheet({ open, onClose, transaction, account, household }: ResolveCaptureFxSheetProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const decimalSeparator = decimalSeparatorForLocale(locale);
  const queryClient = useQueryClient();
  const invalidateTransactions = useInvalidateAfterTransactionWrite(household.id);
  /** `null` mientras se pide la cotización. */
  const [resolution, setResolution] = useState<FxResolution | null>(null);
  /**
   * Siempre `from → to` y sin redondear: cambiar la dirección solo cambia cómo
   * se muestra, nunca lo que se guarda. `0n` = sin cotización, nunca un 1 inventado.
   */
  const [canonicalRate, setCanonicalRate] = useState<ScaledRate>(0n);
  const [inverted, setInverted] = useState(false);
  const [keypadDigits, setKeypadDigits] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const from = transaction.originalCurrency ?? transaction.currencyCode;
  const to = transaction.currencyCode;
  const date = transaction.occurredAt.slice(0, 10);
  const scope = captureScopeFor(account, { captureRateScope: "card" });

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fxRepo.resolve({ householdId: household.id, base: from, quote: to, date, ...(scope ? { scope } : {}) }).then((next) => {
      if (cancelled) return;
      setResolution(next);
      setInverted(next.rate !== null && shouldInvertRateForDisplay(next.rate));
      setCanonicalRate(next.rate ?? 0n);
    });
    return () => {
      cancelled = true;
    };
  }, [open, household.id, from, to, date, scope]);

  const close = () => {
    setResolution(null);
    setKeypadDigits(null);
    onClose();
  };

  const rate = roundRateForDisplay(inverted && canonicalRate !== 0n ? invertRate(canonicalRate) : canonicalRate);
  const setRate = (next: ScaledRate) => setCanonicalRate(inverted && next !== 0n ? invertRate(next) : next);
  const result = convert(money(transaction.originalAmount ?? 0n, from), to, canonicalRate).amount;
  const suggested = resolution?.rate ? (inverted ? invertRate(resolution.rate) : resolution.rate) : undefined;

  /** Los dos refetch: el detalle lee su propia query, aparte de las listas. */
  const refresh = () => {
    invalidateTransactions();
    void queryClient.invalidateQueries({ queryKey: ["transaction", transaction.id] });
  };

  const apply = async () => {
    if (applying || result === 0n) return;
    setApplying(true);
    try {
      const undoPatch = buildCaptureFxUndoPatch(transaction);
      await resolvePendingCaptureFx({ transactionId: transaction.id, baseCurrency: household.baseCurrency, rate: canonicalRate });
      refresh();
      close();
      showUndoToast(
        t("transactions.detail.fxResolved"),
        t("common.undo"),
        async () => {
          await transactionsRepo.update(transaction.id, undoPatch);
          refresh();
        },
        t("common.undoFailed")
      );
    } finally {
      setApplying(false);
    }
  };

  const shownDigits = formatRateTrimmed(rate).replace(".", decimalSeparator);

  const commitKeypad = () => {
    // Sin cambios no se guarda: los dígitos mostrados están redondeados.
    if (keypadDigits !== null && keypadDigits !== shownDigits) {
      const parsed = parseKeypadRate(keypadDigits, decimalSeparator);
      if (parsed !== null) setRate(parsed);
    }
    setKeypadDigits(null);
  };

  const directionToggle = (
    <SegmentedControl
      options={[
        { id: "normal", label: `1 ${from} = ${to}` },
        { id: "inverted", label: `1 ${to} = ${from}` },
      ]}
      value={inverted ? "inverted" : "normal"}
      onChange={(id) => setInverted(id === "inverted")}
      size="sm"
    />
  );

  return (
    <Sheet open={open} title={`${from} → ${to}`} onClose={close} height="auto">
      {resolution === null ? (
        <Skeleton height={200} />
      ) : keypadDigits !== null ? (
        <div className="flex flex-col gap-5">
          {/* La dirección se elige afuera: cambiarla acá reinterpretaría lo tipeado. */}
          <div className="t-label text-center text-text-secondary">{inverted ? `1 ${to} = ${from}` : `1 ${from} = ${to}`}</div>
          <div className="mt-1 text-center font-sans text-(length:--text-hero-size) leading-(--text-hero-line) font-semibold">
            {keypadDigits === "" ? "0" : keypadDigits}
          </div>
          {/* Sin operadores: un tipo de cambio no se suma ni se multiplica. */}
          <Keypad operators={false} onKey={(key) => setKeypadDigits((d) => appendKeypadRateDigit(d ?? "", key, decimalSeparator))} onClear={() => setKeypadDigits("")} />
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setKeypadDigits(null)}>
              {t("currenciesPage.keypadCancel")}
            </Button>
            <Button variant="primary" onClick={commitKeypad} disabled={parseKeypadRate(keypadDigits, decimalSeparator) === null}>
              {t("currenciesPage.keypadDone")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {directionToggle}
          <FxEditor
            from={inverted ? to : from}
            to={inverted ? from : to}
            rate={rate}
            suggested={suggested}
            source={resolution.source === "manual" ? t("currenciesPage.manualOverride") : (resolution.provider ?? t("currenciesPage.noProvider"))}
            stale={resolution.isStale}
            onChange={setRate}
            onOpenKeypad={() => setKeypadDigits(shownDigits)}
          />
          <div className="text-center" data-testid="capture-fx-result">
            <Amount value={money(transaction.kind === "expense" ? -result : result, to)} size="title" tabular />
          </div>
          <Button variant="primary" onClick={() => void apply()} disabled={applying || result === 0n}>
            {t("transactions.detail.confirmResolveFx")}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
