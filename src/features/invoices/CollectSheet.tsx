"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, DateStrip, Sheet } from "@/design-system";
import { formatDateShort, type Locale } from "@/i18n/formatting";
import { addDaysIso, stripDays } from "@/lib/dates/capture-date";
import { todayIso } from "@/lib/dates/today";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { planCollection, type CollectableInvoice, type LiabilityIds } from "@/features/invoices/collection";
import { InvoiceDateSheet } from "@/features/invoices/InvoiceDateSheet";

export interface CollectSheetProps {
  open: boolean;
  invoice: CollectableInvoice;
  ids: LiabilityIds;
  accountName: string;
  /** Nombre del socio; vacío si la factura no tiene. */
  partnerName: string;
  busy: boolean;
  onClose: () => void;
  /** Recibe el día elegido (YYYY-MM-DD). La hoja no cierra sola: lo hace quien confirma. */
  onConfirm: (date: string) => void;
}

/** En desktop un Sheet se estira al 90% del viewport: se acota al ancho de contenido, como `CategorySheet`. */
const SHEET_STYLE = { maxWidth: "var(--content-max-width)" } as const;

/**
 * M3 — hoja "Se cobró". Informa en vez de pedir confirmación: muestra qué pasa en las cuentas con los montos
 * de `planCollection` (la misma función que arma las patas al guardar) y la fecha, hoy por defecto.
 * "Confirmar" es el único primario.
 */
export function CollectSheet({ open, invoice, ids, accountName, partnerName, busy, onClose, onConfirm }: CollectSheetProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const today = todayIso();
  const [date, setDate] = useState(today);
  const [calendar, setCalendar] = useState(false);

  // La fecha del plan no cambia los montos; solo se usa para que la firma de `planLegs` quede completa.
  const { summary } = planCollection(invoice, ids, `${date}T12:00:00.000Z`);
  const fmt = (value: bigint) => formatAmount(money(value, invoice.currencyCode), { showSign: false });

  const yesterday = addDaysIso(today, -1);
  const baseDays = stripDays(today, today);
  const labelFor = (iso: string): string | undefined => {
    if (iso === today) return t("invoicing.form.rows.today");
    if (iso === yesterday) return t("invoicing.form.rows.yesterday");
    if (baseDays.includes(iso)) return undefined;
    const [y, m, d] = iso.split("-").map(Number);
    return formatDateShort(locale, new Date(y!, m! - 1, d!));
  };
  const days = stripDays(date, today).map((iso) => ({ date: iso, label: labelFor(iso) }));

  // Fecha narrativa ("Hoy · 3 dic"), igual que el resto del módulo.
  const dateLabel = (() => {
    const [y, m, d] = date.split("-").map(Number);
    const short = formatDateShort(locale, new Date(y!, m! - 1, d!));
    if (date === today) return t("invoicing.form.rows.todayDate", { date: short });
    if (date === yesterday) return t("invoicing.form.rows.yesterdayDate", { date: short });
    return short;
  })();

  const lines: { key: string; label: string; value: bigint }[] = [{ key: "account", label: t("invoicing.collectSheet.accountAdds", { account: accountName }), value: summary.accountTotal }];
  if (summary.own !== null) lines.push({ key: "own", label: t("invoicing.collectSheet.own", { category: t("invoicing.incomeCategoryName") }), value: summary.own });
  if (summary.tax !== null) lines.push({ key: "tax", label: t("invoicing.collectSheet.tax"), value: summary.tax });
  if (summary.partner !== null) lines.push({ key: "partner", label: partnerName ? t("invoicing.collectSheet.partner", { name: partnerName }) : t("invoicing.collectSheet.partnerUnknown"), value: summary.partner });

  if (calendar) {
    return <InvoiceDateSheet open startInCalendar style={SHEET_STYLE} onClose={() => setCalendar(false)} value={date} onSelect={setDate} />;
  }

  return (
    <Sheet open={open} title={t("invoicing.collectSheet.title", { number: invoice.number })} onClose={onClose} style={SHEET_STYLE}>
      <div className="flex flex-col gap-3 pb-2">
        <span className="t-caption text-text-muted">{t("invoicing.collectSheet.whichDay")}</span>
        <DateStrip days={days} value={date} onChange={setDate} />
        <div className="flex items-center justify-between">
          <span className="t-label text-text-secondary">{dateLabel}</span>
          <Button variant="ghost" size="sm" fullWidth={false} onClick={() => setCalendar(true)}>{t("invoicing.form.rows.otherDate")}</Button>
        </div>
        <span className="t-caption pt-2 text-text-muted">{t("invoicing.collectSheet.whatHappens")}</span>
        <div className="flex flex-col">
          {lines.map((line) => (
            <div key={line.key} className="flex min-h-11 items-center justify-between gap-3">
              <span className="t-body text-text-secondary">{line.label}</span>
              <span className="t-body tabular-nums text-text-primary">{`+ ${fmt(line.value)}`}</span>
            </div>
          ))}
        </div>
        <Button size="lg" disabled={busy} onClick={() => onConfirm(date)}>{t("invoicing.collectSheet.confirm")}</Button>
      </div>
    </Sheet>
  );
}
