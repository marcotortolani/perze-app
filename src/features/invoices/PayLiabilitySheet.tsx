"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { AccountRow as AccountRowUi, Amount, Button, EmptyState, Icon, Keypad, ListRow, Sheet } from "@/design-system";
import { usePinUnlocked } from "@/components/pin-gate";
import { useSuggestedFxRate } from "@/hooks/use-fx-rate";
import { useInvalidateInvoices } from "@/hooks/use-invoices";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { decimalSeparatorForLocale, formatDateShort, numberLocaleForUiLocale, type Locale } from "@/i18n/formatting";
import { addDaysIso } from "@/lib/dates/capture-date";
import { todayIso } from "@/lib/dates/today";
import { formatRateTrimmed, invertRate, roundRateForDisplay, shouldInvertRateForDisplay, type ScaledRate } from "@/lib/fx/rate";
import { appendKeypadRateDigit, parseKeypadRate } from "@/lib/fx/rate-keypad";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import { formatAmount } from "@/lib/money/format";
import { money, type Money } from "@/lib/money/money";
import { ACCOUNT_KIND_ICON } from "@/lib/reference/account-kind-labels";
import { accountColorVar } from "@/lib/reference/account-colors";
import { transactionsRepo } from "@/lib/repos/transactions-repo";
import { showUndoToast } from "@/lib/undo-toast";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import { amountToExpression } from "@/features/capture/AmountStep";
import { debtAccountOutstanding, payLiabilityAccount } from "@/features/debts/pay-debt";
import { InvoiceDateSheet } from "@/features/invoices/InvoiceDateSheet";
import { checkLiabilityPayment } from "@/features/invoices/pay-liability";

export interface PayLiabilitySheetProps {
  /** Pasivo `payable` que se paga. Se monta solo mientras está abierta: el estado se reinicia en cada apertura. */
  liabilityAccount: AccountRow;
  /** "IVA a pagar" o "Parte de {socio}", ya localizado. */
  label: string;
  /** Cuentas gastables que se ofrecen como origen (nunca un pasivo). */
  sources: readonly AccountRow[];
  /** Dónde se acumuló (cuenta del último cobro); `null` si no hay una usable. */
  defaultSourceId: string | null;
  household: HouseholdRow;
  userId: string;
  locale: Locale;
  onClose: () => void;
}

/** En desktop un Sheet se estira al 90% del viewport: se acota al ancho de contenido, como `CategorySheet`. */
const SHEET_STYLE = { maxWidth: "var(--content-max-width)" } as const;

type Step = "main" | "amount" | "source" | "rate" | "date";

/**
 * M4 — pagar el impuesto o la parte de un socio. Un solo sheet: el monto llega con lo que se debe y se
 * puede bajar con el keypad (pago parcial), la cuenta es donde se acumuló y se cambia, la fecha es hoy. Se
 * registra como transferencia (no es gasto) con `payLiabilityAccount`; es optimista por el outbox y ofrece
 * Deshacer en vez de pedir confirmación. Pagar de más o de una cuenta que no alcanza se rechaza con la
 * salida a mano (decisión de Marco: el monto prellenado es el tope).
 */
