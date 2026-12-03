import { decimalsFor } from "@/lib/money/decimals";
import { type Money, roundHalfEven } from "@/lib/money/money";
import { parseAmountString, parseScalarFraction } from "@/lib/money/parse";

/**
 * Facturación — texto <-> valor para los keypads del formulario (#069). El texto que arma el `<Keypad>`
 * usa el separador decimal de Ajustes → Formato; se parsea siempre con "." (sin separador de miles) para
 * que un ajuste "punto" sobre una UI en español no lea "7.5" como miles.
 */

const PARSE_LOCALE = "en-US" as const;

/** Un tope generoso: el CHECK de la base es 0–10000 bps, el formulario valida el rango real. */
const MAX_PERCENT_DIGITS = 6;

/** Basis points → "7,5": el porcentaje sin el signo, con el separador pedido y sin ceros de más. */
export function bpsToPercentText(bps: number, separator: string): string {
  const whole = Math.trunc(bps / 100);
  const frac = bps % 100;
  if (frac === 0) return String(whole);
  return `${whole}${separator}${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

/**
 * "7,5" → 750 bps. `null` mientras el texto no sea un número. Más de dos decimales se redondean half-even
 * (un bps es 0,01 %). No valida el rango: eso lo decide quien lo usa (la tasa admite 0, el socio no).
 */
export function percentTextToBps(text: string, separator: string): number | null {
  if (text === "" || text === separator) return null;
  const { numerator, denominator } = parseScalarFraction(text.replace(separator, "."), PARSE_LOCALE);
  return Number(roundHalfEven(numerator * 100n, denominator));
}

/** Una tecla del `<Keypad>` sobre el texto de un porcentaje: dígitos, un solo separador y backspace. */
export function appendPercentKey(current: string, key: string, separator: string): string {
  if (key === "backspace") return current.slice(0, -1);
  if (key === separator) {
    if (current.includes(separator)) return current;
    return current === "" ? `0${separator}` : current + separator;
  }
  if (!/^\d$/.test(key)) return current;
  const next = current === "0" ? key : current + key;
  const [, frac = ""] = next.split(separator);
  if (frac.length > 2 || next.length > MAX_PERCENT_DIGITS) return current;
  return next;
}

/** Una tecla del `<Keypad>` sobre un monto: sin más decimales que los de la moneda. */
export function appendMoneyKey(current: string, key: string, separator: string, currency: string): string {
  if (key === "backspace") return current.slice(0, -1);
  const decimals = decimalsFor(currency);
  if (key === separator) {
    if (decimals === 0 || current.includes(separator)) return current;
    return current === "" ? `0${separator}` : current + separator;
  }
  if (!/^\d$/.test(key)) return current;
  const next = current === "0" ? key : current + key;
  const [whole = "", frac = ""] = next.split(separator);
  if (frac.length > decimals || whole.length > 15) return current;
  return next;
}

/** El texto del keypad como `Money` en minor units; `null` si todavía no hay un número. */
export function moneyTextToAmount(text: string, separator: string, currency: string): Money | null {
  if (text === "" || text === separator) return null;
  return parseAmountString(text.replace(separator, "."), currency, PARSE_LOCALE);
}

/** El inverso de `moneyTextToAmount`, para precargar el keypad con un monto existente (sin separador de miles). */
export function amountToMoneyText(amount: bigint, currency: string, separator: string): string {
  const decimals = decimalsFor(currency);
  const divisor = 10n ** BigInt(decimals);
  const whole = amount / divisor;
  const frac = amount % divisor;
  if (decimals === 0 || frac === 0n) return whole.toString();
  return `${whole}${separator}${frac.toString().padStart(decimals, "0").replace(/0+$/, "")}`;
}
