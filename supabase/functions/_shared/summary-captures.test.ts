import { describe, expect, it } from "vitest";
import { matchCaptures, type CaptureRow } from "./summary-captures";

const AT = "2026-07-10T14:00:00+00:00";

const row = (amount_base: string | null, extra: { kind?: string; occurred_at?: string; category_id?: string | null } = {}) => ({
  kind: "expense",
  occurred_at: AT,
  category_id: "cat-1",
  ...extra,
  amount_base,
});

const capture = (extra: Partial<CaptureRow> = {}): CaptureRow => ({
  kind: "expense",
  occurred_at: AT,
  category_id: "cat-1",
  fx_rate: "1.000000000000",
  original_amount: "3800000",
  original_currency: "ARS",
  original_rate: null,
  ...extra,
});

const fields = { fxRate: "1.000000000000", originalAmount: "3800000", originalCurrency: "ARS", originalRate: null };

describe("matchCaptures", () => {
  it("completa la fila en 0 que corresponde a una captura, con los montos como string", () => {
    expect(matchCaptures([row("0")], [capture()])).toEqual([fields]);
  });

  it("dos capturas con la misma clave completan dos filas, cada una una sola vez", () => {
    const result = matchCaptures([row("0"), row("0")], [capture(), capture({ original_amount: "100" })]);
    expect(result).toEqual([fields, { ...fields, originalAmount: "100" }]);
  });

  it("una captura sin fx_rate no marca otra fila en 0 con la misma clave: la suya ya se cuenta por amount_base null", () => {
    expect(matchCaptures([row(null), row("0")], [capture({ fx_rate: null })])).toEqual([null, null]);
  });

  it("nunca agrega filas que la RPC no devolvió", () => {
    expect(matchCaptures([], [capture()])).toEqual([]);
  });

  it("no empareja si difiere el kind, el instante o la categoría", () => {
    const rows = [row("0", { kind: "income" }), row("0", { occurred_at: "2026-07-11T14:00:00+00:00" }), row("0", { category_id: null })];
    expect(matchCaptures(rows, [capture()])).toEqual([null, null, null]);
  });

  it("empareja filas sin categoría", () => {
    expect(matchCaptures([row("0", { category_id: null })], [capture({ category_id: null })])).toEqual([fields]);
  });

  it("deja igual las filas normales y las de amount_base null, sin gastar la captura en ellas", () => {
    expect(matchCaptures([row("500"), row(null), row("0")], [capture()])).toEqual([null, null, fields]);
  });

  it("no marca más filas que capturas", () => {
    expect(matchCaptures([row("0"), row("0")], [capture()])).toEqual([fields, null]);
  });
});
