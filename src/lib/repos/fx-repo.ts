import Dexie from "dexie";
import { getDb } from "../db/client";
import { isLocalDemoData } from "../demo/demo-session";
import type { FxCardOverrideRow, FxClosedOverrideRow, FxRateRow } from "../db/schema";
import { dayBefore } from "../dates/day-before";
import { pickOverride } from "../fx/override-pick";
import { type FxRateRecord, type FxResolution, resolveFxRate } from "../fx/resolve";
import { crossRates, parseRate, type ScaledRate } from "../fx/rate";
import { pickCardOverride, isCardOverrideInUse, type CardOverrideUsage } from "../../features/capture/card-rate-override";
import { newId, nowIso, todayIso } from "./ids";

// `import()` dinámico, no estático: `fx-overrides-repo.ts`/
// `fx-preferences-repo.ts` importan `supabase/client.ts`, que valida
// `env.ts` en el top-level del módulo. Un import estático acá arrastraría
// esa validación a CUALQUIER archivo que importe `fx-repo.ts` — que son
// decenas, la mayoría tests puros de lógica de captura/movimientos que
// nunca tocan Supabase y no mockean el módulo. El dynamic import solo
// resuelve cuando de verdad se llama a un método que sincroniza con el
// servidor.
const fxOverridesRepoAsync = () => import("./fx-overrides-repo").then((m) => m.fxOverridesRepo);
const fxPreferencesRepoAsync = () => import("./fx-preferences-repo").then((m) => m.fxPreferencesRepo);

const MANUAL_PROVIDER = "manual";

/**
 * Antes, una vez que un dispositivo cacheaba la cotización de HOY
 * (`source: "api"`), nunca más volvía a pedirla a `/api/fx` ese mismo día
 * — así que si el proveedor la corregía más tarde, dos dispositivos que la
 * cacharon en momentos distintos del día quedaban mostrando montos en base
 * distintos para el mismo saldo real, sin forma de notarlo. Revalidar cada
 * 15 minutos no compite con el objetivo de <5s de captura: solo se activa
 * cuando el caller pasa `liveRecalc: true` (patrimonio neto, saldos
 * consolidados) — `resolve()` para GUARDAR un movimiento (rate que se
 * congela) sigue sirviendo del cache de hoy sin round-trip extra.
 */
const FX_REFRESH_TTL_MS = 15 * 60_000;

/**
 * Último intento de revalidación por TTL, por par — si `/api/fx` no
 * resolvió (proveedor caído, fin de semana), `fetchedAt` no se actualiza y
 * sin esta marca cada recálculo repetiría el round-trip completo.
 */
const liveRefetchAttemptedAt = new Map<string, number>();

/**
 * #018 — push pendiente de una tasa de tarjeta del día. Clave por fila (el
 * `id` del override), no por par: puede haber varias el mismo día. Valor:
 * `createdBy` para el insert y `voided` si se deshizo antes de confirmarse.
 */
const cardPushKey = (householdId: string, id: string) => `fxCardOverridePush:${householdId}|${id}`;

interface PendingCardPush {
  createdBy: string;
  voided?: boolean;
}

/** Ventana de overrides que se sincroniza (los de tarjeta y los generales ya cerrados): la misma que usa el cron (`current_date - 62`). */
const OVERRIDE_WINDOW_DAYS = 62;

/** Última consulta de tasas de tarjeta por `householdId|day` — evita repetir la ida al servidor en una ráfaga de capturas. */
const CARD_SYNC_TTL_MS = 2 * 60_000;
const cardSyncAttemptedAt = new Map<string, number>();

/** `true` cuando el error de Supabase dice que la fila ya existía (insert idempotente). */
const isDuplicateKey = (error: unknown): boolean => (error as { code?: string } | null)?.code === "23505";
/** `true` cuando la RLS rechazó la escritura (rol sin `can_write`, sin sesión). */
const isPermissionDenied = (error: unknown): boolean => (error as { code?: string } | null)?.code === "42501";

/** Push de override que falló sin red — `syncFromServer` lo re-empuja y mientras tanto NO pisa ese par con el valor viejo del servidor. */
const overridePushKey = (householdId: string, base: string, quote: string) => `fxOverridePush:${householdId}|${base}|${quote}`;

/**
 * TEC-04 — push de preferencia (set o clear) que falló sin red. Mismo patrón que
 * `overridePushKey`: `syncFromServer` lo re-empuja y, mientras siga pendiente, NO
 * pisa ese par local con el valor del servidor (si no, un blue elegido offline
 * vuelve a "oficial" y un clear offline resucita la fila). Va por `meta`, no por
 * el outbox: la preferencia es una fila con PK (household, par), no un movimiento.
 */
const preferencePushKey = (householdId: string, currencyPair: string) => `fxPrefPush:${householdId}|${currencyPair}`;

interface PendingPreferencePush {
  clear?: boolean;
  preferredProvider?: string | null;
  preferredQuoteKind?: string | null;
}

