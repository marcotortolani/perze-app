import type { Scope } from "@/stores/scope-store";

/**
 * El switch Personal/Compartido/Todo del header (`docs/02-design-system.md`
 * § 8) filtra por `accounts.visibility`, la misma columna que ya rige RLS:
 * `private` es "solo yo la veo" — coincide exactamente con "Personal", no
 * hace falta comparar `ownerId` porque RLS nunca deja llegar la cuenta
 * privada de otro miembro. `household`/`custom` son las dos formas de
 * "algo del hogar ve esto", así que las dos caen en "Compartido". `all` no
 * filtra — es la unión, el comportamiento de siempre antes de este switch.
 */
export function accountMatchesScope(visibility: "private" | "household" | "custom", scope: Scope): boolean {
  if (scope === "all") return true;
  if (scope === "personal") return visibility === "private";
  return visibility !== "private";
}

/**
 * #121 — ¿el switch discrimina algo? En un hogar donde todo es compartido
 * ("Personal" = `private`, ver arriba) los tres segmentos muestran lo mismo:
 * el control solo ocupa espacio. Los movimientos se filtran por la
 * visibilidad de su cuenta (`useScopedTransactions`), así que alcanza con
 * mirar las cuentas. Solo `private` discrimina: `custom` cae en "Compartido"
 * igual que `household` (ver `accountMatchesScope`), así que con cuentas
 * `household` + `custom` y ninguna privada "Personal" queda vacío y
 * "Compartido" = "Todo". `undefined` = todavía cargando → no discrimina (oculto).
 */
export function scopeSwitchDiscriminates(memberCount: number, accountVisibilities: readonly ("private" | "household" | "custom")[] | undefined): boolean {
  if (memberCount < 2 || accountVisibilities === undefined) return false;
  return accountVisibilities.some((v) => v === "private");
}

/**
 * #121 — scope a guardar cuando el switch queda oculto: un `personal` /
 * `household` persistido seguiría filtrando sin que el usuario vea el
 * control para cambiarlo. `null` = no hay que tocar nada (incluye "aún
 * cargando": `settled` en `false`, para no pisar el scope por un dato
 * parcial).
 */
export function scopeToResetWhenHidden(scope: Scope, settled: boolean, discriminates: boolean): Scope | null {
  if (!settled || discriminates || scope === "all") return null;
  return "all";
}
