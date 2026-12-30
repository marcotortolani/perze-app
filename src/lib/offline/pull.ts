import type { EntityTable } from "dexie";
import { createClient } from "../supabase/client";
import { ensureDemoDbFlag, isLocalDemoData } from "../demo/demo-session";
import { getDb } from "../db/client";
import { withSyncLock } from "./sync-mutex";
import { fetchKeyset, fetchPaged, type KeysetCursor } from "./paging";
import { fxRepo } from "../repos/fx-repo";
import { reconcileRemotePurge } from "./purge-reconcile";
import { watermarkKeyFor } from "./sync-keys";
import { markOverwrittenAccounts } from "./terminal-balance";
import {
  ACCOUNTS_COLUMNS,
  ACCOUNT_GROUPS_COLUMNS,
  BUDGETS_COLUMNS,
  CATEGORIES_COLUMNS,
  GOALS_COLUMNS,
  HOUSEHOLD_MEMBERS_COLUMNS,
  HOUSEHOLDS_COLUMNS,
  INVOICE_PARTNERS_COLUMNS,
  INVOICES_COLUMNS,
  PAYEES_COLUMNS,
  RECURRING_RULES_COLUMNS,
  RULES_COLUMNS,
  TAGS_COLUMNS,
  TRADES_COLUMNS,
  TRANSACTIONS_COLUMNS,
} from "./sync-columns";
import {
  accountFromRow,
  accountGroupFromRow,
  budgetFromRow,
  categoryFromRow,
  goalFromRow,
  householdFromRow,
  invoiceFromRow,
  invoicePartnerFromRow,
  memberFromRow,
  payeeFromRow,
  recurringRuleFromRow,
  ruleFromRow,
  tagFromRow,
  tradeFromRow,
  transactionFromRow,
  type RawAccount,
  type RawAccountGroup,
  type RawBudget,
  type RawCategory,
  type RawGoal,
  type RawHousehold,
  type RawInvoice,
  type RawInvoicePartner,
  type RawMember,
  type RawPayee,
  type RawRecurringRule,
  type RawRule,
  type RawTag,
  type RawTrade,
  type RawTransaction,
} from "./hydrate";
import type {
  AccountGroupRow,
  BudgetRow,
  CategorizationRuleRow,
  CategoryRow,
  GoalRow,
  InvoicePartnerRow,
  InvoiceRow,
  OutboxEntryRow,
  PayeeRow,
  RecurringRuleRow,
  TagRow,
} from "../db/schema";

/**
 * AC-14 (`docs/plan-sync-incremental.md`) — pull incremental: la contracara
 * de `hydrate.ts` (one-shot, al entrar en un dispositivo sin datos) para el
 * multi-dispositivo simultáneo. Corre en el mismo tick que `drainOutbox()`
 * (`use-sync-loop.ts`), siempre DESPUÉS del push.
 *
 * Reglas de la § 5 del plan, en una sola función (`outboxBlocks`) para no
 * repetirlas en cada tabla: si el `entityId` tiene una entrada ACTIVA en el
 * outbox (pending, syncing o failed en backoff), la versión local no se pisa
 * — está en camino al servidor.
 *
 * #061 — las entradas TERMINALES (dead, conflict) ya NO congelan la fila: su
 * mutación no va a subir sola y la versión del servidor es la que vale. La
 * entrada queda en el outbox con su `payload` (la versión local) para que el
 * usuario decida desde Sync. Antes una cuenta con un `update` dead o con
 * conflict quedaba congelada para siempre (nombre y saldo viejos) en el
 * dispositivo donde se atascó. Excepción: un `insert` terminal es la ÚNICA
 * copia (nunca llegó al servidor), así que la poda no la toca.
 */

const OVERLAP_MS = 5_000;
const EPOCH = new Date(0).toISOString();

// Reexportada desde `sync-keys.ts` (rompe un ciclo de imports con el purge,
// ver su comentario) — el household switcher (PR 3) sigue importándola de
// acá para decidir si un household ya tiene un pull incremental corrido y
// puede saltear el hydrate completo al cambiar a él.
export { watermarkKeyFor } from "./sync-keys";

/** Entrada en camino al servidor (a diferencia de `dead`/`conflict`, que esperan al usuario). */
function isActiveEntry(e: OutboxEntryRow): boolean {
  return e.status === "pending" || e.status === "syncing" || e.status === "failed";
}

/**
 * ¿La fila del servidor dice algo distinto de la local? Compara contenido, no
 * `updated_at`: el saldo de una cuenta lo recalcula un trigger que no toca ese
 * campo, y tags y payees ni siquiera lo tienen. Después del put la fila local
 * ES la del servidor, así que el mismo contenido nunca cuenta dos veces.
 */
