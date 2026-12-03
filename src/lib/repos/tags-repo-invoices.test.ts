import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { InvoiceRow } from "../db/schema";
import { tagsRepo } from "./tags-repo";

function invoice(id: string, clientTagId: string | null): InvoiceRow {
  return {
    id, householdId: "hh-1", status: "collected", number: id, clientTagId, issuedOn: "2026-12-01", accountId: "acc", currencyCode: "UYU", netAmount: 100n, taxRateBps: 0, taxAmount: 0n,
    taxOverridden: false, totalAmount: 100n, partnerId: null, partnerShareBps: null, partnerAmount: 0n, note: null, collectedAt: "2026-12-02T12:00:00.000Z", createdBy: "u",
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", deletedAt: null, clientRev: 3,
  };
}

describe("tagsRepo.remove — C08", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-tags-inv-${crypto.randomUUID()}`);
  });
  afterEach(async () => {
    await getDb().delete();
  });

  it("borrar un tag usado deja clientTagId = null en las facturas, sin encolar ni tocar clientRev", async () => {
    const used = await tagsRepo.create("hh-1", "Cliente A");
    const other = await tagsRepo.create("hh-1", "Cliente B");
    await getDb().invoices.bulkPut([invoice("i1", used.id), invoice("i2", other.id), invoice("i3", null)]);
    await getDb().outbox.clear();

    await tagsRepo.remove(used.id);

    const rows = await getDb().invoices.toArray();
    expect(rows.find((i) => i.id === "i1")).toMatchObject({ clientTagId: null, status: "collected", clientRev: 3 });
    expect(rows.find((i) => i.id === "i2")?.clientTagId).toBe(other.id);
    // Solo el delete del tag: la factura la confirma el pull (el servidor hace ON DELETE SET NULL).
    expect((await getDb().outbox.toArray()).map((e) => `${e.table}:${e.op}`)).toEqual(["tags:delete"]);
  });
});
