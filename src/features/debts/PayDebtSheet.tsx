"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { AccountRow as AccountRowUi, Button, EmptyState, Keypad, Sheet } from "@/design-system";
import { usePinUnlocked } from "@/components/pin-gate";
import { useSuggestedFxRate } from "@/hooks/use-fx-rate";
import { evaluateKeypadExpression } from "@/lib/money/keypad";
import { formatAmount } from "@/lib/money/format";
import { money, type Money } from "@/lib/money/money";
import { formatRateTrimmed, invertRate, roundRateForDisplay, shouldInvertRateForDisplay, type ScaledRate } from "@/lib/fx/rate";
import { appendKeypadRateDigit, parseKeypadRate } from "@/lib/fx/rate-keypad";
import { decimalSeparatorForLocale, numberLocaleForUiLocale, type Locale } from "@/i18n/formatting";
import { amountToExpression } from "@/features/capture/AmountStep";
import { debtAccountOutstanding, debtPaymentSources, payDebt, planDebtPayment, principalExceedsOutstanding, type PayDebtResult } from "@/features/debts/pay-debt";
import { ACCOUNT_KIND_ICON } from "@/lib/reference/account-kind-labels";
import { accountColorVar } from "@/lib/reference/account-colors";
import type { AccountRow, HouseholdRow } from "@/lib/db/schema";
import type { Debt } from "@/lib/repos/debts-repo";

export interface PayDebtSheetProps {
  /** Se monta solo mientras está abierta: así el estado interno se reinicia solo en cada apertura. */
  title: string;
  confirmLabel: string;
  debt: Debt;
  debtAccount: AccountRow;
  accounts: readonly AccountRow[];
  household: HouseholdRow;
  userId: string;
  locale: Locale;
  initialPrincipal: bigint;
  initialInterest: bigint;
  /** Saldar y cuota fijan el capital; el pago libre lo deja editable. */
  principalEditable: boolean;
  /** Cuotas que este pago marca como pagas (vacío = pago libre). */
  scheduleIds: readonly string[];
  onClose: () => void;
  onPaid: (result: PayDebtResult, principalPaid: bigint) => void;
}

type Step = "source" | "amount";
type Field = "principal" | "interest" | "rate";

/**
 * Hoja única para pagar una deuda (cuota, pago libre o saldar): elegir de
 * qué cuenta sale, ajustar capital / interés / cotización y confirmar. El
 * capital va como transferencia a la cuenta del préstamo; el interés como
 * gasto. Toda la lógica vive en `pay-debt.ts`.
 */
