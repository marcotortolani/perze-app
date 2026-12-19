/**
 * Normaliza el monto tal como lo entrega Wallet (`$1.234,56`, `US$12.50`,
 * `12,5 €`, `R$ 1.000`) a un decimal `^[0-9]+(\.[0-9]+)?$`, sin floats
 * (el monto es dinero: se queda como string hasta la RPC). `null` si no hay
 * un monto positivo bien formado: no se "rescata" nada raro (signo menos,
 * paréntesis, notación científica, letras entre dígitos, agrupación
 * inconsistente).
 *
 * Solo se ignoran símbolos de moneda, letras (códigos) y espacios (incluido
 * NBSP) al principio o al final.
 *
 * Separadores: con '.' y ',' juntos, el último es el decimal (una sola vez) y
 * el otro agrupa miles. Un solo tipo repetido agrupa miles. Un solo tipo una
 * vez: seguido de exactamente 3 dígitos y con 1-3 dígitos no nulos delante es
 * de miles (`1.000`; `0.500` es decimal), si no es decimal. Los grupos de miles
 * son de 1-3 dígitos el primero y exactamente 3 los demás.
 */
export function normalizeWalletAmount(raw: string): string | null {
  const core = raw.replace(/^[\p{Sc}\p{L}\s]+/u, "").replace(/[\p{Sc}\p{L}\s]+$/u, "");
  if (!/^[0-9.,]+$/.test(core) || !/[0-9]/.test(core)) return null;
  if (/[.,]$/.test(core) || /[.,]{2}/.test(core)) return null;

  const isGrouped = (value: string, sep: string) => {
    const groups = value.split(sep);
    return groups.every((g, i) => (i === 0 ? /^[0-9]{1,3}$/.test(g) : /^[0-9]{3}$/.test(g)));
  };

  const lastDot = core.lastIndexOf(".");
  const lastComma = core.lastIndexOf(",");
  let intPart: string;
  let fracPart = "";

  if (lastDot === -1 && lastComma === -1) {
    intPart = core;
  } else if (lastDot !== -1 && lastComma !== -1) {
    const decimalSep = lastDot > lastComma ? "." : ",";
    const thousandsSep = decimalSep === "." ? "," : ".";
    const idx = core.lastIndexOf(decimalSep);
    const before = core.slice(0, idx);
    fracPart = core.slice(idx + 1);
    if (before.includes(decimalSep) || !isGrouped(before, thousandsSep)) return null;
    intPart = before.replaceAll(thousandsSep, "");
  } else {
    const sep = lastDot !== -1 ? "." : ",";
    const idx = core.lastIndexOf(sep);
    const occurrences = core.split(sep).length - 1;
    const before = core.slice(0, idx);
    const after = core.slice(idx + 1);
    if (occurrences > 1) {
      if (!isGrouped(core, sep)) return null;
      intPart = core.replaceAll(sep, "");
    } else if (after.length === 3 && /^[0-9]{1,3}$/.test(before) && /[1-9]/.test(before)) {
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
