import { LiabilityAccountOwnershipError, assertLiabilityRowSameHousehold } from "@/features/invoices/liability-accounts";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutboxEntryRow } from "../db/schema";
import { getDb } from "../db/client";
import { newId, nowIso } from "../repos/ids";
import { transactionsRepo } from "../repos/transactions-repo";
import { outbox } from "./outbox";
import { withSyncLock } from "./sync-mutex";
import { SYNC_TABLES } from "./sync-config";
import { detectRevisionConflict } from "./conflict-detection";

export interface DrainResult {
  synced: number;
  failed: number;
  conflicts: number;
}

/** Señal interna — nunca cruza el límite de `syncOne`, `drainOutbox` la atrapa aparte de un error real. */
class SyncConflictError extends Error {
  constructor(public readonly serverRow: Record<string, unknown>) {
    super("sync conflict");
  }
}

/**
 * #061 — el servidor rechazó la entrada por un motivo que reintentar no arregla (RLS sobre una fila
 * que existe, FK a una cuenta que no está): pasa a `dead` en el primer intento, con el paso y el código.
 */
class TerminalSyncError extends Error {}

/** #061 — el padre (la cuenta) todavía sube desde este mismo outbox: espera sin gastar intentos. */
class WaitingForParentError extends Error {}

/** `code` de un `PostgrestError` (objeto plano, no `Error`), si lo trae. */
function errorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error && typeof (error as { code: unknown }).code === "string") {
    return (error as { code: string }).code;
  }
  return null;
}

/**
 * `error instanceof Error` daba falso para lo que de verdad se tira acá:
 * un `PostgrestError` de Supabase (`{ message, code, details, hint }`) es
 * un objeto plano, no una subclase de `Error` — caía siempre a
 * `String(error)`, que para un objeto da literalmente "[object Object]"
 * en vez del mensaje real, y eso es lo que terminaba guardado en
 * `lastError` y mostrado en Ajustes → Estado de sincronización.
 */
function errorMessage(error: unknown): string {
  const message = rawErrorMessage(error);
  // #061: el código de Postgres va delante para que Sync muestre la causa real (23505, 42501…).
  const code = errorCode(error);
  return code && !message.includes(code) ? `[${code}] ${message}` : message;
}

function rawErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof (error as { message: unknown }).message === "string") {
    return (error as { message: string }).message;
  }
  return String(error);
}

/**
 * Drena el outbox contra Supabase — BASE-05. No puede empujar nada
 * hasta que exista una sesión autenticada real (C7): toda policy de
 * INSERT/UPDATE exige `created_by = auth.uid()` y membresía del household,
 * así que sin login esto falla en la primera fila con un 401/403 de RLS
 * (comportamiento esperado, no un bug de este módulo).
 *
 * Falla-uno-sigue-los-demás: un error en una entrada no bloquea el resto
 * de la cola (`markFailed` incrementa `attempts` y queda para el próximo
 * intento, nunca se pierde).
 */
export function drainOutbox(supabase: SupabaseClient): Promise<DrainResult> {
  // Mismo lock que `pullFromRemote` (`sync-mutex.ts`): un push que corre en
  // el medio de un pull ajeno puede insertar una fila y borrar su entrada
  // de outbox mientras el pull todavía compara contra una foto del servidor
  // anterior al insert — y esa combinación termina podando la fila local.
  return withSyncLock(() => doDrainOutbox(supabase));
}

/** Tope de re-listados por corrida del drain (TEC-06). */
const MAX_DRAIN_PASSES = 10;

