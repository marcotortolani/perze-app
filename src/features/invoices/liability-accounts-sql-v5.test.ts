import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERZE_UUID_NAMESPACE, partnerLiabilityId, taxLiabilityId } from "./liability-accounts";

/**
 * Réplica en JS, paso por paso, de `public.perze_uuid_v5` de
 * `supabase/migrations/20261204090000_invoicing_hardening.sql` (SHA-1 de namespace || nombre, 16 bytes,
 * versión en el byte 6 y variante en el byte 8). No corre SQL: fija que ese algoritmo da lo mismo que la
 * librería `uuid` que usa el cliente, y que la migración usa el mismo namespace.
 */
function sqlV5(name: string): string {
  const ns = Buffer.from(PERZE_UUID_NAMESPACE.replaceAll("-", ""), "hex");
  const h = createHash("sha1").update(Buffer.concat([ns, Buffer.from(name, "utf8")])).digest().subarray(0, 16);
  const b = Buffer.from(h);
  b[6] = (b[6]! & 15) | 80;
  b[8] = (b[8]! & 63) | 128;
  return b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

describe("perze_uuid_v5 (SQL) vs uuid v5 (cliente)", () => {
  it("el string del pasivo de impuestos se arma igual y da el mismo id", () => {
    expect(sqlV5("invoice-tax:hh-1:UYU")).toBe(taxLiabilityId("hh-1", "UYU"));
    expect(sqlV5("invoice-tax:hh-1:UYU")).toBe("e996c084-a15c-5d2a-992d-8956b94a8aa9");
  });

  it("el string del pasivo del socio se arma igual y da el mismo id", () => {
    expect(sqlV5("invoice-partner:p-1:UYU")).toBe(partnerLiabilityId("p-1", "UYU"));
    expect(sqlV5("invoice-partner:p-1:UYU")).toBe("0fb30388-666d-524f-8228-f4f2552c49c1");
  });

  it("con UUID reales (minúsculas, como los lee `uuid::text` en Postgres)", () => {
    const hh = "0192b0d4-7f3a-7c11-8a5e-3b2f1c9d4e60";
    expect(sqlV5(`invoice-tax:${hh}:USD`)).toBe(taxLiabilityId(hh, "USD"));
  });

  it("la migración usa el mismo namespace y los mismos prefijos que el cliente", () => {
    const sql = readFileSync("supabase/migrations/20261204090000_invoicing_hardening.sql", "utf8");
    expect(sql).toContain(PERZE_UUID_NAMESPACE);
    expect(sql).toContain("'invoice-tax:' || NEW.household_id::text || ':' || NEW.currency_code");
    expect(sql).toContain("'invoice-partner:' || p.id::text || ':' || NEW.currency_code");
  });
});
