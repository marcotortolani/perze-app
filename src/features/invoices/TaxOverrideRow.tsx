"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Amount, Button, Icon, StatusBadge } from "@/design-system";
import { decimalSeparatorForLocale, type Locale } from "@/i18n/formatting";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { amountToMoneyText, appendMoneyKey, bpsToPercentText, moneyTextToAmount } from "./invoice-format";
import { KeypadSheet } from "./KeypadSheet";

export interface TaxOverrideRowProps {
  currency: string;
  netAmount: bigint | null;
  taxRateBps: number | null;
  /** Impuesto calculado (half-even) con el neto y la tasa actuales; `null` si falta alguno. */
  computedTax: bigint | null;
  /** El impuesto vigente: el corregido a mano o, si no hay, el calculado. */
  taxAmount: bigint | null;
  overridden: boolean;
  /** La corrección se descartó al cambiar el neto o la tasa: se avisa en línea. */
  recalculated: boolean;
  totalAmount: bigint | null;
  onOverride: (amount: bigint) => void;
  onReset: () => void;
}

/**
 * M2 — la fila "Impuesto" con su corrección a mano. Muestra el calculado, ofrece "Corregir" (keypad con
 * el calculado de referencia) y, una vez corregido, "Corregido a mano · Calculado: X · Volver al
 * calculado". Nada depende del color: ícono + texto. Debajo, el total a cobrar (neto + impuesto exacto).
 */
export function TaxOverrideRow({ currency, netAmount, taxRateBps, computedTax, taxAmount, overridden, recalculated, totalAmount, onOverride, onReset }: TaxOverrideRowProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const separator = decimalSeparatorForLocale(locale);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const rate = taxRateBps === null ? null : t("invoicing.form.percent", { value: bpsToPercentText(taxRateBps, separator) });
  const fmt = (amount: bigint) => formatAmount(money(amount, currency), { showSign: false });
  const parsed = moneyTextToAmount(text, separator, currency);
  const amount = parsed?.amount ?? 0n;

  const openSheet = () => {
    setText(taxAmount !== null && taxAmount > 0n ? amountToMoneyText(taxAmount, currency, separator) : "");
    setOpen(true);
  };
  const apply = (value: bigint) => {
    onOverride(value);
    setOpen(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <span className="t-body text-text-secondary">{taxRateBps === 0 ? t("invoicing.form.tax.lineExempt") : t("invoicing.form.tax.line", { rate: rate ?? "" })}</span>
        <div className="flex items-center gap-1">
          <Amount value={money(taxAmount ?? 0n, currency)} size="body" showSign={false} polarity="neutral" tabular />
          {!overridden ? (
            <Button variant="ghost" size="sm" fullWidth={false} onClick={openSheet}>
              {t("invoicing.form.tax.correct")}
            </Button>
          ) : null}
        </div>
      </div>

      {overridden && computedTax !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status="neutral" icon="edit">
            {t("invoicing.form.tax.corrected")}
          </StatusBadge>
          <span className="t-label text-text-muted">{t("invoicing.form.tax.calculated", { amount: fmt(computedTax) })}</span>
          <Button variant="ghost" size="sm" icon="undo" fullWidth={false} onClick={onReset}>
            {t("invoicing.form.tax.backToCalculated")}
          </Button>
        </div>
      ) : null}

      {recalculated ? (
        <div className="t-label flex items-start gap-2 text-text-secondary" role="status">
          <Icon name="alert" size={16} />
          <span>{t("invoicing.form.tax.recalculated")}</span>
          <Button variant="ghost" size="sm" fullWidth={false} onClick={openSheet}>
            {t("invoicing.form.tax.correct")}
          </Button>
        </div>
      ) : null}

      <div className="flex min-h-11 items-center justify-between gap-2">
        <span className="t-body font-semibold text-text-primary">{t("invoicing.form.tax.total")}</span>
        <Amount value={money(totalAmount ?? 0n, currency)} size="body" showSign={false} polarity="neutral" tabular />
      </div>

      <KeypadSheet
        open={open}
        title={t("invoicing.form.tax.sheetTitle")}
        onClose={() => setOpen(false)}
        hero={<Amount value={money(amount, currency)} size="hero-xl" showSign={false} polarity="neutral" />}
        caption={computedTax !== null && netAmount !== null && rate !== null ? t("invoicing.form.tax.sheetCalculated", { amount: fmt(computedTax), rate, net: fmt(netAmount) }) : undefined}
        announceValue={fmt(amount)}
        onKey={(key) => setText((s) => appendMoneyKey(s, key, separator, currency))}
        onClear={() => setText("")}
        confirmLabel={parsed ? t("invoicing.form.tax.use", { amount: fmt(amount) }) : t("invoicing.form.done")}
        confirmDisabled={parsed === null}
        onConfirm={() => apply(amount)}
        secondaryLabel={overridden ? t("invoicing.form.tax.backToCalculated") : undefined}
        onSecondary={() => {
          onReset();
          setOpen(false);
        }}
      />
    </div>
  );
}
