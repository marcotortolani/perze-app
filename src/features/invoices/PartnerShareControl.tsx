"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SegmentedControl } from "@/design-system";
import { decimalSeparatorForLocale, type Locale } from "@/i18n/formatting";
import { appendPercentKey, bpsToPercentText, percentTextToBps } from "./invoice-format";
import { isValidShareBps } from "./invoice-math";
import { KeypadSheet } from "./KeypadSheet";

/** Participaciones rápidas del socio (bps); el resto se escribe con "Otro". */
const SHARE_PRESETS_BPS = [2500, 5000, 7500] as const;
const CUSTOM_ID = "custom";

export interface PartnerShareControlProps {
  value: number | null;
  onChange: (bps: number) => void;
}

/** M2 — % del socio: 25 · 50 · 75 · Otro (keypad). Entre 0,01 % y 100 %, como el CHECK de la base. */
export function PartnerShareControl({ value, onChange }: PartnerShareControlProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const separator = decimalSeparatorForLocale(locale);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const isPreset = value !== null && (SHARE_PRESETS_BPS as readonly number[]).includes(value);
  const percent = (bps: number) => t("invoicing.form.percent", { value: bpsToPercentText(bps, separator) });
  const options = [
    ...SHARE_PRESETS_BPS.map((bps) => ({ id: String(bps), label: percent(bps) })),
    { id: CUSTOM_ID, label: value !== null && !isPreset ? percent(value) : t("invoicing.form.partner.shareCustom") },
  ];

  const parsed = percentTextToBps(text, separator);
  const tooHigh = parsed !== null && parsed > 10_000;
  const tooLow = parsed !== null && parsed < 1;
  const canUse = parsed !== null && isValidShareBps(parsed);

  const choose = (bps: number) => {
    onChange(bps);
    setOpen(false);
  };

  return (
    <>
      <SegmentedControl
        options={options}
        value={isPreset ? String(value) : value === null ? undefined : CUSTOM_ID}
        onChange={(id) => {
          if (id !== CUSTOM_ID) return onChange(Number(id));
          setText(value !== null && !isPreset ? bpsToPercentText(value, separator) : "");
          setOpen(true);
        }}
      />
      <KeypadSheet
        open={open}
        title={t("invoicing.form.partner.shareSheetTitle")}
        onClose={() => setOpen(false)}
        hero={<span className="t-hero-xl text-text-primary">{t("invoicing.form.percent", { value: text === "" ? "0" : text })}</span>}
        error={tooHigh ? t("invoicing.form.partner.shareTooHigh") : tooLow ? t("invoicing.form.partner.shareTooLow") : null}
        announceValue={t("invoicing.form.percent", { value: text === "" ? "0" : text })}
        onKey={(key) => setText((s) => appendPercentKey(s, key, separator))}
        onClear={() => setText("")}
        confirmLabel={canUse && parsed !== null ? t("invoicing.form.partner.shareUse", { percent: percent(parsed) }) : t("invoicing.form.done")}
        confirmDisabled={!canUse}
        onConfirm={() => parsed !== null && choose(parsed)}
      />
    </>
  );
}
