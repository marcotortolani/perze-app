import { describe, expect, it } from "vitest";
import { LIABILITY_ACCOUNT_KINDS } from "@/lib/analytics/balances";
import { invertRate, parseRate } from "@/lib/fx/rate";
import {
  canonicalCardOverride,
  cardOverrideFromSave,
  isCardOverrideInUse,
  captureScopeFor,
  pickCardOverride,
  shouldShowCardRateNotice,
} from "./card-rate-override";
import type { FxCardOverrideRow } from "@/lib/db/schema";

const row = (over: Partial<FxCardOverrideRow> & Pick<FxCardOverrideRow, "id" | "rate">): FxCardOverrideRow => ({
  householdId: "h1",
  base: "USD",
  quote: "UYU",
  day: "2026-11-20",
  createdAt: "2026-11-20T10:00:00.000Z",
  voided: false,
  ...over,
});

describe("pickCardOverride", () => {
  it("gana el último por created_at (con Date.parse) y después por id", () => {
    const rows = [
      row({ id: "a", rate: parseRate("41"), createdAt: "2026-11-20T10:00:00.500Z" }),
      row({ id: "b", rate: parseRate("42"), createdAt: "2026-11-20T10:00:01+00:00" }),
    ];
    expect(pickCardOverride(rows, "USD", "UYU", "2026-11-20")?.id).toBe("b");
  });

  it("ignora anuladas y otros días; en dirección inversa devuelve 1/rate", () => {
    const rows = [
      row({ id: "a", rate: parseRate("42"), voided: true }),
      row({ id: "b", rate: parseRate("43"), day: "2026-11-21" }),
      row({ id: "c", base: "UYU", quote: "USD", rate: parseRate("0.025") }),
    ];
    const picked = pickCardOverride(rows, "USD", "UYU", "2026-11-20");
    expect(picked?.id).toBe("c");
    expect(picked?.rate).toBe(parseRate("40"));
  });

  it("anular la última deja rigiendo la anterior", () => {
    const rows = [
      row({ id: "a", rate: parseRate("42"), createdAt: "2026-11-20T10:00:00.000Z" }),
      row({ id: "b", rate: parseRate("43"), createdAt: "2026-11-20T10:30:00.000Z", voided: true }),
    ];
    expect(pickCardOverride(rows, "USD", "UYU", "2026-11-20")?.id).toBe("a");
  });

  it("sin filas vigentes: null", () => {
    expect(pickCardOverride([], "USD", "UYU", "2026-11-20")).toBeNull();
  });
});

describe("canonicalCardOverride", () => {
  it("tasa >= 1: se guarda exacta, en la misma dirección", () => {
    expect(canonicalCardOverride("USD", "UYU", parseRate("41.5"))).toEqual({ base: "USD", quote: "UYU", rate: parseRate("41.5") });
  });

  it("tasa < 1 (UYU tipeado, cuenta USD): se guarda invertida en la dirección donde es >= 1", () => {
    const internal = parseRate("0.024"); // UYU -> USD
    const c = canonicalCardOverride("UYU", "USD", internal);
    expect(c).toEqual({ base: "USD", quote: "UYU", rate: invertRate(internal) });
  });

  it("ida y vuelta con tolerancia <= 1e-12 para una tasa derivada", () => {
    const internal = parseRate("0.0241234567");
    const c = canonicalCardOverride("UYU", "USD", internal);
    const back = invertRate(c.rate);
    const diff = back > internal ? back - internal : internal - back;
    expect(diff <= 1n).toBe(true);
  });
});

