import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests } from "../db/client";
import { formatRate, invertRate, parseRate, rateFromInteger } from "../fx/rate";
import { todayIso } from "./ids";
import { fxRepo } from "./fx-repo";
import { fxOverridesRepo, type FxOverrideRow } from "./fx-overrides-repo";
import { fxPreferencesRepo } from "./fx-preferences-repo";

// D27 — `setManualOverride`/`clearManualOverride`/`setPreference` ahora
// también hablan con Supabase (`fx-overrides-repo.ts`,
// `fx-preferences-repo.ts`): sin este mock, estos tests golpearían el
// proyecto real con la anon key de `.env.local`. El fake resuelve
// `{ data: null, error: null }` para cualquier query — "no hay nada en el
// servidor todavía", que es exactamente el estado que esta suite no
// necesita simular para probar la lógica local.
function fakeQueryBuilder(): PromiseLike<{ data: null; error: null }> & Record<string, unknown> {
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: () => builder,
    gte: () => builder,
    is: () => builder,
    order: () => builder,
    update: () => builder,
    insert: () => builder,
    upsert: () => builder,
    returns: () => builder,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (resolve: (value: { data: null; error: null }) => void) => resolve({ data: null, error: null }),
  };
  return builder as never;
}
vi.mock("../supabase/client", () => ({ createClient: () => ({ from: () => fakeQueryBuilder() }) }));

