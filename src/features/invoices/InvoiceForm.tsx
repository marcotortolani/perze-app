"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useIsDesktop } from "@/hooks/use-is-desktop";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { AppHeader, Amount, Banner, Button, Icon, Input, ListRow, SegmentedControl, SelectableRow, Sheet, StatusBadge } from "@/design-system";
import { ScreenShell } from "@/components/screen-shell";
import { useAccounts } from "@/hooks/use-accounts";
import { useInvalidateInvoices, useInvoicePartners, useInvoices } from "@/hooks/use-invoices";
import { useInvalidateTags, useTags } from "@/hooks/use-tags";
import { decimalSeparatorForLocale, formatDateShort, formatNumericDate, type Locale } from "@/i18n/formatting";
import type { HouseholdRow, InvoiceRow } from "@/lib/db/schema";
import { formatAmount } from "@/lib/money/format";
import { money } from "@/lib/money/money";
import { currencyDisplayName } from "@/lib/reference/countries-currencies";
import { InvoiceError, invoicesRepo } from "@/lib/repos/invoices-repo";
import { tagsRepo } from "@/lib/repos/tags-repo";
import { addDaysIso } from "@/lib/dates/capture-date";
import { todayIso } from "@/lib/dates/today";
import { ClientPickerSheet } from "./ClientPickerSheet";
import { InvoiceDateSheet } from "./InvoiceDateSheet";
import { InvoiceSummary } from "./InvoiceSummary";
import { KeypadSheet } from "./KeypadSheet";
import { PartnerPicker } from "./PartnerPicker";
import { PartnerShareControl } from "./PartnerShareControl";
import { TaxOverrideRow } from "./TaxOverrideRow";
import { TaxRatePicker } from "./TaxRatePicker";
import {
  eligibleCollectionAccounts,
  emptyFormState,
  findDuplicateInvoice,
  formAmounts,
  formStateFromInvoice,
  accountsInCurrency,
  resolveAccountForCurrency,
  resolveFormCurrency,
  submitPlan,
  summaryStatus,
  toInvoiceInput,
  withCalculatedTax,
  withCurrency,
  withPartner,
  withShared,
  withTaxInputs,
  withTaxOverride,
  type InvoiceFormState,
} from "./invoice-form";
import { useDateFormatPreference } from "@/stores/format-preferences-store";
import { amountToMoneyText, appendMoneyKey, bpsToPercentText, moneyTextToAmount } from "./invoice-format";
import { computeInvoiceAmounts, customTaxRates } from "./invoice-math";

export interface InvoiceFormProps {
  household: HouseholdRow;
  userId: string;
  /** Presente al editar. */
  existing?: InvoiceRow | undefined;
}

type Sheetname = "net" | "number" | "client" | "date" | "account" | "currency" | "note" | null;

/**
 * M2 — alta y edición de una factura, en una sola pantalla completa (fuera de `(app)`). El neto es el héroe
 * y se escribe con `Keypad`; el impuesto se calcula en vivo y se puede corregir; el estado (borrador o
 * pendiente) se deriva de lo que falte y el botón dice lo que va a pasar. En una factura cobrada solo se
 * editan número y nota: los montos son lo que generó los movimientos.
 */