export function PayLiabilitySheet({ liabilityAccount, label, sources, defaultSourceId, household, userId, locale, onClose }: PayLiabilitySheetProps) {
  const t = useTranslations();
  const router = useRouter();
  const pinUnlocked = usePinUnlocked();
  const online = useOnlineStatus();
  const invalidate = useInvalidateInvoices(household.id);
  const numberLocale = numberLocaleForUiLocale(locale);
  const decimalSeparator = decimalSeparatorForLocale(locale);
  const currency = liabilityAccount.currencyCode;
  const owed = debtAccountOutstanding(liabilityAccount);

  const [step, setStep] = useState<Step>("main");
  const [sourceId, setSourceId] = useState<string | null>(defaultSourceId);
  const [amountExpr, setAmountExpr] = useState(() => (owed > 0n ? amountToExpression(owed, currency, locale) : ""));
  // La primera tecla reemplaza el monto prellenado en vez de agregarse a él.
  const [pristine, setPristine] = useState(true);
  const [date, setDate] = useState(() => todayIso());
  const [rateDigits, setRateDigits] = useState("");
  const [rateOverride, setRateOverride] = useState<ScaledRate | null>(null);
  const [saving, setSaving] = useState(false);

  const source = sources.find((s) => s.id === sourceId) ?? null;
  const crossCurrency = source !== null && source.currencyCode !== currency;
  // Unidades del pasivo por 1 del origen, la misma dirección que `counterFxRateOverride`.
  const suggested = useSuggestedFxRate(household.id, source?.currencyCode, currency, { date }).data?.rate ?? null;
  const baseRate: ScaledRate | null = rateOverride ?? suggested;
  const rateNumeratorIsSource = !(baseRate !== null && shouldInvertRateForDisplay(baseRate));
  const toInternal = (display: ScaledRate) => (rateNumeratorIsSource ? display : invertRate(display));
  const typedRate = step === "rate" ? parseKeypadRate(rateDigits, decimalSeparator) : null;
  const effectiveRate: ScaledRate | null = typedRate !== null ? toInternal(roundRateForDisplay(typedRate)) : baseRate;
  const displayRate = effectiveRate !== null ? roundRateForDisplay(rateNumeratorIsSource ? effectiveRate : invertRate(effectiveRate)) : null;
  const rate = crossCurrency ? effectiveRate : null;

  const amount = safeEvaluate(amountExpr, currency, numberLocale).amount;
  const issue = source !== null ? checkLiabilityPayment({ liabilityAccount, source, amount, rate }) : null;
  const fmt = (value: bigint, cur: string = currency) => formatAmount(money(value, cur), { showSign: false });
  // Fecha narrativa, igual que `InvoiceForm` ("Hoy · 3 dic"): excepción declarada de CLAUDE.md para `formatDateShort`.
  const dateLabel = (() => {
    const [y, m, d] = date.split("-").map(Number);
    const short = formatDateShort(locale, new Date(y!, m! - 1, d!));
    const today = todayIso();
    if (date === today) return t("invoicing.form.rows.todayDate", { date: short });
    if (date === addDaysIso(today, -1)) return t("invoicing.form.rows.yesterdayDate", { date: short });
    return short;
  })();

  const pressAmountKey = (key: string) => {
    setAmountExpr((s) => {
      if (key === "backspace") return pristine ? "" : s.slice(0, -1);
      return (pristine ? "" : s) + key;
    });
    setPristine(false);
  };
  const setAmount = (value: bigint) => {
    setAmountExpr(value > 0n ? amountToExpression(value, currency, locale) : "");
    setPristine(false);
  };
  const leaveRate = () => {
    if (typedRate !== null) setRateOverride(effectiveRate);
    setStep("main");
  };

  const confirm = async () => {
    if (!source || saving || amount <= 0n || issue !== null) return;
    setSaving(true);
    try {
      // Hoy lleva la hora real (ordena entre los movimientos del día); otro día, mediodía UTC (CLAUDE.md).
      const occurredAt = date === todayIso() ? new Date().toISOString() : `${date}T12:00:00.000Z`;
      const tx = await payLiabilityAccount({ household, userId, liabilityAccount, source, amount, rate, note: t("invoicing.pay.note", { name: label }), locale, occurredAt });
      invalidate();
      showUndoToast(
        t("invoicing.pay.paid", { amount: fmt(amount), name: label }),
        t("common.undo"),
        async () => {
          await transactionsRepo.softDelete(tx.id);
          invalidate();
        },
        t("common.undoFailed")
      );
      onClose();
    } catch {
      // Solo llega acá si la transferencia NO se guardó.
      toast.error(t("invoicing.pay.error"));
    } finally {
      setSaving(false);
    }
  };

  if (sources.length === 0) {
    return (
      <Sheet open title={t("invoicing.pay.pickSource")} onClose={onClose} height={280} style={SHEET_STYLE}>
        <EmptyState
          message={t("invoicing.pay.noSource")}
          actionLabel={t("invoicing.pay.createAccount")}
          onAction={() => {
            onClose();
            router.push("/accounts/new");
          }}
        />
      </Sheet>
    );
  }

  if (step === "date") {
    return <InvoiceDateSheet open onClose={() => setStep("main")} value={date} onSelect={setDate} />;
  }

  if (step === "source") {
    return (
      <Sheet open title={t("invoicing.pay.pickSource")} onClose={() => setStep("main")} height={560} style={SHEET_STYLE}>
        <div className="flex flex-col">
          {sources.map((a) => (
            <AccountRowUi
              key={a.id}
              name={a.name}
              meta={a.currencyCode}
              balance={money(a.currentBalance, a.currencyCode)}
              icon={ACCOUNT_KIND_ICON[a.kind]}
              iconBackground={accountColorVar(a.color)}
              privacy={!pinUnlocked}
              onClick={() => {
                setSourceId(a.id);
                setRateOverride(null);
                setStep("main");
              }}
            />
          ))}
        </div>
      </Sheet>
    );
  }

  const payLabel = t("invoicing.pay.confirm", { amount: fmt(amount) });
  // Detrás de un error el primario no se ofrece: la salida va como secundaria (un solo violeta, y solo si se puede pagar).
  const canPay = source !== null && issue === null && amount > 0n && !saving;

  if (step === "amount") {
    const remaining = owed > amount ? owed - amount : 0n;
    return (
      <Sheet open title={t("invoicing.pay.amountTitle")} onClose={() => setStep("main")} style={SHEET_STYLE}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col items-center gap-1 text-center">
            <Amount value={money(amount, currency)} size="hero-xl" showSign={false} polarity="neutral" fit />
            {issue?.kind !== "exceeds" ? <div role="status" className="t-label text-text-muted">{t("invoicing.pay.remaining", { amount: fmt(remaining) })}</div> : null}
            {issue?.kind === "exceeds" ? <div role="alert" className="t-label text-text-secondary">{t("invoicing.pay.exceeds", { owed: fmt(issue.owed) })}</div> : null}
          </div>
          <Keypad operators={false} announceValue={fmt(amount)} onKey={pressAmountKey} onClear={() => { setAmountExpr(""); setPristine(false); }} />
          <div className="flex flex-col gap-2">
            {issue?.kind === "exceeds" && issue.owed > 0n ? (
              <Button variant="secondary" size="lg" onClick={() => setAmount(issue.owed)}>{t("invoicing.pay.payUpTo", { amount: fmt(issue.owed) })}</Button>
            ) : (
              <Button size="lg" disabled={amount <= 0n} onClick={() => setStep("main")}>{t("invoicing.pay.done")}</Button>
            )}
          </div>
        </div>
      </Sheet>
    );
  }

  if (step === "rate") {
    return (
      <Sheet open title={t("invoicing.pay.rateTitle")} onClose={leaveRate} style={SHEET_STYLE}>
        <div className="flex flex-col gap-4">
          <div className="t-body text-center font-mono text-text-primary">{rateDigits || "0"}</div>
          <Keypad operators={false} announceValue={rateDigits || "0"} onKey={(key) => setRateDigits((s) => appendKeypadRateDigit(s, key, decimalSeparator))} onClear={() => setRateDigits("")} />
          <Button size="lg" disabled={typedRate === null} onClick={leaveRate}>{t("invoicing.pay.done")}</Button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open title={t("invoicing.pay.title", { name: label })} onClose={onClose} style={SHEET_STYLE}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col items-start gap-1">
          <span className="t-caption text-text-muted">{t("invoicing.pay.amount")}</span>
          <button type="button" onClick={() => { setPristine(true); setStep("amount"); }} aria-label={`${t("invoicing.pay.editAmount")}: ${fmt(amount)}`} className="min-h-11 max-w-full border-0 bg-transparent p-0 text-text-primary">
            <Amount value={money(amount, currency)} size="hero" showSign={false} polarity="neutral" fit />
          </button>
          <span className="t-label text-text-muted">{amount > 0n && amount < owed ? t("invoicing.pay.remaining", { amount: fmt(owed - amount) }) : t("invoicing.pay.owes", { amount: fmt(owed) })}</span>
        </div>

        <div className="flex flex-col">
          <ListRow label={t("invoicing.pay.from")} variant="value" value={source?.name ?? t("invoicing.pay.pickSourceShort")} chevron onClick={() => setStep("source")} />
          {source ? <p className="t-label m-0 pb-1 text-text-muted">{source.id === defaultSourceId ? t("invoicing.pay.fromDefault", { balance: fmt(source.currentBalance, source.currencyCode) }) : t("invoicing.pay.fromBalance", { balance: fmt(source.currentBalance, source.currencyCode) })}</p> : null}
          {crossCurrency && source ? (
            <ListRow
              label={t("invoicing.pay.rate")}
              variant="value"
              value={displayRate !== null ? t("invoicing.pay.rateLine", { from: rateNumeratorIsSource ? source.currencyCode : currency, rate: formatRateTrimmed(displayRate), to: rateNumeratorIsSource ? currency : source.currencyCode }) : "—"}
              chevron
              onClick={() => { setRateDigits(displayRate !== null ? formatRateTrimmed(displayRate).replace(".", decimalSeparator) : ""); setStep("rate"); }}
            />
          ) : null}
          <ListRow label={t("invoicing.pay.date")} variant="value" value={dateLabel} chevron onClick={() => setStep("date")} />
        </div>

        {issue?.kind === "exceeds" ? <p role="alert" className="t-label m-0 flex items-start gap-2 text-text-secondary"><Icon name="alert" size={16} />{t("invoicing.pay.exceeds", { owed: fmt(issue.owed) })}</p> : null}
        {issue?.kind === "noRate" && source ? <p role="alert" className="t-label m-0 flex items-start gap-2 text-text-secondary"><Icon name="alert" size={16} />{t("invoicing.pay.noRate", { from: source.currencyCode, to: currency })}</p> : null}
        {issue?.kind === "insufficient" && source ? (
          <p role="alert" className="t-label m-0 flex items-start gap-2 text-text-secondary">
            <Icon name="alert" size={16} />
            {issue.available > 0n ? t("invoicing.pay.insufficient", { account: source.name, balance: fmt(source.currentBalance, source.currencyCode), available: fmt(issue.available) }) : t("invoicing.pay.insufficientNone", { account: source.name })}
          </p>
        ) : null}
        {!online && canPay ? <p role="status" className="t-label m-0 text-text-muted">{t("invoicing.pay.offline")}</p> : null}

        <div className="flex flex-col gap-1">
          {issue === null ? (
            <Button size="lg" disabled={!canPay} onClick={() => void confirm()}>{payLabel}</Button>
          ) : (
            <>
              {issue.kind === "exceeds" && issue.owed > 0n ? <Button variant="secondary" size="lg" onClick={() => setAmount(issue.owed)}>{t("invoicing.pay.payUpTo", { amount: fmt(issue.owed) })}</Button> : null}
              {issue.kind === "insufficient" && issue.available > 0n ? <Button variant="secondary" size="lg" onClick={() => setAmount(issue.available)}>{t("invoicing.pay.payUpTo", { amount: fmt(issue.available) })}</Button> : null}
              {issue.kind === "zero" ? <Button size="lg" disabled>{payLabel}</Button> : null}
              {issue.kind === "insufficient" ? <Button variant="ghost" onClick={() => setStep("source")}>{t("invoicing.pay.otherAccount")}</Button> : null}
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** Nunca tira mientras se tipea a mitad de un número: cae a 0 en vez de reventar el render. */
function safeEvaluate(expr: string, currency: string, numberLocale: ReturnType<typeof numberLocaleForUiLocale>): Money {
  try {
    return evaluateKeypadExpression(expr || "0", currency, numberLocale);
  } catch {
    return money(0n, currency);
  }
}
