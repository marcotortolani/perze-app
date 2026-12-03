import { dayBefore } from "@/lib/dates/day-before";
import type { AccountRow, FxCardOverrideRow } from "@/lib/db/schema";
import { pickOverride, type PickedOverride } from "@/lib/fx/override-pick";
import { invertRate, RATE_SCALE, type ScaledRate } from "@/lib/fx/rate";
import type { CaptureDraft, CaptureKind } from "@/stores/capture-draft-store";

/**
 * #018 — lógica pura de la tasa de tarjeta del día (`fx_overrides.scope =
 * 'credit_card'`): elegir cuál rige, qué guardar al cerrar una captura y
 * cuándo un override sigue en uso. Sin I/O: el repo (`fxRepo`) y
 * `CaptureFlow` la llaman.
 */

/**
 * Alcance con el que hay que pedir la tasa de la conversión de captura: la
 * tasa de tarjeta del día solo para una cuenta tarjeta, y mientras el
 * usuario no haya pedido "Usar la habitual" para este movimiento. Un solo
 * lugar para la regla: captura, selector de moneda, edición y recurrentes.
 */
export function captureScopeFor(
  account: Pick<AccountRow, "kind"> | undefined,
  draft: Pick<CaptureDraft, "captureRateScope">,
): "credit_card" | undefined {
  return account?.kind === "credit_card" && draft.captureRateScope === "card" ? "credit_card" : undefined;
}

/**
 * ¿Mostrar "Tasa de tarjeta de este día · Usar la habitual"? Solo en una
 * conversión de captura cuya tasa resuelta ES la de tarjeta, y mientras el
 * usuario no haya escrito otra a mano. Al editar un movimiento el borrador
 * ya trae su tasa precargada: si coincide con la de tarjeta, también se muestra.
 */
export function shouldShowCardRateNotice(input: {
  capturedCrossCurrency: boolean;
  overrideScope: "all" | "credit_card" | undefined;
  suggestedRate: ScaledRate | null | undefined;
  captureFxRateOverride: ScaledRate | null;
}): boolean {
  const { capturedCrossCurrency, overrideScope, suggestedRate, captureFxRateOverride } = input;
  if (!capturedCrossCurrency || overrideScope !== "credit_card") return false;
  return captureFxRateOverride === null || captureFxRateOverride === suggestedRate;
}

/** Override de tarjeta vigente para `from → to` en `day`, mismo desempate que SQL (`pickOverride`). Las filas ya vienen del hogar. */
export function pickCardOverride(
  rows: readonly FxCardOverrideRow[],
  from: string,
  to: string,
  day: string,
): PickedOverride | null {
  return pickOverride(
    rows.map((r) => ({
      id: r.id,
      base: r.base,
      quote: r.quote,
      rate: r.rate,
      validFrom: r.day,
      // Un día: vigente = `valid_to = valid_from`; anulado = nunca vigente.
      validTo: r.voided ? dayBefore(r.day) : r.day,
      scope: "credit_card" as const,
      createdAt: r.createdAt,
    })),
    { from, to, day, scope: "credit_card" },
  );
}

/**
 * Dirección canónica al escribir: aquella en la que la tasa es >= 1 (la
 * misma en que `AmountStep` la muestra y el usuario la edita). Con >= 1 se
 * guarda exacta; con < 1 se guarda `invertRate` en la dirección opuesta y
 * la relectura puede diferir en 1e-12.
 */
export function canonicalCardOverride(
  typedCurrency: string,
  accountCurrency: string,
  rate: ScaledRate,
): { base: string; quote: string; rate: ScaledRate } {
  if (rate >= RATE_SCALE) return { base: typedCurrency, quote: accountCurrency, rate };
  return { base: accountCurrency, quote: typedCurrency, rate: invertRate(rate) };
}

export interface CardOverrideFromSaveInput {
  draftKind: CaptureKind;
  accountKind: string;
  typedCurrency: string;
  accountCurrency: string;
  captureFxRateOverride: ScaledRate | null;
  /** Rate que habría resuelto la cadena (con el alcance del borrador) sin el ajuste manual. */
  resolvedRate: ScaledRate | null;
  /** `YYYY-MM-DD` del movimiento. */
  day: string;
}

/** Qué override de tarjeta escribir al guardar, o `null` si no corresponde. */
export function cardOverrideFromSave(
  input: CardOverrideFromSaveInput,
): { base: string; quote: string; rate: ScaledRate; day: string } | null {
  const { draftKind, accountKind, typedCurrency, accountCurrency, captureFxRateOverride, resolvedRate, day } = input;
  if (accountKind !== "credit_card") return null;
  if (draftKind !== "expense" && draftKind !== "income") return null;
  if (typedCurrency === accountCurrency) return null;
  if (captureFxRateOverride === null || captureFxRateOverride <= 0n) return null;
  if (resolvedRate !== null && captureFxRateOverride === resolvedRate) return null;
  return { ...canonicalCardOverride(typedCurrency, accountCurrency, captureFxRateOverride), day };
}

export interface CardOverrideUsage {
  id: string;
  deletedAt: string | null;
  /** `YYYY-MM-DD` del movimiento. */
  day: string;
  accountKind: string;
  originalCurrency: string | null;
  accountCurrency: string;
  originalRate: ScaledRate | null;
}

/**
 * ¿Otro movimiento vivo usa este override? (deshacer un guardado no debe
 * anular una tasa que otro movimiento del mismo día ya congeló). Mismo
 * día, cuenta tarjeta, mismo par no ordenado y `originalRate` igual al del
 * override en esa dirección o a su inversa.
 */
export function isCardOverrideInUse(
  override: { base: string; quote: string; day: string; rate: ScaledRate },
  transactions: readonly CardOverrideUsage[],
  excludeTxId: string,
): boolean {
  const inverse = invertRate(override.rate);
  return transactions.some((t) => {
    if (t.id === excludeTxId || t.deletedAt !== null) return false;
    if (t.day !== override.day || t.accountKind !== "credit_card") return false;
    if (t.originalCurrency === null || t.originalRate === null) return false;
    if (t.originalCurrency === override.base && t.accountCurrency === override.quote) return t.originalRate === override.rate;
    if (t.originalCurrency === override.quote && t.accountCurrency === override.base) return t.originalRate === inverse;
    return false;
  });
}