async function doDrainOutbox(supabase: SupabaseClient): Promise<DrainResult> {
  await outbox.recoverInterrupted();
  let synced = 0;
  let failedCount = 0;
  let conflictCount = 0;

  // TEC-06: `listPending` devuelve UNA entrada por entidad (la más vieja sin
  // sincronizar). Para que tres ediciones offline de la misma fila no tarden
  // tres ticks del sync loop, se re-lista mientras la pasada anterior haya
  // sincronizado algo — cada éxito puede liberar la siguiente de su entidad.
  // `attempted` evita reintentar en la misma corrida lo que ya se intentó, y
  // el tope acota el peor caso.
  const attempted = new Set<number>();
  for (let pass = 0; pass < MAX_DRAIN_PASSES; pass++) {
    const pending = (await outbox.listPending()).filter((e) => !attempted.has(e.id!));
    if (pending.length === 0) break;
    const syncedBefore = synced;

    for (const snapshotEntry of pending) {
      attempted.add(snapshotEntry.id!);
      const config = SYNC_TABLES[snapshotEntry.table];
      if (!config) {
        // Tabla sin mapeo todavía (ej. household_members) — no es un error
        // de esta entrada puntual, es que BASE-05 no la cubre aún. Se deja
        // en la cola tal cual, sin marcar como fallida (evita spam de
        // reintentos sobre algo que nunca va a poder resolver solo).
        continue;
      }

      // `pending` es una foto: el usuario pudo descartar la entrada después de
      // `listPending()`. El compare-and-set la saltea si ya no está disponible
      // y devuelve la versión vigente, que es la que se empuja (no la foto).
      const entry = await outbox.markSyncing(snapshotEntry.id!);
      if (!entry) continue;

      try {
        await syncOne(supabase, entry, config);
        await outbox.markSynced(entry.id!);
        synced++;
      } catch (error) {
        if (error instanceof SyncConflictError) {
          await recordConflict(entry, error.serverRow);
          await outbox.markConflict(entry.id!);
          conflictCount++;
          continue;
        }
        if (error instanceof WaitingForParentError) {
          await outbox.markWaiting(entry.id!, errorMessage(error));
        } else if (error instanceof LiabilityAccountOwnershipError || error instanceof TerminalSyncError) {
          // M2 / #061 — terminal: reintentar no cambia de quién es esa fila ni crea la cuenta que falta. Queda `dead` con el motivo, visible en Sync.
          await outbox.markDead(entry.id!, errorMessage(error));
        } else {
          await outbox.markFailed(entry.id!, errorMessage(error));
        }
        failedCount++;
      }
    }

    if (synced === syncedBefore) break;
  }

  return { synced, failed: failedCount, conflicts: conflictCount };
}

/** Guarda el conflicto para que `conflicts-repo.ts` lo resuelva, y marca la fila local como `syncState: 'conflict'` — nunca se pisa en silencio. */
async function recordConflict(entry: OutboxEntryRow, serverRow: Record<string, unknown>): Promise<void> {
  const db = getDb();
  await db.conflicts.add({
    id: newId(),
    table: entry.table,
    entityId: entry.entityId,
    localPayload: entry.payload as Record<string, unknown>,
    serverPayload: serverRow,
    detectedAt: nowIso(),
  });
  if (entry.table === "transactions") {
    await db.transactions.update(entry.entityId, { syncState: "conflict" });
  }
}

/** 23505 del índice de pata viva y no de otro constraint (PK, recurrentes…): PostgREST lo nombra en `message`/`details`. */
function isInvoiceLegUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const e = error as Record<string, unknown>;
  return [e.message, e.details, e.hint, e.constraint].some((v) => typeof v === "string" && v.includes("transactions_invoice_leg_uniq"));
}

/** ¿Esta entrada del outbox soft-borra la fila? Un `delete`, o un `update` cuyo payload ya trae `deletedAt`. */
function isSoftDeleteEntry(e: OutboxEntryRow): boolean {
  if (e.op === "delete") return true;
  return e.op === "update" && typeof (e.payload as { deletedAt?: unknown } | null)?.deletedAt === "string";
}

/**
 * Doble cobro offline (C03, `plan-v2.md` § 3.4) — 23505 al insertar una pata de factura.
 *  1. Misma fila (`id` duplicado): un intento anterior interrumpido ya la subió. Éxito, sin descarte.
 *  2. Otro constraint que no es `transactions_invoice_leg_uniq`: no es un doble cobro; se propaga y reintenta.
 *  3. Sin pata viva visible en el servidor: no hay con qué decidir; se propaga y reintenta.
 *  4. La pata viva del servidor es una que ESTE dispositivo soft-borró (deshacer + volver a cobrar):
 *     - su soft delete `pending`/`syncing`/`failed`: lanza y reintenta cuando suba;
 *     - su soft delete `dead` o `conflict`: nunca va a subir solo, así que la pata nueva no puede
 *       converger. NO se descarta: queda en `conflict` (visible, con la pata del servidor como
 *       versión remota) para que el usuario lo resuelva, en vez de reintentar 8 veces y morir.
 *  5. Otro dispositivo cobró primero: la pata perdió. Se descarta en local con sus tags y entradas
 *     de outbox; el patch de la factura cae en el flujo de conflicto existente (`conflictSensitive`).
 */
