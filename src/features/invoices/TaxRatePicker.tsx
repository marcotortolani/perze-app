"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SegmentedControl, SelectableRow } from "@/design-system";
import { decimalSeparatorForLocale, type Locale } from "@/i18n/formatting";
import { appendPercentKey, bpsToPercentText, percentTextToBps } from "./invoice-format";
import { TAX_RATE_PRESETS_BPS, isValidTaxRateBps } from "./invoice-math";
import { KeypadSheet } from "./KeypadSheet";

export interface TaxRatePickerProps {
  /** Tasa actual en bps; `null` mientras no hay una elegida. */
  value: number | null;
  onChange: (bps: number) => void;
  /** Tasas a medida ya usadas en otras facturas (`customTaxRates`): se ofrecen para reusarlas. */
  customRates: readonly number[];
}

const CUSTOM_ID = "custom";

/**
 * M2 — 22 % · 10 % · Exento · Otro. "Otro" abre un sheet con las tasas a medida ya usadas y un keypad.
 * Todo con `SegmentedControl` (por superficie, no gasta violeta) y `Keypad` sin operadores: el contrato
 * no tiene modo porcentaje, así que el contenedor dibuja el "%" y el separador de Ajustes → Formato.
 */
export function TaxRatePicker({ value, onChange, customRates }: TaxRatePickerProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const separator = decimalSeparatorForLocale(locale);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const isPreset = value !== null && TAX_RATE_PRESETS_BPS.includes(value);
  const percent = (bps: number) => t("invoicing.form.percent", { value: bpsToPercentText(bps, separator) });
  const options = [
    ...TAX_RATE_PRESETS_BPS.map((bps) => ({ id: String(bps), label: bps === 0 ? t("invoicing.form.taxRate.exempt") : percent(bps) })),
    { id: CUSTOM_ID, label: value !== null && !isPreset ? percent(value) : t("invoicing.form.taxRate.custom") },
  ];

  const parsed = percentTextToBps(text, separator);
  const tooHigh = parsed !== null && !isValidTaxRateBps(parsed);
  const canUse = parsed !== null && !tooHigh;

  const openCustom = () => {
    setText(value !== null && !isPreset ? bpsToPercentText(value, separator) : "");
    setOpen(true);
  };
  const choose = (bps: number) => {
    onChange(bps);
    setOpen(false);
  };
  const saved = customRates.filter((bps) => !TAX_RATE_PRESETS_BPS.includes(bps));

  return (
    <>
      <SegmentedControl
        options={options}
        value={isPreset ? String(value) : value === null ? undefined : CUSTOM_ID}
        onChange={(id) => (id === CUSTOM_ID ? openCustom() : onChange(Number(id)))}
      />
      <KeypadSheet
        open={open}
        title={t("invoicing.form.taxRate.sheetTitle")}
        onClose={() => setOpen(false)}
        above={
          saved.length > 0 ? (
            <div role="radiogroup" aria-label={t("invoicing.form.taxRate.saved")} className="flex flex-col gap-1">
              <span className="t-caption text-text-muted">{t("invoicing.form.taxRate.saved")}</span>
              {saved.map((bps) => (
                <SelectableRow key={bps} label={percent(bps)} selected={bps === value} onChange={() => choose(bps)} />
              ))}
            </div>
          ) : undefined
        }
        hero={<span className="t-hero-xl text-text-primary">{t("invoicing.form.percent", { value: text === "" ? "0" : text })}</span>}
        error={tooHigh ? t("invoicing.form.taxRate.tooHigh") : null}
        announceValue={t("invoicing.form.percent", { value: text === "" ? "0" : text })}
        onKey={(key) => setText((s) => appendPercentKey(s, key, separator))}
        onClear={() => setText("")}
        confirmLabel={parsed !== null ? t("invoicing.form.taxRate.use", { rate: percent(parsed) }) : t("invoicing.form.done")}
        confirmDisabled={!canUse}
        onConfirm={() => parsed !== null && choose(parsed)}
      />
    </>
  );
}
