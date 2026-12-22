import Dexie, { type EntityTable, type Table } from "dexie";
import type {
  AccountGroupRow,
  AccountRow,
  BudgetRow,
  CategorizationRuleRow,
  CategoryRow,
  ConflictRecordRow,
  CountryRow,
  CurrencyRow,
  FxCardOverrideRow,
  FxClosedOverrideRow,
  FxRateRow,
  GoalRow,
  HouseholdFxPreferenceRow,
  HouseholdMemberRow,
  HouseholdRow,
  InstitutionRow,
  InvoicePartnerRow,
  InvoiceRow,
  MetaRow,
  OutboxEntryRow,
  PayeeRow,
  ProfileRow,
  RecurringRuleRow,
  SettlementRow,
  TagRow,
  TradeRow,
  TransactionRow,
  TransactionShareRow,
  TransactionSplitRow,
  TransactionTagRow,
} from "./schema";
import { BASIC_CATEGORY_TEMPLATE } from "../reference/category-templates";

/** name (ES, plantilla Básica) → i18nKey — solo para el backfill de `version(2)`. */
const CATEGORY_I18N_KEY_BY_NAME = new Map(BASIC_CATEGORY_TEMPLATE.map((c) => [c.name, c.i18nKey]));

/**
 * Base local-first de PERZE. Ninguna pantalla la toca directo — todo pasa
 * por `lib/repos/*`, que es la costura para enchufar Supabase después
 * (ver `docs/perze-plan-redesign-first-5-blocks.md`).
 */
export class PerzeDatabase extends Dexie {
  households!: EntityTable<HouseholdRow, "id">;
  /** Clave compuesta `[householdId+profileId]` — sin PK simple, `Table` liso. */
  householdMembers!: Table<HouseholdMemberRow>;
  profiles!: EntityTable<ProfileRow, "id">;
  currencies!: EntityTable<CurrencyRow, "code">;
  countries!: EntityTable<CountryRow, "code">;
  institutions!: EntityTable<InstitutionRow, "id">;
  accounts!: EntityTable<AccountRow, "id">;
  accountGroups!: EntityTable<AccountGroupRow, "id">;
  categories!: EntityTable<CategoryRow, "id">;
  tags!: EntityTable<TagRow, "id">;
  payees!: EntityTable<PayeeRow, "id">;
  transactions!: EntityTable<TransactionRow, "id">;
  /** Clave compuesta `[transactionId+tagId]`. */
  transactionTags!: Table<TransactionTagRow>;
  transactionSplits!: EntityTable<TransactionSplitRow, "id">;
  transactionShares!: EntityTable<TransactionShareRow, "id">;
  settlements!: EntityTable<SettlementRow, "id">;
  /** Clave compuesta `[base+quote+asOf+provider+quoteKind]`. */
  fxRates!: Table<FxRateRow>;
  /** #018 — tasa de tarjeta del día. */
  fxCardOverrides!: EntityTable<FxCardOverrideRow, "id">;
  /** #060 — overrides generales ya cerrados, para cargas retroactivas. */
  fxClosedOverrides!: EntityTable<FxClosedOverrideRow, "id">;
  /** Clave compuesta `[householdId+currencyPair]`. */
  householdFxPreferences!: Table<HouseholdFxPreferenceRow>;
  outbox!: EntityTable<OutboxEntryRow, "id">;
  meta!: EntityTable<MetaRow, "key">;
  budgets!: EntityTable<BudgetRow, "id">;
  goals!: EntityTable<GoalRow, "id">;
  recurringRules!: EntityTable<RecurringRuleRow, "id">;
  categorizationRules!: EntityTable<CategorizationRuleRow, "id">;
  conflicts!: EntityTable<ConflictRecordRow, "id">;
  trades!: EntityTable<TradeRow, "id">;
  /** Módulo Facturación (v14). */
  invoices!: EntityTable<InvoiceRow, "id">;
  invoicePartners!: EntityTable<InvoicePartnerRow, "id">;