async function resolveInvoiceLegDuplicate(
  supabase: SupabaseClient,
  entry: OutboxEntryRow,
  invoiceId: string,
  invoiceLeg: unknown,
  insertError: unknown
): Promise<void> {
  const { data: sameRow, error: sameRowError } = await supabase.from("transactions").select("id").eq("id", entry.entityId).maybeSingle();
  if (sameRowError) throw sameRowError;
  if (sameRow) return;

  if (!isInvoiceLegUniqueViolation(insertError)) throw insertError;

  const { data: liveLeg, error: liveLegError } = await supabase
    .from("transactions")
    .select("*")
    .eq("invoice_id", invoiceId)
    .eq("invoice_leg", invoiceLeg as string)
    .is("deleted_at", null)
    .maybeSingle();
  if (liveLegError) throw liveLegError;
  if (!liveLeg) throw insertError;

  const serverLeg = liveLeg as Record<string, unknown>;
  const serverLegId = serverLeg.id as string;
  const db = getDb();
  const localServerLeg = await db.transactions.get(serverLegId);
  if (localServerLeg && localServerLeg.deletedAt !== null) {
    const deletes = await db.outbox
      .where("entityId")
      .equals(serverLegId)
      .filter((e) => e.table === "transactions" && isSoftDeleteEntry(e))
      .toArray();
    if (deletes.some((e) => e.status === "pending" || e.status === "syncing" || e.status === "failed")) {
      throw new Error(`La pata ${serverLegId} de la factura ${invoiceId} todavía tiene su borrado pendiente: se reintenta cuando suba.`);
    }
    if (deletes.length > 0) throw new SyncConflictError(serverLeg);
  }

  await discardLocalInvoiceLeg(entry);
}

/** Saca de Dexie la pata perdida, sus tags y sus otras entradas de outbox. La entrada en curso la borra el caller al dar la pata por resuelta. */
async function discardLocalInvoiceLeg(entry: OutboxEntryRow): Promise<void> {
  const db = getDb();
  const txId = entry.entityId;
  await transactionsRepo.discardLocal(txId);
  const tagRows = await db.transactionTags.where("transactionId").equals(txId).toArray();
  if (tagRows.length > 0) await db.transactionTags.bulkDelete(tagRows.map((r) => [r.transactionId, r.tagId] as [string, string]));
  const stale = await db.outbox
    .toCollection()
    .filter((e) => e.id !== entry.id && ((e.table === "transactions" && e.entityId === txId) || (e.table === "transaction_tags" && e.entityId.startsWith(`${txId}:`))))
    .toArray();
  if (stale.length > 0) await db.outbox.bulkDelete(stale.map((e) => e.id!));
}

/**
 * Una pata que sube antes que su factura la rechaza `tx_insert` con 42501 (el `EXISTS` sobre la
 * factura no la ve), no con 23503. Si la factura todavía no está en el servidor es transitorio:
 * se lanza un error de espera para que reintente con backoff. Si ya está, el 42501 es real.
 */
async function assertInvoiceLegParentSynced(supabase: SupabaseClient, invoiceId: string, insertError: unknown): Promise<void> {
  const { data, error } = await supabase.from("invoices").select("id").eq("id", invoiceId).maybeSingle();
  if (error) throw error;
  if (!data) {
    const e = insertError as { code?: unknown; message?: unknown };
    throw new Error(`La factura ${invoiceId} todavía no está en el servidor: la pata espera y se reintenta (${String(e.code)}: ${String(e.message)}).`);
  }
  throw insertError;
}

