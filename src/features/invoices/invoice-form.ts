import type { AccountRow, InvoicePartnerRow, InvoiceRow } from "@/lib/db/schema";
import { decimalsFor } from "@/lib/money/decimals";
import type { InvoiceInput } from "@/lib/repos/invoices-repo";
import { normalize } from "@/lib/search/rank";
import {
  applyTaxChange,
  computeInvoiceAmounts,
  deriveDraftOrIssued,
  hasMinimumForDraft,
  missingForIssue,
  setTaxOverride,
  type InvoiceAmounts,
  type InvoiceMissingField,
} from "./invoice-math";

/** 22 % (IVA general) — la tasa con la que arranca una factura nueva. */
export const DEFAULT_TAX_RATE_BPS = 2200;

/**
 * Facturación — estado del formulario de alta y edición (#069). Todo lo que hace el formulario con los
 * datos vive acá, puro y sin React, para probarlo sin montar nada. La validación final la sigue haciendo
 * `invoicesRepo` (`buildRow`): esto solo decide qué mostrar y qué botón ofrecer.
 */
export interface InvoiceFormState {
  netAmount: bigint | null;
  taxRateBps: number | null;
  /** Impuesto corregido a mano (>= 0), o `null` si rige el calculado. */
  taxOverride: bigint | null;
  /** Se descartó una corrección al cambiar el neto o la tasa: la UI avisa hasta que se corrija o se vuelva al calculado. */
  taxRecalculated: boolean;
  shared: boolean;
  partnerId: string | null;
  partnerShareBps: number | null;
  number: string;
  clientTagId: string | null;
  issuedOn: string | null;
  accountId: string | null;
  note: string;
}

export function emptyFormState(defaults: { issuedOn: string; accountId: string | null }): InvoiceFormState {
  return {
    netAmount: null,
    taxRateBps: DEFAULT_TAX_RATE_BPS,
    taxOverride: null,
    taxRecalculated: false,
    shared: false,
    partnerId: null,
    partnerShareBps: null,
    number: "",
    clientTagId: null,
    issuedOn: defaults.issuedOn,
    accountId: defaults.accountId,
    note: "",
  };
}

export function formStateFromInvoice(invoice: InvoiceRow): InvoiceFormState {
  return {
    netAmount: invoice.netAmount,
    taxRateBps: invoice.taxRateBps,
    taxOverride: invoice.taxOverridden ? invoice.taxAmount : null,
    taxRecalculated: false,
    shared: invoice.partnerId !== null,
    partnerId: invoice.partnerId,
    partnerShareBps: invoice.partnerShareBps,
    number: invoice.number ?? "",
    clientTagId: invoice.clientTagId,
    issuedOn: invoice.issuedOn,
    accountId: invoice.accountId,
    note: invoice.note ?? "",
  };
}

/** Cambiar el neto o la tasa descarta la corrección a mano (el valor corregido era de otros datos). */
export function withTaxInputs(state: InvoiceFormState, change: { netAmount?: bigint | null; taxRateBps?: number | null }): InvoiceFormState {
  const { state: tax, overrideDropped } = applyTaxChange(state, change);
  return { ...state, ...tax, taxRecalculated: overrideDropped ? true : state.taxRecalculated };
}

/** "Corregir": un monto igual al calculado no cuenta como corrección (queda sin marcar). */
export function withTaxOverride(state: InvoiceFormState, amount: bigint): InvoiceFormState {
  const next = setTaxOverride(state, amount);
  return { ...state, taxOverride: next.taxOverride, taxRecalculated: false };
}

/** "Volver al calculado". */
export function withCalculatedTax(state: InvoiceFormState): InvoiceFormState {
  return { ...state, taxOverride: null, taxRecalculated: false };
}

/** "Solo mía" borra al socio; "Con socio" conserva el que ya estaba elegido. */
export function withShared(state: InvoiceFormState, shared: boolean): InvoiceFormState {
  if (shared) return { ...state, shared: true };
  return { ...state, shared: false, partnerId: null, partnerShareBps: null };
}

/** El % ya elegido gana sobre el del socio; sin uno, el socio aporta el suyo (50 % por defecto). */
export function withPartner(state: InvoiceFormState, partner: Pick<InvoicePartnerRow, "id" | "defaultShareBps">): InvoiceFormState {
  return { ...state, shared: true, partnerId: partner.id, partnerShareBps: state.partnerShareBps ?? partner.defaultShareBps };
}

export function formAmounts(state: InvoiceFormState): InvoiceAmounts {
  return computeInvoiceAmounts({
    netAmount: state.netAmount,
    taxRateBps: state.taxRateBps,
    taxOverride: state.taxOverride,
    partnerId: state.partnerId,
    partnerShareBps: state.partnerShareBps,
  });
}

