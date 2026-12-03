import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { ConflictRecordRow, InvoicePartnerRow, InvoiceRow } from "../db/schema";
import { InvoicingConflictError, mergeKeepLocalInvoice, normalizeServerInvoiceRow } from "@/features/invoices/invoice-conflicts";
import { INVOICES_COLUMNS, INVOICE_PARTNERS_COLUMNS } from "../offline/sync-columns";
import { SYNC_TABLES } from "../offline/sync-config";
import { conflictsRepo } from "./conflicts-repo";

vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));

const HH = "hh-1";

const local: InvoiceRow = {
  id: "inv-1", householdId: HH, status: "issued", number: "A-1", clientTagId: null, issuedOn: "2026-12-01", accountId: "acc-1", currencyCode: "UYU", netAmount: 100_000n, taxRateBps: 2200,
  taxAmount: 22_001n, taxOverridden: true, totalAmount: 122_001n, partnerId: "p-1", partnerShareBps: 5000, partnerAmount: 50_000n, note: "mi nota", collectedAt: null, createdBy: "u",
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", deletedAt: null, clientRev: 2,
};

/** Fila del servidor con los montos como NÚMEROS JSON (lo que llega con `select("*")`). */
function serverRow(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "inv-1", household_id: HH, status: "collected", number: "A-1-srv", client_tag_id: null, issued_on: "2026-12-01", account_id: "acc-2", currency_code: "UYU", net_amount: 90_000, tax_rate_bps: 2200,
    tax_amount: 19_800, tax_overridden: false, total_amount: 109_800, partner_id: null, partner_share_bps: null, partner_amount: 0, note: "nota srv", collected_at: "2026-12-02T12:00:00.000Z",
    created_by: "u", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-02T12:00:00.000Z", deleted_at: null, client_rev: 5, ...over,
  };
}

function conflict(over: Partial<ConflictRecordRow> = {}): ConflictRecordRow {
  return { id: "c1", table: "invoices", entityId: "inv-1", localPayload: local as unknown as Record<string, unknown>, serverPayload: serverRow(), detectedAt: "2026-12-02T12:00:00.000Z", ...over };
}