/** `YYYY-MM-DD` de hoy menos `days` días, en UTC al mediodía (D10: nunca sobre una hora local que cruce el día). */
function todayIsoMinusDays(days: number): string {
  const d = new Date(`${todayIso()}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Primer día de la ventana de overrides, con un día de margen por el corte UTC. */
const overrideWindowStart = (): string => dayBefore(todayIsoMinusDays(OVERRIDE_WINDOW_DAYS));

/** Insert idempotente de una tasa de tarjeta; borra la clave `meta` solo cuando el servidor ya la tiene (o la rechazó por permisos). */
async function pushCardOverride(row: FxCardOverrideRow, createdBy: string): Promise<void> {
  const key = cardPushKey(row.householdId, row.id);
  try {
    const repo = await fxOverridesRepoAsync();
    try {
      await repo.insertCardDayOverride({ ...row, createdBy });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  } catch (error) {
    // Sin red: la clave sigue y `syncCardOverrides` reintenta. Sin permiso: no
    // se reintenta y la fila local se BORRA, igual que en `syncCardOverrides`:
    // no se muestra una tasa que el hogar no tiene.
    if (isPermissionDenied(error)) {
      await getDb().meta.delete(key);
      await getDb().fxCardOverrides.delete(row.id);
    }
    return;
  }
  // El usuario pudo deshacer mientras el insert viajaba: subir la anulación.
  const pending = await getDb().meta.get(key);
  if ((pending?.value as PendingCardPush | undefined)?.voided) {
    try {
      await (await fxOverridesRepoAsync()).voidCardDayOverride(row.id, row.day);
    } catch {
      await getDb().meta.put({ key, value: { createdBy: "", voided: true } satisfies PendingCardPush });
      return;
    }
  }
  await getDb().meta.delete(key);
}

/** ¿Otro movimiento vivo de tarjeta del mismo día ya congeló esta tasa? (ver `isCardOverrideInUse`). */
async function cardOverrideInUse(row: FxCardOverrideRow, txId: string): Promise<boolean> {
  const txs = await getDb()
    .transactions.where("[householdId+occurredAt]")
    .between([row.householdId, row.day], [row.householdId, `${row.day}\uffff`], true, true)
    .toArray();
  const candidates = txs.filter((t) => t.originalRate !== null && t.originalCurrency !== null);
  const accounts = await getDb().accounts.bulkGet([...new Set(candidates.map((t) => t.accountId))]);
  const byId = new Map(accounts.filter((a): a is NonNullable<typeof a> => !!a).map((a) => [a.id, a]));
  const usage: CardOverrideUsage[] = candidates.flatMap((t) => {
    const account = byId.get(t.accountId);
    if (!account) return [];
    return [
      {
        id: t.id,
        deletedAt: t.deletedAt,
        day: t.occurredAt.slice(0, 10),
        accountKind: account.kind,
        originalCurrency: t.originalCurrency,
        accountCurrency: t.currencyCode,
        originalRate: t.originalRate,
      },
    ];
  });
  return isCardOverrideInUse(row, usage, txId);
}

function toRecord(row: FxRateRow): FxRateRecord {
  return {
    base: row.base,
    quote: row.quote,
    asOf: row.asOf,
    provider: row.provider,
    quoteKind: row.quoteKind,
    rate: row.rate,
    fetchedAt: row.fetchedAt,
  };
}

async function ratesForPair(base: string, quote: string): Promise<FxRateRow[]> {
  return getDb()
    .fxRates.where("[base+quote]")
    .equals([base, quote])
    .toArray();
}

/** Una fila por `quoteKind`, la más reciente ≤ `date` — mismo criterio que usa `resolveFxRate` para elegir UNA, aplicado a cada variante para el picker de E6. */
function bestByQuoteKind(records: readonly FxRateRecord[], date: string): FxRateRecord[] {
  const best = new Map<string, FxRateRecord>();
  for (const r of records) {
    if (r.asOf > date) continue;
    const current = best.get(r.quoteKind);
    if (!current || r.asOf > current.asOf) best.set(r.quoteKind, r);
  }
  return [...best.values()];
}

/**
 * Solo Dexie, sin pushear al servidor — usado por `setManualOverride`
 * (después de pushear, con `asOf = hoy` igual que el `valid_from` que escribe
 * el servidor) y por `syncFromServer` (el valor YA vino del servidor: ahí
 * `asOf = valid_from` y `fetchedAt = created_at`, así local y servidor
 * desempatan con los mismos datos — #018).
 */
async function putManualOverrideLocal(
  householdId: string,
  base: string,
  quote: string,
  rate: ScaledRate,
  quoteKind: string,
  asOf: string = todayIso(),
  fetchedAt: string = nowIso(),
): Promise<void> {
  const row: FxRateRow = { base, quote, asOf, provider: MANUAL_PROVIDER, quoteKind, rate, bid: null, ask: null, fetchedAt, householdId };
  await getDb().fxRates.put(row);
}

const manualRowId = (r: FxRateRow) => `${r.base}|${r.quote}|${r.asOf}|${r.quoteKind}`;

export const fxRepo = {
  async getPreference(
    householdId: string,
    currencyPair: string
  ): Promise<{ preferredProvider?: string | undefined; preferredQuoteKind?: string | undefined }> {
    const row = await getDb().householdFxPreferences.get([householdId, currencyPair]);
    return {
      preferredProvider: row?.preferredProvider ?? undefined,
      preferredQuoteKind: row?.preferredQuoteKind ?? undefined,
    };
  },

  async setPreference(
    householdId: string,
    currencyPair: string,
    preferredProvider: string | null,
    preferredQuoteKind: string | null
  ): Promise<void> {
    await getDb().householdFxPreferences.put({ householdId, currencyPair, preferredProvider, preferredQuoteKind });
    // #052 — demo local: nada que subir y ninguna marca pendiente.
    if (isLocalDemoData()) return;
    // Best-effort: `household_fx_preferences` en el servidor (existía sin
    // ningún caller — ver `fx-preferences-repo.ts`) es lo que hace que
    // elegir blue/CCL en un dispositivo se vea en los demás. Si falla
    // (offline, RLS de un household ajeno) la elección local ya quedó
    // aplicada — nunca bloquea el guardado.
    try {
      await (await fxPreferencesRepoAsync()).set(householdId, currencyPair, preferredProvider, preferredQuoteKind);
      await getDb().meta.delete(preferencePushKey(householdId, currencyPair));
    } catch {
      // TEC-04: sin red o error del servidor, la preferencia sigue vigente local y
      // queda anotada para que `syncFromServer` la re-empuje (y no la pise).
      const pending: PendingPreferencePush = { preferredProvider, preferredQuoteKind };
      await getDb().meta.put({ key: preferencePushKey(householdId, currencyPair), value: pending });
    }
  },

  /** Borra la preferencia — a diferencia de `setPreference(pair, null, null)`, la FILA deja de existir (una fila con nulls igual "ancla" la moneda, ver `listPreferenceCurrencies`). */
  async clearPreference(householdId: string, currencyPair: string): Promise<void> {
    await getDb().householdFxPreferences.delete([householdId, currencyPair]);
    if (isLocalDemoData()) return;
    try {
      await (await fxPreferencesRepoAsync()).clear(householdId, currencyPair);
      await getDb().meta.delete(preferencePushKey(householdId, currencyPair));
    } catch {
      // TEC-04: la fila local ya se borró pero el servidor todavía la tiene; sin
      // marca, el próximo pull la resucitaría y se congelaría el rate equivocado.
      const pending: PendingPreferencePush = { clear: true };
      await getDb().meta.put({ key: preferencePushKey(householdId, currencyPair), value: pending });
    }
  },

  /**
   * Monedas con preferencia elegida contra `quote` (blue/CCL/"estándar"),
   * aunque nunca hayan tenido un override manual ni una cuenta — D32: sin
   * esto, aceptar la cotización sugerida al agregar una moneda (o volver a
   * "Estándar" desde un override) la dejaba sin ningún ancla en la lista y
   * desaparecía apenas se limpiaba el override.
   */
  async listPreferenceCurrencies(householdId: string, quote: string): Promise<string[]> {
    const rows = await getDb().householdFxPreferences.where("householdId").equals(householdId).toArray();
    const suffix = `/${quote}`;
    return rows.filter((r) => r.currencyPair.endsWith(suffix)).map((r) => r.currencyPair.slice(0, -suffix.length));
  },

  /**
   * Override manual "con vigencia": se guarda como una cotización más, con
   * `provider: 'manual'`, y gana siempre hasta que se reemplace.
   *
   * A8 — scoped por `householdId`: antes cualquier household con el mismo
   * par de monedas leía el override del otro (mismo `provider`/`quoteKind`
   * por default, sin dimensión de household en la fila).
   *
   * #060 — a los abiertos (`fxRates`) se suman los ya cerrados
   * (`fxClosedOverrides`): una carga retroactiva dentro de la vigencia de un
   * override cerrado congela la misma tasa que el cron.
   */
  async getManualOverride(
    householdId: string,
    base: string,
    quote: string,
    date: string = todayIso(),
  ): Promise<{ rate: ScaledRate; quoteKind: string } | null> {
    // `/currencies` guarda el override SIEMPRE en una única dirección
    // canónica (`moneda → household.baseCurrency`, ver esa página) —
    // nunca en la dirección que a este caller le toque pedir. "Pagar
    // tarjeta" con una cuenta de origen en la moneda BASE hacia una
    // tarjeta en otra moneda pide exactamente el par inverso al
    // guardado y antes de esto no lo encontraba. #018: las dos
    // direcciones compiten con la MISMA regla que el servidor
    // (`pickOverride` = `fx_override_rate`): vigentes a `date`
    // (`asOf <= date`), la más nueva gana, la inversa vuelve como 1/rate.
    const [direct, inverse, closed] = await Promise.all([
      ratesForPair(base, quote),
      ratesForPair(quote, base),
      getDb().fxClosedOverrides.where("householdId").equals(householdId).toArray(),
    ]);
    const manual = [...direct, ...inverse].filter((r) => r.provider === MANUAL_PROVIDER && r.householdId === householdId);
    const picked = pickOverride(
      [
        ...manual.map((r) => ({
          id: manualRowId(r),
          base: r.base,
          quote: r.quote,
          rate: r.rate,
          validFrom: r.asOf,
          validTo: null,
          scope: "all" as const,
          createdAt: r.fetchedAt,
        })),
        ...closed.map((r) => ({ ...r, scope: "all" as const })),
      ],
      { from: base, to: quote, day: date, scope: "all" },
    );
    if (!picked) return null;
    const row = manual.find((r) => manualRowId(r) === picked.id);
    // Un cerrado vino del servidor, que no guarda variante: "custom", igual que `/api/fx`.
    return { rate: picked.rate, quoteKind: row?.quoteKind ?? "custom" };
  },

  /**
   * `createdBy` es opcional para no romper los callers de test que no
   * simulan un usuario real — en producción `/currencies` y
   * `/accounts/resolve-fx` siempre lo pasan (`fx_overrides.created_by` es
   * nullable en el schema igual, así que un `undefined` no rompe el
   * insert, solo pierde autoría).
   */
  async setManualOverride(householdId: string, base: string, quote: string, rate: ScaledRate, quoteKind = "custom", createdBy?: string): Promise<void> {
    await putManualOverrideLocal(householdId, base, quote, rate, quoteKind);
    if (isLocalDemoData()) return;
    // Best-effort — ver la nota de `setPreference`. Acá además es lo que
    // hace que los cron jobs server-side (recurrentes, resolución de
    // `needs_fx` en lote) vean el mismo override que ve el cliente: antes
    // `fx_overrides` quedaba siempre vacía.
    if (createdBy) {
      try {
        await (await fxOverridesRepoAsync()).setOverride(householdId, base, quote, rate, createdBy);
        await getDb().meta.delete(overridePushKey(householdId, base, quote));
      } catch {
        // Sin red o error del servidor: el override local ya está aplicado.
        // Queda anotado para que `syncFromServer` lo re-empuje en el próximo
        // pull — sin esto, el pull pisaría este override con el del servidor.
        await getDb().meta.put({ key: overridePushKey(householdId, base, quote), value: { rate: rate.toString(), createdBy } });
      }
    }
  },

  /**
   * Monedas con override manual contra `quote` para este household, aunque
   * ninguna cuenta las use — E6 ("Agregar una moneda") las suma a la lista
   * de pares además de las que ya aportan las cuentas.
   *
   * Sin test directo: su `.between()` con `Dexie.minKey`/`Dexie.maxKey`
   * sobre el índice compuesto `[householdId+base+quote]` tira `DataError`
   * bajo `fake-indexeddb` (la librería de test), sea cual sea el estado de
   * la tabla — no se pudo reproducir el bug de D32 pasando por acá por esa
   * razón, ver `fx-repo.test.ts`. Funciona en el browser real (la propia
   * pantalla de E6 lo usa hoy sin errores reportados); si algún día hay que
   * tocar esta query, verificar manual en `/currencies`, no solo con
   * `pnpm test`.
   */
  async listOverrideCurrencies(householdId: string, quote: string): Promise<string[]> {
    const rows = await getDb()
      .fxRates.where("[householdId+base+quote]")
      .between([householdId, Dexie.minKey, Dexie.minKey], [householdId, Dexie.maxKey, Dexie.maxKey])
      .toArray();
    return [...new Set(rows.filter((r) => r.provider === MANUAL_PROVIDER && r.quote === quote).map((r) => r.base))];
  },

  async clearManualOverride(householdId: string, base: string, quote: string): Promise<void> {
    const rows = await ratesForPair(base, quote);
    const manualKeys = rows
      .filter((r) => r.provider === MANUAL_PROVIDER && r.householdId === householdId)
      .map((r): [string, string, string, string, string] => [r.base, r.quote, r.asOf, r.provider, r.quoteKind]);
    await getDb().fxRates.bulkDelete(manualKeys);
    if (isLocalDemoData()) return;
    try {
      await (await fxOverridesRepoAsync()).clearOverride(householdId, base, quote);
      await getDb().meta.delete(overridePushKey(householdId, base, quote));
    } catch {
      // Sin red o error del servidor: el override local ya se limpió. Igual
      // que en `setManualOverride`, queda pendiente para el próximo pull —
      // si no, `syncFromServer` resucitaría el override recién borrado.
      await getDb().meta.put({ key: overridePushKey(householdId, base, quote), value: { clear: true } });
    }
  },

  /**
   * "Eliminar moneda" (D32) — solo tiene sentido para una moneda que
   * ninguna cuenta usa: si hay una cuenta en esa moneda, la moneda sigue
   * necesitando una cotización a la base pase lo que pase acá, y el caller
   * no debe ofrecer esta acción. Borra las dos anclas (override +
   * preferencia) — dejar cualquiera de las dos viva la resucitaría en la
   * lista sola.
   */
  async forgetCurrency(householdId: string, base: string, quote: string): Promise<void> {
    await Promise.all([fxRepo.clearManualOverride(householdId, base, quote), fxRepo.clearPreference(householdId, `${base}/${quote}`)]);
  },

  /** Cotizaciones de proveedor: globales, sin household (Patrón C) — `householdId: ""`. */
  async cacheQuotes(records: FxRateRecord[]): Promise<void> {
    const rows: FxRateRow[] = records.map((r) => ({ ...r, bid: null, ask: null, householdId: "" }));
    await getDb().fxRates.bulkPut(rows);
  },

  /**
   * Trae los overrides y preferencias vigentes del servidor y los cachea
   * en Dexie — es lo que hace visible en ESTE dispositivo un override que
   * se cargó en otro, o desde otro miembro del household. Deliberadamente
   * NO se llama desde `resolve()`: agregarle un round-trip a Supabase al
   * camino de "cargar un gasto" viola el objetivo de <5s de CLAUDE.md, y
   * además `resolve()` corre en cada guardado de movimiento — no es el
   * lugar para sincronizar. Se llama explícito desde `/currencies` (al
   * entrar a la pantalla y al tocar "Actualizar"), que es donde de verdad
   * importa ver el estado real del household.
   */
  async syncFromServer(householdId: string): Promise<void> {
    if (isLocalDemoData()) return;
    const [overridesRepo, preferencesRepo] = await Promise.all([fxOverridesRepoAsync(), fxPreferencesRepoAsync()]);

    // Primero re-empujar los overrides cuyo push original falló sin red —
    // y no pisar localmente los pares que sigan pendientes: el valor local
    // es más nuevo que el que tiene el servidor.
    const pendingPushes = await getDb().meta.where("key").startsWith(`fxOverridePush:${householdId}|`).toArray();
    const stillPending = new Set<string>();
    for (const pendingPush of pendingPushes) {
      const [, base, quote] = pendingPush.key.slice("fxOverridePush:".length).split("|");
      const value = pendingPush.value as { rate?: string; createdBy?: string; clear?: boolean };
      try {
        if (value.clear) await overridesRepo.clearOverride(householdId, base!, quote!);
        else await overridesRepo.setOverride(householdId, base!, quote!, BigInt(value.rate!), value.createdBy!);
        await getDb().meta.delete(pendingPush.key);
      } catch {
        stillPending.add(`${base}|${quote}`);
      }
    }

    // TEC-04 — igual para las preferencias: re-empujar las pendientes y no pisar
    // localmente (set ni clear) los pares que sigan sin llegar al servidor.
    const pendingPrefs = await getDb().meta.where("key").startsWith(`fxPrefPush:${householdId}|`).toArray();
    const prefsStillPending = new Set<string>();
    for (const pendingPref of pendingPrefs) {
      const currencyPair = pendingPref.key.slice(`fxPrefPush:${householdId}|`.length);
      const value = pendingPref.value as PendingPreferencePush;
      try {
        if (value.clear) await preferencesRepo.clear(householdId, currencyPair);
        else await preferencesRepo.set(householdId, currencyPair, value.preferredProvider ?? null, value.preferredQuoteKind ?? null);
        await getDb().meta.delete(pendingPref.key);
      } catch {
        prefsStillPending.add(currencyPair);
      }
    }

    const [general, preferences] = await Promise.all([
      overridesRepo.listGeneralSince(householdId, overrideWindowStart()),
      preferencesRepo.listForHousehold(householdId),
    ]);
    const overrides = general.filter((o) => o.validTo === null);
    // #060 — los cerrados se reemplazan enteros: nunca se editan en local, el servidor manda.
    const closed = general.flatMap((o): FxClosedOverrideRow[] =>
      o.validTo === null
        ? []
        : [{ id: o.id, householdId, base: o.baseCurrency, quote: o.quoteCurrency, rate: o.rate, validFrom: o.validFrom, validTo: o.validTo, createdAt: o.createdAt }],
    );
    await getDb().transaction("rw", getDb().fxClosedOverrides, async () => {
      await getDb().fxClosedOverrides.where("householdId").equals(householdId).delete();
      await getDb().fxClosedOverrides.bulkPut(closed);
    });
    await Promise.all([
      ...overrides.filter((o) => !stillPending.has(`${o.baseCurrency}|${o.quoteCurrency}`)).map((o) => putManualOverrideLocal(householdId, o.baseCurrency, o.quoteCurrency, o.rate, "custom", o.validFrom, o.createdAt)),
      ...preferences.filter((p) => !prefsStillPending.has(p.currencyPair)).map((p) => getDb().householdFxPreferences.put({ householdId, currencyPair: p.currencyPair, preferredProvider: p.preferredProvider, preferredQuoteKind: p.preferredQuoteKind })),
    ]);

    // TEC-03 — el `put` de arriba solo suma. Un override que otro
    // dispositivo/miembro quitó o reemplazó seguiría vivo acá (paso 1 de la
    // cadena FX) y su rate se congelaría en cada movimiento nuevo. Se borran
    // las filas manuales del household que no coinciden con un override
    // activo del servidor, salvo las de pares que siguen pendientes de subir
    // (más nuevas que el servidor). Filtro estricto a `provider === "manual"`.
    //
    // #018 (C06) — la comparación es por la terna `(base, quote, asOf)`, no
    // solo por par: antes cada sync escribía `asOf = hoy`, así que cada
    // dispositivo acumuló una fila por par y por día sincronizado. Con la
    // regla `asOf DESC`, una de esas filas heredadas le ganaría a la real
    // (`asOf = valid_from`) y el celular y la PC verían tasas distintas.
    const activeTriples = new Set(overrides.map((o) => `${o.baseCurrency}|${o.quoteCurrency}|${o.validFrom}`));
    const staleRows = (await getDb().fxRates.toArray()).filter(
      (r) =>
        r.provider === MANUAL_PROVIDER &&
        r.householdId === householdId &&
        !stillPending.has(`${r.base}|${r.quote}`) &&
        !activeTriples.has(`${r.base}|${r.quote}|${r.asOf}`),
    );
    await getDb().fxRates.bulkDelete(staleRows.map((r) => [r.base, r.quote, r.asOf, r.provider, r.quoteKind]));

    // #018 — tasas de tarjeta del día. Falla aparte: sin red o sin la columna
    // `scope` todavía, los overrides generales ya quedaron sincronizados.
    try {
      await fxRepo.syncCardOverrides(householdId);
    } catch (error) {
      if (typeof console !== "undefined") console.warn("[fx] syncCardOverrides falló:", error);
    }
  },

  /**
   * #018 — guarda la tasa de tarjeta de un día (`scope = 'credit_card'`) y la
   * sube al servidor sin bloquear: la fila local y la clave `meta` se escriben
   * ANTES del push, así un pull concurrente nunca la pisa mientras viaja.
   * Devuelve el `id` para que "Deshacer" pueda anularla. En modo demo no hay
   * red (ni clave `meta`): la fila vive solo en Dexie.
   */
  async setCardDayOverride(params: {
    householdId: string;
    base: string;
    quote: string;
    rate: ScaledRate;
    day: string;
    createdBy?: string | undefined;
  }): Promise<string> {
    const { householdId, base, quote, rate, day, createdBy } = params;
    const row: FxCardOverrideRow = { id: newId(), householdId, base, quote, day, rate, createdAt: nowIso(), voided: false };
    await getDb().fxCardOverrides.put(row);
    if (isLocalDemoData() || !createdBy) return row.id;

    const key = cardPushKey(householdId, row.id);
    const pending: PendingCardPush = { createdBy };
    await getDb().meta.put({ key, value: pending });
    void pushCardOverride(row, createdBy);
    return row.id;
  },

  /**
   * #018 — "Deshacer" el guardado que creó el override. Lo anula salvo que
   * otro movimiento vivo del mismo día ya lo esté usando (devuelve `false`).
   * Si había otro override de tarjeta anterior ese día, vuelve a regir ese.
   */
  async undoCardDayOverride(householdId: string, id: string, txId: string): Promise<boolean> {
    const row = await getDb().fxCardOverrides.get(id);
    if (!row || row.voided) return false;
    if (await cardOverrideInUse(row, txId)) return false;

    await getDb().fxCardOverrides.update(id, { voided: true });
    if (isLocalDemoData()) return true;

    const key = cardPushKey(householdId, id);
    const pending = await getDb().meta.get(key);
    if (pending) {
      // El insert todavía no se confirmó: se sube anulado (o ya anulado).
      await getDb().meta.put({ key, value: { ...(pending.value as PendingCardPush), voided: true } satisfies PendingCardPush });
      return true;
    }
    try {
      await (await fxOverridesRepoAsync()).voidCardDayOverride(id, row.day);
    } catch {
      // Sin red: queda anotado para que `syncCardOverrides` lo anule después.
      // `createdBy` no se usa para anular, pero el valor lo exige el tipo.
      await getDb().meta.put({ key, value: { createdBy: "", voided: true } satisfies PendingCardPush });
    }
    return true;
  },

  /**
   * #018 — re-empuja las tasas de tarjeta pendientes y reemplaza las locales
   * de la ventana de 62 días por las del servidor. Corta TODO el I/O en modo
   * demo (no lee ni escribe la base real). Con `day`, deduplica por
   * `householdId|day` con TTL de 2 minutos (la ráfaga no repite consultas).
   */
  async syncCardOverrides(householdId: string, opts: { day?: string } = {}): Promise<void> {
    if (isLocalDemoData()) return;
    const ttlKey = opts.day ? `${householdId}|${opts.day}` : null;
    if (ttlKey && Date.now() - (cardSyncAttemptedAt.get(ttlKey) ?? 0) < CARD_SYNC_TTL_MS) return;
    const repo = await fxOverridesRepoAsync();

    const pendingKeys = await getDb().meta.where("key").startsWith(`fxCardOverridePush:${householdId}|`).toArray();
    const stillPending = new Set<string>();
    for (const entry of pendingKeys) {
      const id = entry.key.slice(`fxCardOverridePush:${householdId}|`.length);
      const value = entry.value as PendingCardPush;
      const row = await getDb().fxCardOverrides.get(id);
      if (!row) {
        await getDb().meta.delete(entry.key);
        continue;
      }
      try {
        if (value.createdBy) {
          try {
            await repo.insertCardDayOverride({ ...row, createdBy: value.createdBy });
          } catch (error) {
            if (!isDuplicateKey(error)) throw error;
          }
        }
        if (value.voided || row.voided) await repo.voidCardDayOverride(id, row.day);
        await getDb().meta.delete(entry.key);
      } catch (error) {
        if (isPermissionDenied(error)) {
          // Rol sin permiso de escritura: no se reintenta y la fila local se
          // borra (no se muestra una tasa que el hogar no tiene).
          await getDb().meta.delete(entry.key);
          await getDb().fxCardOverrides.delete(id);
        } else {
          stillPending.add(id);
        }
      }
    }

    const since = overrideWindowStart();
    const server = await repo.listCardDayOverrides(householdId, since);
    // El TTL se marca recién con la consulta lograda: un fallo de red no bloquea el reintento.
    if (ttlKey) cardSyncAttemptedAt.set(ttlKey, Date.now());
    const local = await getDb().fxCardOverrides.where("householdId").equals(householdId).toArray();
    const staleIds = local.filter((r) => r.day >= since && !stillPending.has(r.id)).map((r) => r.id);
    await getDb().fxCardOverrides.bulkDelete(staleIds);
    await getDb().fxCardOverrides.bulkPut(server.filter((r) => !stillPending.has(r.id)));
  },

  /**
   * Resuelve el rate para `base -> quote` en `date`: override manual >
   * cache local > `/api/fx` si hay red y no había nada > `pending`. Nunca
   * llama a un proveedor externo directo — siempre pasa por la ruta.
   */
  async resolve(params: {
    householdId: string;
    base: string;
    quote: string;
    date: string;
    /** Botón "Actualizar" de E6: pega a `/api/fx` aunque el cache ya tenga la cotización de hoy. El override manual sigue ganando igual — esto nunca lo pisa. */
    forceRefresh?: boolean;
    /**
     * Para pantallas que recalculan un agregado EN VIVO (patrimonio neto,
     * saldos consolidados) y no para congelar el rate de un movimiento: se
     * permite revalidar una cotización de hoy contra el servidor si el
     * cache tiene más de `FX_REFRESH_TTL_MS`. Deliberadamente `false` por
     * default — el camino de captura (`save-transaction.ts` y afines)
     * necesita servir del cache al instante, nunca agregar un round-trip
     * extra a los <5s de guardar un gasto.
     */
    liveRecalc?: boolean;
    /**
     * Interno — corta la recursión de la resolución cruzada: las patas de
     * un cross (`base → pivote`, `pivote → quote`) se resuelven con esto en
     * `true` para que nunca intenten triangular a su vez.
     */
    crossDisabled?: boolean;
    /**
     * #018 — alcance de la tasa: con `"credit_card"` la tasa de tarjeta del
     * hogar para ese día (si la hay) gana sobre todo lo demás; si no hay, la
     * cadena sigue como siempre. Solo para la primera conversión de la captura
     * (moneda tipeada → cuenta tarjeta): las patas de la resolución cruzada
     * NUNCA propagan el alcance, y patrimonio/inversiones no lo piden.
     */
    scope?: "credit_card";
  }): Promise<FxResolution> {
    const { householdId, base, quote, date, forceRefresh = false, liveRecalc = false, crossDisabled = false, scope } = params;
    if (base === quote) {
      return resolveFxRate({ base, quote, date, ratesForPair: [] });
    }

    if (scope === "credit_card") {
      const dayRows = await getDb().fxCardOverrides.where("[householdId+day]").equals([householdId, date]).toArray();
      const card = pickCardOverride(dayRows, base, quote, date);
      if (card) {
        return { source: "manual", rate: card.rate, provider: null, quoteKind: "card", asOf: date, isStale: false, overrideScope: "credit_card" };
      }
    }

    const pair = `${base}/${quote}`;
    const [manualOverride, preference, cachedRows] = await Promise.all([
      fxRepo.getManualOverride(householdId, base, quote, date),
      fxRepo.getPreference(householdId, pair),
      ratesForPair(base, quote),
    ]);

    let resolution: FxResolution = {
      ...resolveFxRate({
        base,
        quote,
        date,
        manualOverride,
        ratesForPair: cachedRows.map(toRecord),
        preferredProvider: preference.preferredProvider,
        preferredQuoteKind: preference.preferredQuoteKind,
      }),
      availableQuoteKinds: bestByQuoteKind(cachedRows.map(toRecord), date),
    };

    const isOnline = typeof navigator === "undefined" || navigator.onLine;
    // A8 — antes solo se consultaba la red cuando el local daba `pending`.
    // Con cache viejo, un movimiento de HOY quedaba `inherited` (con
    // `isStale: true`) sin volver a intentar la red, aunque hubiera
    // conexión — se sigue prefiriendo el cache si ya tiene la cotización
    // de hoy (`resolution.source === "api"`), pero un `inherited` para la
    // fecha de hoy vale la pena refrescar.
    const todayCacheAgeMs =
      resolution.source === "api" && resolution.asOf === date
        ? (() => {
            const match = cachedRows.find((r) => r.asOf === date && r.provider === resolution.provider && r.quoteKind === resolution.quoteKind);
            return match ? Date.now() - new Date(match.fetchedAt).getTime() : null;
          })()
        : null;
    const ttlKey = `${householdId}|${base}|${quote}|${date}`;
    const ttlRefetch =
      liveRecalc &&
      todayCacheAgeMs !== null &&
      todayCacheAgeMs > FX_REFRESH_TTL_MS &&
      Date.now() - (liveRefetchAttemptedAt.get(ttlKey) ?? 0) > FX_REFRESH_TTL_MS;
    const shouldRefetch = forceRefresh || resolution.source === "pending" || (resolution.source === "inherited" && date === todayIso()) || ttlRefetch;
    // Cuando el ÚNICO motivo del refetch es el TTL ya hay una cotización de
    // hoy servible: el timeout es corto para que una red colgada (portal
    // cautivo, `onLine` mintiendo) no deje el patrimonio neto en skeleton.
    const ttlOnly = ttlRefetch && !forceRefresh && resolution.source === "api";
    if (ttlOnly) liveRefetchAttemptedAt.set(ttlKey, Date.now());
    // #052 — demo local: nunca a `/api/fx` (devolvería 401). Sin cotización queda `pending`, jamás rate = 1.
    if (shouldRefetch && isOnline && !isLocalDemoData()) {
      try {
        const url = new URL("/api/fx", typeof window !== "undefined" ? window.location.origin : "http://localhost");
        url.searchParams.set("base", base);
        url.searchParams.set("quote", quote);
        url.searchParams.set("date", date);
        url.searchParams.set("householdId", householdId);
        if (preference.preferredProvider) url.searchParams.set("provider", preference.preferredProvider);
        if (preference.preferredQuoteKind) url.searchParams.set("quoteKind", preference.preferredQuoteKind);

        // Acotado siempre: si expira, cae al catch y se sirve lo local
        // (cache o `pending`) — el guardado nunca se bloquea (CLAUDE.md).
        const res = await fetch(url.toString(), { signal: AbortSignal.timeout(ttlOnly ? 4_000 : 10_000) });
        if (res.ok) {
          const data = (await res.json()) as {
            rate: string | null;
            provider: string | null;
            quoteKind: string | null;
            asOf: string | null;
            availableQuoteKinds?: Array<{ quoteKind: string; rate: string; asOf: string; provider: string }>;
          };
          // Todas las variantes que trajo la ruta (blue/CCL/tarjeta, no
          // solo la que quedó resuelta) se cachean acá — sin esto, el
          // picker de E6 solo podría ofrecer la que ya se había resuelto
          // antes, porque `/api/fx` es la única puerta a un proveedor
          // externo y el resto se descartaba en silencio.
          const variantRecords: FxRateRecord[] = (data.availableQuoteKinds ?? []).map((q) => ({
            base,
            quote,
            asOf: q.asOf,
            provider: q.provider,
            quoteKind: q.quoteKind,
            rate: parseRate(q.rate),
            fetchedAt: nowIso(),
          }));
          // La variante resuelta SIEMPRE entra explícita, esté o no en
          // `availableQuoteKinds` — una respuesta que no la mande ahí (un
          // proveedor viejo, un mock de test) no debe perder el rate que
          // sí vino en `data.rate`.
          const resolvedRecord: FxRateRecord | null =
            data.rate !== null && data.provider && data.quoteKind && data.asOf
              ? { base, quote, asOf: data.asOf, provider: data.provider, quoteKind: data.quoteKind, rate: parseRate(data.rate), fetchedAt: nowIso() }
              : null;
          const freshRecords = resolvedRecord
            ? [resolvedRecord, ...variantRecords.filter((v) => v.quoteKind !== resolvedRecord.quoteKind)]
            : variantRecords;
          if (freshRecords.length > 0) await fxRepo.cacheQuotes(freshRecords);

          if (resolvedRecord) {
            // Un record fresco con la misma identidad (asOf+provider+
            // quoteKind) que uno cacheado lo REEMPLAZA para esta resolución
            // — sin el filtro, el viejo ganaba el empate y el caller recibía
            // el rate desactualizado aunque el cache de Dexie ya tuviera el
            // corregido (recién visible en el próximo resolve).
            const identity = (r: FxRateRecord) => `${r.base}|${r.quote}|${r.asOf}|${r.provider}|${r.quoteKind}`;
            const freshIdentities = new Set(freshRecords.map(identity));
            resolution = resolveFxRate({
              base,
              quote,
              date,
              manualOverride,
              ratesForPair: [...cachedRows.map(toRecord).filter((r) => !freshIdentities.has(identity(r))), ...freshRecords],
              preferredProvider: preference.preferredProvider,
              preferredQuoteKind: preference.preferredQuoteKind,
            });
          }
          resolution = { ...resolution, availableQuoteKinds: freshRecords.length > 0 ? freshRecords : resolution.availableQuoteKinds };
        } else if (typeof console !== "undefined") {
          // Antes esto era indistinguible de "no hay red": una moneda mal
          // configurada (400) y un fallo real de proveedor (500/502) daban
          // el mismo resultado — `pending`, sin rastro. El guardado sigue
          // sin bloquearse (se devuelve `resolution` tal cual estaba).
          console.warn(`[fx] /api/fx respondió ${res.status} para ${base}/${quote}`);
        }
      } catch (error) {
        // Sin red o la API falló: se guarda igual sin conversión (needs_fx). Nunca bloquea.
        if (typeof console !== "undefined") console.warn(`[fx] resolve(${base}/${quote}) falló:`, error);
      }
    }

    // Resolución CRUZADA — el paso derivado que corre solo cuando la cadena
    // directa (override > hoy > heredada) terminó en `pending`: ningún
    // proveedor cotiza el par literal (EUR/ARS es el caso canónico), pero
    // las dos patas contra un pivote sí existen (EUR/USD por frankfurter,
    // USD/ARS por dolarapi). La tasa compuesta no es un valor inventado —
    // es el producto de dos cotizaciones reales, trazable por el
    // `provider: "cross:<pivote>"` — así que no viola la prohibición del
    // rate = 1 de `CLAUDE.md`. Pivotes: la moneda base del household
    // primero (sus pares son los que el household ya trackea), USD después
    // (el ancla común de dolarapi + frankfurter). Cada pata pasa por esta
    // misma resolución (override manual y preferencia de quoteKind del par
    // incluidos), con `crossDisabled` para no triangular en cascada.
    if (resolution.source === "pending" && !crossDisabled) {
      const household = await getDb().households.get(householdId);
      const pivots = [...new Set([household?.baseCurrency, "USD"])].filter((p): p is string => !!p && p !== base && p !== quote);
      for (const pivot of pivots) {
        const [toPivot, fromPivot] = await Promise.all([
          fxRepo.resolve({ householdId, base, quote: pivot, date, forceRefresh, liveRecalc, crossDisabled: true }),
          fxRepo.resolve({ householdId, base: pivot, quote, date, forceRefresh, liveRecalc, crossDisabled: true }),
        ]);
        if (toPivot.rate === null || fromPivot.rate === null) continue;
        const legs = [toPivot, fromPivot];
        // La pata más débil manda: si alguna es heredada (o vieja), la
        // compuesta también lo es — nunca se disfraza de cotización del día.
        const source = legs.some((l) => l.source === "inherited" || l.isStale) ? "inherited" : legs.some((l) => l.source === "manual") ? "manual" : "api";
        resolution = {
          source,
          rate: crossRates(toPivot.rate, fromPivot.rate),
          provider: `cross:${pivot}`,
          quoteKind: fromPivot.quoteKind ?? toPivot.quoteKind,
          // La fecha efectiva de la compuesta es la de su pata más vieja.
          asOf: legs.map((l) => l.asOf).filter((a): a is string => a !== null).sort()[0] ?? date,
          isStale: legs.some((l) => l.isStale),
          availableQuoteKinds: resolution.availableQuoteKinds,
        };
        break;
      }
    }

    return resolution;
  },
};
