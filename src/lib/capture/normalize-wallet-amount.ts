/**
 * Normaliza el monto tal como lo entrega Wallet (`$1.234,56`, `US$12.50`,
 * `12,5 €`, `R$ 1.000`) a un decimal `^[0-9]+(\.[0-9]+)?$`, sin floats
 * (el monto es dinero: se queda como string hasta la RPC). `null` si no hay
 * un monto positivo.
 *
 * Separadores ambiguos: con '.' y ',' juntos, el último es el decimal; con un
 * solo tipo repetido, es de miles; con un solo tipo una vez, seguido de
 * exactamente 3 dígitos es de miles (salvo parte entera "0": `0.500` es
 * decimal), si no es decimal.
 */
export function normalizeWalletAmount(raw: string): string | null {
  // Símbolos, letras y espacios (incluido NBSP) no aportan nada.
  const cleaned = raw.replace(/[^0-9.,-]/g, "");
  if (!/[0-9]/.test(cleaned)) return null;
  // Un signo menos delante de los dígitos es un monto negativo.
  if (/-/.test(cleaned)) return null;

  const lastDot = cleaned.lastIndexOf(".");
  const lastComma = cleaned.lastIndexOf(",");
  let intPart: string;
  let fracPart = "";

  if (lastDot !== -1 && lastComma !== -1) {
    const idx = Math.max(lastDot, lastComma);
    intPart = cleaned.slice(0, idx).replace(/[.,]/g, "");
    fracPart = cleaned.slice(idx + 1);
  } else if (lastDot === -1 && lastComma === -1) {
    intPart = cleaned;
  } else {
    const sep = lastDot !== -1 ? "." : ",";
    const idx = lastDot !== -1 ? lastDot : lastComma;
    const occurrences = cleaned.split(sep).length - 1;
    const after = cleaned.slice(idx + 1);
    const before = cleaned.slice(0, idx);
    if (occurrences > 1) {
      intPart = cleaned.replaceAll(sep, "");
    } else if (after.length === 3 && before.replace(/^0+$/, "") !== "") {
      intPart = before + after;
    } else {
      intPart = before;
      fracPart = after;
    }
  }

  if (!/^[0-9]*$/.test(intPart) || !/^[0-9]*$/.test(fracPart)) return null;
  if (!/[1-9]/.test(intPart + fracPart)) return null;
  const whole = intPart === "" ? "0" : intPart;
  return fracPart === "" ? whole : `${whole}.${fracPart}`;
}
