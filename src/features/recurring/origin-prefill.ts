import { amountToExpression } from "@/features/capture/AmountStep";
import type { Locale } from "@/i18n/formatting";

/**
 * Monto que precarga "Hacer recurrente" desde un movimiento (G3).
 *
 * `amount` está en unidades mínimas de la moneda de la cuenta, y el keypad
 * espera unidades mayores: antes se pasaba `String(Number(amount))`, así que
 * un gasto de $ 1.500,00 (`150000n`) se precargaba como 150000 (×100, y
 * ×10^8 en BTC) y la regla generaba movimientos por ese monto. Va siempre en
 * positivo: el signo lo pone el `kind` de la regla.
 */
export function recurringExpressionFromOrigin(amount: bigint, currencyCode: string, locale: Locale): string {
  return amountToExpression(amount < 0n ? -amount : amount, currencyCode, locale);
}