function rowDiffers(local: object | undefined, server: object): boolean {
  if (!local) return true;
  const prev = local as Record<string, unknown>;
  return Object.entries(server).some(([key, value]) => {
    const before = prev[key];
    if (Object.is(before, value)) return false;
    // Solo `attachments`, `location` y similares (jsonb) llegan como objeto.
    return !(before && value && typeof before === "object" && typeof value === "object" && JSON.stringify(before) === JSON.stringify(value));
  });
}

/** Última foto que vio ESTA pestaña, por tabla y hogar. En memoria a propósito, igual que el cache de queries. */
const seenByTab = new Map<string, Set<string>>();
export const resetSeenByTabForTests = (): void => seenByTab.clear();

/**
 * Dexie es una sola para todas las pestañas, pero cada una tiene su propio
 * cache: si otra ya aplicó el cambio, `rowDiffers` no ve nada y esta quedaría
 * mostrando lo viejo. Esto responde "¿cambió desde la última vez que miré yo?".
 * `incremental`: la respuesta es una ventana que avanza, así que una fila que
 * deja de venir no significa nada; en una foto completa, sí.
 */
function isNewToThisTab(key: string, rows: readonly unknown[], { incremental = false } = {}): boolean {
  const before = seenByTab.get(key) ?? new Set<string>();
  const now = new Set(rows.map((row) => JSON.stringify(row, (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value))));
  seenByTab.set(key, now);
  return [...now].some((row) => !before.has(row)) || (!incremental && now.size !== before.size);
}

interface OutboxBlocks {
  /** Tienen una entrada activa: no se pisan ni se podan. */
  active: Set<string>;
  /** Sin entradas activas pero con un `insert` terminal: no existe en el servidor, no se poda. */
  keepLocal: Set<string>;
  /** Cualquier entrada, activa o terminal. `transactions` lo usa para el put (ver `pullTransactions`). */
  any: Set<string>;
}

async function outboxBlocks(candidateIds: string[], table: string): Promise<OutboxBlocks> {
  const blocks: OutboxBlocks = { active: new Set(), keepLocal: new Set(), any: new Set() };
  if (candidateIds.length === 0) return blocks;
  const entries = (await getDb().outbox.where("entityId").anyOf(candidateIds).toArray()).filter((e) => e.table === table);
  for (const e of entries) {
    blocks.any.add(e.entityId);
    if (isActiveEntry(e)) blocks.active.add(e.entityId);
  }
  for (const e of entries) {
    if (e.op === "insert" && !blocks.active.has(e.entityId)) blocks.keepLocal.add(e.entityId);
  }
  return blocks;
}

/**
 * #061 (D2) — una entrada `delete` terminal cuya fila ya no existe en el
 * servidor (o llegó con `deleted_at`) cumplió su objetivo: se limpia sola,
 * junto con su espejo de `db.conflicts`. Los `update` e `insert` terminales
 * nunca se borran solos. Solo se llama con un refresh completo ya terminado
 * (y, en `transactions`, con filas que vinieron con `deletedAt`: ausente de
 * un pull incremental no quiere decir borrada).
 */
async function cleanTerminalDeletes(table: string, serverGone: (entityId: string) => boolean): Promise<void> {
  const db = getDb();
  const entries = await db.outbox.toCollection().filter((e: OutboxEntryRow) => e.table === table).toArray();
  const withActive = new Set(entries.filter(isActiveEntry).map((e) => e.entityId));
  const doomed = entries.filter((e) => e.op === "delete" && !isActiveEntry(e) && !withActive.has(e.entityId) && serverGone(e.entityId));
  if (doomed.length === 0) return;
  const entityIds = new Set(doomed.map((e) => e.entityId));
  await db.transaction("rw", db.outbox, db.conflicts, async () => {
    await db.outbox.bulkDelete(doomed.flatMap((e) => (e.id === undefined ? [] : [e.id])));
    const conflicts = await db.conflicts.toCollection().filter((c) => c.table === table && entityIds.has(c.entityId)).toArray();
    if (conflicts.length) await db.conflicts.bulkDelete(conflicts.map((c) => c.id));
  });
}

/**
 * Cuentas cuyo saldo local no hay que pisar todavía: solo las que tienen una
 * entrada de `transactions` en un estado ACTIVO (`pending`/`syncing`/
 * `failed` en backoff) — una escritura de verdad en camino al servidor.
 * `conflict` y `dead` son terminales: no van a resolverse solas, y su
 * mutación nunca llegó al servidor, así que el saldo remoto es el correcto
 * y hay que dejar que lo pise. Antes esto era un booleano por household
 * completo (`hasPendingOutboxFor`): un solo conflicto en UNA cuenta
 * congelaba el saldo de TODAS las cuentas del household para siempre, en
 * cualquier dispositivo con esa entrada atascada.
 */
