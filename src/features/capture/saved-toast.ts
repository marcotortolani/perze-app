import type { Money } from "@/lib/money";
import { formatAmount } from "@/lib/money/format";
import type { NumberLocale } from "@/lib/money/parse";
import type { CaptureKind } from "@/stores/capture-draft-store";

export type SavedToastKey =
  | "capture.savedSummary.expense"
  | "capture.savedSummary.expenseNoCategory"
  | "capture.savedSummary.income"
  | "capture.savedSummary.incomeNoCategory"
  | "capture.savedSummary.transfer"
  | "capture.savedSummary.transferNoAccount"
  | "capture.savedPendingFx"
  | "capture.savedOffline";

export interface BuildSavedToastParams {
  kind: CaptureKind;
  /** Lo que el usuario cargó: en la moneda del movimiento, no la base. */
  amount: Money;
  numberLocale: NumberLocale;
  /** Nombre ya traducido de la categoría elegida; `null` si no hay. */
  categoryName?: string | null;
  /** Nombre de la cuenta destino (solo transferencias). */
  counterAccountName?: string | null;
  pendingFx: boolean;
  offline: boolean;
  t: (key: SavedToastKey, values?: Record<string, string>) => string;
}

export interface SavedToastText {
  title: string;
  description?: string | undefined;
}

/**
 * Texto del toast de guardado: el resumen (monto + categoría o cuenta
 * destino) va de título para que un tap equivocado en el chip se note al
 * instante; lo pendiente (C11a) va de descripción y no se pierde.
 * `pendingFx` gana sobre `offline`: es el problema que el usuario puede
 * resolver, igual que antes de este resumen.
 */
export function buildSavedToast({ kind, amount, numberLocale, categoryName, counterAccountName, pendingFx, offline, t }: BuildSavedToastParams): SavedToastText {
  const formatted = formatAmount(amount, { locale: numberLocale, showSign: false });

  let title: string;
  if (kind === "transfer") {
    title = counterAccountName ? t("capture.savedSummary.transfer", { amount: formatted, account: counterAccountName }) : t("capture.savedSummary.transferNoAccount", { amount: formatted });
  } else {
    const base = kind === "income" ? "income" : "expense";
    title = categoryName
      ? t(`capture.savedSummary.${base}`, { amount: formatted, category: categoryName })
      : t(`capture.savedSummary.${base}NoCategory`, { amount: formatted });
  }

  const description = pendingFx ? t("capture.savedPendingFx") : offline ? t("capture.savedOffline") : undefined;
  return { title, description };
}