describe("fxRepo — overrides manuales scoped por household (A8)", () => {
  beforeEach(() => {
    resetDbForTests(`perze-test-fx-repo-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    await getDb().delete();
    vi.unstubAllGlobals();
  });

  it("un override de household A no es visible para household B", async () => {
    await fxRepo.setManualOverride("household-a", "USD", "ARS", rateFromInteger(1000));

    const overrideA = await fxRepo.getManualOverride("household-a", "USD", "ARS");
    const overrideB = await fxRepo.getManualOverride("household-b", "USD", "ARS");

    expect(overrideA?.rate).toBe(rateFromInteger(1000));
    expect(overrideB).toBeNull();
  });

  it("clearManualOverride solo borra el override del household indicado", async () => {
    // Pares de moneda DISTINTOS para A y B a propósito: la clave primaria
    // local hoy sigue siendo [base+quote+asOf+provider+quoteKind], SIN
    // householdId (ver la nota de alcance en lib/db/client.ts, versión 6)
    // — dos households escribiendo el MISMO par el MISMO día todavía se
    // pisan el uno al otro físicamente. Este test prueba el filtrado por
    // household que sí se arregló (la lectura), no ese caso pendiente.
    await fxRepo.setManualOverride("household-a", "USD", "ARS", rateFromInteger(1000));
    await fxRepo.setManualOverride("household-b", "USD", "UYU", rateFromInteger(1200));

    await fxRepo.clearManualOverride("household-a", "USD", "ARS");

    expect(await fxRepo.getManualOverride("household-a", "USD", "ARS")).toBeNull();
    expect((await fxRepo.getManualOverride("household-b", "USD", "UYU"))?.rate).toBe(rateFromInteger(1200));
  });

  it("resolve() de household A usa el override de A, nunca el de B", async () => {
    await fxRepo.setManualOverride("household-a", "USD", "ARS", rateFromInteger(1000));
    await fxRepo.setManualOverride("household-b", "USD", "UYU", rateFromInteger(9999));

    const resolution = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: todayIso() });

    expect(resolution.source).toBe("manual");
    expect(resolution.rate).toBe(rateFromInteger(1000));
  });

  it("D25 — elegir una variante real (blue/CCL/etc) exige limpiar el override manual, o resolve() lo sigue devolviendo", async () => {
    // El picker de E6 (`/currencies`) llama a las dos cosas juntas
    // (`clearManualOverride` + `setPreference`) — este test prueba que
    // hacerlo de verdad cambia la resolución, no solo que las funciones
    // individuales no tiran error.
    await fxRepo.setManualOverride("household-a", "USD", "ARS", rateFromInteger(1000));
    await fxRepo.cacheQuotes([{ base: "USD", quote: "ARS", asOf: todayIso(), provider: "dolarapi", quoteKind: "blue", rate: rateFromInteger(1300), fetchedAt: "2026-07-27T10:00:00Z" }]);

    // Con el override todavía vigente, blue no gana — coincide con el bug reportado en vivo.
    const beforeClear = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: todayIso() });
    expect(beforeClear.source).toBe("manual");

    await fxRepo.clearManualOverride("household-a", "USD", "ARS");
    await fxRepo.setPreference("household-a", "USD/ARS", "dolarapi", "blue");

    const afterClear = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: todayIso() });
    expect(afterClear.source).toBe("api");
    expect(afterClear.quoteKind).toBe("blue");
    expect(afterClear.rate).toBe(rateFromInteger(1300));
  });

  it("D32 — una moneda con solo preferencia (sin override, sin cuenta) queda anclada por listPreferenceCurrencies", async () => {
    // Repro del bug en vivo: agregar EUR aceptando la cotización sugerida
    // (sin override) y después limpiar cualquier override previo no debe
    // dejarla sin ningún rastro — antes `listOverrideCurrencies` era la
    // ÚNICA fuente de "monedas sin cuenta trackeadas" y una preferencia
    // sola no contaba. (`listOverrideCurrencies` no se ejercita acá: su
    // query con `Dexie.minKey`/`maxKey` no corre bajo `fake-indexeddb` —
    // ver la nota de alcance en `listOverrideCurrencies`.)
    await fxRepo.setPreference("household-a", "EUR/UYU", "frankfurter", "default");

    expect(await fxRepo.listPreferenceCurrencies("household-a", "UYU")).toEqual(["EUR"]);
  });

  it("D32 — forgetCurrency borra override y preferencia juntos, sin dejar ningún ancla", async () => {
    await fxRepo.setManualOverride("household-a", "EUR", "UYU", rateFromInteger(45));
    await fxRepo.setPreference("household-a", "EUR/UYU", "frankfurter", "default");

    await fxRepo.forgetCurrency("household-a", "EUR", "UYU");

    expect(await fxRepo.getManualOverride("household-a", "EUR", "UYU")).toBeNull();
    expect(await fxRepo.listPreferenceCurrencies("household-a", "UYU")).toEqual([]);
  });

  it("A8 — un rate 'inherited' para HOY vuelve a consultar /api/fx si hay red", async () => {
    const today = todayIso();
    // Cache local: solo una cotización vieja (heredada), nada de hoy.
    await fxRepo.cacheQuotes([
      { base: "USD", quote: "ARS", asOf: "2020-01-01", provider: "dolarapi", quoteKind: "oficial", rate: rateFromInteger(1000), fetchedAt: "2020-01-01T10:00:00Z" },
    ]);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rate: formatRate(rateFromInteger(1200)), source: "api", provider: "dolarapi", quoteKind: "oficial", asOf: today, isStale: false }),
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("navigator", { onLine: true });

    const resolution = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: today });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(resolution.source).toBe("api");
    expect(resolution.rate).toBe(rateFromInteger(1200));
  });

  describe("liveRecalc — TTL de revalidación intradía para agregados en vivo", () => {
    const cacheToday = (fetchedAt: string) =>
      fxRepo.cacheQuotes([{ base: "USD", quote: "ARS", asOf: todayIso(), provider: "dolarapi", quoteKind: "oficial", rate: rateFromInteger(1000), fetchedAt }]);

    const stubFetch = () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ rate: formatRate(rateFromInteger(1200)), source: "api", provider: "dolarapi", quoteKind: "oficial", asOf: todayIso(), isStale: false }),
      });
      vi.stubGlobal("fetch", fetchMock);
      vi.stubGlobal("navigator", { onLine: true });
      return fetchMock;
    };

    it("una cotización de hoy con más de 15 min se revalida contra /api/fx", async () => {
      await cacheToday(new Date(Date.now() - 20 * 60_000).toISOString());
      const fetchMock = stubFetch();

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: todayIso(), liveRecalc: true });

      expect(fetchMock).toHaveBeenCalledOnce();
      expect(resolution.rate).toBe(rateFromInteger(1200));
    });

    it("con cache fresco (<15 min) no hay round-trip, aun con liveRecalc", async () => {
      await cacheToday(new Date(Date.now() - 60_000).toISOString());
      const fetchMock = stubFetch();

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: todayIso(), liveRecalc: true });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(resolution.rate).toBe(rateFromInteger(1000));
    });

    it("sin liveRecalc (camino de captura), la cotización de hoy se sirve del cache sin importar su edad", async () => {
      await cacheToday(new Date(Date.now() - 20 * 60_000).toISOString());
      const fetchMock = stubFetch();

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: todayIso() });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(resolution.source).toBe("api");
      expect(resolution.rate).toBe(rateFromInteger(1000));
    });
  });

  describe("getManualOverride — encuentra el par guardado al revés", () => {
    it("un override guardado como base→quote también sirve para quote→base, invertido", async () => {
      // `/currencies` guarda SIEMPRE en una única dirección canónica
      // (`moneda → household.baseCurrency`) — un caller que necesite la
      // dirección opuesta (p. ej. "pagar tarjeta" con la cuenta de origen
      // en la moneda base) antes no encontraba nada acá y caía en
      // silencio a la cotización del día de la API, ignorando el override.
      await fxRepo.setManualOverride("household-a", "ARS", "USD", rateFromInteger(1000));

      const direct = await fxRepo.getManualOverride("household-a", "ARS", "USD");
      const inverse = await fxRepo.getManualOverride("household-a", "USD", "ARS");

      expect(direct?.rate).toBe(rateFromInteger(1000));
      expect(inverse?.rate).toBe(invertRate(rateFromInteger(1000)));
    });

    it("con las dos direcciones, gana la más reciente (acá la directa, escrita después)", async () => {
      await fxRepo.setManualOverride("household-a", "ARS", "USD", rateFromInteger(1000));
      await fxRepo.setManualOverride("household-a", "USD", "ARS", rateFromInteger(2000));

      const rate = await fxRepo.getManualOverride("household-a", "USD", "ARS");

      expect(rate?.rate).toBe(rateFromInteger(2000));
    });

    it("resolve() también encuentra el override invertido, con source 'manual'", async () => {
      await fxRepo.setManualOverride("household-a", "ARS", "USD", rateFromInteger(1000));

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "USD", quote: "ARS", date: todayIso() });

      expect(resolution.source).toBe("manual");
      expect(resolution.rate).toBe(invertRate(rateFromInteger(1000)));
    });

    it("null cuando no existe ninguno de los dos", async () => {
      expect(await fxRepo.getManualOverride("household-a", "USD", "ARS")).toBeNull();
    });
  });

  describe("resolución cruzada — par sin cotización directa, triangulado por un pivote", () => {
    const today = todayIso();
    const quote = (base: string, target: string, rate: bigint, asOf = today) => ({
      base,
      quote: target,
      asOf,
      provider: "test",
      quoteKind: "default",
      rate,
      fetchedAt: new Date().toISOString(),
    });

    beforeEach(() => {
      // Sin red: la triangulación tiene que salir enteramente del cache.
      vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    });

    it("EUR→ARS sin par directo se compone de EUR→USD × USD→ARS, con provider trazable", async () => {
      await fxRepo.cacheQuotes([quote("EUR", "USD", parseRate("1.16")), quote("USD", "ARS", parseRate("1300"))]);

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "EUR", quote: "ARS", date: today });

      expect(resolution.source).toBe("api");
      expect(resolution.rate).toBe(parseRate("1508")); // 1,16 × 1300
      expect(resolution.provider).toBe("cross:USD");
      expect(resolution.asOf).toBe(today);
      expect(resolution.isStale).toBe(false);
    });

    it("si alguna pata es heredada, la compuesta se declara heredada y stale — nunca se disfraza de cotización del día", async () => {
      await fxRepo.cacheQuotes([quote("EUR", "USD", parseRate("1.16"), "2026-01-02"), quote("USD", "ARS", parseRate("1300"))]);

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "EUR", quote: "ARS", date: today });

      expect(resolution.source).toBe("inherited");
      expect(resolution.isStale).toBe(true);
      expect(resolution.asOf).toBe("2026-01-02"); // la fecha de la pata más vieja
    });

    it("una cotización directa (aunque sea heredada) le gana al cross — la cadena directa manda", async () => {
      await fxRepo.cacheQuotes([
        quote("EUR", "ARS", parseRate("1400"), "2026-01-02"),
        quote("EUR", "USD", parseRate("1.16")),
        quote("USD", "ARS", parseRate("1300")),
      ]);

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "EUR", quote: "ARS", date: today });

      expect(resolution.source).toBe("inherited");
      expect(resolution.rate).toBe(parseRate("1400"));
      expect(resolution.provider).toBe("test");
    });

    it("un override manual en una pata participa del cross y lo marca como manual", async () => {
      await fxRepo.setManualOverride("household-a", "EUR", "USD", parseRate("1.2"));
      await fxRepo.cacheQuotes([quote("USD", "ARS", parseRate("1000"))]);

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "EUR", quote: "ARS", date: today });

      expect(resolution.source).toBe("manual");
      expect(resolution.rate).toBe(parseRate("1200"));
    });

    it("sin patas completas contra ningún pivote, queda pending — jamás un rate inventado", async () => {
      await fxRepo.cacheQuotes([quote("EUR", "USD", parseRate("1.16"))]); // falta USD→ARS

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "EUR", quote: "ARS", date: today });

      expect(resolution.source).toBe("pending");
      expect(resolution.rate).toBeNull();
    });

    it("el pivote preferido es la moneda base del household cuando sus dos patas existen", async () => {
      await getDb().households.put({ id: "household-a", baseCurrency: "UYU" } as never);
      await fxRepo.cacheQuotes([
        quote("EUR", "UYU", parseRate("46")),
        quote("UYU", "ARS", parseRate("33")),
        quote("EUR", "USD", parseRate("1.16")),
        quote("USD", "ARS", parseRate("1300")),
      ]);

      const resolution = await fxRepo.resolve({ householdId: "household-a", base: "EUR", quote: "ARS", date: today });

      expect(resolution.provider).toBe("cross:UYU");
      expect(resolution.rate).toBe(parseRate("1518")); // 46 × 33
    });
  });
});

describe("fxRepo.syncFromServer — reconciliación de overrides manuales (TEC-03)", () => {
  const HOUSEHOLD = "household-a";

  beforeEach(() => {
    resetDbForTests(`perze-test-fx-sync-${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await getDb().delete();
  });

  function serverOverride(base: string, quote: string, rate: string): FxOverrideRow {
    return { id: crypto.randomUUID(), householdId: HOUSEHOLD, baseCurrency: base, quoteCurrency: quote, rate: parseRate(rate), validFrom: todayIso(), validTo: null, createdBy: null, createdAt: new Date().toISOString() };
  }

  it("un override quitado en el servidor se borra del dispositivo", async () => {
    await fxRepo.setManualOverride(HOUSEHOLD, "USD", "UYU", parseRate("40"));
    vi.spyOn(fxOverridesRepo, "listGeneralSince").mockResolvedValue([]);

    await fxRepo.syncFromServer(HOUSEHOLD);

    expect(await fxRepo.getManualOverride(HOUSEHOLD, "USD", "UYU")).toBeNull();
  });

  it("un override reemplazado en el servidor queda con el valor nuevo", async () => {
    await fxRepo.setManualOverride(HOUSEHOLD, "USD", "UYU", parseRate("40"));
    vi.spyOn(fxOverridesRepo, "listGeneralSince").mockResolvedValue([serverOverride("USD", "UYU", "42")]);

    await fxRepo.syncFromServer(HOUSEHOLD);

    expect((await fxRepo.getManualOverride(HOUSEHOLD, "USD", "UYU"))?.rate).toBe(parseRate("42"));
  });

  it("un override local pendiente de subir se conserva aunque el servidor no lo tenga", async () => {
    await fxRepo.setManualOverride(HOUSEHOLD, "USD", "UYU", parseRate("40"), "user-1");
    // Simula el push fallido: queda anotado en `meta` y el reintento también falla.
    await getDb().meta.put({ key: `fxOverridePush:${HOUSEHOLD}|USD|UYU`, value: { rate: parseRate("40").toString(), createdBy: "user-1" } });
    vi.spyOn(fxOverridesRepo, "setOverride").mockRejectedValue(new Error("offline"));
    vi.spyOn(fxOverridesRepo, "listGeneralSince").mockResolvedValue([]);

    await fxRepo.syncFromServer(HOUSEHOLD);

    expect((await fxRepo.getManualOverride(HOUSEHOLD, "USD", "UYU"))?.rate).toBe(parseRate("40"));
  });

  it("no toca filas que no son manuales ni overrides de otro household", async () => {
    await fxRepo.cacheQuotes([{ base: "USD", quote: "UYU", asOf: todayIso(), provider: "dolarapi", quoteKind: "oficial", rate: parseRate("39"), fetchedAt: "2026-07-27T10:00:00Z" }]);
    await fxRepo.setManualOverride("household-b", "EUR", "UYU", parseRate("45"));
    vi.spyOn(fxOverridesRepo, "listGeneralSince").mockResolvedValue([]);

    await fxRepo.syncFromServer(HOUSEHOLD);

    const rows = await getDb().fxRates.toArray();
    expect(rows.some((r) => r.provider === "dolarapi")).toBe(true);
    expect((await fxRepo.getManualOverride("household-b", "EUR", "UYU"))?.rate).toBe(parseRate("45"));
  });
});

describe("fxRepo — preferencia de cotización con push fallido (TEC-04)", () => {
  const HOUSEHOLD = "household-a";
  const PAIR = "USD/ARS";
  const markKey = `fxPrefPush:${HOUSEHOLD}|${PAIR}`;
  const serverRow = { currencyPair: PAIR, preferredProvider: "dolarapi", preferredQuoteKind: "oficial" };

  beforeEach(() => {
    resetDbForTests(`perze-test-fx-pref-${crypto.randomUUID()}`);
    vi.spyOn(fxOverridesRepo, "listGeneralSince").mockResolvedValue([]);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await getDb().delete();
  });

  // El "servidor" es un Map: `listForHousehold` se lee DESPUÉS del re-push, así
  // que tiene que reflejarlo (un mock estático devolvería un estado imposible).
  function fakeServer(initial: Array<typeof serverRow>) {
    const rows = new Map(initial.map((r) => [r.currencyPair, r]));
    const set = vi.spyOn(fxPreferencesRepo, "set").mockImplementation(async (_h, pair, provider, kind) => {
      rows.set(pair, { currencyPair: pair, preferredProvider: provider as string, preferredQuoteKind: kind as string });
    });
    const clear = vi.spyOn(fxPreferencesRepo, "clear").mockImplementation(async (_h, pair) => {
      rows.delete(pair);
    });
    vi.spyOn(fxPreferencesRepo, "listForHousehold").mockImplementation(async () => [...rows.values()]);
    return { set, clear };
  }

  it("una preferencia elegida con el push fallando sobrevive al pull y se re-empuja", async () => {
    const server = fakeServer([serverRow]);
    server.set.mockRejectedValueOnce(new Error("offline"));

    await fxRepo.setPreference(HOUSEHOLD, PAIR, "dolarapi", "blue");
    await fxRepo.syncFromServer(HOUSEHOLD);

    expect((await fxRepo.getPreference(HOUSEHOLD, PAIR)).preferredQuoteKind).toBe("blue");
    expect(server.set).toHaveBeenCalledTimes(2);
    expect(server.set).toHaveBeenLastCalledWith(HOUSEHOLD, PAIR, "dolarapi", "blue");
    expect(await getDb().meta.get(markKey)).toBeUndefined();
  });

  it("un clear offline no reaparece con el pull y se re-empuja", async () => {
    const server = fakeServer([serverRow]);
    await fxRepo.setPreference(HOUSEHOLD, PAIR, "dolarapi", "oficial");
    server.clear.mockRejectedValueOnce(new Error("offline"));

    await fxRepo.clearPreference(HOUSEHOLD, PAIR);
    await fxRepo.syncFromServer(HOUSEHOLD);

    expect(await getDb().householdFxPreferences.get([HOUSEHOLD, PAIR])).toBeUndefined();
    expect(server.clear).toHaveBeenCalledTimes(2);
    expect(await getDb().meta.get(markKey)).toBeUndefined();
  });

  it("si el re-push también falla, la marca y el valor local se conservan", async () => {
    vi.spyOn(fxPreferencesRepo, "set").mockRejectedValue(new Error("offline"));
    vi.spyOn(fxPreferencesRepo, "listForHousehold").mockResolvedValue([serverRow]);

    await fxRepo.setPreference(HOUSEHOLD, PAIR, "dolarapi", "blue");
    await fxRepo.syncFromServer(HOUSEHOLD);

    expect((await fxRepo.getPreference(HOUSEHOLD, PAIR)).preferredQuoteKind).toBe("blue");
    expect(await getDb().meta.get(markKey)).toBeDefined();
  });

  it("cuando el push entra a la primera no deja marca", async () => {
    vi.spyOn(fxPreferencesRepo, "set").mockResolvedValue(undefined);
    await fxRepo.setPreference(HOUSEHOLD, PAIR, "dolarapi", "blue");
    expect(await getDb().meta.get(markKey)).toBeUndefined();
  });

  it("un set exitoso posterior limpia la marca de un clear pendiente", async () => {
    vi.spyOn(fxPreferencesRepo, "clear").mockRejectedValueOnce(new Error("offline"));
    await fxRepo.clearPreference(HOUSEHOLD, PAIR);
    expect(await getDb().meta.get(markKey)).toBeDefined();

    vi.spyOn(fxPreferencesRepo, "set").mockResolvedValue(undefined);
    await fxRepo.setPreference(HOUSEHOLD, PAIR, "dolarapi", "blue");
    expect(await getDb().meta.get(markKey)).toBeUndefined();
  });
});