async function blockingAccountIds(): Promise<Set<string>> {
  const entries = await getDb()
    .outbox.toCollection()
    .filter((e: OutboxEntryRow) => e.table === "transactions")
    .toArray();
  // Para cada entidad con al menos una entrada activa se bloquean las
  // cuentas de TODAS sus entradas (también las viejas de la misma cola):
  // una edición pendiente que movió el movimiento de cuenta A a B solo
  // lleva B en su payload, pero el saldo optimista de A también se ajustó
  // y el del servidor todavía no. Si el insert ya sincronizó y solo queda
  // el update, la cuenta vieja no figura en ningún payload — ese caso se
  // corrige solo en el pull siguiente al push.
  const activeEntities = new Set(entries.filter(isActiveEntry).map((e) => e.entityId));
  const ids = new Set<string>();
  for (const entry of entries) {
    if (!activeEntities.has(entry.entityId)) continue;
    const payload = entry.payload as { accountId?: string; counterAccountId?: string | null } | null;
    if (payload?.accountId) ids.add(payload.accountId);
    if (payload?.counterAccountId) ids.add(payload.counterAccountId);
  }
  return ids;
}

/**
 * TEC-05 — antes de pisar los saldos, anota para cada movimiento con
 * entradas SOLO terminales (`dead`/`conflict`) qué cuentas va a pisar este
 * pull: su efecto optimista deja de estar en el saldo local. Descartar o
 * adoptar el servidor después consulta esa marca (`terminal-balance.ts`) en
 * vez de ajustar un saldo que ya no lo lleva.
 *
 * Límite conocido (el mismo de `blockingAccountIds`): solo mira las cuentas
 * de los payloads. Una edición que movió el movimiento de A a B lleva solo B,
 * así que el efecto optimista sobre A no se marca.
 */
async function markTerminalOverwrites(blocked: Set<string>, overwrittenIds: Set<string>): Promise<void> {
  const entries = await getDb()
    .outbox.toCollection()
    .filter((e: OutboxEntryRow) => e.table === "transactions")
    .toArray();
  const activeEntities = new Set(entries.filter(isActiveEntry).map((e) => e.entityId));
  const byEntity = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (activeEntities.has(entry.entityId)) continue;
    const payload = entry.payload as { accountId?: string; counterAccountId?: string | null } | null;
    const accounts = byEntity.get(entry.entityId) ?? new Set<string>();
    for (const id of [payload?.accountId, payload?.counterAccountId]) {
      if (id && overwrittenIds.has(id) && !blocked.has(id)) accounts.add(id);
    }
    byEntity.set(entry.entityId, accounts);
  }
  for (const [entityId, accounts] of byEntity) await markOverwrittenAccounts(entityId, accounts);
}

// ---------------------------------------------------------------------------
// households — fila única, sin poda (nunca se borra desde acá).
// ---------------------------------------------------------------------------

/**
 * Devuelve el `purgedAt` que acaba de bajar (o `undefined` si no pudo leer
 * la fila) — `pullFromRemote` lo usa para decidir si hay que reconciliar un
 * purge remoto ANTES de pedir `transactions`, que es exactamente la tabla
 * que un purge deja en un estado que el pull incremental no sabe leer (ver
 * `purge-reconcile.ts`).
 */
async function refreshHousehold(householdId: string): Promise<string | null | undefined> {
  const supabase = createClient();
  const { data, error } = await supabase.from("households").select(HOUSEHOLDS_COLUMNS).eq("id", householdId).is("deleted_at", null).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return undefined; // borrado o fuera de alcance — no es tema de F1 (ver "Riesgos conocidos" del plan)
  const { active } = await outboxBlocks([householdId], "households");
  if (active.has(householdId)) return undefined;
  const row = householdFromRow(data as unknown as RawHousehold);
  await getDb().households.put(row);
  return row.purgedAt;
}

// ---------------------------------------------------------------------------
// household_members — clave compuesta [householdId+profileId], entityId
// `${householdId}:${profileId}` (ver households-repo.ts `addMember`).
// ---------------------------------------------------------------------------