async function syncOne(
  supabase: SupabaseClient,
  entry: OutboxEntryRow,
  config: (typeof SYNC_TABLES)[string]
): Promise<void> {
  const payload = entry.payload as Record<string, unknown>;

  if (entry.op === "delete") {
    if (entry.table === "transaction_tags") {
      // Única tabla con PK compuesta en vez de `id` — `entityId` viene
      // como `"transactionId:tagId"` (`transaction-tags-repo.ts`).
      const [transactionId, tagId] = entry.entityId.split(":");
      const { error } = await supabase.from(config.supabaseTable).delete().eq("transaction_id", transactionId!).eq("tag_id", tagId!);
      if (error) throw error;
      return;
    }
    if (config.deletedAtColumn) {
      // DELETE nunca se expone por RLS — el borrado real es un UPDATE.
      const { error } = await supabase
        .from(config.supabaseTable)
        .update({ [config.deletedAtColumn]: new Date().toISOString() })
        .eq("id", entry.entityId);
      if (error) throw error;
    } else {
      // Tabla sin significado financiero (tags/payees): DELETE real sí
      // está expuesto (ver la migración de transaction_tags/tags/payees).
      const { error } = await supabase.from(config.supabaseTable).delete().eq("id", entry.entityId);
      if (error) throw error;
    }
    return;
  }

  if (config.conflictSensitive && entry.op === "update") {
    const { data: serverRow, error: fetchError } = await supabase
      .from(config.supabaseTable)
      .select(config.conflictColumns ?? "*")
      .eq("id", entry.entityId)
      .maybeSingle();
    if (fetchError) throw fetchError;
    const serverRev = (serverRow as unknown as Record<string, unknown> | null)?.client_rev as number | undefined;
    if (detectRevisionConflict(entry.clientRev, serverRev ?? null)) {
      throw new SyncConflictError(serverRow as unknown as Record<string, unknown>);
    }
  }

  const row = config.toRow(payload);

  if (entry.op === "insert") {
    // AC-17 (`docs/auditoria-acceso.md`) — la causa de que NADA sincronizara
    // jamás: `upsert` genera `INSERT ... ON CONFLICT`, y bajo RLS esa forma
    // exige poder ver/actualizar la fila en conflicto. Para un household
    // recién creado la membresía todavía no existe (`current_households()`
    // vacío hasta que sincronice el member), así que el primer insert moría
    // con 42501 — y toda la cola detrás, porque las demás tablas dependen
    // de ese household. Verificado contra el proyecto remoto: INSERT plano
    // pasa; `ON CONFLICT DO NOTHING` y `DO UPDATE` fallan igual sin
    // membresía; `DO UPDATE` recién pasa cuando la membresía ya existe.
    //
    // INSERT plano solo evalúa el WITH CHECK de la policy de INSERT. La
    // idempotencia del reintento la da el 23505 (duplicate key): significa
    // "ya sincronizada por un intento anterior interrumpido" — el payload
    // de un op insert no cambia entre reintentos, así que es un éxito.
    const { error } = await supabase.from(config.supabaseTable).insert(row);
    if (error && entry.table === "transactions" && typeof payload.invoiceId === "string") {
      // Facturación (#066) — antes de la rama de recurrentes: una pata de cobro tiene sus propias reglas.
      if (error.code === "23505") {
        await resolveInvoiceLegDuplicate(supabase, entry, payload.invoiceId, payload.invoiceLeg, error);
        return;
      }
      if (error.code === "42501") {
        await assertInvoiceLegParentSynced(supabase, payload.invoiceId, error);
      }
    }
    if (error && error.code === "23505" && entry.table === "transactions" && payload.recurringId) {
      // Recurrentes v3 — esto NO es "ya sincronizada por un intento
      // anterior" (esa es la rama de abajo, `id` duplicado): es una
      // carrera real entre el motor cliente y el cron, ambos
      // materializando la misma ocurrencia con ids distintos. Esta fila
      // local perdió — se descarta sin reintentar, la del servidor llega
      // en el próximo pull.
      //
      // El chequeo NO depende de que `error.message` incluya el nombre
      // literal de `transactions_recurring_occurrence_uniq` — PostgREST no
      // siempre lo formatea igual, y cuando no matcheaba esto caía a la
      // rama genérica de abajo, que verifica por `id` (no lo iba a
      // encontrar, porque el conflicto es por índice único, no por id
      // duplicado) y relanzaba el error para siempre: reintento tras
      // reintento, el mismo 409 sin parar. Cualquier `transactions` con
      // `recurringId` que choque con 23505 solo puede ser esta carrera —
      // no hay otro unique constraint en la tabla salvo la PK de `id`.
      await transactionsRepo.discardLocal(entry.entityId);
      return;
    }
    if (error && error.code === "PZ001" && entry.table === "transactions" && payload.recurringId) {
      // S6 (`odd/tasks/recurrente-archivada.md`) — el trigger
      // `guard_recurring_archived_insert` rechaza una ocurrencia posterior al
      // archivado de su regla. Reintentar no lo arregla nunca (la regla sigue
      // archivada): igual que la carrera 23505 de arriba, la fila local se
      // descarta al primer intento, con su efecto de saldo revertido, y la
      // entrada sale del outbox sin pasar por backoff ni quedar `dead`.
      await transactionsRepo.discardLocal(entry.entityId);
      return;
    }
    const isLiabilityInsert = entry.table === "accounts" && payload.kind === "payable";
    if (error && error.code === "23505") {
      // La idempotencia asume que el 23505 es "ya sincronizada por un
      // intento anterior" — pero esa fila tiene que existir de verdad. Sin
      // esta verificación, cualquier 23505 que NO sea por ese motivo (una
      // constraint distinta reportando el mismo código, un error mal
      // identificado) se trataba como éxito y borraba la entrada del
      // outbox, dejando la fila local sin protección contra la poda del
      // próximo pull — desaparición silenciosa, sin rastro en ningún lado.
      //
      // `transaction_tags` es la única tabla sin columna `id` (PK
      // compuesta `transaction_id, tag_id`, ver el `op === "delete"` de
      // arriba) — `entry.entityId` acá es `"transactionId:tagId"`, no un
      // uuid. Un `.select("id")` genérico contra esa tabla nunca llega a
      // comprobar nada: PostgREST rechaza la query con "column
      // transaction_tags.id does not exist" antes de poder decidir si la
      // fila ya existe, y ese error de esquema quedaba pisando al 23505
      // original en cada reintento, sin converger nunca.
      const serverRow =
        entry.table === "transaction_tags"
          ? await (async () => {
              const [transactionId, tagId] = entry.entityId.split(":");
              const { data, error: checkError } = await supabase
                .from(config.supabaseTable)
                .select("transaction_id")
                .eq("transaction_id", transactionId!)
                .eq("tag_id", tagId!)
                .maybeSingle();
              if (checkError) throw checkError;
              return data;
            })()
          : await (async () => {
              // Un pasivo de Facturación (id v5 predecible) también trae `household_id` para verificar de quién es.
              const { data, error: checkError } = await supabase.from(config.supabaseTable).select(isLiabilityInsert ? "id, household_id, kind, currency_code" : "id").eq("id", entry.entityId).maybeSingle();
              if (checkError) throw checkError;
              return data;
            })();
      if (!serverRow) {
        console.error(`[sync] 23505 en insert de ${entry.table}/${entry.entityId} pero la fila no existe en el servidor — no se descarta`, error);
        throw error;
      }
      // #065/#067 — el id v5 de un pasivo es predecible: el 23505 solo es éxito si la fila existente es de ESTE hogar.
      if (isLiabilityInsert) {
        assertLiabilityRowSameHousehold(serverRow as { household_id?: unknown; kind?: unknown; currency_code?: unknown }, { householdId: String(payload.householdId), currencyCode: String(payload.currencyCode) }, entry.entityId);
      }
      return;
    }
    if (error && error.code === "23503" && entry.table === "transactions") {
      await classifyMissingAccount(entry, payload, error);
    }
    if (error) throw error;
    return;
  }

  // op === "update": UPDATE puro, nunca upsert. `INSERT ... ON CONFLICT DO
  // UPDATE` (lo que hace `.upsert()`) sigue siendo estructuralmente un
  // INSERT para RLS: Postgres evalúa el WITH CHECK de la policy de INSERT
  // contra la fila propuesta, no solo el de UPDATE. La policy de INSERT
  // exige `created_by = auth.uid()` — correcto para bloquear que alguien
  // falsifique el autor en un alta real, pero con upsert esa misma
  // condición se cuela en cada EDICIÓN. En un household compartido,
  // cualquier miembro que edite una fila creada por OTRO miembro queda
  // bloqueado con 403 en TODAS sus ediciones — aunque `can_write()` lo
  // autorice de sobra y sea la policy de UPDATE, sin ese requisito, la que
  // de verdad debería aplicar. Encontrado en cuentas de un household
  // compartido: la edición reintentaba para siempre en el outbox sin
  // ningún error visible, y el próximo pull pisaba el valor optimista
  // local con el que nunca cambió en el servidor.
  const { error, data } = await supabase.from(config.supabaseTable).update(row).eq("id", entry.entityId).select("id");
  if (error && error.code === "42501") {
    // #061 — Postgres exige que la fila RESULTANTE pase la policy de SELECT: un payload que la deja fuera de tu
    // alcance (visibilidad u dueño) se rechaza siempre igual. Reintentar no lo arregla nunca.
    throw new TerminalSyncError(
      `El servidor rechazó el cambio en ${entry.table}/${entry.entityId}: puede que tu rol ya no permita editarlo, o que el cambio deje la fila fuera de tu alcance (visibilidad o dueño) (paso: update, código 42501).`
    );
  }
  if (error) throw error;
  if (!data || data.length === 0) {
    // 0 filas afectadas es ambiguo: o la fila no existe todavía en el
    // servidor (se perdió, o el insert previo nunca llegó — ahí sí vale
    // un insert, y corresponde que la policy de INSERT se aplique de
    // verdad), o la fila SÍ existe pero el `USING` de la policy de UPDATE
    // la bloqueó (el miembro perdió permiso de escritura en el household,
    // o directamente ya no es miembro activo). Sin distinguir los dos
    // casos, el segundo caía igual al insert de abajo — que vuelve a
    // fallar, pero ahora contra la policy de INSERT (`created_by =
    // auth.uid()`), mostrando "RLS en accounts" en Estado de sincronización
    // sin que el mensaje tenga nada que ver con la causa real (permiso de
    // escritura, no de alta), y reintentando para siempre sin que nada
    // pueda resolverlo solo.
    const { data: existing, error: existsError } = await supabase.from(config.supabaseTable).select("id").eq("id", entry.entityId).maybeSingle();
    if (existsError) throw existsError;
    if (existing) {
      throw new Error(
        `No se pudo editar ${entry.table}/${entry.entityId}: la fila existe pero la política de escritura la rechazó (sin permiso vigente en el household).`
      );
    }
    const { error: insertError } = await supabase.from(config.supabaseTable).insert(row);
    if (insertError && (insertError.code === "23505" || insertError.code === "42501")) {
      // #061 — el update no afectó filas, el SELECT no la vio y el INSERT choca: la fila existe pero este
      // usuario no la ve ni la puede editar. Antes se veía "duplicate key"/"RLS" tras 8 reintentos.
      throw new TerminalSyncError(
        `La fila ${entry.table}/${entry.entityId} existe en el servidor pero no tenés permiso para verla o editarla (paso: insert tras update vacío, código ${insertError.code}).`
      );
    }
    if (insertError) throw insertError;
  }
}

