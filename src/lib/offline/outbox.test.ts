import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import { DEAD_LETTER_THRESHOLD, nextAttemptAtFor, outbox, SYNCING_STALE_AFTER_MS } from "./outbox";

/** Simula que ya pasó la ventana de backoff, sin fake timers (cuelgan las transacciones reales de fake-indexeddb). */
async function expireBackoff(id: number): Promise<void> {
  await getDb().outbox.update(id, { nextAttemptAt: new Date(Date.now() - 1_000).toISOString() });
}

describe("outbox", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-outbox-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
  });

  it("encola y cuenta pendientes", async () => {
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: {}, clientRev: 1 });
    await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-2", payload: {}, clientRev: 1 });

    expect(await outbox.count()).toBe(2);
  });

  it("markSynced la saca de la cola", async () => {
    const id = await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-1", payload: {}, clientRev: 1 });
    await outbox.markSynced(id);
    expect(await outbox.count()).toBe(0);
  });

  it("markFailed suma intentos y guarda el error, sigue contando como pendiente", async () => {
    const id = await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-1", payload: {}, clientRev: 1 });
    await outbox.markFailed(id, "network error");
    await expireBackoff(id);
    await outbox.markFailed(id, "network error otra vez");
    await expireBackoff(id);

    const [entry] = await outbox.listPending();
    expect(entry?.attempts).toBe(2);
    expect(entry?.lastError).toBe("network error otra vez");
    expect(await outbox.count()).toBe(1);
  });

  it("C3 — una entrada 'syncing' interrumpida no queda huérfana: listPending la ignora hasta recoverInterrupted", async () => {
    const id = await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-1", payload: {}, clientRev: 1 });
    await outbox.markSyncing(id);

    // Simula el cierre de la pestaña entre markSyncing y markSynced/markFailed.
    expect(await outbox.listPending()).toHaveLength(0);
    expect(await outbox.count()).toBe(0);

    // TEC-07 — solo se recupera si es vieja: se envejece la toma.
    await getDb().outbox.update(id, { syncingSince: new Date(Date.now() - SYNCING_STALE_AFTER_MS - 1_000).toISOString() });
    await outbox.recoverInterrupted();

    expect(await outbox.listPending()).toHaveLength(1);
    expect(await outbox.count()).toBe(1);
  });

  it("TEC-07 — recoverInterrupted no toca una syncing reciente, sí una vieja o sin syncingSince", async () => {
    const recent = await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-recent", payload: {}, clientRev: 1 });
    const old = await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-old", payload: {}, clientRev: 1 });
    const legacy = await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-legacy", payload: {}, clientRev: 1 });
    for (const id of [recent, old, legacy]) await outbox.markSyncing(id);
    expect((await getDb().outbox.get(recent))?.syncingSince).toBeTruthy();
    await getDb().outbox.update(old, { syncingSince: new Date(Date.now() - SYNCING_STALE_AFTER_MS - 1_000).toISOString() });
    await getDb().outbox.update(legacy, { syncingSince: undefined });

    expect(await outbox.recoverInterrupted()).toBe(2);

    expect((await getDb().outbox.get(recent))?.status).toBe("syncing");
    const recovered = await getDb().outbox.get(old);
    expect(recovered?.status).toBe("pending");
    expect(recovered?.syncingSince).toBeUndefined();
    expect((await getDb().outbox.get(legacy))?.status).toBe("pending");
  });

  it("TEC-07 — markFailed y markConflict limpian syncingSince", async () => {
    const a = await outbox.enqueue({ table: "accounts", op: "update", entityId: "a", payload: {}, clientRev: 1 });
    const b = await outbox.enqueue({ table: "accounts", op: "update", entityId: "b", payload: {}, clientRev: 1 });
    await outbox.markSyncing(a);
    await outbox.markSyncing(b);
    await outbox.markFailed(a, "boom");
    await outbox.markConflict(b);
    expect((await getDb().outbox.get(a))?.syncingSince).toBeUndefined();
    expect((await getDb().outbox.get(b))?.syncingSince).toBeUndefined();
  });

  it("TEC-02 — markSyncing es compare-and-set: devuelve la entrada vigente solo si está pending/failed", async () => {
    const id = await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-cas", payload: { a: 1 }, clientRev: 1 });

    const taken = await outbox.markSyncing(id);
    expect(taken?.status).toBe("syncing");
    expect(taken?.payload).toEqual({ a: 1 });
    // ya tomada: un segundo intento no la vuelve a tomar
    expect(await outbox.markSyncing(id)).toBeNull();

    await outbox.discard(id);
    expect(await outbox.markSyncing(id)).toBeNull();
    // y no resucita la fila borrada
    expect(await outbox.listAll()).toHaveLength(0);
  });

  it("TEC-02 — markSyncing rechaza estados terminales (conflict/dead)", async () => {
    const id = await outbox.enqueue({ table: "transactions", op: "insert", entityId: "tx-term", payload: {}, clientRev: 1 });
    await outbox.markConflict(id);
    expect(await outbox.markSyncing(id)).toBeNull();
    expect((await outbox.listAll())[0]?.status).toBe("conflict");
  });

  // C8 — el orden de llegada (PK autoincremental) se respeta aunque el
  // índice de `status` intercale distinto: una entrada vieja "failed" no
  // queda detrás de una nueva "pending".
  it("listPending respeta el orden de llegada (FIFO), no el de status", async () => {
    const first = await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-1", payload: {}, clientRev: 1 });
    await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-2", payload: {}, clientRev: 1 });
    const third = await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-3", payload: {}, clientRev: 1 });

    // La primera falla (pasa a "failed") pero sigue siendo la más vieja.
    await outbox.markFailed(first, "network error");
    await expireBackoff(first);

    const pending = await outbox.listPending();
    expect(pending.map((e) => e.id)).toEqual([first, expect.any(Number), third]);
  });

  // C9 — backoff exponencial: una entrada recién fallida no vuelve a
  // levantarse hasta que pasa su ventana de espera.
  it("markFailed aplica backoff — la entrada no vuelve hasta que pasa el tiempo de espera", async () => {
    const id = await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-1", payload: {}, clientRev: 1 });
    await outbox.markFailed(id, "network error");

    expect(await outbox.listPending()).toHaveLength(0);

    await expireBackoff(id);
    const pending = await outbox.listPending();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.attempts).toBe(1);
    expect(pending[0]?.lastError).toBe("network error");
  });

  it("nextAttemptAtFor crece exponencialmente con techo, y siempre queda en el futuro", () => {
    const before = Date.now();
    const first = new Date(nextAttemptAtFor(1)).getTime();
    const fourth = new Date(nextAttemptAtFor(4)).getTime();
    const capped = new Date(nextAttemptAtFor(20)).getTime();

    expect(first).toBeGreaterThan(before);
    expect(fourth).toBeGreaterThan(first);
    // El techo de 5 min con jitter de hasta +20% nunca supera 6 min de acá.
    expect(capped - Date.now()).toBeLessThanOrEqual(6 * 60_000);
  });

  // C32 — pasado el techo de reintentos automáticos, la entrada pasa a
  // "dead" y deja de levantarse sola.
  it("markFailed repetido pasa a dead-letter y deja de reintentarse solo", async () => {
    const id = await outbox.enqueue({ table: "accounts", op: "update", entityId: "acc-1", payload: {}, clientRev: 1 });

    for (let i = 0; i < DEAD_LETTER_THRESHOLD; i++) {
      await outbox.markFailed(id, `error ${i}`);
      await expireBackoff(id);
    }

    expect(await outbox.listPending()).toHaveLength(0);
    const [entry] = await outbox.listAll();
    expect(entry?.status).toBe("dead");
    expect(entry?.attempts).toBe(DEAD_LETTER_THRESHOLD);

    // Reintento manual: vuelve a levantarse de inmediato.
    await outbox.retry(id);
    const pending = await outbox.listPending();
    expect(pending).toHaveLength(1);
    expect(pending[0]?.status).toBe("pending");
  });

  describe("TEC-06 — orden por entidad", () => {
    const enq = (table: string, entityId: string, clientRev = 1) =>
      outbox.enqueue({ table, op: "update", entityId, payload: { id: entityId }, clientRev });

    it("una edición nueva no se devuelve mientras la anterior de la misma entidad está en backoff", async () => {
      const first = await enq("accounts", "acc-1");
      await outbox.markFailed(first, "network error"); // backoff en el futuro
      await enq("accounts", "acc-1", 2);

      expect(await outbox.listPending()).toEqual([]);
    });

    it("tampoco se devuelve si la anterior está pending o syncing", async () => {
      const first = await enq("accounts", "acc-1");
      await enq("accounts", "acc-1", 2);
      expect((await outbox.listPending()).map((e) => e.id)).toEqual([first]);

      await getDb().outbox.update(first, { status: "syncing" });
      expect(await outbox.listPending()).toEqual([]);
    });

    it("cuando vence el backoff sale primero la vieja y la nueva espera su turno", async () => {
      const first = await enq("accounts", "acc-1");
      await outbox.markFailed(first, "network error");
      await enq("accounts", "acc-1", 2);
      await expireBackoff(first);

      expect((await outbox.listPending()).map((e) => e.id)).toEqual([first]);
    });

    it("entidades distintas (o misma entidad en otra tabla) no se bloquean entre sí", async () => {
      const a = await enq("accounts", "x");
      await outbox.markFailed(a, "network error");
      const b = await enq("accounts", "y");
      const c = await enq("budgets", "x");

      expect((await outbox.listPending()).map((e) => e.id)).toEqual([b, c]);
    });

    it("dead y conflict no bloquean a las posteriores de la misma entidad", async () => {
      const dead = await enq("accounts", "acc-1");
      await getDb().outbox.update(dead, { status: "dead" });
      const afterDead = await enq("accounts", "acc-1", 2);
      const conflict = await enq("accounts", "acc-2");
      await outbox.markConflict(conflict);
      const afterConflict = await enq("accounts", "acc-2", 2);

      expect((await outbox.listPending()).map((e) => e.id)).toEqual([afterDead, afterConflict]);
    });
  });
});
