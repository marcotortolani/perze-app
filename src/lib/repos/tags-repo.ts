import { getDb } from "../db/client";
import type { TagRow } from "../db/schema";
import { outbox } from "../offline/outbox";
import { newId } from "./ids";

export const tagsRepo = {
  async list(householdId: string): Promise<TagRow[]> {
    return getDb().tags.where("householdId").equals(householdId).toArray();
  },

  async create(householdId: string, name: string, color: string | null = null): Promise<TagRow> {
    const db = getDb();
    const row: TagRow = { id: newId(), householdId, name, color, clientRev: 1 };
    // C4 — enqueue en la misma transacción que la escritura (ver nota en accounts-repo.ts).
    await db.transaction("rw", db.tags, db.outbox, async () => {
      await db.tags.add(row);
      await outbox.enqueue({ table: "tags", op: "insert", entityId: row.id, payload: row, clientRev: row.clientRev });
    });
    return row;
  },

  async rename(id: string, name: string): Promise<void> {
    const db = getDb();
    // C10 — clientRev real, ver la nota en accounts-repo.ts.
    await db.transaction("rw", db.tags, db.outbox, async () => {
      const existing = await db.tags.get(id);
      if (!existing) return;
      const nextRev = existing.clientRev + 1;
      const updated: TagRow = { ...existing, name, clientRev: nextRev };
      await db.tags.put(updated);
      await outbox.enqueue({ table: "tags", op: "update", entityId: id, payload: updated, clientRev: nextRev });
    });
  },

  async remove(id: string): Promise<void> {
    const db = getDb();
    await db.transaction("rw", db.tags, db.invoices, db.outbox, async () => {
      const existing = await db.tags.get(id);
      await db.tags.delete(id);
      // C08 — en el servidor la FK `invoices.client_tag_id ON DELETE SET NULL` limpia el cliente. Acá se
      // replica en local SIN encolar ni tocar `clientRev`: no es una edición del usuario, y el pull
      // trae la fila ya limpia. La factura sigue emitida/cobrada y la UI muestra "Sin cliente".
      await db.invoices.filter((i) => i.clientTagId === id).modify({ clientTagId: null });
      // tags no tiene deleted_at (no lleva significado financiero): el
      // worker traduce este "delete" a un DELETE real contra Supabase.
      await outbox.enqueue({ table: "tags", op: "delete", entityId: id, payload: {}, clientRev: (existing?.clientRev ?? 0) + 1 });
    });
  },

  /**
   * #050 — Deshacer del `remove`: no hay `archived_at`, así que se vuelve a
   * insertar la fila tal cual (mismo id) con `clientRev` por encima del delete.
   */
  async restore(row: TagRow): Promise<void> {
    const db = getDb();
    const restored: TagRow = { ...row, clientRev: row.clientRev + 2 };
    await db.transaction("rw", db.tags, db.outbox, async () => {
      await db.tags.put(restored);
      await outbox.enqueue({ table: "tags", op: "insert", entityId: restored.id, payload: restored, clientRev: restored.clientRev });
    });
  },
};