  constructor(name = "perze") {
    super(name);

    this.version(1).stores({
      households: "id, createdAt",
      householdMembers: "[householdId+profileId], householdId, profileId",
      profiles: "id",
      currencies: "code, isActive",
      countries: "code",
      institutions: "id, householdId, countryCode",
      accounts: "id, householdId, [householdId+archivedAt], currencyCode, deletedAt",
      categories: "id, householdId, [householdId+kind], parentId, archivedAt",
      tags: "id, householdId",
      payees: "id, householdId, name",
      transactions:
        "id, householdId, accountId, categoryId, payeeId, [householdId+occurredAt], deletedAt, occurredAt",
      transactionTags: "[transactionId+tagId], transactionId, tagId",
      transactionSplits: "id, transactionId",
      transactionShares: "id, transactionId, memberId",
      settlements: "id, householdId, fromMember, toMember",
      fxRates: "[base+quote+asOf+provider+quoteKind], [base+quote]",
      householdFxPreferences: "[householdId+currencyPair], householdId",
      outbox: "++id, status, createdAt, entityId",
      meta: "key",
    });

    /**
     * Suma `CategoryRow.i18nKey` (ver `schema.ts`). El backfill solo
     * traduce las 8 categorías de `BASIC_CATEGORY_TEMPLATE` por nombre
     * exacto — cualquier categoría creada o renombrada por el usuario
     * queda con `i18nKey: null` y se sigue mostrando con su `name` tal
     * cual, nunca se pierde ni se sobreescribe.
     */
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table("categories")
          .toCollection()
          .modify((category: CategoryRow) => {
            category.i18nKey = CATEGORY_I18N_KEY_BY_NAME.get(category.name) ?? null;
          });
      });

    /** Bloque F+G — presupuestos, metas, recurrentes (ver `20260801040000` en Supabase). */
    this.version(3).stores({
      budgets: "id, householdId, categoryId, archivedAt",
      goals: "id, householdId, accountId, archivedAt",
      recurringRules: "id, householdId, accountId, categoryId, archivedAt",
    });

    /** K7 — reglas de auto-categorización (`rules` en Supabase, ver `20260801011100_system.sql`). */
    this.version(4).stores({
      categorizationRules: "id, householdId, [householdId+isActive], deletedAt",
    });

    /**
     * CQ — detección real de conflictos de sync (antes: `client_rev` se
     * mandaba a Supabase pero nada lo comparaba, así que dos ediciones
     * offline del mismo movimiento se resolvían con "el último que
     * sincroniza gana", en silencio — ver `sync-worker.ts`.
     */
    this.version(5)
      .stores({
        transactions:
          "id, householdId, accountId, categoryId, payeeId, [householdId+occurredAt], deletedAt, occurredAt, syncState",
        conflicts: "id, table, entityId, detectedAt",
      })
      .upgrade(async (tx) => {
        await tx
          .table("transactions")
          .toCollection()
          .modify((row: TransactionRow) => {
            row.syncState = "ok";
            row.syncError = null;
          });
      });

    /**
     * A8 — el override manual de FX no llevaba `householdId`: dos
     * households con el mismo par de monedas podían leerse el override
     * cruzado. Se agrega como campo indexado (no como parte de la clave
     * primaria — cambiar una PK compuesta ya poblada es una migración de
     * Dexie mucho más arriesgada que agregar un índice, y esto es
     * suficiente para que `getManualOverride`/`clearManualOverride`
     * filtren por household de verdad). Filas viejas backfillean a `""`
     * (quedan como si fueran globales — sin dato para saber a qué
     * household pertenecían).
     *
     * Nota de alcance: la clave primaria sigue siendo
     * `[base+quote+asOf+provider+quoteKind]`, así que dos households
     * escribiendo un override para el mismo par el mismo día TODAVÍA
     * pueden pisarse el uno al otro en el `put()` (colisión de escritura,
     * no de lectura) — cerrar eso del todo pide mover `householdId` a la
     * clave primaria, una migración más profunda que queda pendiente.
     */
    this.version(6)
      .stores({
        fxRates: "[base+quote+asOf+provider+quoteKind], [base+quote], [householdId+base+quote]",
      })
      .upgrade(async (tx) => {
        await tx
          .table("fxRates")
          .toCollection()
          .modify((row: FxRateRow) => {
            row.householdId = "";
          });
      });

    /**
     * C10 — `clientRev` estaba hardcodeado a `1` en el outbox de accounts/
     * categories/tags/payees/budgets/goals/recurringRules/households/
     * categorizationRules (todo salvo transactions): el versionado
     * optimista era ficticio, así que `detectRevisionConflict` nunca
     * podía detectar nada real. Se agrega la columna en las 9 tablas —
     * las filas existentes backfillean a 1 (mismo valor con el que ya
     * "nacían" antes, así que no hay salto raro en el próximo sync).
     */
    this.version(7)
      .stores({})
      .upgrade(async (tx) => {
        const tables = ["accounts", "categories", "tags", "payees", "budgets", "goals", "recurringRules", "households", "categorizationRules"];
        for (const name of tables) {
          await tx
            .table(name)
            .toCollection()
            .modify((row: { clientRev?: number }) => {
              row.clientRev = 1;
            });
        }
      });

    /**
     * C8/C9/C32 — el outbox se drenaba en orden de `status` (índice usado
     * por `where("status")`), no de llegada: una entrada vieja en
     * `"pending"` podía esperar detrás de una recién marcada `"failed"` si
     * el índice las intercalaba distinto. Ahora `listPending` itera la
     * tabla por PK (`++id`, monótono → FIFO real) y filtra en JS. Se suma
     * `nextAttemptAt` para el backoff exponencial con jitter; filas viejas
     * backfillean a `null` (elegibles de inmediato, mismo comportamiento
     * que tenían).
     */
    this.version(8)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table("outbox")
          .toCollection()
          .modify((row: OutboxEntryRow) => {
            row.nextAttemptAt = null;
          });
      });

    /**
     * Recurrentes v3 — `materialize.ts` necesita `db.transactions.where("recurringId")`
     * para la idempotencia del motor cliente (misma clave que el índice
     * único de Postgres, `recurring_id` + fecha). Solo agrega el índice;
     * no hay transform de datos.
     */
    this.version(9).stores({
      transactions:
        "id, householdId, accountId, categoryId, payeeId, [householdId+occurredAt], deletedAt, occurredAt, recurringId",
    });

    /**
     * Tanda 4 — tarjeta de crédito multi-moneda: `account_groups` es dueño
     * del límite/ciclo compartido, `accounts.accountGroupId` la referencia.
     * Índice nuevo en `accounts` para poder listar las cuentas de un grupo
     * sin escanear toda la tabla.
     */
    this.version(10).stores({
      accounts: "id, householdId, [householdId+archivedAt], currencyCode, deletedAt, accountGroupId",
      accountGroups: "id, householdId, deletedAt",
    });

    /**
     * Auditoría de outbox de inversiones — `trades` pasa a local-first
     * (antes escribía directo a Supabase). Hija de `portfolios`
     * (Patrón B): índice por `portfolioId`, no `householdId` — `portfolios`
     * no vive en Dexie todavía (ver la nota de `TradeRow` en `schema.ts`).
     * `instrumentId` indexado porque `positions.ts`/`lots.ts` filtran por
     * instrumento dentro de un portfolio.
     */
    this.version(11).stores({
      trades: "id, portfolioId, instrumentId, deletedAt, executedAt",
    });

    /**
     * Auditoría de rollover de presupuesto — `BudgetRow` suma
     * `rolloverSurplus`/`rolloverDeficit`/`rolloverSince` (ver
     * `src/lib/analytics/budget-rollover.ts` y la migración
     * `20260816090000_budget_rollover.sql`). Sin índice nuevo — nada lee
     * por esas columnas —, pero las filas de `budgets` ya guardadas en
     * IndexedDB no las tienen: sin este backfill quedarían `undefined` en
     * vez de `false`/`null` hasta el próximo hydrate completo, y
     * `BudgetRow` las declara no-opcionales.
     */
    this.version(12)
      .stores({})
      .upgrade(async (tx) => {
        await tx
          .table("budgets")
          .toCollection()
          .modify((budget: BudgetRow) => {
            budget.rolloverSurplus ??= false;
            budget.rolloverDeficit ??= false;
            budget.rolloverSince ??= null;
          });
      });

    /** #018 — tasa de tarjeta del día (`fx_overrides.scope = 'credit_card'`), local por hogar y día. */
    this.version(13).stores({
      fxCardOverrides: "id, householdId, [householdId+day]",
    });

    /**
     * Módulo Facturación (#066) — `invoices` e `invoicePartners`, más
     * `transactions.invoiceId` indexado (patas vivas de una factura, guarda de cobro doble).
     * Las filas viejas de `transactions` backfillean `invoiceId`/`invoiceLeg` a `null`
     * (`transactionFromRow` ya lo hace para las nuevas); no se pierde nada.
     */
    this.version(14)
      .stores({
        transactions:
          "id, householdId, accountId, categoryId, payeeId, [householdId+occurredAt], deletedAt, occurredAt, recurringId, invoiceId",
        invoices: "id, householdId, [householdId+status], accountId, partnerId, deletedAt",
        invoicePartners: "id, householdId, deletedAt",
      })
      .upgrade(async (tx) => {
        await tx
          .table("transactions")
          .toCollection()
          .modify((row: TransactionRow) => {
            row.invoiceId ??= null;
            row.invoiceLeg ??= null;
          });
      });

    /** #060 — overrides generales ya cerrados. Tabla nueva: la llena el próximo `syncFromServer`. */
    this.version(15).stores({
      fxClosedOverrides: "id, householdId",
    });
  }
}