async function refreshMembers(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const rawMembers = await fetchPaged<RawMember>((f, t) =>
    supabase.from("household_members").select(HOUSEHOLD_MEMBERS_COLUMNS).eq("household_id", householdId).order("profile_id").range(f, t)
  );
  const active = rawMembers.filter((m) => m.status === "active").map(memberFromRow);
  const activeProfileIds = new Set(active.map((m) => m.profileId));

  const local = await db.householdMembers.where("householdId").equals(householdId).toArray();
  const localKeys = local.map((m) => `${m.householdId}:${m.profileId}`);
  const { active: blocked } = await outboxBlocks(localKeys, "household_members");

  // TEC-09: igual que `commitSimpleTable`, un miembro con entrada pendiente
  // en el outbox no se pisa con la versión del servidor — su edición
  // optimista todavía está en camino y el pull la revertía en pantalla.
  const localByProfile = new Map(local.map((m) => [m.profileId, m]));
  const toPut = active.filter((m) => !blocked.has(`${m.householdId}:${m.profileId}`));
  await db.householdMembers.bulkPut(toPut);

  const toDelete = local.filter((m) => !activeProfileIds.has(m.profileId) && !blocked.has(`${m.householdId}:${m.profileId}`));
  if (toDelete.length) {
    await db.householdMembers.bulkDelete(toDelete.map((m) => [m.householdId, m.profileId]));
  }
  // `memberFromRow` pone la hora actual si `joined_at` es NULL: la foto usa la fila cruda y la
  // comparación local lo ignora, o sería "novedad" en cada pull.
  const newToTab = isNewToThisTab(`household_members:${householdId}`, rawMembers);
  const changed =
    newToTab ||
    toPut.some((m) => {
      const prev = localByProfile.get(m.profileId);
      return rowDiffers(prev && { ...prev, joinedAt: m.joinedAt }, m);
    });
  return { count: active.length, pruned: toDelete.length, changed };
}

// ---------------------------------------------------------------------------
// accounts — mismo refresh que el resto de las tablas chicas, MÁS la
// excepción de `currentBalance` (§ 1 y § 5 del plan): mientras el outbox
// tenga una entrada de `transactions` pendiente, el saldo remoto puede
// estar calculado sin esa transacción todavía — pisarlo produce el salto
// hacia atrás que el plan describe. Se preserva el valor local hasta que
// el outbox de transactions se vacíe.
// ---------------------------------------------------------------------------

