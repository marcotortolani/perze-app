"use client";

import { useState, type CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DateStrip, Icon, Sheet } from "@/design-system";
import { MonthCalendar } from "@/design-system/charts";
import { formatDateShort, formatMonthYearHeading, type Locale } from "@/i18n/formatting";
import { addDaysIso, canGoToMonth, isDateAllowed, shiftMonth, stripDays } from "@/lib/dates/capture-date";
import { todayIso as localTodayIso } from "@/lib/dates/today";
import { useWeekStartsOn } from "@/stores/format-preferences-store";

export interface InvoiceDateSheetProps {
  open: boolean;
  onClose: () => void;
  /** YYYY-MM-DD. */
  value: string;
  onSelect: (date: string) => void;
  /** Abre directo en el calendario (desde "Otra fecha" de otra hoja, sin la tira intermedia). */
  startInCalendar?: boolean;
  /** Estilo del sheet (p. ej. ancho contenido en desktop). */
  style?: CSSProperties;
}

const ARROW_CLASS = "flex min-h-11 min-w-11 items-center justify-center border-0 bg-transparent text-text-primary";

/**
 * M2 — fecha de la factura: la tira de días de la captura (`DateStrip`) y, con "Otra fecha", el calendario
 * del mes en el mismo sheet. Mismo rango que la captura (pasado sin límite, futuro hasta hoy + 31). Trabaja
 * con día calendario (YYYY-MM-DD): la factura guarda una fecha, no un instante.
 */
// Mismo tope que `CollectSheet`/`CategorySheet`: sin él la hoja ocupa el 90% del ancho en desktop.
const SHEET_STYLE = { maxWidth: "var(--content-max-width)" } as const;

export function InvoiceDateSheet({ open, onClose, value, onSelect, startInCalendar = false, style }: InvoiceDateSheetProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const weekStartsOn = useWeekStartsOn();
  const todayIso = localTodayIso();
  const [calendar, setCalendar] = useState(startInCalendar);
  const [month, setMonth] = useState(value.slice(0, 7));

  const yesterday = addDaysIso(todayIso, -1);
  const baseDays = stripDays(todayIso, todayIso);
  const labelFor = (iso: string): string | undefined => {
    if (iso === todayIso) return t("invoicing.form.rows.today");
    if (iso === yesterday) return t("invoicing.form.rows.yesterday");
    if (baseDays.includes(iso)) return undefined;
    const [y, m, d] = iso.split("-").map(Number);
    return formatDateShort(locale, new Date(y!, m! - 1, d!));
  };
  const days = stripDays(value, todayIso).map((date) => ({ date, label: labelFor(date) }));

  const [y, m] = month.split("-").map(Number);
  const nextMonth = shiftMonth(month, 1);
  const canNext = canGoToMonth(nextMonth, todayIso);

  const close = () => {
    setCalendar(startInCalendar);
    onClose();
  };
  const pick = (date: string) => {
    onSelect(date);
    close();
  };

  return (
    <Sheet open={open} title={calendar ? t("invoicing.form.rows.otherDateTitle") : t("invoicing.form.rows.dateSheetTitle")} onClose={close} height={calendar ? 520 : "auto"} style={{ ...SHEET_STYLE, ...style }}>
      {calendar ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <button type="button" aria-label={t("invoicing.form.rows.prevMonth")} className={ARROW_CLASS} onClick={() => setMonth(shiftMonth(month, -1))}>
              <Icon name="chevron-left" size={20} />
            </button>
            <span aria-live="polite" className="t-body font-semibold text-text-primary">
              {formatMonthYearHeading(locale, new Date(y!, m! - 1, 1))}
            </span>
            <button type="button" aria-label={t("invoicing.form.rows.nextMonth")} disabled={!canNext} className={`${ARROW_CLASS} ${canNext ? "" : "opacity-35"}`} onClick={() => setMonth(nextMonth)}>
              <Icon name="chevron" size={20} />
            </button>
          </div>
          <MonthCalendar month={month} value={value} weekStartsOn={weekStartsOn} isDisabled={(date) => !isDateAllowed(date, todayIso)} onSelect={pick} />
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <DateStrip days={days} value={value} onChange={pick} />
          <button
            type="button"
            onClick={() => {
              setMonth(value.slice(0, 7));
              setCalendar(true);
            }}
            className="t-label flex min-h-11 items-center gap-2 self-start border-0 bg-transparent px-1 text-text-secondary"
          >
            <Icon name="calendar" size={18} />
            {t("invoicing.form.rows.otherDate")}
          </button>
        </div>
      )}
    </Sheet>
  );
}
