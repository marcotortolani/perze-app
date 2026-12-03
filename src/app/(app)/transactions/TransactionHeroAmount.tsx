"use client";

import { Amount } from "@/design-system";
import { rowRateDisplay, type RowRateInput } from "@/lib/fx/row-rate";
import { money } from "@/lib/money/money";
import type { TransactionRow } from "@/lib/db/schema";

type Polarity = "positive" | "negative" | "neutral";

interface TransactionHeroAmountProps {
  transaction: RowRateInput & Pick<TransactionRow, "amount" | "currencyCode">;
  polarity: Polarity;
}

/**
 * Monto principal del detalle. Normal: lo que se movió en la cuenta, con el
 * monto original (si lo hay) chico arriba. Sin cotización de captura el
 * `amount` es un 0 placeholder: ahí el principal es lo que el usuario
 * tipeó, con signo, y no se repite arriba.
 */
export function TransactionHeroAmount({ transaction, polarity }: TransactionHeroAmountProps) {
  const signedAmount = transaction.kind === "expense" ? -transaction.amount : transaction.amount;
  const { value, noRate } = rowRateDisplay(transaction, money(signedAmount, transaction.currencyCode));
  const showingOriginal = noRate && value.currency !== transaction.currencyCode;

  return (
    <>
      {!showingOriginal && transaction.originalAmount !== null && transaction.originalCurrency !== null ? (
        <div style={{ marginBottom: 6, display: "flex", flexDirection: "column", gap: 2, alignItems: "center" }}>
          <Amount
            value={money(transaction.kind === "expense" ? -transaction.originalAmount : transaction.originalAmount, transaction.originalCurrency)}
            size="body"
            polarity={polarity}
            tabular
          />
        </div>
      ) : null}
      <Amount value={value} size="hero-xl" fit fitFloor={0.4} polarity={polarity} mutedDecimals />
    </>
  );
}