/**
 * #061 — un `insert` de `transactions` con 23503 sobre la FK de la cuenta:
 *  - la cuenta tiene su propio `insert` activo en el outbox → espera (sin gastar intentos);
 *  - si no, la cuenta no está en el servidor ni en la cola → `dead` con mensaje claro.
 * Un 23503 de otra FK (categoría, etc.) no se toca: sigue el reintento normal.
 */
async function classifyMissingAccount(entry: OutboxEntryRow, payload: Record<string, unknown>, insertError: unknown): Promise<void> {
  const e = insertError as { message?: unknown; details?: unknown };
  const text = `${String(e.message ?? "")} ${String(e.details ?? "")}`;
  // Nombres exactos de las FK: un `includes("account")` también matchearía otras constraints.
  const isCounter = text.includes("transactions_counter_account_id_fkey");
  if (!isCounter && !text.includes("transactions_account_id_fkey")) return;
  const accountId = isCounter ? payload.counterAccountId : payload.accountId;
  if (typeof accountId !== "string") return;
  const parent = await getDb()
    .outbox.where("entityId")
    .equals(accountId)
    .filter((o) => o.table === "accounts" && o.op === "insert" && (o.status === "pending" || o.status === "syncing" || o.status === "failed"))
    .first();
  if (parent) {
    throw new WaitingForParentError(`La cuenta ${accountId} todavía no subió: el movimiento espera a que se sincronice (código 23503).`);
  }
  throw new TerminalSyncError(`La cuenta ${accountId} no existe en el servidor (paso: insert del movimiento, código 23503).`);
}
