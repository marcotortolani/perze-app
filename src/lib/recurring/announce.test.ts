import { describe, expect, it } from "vitest";
import { selectRecurringAnnouncement, type AnnounceableRule, type AnnounceableTransaction } from "./announce";

function tx(overrides: Partial<AnnounceableTransaction> & Pick<AnnounceableTransaction, "id">): AnnounceableTransaction {
  return {
    source: "recurring",
    recurringId: "rule-1",
    createdAt: "2026-12-10T12:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

const ACTIVE: AnnounceableRule = { name: "Alquiler", archivedAt: null };
const ARCHIVED: AnnounceableRule = { name: "Monotributo Pau", archivedAt: "2026-10-20T09:22:00.000Z" };

const rules = (entries: Record<string, AnnounceableRule>) => new Map(Object.entries(entries));

describe("selectRecurringAnnouncement", () => {
  it("anuncia un movimiento recurrente vivo con el nombre de su regla", () => {
    const result = selectRecurringAnnouncement([tx({ id: "t1" })], rules({ "rule-1": ACTIVE }), null);
    expect(result).toEqual({ ids: ["t1"], singleName: "Alquiler" });
  });

  it("excluye movimientos con deletedAt", () => {
    const result = selectRecurringAnnouncement(
      [tx({ id: "t1", deletedAt: "2026-12-10T22:24:00.000Z" }), tx({ id: "t2" })],
      rules({ "rule-1": ACTIVE }),
      null,
    );
    expect(result).toEqual({ ids: ["t2"], singleName: "Alquiler" });
  });

  it("excluye movimientos de reglas archivadas", () => {
    const result = selectRecurringAnnouncement(
      [tx({ id: "t1", recurringId: "rule-archived" }), tx({ id: "t2" })],
      rules({ "rule-1": ACTIVE, "rule-archived": ARCHIVED }),
      null,
    );
    expect(result).toEqual({ ids: ["t2"], singleName: "Alquiler" });
  });

  it("excluye movimientos cuya regla no existe localmente o sin recurringId", () => {
    const result = selectRecurringAnnouncement(
      [tx({ id: "t1", recurringId: "rule-missing" }), tx({ id: "t2", recurringId: null })],
      rules({ "rule-1": ACTIVE }),
      null,
    );
    expect(result).toEqual({ ids: [], singleName: "" });
  });

  it("solo la regla archivada: no hay nada que anunciar", () => {
    const result = selectRecurringAnnouncement([tx({ id: "t1", recurringId: "rule-archived" })], rules({ "rule-archived": ARCHIVED }), null);
    expect(result).toEqual({ ids: [], singleName: "" });
  });

  it("ignora movimientos que no son source='recurring'", () => {
    const result = selectRecurringAnnouncement([tx({ id: "t1", source: "manual" })], rules({ "rule-1": ACTIVE }), null);
    expect(result).toEqual({ ids: [], singleName: "" });
  });

  it("con announcedAt solo anuncia lo creado después", () => {
    const result = selectRecurringAnnouncement(
      [tx({ id: "old", createdAt: "2026-12-01T00:00:00.000Z" }), tx({ id: "same", createdAt: "2026-12-05T00:00:00.000Z" }), tx({ id: "new", createdAt: "2026-12-06T00:00:00.000Z" })],
      rules({ "rule-1": ACTIVE }),
      "2026-12-05T00:00:00.000Z",
    );
    expect(result).toEqual({ ids: ["new"], singleName: "Alquiler" });
  });

  it("sin announcedAt (primer aviso) anuncia todo lo vivo, sin importar la fecha", () => {
    const result = selectRecurringAnnouncement(
      [tx({ id: "a", createdAt: "2020-01-01T00:00:00.000Z" }), tx({ id: "b", createdAt: "2026-12-06T00:00:00.000Z" })],
      rules({ "rule-1": ACTIVE }),
      null,
    );
    expect(result.ids).toEqual(["a", "b"]);
  });

  it("varios movimientos: sin nombre único", () => {
    const result = selectRecurringAnnouncement(
      [tx({ id: "a" }), tx({ id: "b", recurringId: "rule-2" })],
      rules({ "rule-1": ACTIVE, "rule-2": { name: "Luz", archivedAt: null } }),
      null,
    );
    expect(result).toEqual({ ids: ["a", "b"], singleName: "" });
  });
});