async function refreshAccounts(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const rawAccounts = await fetchPaged<RawAccount>((f, t) => supabase.from("accounts").select(ACCOUNTS_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  let rows = rawAccounts.map(accountFromRow);

  const blocked = await blockingAccountIds();
  await markTerminalOverwrites(blocked, new Set(rows.map((r) => r.id)));
  if (blocked.size > 0) {
    const localById = new Map((await db.accounts.where("householdId").equals(householdId).toArray()).map((a) => [a.id, a]));
    rows = rows.map((r) => {
      if (!blocked.has(r.id)) return r;
      const local = localById.get(r.id);
      return local ? { ...r, currentBalance: local.currentBalance } : r;
    });
  }

  return commitSimpleTable(db.accounts, "accounts", householdId, rows, startedAt);
}

async function refreshAccountGroups(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawAccountGroup>((f, t) => supabase.from("account_groups").select(ACCOUNT_GROUPS_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<AccountGroupRow>(db.accountGroups, "account_groups", householdId, raw.map(accountGroupFromRow), startedAt);
}

// ---------------------------------------------------------------------------
// Refresh genérico para el resto de las tablas chicas: mismo patrón de
// fetch-completo + poda por diff de ids que `accounts`, sin la excepción de
// saldo. Compartido para no repetirlo ocho veces (§ 1 del plan).
// ---------------------------------------------------------------------------

/** `updatedAt` si la fila lo tiene, si no `createdAt` — tags y payees no llevan timestamps y devuelven `null`. */
function rowTimestamp(row: unknown): string | null {
  const r = row as { updatedAt?: string; createdAt?: string };
  return r.updatedAt ?? r.createdAt ?? null;
}

async function commitSimpleTable<Row extends { id: string; householdId: string }>(
  table: EntityTable<Row, "id">,
  outboxTable: string,
  householdId: string,
  rows: Row[],
  fetchStartedAt: string
): Promise<{ count: number; pruned: number; changed: boolean }> {
  const fetchedIds = new Set(rows.map((r) => r.id));
  const local = await table.where("householdId").equals(householdId).toArray();
  const localById = new Map(local.map((l) => [l.id, l]));
  // #061 (D2): antes de calcular bloqueos, los `delete` terminales de filas que
  // el servidor ya no tiene (o trae borradas) se limpian solos.
  const serverById = new Map(rows.map((r) => [r.id, r]));
  // Solo ids de ESTE hogar: el outbox es por usuario, y el delete terminal de otro hogar no aparece en
  // el fetch de este ("ausente") sin que eso signifique que el servidor ya no lo tiene.
  await cleanTerminalDeletes(outboxTable, (id) => {
    const row = serverById.get(id) as { deletedAt?: string | null } | undefined;
    if (row) return Boolean(row.deletedAt);
    return localById.has(id);
  });
  const { active: blocked, keepLocal } = await outboxBlocks(
    local.map((l) => l.id),
    outboxTable
  );

  // La regla de § 5 (cabecera del archivo) aplicada de verdad: una fila con
  // una entrada ACTIVA en el outbox no se pisa con la versión del servidor —
  // su edición optimista todavía está en camino. Antes el bulkPut era
  // incondicional y un pull entre la edición y el push revertía el nombre
  // recién tipeado hasta que el push terminara. Las terminales (#061) sí
  // reciben la versión del servidor.
  const toPut = rows.filter((r) => !blocked.has(r.id));
  await table.bulkPut(toPut);

  // Doble condición para podar: la foto del servidor no la trae, el outbox
  // no la bloquea, Y la fila local no es más nueva que el inicio del fetch.
  // La tercera es la red de seguridad contra la foto vieja: una fila creada
  // localmente mientras el SELECT viajaba no puede estar en la respuesta
  // por definición, y borrarla por eso es perder un alta real (el bug de
  // las subcategorías que "desaparecían"). El lock de `withSyncLock` evita
  // el solapamiento; esta guarda cubre cualquier camino que no pase por él.
  const toPrune = local
    .filter((l) => {
      if (fetchedIds.has(l.id) || blocked.has(l.id) || keepLocal.has(l.id)) return false;
      const ts = rowTimestamp(l);
      return ts === null || ts < fetchStartedAt;
    })
    .map((l) => l.id);
  // `Row extends { id: string }`, pero Dexie no reduce `IDType<Row, "id">` a `string` genérico.
  if (toPrune.length) await table.bulkDelete(toPrune as never[]);

  // Señal de novedad para `invalidateAfterPull`: un alta remota o una edición
  // remota también tienen que re-renderizar la UI, no solo las podas.
  const newToTab = isNewToThisTab(`${outboxTable}:${householdId}`, rows);
  const changed = newToTab || toPrune.length > 0 || toPut.some((r) => rowDiffers(localById.get(r.id), r));

  return { count: rows.length, pruned: toPrune.length, changed };
}

async function refreshCategories(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawCategory>((f, t) => supabase.from("categories").select(CATEGORIES_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<CategoryRow>(db.categories, "categories", householdId, raw.map(categoryFromRow), startedAt);
}

async function refreshTags(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawTag>((f, t) => supabase.from("tags").select(TAGS_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<TagRow>(db.tags, "tags", householdId, raw.map(tagFromRow), startedAt);
}

async function refreshPayees(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawPayee>((f, t) => supabase.from("payees").select(PAYEES_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<PayeeRow>(db.payees, "payees", householdId, raw.map(payeeFromRow), startedAt);
}

async function refreshBudgets(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawBudget>((f, t) => supabase.from("budgets").select(BUDGETS_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<BudgetRow>(db.budgets, "budgets", householdId, raw.map(budgetFromRow), startedAt);
}

async function refreshGoals(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawGoal>((f, t) => supabase.from("goals").select(GOALS_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<GoalRow>(db.goals, "goals", householdId, raw.map(goalFromRow), startedAt);
}

async function refreshRecurringRules(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawRecurringRule>((f, t) => supabase.from("recurring_rules").select(RECURRING_RULES_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<RecurringRuleRow>(db.recurringRules, "recurring_rules", householdId, raw.map(recurringRuleFromRow), startedAt);
}

async function refreshRules(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawRule>((f, t) => supabase.from("rules").select(RULES_COLUMNS).eq("household_id", householdId).order("id").range(f, t));
  return commitSimpleTable<CategorizationRuleRow>(db.categorizationRules, "rules", householdId, raw.map(ruleFromRow), startedAt);
}

/**
 * Facturación (#066, C01) — el SELECT de RLS NO filtra `deleted_at` (el soft delete es un UPDATE
 * y Postgres exige que la fila resultante pase el SELECT), así que el filtro vive acá: lo
 * soft-borrado no entra a Dexie y `commitSimpleTable` poda lo que ya estaba.
 */
async function refreshInvoicePartners(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawInvoicePartner>((f, t) =>
    supabase.from("invoice_partners").select(INVOICE_PARTNERS_COLUMNS).eq("household_id", householdId).is("deleted_at", null).order("id").range(f, t)
  );
  return commitSimpleTable<InvoicePartnerRow>(db.invoicePartners, "invoice_partners", householdId, raw.map(invoicePartnerFromRow), startedAt);
}

async function refreshInvoices(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const startedAt = new Date().toISOString();
  const raw = await fetchPaged<RawInvoice>((f, t) =>
    supabase.from("invoices").select(INVOICES_COLUMNS).eq("household_id", householdId).is("deleted_at", null).order("id").range(f, t)
  );
  return commitSimpleTable<InvoiceRow>(db.invoices, "invoices", householdId, raw.map(invoiceFromRow), startedAt);
}

// ---------------------------------------------------------------------------
// trades — hija de `portfolios` (Patrón B), sin `householdId` propio, así
// que no puede usar `commitSimpleTable` (que indexa por ese campo). Mismo
// criterio de fetch-completo + poda por diff de ids, pero scopeado por la
// lista de portfolios del household en vez de una columna directa.
// `portfolios` no vive en Dexie (fuera de este alcance, ver `hydrate.ts`),
// así que sus ids se piden acá con una lectura puntual.
// ---------------------------------------------------------------------------

async function refreshTrades(householdId: string): Promise<{ count: number; pruned: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();

  const { data: rawPortfolios, error: portfoliosError } = await supabase
    .from("portfolios")
    .select("id")
    .eq("household_id", householdId)
    .is("deleted_at", null);
  if (portfoliosError) throw portfoliosError;
  const portfolioIds = (rawPortfolios ?? []).map((p) => (p as { id: string }).id);

  if (portfolioIds.length === 0) {
    // Sin portfolios, no hay nada que preservar ni podar localmente para
    // este household — a diferencia de `commitSimpleTable`, acá no hay
    // forma de acotar `db.trades` por household para podar lo que
    // eventualmente pudo quedar de un portfolio borrado.
    return { count: 0, pruned: 0, changed: false };
  }

  const raw = await fetchPaged<RawTrade>((f, t) => supabase.from("trades").select(TRADES_COLUMNS).in("portfolio_id", portfolioIds).order("id").range(f, t));
  const rows = raw.map(tradeFromRow);

  const fetchedIds = new Set(rows.map((r) => r.id));
  const localById = new Map((await db.trades.where("portfolioId").anyOf(portfolioIds).toArray()).map((t) => [t.id, t]));
  const localIds = [...localById.keys()];
  const { active: blocked, keepLocal } = await outboxBlocks(localIds, "trades");

  // TEC-09: una fila con entrada pendiente en el outbox no se pisa con la
  // versión del servidor (mismo criterio que `commitSimpleTable`). Si el push
  // falla y el pull funciona, la edición optimista se revertía en pantalla.
  const toPut = rows.filter((r) => !blocked.has(r.id));
  await db.trades.bulkPut(toPut);

  const toPrune = localIds.filter((id) => !fetchedIds.has(id) && !blocked.has(id) && !keepLocal.has(id));
  if (toPrune.length) await db.trades.bulkDelete(toPrune);

  const newToTab = isNewToThisTab(`trades:${householdId}`, rows);
  return { count: rows.length, pruned: toPrune.length, changed: newToTab || toPut.some((r) => rowDiffers(localById.get(r.id), r)) };
}

// ---------------------------------------------------------------------------
// transactions — la única tabla incremental. Cursor por watermark (`meta`),
// paginado dentro del ciclo por keyset (`fetchKeyset`).
// ---------------------------------------------------------------------------

type RawTransactionKeyed = RawTransaction & { updated_at: string; id: string };

async function pullTransactions(householdId: string): Promise<{ count: number; changed: boolean }> {
  const db = getDb();
  const supabase = createClient();
  const wmKey = watermarkKeyFor(householdId);
  const watermark = ((await db.meta.get(wmKey))?.value as string | undefined) ?? EPOCH;

  const rawRows = await fetchKeyset<RawTransactionKeyed>((cursor: KeysetCursor | null) => {
    const base = supabase
      .from("transactions")
      .select(TRANSACTIONS_COLUMNS)
      .eq("household_id", householdId)
      .order("updated_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1000);
    // Parcial y SIN filtro de deleted_at (índice `transactions_household_updated_idx`)
    // — un delete de otro dispositivo tiene que llegar acá también.
    return cursor ? base.or(`updated_at.gt.${cursor.updatedAt},and(updated_at.eq.${cursor.updatedAt},id.gt.${cursor.id})`) : base.gt("updated_at", watermark);
  });

  // Alcanza con el solape: la última alta o edición siempre cae en la ventana, y la señal es para todo el cache.
  const changed = isNewToThisTab(`transactions:${householdId}`, rawRows.map((r) => [r.id, r.updated_at]), { incremental: true });
  if (rawRows.length === 0) return { count: 0, changed };

  const rows = rawRows.map((r) => transactionFromRow(r));
  // #061 (D2): un `delete` terminal de una fila que llegó borrada ya cumplió su objetivo.
  const deletedOnServer = new Set(rows.filter((r) => r.deletedAt).map((r) => r.id));
  await cleanTerminalDeletes("transactions", (id) => deletedOnServer.has(id));
  // La foto local va ANTES de leer el outbox: una edición que entre en el medio
  // queda bloqueada por su entrada, en vez de compararse contra algo viejo.
  const localRows = await db.transactions.bulkGet(rows.map((r) => r.id));
  const localById = new Map(localRows.flatMap((l) => (l ? [[l.id, l] as const] : [])));
  const { active, any: blocked } = await outboxBlocks(
    rows.map((r) => r.id),
    "transactions"
  );
  // El put sigue bloqueado para CUALQUIER entrada (activa o terminal): los
  // saldos de transactions tienen su propia lógica (TEC-05, `terminal-balance.ts`)
  // y asumen que la fila local es la local mientras la entrada exista.
  // Sin las que ya están iguales: el solape de `OVERLAP_MS` vuelve a bajar la
  // última fila en CADA ciclo, y contarla como novedad invalidaba todo el cache cada 30 s.
  const toPut = rows.filter((r) => !blocked.has(r.id) && rowDiffers(localById.get(r.id), r));

  // Nota: antes esto iba envuelto en `withoutOutbox()`, pero un `bulkPut`
  // directo sobre la tabla nunca pasa por `outbox.enqueue` (solo los repos
  // lo llaman) — y el flag de supresión es global al módulo, así que
  // mantenerlo encendido durante este await hacía que un `create()` real
  // de OTRO flujo (p. ej. una subcategoría creada justo en ese instante)
  // se escribiera en Dexie sin entrada de outbox: local-only, invisible
  // para el servidor, y podada en el pull siguiente.
  if (toPut.length) await db.transactions.bulkPut(toPut);

  // El watermark nunca avanza más allá de la fila con entrada ACTIVA más
  // vieja de este lote: si avanzara, esa fila jamás se volvería a pedir (su
  // `updated_at` quedaría por debajo del próximo `gt`) hasta que alguien la
  // edite de nuevo. Se reintenta en cada ciclo hasta que su entrada de
  // outbox se resuelva (§ 5 del plan). #061: las terminales NO retienen el
  // watermark — antes una sola entrada dead hacía que cada pull volviera a
  // bajar todo lo editado desde esa fila, con una ventana que crece cada
  // día. Es seguro: descartar re-trae la fila puntual (`adoptServerRow`),
  // `keepServer` usa `serverPayload`, y reintentar cambia su `updated_at`.
  const blockedRows = rawRows.filter((r) => active.has(r.id));
  const boundary =
    blockedRows.length > 0
      ? blockedRows.reduce((min, r) => (r.updated_at < min.updated_at ? r : min)).updated_at
      : rawRows.reduce((max, r) => (r.updated_at > max.updated_at ? r : max)).updated_at;
  const newWatermark = new Date(new Date(boundary).getTime() - OVERLAP_MS).toISOString();
  await db.meta.put({ key: wmKey, value: newWatermark });

  return { count: toPut.length, changed };
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export interface PullResult {
  transactions: number;
  accounts: number;
  accountGroups: number;
  categories: number;
  tags: number;
  payees: number;
  budgets: number;
  goals: number;
  recurringRules: number;
  rules: number;
  invoicePartners: number;
  invoices: number;
  members: number;
  trades: number;
  prunedTotal: number;
  /**
   * Cuántas tablas tienen novedad para esta pestaña (alta o edición remota,
   * poda, o un cambio en el outbox). Tercera señal de
   * `invalidateAfterPull`, junto a `transactions > 0` y `prunedTotal > 0`.
   */
  changedTables: number;
}

// `prunedTotal: 1`, no 0 — `invalidateAfterPull` decide si invalida el
// cache mirando exactamente dos señales (`transactions > 0` o
// `prunedTotal > 0`, ver su comentario). Una reconciliación de purge es la
// definición misma de "hubo un cambio real"; un `0` acá dejaría el
// calendario y la lista de `/transactions` pintando datos que Dexie ya no
// tiene hasta el próximo tick que sí traiga una novedad "de verdad".
const PURGE_RECONCILED_RESULT: PullResult = {
  transactions: 0,
  accounts: 0,
  accountGroups: 0,
  categories: 0,
  tags: 0,
  payees: 0,
  budgets: 0,
  goals: 0,
  recurringRules: 0,
  rules: 0,
  invoicePartners: 0,
  invoices: 0,
  members: 0,
  trades: 0,
  prunedTotal: 1,
  changedTables: 0,
};

/** Resultado de "no hice nada" (demo local): sin cambios, sin podas, no invalida cache. */
const EMPTY_PULL_RESULT: PullResult = { ...PURGE_RECONCILED_RESULT, prunedTotal: 0 };

/**
 * Pull incremental de `transactions` + refresh completo del resto — F1/F2
 * de `docs/plan-sync-incremental.md`. Siempre corre DESPUÉS de
 * `drainOutbox()` en el mismo tick (`use-sync-loop.ts`): lo local pendiente
 * sube primero, así el merge tiene la foto más al día del propio outbox.
 *
 * `refreshHousehold` corre PRIMERO, antes que `pullTransactions` — a
 * propósito, invirtiendo el orden que tenía antes. Es la única forma de
 * enterarse de un purge remoto (`households.purged_at`) ANTES de pedirle a
 * `transactions` "todo lo nuevo desde mi watermark", que es exactamente la
 * pregunta equivocada cuando el servidor acaba de hacer un `DELETE` real
 * (ver `purge-reconcile.ts`). Si hubo reconciliación, se corta acá: Dexie
 * ya quedó vacío para este household y el watermark en cero, así que el
 * tick siguiente vuelve a traer lo que haya sobrevivido desde el principio.
 */
export async function pullFromRemote(householdId: string): Promise<PullResult> {
  // #052 (C02) — segunda barrera: con datos de demo locales no hay servidor, y
  // una foto vacía sintética podaría filas locales. Vuelve sin tocar Dexie. La
  // marca se calcula antes: un pull manual no debe recibir el `[]` de la guardia
  // sin que esta barrera esté activa.
  await ensureDemoDbFlag();
  if (isLocalDemoData()) return EMPTY_PULL_RESULT;
  // Serializado con `drainOutbox` y con cualquier otro pull en vuelo — ver
  // `sync-mutex.ts` para el solapamiento concreto que esto evita.
  return withSyncLock(() => doPullFromRemote(householdId));
}

async function doPullFromRemote(householdId: string): Promise<PullResult> {
  const purgedAt = await refreshHousehold(householdId);
  if (await reconcileRemotePurge(householdId, purgedAt ?? null)) {
    return PURGE_RECONCILED_RESULT;
  }
  const tx = await pullTransactions(householdId);
  try {
    // Overrides manuales y preferencia de cotización (blue/CCL/oficial) del
    // household — sin esto, "qué tipo de cambio se está eligiendo" solo se
    // propagaba a otro dispositivo si alguien abría `/currencies` ahí. Va
    // en el mismo tick que el resto del pull, no en el camino de guardar un
    // gasto — no compite con el objetivo de <5s.
    await fxRepo.syncFromServer(householdId);
  } catch {
    // Sin red o error del servidor: las cotizaciones/overrides locales quedan como estaban.
  }
  const members = await refreshMembers(householdId);
  const accounts = await refreshAccounts(householdId);
  const accountGroups = await refreshAccountGroups(householdId);
  const categories = await refreshCategories(householdId);
  const tags = await refreshTags(householdId);
  const payees = await refreshPayees(householdId);
  const budgets = await refreshBudgets(householdId);
  const goals = await refreshGoals(householdId);
  const recurringRules = await refreshRecurringRules(householdId);
  const rules = await refreshRules(householdId);
  const invoicePartners = await refreshInvoicePartners(householdId);
  const invoices = await refreshInvoices(householdId);
  const trades = await refreshTrades(householdId);

  // Un rechazo o un conflicto marca la fila local sin que cambie nada en el servidor, y puede
  // venir de un drenaje fuera del loop (`ensure-on-server.ts`) o de otra pestaña.
  const outboxRows = await getDb().outbox.toArray();
  const outboxState = { changed: isNewToThisTab("outbox", outboxRows.map((e) => [e.id, e.status])) };

  const prunedTotal = [members, accounts, accountGroups, categories, tags, payees, budgets, goals, recurringRules, rules, invoicePartners, invoices, trades].reduce((sum, r) => sum + r.pruned, 0);
  const changedTables = [tx, outboxState, members, accounts, accountGroups, categories, tags, payees, budgets, goals, recurringRules, rules, invoicePartners, invoices, trades].filter((r) => r.changed).length;

  return {
    transactions: tx.count,
    accounts: accounts.count,
    accountGroups: accountGroups.count,
    categories: categories.count,
    tags: tags.count,
    payees: payees.count,
    budgets: budgets.count,
    goals: goals.count,
    recurringRules: recurringRules.count,
    rules: rules.count,
    invoicePartners: invoicePartners.count,
    invoices: invoices.count,
    members: members.count,
    trades: trades.count,
    prunedTotal,
    changedTables,
  };
}