describe("conflictos de facturas y socios", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-conflicts-inv-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("sync-config: el fetch del conflicto pide las columnas con ::text", () => {
    expect(SYNC_TABLES.invoices!.conflictColumns).toBe(INVOICES_COLUMNS);
    expect(SYNC_TABLES.invoice_partners!.conflictColumns).toBe(INVOICE_PARTNERS_COLUMNS);
    expect(INVOICES_COLUMNS).toContain("net_amount::text");
  });

  it("normalizeServerInvoiceRow: montos número → string; uno fuera del rango seguro se aborta", () => {
    expect(normalizeServerInvoiceRow(serverRow()).net_amount).toBe("90000");
    expect(normalizeServerInvoiceRow(serverRow({ net_amount: "90000" })).net_amount).toBe("90000");
    expect(() => normalizeServerInvoiceRow(serverRow({ net_amount: 2 ** 60 }))).toThrow(InvoicingConflictError);
  });

  it("keepServer con montos como número: adopta la fila con bigint y taxOverridden del servidor", async () => {
    await getDb().invoices.put(local);
    await getDb().conflicts.put(conflict({ serverPayload: serverRow({ tax_overridden: true, tax_amount: 19_801, total_amount: 109_801 }) }));
    await conflictsRepo.keepServer(conflict({ serverPayload: serverRow({ tax_overridden: true, tax_amount: 19_801, total_amount: 109_801 }) }));
    const row = await getDb().invoices.get("inv-1");
    expect(row).toMatchObject({ status: "collected", netAmount: 90_000n, taxAmount: 19_801n, totalAmount: 109_801n, partnerAmount: 0n, taxOverridden: true, clientRev: 5 });
    expect(typeof row!.netAmount).toBe("bigint");
    expect(await getDb().conflicts.count()).toBe(0);
  });

  it("keepLocal con el servidor sin cobrar: sube la local conservando bigint y taxOverridden, sobre la revisión del servidor", async () => {
    await getDb().invoices.put(local);
    await getDb().conflicts.put(conflict());
    await conflictsRepo.keepLocal(conflict({ serverPayload: serverRow({ status: "issued", collected_at: null }) }));
    const row = await getDb().invoices.get("inv-1");
    expect(row).toMatchObject({ taxAmount: 22_001n, taxOverridden: true, netAmount: 100_000n, clientRev: 6 });
    const [entry] = await getDb().outbox.toArray();
    expect(entry).toMatchObject({ table: "invoices", op: "update", clientRev: 6 });
    expect((entry!.payload as InvoiceRow).taxAmount).toBe(22_001n);
  });

  it("M1 — keepLocal con el servidor cobrado y el local no: bloqueado, sin escribir nada", async () => {
    await getDb().invoices.put(local);
    await getDb().conflicts.put(conflict());
    await expect(conflictsRepo.keepLocal(conflict())).rejects.toMatchObject({ name: "InvoicingConflictError", code: "keepLocalBlocked" });
    expect(await getDb().outbox.count()).toBe(0);
    expect(await getDb().conflicts.count()).toBe(1);
    expect((await getDb().invoices.get("inv-1"))?.status).toBe("issued");
  });

  it("M1 — si los dos están cobrados, solo número y nota salen del local; estado, montos, cuenta y collected_at del servidor", async () => {
    const localCollected: InvoiceRow = { ...local, status: "collected", collectedAt: "2026-12-01T12:00:00.000Z", number: "A-NUEVO", note: "nota local" };
    await getDb().invoices.put(localCollected);
    const c = conflict({ localPayload: localCollected as unknown as Record<string, unknown> });
    await getDb().conflicts.put(c);
    await conflictsRepo.keepLocal(c);
    const row = await getDb().invoices.get("inv-1");
    expect(row).toMatchObject({
      number: "A-NUEVO", note: "nota local",
      status: "collected", collectedAt: "2026-12-02T12:00:00.000Z", netAmount: 90_000n, taxAmount: 19_800n, totalAmount: 109_800n, partnerId: null, partnerAmount: 0n, accountId: "acc-2", currencyCode: "UYU", clientRev: 6,
    });
  });

  it("mergeKeepLocalInvoice es puro: servidor sin cobrar → la local tal cual", () => {
    expect(mergeKeepLocalInvoice(local, { ...local, status: "void" })).toBe(local);
  });

  it("B4 — un conflicto cuyo id u hogar no coinciden aborta sin escribir", async () => {
    await getDb().invoices.put(local);
    for (const bad of [
      conflict({ entityId: "otra" }),
      conflict({ serverPayload: serverRow({ id: "otra" }) }),
      conflict({ serverPayload: serverRow({ household_id: "hh-ajeno" }) }),
      conflict({ localPayload: { ...local, householdId: "hh-ajeno" } as unknown as Record<string, unknown> }),
      conflict({ localPayload: { ...local, id: "otra" } as unknown as Record<string, unknown> }),
    ]) {
      await expect(conflictsRepo.keepServer(bad)).rejects.toMatchObject({ code: "conflictMismatch" });
      await expect(conflictsRepo.keepLocal(bad)).rejects.toMatchObject({ code: "conflictMismatch" });
    }
    expect(await getDb().invoices.get("inv-1")).toEqual(local);
    expect(await getDb().outbox.count()).toBe(0);
  });

  it("B4 — también contra la fila local: si el hogar de la fila no es el del conflicto, aborta", async () => {
    await getDb().invoices.put({ ...local, householdId: "hh-otro" });
    await expect(conflictsRepo.keepServer(conflict())).rejects.toMatchObject({ code: "conflictMismatch" });
  });

  describe("invoice_partners", () => {
    const partner: InvoicePartnerRow = { id: "p-1", householdId: HH, name: "Socio", defaultShareBps: 5000, archivedAt: null, createdBy: "u", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", deletedAt: null, clientRev: 1 };
    const serverPartner = { id: "p-1", household_id: HH, name: "Socio (srv)", default_share_bps: 4000, archived_at: null, created_by: "u", created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-02T00:00:00.000Z", deleted_at: null, client_rev: 4 };
    const pc = (over: Partial<ConflictRecordRow> = {}): ConflictRecordRow => ({ id: "c2", table: "invoice_partners", entityId: "p-1", localPayload: partner as unknown as Record<string, unknown>, serverPayload: serverPartner, detectedAt: "2026-12-02T00:00:00.000Z", ...over });

    it("listInvoicingForHousehold, keepServer y keepLocal", async () => {
      await getDb().invoicePartners.put(partner);
      await getDb().conflicts.bulkPut([pc(), conflict()]);
      expect((await conflictsRepo.listInvoicingForHousehold(HH)).map((c) => c.id).sort()).toEqual(["c1", "c2"]);

      await conflictsRepo.keepServer(pc());
      expect(await getDb().invoicePartners.get("p-1")).toMatchObject({ name: "Socio (srv)", defaultShareBps: 4000, clientRev: 4 });

      await getDb().invoicePartners.put(partner);
      await getDb().conflicts.put(pc());
      await conflictsRepo.keepLocal(pc());
      expect(await getDb().invoicePartners.get("p-1")).toMatchObject({ name: "Socio", clientRev: 5 });
      expect((await getDb().outbox.toArray()).map((e) => `${e.table}:${e.op}:${e.clientRev}`)).toEqual(["invoice_partners:update:5"]);
    });

    it("B4 — hogar o id que no coinciden: aborta", async () => {
      await getDb().invoicePartners.put(partner);
      await expect(conflictsRepo.keepServer(pc({ serverPayload: { ...serverPartner, household_id: "hh-ajeno" } }))).rejects.toMatchObject({ code: "conflictMismatch" });
      expect((await getDb().invoicePartners.get("p-1"))?.name).toBe("Socio");
    });
  });
});
