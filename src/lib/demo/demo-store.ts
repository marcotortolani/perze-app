import { getDb } from "@/lib/db/client";

/**
 * Almacén mínimo del demo sobre `meta` (clave `demo:<tabla>`), para lo que
 * en producción vive en Supabase y el demo tiene que poder guardar en local
 * sin tocar el esquema de Dexie. `clearHousehold` y `exitDemoMode` los borran.
 */
export const DEMO_STORE_PREFIX = "demo:";

export async function readDemoTable<T>(name: string): Promise<T[]> {
  const row = await getDb().meta.get(`${DEMO_STORE_PREFIX}${name}`);
  return Array.isArray(row?.value) ? (row.value as T[]) : [];
}

export async function mutateDemoTable<T>(name: string, fn: (rows: T[]) => T[]): Promise<T[]> {
  const db = getDb();
  const key = `${DEMO_STORE_PREFIX}${name}`;
  return db.transaction("rw", db.meta, async () => {
    const row = await db.meta.get(key);
    const current = Array.isArray(row?.value) ? (row.value as T[]) : [];
    const next = fn(current);
    await db.meta.put({ key, value: next });
    return next;
  });
}