export function InvoiceForm({ household, userId, existing }: InvoiceFormProps) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const isDesktop = useIsDesktop();
  const dateFormat = useDateFormatPreference();
  const separator = decimalSeparatorForLocale(locale);
  const { data: accounts = [] } = useAccounts(household.id);
  const { data: tags = [] } = useTags(household.id);
  const { data: invoices = [] } = useInvoices(household.id);
  const { data: partners = [] } = useInvoicePartners(household.id, true);
  const invalidateInvoices = useInvalidateInvoices(household.id);
  const invalidateTags = useInvalidateTags(household.id);

  const locked = existing?.status === "collected";
  const eligible = useMemo(() => eligibleCollectionAccounts(accounts, existing?.accountId ?? null), [accounts, existing?.accountId]);
  const [raw, setState] = useState<InvoiceFormState>(() => (existing ? formStateFromInvoice(existing) : emptyFormState({ issuedOn: todayIso(), accountId: null })));
  // Moneda y cuenta se resuelven en el render, no al montar: las cuentas cargan después del formulario.
  // Una factura cobrada conserva su cuenta y su moneda tal cual (bloqueadas).
  const currency = existing && locked ? (existing.currencyCode ?? household.baseCurrency) : resolveFormCurrency(raw, eligible, household.baseCurrency);
  const eligibleInCurrency = useMemo(() => accountsInCurrency(eligible, currency), [eligible, currency]);
  const accountId = locked ? raw.accountId : resolveAccountForCurrency(raw.accountId, eligible, currency, household.baseCurrency);
  const state = raw.accountId === accountId && raw.currencyCode === currency ? raw : { ...raw, accountId, currencyCode: currency };
  const [sheet, setSheet] = useState<Sheetname>(null);
  const [netText, setNetText] = useState("");
  const [numberText, setNumberText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [currencyNotice, setCurrencyNotice] = useState<"netAdjusted" | "netAndTaxAdjusted" | "netCleared" | null>(null);
  const [saving, setSaving] = useState(false);

  const account = accounts.find((a) => a.id === state.accountId);
  // Monedas en uso del hogar (las de sus cuentas vivas, sin pasivos) + la de la factura; con una sola no hay nada que elegir.
  const currencyOptions = useMemo(() => {
    const codes = new Set<string>([currency]);
    for (const a of accounts) if (a.deletedAt === null && a.kind !== "payable") codes.add(a.currencyCode);
    return [...codes].sort((a, b) => (a === household.baseCurrency ? -1 : b === household.baseCurrency ? 1 : a.localeCompare(b)));
  }, [accounts, currency, household.baseCurrency]);
  const amounts = formAmounts(state);
  const plan = submitPlan(state, existing?.status === "issued");
  const status = summaryStatus(existing?.status, plan);
  const collectedDate = existing?.collectedAt ? formatNumericDate(locale, new Date(existing.collectedAt), dateFormat) : undefined;
  const partner = partners.find((p) => p.id === state.partnerId);
  const client = tags.find((tag) => tag.id === state.clientTagId);
  const duplicate = findDuplicateInvoice(invoices, { number: state.number, clientTagId: state.clientTagId, excludeId: existing?.id });
  const fmt = (amount: bigint) => formatAmount(money(amount, currency), { showSign: false });
  const missingLabels = plan.kind === "draft" ? new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(plan.missing.map((m) => t(`invoicing.form.missing.${m}`))) : "";

  const canSave = locked ? state.number.trim() !== "" : plan.kind !== "blocked";
  const saveLabel = existing ? t("invoicing.form.saveChanges") : plan.kind === "issued" ? t("invoicing.form.saveInvoice") : t("invoicing.form.saveDraft");
  const title = existing ? (existing.number ? t("invoicing.form.titleEdit", { number: existing.number }) : t("invoicing.form.titleDraft")) : t("invoicing.form.titleNew");

  // Fecha narrativa, como la captura ("Hoy · 3 dic"): excepción declarada de CLAUDE.md para `formatDateShort`.
  const dateLabel = (() => {
    if (!state.issuedOn) return t("invoicing.form.rows.clientChoose");
    const [y, m, d] = state.issuedOn.split("-").map(Number);
    const short = formatDateShort(locale, new Date(y!, m! - 1, d!));
    const today = todayIso();
    if (state.issuedOn === today) return t("invoicing.form.rows.todayDate", { date: short });
    if (state.issuedOn === addDaysIso(today, -1)) return t("invoicing.form.rows.yesterdayDate", { date: short });
    return short;
  })();

  const openNet = () => {
    setNetText(state.netAmount === null ? "" : amountToMoneyText(state.netAmount, currency, separator));
    setSheet("net");
  };
  const netParsed = moneyTextToAmount(netText, separator, currency);
  const netPreview = netParsed && netParsed.amount > 0n ? computeInvoiceAmounts({ netAmount: netParsed.amount, taxRateBps: state.taxRateBps, taxOverride: null, partnerId: null, partnerShareBps: null }) : null;

  const errorMessage = (e: unknown): string => (e instanceof InvoiceError ? t(`invoicing.errors.${e.code}`) : t("invoicing.form.saveFailed"));

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const input = toInvoiceInput(state);
      const row = existing
        ? await invoicesRepo.update(existing.id, input, { legNote: (number) => t("invoicing.legNote", { number }) })
        : await invoicesRepo.create(household.id, userId, input);
      invalidateInvoices();
      toast(row.status === "draft" ? t("invoicing.form.savedDraft") : t("invoicing.form.saved"));
      // `back()`, no `push`: se llegó acá con push desde la lista o el detalle, que ya están debajo en el historial.
      router.back();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const createClient = async (name: string) => {
    const tag = await tagsRepo.create(household.id, name);
    invalidateTags();
    return tag;
  };

  const collectHint = (() => {
    if (plan.kind !== "issued" || amounts.totalAmount === null || locked) return null;
    const total = fmt(amounts.totalAmount);
    const hasTax = (amounts.taxAmount ?? 0n) > 0n;
    const partnerName = partner?.name;
    const hasPartner = partnerName !== undefined && (amounts.partnerAmount ?? 0n) > 0n;
    if (hasTax && hasPartner) return t("invoicing.form.collectHintBoth", { total, partner: partnerName });
    if (hasTax) return t("invoicing.form.collectHintTax", { total });
    if (hasPartner) return t("invoicing.form.collectHintPartner", { total, partner: partnerName });
    return t("invoicing.form.collectHintPlain", { total });
  })();

  const label = (key: string) => <span className="t-label text-text-muted">{key}</span>;

  return (
    <ScreenShell style={{ paddingBottom: "env(safe-area-inset-bottom)", ...(isDesktop ? { maxWidth: 988 } : {}) }}>
      <AppHeader title={title} onBack={() => router.back()} backLabel={t("invoicing.form.back")} showScope={false} />
      <div className="flex flex-1 flex-col px-screen-padding lg:flex-row lg:gap-12">
        <div className="flex min-w-0 flex-1 flex-col lg:max-w-140">
          <div className="flex flex-1 flex-col gap-5 pb-6 pt-2">
          {locked ? (
            <>
              <div className="flex flex-col items-start gap-2">
                <p className="t-label text-text-secondary">{t("invoicing.errors.collectedLocked")}</p>
                {existing ? (
                  <Button variant="ghost" size="sm" fullWidth={false} onClick={() => router.push(`/invoices?invoice=${existing.id}`)}>
                    {t("invoicing.form.undoCollect")}
                  </Button>
                ) : null}
              </div>
              <div className="lg:hidden">
                <InvoiceSummary currency={currency} netAmount={state.netAmount} amounts={amounts} partnerName={partner?.name ?? null} status={status} collectedDate={collectedDate} />
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col items-start gap-1">
                {label(t("invoicing.form.net"))}
                <button type="button" onClick={openNet} aria-label={`${t("invoicing.form.netSheetTitle")}: ${fmt(state.netAmount ?? 0n)}`} className="min-h-11 max-w-full border-0 bg-transparent p-0">
                  <Amount value={money(state.netAmount ?? 0n, currency)} size="hero" showSign={false} polarity="neutral" fit />
                </button>
                {state.netAmount === null ? <span className="t-label text-text-muted">{t("invoicing.form.netHint")}</span> : null}
              </div>

              <TaxRatePicker value={state.taxRateBps} onChange={(bps) => setState((s) => withTaxInputs(s, { taxRateBps: bps }))} customRates={customTaxRates(invoices)} />
              <TaxOverrideRow
                currency={currency}
                netAmount={state.netAmount}
                taxRateBps={state.taxRateBps}
                computedTax={amounts.computedTax}
                taxAmount={amounts.taxAmount}
                overridden={amounts.taxOverridden}
                recalculated={state.taxRecalculated}
                totalAmount={amounts.totalAmount}
                onOverride={(amount) => setState((s) => withTaxOverride(s, amount))}
                onReset={() => setState((s) => withCalculatedTax(s))}
              />

              <SegmentedControl
                options={[
                  { id: "alone", label: t("invoicing.form.who.alone") },
                  { id: "partner", label: t("invoicing.form.who.withPartner") },
                ]}
                value={state.shared ? "partner" : "alone"}
                onChange={(id) => setState((s) => withShared(s, id === "partner"))}
              />
              {state.shared ? (
                <div className="flex flex-col gap-3">
                  <PartnerPicker
                    householdId={household.id}
                    userId={userId}
                    partners={partners.filter((p) => p.archivedAt === null)}
                    selected={partner}
                    onSelect={(p) => setState((s) => withPartner(s, p))}
                    onArchived={(id) => setState((s) => (s.partnerId === id ? { ...s, partnerId: null, partnerShareBps: null } : s))}
                    onChanged={invalidateInvoices}
                  />
                  <PartnerShareControl value={state.partnerShareBps} onChange={(bps) => setState((s) => ({ ...s, partnerShareBps: bps }))} />
                  {partner ? (
                    <div className="flex flex-col gap-1">
                      <div className="flex min-h-9 items-center justify-between">
                        <span className="t-body text-text-secondary">{t("invoicing.form.partner.part", { name: partner.name })}</span>
                        <Amount value={money(amounts.partnerAmount ?? 0n, currency)} size="body" showSign={false} polarity="neutral" tabular />
                      </div>
                      <div className="flex min-h-9 items-center justify-between">
                        <span className="t-body text-text-secondary">{t("invoicing.form.partner.own")}</span>
                        <Amount value={money(amounts.ownAmount ?? 0n, currency)} size="body" showSign={false} polarity="neutral" tabular />
                      </div>
                      <span className="t-label text-text-muted">{t("invoicing.form.partner.splitNote")}</span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          )}

          <div className="flex flex-col gap-1">
            <ListRow label={t("invoicing.form.rows.number")} value={state.number.trim() === "" ? t("invoicing.form.rows.numberNone") : state.number.trim()} variant="value" chevron onClick={() => { setNumberText(state.number); setSheet("number"); }} />
            {locked ? (
              // Solo lectura: sin chevron ni onClick (ListRow queda estática). Antes se ocultaban y parecía que faltaban campos.
              <>
                <ListRow label={t("invoicing.form.rows.client")} value={client ? client.name : "—"} variant="value" />
                <ListRow label={t("invoicing.form.rows.date")} value={dateLabel} variant="value" />
                <ListRow label={t("invoicing.form.rows.currency")} value={currency} variant="value" />
                <ListRow label={t("invoicing.form.rows.account")} value={account ? account.name : "—"} variant="value" />
              </>
            ) : (
              <>
                <ListRow label={t("invoicing.form.rows.client")} value={client ? client.name : t("invoicing.form.rows.clientChoose")} variant="value" chevron onClick={() => setSheet("client")} />
                <ListRow label={t("invoicing.form.rows.date")} value={dateLabel} variant="value" chevron onClick={() => setSheet("date")} />
                {currencyOptions.length > 1 ? (
                  <ListRow label={t("invoicing.form.rows.currency")} value={`${currency} · ${currencyDisplayName(currency, locale)}`} variant="value" chevron onClick={() => setSheet("currency")} />
                ) : null}
                {eligibleInCurrency.length > 0 ? (
                  <ListRow
                    label={t("invoicing.form.rows.account")}
                    meta={t("invoicing.form.rows.accountHint")}
                    value={account ? account.name : t("invoicing.form.rows.accountChoose")}
                    variant="value"
                    chevron
                    onClick={() => setSheet("account")}
                  />
                ) : null}
              </>
            )}
            <ListRow
              label={t("invoicing.form.rows.note")}
              value={state.note.trim() === "" ? t("invoicing.form.rows.noteAdd") : state.note.trim()}
              variant="value"
              chevron
              onClick={() => {
                setNoteText(state.note);
                setSheet("note");
              }}
            />
          </div>

          {currencyNotice !== null ? (
            <div className="t-label flex items-start gap-2 text-text-secondary" role="status">
              <Icon name="alert" size={16} />
              <span>{t(`invoicing.form.currencyNotice.${currencyNotice}`)}</span>
            </div>
          ) : null}

          {!locked && eligible.length === 0 ? (
            <div className="flex flex-col items-start gap-2">
              {label(t("invoicing.form.rows.account"))}
              <div className="t-label flex items-start gap-2 text-text-secondary" role="status">
                <Icon name="alert" size={16} />
                <span>{t("invoicing.form.noSharedAccounts")}</span>
              </div>
              <Button variant="ghost" size="sm" fullWidth={false} onClick={() => router.push("/accounts")}>
                {t("invoicing.form.goToAccounts")}
              </Button>
            </div>
          ) : null}

          {!locked && eligible.length > 0 && eligibleInCurrency.length === 0 ? (
            <div className="flex flex-col items-start gap-2">
              {label(t("invoicing.form.rows.account"))}
              <div className="t-label flex items-start gap-2 text-text-secondary" role="status">
                <Icon name="alert" size={16} />
                <span>{t("invoicing.form.noAccountsInCurrency", { currency })}</span>
              </div>
              <Button variant="ghost" size="sm" fullWidth={false} onClick={() => router.push("/accounts/new")}>
                {t("invoicing.form.createAccountInCurrency", { currency })}
              </Button>
            </div>
          ) : null}

          {duplicate && state.number.trim() !== "" && client ? <Banner status="warning" message={t("invoicing.form.duplicate", { number: state.number.trim(), client: client.name })} /> : null}

          {!locked ? (
            <div className="flex flex-col items-start gap-2">
              <StatusBadge status="neutral" icon={plan.kind === "issued" ? "clock" : "edit"}>
                {plan.kind === "issued" ? t("invoicing.form.willBeIssued") : t("invoicing.form.willBeDraft")}
              </StatusBadge>
              {plan.kind === "draft" && plan.missing.length > 0 ? <span className="t-label text-text-muted">{t("invoicing.form.missingFor", { fields: missingLabels })}</span> : null}
              {collectHint ? <span className="t-label text-text-muted">{collectHint}</span> : null}
            </div>
          ) : null}
          </div>

          <div className="sticky bottom-0 bg-page pb-4 pt-3">
            <Button size="lg" disabled={!canSave || saving} onClick={() => void save()}>
              {saveLabel}
            </Button>
          </div>
        </div>

        <div className="hidden w-85 shrink-0 pt-4 lg:block">
          <InvoiceSummary currency={currency} netAmount={state.netAmount} amounts={amounts} partnerName={partner?.name ?? null} status={status} collectedDate={collectedDate} />
        </div>
      </div>

      <KeypadSheet
        open={sheet === "net"}
        title={t("invoicing.form.netSheetTitle")}
        onClose={() => setSheet(null)}
        hero={<Amount value={money(netParsed?.amount ?? 0n, currency)} size="hero-xl" showSign={false} polarity="neutral" />}
        caption={netPreview && netPreview.taxAmount !== null && netPreview.totalAmount !== null && state.taxRateBps !== null ? t("invoicing.form.netSheetSummary", { rate: t("invoicing.form.percent", { value: bpsToPercentText(state.taxRateBps, separator) }), tax: fmt(netPreview.taxAmount), total: fmt(netPreview.totalAmount) }) : undefined}
        announceValue={fmt(netParsed?.amount ?? 0n)}
        onKey={(key) => setNetText((s) => appendMoneyKey(s, key, separator, currency))}
        onClear={() => setNetText("")}
        confirmLabel={t("invoicing.form.done")}
        confirmDisabled={netParsed === null}
        onConfirm={() => {
          setState((s) => withTaxInputs(s, { netAmount: netParsed && netParsed.amount > 0n ? netParsed.amount : null }));
          setCurrencyNotice(null);
          setSheet(null);
        }}
      />

      <Sheet open={sheet === "number"} title={t("invoicing.form.rows.numberSheetTitle")} onClose={() => setSheet(null)} height="auto">
        <div className="flex flex-col gap-4">
          <Input label={t("invoicing.form.rows.number")} placeholder={t("invoicing.form.rows.numberPlaceholder")} value={numberText} onChange={(e) => setNumberText(e.target.value)} autoFocus />
          <Button
            onClick={() => {
              setState((s) => ({ ...s, number: numberText }));
              setSheet(null);
            }}
          >
            {t("invoicing.form.done")}
          </Button>
        </div>
      </Sheet>

      <Sheet open={sheet === "note"} title={t("invoicing.form.rows.noteSheetTitle")} onClose={() => setSheet(null)} height="auto">
        <div className="flex flex-col gap-4">
          <Input label={t("invoicing.form.rows.note")} hint={t("invoicing.form.rows.noteHint")} value={noteText} onChange={(e) => setNoteText(e.target.value)} autoFocus />
          <Button
            onClick={() => {
              setState((r) => ({ ...r, note: noteText }));
              setSheet(null);
            }}
          >
            {t("invoicing.form.done")}
          </Button>
        </div>
      </Sheet>

      <ClientPickerSheet
        open={sheet === "client"}
        onClose={() => setSheet(null)}
        tags={tags}
        selectedId={state.clientTagId}
        onSelect={(id) => setState((s) => ({ ...s, clientTagId: id }))}
        onCreate={createClient}
      />

      <InvoiceDateSheet open={sheet === "date"} onClose={() => setSheet(null)} value={state.issuedOn ?? todayIso()} onSelect={(date) => setState((s) => ({ ...s, issuedOn: date }))} />

      <Sheet open={sheet === "currency"} title={t("invoicing.form.rows.currencySheetTitle")} onClose={() => setSheet(null)} height="auto">
        <div role="radiogroup" aria-label={t("invoicing.form.rows.currencySheetTitle")} className="flex flex-col gap-1">
          {currencyOptions.map((code) => (
            <SelectableRow
              key={code}
              label={currencyDisplayName(code, locale)}
              meta={code}
              selected={code === currency}
              onChange={() => {
                // El neto se reinterpreta con los decimales de la nueva moneda; si cambió algo, se avisa.
                const next = withCurrency(state, code, currency, account?.currencyCode);
                const changedNet = state.netAmount !== null && next.netAmount !== state.netAmount;
                setCurrencyNotice(!changedNet ? null : next.netAmount === null ? "netCleared" : state.taxOverride !== null ? "netAndTaxAdjusted" : "netAdjusted");
                setState(next);
                setSheet(null);
              }}
            />
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet === "account"} title={t("invoicing.form.rows.accountSheetTitle")} onClose={() => setSheet(null)} height="auto">
        <div role="radiogroup" aria-label={t("invoicing.form.rows.accountSheetTitle")} className="flex flex-col gap-1">
          {eligibleInCurrency.map((a) => (
            <SelectableRow
              key={a.id}
              label={a.name}
              meta={a.currencyCode}
              selected={a.id === state.accountId}
              onChange={() => {
                setCurrencyNotice(null);
                setState({ ...state, accountId: a.id });
                setSheet(null);
              }}
            />
          ))}
        </div>
      </Sheet>
    </ScreenShell>
  );
}
