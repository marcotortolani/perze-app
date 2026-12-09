import { getDb } from "../db/client";
import type { AccountRow, HouseholdRole, HouseholdRow, InvoiceRow, InvoiceStatus, TransactionRow } from "../db/schema";
import { outbox } from "../offline/outbox";
import { money } from "../money/money";
import { resolveFxForAccountCurrency, type ResolvedFx } from "@/features/capture/save-transaction";
import { buildCollection, describeLegDifferences, diffLegs, planLegs, toCollectableInvoice, type CollectableInvoice, type LegDifference, type LegDifferenceRow, type LiabilityIds } from "@/features/invoices/collection";
import { InvoiceError, UndoCollectNotAllowedError } from "@/features/invoices/invoice-errors";
import { ensureInvoiceIncomeCategory } from "@/features/invoices/ensure-invoice-income-category";
import {
  InvalidTaxOverrideError,
  computeInvoiceAmounts,
  deriveDraftOrIssued,
  hasMinimumForDraft,
  isValidShareBps,
  isValidTaxRateBps,
  missingForIssue,
} from "@/features/invoices/invoice-math";
import { ensureLiabilityAccount, partnerLiabilityId, taxLiabilityId } from "@/features/invoices/liability-accounts";
import { localDayIso } from "../dates/today";
import { newId, nowIso, todayIso } from "./ids";
import { INVOICE_OP, transactionsRepo } from "./transactions-repo";
import { transactionTagsRepo } from "./transaction-tags-repo";

// Los errores tipados viven aparte (`invoice-errors.ts`) para que las pantallas de movimientos los mapeen sin
// arrastrar este repo al cliente con el módulo apagado; se reexportan para no mover a nadie.
export { InvoiceError, UndoCollectNotAllowedError, type InvoiceErrorCode } from "@/features/invoices/invoice-errors";

export interface InvoiceActor {
  userId: string;
  role: HouseholdRole;
}

/**
 * Coincide con `tx_update` (solo su autor o un owner/admin editan la pata): la base ya lo impone, y
 * el cliente lo valida ANTES de escribir para no dejar un deshacer a medias que el servidor rechace.
 * Sin patas vivas no hay nada que proteger (reparar una factura rota).
 */
export function canUndoCollect(legs: readonly Pick<TransactionRow, "createdBy">[], actor: InvoiceActor): boolean {
  if (actor.role === "viewer") return false;
  if (actor.role === "owner" || actor.role === "admin") return true;
  return legs.every((l) => l.createdBy === actor.userId);
}

/** Textos ya localizados que el cobro escribe en las filas (el repo no importa `next-intl`). */
export interface InvoiceLabels {
  incomeCategoryName: string;
  taxLiabilityName: string;
  partnerLiabilityName: (partnerName: string) => string;
  legNote: (invoiceNumber: string) => string;
}

export interface InvoiceInput {
  number: string | null;
  clientTagId: string | null;
  issuedOn: string | null;
  accountId: string | null;
  /** Moneda de la factura; con cuenta tiene que ser la de la cuenta. Sin indicar, sale de la cuenta. */
  currencyCode?: string | null | undefined;
  netAmount: bigint | null;
  taxRateBps: number | null;
  /** Impuesto corregido a mano (>= 0), o `null` si rige el calculado. */
  taxOverride: bigint | null;
  partnerId: string | null;
  partnerShareBps: number | null;
  note: string | null;
}

export interface CollectParams {
  household: HouseholdRow;
  /** Quien cobra: autor de las patas. */
  userId: string;
  /** YYYY-MM-DD. */
  collectedOn: string;
  /** Otra cuenta de cobro, de la MISMA moneda de la factura. Por defecto, la de la factura. */
  accountId?: string;
  labels: InvoiceLabels;
}

export interface RedoCollectParams {
  household: HouseholdRow;
  actor: InvoiceActor;
  labels: InvoiceLabels;
}

