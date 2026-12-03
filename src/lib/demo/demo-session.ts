import { getActiveDbName, getDb } from "@/lib/db/client";
import { DEMO_USER_ID } from "@/lib/demo-user";
import { DEMO_COOKIE_NAME } from "./demo-cookie";

/**
 * #052 — dos señales de "estoy en demo", con consecuencias distintas.
 *
 * - **Débil** (`hasDemoCookieWithoutSession`): cookie `perze-demo=1` y sin
 *   cookie de sesión. Sincrónica y sin red. NO decide nada permanente: una
 *   instalación real puede tener una cookie de demo vieja y haber perdido la
 *   cookie de sesión (ITP de Safari, carrera entre pestañas).
 * - **Fuerte** (`isLocalDemoData`): la débil + base `"perze"` + todos sus
 *   households son de demo (`createdBy === DEMO_USER_ID`). Es la única que
 *   corta la red, saltea el outbox o borra algo (C01/C02). Un usuario real
 *   nunca la cumple porque su household no es de demo.
 *
 * La marca de "base de demo" se deriva de los datos (mismo criterio que
 * `DbOwnerSync`) y se cachea en memoria: `outbox.enqueue` corre dentro de
 * transacciones Dexie de tablas acotadas y no puede leer `households`.
 * Mientras no se calculó vale `false`: la app se comporta como siempre.
 */
const LEGACY_DB_NAME = "perze";
const demoDbFlag = new Map<string, boolean>();

/**
 * Cualquier cookie de sesión de supabase-js (`sb-<ref>-auth-token`, entera o en
 * chunks `.0`, `.1`…) cuenta como "hay sesión", aunque no se pueda parsear: ante
 * la duda se asume usuario real. No depende de `@/env` a propósito, para que
 * `outbox` y compañía no arrastren la validación de entorno a cada import.
 */
const SESSION_COOKIE_NAME = /^sb-.+-auth-token(\.\d+)?$/;

export function hasDemoCookieWithoutSession(): boolean {
  if (typeof document === "undefined") return false;
  const names = document.cookie.split("; ").map((c) => c.split("=")[0] ?? "");
  const hasDemoCookie = document.cookie.split("; ").some((c) => c === `${DEMO_COOKIE_NAME}=1`);
  return hasDemoCookie && !names.some((n) => SESSION_COOKIE_NAME.test(n));
}

export function isLocalDemoData(): boolean {
  if (!hasDemoCookieWithoutSession()) return false;
  const dbName = getActiveDbName();
  return dbName === LEGACY_DB_NAME && demoDbFlag.get(dbName) === true;
}

/** `true` si la marca de la base activa ya se calculó (y por lo tanto es confiable en ambos sentidos). */
export function isDemoDbFlagKnown(): boolean {
  return demoDbFlag.has(getActiveDbName());
}

/** Recalcula la marca de la base activa leyendo sus households. Nunca tira. */
export async function refreshDemoDbFlag(): Promise<void> {
  const dbName = getActiveDbName();
  try {
    const households = await getDb().households.toArray();
    // La base pudo cambiar mientras se leía: no guardar un veredicto ajeno.
    if (getActiveDbName() !== dbName) return;
    demoDbFlag.set(dbName, households.length > 0 && households.every((h) => h.createdBy === DEMO_USER_ID));
  } catch {
    demoDbFlag.delete(dbName);
  }
}

/**
 * Para quien decide si hablar con el servidor (guardia, pull, hydrate): con
 * cookie de demo sin sesión y la marca sin calcular, la calcula antes de
 * evaluar `isLocalDemoData()`. Con login real no hace nada.
 */
export async function ensureDemoDbFlag(): Promise<void> {
  if (hasDemoCookieWithoutSession() && !isDemoDbFlagKnown()) await refreshDemoDbFlag();
}

export function invalidateDemoDbFlag(): void {
  demoDbFlag.clear();
}

/**
 * Un demo viejo dejó entradas en el outbox y marcas `fxOverridePush:` /
 * `fxPrefPush:` que nunca van a subir (REC-08). Se limpian solo si, ADENTRO
 * de la misma transacción, la base sigue siendo la `"perze"` con todos los
 * households de demo: ante la mínima duda no se borra nada.
 */
export async function clearDemoOutboxLeftovers(): Promise<void> {
  if (getActiveDbName() !== LEGACY_DB_NAME) return;
  const db = getDb();
  await db.transaction("rw", db.households, db.outbox, db.meta, async () => {
    const households = await db.households.toArray();
    if (households.length === 0 || !households.every((h) => h.createdBy === DEMO_USER_ID)) return;
    await db.outbox.clear();
    const keys = await db.meta
      .filter((m) => m.key.startsWith("fxOverridePush:") || m.key.startsWith("fxPrefPush:"))
      .primaryKeys();
    await db.meta.bulkDelete(keys);
  });
}
