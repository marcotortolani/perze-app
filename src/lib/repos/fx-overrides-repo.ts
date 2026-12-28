import { createClient } from "../supabase/client";
import { formatRate, parseRate, type ScaledRate } from "../fx/rate";
import { dayBefore } from "../dates/day-before";
import { newId, todayIso } from "./ids";

export interface FxOverrideRow {
  id: string;
  householdId: string;
  baseCurrency: string;
  quoteCurrency: string;
  rate: ScaledRate;
  validFrom: string;
  /** Último día de vigencia (`YYYY-MM-DD`, inclusive); `null` = sigue abierto. */
  validTo: string | null;
  createdBy: string | null;
  /** ISO tal cual lo devuelve el servidor (`…+00:00`): comparar siempre con `Date.parse`. */
  createdAt: string;
}

/** Fila de tarjeta del servidor (`scope = 'credit_card'`), ya en la forma local. */
export interface FxCardOverrideServerRow {
  id: string;
  householdId: string;
  base: string;
  quote: string;
  day: string;
  rate: ScaledRate;
  createdAt: string;
  voided: boolean;
}

/**
 * `fx_overrides` en el servidor (01-arquitectura-datos.md § 2.6, tabla ya
 * creada con RLS desde `20260801010800_fx_overrides.sql`) — hasta acá,
 * `fx-repo.ts` solo escribía el override en Dexie: cada dispositivo/
 * miembro del household veía una cotización manual distinta, y el cron
 * `materialize_recurring_transactions()` (`perze-materialize-recurring`,
 * `20260801160000_cron_engines.sql`, que sí consulta `fx_overrides`) nunca
 * veía el override porque la tabla quedaba siempre vacía. Bitácora
 * inmutable por convención de app: nunca se pisa `rate` de una fila
 * existente, se cierra su vigencia (`valid_to`) y se abre una nueva.
 */
export const fxOverridesRepo = {
  /**
   * Overrides GENERALES (`scope = 'all'`) del household: los abiertos y, desde
   * #060, los cerrados que rigieron algún día desde `since` (`YYYY-MM-DD`) —
   * para hidratar el cache local de otros dispositivos/miembros. Una sola
   * consulta: si otro miembro cierra uno mientras tanto, aparece una vez, no
   * cero ni dos. Los anulados (`valid_to < valid_from`) no rigen nunca.
   * Los de tarjeta (#018) tienen siempre `valid_to` y van por
   * `listCardDayOverrides`.
   */
  async listGeneralSince(householdId: string, since: string): Promise<FxOverrideRow[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("fx_overrides")
      .select("id, household_id, base_currency, quote_currency, rate::text, valid_from, valid_to, created_by, created_at")
      .eq("household_id", householdId)
      .eq("scope", "all")
      .or(`valid_to.is.null,valid_to.gte.${since}`)
      .returns<Array<{ id: string; household_id: string; base_currency: string; quote_currency: string; rate: string; valid_from: string; valid_to: string | null; created_by: string | null; created_at: string }>>();
    if (error) throw error;
    return (data ?? []).filter((r) => r.valid_to === null || r.valid_to >= r.valid_from).map((r) => ({
      id: r.id,
      householdId: r.household_id,
      baseCurrency: r.base_currency,
      quoteCurrency: r.quote_currency,
      rate: parseRate(r.rate),
      validFrom: r.valid_from,
      validTo: r.valid_to,
      createdBy: r.created_by,
      createdAt: r.created_at,
    }));
  },

  async setOverride(householdId: string, base: string, quote: string, rate: ScaledRate, createdBy: string): Promise<void> {
    const supabase = createClient();
    const today = todayIso();
    // Cierra la vigencia anterior (si hay) el día previo — nunca el mismo
    // `valid_from` que la fila nueva, o las dos coinciden en la consulta
    // "vigente hoy" del cron (`valid_from <= hoy AND valid_to >= hoy`) y
    // el orden entre ellas queda indefinido.
    const { error: closeError } = await supabase
      .from("fx_overrides")
      .update({ valid_to: dayBefore(today) } as never)
      .eq("household_id", householdId)
      .eq("base_currency", base)
      .eq("quote_currency", quote)
      .eq("scope", "all")
      .is("valid_to", null);
    if (closeError) throw closeError;

    const { error } = await supabase.from("fx_overrides").insert({
      id: newId(),
      household_id: householdId,
      base_currency: base,
      quote_currency: quote,
      rate: formatRate(rate),
      valid_from: today,
      created_by: createdBy,
    } as never);
    if (error) throw error;
  },

  /** "Quiero volver a una cotización de mercado": cierra la vigencia sin abrir una nueva. */
  async clearOverride(householdId: string, base: string, quote: string): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase
      .from("fx_overrides")
      .update({ valid_to: dayBefore(todayIso()) } as never)
      .eq("household_id", householdId)
      .eq("base_currency", base)
      .eq("quote_currency", quote)
      .eq("scope", "all")
      .is("valid_to", null);
    if (error) throw error;
  },

  /**
   * #018 — tasa de tarjeta del día. Inserta una fila `scope = 'credit_card'`
   * con `valid_from = valid_to = day`; `created_at` lo manda el cliente para
   * que local y servidor desempaten igual. Lanza el error de Supabase tal cual
   * (el caller trata `23505` = ya estaba como éxito: insert idempotente).
   */
  async insertCardDayOverride(row: {
    id: string;
    householdId: string;
    base: string;
    quote: string;
    rate: ScaledRate;
    day: string;
    createdBy: string;
    createdAt: string;
  }): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase.from("fx_overrides").insert({
      id: row.id,
      household_id: row.householdId,
      base_currency: row.base,
      quote_currency: row.quote,
      rate: formatRate(row.rate),
      valid_from: row.day,
      valid_to: row.day,
      scope: "credit_card",
      reason: "capture",
      created_by: row.createdBy,
      created_at: row.createdAt,
      // `rate` viaja como texto (numeric(24,12) sin perder precisión); los tipos generados lo declaran `number`.
    } as never);
    if (error) throw error;
  },

  /** Anula (deshacer): `valid_to = valid_from - 1`. Solo toca filas de tarjeta. */
  async voidCardDayOverride(id: string, day: string): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase
      .from("fx_overrides")
      .update({ valid_to: dayBefore(day) })
      .eq("id", id)
      .eq("scope", "credit_card");
    if (error) throw error;
  },

  /** Tasas de tarjeta desde `since` (`YYYY-MM-DD`), incluidas las anuladas (la regla las ignora, pero así se sincroniza el deshacer). */
  async listCardDayOverrides(householdId: string, since: string): Promise<FxCardOverrideServerRow[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("fx_overrides")
      .select("id, household_id, base_currency, quote_currency, rate::text, valid_from, valid_to, created_at")
      .eq("household_id", householdId)
      .eq("scope", "credit_card")
      .gte("valid_from", since)
      .returns<Array<{ id: string; household_id: string; base_currency: string; quote_currency: string; rate: string; valid_from: string; valid_to: string | null; created_at: string }>>();
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      householdId: r.household_id,
      base: r.base_currency,
      quote: r.quote_currency,
      day: r.valid_from,
      rate: parseRate(r.rate),
      createdAt: r.created_at,
      // Se calcula en JS, no en la query: `valid_to < valid_from` = anulada.
      voided: r.valid_to !== null && r.valid_to < r.valid_from,
    }));
  },
};