export interface InvoiceLegsCheck {
  consistent: boolean;
  differences: LegDifference[];
  /** Cada diferencia con el monto esperado y el actual, para el aviso de "Rehacer cobro". */
  rows: LegDifferenceRow[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "Ahora" si el cobro es hoy; si no, mediodía UTC del día elegido (CLAUDE.md: nunca medianoche UTC). */
function occurredAtFor(collectedOn: string): string {
  return collectedOn === todayIso() ? new Date().toISOString() : `${collectedOn}T12:00:00.000Z`;
}

/**
 * El FX congelado de las patas ya cobradas, si lo tienen: el rate de un movimiento del pasado no se
 * recalcula. `undefined` (sin patas o sin cotización, `pending`) deja que se resuelva de nuevo.
 */
function frozenFxOf(legs: readonly TransactionRow[]): ResolvedFx | undefined {
  const leg = legs.find((l) => l.fxRate !== null);
  if (!leg) return undefined;
  return { fxRate: leg.fxRate, fxSource: leg.fxSource, fxProvider: leg.fxProvider, fxQuoteKind: leg.fxQuoteKind, fxResolvedAt: leg.fxResolvedAt, amountBase: null };
}

/** Patas vivas de una factura, por el índice `invoiceId`. */
async function liveLegs(invoiceId: string): Promise<TransactionRow[]> {
  const rows = await getDb().transactions.where("invoiceId").equals(invoiceId).toArray();
  return rows.filter((t) => t.deletedAt === null);
}

/**
 * Reglas de la base sobre la cuenta de cobro, espejadas en el cliente: del hogar, compartida
 * (`invoices_insert/update`), y de la que sale la moneda (trigger). Además, gastable (no un pasivo) y,
 * con `checkArchived`, no archivada.
 */
function assertAccountUsable(account: AccountRow | undefined, householdId: string, checkArchived: boolean): asserts account is AccountRow {
  if (!account || account.deletedAt !== null || account.householdId !== householdId) throw new InvoiceError("accountNotFound");
  if (account.kind === "payable") throw new InvoiceError("accountNotSpendable");
  if (account.visibility !== "household") throw new InvoiceError("accountNotShared");
  if (checkArchived && account.archivedAt !== null) throw new InvoiceError("accountArchived");
}

/** Valida el input y arma la fila resultante (estado y montos derivados). Lee Dexie; no escribe. */
async function buildRow(base: InvoiceRow | null, householdId: string, createdBy: string, input: InvoiceInput): Promise<InvoiceRow> {
  const db = getDb();
  const number = input.number === null || input.number.trim() === "" ? null : input.number.trim();
  const note = input.note === null || input.note.trim() === "" ? null : input.note.trim();
  if (input.netAmount !== null && input.netAmount <= 0n) throw new InvoiceError("invalidAmount");
  if (input.taxOverride !== null && input.taxOverride < 0n) throw new InvalidTaxOverrideError();
  if (input.taxRateBps !== null && !isValidTaxRateBps(input.taxRateBps)) throw new InvoiceError("invalidAmount");
  // Socio y % se eligen juntos (CHECK `invoice_partner_pair`, también en borrador).
  if ((input.partnerId === null) !== (input.partnerShareBps === null)) throw new InvoiceError("invalidPartnerShare");
  if (input.partnerShareBps !== null && !isValidShareBps(input.partnerShareBps)) throw new InvoiceError("invalidPartnerShare");
  if (!hasMinimumForDraft({ number, clientTagId: input.clientTagId, netAmount: input.netAmount })) throw new InvoiceError("draftEmpty");

  let currencyCode: string | null = input.currencyCode ?? null;
  if (input.accountId !== null) {
    const account = await db.accounts.get(input.accountId);
    assertAccountUsable(account, householdId, input.accountId !== base?.accountId);
    // La cuenta y la factura van en la misma moneda (trigger `invoices_currency_matches`).
    if (currencyCode !== null && currencyCode !== account.currencyCode) throw new InvoiceError("currencyMismatch");
    currencyCode = account.currencyCode;
  } else {
    // Sin cuenta ni moneda en el input, un borrador conserva la moneda que ya tenía (no se pisa a null).
    currencyCode ??= base?.currencyCode ?? null;
  }
  if (input.clientTagId !== null && input.clientTagId !== base?.clientTagId) {
    const tag = await db.tags.get(input.clientTagId);
    if (!tag || tag.householdId !== householdId) throw new InvoiceError("tagNotFound");
  }
  if (input.partnerId !== null) {
    const partner = await db.invoicePartners.get(input.partnerId);
    if (!partner || partner.deletedAt !== null || partner.householdId !== householdId) throw new InvoiceError("partnerNotFound");
    if (partner.archivedAt !== null && input.partnerId !== base?.partnerId) throw new InvoiceError("partnerArchived");
  }

  const amounts = computeInvoiceAmounts({
    netAmount: input.netAmount,
    taxRateBps: input.taxRateBps,
    taxOverride: input.taxOverride,
    partnerId: input.partnerId,
    partnerShareBps: input.partnerShareBps,
  });
  const status: InvoiceStatus = deriveDraftOrIssued({
    number,
    clientTagId: input.clientTagId,
    issuedOn: input.issuedOn,
    accountId: input.accountId,
    netAmount: input.netAmount,
    taxRateBps: input.taxRateBps,
    partnerId: input.partnerId,
    partnerShareBps: input.partnerShareBps,
  }, base?.status === "issued");
  const now = nowIso();
  return {
    id: base?.id ?? newId(),
    householdId,
    status,
    number,
    clientTagId: input.clientTagId,
    issuedOn: input.issuedOn,
    accountId: input.accountId,
    currencyCode,
    netAmount: input.netAmount,
    taxRateBps: input.taxRateBps,
    taxAmount: amounts.taxAmount,
    taxOverridden: amounts.taxOverridden,
    totalAmount: amounts.totalAmount,
    partnerId: input.partnerId,
    partnerShareBps: input.partnerShareBps,
    partnerAmount: input.partnerId === null ? 0n : amounts.partnerAmount,
    note,
    collectedAt: null,
    createdBy: base?.createdBy ?? createdBy,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
    clientRev: base ? base.clientRev + 1 : 1,
  };
}

/** C4 — `put` + outbox en la misma transacción (el caller ya declaró `invoices` y `outbox`). */
async function putInvoice(row: InvoiceRow, op: "insert" | "update"): Promise<void> {
  await getDb().invoices.put(row);
  await outbox.enqueue({ table: "invoices", op, entityId: row.id, payload: row, clientRev: row.clientRev });
}

/** Patch de una factura existente: `clientRev + 1` y `updatedAt` siempre. */
async function patchInvoice(existing: InvoiceRow, patch: Partial<InvoiceRow>): Promise<InvoiceRow> {
  const updated: InvoiceRow = { ...existing, ...patch, updatedAt: nowIso(), clientRev: existing.clientRev + 1 };
  await putInvoice(updated, "update");
  return updated;
}

interface PreparedCollection {
  invoice: CollectableInvoice;
  fx: ResolvedFx;
  ids: LiabilityIds;
  partnerName: string | null;
  countryCode: string | null;
}

/**
 * Todo lo que NO puede correr dentro de la transacción Dexie del cobro (la resolución de FX, que lee
 * otras tablas y puede ir a caché/red). Además valida la factura y las cuentas antes de abrirla.
 */
async function prepareCollection(
  row: InvoiceRow,
  params: { household: HouseholdRow; userId: string; labels: InvoiceLabels; accountId?: string | undefined; dateIso: string; fx?: ResolvedFx | undefined }
): Promise<PreparedCollection> {
  const db = getDb();
  const collectable = toCollectableInvoice(row);
  // Sin cliente sí se puede cobrar: borrar el tag deja la factura emitida "Sin cliente" (C08).
  if (!collectable || missingForIssue(row).some((m) => m !== "client")) throw new InvoiceError("incomplete");
  let invoice = collectable;

  if (params.accountId !== undefined && params.accountId !== invoice.accountId) {
    const other = await db.accounts.get(params.accountId);
    assertAccountUsable(other, invoice.householdId, true);
    if (other.currencyCode !== invoice.currencyCode) throw new InvoiceError("currencyMismatch");
    invoice = { ...invoice, accountId: other.id };
  }
  const account = await db.accounts.get(invoice.accountId);
  assertAccountUsable(account, invoice.householdId, true);

  let partnerName: string | null = null;
  if (invoice.partnerId !== null) {
    const partner = await db.invoicePartners.get(invoice.partnerId);
    if (!partner || partner.deletedAt !== null) throw new InvoiceError("partnerNotFound");
    // Cobrar reactivaría el pasivo de un socio archivado: se pide desarchivarlo primero.
    if (partner.archivedAt !== null) throw new InvoiceError("partnerArchived");
    partnerName = partner.name;
  }

  // `params.fx`: "Rehacer" reusa el rate ya congelado de las patas viejas (el rate no se recalcula, CLAUDE.md).
  const fx = params.fx ?? (await resolveFxForAccountCurrency(params.household, invoice.currencyCode, money(invoice.totalAmount, invoice.currencyCode), params.dateIso));
  const ids: LiabilityIds = {
    tax: taxLiabilityId(invoice.householdId, invoice.currencyCode),
    partner: invoice.partnerId === null ? null : partnerLiabilityId(invoice.partnerId, invoice.currencyCode),
  };
  return { invoice, fx, ids, partnerName, countryCode: account.countryCode };
}

/**
 * Escribe categoría, pasivos, patas y tags. Debe correr dentro de la transacción del cobro (accounts, categories,
 * transactions, transactionTags, outbox): los repos se anidan, no abren nada nuevo.
 */
async function writeLegs(prepared: PreparedCollection, params: { household: HouseholdRow; userId: string; labels: InvoiceLabels; occurredAt: string }): Promise<TransactionRow[]> {
  const { invoice, ids, fx, partnerName, countryCode } = prepared;
  const { household, userId, labels, occurredAt } = params;
  // La categoría "Facturación" se crea adentro de la transacción (solo toca Dexie): si el cobro falla, no queda.
  const incomeCategoryId = invoice.netAmount - invoice.partnerAmount > 0n ? (await ensureInvoiceIncomeCategory({ household, userId, label: labels.incomeCategoryName })).id : null;
  const built = buildCollection({ invoice, ids, baseCurrency: household.baseCurrency, fx, createdBy: userId, occurredAt, incomeCategoryId, note: labels.legNote(invoice.number) });

  // Los pasivos van antes que las patas: crear la pata mueve el saldo de la cuenta y esa cuenta tiene que existir.
  if (built.some((l) => l.leg === "tax")) {
    await ensureLiabilityAccount({ id: ids.tax, householdId: invoice.householdId, ownerId: userId, name: labels.taxLiabilityName, currencyCode: invoice.currencyCode, countryCode });
  }
  if (built.some((l) => l.leg === "partner") && ids.partner !== null && partnerName !== null) {
    await ensureLiabilityAccount({ id: ids.partner, householdId: invoice.householdId, ownerId: userId, name: labels.partnerLiabilityName(partnerName), currencyCode: invoice.currencyCode, countryCode });
  }

  const created: TransactionRow[] = [];
  for (const leg of built) {
    const tx = await transactionsRepo.create(leg.input);
    if (leg.tagIds.length > 0) await transactionTagsRepo.setForTransaction(tx.id, leg.tagIds);
    created.push(tx);
  }
  return created;
}

async function requireInvoice(id: string): Promise<InvoiceRow> {
  const row = await getDb().invoices.get(id);
  if (!row || row.deletedAt !== null) throw new InvoiceError("notFound");
  return row;
}

/**
 * Facturas (E7-2b, `plan-v2.md` § 3.1 y § 3.4). Cobrar, deshacer, rehacer y reescribir la nota de
 * las patas corren en UNA transacción Dexie con el outbox; las patas se tocan solo con `INVOICE_OP`.
 */
export const invoicesRepo = {
  /** Vivas (no borradas), más nuevas primero. */
  async list(householdId: string, filters: { status?: InvoiceStatus } = {}): Promise<InvoiceRow[]> {
    const rows = await getDb().invoices.where("householdId").equals(householdId).toArray();
    return rows
      .filter((i) => i.deletedAt === null && (filters.status === undefined || i.status === filters.status))
      .sort((a, b) => (a.issuedOn ?? a.createdAt.slice(0, 10)) < (b.issuedOn ?? b.createdAt.slice(0, 10)) ? 1 : -1);
  },

  /** `null`, no `undefined` — TanStack Query no acepta que un `queryFn` resuelva `undefined`. */
  async get(id: string): Promise<InvoiceRow | null> {
    return (await getDb().invoices.get(id)) ?? null;
  },

  /** Patas vivas (generadas) de la factura. */
  listLegs: liveLegs,

  /**
   * ¿Hay facturas (no borradas) que cobran en esta cuenta? #069 lo usa para bloquear pasar a privada una
   * cuenta con facturas: el `EXISTS` de `invoices_update` fallaría con 42501 para los demás miembros.
   */
  async hasInvoicesForAccount(accountId: string): Promise<boolean> {
    const rows = await getDb().invoices.where("accountId").equals(accountId).toArray();
    return rows.some((i) => i.deletedAt === null);
  },

  /** Alta. El estado (borrador o emitida) se deriva de la completitud. */
  async create(householdId: string, createdBy: string, input: InvoiceInput): Promise<InvoiceRow> {
    const db = getDb();
    const row = await buildRow(null, householdId, createdBy, input);
    await db.transaction("rw", db.invoices, db.outbox, async () => putInvoice(row, "insert"));
    return row;
  },

  /**
   * Edición. Borrador/emitida: se revalida todo y el estado se rederiva. Cobrada: solo número y nota (los
   * demás campos son lo que generó las patas) y, si cambia el número, la nota de las patas se reescribe en
   * la misma operación (C19). Anulada: no se edita.
   */
  async update(id: string, input: InvoiceInput, labels: Pick<InvoiceLabels, "legNote">): Promise<InvoiceRow> {
    const db = getDb();
    const existing = await requireInvoice(id);
    if (existing.status === "void") throw new InvoiceError("invalidStatus");

    if (existing.status === "collected") {
      const number = input.number === null || input.number.trim() === "" ? null : input.number.trim();
      const note = input.note === null || input.note.trim() === "" ? null : input.note.trim();
      if (number === null) throw new InvoiceError("incomplete");
      const same =
        input.clientTagId === existing.clientTagId &&
        input.issuedOn === existing.issuedOn &&
        input.accountId === existing.accountId &&
        input.netAmount === existing.netAmount &&
        input.taxRateBps === existing.taxRateBps &&
        input.partnerId === existing.partnerId &&
        input.partnerShareBps === existing.partnerShareBps &&
        (input.taxOverride === null ? !existing.taxOverridden : input.taxOverride === existing.taxAmount);
      if (!same) throw new InvoiceError("collectedLocked");
      let updated!: InvoiceRow;
      await db.transaction("rw", db.invoices, db.transactions, db.accounts, db.outbox, async () => {
        const fresh = await requireInvoice(id);
        updated = await patchInvoice(fresh, { number, note });
        if (number !== fresh.number) {
          for (const leg of await liveLegs(id)) await transactionsRepo.update(leg.id, { note: labels.legNote(number) }, { invoiceOp: INVOICE_OP });
        }
      });
      return updated;
    }

    const row = await buildRow(existing, existing.householdId, existing.createdBy, input);
    await db.transaction("rw", db.invoices, db.outbox, async () => putInvoice(row, "update"));
    return row;
  },

  /** Solo borrador y anulada se eliminan (misma regla que `canDeleteInvoice`): una emitida se anula primero y una cobrada deshace el cobro. Reversible con `restore`. */
  async softDelete(id: string): Promise<void> {
    const db = getDb();
    await db.transaction("rw", db.invoices, db.outbox, async () => {
      const existing = await requireInvoice(id);
      if (existing.status !== "draft" && existing.status !== "void") throw new InvoiceError("invalidStatus");
      await patchInvoice(existing, { deletedAt: nowIso() });
    });
  },

  /** Deshacer del borrado. */
  async restore(id: string): Promise<void> {
    const db = getDb();
    await db.transaction("rw", db.invoices, db.outbox, async () => {
      const existing = await db.invoices.get(id);
      if (!existing || existing.deletedAt === null) throw new InvoiceError("notFound");
      await patchInvoice(existing, { deletedAt: null });
    });
  },

  /** `issued → void`. Una cobrada primero se deshace. */
  async markVoid(id: string): Promise<InvoiceRow> {
    const db = getDb();
    let updated!: InvoiceRow;
    await db.transaction("rw", db.invoices, db.outbox, async () => {
      const existing = await requireInvoice(id);
      // Una cobrada tiene patas vivas: se propone la salida (deshacer el cobro) en vez de un "estado inválido" genérico.
      if (existing.status === "collected") throw new InvoiceError("voidCollected");
      if (existing.status !== "issued") throw new InvoiceError("invalidStatus");
      updated = await patchInvoice(existing, { status: "void" });
    });
    return updated;
  },

  /** `void → issued` (deshacer la anulación). */
  async unvoid(id: string): Promise<InvoiceRow> {
    const db = getDb();
    let updated!: InvoiceRow;
    await db.transaction("rw", db.invoices, db.outbox, async () => {
      const existing = await requireInvoice(id);
      if (existing.status !== "void") throw new InvoiceError("invalidStatus");
      updated = await patchInvoice(existing, { status: "issued" });
    });
    return updated;
  },

  /**
   * "Se cobró": genera las tres patas y deja la factura `collected`, todo en UNA transacción Dexie con el
   * outbox. Guardas antes de escribir: factura emitida y completa, cuenta compartida y no archivada, sin
   * patas vivas locales. El FX se resuelve afuera (sin cotización: `pending`, nunca rate 1).
   */
  async collect(invoiceId: string, params: CollectParams): Promise<{ invoice: InvoiceRow; legs: TransactionRow[] }> {
    const { collectedOn } = params;
    if (!DATE_RE.test(collectedOn)) throw new InvoiceError("invalidDate");
    const db = getDb();
    const existing = await requireInvoice(invoiceId);
    if (existing.status !== "issued") throw new InvoiceError("invalidStatus");
    const occurredAt = occurredAtFor(collectedOn);
    const prepared = await prepareCollection(existing, { ...params, dateIso: collectedOn });

    let result!: { invoice: InvoiceRow; legs: TransactionRow[] };
    await db.transaction("rw", [db.accounts, db.categories, db.transactions, db.transactionTags, db.invoices, db.outbox], async () => {
      const fresh = await requireInvoice(invoiceId);
      // Otro cobro o edición ganó la carrera entre la lectura de afuera y esta transacción.
      if (fresh.status !== "issued" || fresh.clientRev !== existing.clientRev) throw new InvoiceError("invalidStatus");
      if ((await liveLegs(invoiceId)).length > 0) throw new InvoiceError("alreadyCollected");
      const legs = await writeLegs(prepared, { household: params.household, userId: params.userId, labels: params.labels, occurredAt });
      const invoice = await patchInvoice(fresh, { status: "collected", collectedAt: occurredAt, accountId: prepared.invoice.accountId });
      result = { invoice, legs };
    });
    return result;
  },

  /**
   * C11 (opción A) — valida el permiso ANTES de escribir: `UndoCollectNotAllowedError` sin una sola
   * escritura. Con permiso, soft-borra las patas (con `INVOICE_OP`) y la factura vuelve a `issued`.
   */
  async undoCollect(invoiceId: string, actor: InvoiceActor): Promise<InvoiceRow> {
    const db = getDb();
    let updated!: InvoiceRow;
    await db.transaction("rw", db.accounts, db.transactions, db.invoices, db.outbox, async () => {
      const fresh = await requireInvoice(invoiceId);
      if (fresh.status !== "collected") throw new InvoiceError("invalidStatus");
      const legs = await liveLegs(invoiceId);
      if (!canUndoCollect(legs, actor)) throw new UndoCollectNotAllowedError([...new Set(legs.map((l) => l.createdBy))]);
      for (const leg of legs) await transactionsRepo.softDelete(leg.id, { invoiceOp: INVOICE_OP });
      updated = await patchInvoice(fresh, { status: "issued", collectedAt: null });
    });
    return updated;
  },

  /** ¿Las patas vivas son las que la factura esperaría? Vacío de diferencias = consistente. */
  async checkLegs(invoiceId: string): Promise<InvoiceLegsCheck> {
    const invoice = await requireInvoice(invoiceId);
    const collectable = toCollectableInvoice(invoice);
    if (invoice.status !== "collected" || !collectable || invoice.collectedAt === null) return { consistent: true, differences: [], rows: [] };
    const ids: LiabilityIds = {
      tax: taxLiabilityId(collectable.householdId, collectable.currencyCode),
      partner: collectable.partnerId === null ? null : partnerLiabilityId(collectable.partnerId, collectable.currencyCode),
    };
    const expected = planLegs(collectable, ids, invoice.collectedAt);
    const live = await liveLegs(invoiceId);
    const differences = diffLegs(expected, live);
    return { consistent: differences.length === 0, differences, rows: describeLegDifferences(differences, expected, live) };
  },

  /**
   * "Rehacer cobro" cuando `checkLegs` detecta que las patas cambiaron: deshacer + cobrar con la fecha
   * original, en UNA transacción, con la misma regla de permiso que `undoCollect`.
   */
  async redoCollect(invoiceId: string, params: RedoCollectParams): Promise<{ invoice: InvoiceRow; legs: TransactionRow[] }> {
    const db = getDb();
    const existing = await requireInvoice(invoiceId);
    if (existing.status !== "collected" || existing.collectedAt === null) throw new InvoiceError("invalidStatus");
    const occurredAt = existing.collectedAt;
    // El permiso se valida ANTES de cualquier efecto (la categoría "Facturación" se puede crear en `prepareCollection`).
    const oldLegs = await liveLegs(invoiceId);
    if (!canUndoCollect(oldLegs, params.actor)) throw new UndoCollectNotAllowedError([...new Set(oldLegs.map((l) => l.createdBy))]);
    const prepared = await prepareCollection(
      { ...existing, status: "issued" },
      { household: params.household, userId: params.actor.userId, labels: params.labels, dateIso: localDayIso(occurredAt), fx: frozenFxOf(oldLegs) }
    );

    let result!: { invoice: InvoiceRow; legs: TransactionRow[] };
    await db.transaction("rw", [db.accounts, db.categories, db.transactions, db.transactionTags, db.invoices, db.outbox], async () => {
      const fresh = await requireInvoice(invoiceId);
      if (fresh.status !== "collected" || fresh.clientRev !== existing.clientRev) throw new InvoiceError("invalidStatus");
      const old = await liveLegs(invoiceId);
      // Revalidado adentro: entre la lectura de afuera y esta transacción pudieron cambiar las patas.
      if (!canUndoCollect(old, params.actor)) throw new UndoCollectNotAllowedError([...new Set(old.map((l) => l.createdBy))]);
      for (const leg of old) await transactionsRepo.softDelete(leg.id, { invoiceOp: INVOICE_OP });
      const legs = await writeLegs(prepared, { household: params.household, userId: params.actor.userId, labels: params.labels, occurredAt });
      const invoice = await patchInvoice(fresh, {});
      result = { invoice, legs };
    });
    return result;
  },
};

