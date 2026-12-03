import { getDb } from "@/lib/db/client";

/**
 * Override manual local vigente desde antes de cualquier fecha de prueba.
 *
 * `fxRepo.setManualOverride` fecha el override HOY (igual que el `valid_from`
 * que escribe el servidor) y desde #018 un override solo rige desde su
 * `asOf` en adelante, nunca sobre una fecha anterior. Los tests que cargan
 * movimientos con fechas fijas del pasado siembran el override con esto.
 */
export async function seedManualOverride(householdId: string, base: string, quote: string, rate: bigint, asOf = "2026-01-01"): Promise<void> {
  await getDb().fxRates.put({
    base,
    quote,
    asOf,
    provider: "manual",
    quoteKind: "custom",
    rate,
    bid: null,
    ask: null,
    fetchedAt: `${asOf}T00:00:00.000Z`,
    householdId,
  });
}
