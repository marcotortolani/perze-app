import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import type { FxCardOverrideRow, TransactionRow } from "../db/schema";
import { invertRate, parseRate } from "../fx/rate";
import { accountsRepo } from "./accounts-repo";
import { fxRepo } from "./fx-repo";
import { todayIso } from "./ids";

// El repo de servidor se mockea entero: estos tests prueban la lógica local
// (Dexie + meta) y qué le pide al servidor, nunca la red.
const { overridesRepo, demo } = vi.hoisted(() => ({
  overridesRepo: {
    listGeneralSince: vi.fn(async (): Promise<unknown[]> => []),
    setOverride: vi.fn(async () => undefined),
    clearOverride: vi.fn(async () => undefined),
    insertCardDayOverride: vi.fn<(row: unknown) => Promise<void>>(async () => undefined),
    voidCardDayOverride: vi.fn<(id: string, day: string) => Promise<void>>(async () => undefined),
    listCardDayOverrides: vi.fn<(householdId: string, since: string) => Promise<FxCardOverrideRow[]>>(async () => []),
  },
  demo: { active: false },
}));
vi.mock("./fx-overrides-repo", () => ({ fxOverridesRepo: overridesRepo }));
vi.mock("./fx-preferences-repo", () => ({ fxPreferencesRepo: { listForHousehold: async () => [], set: async () => undefined, clear: async () => undefined } }));
vi.mock("../demo/demo-session", () => ({ isLocalDemoData: () => demo.active }));

const HH = "hh-card";
const TODAY = todayIso();
const metaKey = (id: string) => `fxCardOverridePush:${HH}|${id}`;

const cardRow = (over: Partial<FxCardOverrideRow> & Pick<FxCardOverrideRow, "id" | "rate">): FxCardOverrideRow => ({
  householdId: HH,
  base: "USD",
  quote: "UYU",
  day: TODAY,
  createdAt: new Date().toISOString(),
  voided: false,
  ...over,
});

function manualRow(base: string, quote: string, asOf: string, rate: string, fetchedAt = `${asOf}T10:00:00.000Z`) {
  return { base, quote, asOf, provider: "manual", quoteKind: "custom", rate: parseRate(rate), bid: null, ask: null, fetchedAt, householdId: HH };
}

beforeEach(() => {
  resetDbForTests(`perze-test-fx-card-${crypto.randomUUID()}`);
  demo.active = false;
  for (const fn of Object.values(overridesRepo)) fn.mockClear();
  overridesRepo.listGeneralSince.mockResolvedValue([]);
  overridesRepo.listCardDayOverrides.mockResolvedValue([]);
  overridesRepo.insertCardDayOverride.mockResolvedValue(undefined);
  overridesRepo.voidCardDayOverride.mockResolvedValue(undefined);
});

afterEach(async () => {
  await getDb().delete();
});