export function PayDebtSheet(props: PayDebtSheetProps) {
  const { title, confirmLabel, debt, debtAccount, accounts, household, userId, locale, initialPrincipal, initialInterest, principalEditable, scheduleIds, onClose, onPaid } = props;
  const t = useTranslations();
  const router = useRouter();
  const pinUnlocked = usePinUnlocked();
  const numberLocale = numberLocaleForUiLocale(locale);
  const decimalSeparator = decimalSeparatorForLocale(locale);

  const [step, setStep] = useState<Step>("source");
  const [source, setSource] = useState<AccountRow | null>(null);
  const [principalExpr, setPrincipalExpr] = useState(() => (initialPrincipal > 0n ? amountToExpression(initialPrincipal, debt.currencyCode, locale) : ""));
  const [interestExpr, setInterestExpr] = useState(() => (initialInterest > 0n ? amountToExpression(initialInterest, debt.currencyCode, locale) : ""));
  const [active, setActive] = useState<Field>(principalEditable ? "principal" : "interest");
  const [rateDigits, setRateDigits] = useState("");
  const [rateOverride, setRateOverride] = useState<ScaledRate | null>(null);
  const [saving, setSaving] = useState(false);

  const sources = debtPaymentSources(accounts, debtAccount);
  const crossCurrency = source !== null && source.currencyCode !== debtAccount.currencyCode;
  // Misma dirección que `counterFxRateOverride`: unidades de la deuda por 1 del origen.
  const suggested = useSuggestedFxRate(household.id, source?.currencyCode, debtAccount.currencyCode).data?.rate ?? null;
  const baseRate: ScaledRate | null = rateOverride ?? suggested;
  const rateNumeratorIsSource = !(baseRate !== null && shouldInvertRateForDisplay(baseRate));
  const toInternal = (display: ScaledRate) => (rateNumeratorIsSource ? display : invertRate(display));
  const typedRate = active === "rate" ? parseKeypadRate(rateDigits, decimalSeparator) : null;
  const effectiveRate: ScaledRate | null = typedRate !== null ? toInternal(roundRateForDisplay(typedRate)) : baseRate;
  const displayRate = effectiveRate !== null ? roundRateForDisplay(rateNumeratorIsSource ? effectiveRate : invertRate(effectiveRate)) : null;

  const principal = safeEvaluate(principalExpr, debt.currencyCode, numberLocale).amount;
  const interest = safeEvaluate(interestExpr, debt.currencyCode, numberLocale).amount;
  // El capital no puede pasar de lo que la cuenta del préstamo debe.
  const exceedsOutstanding = principalExceedsOutstanding(principal, debtAccount);
  const [occurredAt] = useState(() => new Date().toISOString());
  const plan = source
    ? planDebtPayment({ debtCurrency: debt.currencyCode, source, debtAccount, principal, interest, rate: crossCurrency ? effectiveRate : null, interestCategoryId: null, occurredAt, note: "", locale })
    : null;

  // Al salir del campo de cotización, lo tipeado pasa a ser la tasa vigente.
  const focus = (field: Field) => {
    if (active === "rate" && typedRate !== null) setRateOverride(effectiveRate);
    if (field === "rate" && displayRate !== null) setRateDigits(formatRateTrimmed(displayRate).replace(".", decimalSeparator));
    setActive(field);
  };

  const pressKey = (key: string) => {
    if (active === "rate") setRateDigits((s) => appendKeypadRateDigit(s, key, decimalSeparator));
    else (active === "principal" ? setPrincipalExpr : setInterestExpr)((s) => (key === "backspace" ? s.slice(0, -1) : s + key));
  };
  const clearKey = () => {
    if (active === "rate") setRateDigits("");
    else (active === "principal" ? setPrincipalExpr : setInterestExpr)("");
  };

  const confirm = async () => {
    if (!source || !plan || saving || plan.insufficientFunds || exceedsOutstanding || principal <= 0n) return;
    setSaving(true);
    try {
      const result = await payDebt({
        household,
        userId,
        debt,
        debtAccount,
        source,
        principal,
        interest,
        rate: crossCurrency ? effectiveRate : null,
        scheduleIds,
        note: t("debtPayment.note", { name: debt.name }),
        interestCategoryLabel: t("debtPayment.interestCategoryName"),
        locale,
      });
      // El capital ya está guardado en cualquier caso: nunca se muestra como error ni se invita a reintentar.
      toast(t(result.interestFailed ? "debtPayment.paidInterestFailed" : result.linkPending ? "debtPayment.paidLinkPending" : "debtPayment.paid"), { duration: result.interestFailed ? 8000 : 4000 });
      onClose();
      onPaid(result, principal);
    } catch {
      // Solo llega acá si la transferencia NO se guardó (los vínculos pendientes no tiran).
      toast.error(t("debtPayment.error"));
    } finally {
      setSaving(false);
    }
  };

  if (step === "source") {
    return sources.length === 0 ? (
      <Sheet open title={t("debtPayment.pickSource")} onClose={onClose} height={280}>
        <EmptyState message={t("debtPayment.noSource")} actionLabel={t("debtPayment.createAccount")} onAction={() => { onClose(); router.push("/accounts/new"); }} />
      </Sheet>
    ) : (
      <Sheet open title={t("debtPayment.pickSource")} onClose={onClose} height={560}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {sources.map((a) => (
            <AccountRowUi
              key={a.id}
              name={a.name}
              meta={a.currencyCode}
              balance={money(a.currentBalance, a.currencyCode)}
              icon={ACCOUNT_KIND_ICON[a.kind]}
              iconBackground={accountColorVar(a.color)}
              privacy={!pinUnlocked}
              onClick={() => { setSource(a); setStep("amount"); }}
            />
          ))}
        </div>
      </Sheet>
    );
  }

  const fieldStyle = (field: Field) => ({
    border: 0,
    padding: 0,
    minHeight: 44,
    cursor: "pointer",
    textAlign: "center" as const,
    color: "var(--text-primary)",
    // El campo activo se marca por superficie, no con violeta (un solo violeta por pantalla).
    borderRadius: "var(--radius-card)",
    background: active === field ? "var(--surface-2)" : "transparent",
  });

  return (
    <Sheet open title={title} onClose={onClose}>
      {source && plan ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <button type="button" disabled={!principalEditable} onClick={() => focus("principal")} style={fieldStyle("principal")}>
            <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("debtPayment.principal")}</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 26 }}>{debt.currencyCode} {formatAmount(money(principal, debt.currencyCode), { showSign: false, showSymbol: false })}</div>
          </button>
          <button type="button" onClick={() => focus("interest")} style={fieldStyle("interest")}>
            <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("debtPayment.interest")}</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 20 }}>{debt.currencyCode} {formatAmount(money(interest, debt.currencyCode), { showSign: false, showSymbol: false })}</div>
          </button>
          <p className="t-caption" style={{ textAlign: "center", color: "var(--text-muted)", margin: 0 }}>{t("debtPayment.interestHint")}</p>
          {crossCurrency ? (
            <>
              <button type="button" onClick={() => focus("rate")} style={fieldStyle("rate")}>
                <div className="t-caption" style={{ color: "var(--text-muted)" }}>{t("debtPayment.rate")}</div>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 16 }}>
                  {active === "rate"
                    ? rateDigits || "0"
                    : displayRate !== null
                      ? t("debtPayment.rateLine", { from: rateNumeratorIsSource ? source.currencyCode : debt.currencyCode, rate: formatRateTrimmed(displayRate), to: rateNumeratorIsSource ? debt.currencyCode : source.currencyCode })
                      : "—"}
                </div>
              </button>
              {plan.fxPending ? <p className="t-caption" style={{ textAlign: "center", color: "var(--text-muted)", margin: 0 }}>{t("debtPayment.noRate")}</p> : null}
            </>
          ) : null}
          {/* Sin operadores: se edita un monto, no se arma una cuenta. */}
          <Keypad operators={false} onKey={pressKey} onClear={clearKey} />
          {plan.sourceDebit !== null ? (
            <p className="t-caption" style={{ textAlign: "center", color: "var(--text-muted)", margin: 0 }}>
              {t("debtPayment.total", { account: source.name, amount: formatAmount(money(plan.sourceDebit, source.currencyCode), { showSign: false }) })}
            </p>
          ) : null}
          {exceedsOutstanding ? <p className="t-caption" style={{ textAlign: "center", color: "var(--critical)", margin: 0 }}>{t("debtPayment.exceeds", { amount: formatAmount(money(debtAccountOutstanding(debtAccount), debt.currencyCode), { showSign: false }) })}</p> : null}
          {plan.insufficientFunds ? <p className="t-caption" style={{ textAlign: "center", color: "var(--critical)", margin: 0 }}>{t("debtPayment.insufficient", { account: source.name })}</p> : null}
          <Button disabled={saving || plan.insufficientFunds || plan.fxPending || exceedsOutstanding || principal <= 0n} onClick={() => void confirm()}>{confirmLabel}</Button>
        </div>
      ) : null}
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