let instance: PerzeDatabase | null = null;
let activeName = "perze";

/** Singleton — Dexie ya maneja una sola conexión física por nombre de DB. */
export function getDb(): PerzeDatabase {
  if (!instance) instance = new PerzeDatabase(activeName);
  return instance;
}

/** Solo para tests: fuerza una base fresca (con nombre propio) detrás del singleton. */
export function resetDbForTests(name: string): PerzeDatabase {
  activeName = name;
  instance = new PerzeDatabase(name);
  return instance;
}

/**
 * B4 — namespaced por usuario: `perze-${userId}` en vez de una sola base
 * `"perze"` compartida por cualquier cuenta que haya iniciado sesión en
 * este navegador. Sin esto, el usuario B ve todos los movimientos, cuentas
 * y saldos del usuario A que estuvo antes en el mismo perfil de navegador
 * (el gate de B1 pasa igual, porque hay household local), y el outbox
 * intenta empujar las filas de A bajo la sesión de B.
 *
 * Cierra la conexión anterior antes de abrir la nueva — Dexie no permite
 * dos `Dexie` abiertas al mismo nombre, pero sí varias bases distintas en
 * paralelo, así que esto es seguro incluso si algo todavía tiene una
 * referencia vieja de `instance` en un closure.
 */
export function switchToUserDb(userId: string): PerzeDatabase {
  const name = `perze-${userId}`;
  if (name === activeName && instance) return instance;
  instance?.close();
  activeName = name;
  instance = new PerzeDatabase(name);
  return instance;
}

/** De vuelta a la base anónima/demo (`"perze"`) — se usa después de `signOut()`. */
export function switchToAnonymousDb(): PerzeDatabase {
  if (activeName === "perze" && instance) return instance;
  instance?.close();
  activeName = "perze";
  instance = new PerzeDatabase("perze");
  return instance;
}

export function getActiveDbName(): string {
  return activeName;
}