describe("fxRepo.resolve — alcance de tarjeta (#018)", () => {
  it("con scope credit_card la tasa de tarjeta del día gana y marca overrideScope", async () => {
    await getDb().fxCardOverrides.put(cardRow({ id: "c1", rate: parseRate("42") }));
    const r = await fxRepo.resolve({ householdId: HH, base: "USD", quote: "UYU", date: TODAY, scope: "credit_card" });
    expect(r.source).toBe("manual");
    expect(r.rate).toBe(parseRate("42"));
    expect(r.overrideScope).toBe("credit_card");
  });

  it("sin scope (patrimonio, otras cuentas) no la ve", async () => {
    await getDb().fxCardOverrides.put(cardRow({ id: "c1", rate: parseRate("42") }));
    await getDb().fxRates.put(manualRow("USD", "UYU", "2026-01-01", "40"));
    const r = await fxRepo.resolve({ householdId: HH, base: "USD", quote: "UYU", date: TODAY });
    expect(r.rate).toBe(parseRate("40"));
    expect(r.overrideScope).toBeUndefined();
  });

  it("gana a un override general MÁS nuevo; el día siguiente no aplica", async () => {
    await getDb().fxCardOverrides.put(cardRow({ id: "c1", rate: parseRate("42") }));
    await getDb().fxRates.put(manualRow("USD", "UYU", TODAY, "41", new Date(Date.now() + 60_000).toISOString()));
    expect((await fxRepo.resolve({ householdId: HH, base: "USD", quote: "UYU", date: TODAY, scope: "credit_card" })).rate).toBe(parseRate("42"));
    const next = new Date(`${TODAY}T12:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const tomorrow = next.toISOString().slice(0, 10);
    const r = await fxRepo.resolve({ householdId: HH, base: "USD", quote: "UYU", date: tomorrow, scope: "credit_card" });
    expect(r.overrideScope).toBeUndefined();
  });

  it("par inverso: devuelve 1/rate", async () => {
    await getDb().fxCardOverrides.put(cardRow({ id: "c1", rate: parseRate("42") }));
    const r = await fxRepo.resolve({ householdId: HH, base: "UYU", quote: "USD", date: TODAY, scope: "credit_card" });
    expect(r.rate).toBe(invertRate(parseRate("42")));
  });
});

describe("fxRepo.getManualOverride — vigencia por fecha y dos direcciones (#018)", () => {
  it("un override fechado hoy no rige sobre una fecha anterior", async () => {
    await getDb().fxRates.put(manualRow("USD", "UYU", TODAY, "40"));
    expect(await fxRepo.getManualOverride(HH, "USD", "UYU", "2020-01-01")).toBeNull();
    expect((await fxRepo.getManualOverride(HH, "USD", "UYU", TODAY))?.rate).toBe(parseRate("40"));
  });

  it("gana el más reciente aunque esté guardado en la dirección inversa", async () => {
    await getDb().fxRates.put(manualRow("USD", "UYU", "2026-01-01", "40"));
    await getDb().fxRates.put(manualRow("UYU", "USD", "2026-02-01", "0.025"));
    expect((await fxRepo.getManualOverride(HH, "USD", "UYU", TODAY))?.rate).toBe(parseRate("40"));
    await getDb().fxRates.put(manualRow("UYU", "USD", "2026-03-01", "0.02"));
    expect((await fxRepo.getManualOverride(HH, "USD", "UYU", TODAY))?.rate).toBe(invertRate(parseRate("0.02")));
  });
});

describe("fxRepo.syncFromServer — filas manuales heredadas (C06)", () => {
  it("después del sync queda una fila por override activo del servidor", async () => {
    // Un dispositivo que sincronizó tres días distintos dejó tres filas con asOf = día del sync.
    for (const day of ["2026-11-01", "2026-11-02", "2026-11-03"]) await getDb().fxRates.put(manualRow("USD", "UYU", day, "40"));
    overridesRepo.listGeneralSince.mockResolvedValue([
      { id: "o1", householdId: HH, baseCurrency: "USD", quoteCurrency: "UYU", rate: parseRate("41"), validFrom: "2026-10-15", validTo: null, createdBy: null, createdAt: "2026-10-15T09:00:00+00:00" },
    ]);
    await fxRepo.syncFromServer(HH);
    const rows = (await getDb().fxRates.toArray()).filter((r) => r.provider === "manual");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ asOf: "2026-10-15", rate: parseRate("41"), fetchedAt: "2026-10-15T09:00:00+00:00" });
  });
});

describe("overrides generales ya cerrados (#060)", () => {
  /** `YYYY-MM-DD` de hoy menos `n` días. */
  const daysAgo = (n: number) => {
    const d = new Date(`${TODAY}T12:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const general = (id: string, rate: string, validFrom: string, validTo: string | null, over: Record<string, unknown> = {}) => ({
    id, householdId: HH, baseCurrency: "USD", quoteCurrency: "UYU", rate: parseRate(rate), validFrom, validTo, createdBy: null, createdAt: `${validFrom}T09:00:00+00:00`, ...over,
  });
  const resolveOn = (date: string, base = "USD", quote = "UYU") => fxRepo.resolve({ householdId: HH, base, quote, date });

  it("una carga retroactiva dentro de un override cerrado usa ese override, no la cotización de la API (igual que el cron)", async () => {
    await fxRepo.cacheQuotes([{ base: "USD", quote: "UYU", asOf: daysAgo(15), provider: "dolarapi", quoteKind: "oficial", rate: parseRate("39"), fetchedAt: `${daysAgo(15)}T10:00:00Z` }]);
    overridesRepo.listGeneralSince.mockResolvedValue([general("closed", "41", daysAgo(20), daysAgo(10)), general("open", "43", daysAgo(5), null)]);
    await fxRepo.syncFromServer(HH);

    // La misma ventana que el cron (`current_date - 62`), con un día de margen por el corte UTC.
    expect(overridesRepo.listGeneralSince).toHaveBeenCalledWith(HH, daysAgo(63));
    for (const day of [daysAgo(20), daysAgo(15), daysAgo(10)]) {
      expect(await resolveOn(day)).toMatchObject({ source: "manual", rate: parseRate("41") });
    }
    expect((await resolveOn(daysAgo(15), "UYU", "USD")).rate).toBe(invertRate(parseRate("41")));
    // Entre el cierre y el siguiente override no rige ninguno.
    expect(await fxRepo.getManualOverride(HH, "USD", "UYU", daysAgo(7))).toBeNull();
    expect((await resolveOn(TODAY)).rate).toBe(parseRate("43"));
  });

  it("desempata cerrados y abiertos con la misma regla que `fx_override_rate`: valid_from, después created_at", async () => {
    overridesRepo.listGeneralSince.mockResolvedValue([
      general("open-old", "40", daysAgo(40), null, { baseCurrency: "UYU", quoteCurrency: "USD", rate: parseRate("0.025") }),
      general("closed-a", "41", daysAgo(20), daysAgo(10)),
      general("closed-b", "42", daysAgo(20), daysAgo(10), { createdAt: `${daysAgo(20)}T09:05:00+00:00` }),
    ]);
    await fxRepo.syncFromServer(HH);
    expect((await resolveOn(daysAgo(15))).rate).toBe(parseRate("42"));
    expect((await resolveOn(daysAgo(7))).rate).toBe(parseRate("40"));
  });

  it("un cerrado no ancla la moneda ni se mezcla con otro hogar, y el próximo sync lo reemplaza", async () => {
    overridesRepo.listGeneralSince.mockResolvedValue([general("closed", "41", daysAgo(20), daysAgo(10))]);
    await fxRepo.syncFromServer(HH);
    expect((await getDb().fxRates.toArray()).filter((r) => r.provider === "manual")).toEqual([]);
    expect(await fxRepo.getManualOverride("otro-hogar", "USD", "UYU", daysAgo(15))).toBeNull();

    overridesRepo.listGeneralSince.mockResolvedValue([]);
    await fxRepo.syncFromServer(HH);
    expect(await fxRepo.getManualOverride(HH, "USD", "UYU", daysAgo(15))).toBeNull();
  });
});

describe("fxRepo.setCardDayOverride / sync (#018)", () => {
  it("escribe fila y clave meta ANTES del push; un sync concurrente no la pisa mientras el push cuelga", async () => {
    overridesRepo.insertCardDayOverride.mockReturnValueOnce(new Promise<void>(() => undefined)); // push colgado
    overridesRepo.insertCardDayOverride.mockRejectedValue(new Error("offline")); // el re-push del sync no llega
    const id = await fxRepo.setCardDayOverride({ householdId: HH, base: "USD", quote: "UYU", rate: parseRate("42"), day: TODAY, createdBy: "u1" });

    expect(await getDb().fxCardOverrides.get(id)).toMatchObject({ rate: parseRate("42"), voided: false });
    expect(await getDb().meta.get(metaKey(id))).toBeDefined();

    await fxRepo.syncCardOverrides(HH); // el servidor todavía no la tiene
    expect(await getDb().fxCardOverrides.get(id)).toBeDefined();
  });

  it("push exitoso borra la clave meta", async () => {
    const id = await fxRepo.setCardDayOverride({ householdId: HH, base: "USD", quote: "UYU", rate: parseRate("42"), day: TODAY, createdBy: "u1" });
    await vi.waitFor(async () => expect(await getDb().meta.get(metaKey(id))).toBeUndefined());
    expect(overridesRepo.insertCardDayOverride).toHaveBeenCalledOnce();
  });

  it("23505 (ya estaba) cuenta como éxito", async () => {
    overridesRepo.insertCardDayOverride.mockRejectedValue({ code: "23505" });
    const id = await fxRepo.setCardDayOverride({ householdId: HH, base: "USD", quote: "UYU", rate: parseRate("42"), day: TODAY, createdBy: "u1" });
    await vi.waitFor(async () => expect(await getDb().meta.get(metaKey(id))).toBeUndefined());
  });

  it("42501 descarta la clave y BORRA la fila local (no se muestra una tasa que el hogar no tiene)", async () => {
    overridesRepo.insertCardDayOverride.mockRejectedValue({ code: "42501" });
    const id = await fxRepo.setCardDayOverride({ householdId: HH, base: "USD", quote: "UYU", rate: parseRate("42"), day: TODAY, createdBy: "u1" });
    await vi.waitFor(async () => expect(await getDb().meta.get(metaKey(id))).toBeUndefined());
    expect(await getDb().fxCardOverrides.get(id)).toBeUndefined();
  });

  it("42501 en el sync también borra la fila local y la clave", async () => {
    await getDb().fxCardOverrides.put(cardRow({ id: "denied", rate: parseRate("41") }));
    await getDb().meta.put({ key: metaKey("denied"), value: { createdBy: "u1" } });
    overridesRepo.insertCardDayOverride.mockRejectedValue({ code: "42501" });
    await fxRepo.syncCardOverrides(HH);
    expect(await getDb().fxCardOverrides.get("denied")).toBeUndefined();
    expect(await getDb().meta.get(metaKey("denied"))).toBeUndefined();
  });

  it("sin red: la clave queda y el sync la re-empuja", async () => {
    overridesRepo.insertCardDayOverride.mockRejectedValueOnce(new Error("offline"));
    const id = await fxRepo.setCardDayOverride({ householdId: HH, base: "USD", quote: "UYU", rate: parseRate("42"), day: TODAY, createdBy: "u1" });
    await new Promise((r) => setTimeout(r, 10));
    expect(await getDb().meta.get(metaKey(id))).toBeDefined();
    await fxRepo.syncCardOverrides(HH);
    expect(overridesRepo.insertCardDayOverride).toHaveBeenCalledTimes(2);
    expect(await getDb().meta.get(metaKey(id))).toBeUndefined();
  });

  it("reconcilia la ventana: borra locales que el servidor no tiene, sube las del servidor y respeta las pendientes", async () => {
    await getDb().fxCardOverrides.bulkPut([cardRow({ id: "gone", rate: parseRate("40") }), cardRow({ id: "pending", rate: parseRate("41") })]);
    await getDb().meta.put({ key: metaKey("pending"), value: { createdBy: "u1" } });
    overridesRepo.insertCardDayOverride.mockRejectedValue(new Error("offline"));
    overridesRepo.listCardDayOverrides.mockResolvedValue([cardRow({ id: "remote", rate: parseRate("43") })]);

    await fxRepo.syncCardOverrides(HH);

    const ids = (await getDb().fxCardOverrides.toArray()).map((r) => r.id).sort();
    expect(ids).toEqual(["pending", "remote"]);
  });

  it("TTL: una consulta fallida no marca el TTL (el siguiente sync reintenta)", async () => {
    overridesRepo.listCardDayOverrides.mockRejectedValueOnce(new Error("offline"));
    await expect(fxRepo.syncCardOverrides("hh-ttl-fail", { day: TODAY })).rejects.toThrow("offline");
    await fxRepo.syncCardOverrides("hh-ttl-fail", { day: TODAY });
    expect(overridesRepo.listCardDayOverrides).toHaveBeenCalledTimes(2);
  });

  it("TTL: dos sync seguidos del mismo día hacen una sola consulta", async () => {
    await fxRepo.syncCardOverrides("hh-ttl", { day: TODAY });
    await fxRepo.syncCardOverrides("hh-ttl", { day: TODAY });
    expect(overridesRepo.listCardDayOverrides).toHaveBeenCalledTimes(1);
  });
});

describe("fxRepo.undoCardDayOverride (#018)", () => {
  async function tarjetaConUso(overrideId: string, rate: bigint) {
    const card = await accountsRepo.create({
      householdId: HH, ownerId: "u1", name: "Visa ejemplo", kind: "credit_card", currencyCode: "USD", openingBalance: 0n,
      institutionId: null, countryCode: null, openingDate: "2026-07-01", creditLimit: null, statementDay: null, dueDay: null,
      interestRate: null, termMonths: null, includeInNetWorth: true, visibility: "household", color: null, icon: null,
      archivedAt: null, createdBy: "u1",
    });
    const tx: TransactionRow = {
      id: "tx-other", householdId: HH, createdBy: "u1", kind: "expense", occurredAt: `${TODAY}T12:00:00.000Z`,
      accountId: card.id, counterAccountId: null, amount: 2381n, currencyCode: "USD",
      originalAmount: 100000n, originalCurrency: "UYU", originalRate: rate,
      fxRate: null, fxSource: "pending", fxProvider: null, fxQuoteKind: null, fxResolvedAt: null, amountBase: null,
      counterAmount: null, counterCurrencyCode: null, counterFxRate: null, categoryId: null, payeeId: null, note: null,
      attachments: [], location: null, tradeId: null, invoiceId: null, invoiceLeg: null, status: "cleared", visibility: "household", recurringId: null,
      recurringOccurrenceDate: null, installmentGroupId: null, installmentNumber: null, installmentTotal: null,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), deletedAt: null, clientRev: 1, source: "manual",
      syncState: "ok", syncError: null,
    };
    await getDb().transactions.put(tx);
    await getDb().fxCardOverrides.put(cardRow({ id: overrideId, rate: parseRate("42") }));
    return tx;
  }

  it("anula el override y vuelve a regir el anterior del día", async () => {
    await getDb().fxCardOverrides.bulkPut([
      cardRow({ id: "a", rate: parseRate("42"), createdAt: "2026-01-01T10:00:00.000Z" }),
      cardRow({ id: "b", rate: parseRate("43"), createdAt: "2026-01-01T10:30:00.000Z" }),
    ]);
    expect(await fxRepo.undoCardDayOverride(HH, "b", "tx-mine")).toBe(true);
    const r = await fxRepo.resolve({ householdId: HH, base: "USD", quote: "UYU", date: TODAY, scope: "credit_card" });
    expect(r.rate).toBe(parseRate("42"));
    expect(overridesRepo.voidCardDayOverride).toHaveBeenCalledWith("b", TODAY);
  });

  it("con el insert sin confirmar: marca la clave como anulada y no llama al servidor", async () => {
    await getDb().fxCardOverrides.put(cardRow({ id: "x", rate: parseRate("42") }));
    await getDb().meta.put({ key: metaKey("x"), value: { createdBy: "u1" } });
    await fxRepo.undoCardDayOverride(HH, "x", "tx-mine");
    expect(overridesRepo.voidCardDayOverride).not.toHaveBeenCalled();
    expect((await getDb().meta.get(metaKey("x")))?.value).toMatchObject({ voided: true });
    expect((await getDb().fxCardOverrides.get("x"))?.voided).toBe(true);
  });

  it("si otro movimiento vivo de tarjeta lo usa, no lo anula", async () => {
    await tarjetaConUso("u", invertRate(parseRate("42")));
    expect(await fxRepo.undoCardDayOverride(HH, "u", "tx-mine")).toBe(false);
    expect((await getDb().fxCardOverrides.get("u"))?.voided).toBe(false);
  });

  it("si el otro movimiento está borrado, sí lo anula", async () => {
    const tx = await tarjetaConUso("u2", invertRate(parseRate("42")));
    await getDb().transactions.update(tx.id, { deletedAt: new Date().toISOString() });
    expect(await fxRepo.undoCardDayOverride(HH, "u2", "tx-mine")).toBe(true);
  });
});

describe("modo demo (#018, C03): nada sale a la red", () => {
  beforeEach(() => {
    demo.active = true;
  });

  it("set, undo y sync no llaman al servidor; el sync no borra la fila local", async () => {
    const id = await fxRepo.setCardDayOverride({ householdId: HH, base: "USD", quote: "UYU", rate: parseRate("42"), day: TODAY, createdBy: "u1" });
    expect(await getDb().meta.get(metaKey(id))).toBeUndefined();

    await fxRepo.syncCardOverrides(HH);
    await fxRepo.syncFromServer(HH);
    expect(await getDb().fxCardOverrides.get(id)).toBeDefined();

    await fxRepo.undoCardDayOverride(HH, id, "tx-mine");
    expect((await getDb().fxCardOverrides.get(id))?.voided).toBe(true);

    expect(overridesRepo.insertCardDayOverride).not.toHaveBeenCalled();
    expect(overridesRepo.voidCardDayOverride).not.toHaveBeenCalled();
    expect(overridesRepo.listCardDayOverrides).not.toHaveBeenCalled();
  });
});