export function toInvoiceInput(state: InvoiceFormState): InvoiceInput {
  const number = state.number.trim();
  const note = state.note.trim();
  return {
    number: number === "" ? null : number,
    clientTagId: state.clientTagId,
    issuedOn: state.issuedOn,
    accountId: state.accountId,
    netAmount: state.netAmount,
    taxRateBps: state.taxRateBps,
    taxOverride: state.taxOverride,
    partnerId: state.shared ? state.partnerId : null,
    partnerShareBps: state.shared && state.partnerId !== null ? state.partnerShareBps : null,
    note: note === "" ? null : note,
  };
}

export type SubmitPlan =
  /** Ni número, ni cliente, ni neto: no hay nada que guardar. */
  | { kind: "blocked" }
  /** Se guarda como borrador; `missing` es lo que falta para emitirla. */
  | { kind: "draft"; missing: InvoiceMissingField[] }
  | { kind: "issued" };

/** Mismo criterio que `invoicesRepo` (`hasMinimumForDraft` + `deriveDraftOrIssued`): el botón dice lo que va a pasar. */
export function submitPlan(state: InvoiceFormState, wasIssued = false): SubmitPlan {
  const input = toInvoiceInput(state);
  if (!hasMinimumForDraft(input)) return { kind: "blocked" };
  if (deriveDraftOrIssued(input, wasIssued) === "issued") return { kind: "issued" };
  return { kind: "draft", missing: missingForIssue(input).filter((m) => !(wasIssued && m === "client")) };
}

/**
 * Estado que muestra el resumen. Una factura cobrada ya no se "guarda como" nada: `submitPlan` da borrador por
 * los datos que faltan en el formulario bloqueado, y decirlo sería falso (#081).
 */
export type SummaryStatus = "collected" | "issued" | "draft";

export function summaryStatus(invoiceStatus: InvoiceRow["status"] | undefined, plan: SubmitPlan): SummaryStatus {
  if (invoiceStatus === "collected") return "collected";
  return plan.kind === "issued" ? "issued" : "draft";
}

/**
 * Aviso (no bloquea el guardado): ya existe otra factura viva con el mismo número y el mismo cliente. Sin
 * número o sin cliente no hay con qué comparar. Compara sin distinguir mayúsculas ni acentos.
 */
export function findDuplicateInvoice(
  invoices: readonly Pick<InvoiceRow, "id" | "number" | "clientTagId" | "deletedAt">[],
  candidate: { number: string; clientTagId: string | null; excludeId?: string | undefined }
): Pick<InvoiceRow, "id" | "number" | "clientTagId"> | null {
  const number = normalize(candidate.number.trim());
  if (number === "" || candidate.clientTagId === null) return null;
  const match = invoices.find(
    (i) => i.deletedAt === null && i.id !== candidate.excludeId && i.clientTagId === candidate.clientTagId && i.number !== null && normalize(i.number.trim()) === number
  );
  return match ?? null;
}

/** Cuentas que pueden cobrar una factura: compartidas, vivas, no archivadas y que no sean un pasivo. */
export function eligibleCollectionAccounts<A extends Pick<AccountRow, "id" | "visibility" | "deletedAt" | "archivedAt" | "kind">>(accounts: readonly A[], keepId: string | null = null): A[] {
  return accounts.filter((a) => a.deletedAt === null && a.kind !== "payable" && a.visibility === "household" && (a.archivedAt === null || a.id === keepId));
}

/**
 * La cuenta que ya viene elegida en una factura nueva: la única compartida, o la primera en moneda base si
 * hay varias (la que más se usa). Con varias y ninguna en moneda base, no se elige ninguna por el usuario.
 */
export function defaultCollectionAccountId<A extends Pick<AccountRow, "id" | "currencyCode">>(eligible: readonly A[], baseCurrency: string): string | null {
  if (eligible.length === 1) return eligible[0]!.id;
  return eligible.find((a) => a.currencyCode === baseCurrency)?.id ?? null;
}

/**
 * Cambiar de cuenta puede cambiar la moneda. El neto está en minor units, así que entre monedas con los
 * mismos decimales el número se conserva; si los decimales difieren (USD → JPY) el mismo entero valdría
 * otra cosa, y se descarta el neto (y el impuesto corregido) en vez de reinterpretarlo en silencio.
 */
export function withAccount(state: InvoiceFormState, account: Pick<AccountRow, "id" | "currencyCode">, previousCurrency: string): InvoiceFormState {
  const next = { ...state, accountId: account.id };
  if (account.currencyCode === previousCurrency || decimalsFor(account.currencyCode) === decimalsFor(previousCurrency)) return next;
  return { ...next, netAmount: null, taxOverride: null, taxRecalculated: false };
}

/**
 * La cuenta efectiva del formulario: la que el usuario eligió o, mientras no eligió ninguna, la que sugiere
 * `defaultCollectionAccountId`. Se calcula en cada render (no se fija al montar) porque las cuentas cargan
 * después del formulario: con `accounts = []` al montar, un default fijado ahí quedaría `null` para siempre.
 */
export function resolveAccountId<A extends Pick<AccountRow, "id" | "currencyCode">>(chosenId: string | null, eligible: readonly A[], baseCurrency: string): string | null {
  return chosenId ?? defaultCollectionAccountId(eligible, baseCurrency);
}
