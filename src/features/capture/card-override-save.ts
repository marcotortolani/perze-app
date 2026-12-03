import type { AccountRow } from "@/lib/db/schema";
import { fxRepo } from "@/lib/repos/fx-repo";
import type { CaptureDraft } from "@/stores/capture-draft-store";
import { cardOverrideFromSave } from "./card-rate-override";
import { resolveAmountCurrency } from "./save-transaction";

/**
 * #018 — después de guardar una captura con tarjeta, deja la tasa ajustada
 * como override del hogar para ese día (`fx_overrides.scope = 'credit_card'`).
 * Devuelve el `id` del override (para que "Deshacer" lo anule) o `null` si no
 * correspondía escribir nada. Nunca lanza: el movimiento ya está guardado y
 * una falla acá no puede presentarse como "no se pudo guardar".
 */
export async function recordCardOverrideAfterSave(params: {
  draft: CaptureDraft;
  account: AccountRow;
  householdId: string;
  userId: string;
  resolvedCaptureRate: bigint | null;
}): Promise<string | null> {
  const { draft, account, householdId, userId, resolvedCaptureRate } = params;
  const override = cardOverrideFromSave({
    draftKind: draft.kind,
    accountKind: account.kind,
    typedCurrency: resolveAmountCurrency(draft, account, undefined),
    accountCurrency: account.currencyCode,
    captureFxRateOverride: draft.captureFxRateOverride,
    resolvedRate: resolvedCaptureRate,
    day: draft.occurredAt.slice(0, 10),
  });
  if (!override) return null;
  try {
    return await fxRepo.setCardDayOverride({ householdId, ...override, createdBy: userId });
  } catch (error) {
    if (typeof console !== "undefined") console.warn("[fx] no se pudo guardar la tasa de tarjeta del día:", error);
    return null;
  }
}

/** "Deshacer" el guardado: anula el override que creó (salvo que otro movimiento lo use). Nunca lanza. */
export async function undoCardOverrideAfterSave(householdId: string, overrideId: string | null, txId: string): Promise<void> {
  if (!overrideId) return;
  try {
    await fxRepo.undoCardDayOverride(householdId, overrideId, txId);
  } catch (error) {
    if (typeof console !== "undefined") console.warn("[fx] no se pudo anular la tasa de tarjeta del día:", error);
  }
}
