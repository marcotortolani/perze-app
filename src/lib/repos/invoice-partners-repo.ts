import { getDb } from "../db/client";
import type { AccountRow, InvoicePartnerRow } from "../db/schema";
import { outbox } from "../offline/outbox";
import { isValidShareBps } from "@/features/invoices/invoice-math";
import { partnerLiabilityId } from "@/features/invoices/liability-accounts";
import { accountsRepo } from "./accounts-repo";
import { newId, nowIso } from "./ids";

export type InvoicePartnerErrorCode = "partnerNotFound" | "partnerBalanceNotZero" | "partnerHasPendingInvoices" | "invalidName" | "invalidShare";

/** `code` es la clave de `invoicing.errors.<code>`; `partnerName` rellena `{name}` de "Pagale lo pendiente a {name} primero". */
export class InvoicePartnerError extends Error {
  constructor(
    readonly code: InvoicePartnerErrorCode,
    readonly partnerName?: string
  ) {
    super(`Socio de factura: ${code}`);
    this.name = "InvoicePartnerError";
  }
}

export interface NewInvoicePartnerInput {
  householdId: string;
  name: string;
  /** Participación por defecto en bps; 5000 (50 %) si no viene. */
  defaultShareBps?: number;
  createdBy: string;
}

/**
 * Socios de Facturación (E7-2b, `plan-v2.md` § 3.3). No hay borrado: un socio con facturas es historia.
 * Se archiva, y solo si no se le debe nada (saldo 0 en todos sus pasivos).
 */
export const invoicePartnersRepo = {
  /** Vivos; los archivados solo si se piden (el selector de la factura no los ofrece). */
  async list(householdId: string, opts: { includeArchived?: boolean } = {}): Promise<InvoicePartnerRow[]> {
    const rows = await getDb().invoicePartners.where("householdId").equals(householdId).toArray();
    return rows.filter((p) => p.deletedAt === null && (opts.includeArchived === true || p.archivedAt === null)).sort((a, b) => a.name.localeCompare(b.name));
  },

  /** `null`, no `undefined` — TanStack Query no acepta que un `queryFn` resuelva `undefined`. */
  async get(id: string): Promise<InvoicePartnerRow | null> {
    return (await getDb().invoicePartners.get(id)) ?? null;
  },

  async create(input: NewInvoicePartnerInput): Promise<InvoicePartnerRow> {
    const name = input.name.trim();
    if (name === "") throw new InvoicePartnerError("invalidName");
    const defaultShareBps = input.defaultShareBps ?? 5000;
    if (!isValidShareBps(defaultShareBps)) throw new InvoicePartnerError("invalidShare");
    const db = getDb();
    const now = nowIso();
    const row: InvoicePartnerRow = {
      id: newId(),
      householdId: input.householdId,
      name,
      defaultShareBps,
      archivedAt: null,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      clientRev: 1,
    };
    await db.transaction("rw", db.invoicePartners, db.outbox, async () => {
      await db.invoicePartners.add(row);
      await outbox.enqueue({ table: "invoice_partners", op: "insert", entityId: row.id, payload: row, clientRev: row.clientRev });
    });
    return row;
  },

  async update(id: string, patch: { name?: string; defaultShareBps?: number }): Promise<InvoicePartnerRow> {
    const name = patch.name === undefined ? undefined : patch.name.trim();
    if (name === "") throw new InvoicePartnerError("invalidName");
    if (patch.defaultShareBps !== undefined && !isValidShareBps(patch.defaultShareBps)) throw new InvoicePartnerError("invalidShare");
    return writePartner(id, (existing) => ({ ...existing, ...(name !== undefined ? { name } : {}), ...(patch.defaultShareBps !== undefined ? { defaultShareBps: patch.defaultShareBps } : {}) }));
  },

  /**
   * Con facturas emitidas todavía sin cobrar → `partnerHasPendingInvoices` (cobrarlas o anularlas primero: cobrar
   * reactivaría el pasivo de un socio archivado). Saldo ≠ 0 en cualquiera de sus pasivos → `InvoicePartnerError("partnerBalanceNotZero")` sin escribir
   * nada (la UI propone "Pagale lo pendiente a {socio} primero"). Con saldo 0 se archivan el socio y sus pasivos.
   */
  async archive(id: string): Promise<InvoicePartnerRow> {
    const db = getDb();
    let result!: InvoicePartnerRow;
    await db.transaction("rw", db.invoicePartners, db.accounts, db.invoices, db.outbox, async () => {
      const existing = await db.invoicePartners.get(id);
      if (!existing || existing.deletedAt !== null) throw new InvoicePartnerError("partnerNotFound");
      const pending = await db.invoices.where("partnerId").equals(id).filter((i) => i.deletedAt === null && i.status === "issued").count();
      if (pending > 0) throw new InvoicePartnerError("partnerHasPendingInvoices", existing.name);
      const liabilities = await partnerLiabilities(existing);
      if (liabilities.some((a) => a.currentBalance !== 0n)) throw new InvoicePartnerError("partnerBalanceNotZero", existing.name);
      for (const account of liabilities) if (account.archivedAt === null) await accountsRepo.archive(account.id);
      result = await writePartner(id, (row) => ({ ...row, archivedAt: nowIso() }));
    });
    return result;
  },

  /** Desarchiva al socio. Sus pasivos se reactivan solos en el próximo cobro (`ensureLiabilityAccount`). */
  async unarchive(id: string): Promise<InvoicePartnerRow> {
    return writePartner(id, (existing) => ({ ...existing, archivedAt: null }));
  },

  /** Pasivos vivos del socio, uno por moneda. */
  async listLiabilities(partnerId: string): Promise<AccountRow[]> {
    const partner = await getDb().invoicePartners.get(partnerId);
    return partner ? partnerLiabilities(partner) : [];
  },
};

/** Cuentas `payable` del socio: el id v5 de cada una se deriva de (socio, moneda de la propia cuenta). */
async function partnerLiabilities(partner: InvoicePartnerRow): Promise<AccountRow[]> {
  const accounts = await getDb().accounts.where("householdId").equals(partner.householdId).toArray();
  return accounts.filter((a) => a.kind === "payable" && a.deletedAt === null && a.id === partnerLiabilityId(partner.id, a.currencyCode));
}

/** C4/C10 — lectura, `clientRev + 1` y outbox en la misma transacción. */
async function writePartner(id: string, mutate: (existing: InvoicePartnerRow) => InvoicePartnerRow): Promise<InvoicePartnerRow> {
  const db = getDb();
  let updated!: InvoicePartnerRow;
  await db.transaction("rw", db.invoicePartners, db.outbox, async () => {
    const existing = await db.invoicePartners.get(id);
    if (!existing || existing.deletedAt !== null) throw new InvoicePartnerError("partnerNotFound");
    updated = { ...mutate(existing), updatedAt: nowIso(), clientRev: existing.clientRev + 1 };
    await db.invoicePartners.put(updated);
    await outbox.enqueue({ table: "invoice_partners", op: "update", entityId: id, payload: updated, clientRev: updated.clientRev });
  });
  return updated;
}