describe("cardOverrideFromSave", () => {
  const ok = {
    draftKind: "expense" as const,
    accountKind: "credit_card" as const,
    typedCurrency: "UYU",
    accountCurrency: "USD",
    captureFxRateOverride: parseRate("0.0238"),
    resolvedRate: parseRate("0.025"),
    day: "2026-11-20",
  };

  it("tarjeta + moneda cruzada + tasa tocada y distinta: devuelve el override canónico del día", () => {
    expect(cardOverrideFromSave(ok)).toEqual({
      base: "USD",
      quote: "UYU",
      rate: invertRate(parseRate("0.0238")),
      day: "2026-11-20",
    });
  });

  it("ingreso también escribe", () => {
    expect(cardOverrideFromSave({ ...ok, draftKind: "income" })).not.toBeNull();
  });

  it.each([
    ["cuenta que no es tarjeta", { accountKind: "checking" as const }],
    ["transferencia", { draftKind: "transfer" as const }],
    ["misma moneda", { typedCurrency: "USD" }],
    ["sin tocar la tasa", { captureFxRateOverride: null }],
    ["igual a la resuelta", { captureFxRateOverride: parseRate("0.025") }],
  ])("%s: null", (_name, patch) => {
    expect(cardOverrideFromSave({ ...ok, ...patch })).toBeNull();
  });
});

describe("isCardOverrideInUse", () => {
  const override = { base: "USD", quote: "UYU", day: "2026-11-20", rate: parseRate("42") };
  const tx = (over: Partial<Parameters<typeof isCardOverrideInUse>[1][number]> = {}) => ({
    id: "t2",
    deletedAt: null,
    day: "2026-11-20",
    accountKind: "credit_card",
    originalCurrency: "UYU",
    accountCurrency: "USD",
    originalRate: invertRate(parseRate("42")),
    ...over,
  });

  it("otro movimiento vivo de tarjeta, mismo par y tasa (en cualquier dirección): en uso", () => {
    expect(isCardOverrideInUse(override, [tx()], "t1")).toBe(true);
    expect(isCardOverrideInUse(override, [tx({ originalCurrency: "USD", accountCurrency: "UYU", originalRate: parseRate("42") })], "t1")).toBe(true);
  });

  it("el propio movimiento, borrados, otro día, otra cuenta o otra tasa: no cuentan", () => {
    expect(isCardOverrideInUse(override, [tx({ id: "t1" })], "t1")).toBe(false);
    expect(isCardOverrideInUse(override, [tx({ deletedAt: "2026-11-20T11:00:00.000Z" })], "t1")).toBe(false);
    expect(isCardOverrideInUse(override, [tx({ day: "2026-11-21" })], "t1")).toBe(false);
    expect(isCardOverrideInUse(override, [tx({ accountKind: "checking" })], "t1")).toBe(false);
    expect(isCardOverrideInUse(override, [tx({ originalRate: parseRate("0.03") })], "t1")).toBe(false);
  });
});

describe("captureScopeFor", () => {
  it("solo una cuenta tarjeta y mientras no se pidió 'la habitual'", () => {
    expect(captureScopeFor({ kind: "credit_card" }, { captureRateScope: "card" })).toBe("credit_card");
    expect(captureScopeFor({ kind: "credit_card" }, { captureRateScope: "market" })).toBeUndefined();
    expect(captureScopeFor({ kind: "savings" }, { captureRateScope: "card" })).toBeUndefined();
    expect(captureScopeFor(undefined, { captureRateScope: "card" })).toBeUndefined();
  });
});

describe("shouldShowCardRateNotice", () => {
  const rate = parseRate("0.0238");
  const base = { capturedCrossCurrency: true, overrideScope: "credit_card" as const, suggestedRate: rate, captureFxRateOverride: null };

  it("la tasa sugerida es la de tarjeta y el usuario no escribió otra: se muestra", () => {
    expect(shouldShowCardRateNotice(base)).toBe(true);
  });

  it("al editar, con la tasa precargada igual a la de tarjeta: se muestra", () => {
    expect(shouldShowCardRateNotice({ ...base, captureFxRateOverride: rate })).toBe(true);
  });

  it.each([
    ["sin conversión de captura", { capturedCrossCurrency: false }],
    ["la sugerida no es de tarjeta (habitual)", { overrideScope: undefined }],
    ["el usuario escribió otra tasa", { captureFxRateOverride: parseRate("0.03") }],
  ])("%s: no se muestra", (_name, patch) => {
    expect(shouldShowCardRateNotice({ ...base, ...patch })).toBe(false);
  });

  it("con tarjeta nunca coincide con el aviso de saldo insuficiente (#031 excluye las cuentas pasivo)", () => {
    expect(LIABILITY_ACCOUNT_KINDS.has("credit_card")).toBe(true);
  });
});
