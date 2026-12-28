import type { ModalDismissResult, ModalDismissSource } from "@/components/modal";
import { decimalSeparatorForLocale, type Locale } from "@/i18n/formatting";
import type { AccountKind, AccountRow, Visibility } from "@/lib/db/schema";
import { createDiscardedDraftSlot } from "@/lib/discarded-draft";
import { decimalsFor } from "@/lib/money/decimals";
import { ACCOUNT_COLOR_KEYS, type AccountColorKey } from "@/lib/reference/account-colors";
import { COUNTRIES } from "@/lib/reference/countries-currencies";

/**
 * Inverso de `evaluateKeypadExpression`: un monto guardado, como el string
 * crudo que el `<Keypad>` produciría si el usuario lo hubiera tipeado — sin
 * separador de miles (el keypad nunca lo muestra mientras se tipea) y sin
 * parte decimal si es cero, para no forzar ",00" en un monto entero. Así
 * el campo arranca en edición mostrando el valor real y editable en el
 * lugar, en vez de una vista previa aparte que se borra entera al tocar
 * la primera tecla.
 */
export function moneyToKeypadExpr(amount: bigint, currency: string, decimalSeparator: string): string {
  const decimals = decimalsFor(currency);
  const divisor = 10n ** BigInt(decimals);
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const intPart = abs / divisor;
  const fracPart = abs % divisor;
  const fracStr = decimals > 0 && fracPart > 0n ? `${decimalSeparator}${fracPart.toString().padStart(decimals, "0")}` : "";
  return `${negative ? "-" : ""}${intPart}${fracStr}`;
}

/** Los campos de `AccountFormFlow`, tal como se tipean. */
export interface AccountDraft {
  kind: AccountKind;
  name: string;
  countryCode: string;
  currencyCode: string;
  color: AccountColorKey | null;
  openingExpr: string;
  includeInNetWorth: boolean;
  visibility: Visibility;
  statementDay: string;
  dueDay: string;
  creditLimitExpr: string;
  interestRate: string;
  termMonths: string;
  joinGroupId: string | null;
  createNewGroup: boolean;
}

/** El formulario recién abierto: vacío para una cuenta nueva, o con los datos de `existing`. */
export function initialAccountDraft(existing: AccountRow | undefined, locale: Locale): AccountDraft {
  const currencyCode = existing?.currencyCode ?? COUNTRIES.find((c) => c.code === "UY")!.defaultCurrency;
  const decimalSeparator = decimalSeparatorForLocale(locale);
  return {
    kind: existing?.kind ?? "cash",
    name: existing?.name ?? "",
    countryCode: existing?.countryCode ?? "UY",
    currencyCode,
    color: existing?.color && (ACCOUNT_COLOR_KEYS as readonly string[]).includes(existing.color) ? (existing.color as AccountColorKey) : null,
    openingExpr: existing ? moneyToKeypadExpr(existing.openingBalance, currencyCode, decimalSeparator) : "",
    includeInNetWorth: existing?.includeInNetWorth ?? true,
    // "custom" se define en J4 (permisos), no en este formulario — si la
    // cuenta ya es custom, el toggle simple de acá no la puede representar;
    // arranca en "household" y J4 sigue siendo la única forma de volver a "custom".
    visibility: existing?.visibility === "private" ? "private" : "household",
    statementDay: existing?.statementDay?.toString() ?? "",
    dueDay: existing?.dueDay?.toString() ?? "",
    creditLimitExpr: existing?.creditLimit != null ? moneyToKeypadExpr(existing.creditLimit, currencyCode, decimalSeparator) : "",
    interestRate: existing?.interestRate ?? "",
    termMonths: existing?.termMonths?.toString() ?? "",
    joinGroupId: existing?.accountGroupId ?? null,
    createNewGroup: false,
  };
}

/** ¿Se tocó algo? `kind` queda afuera: elegirlo es lo que lleva al paso de detalles, no un dato tipeado. */
export function isAccountDraftDirty(draft: AccountDraft, initial: AccountDraft): boolean {
  return (Object.keys(initial) as (keyof AccountDraft)[]).some((key) => key !== "kind" && draft[key] !== initial[key]);
}

/**
 * #129 / #136 — política de cierre de "Nueva cuenta". El click afuera no cierra
 * si ya se tocó algún campo. Esc y la X cierran siempre; si había algo tocado,
 * `onDiscard` recibe el borrador para ofrecer "Deshacer".
 */
export function accountDismissPolicy(
  source: ModalDismissSource,
  current: AccountDraft,
  initial: AccountDraft,
  onDiscard: (draft: AccountDraft) => void
): ModalDismissResult {
  const dirty = isAccountDraftDirty(current, initial);
  if (source === "backdrop") return dirty ? "block" : "close";
  if (dirty) onDiscard(current);
  return "close";
}

/** #136 — borrador de "Nueva cuenta" recién descartado. */
export const accountDraftSlot = createDiscardedDraftSlot<AccountDraft>();
