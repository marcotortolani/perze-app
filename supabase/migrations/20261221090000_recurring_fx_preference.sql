-- #059 — El cron de recurrentes usa la variante de cotización preferida del hogar.
--
-- `materialize_recurring_transactions()` caía a `fx_rates` con `ORDER BY as_of DESC
-- LIMIT 1`, sin mirar `quote_kind`: en un par con varias variantes (ARS: blue, oficial,
-- tarjeta) un recurrente podía salir con otra tasa que la misma carga hecha a mano.
--
-- Copia de la función de `20261202090000_fx_overrides_scope_tiebreak.sql` con un solo
-- cambio, igual en las dos conversiones (regla → cuenta y cuenta → base): se prefieren
-- las filas que coinciden con `household_fx_preferences` del par, como `resolveFxRate`
-- (`src/lib/fx/resolve.ts`):
--   - un `preferred_provider` o `preferred_quote_kind` en NULL no filtra;
--   - la variante preferida gana aunque haya otra más reciente;
--   - sin filas de la variante preferida hasta ese día (o sin preferencia), el orden de
--     antes: la más reciente. (Única diferencia con el cliente: si la variante preferida
--     solo tiene filas posteriores, `resolveFxRate` da `pending`.)
-- El override manual sigue ganando y nada cambia en el diferimiento ni en `pending`.
-- Los movimientos ya materializados no se tocan: su rate está congelado.
-- `CREATE OR REPLACE` conserva el dueño y el REVOKE de `20260808100000_*`.
--
-- Rollback: nueva migración con el `CREATE OR REPLACE` de
-- `materialize_recurring_transactions()` de `20261202090000_*`. No borra datos.

CREATE OR REPLACE FUNCTION public.materialize_recurring_transactions()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  r RECORD;
  v_floor date;
  v_ceiling date;
  v_day date;
  v_last_processed date;
  -- Primera conversión: regla → cuenta.
  v_capture_rate numeric(24, 12);
  v_amount bigint;
  v_original_amount bigint;
  v_original_currency text;
  v_original_rate numeric(24, 12);
  -- Segunda conversión: cuenta → base.
  v_rate numeric(24, 12);
  v_amount_base bigint;
  v_fx_source text;
BEGIN
  FOR r IN
    SELECT rr.*, h.base_currency, h.deleted_at AS household_deleted_at,
           a.currency_code AS account_currency_code, a.kind AS account_kind
    FROM public.recurring_rules rr
    JOIN public.households h ON h.id = rr.household_id
    JOIN public.accounts a ON a.id = rr.account_id
    WHERE rr.archived_at IS NULL AND rr.auto_post
  LOOP
    -- Cada regla en su propio bloque: si una falla (dato raro, CHECK) se deshacen SOLO sus
    -- inserts, queda un WARNING y el resto de las reglas y hogares se materializan igual.
    BEGIN
    IF r.household_deleted_at IS NOT NULL THEN
      CONTINUE;
    END IF;

    v_floor := GREATEST(r.anchor_date, current_date - 62, COALESCE(r.last_materialized_on + 1, r.anchor_date));
    v_ceiling := LEAST(current_date, COALESCE(r.end_date, current_date));
    IF v_floor > v_ceiling THEN
      CONTINUE;
    END IF;

    v_last_processed := NULL;

    FOR v_day IN
      SELECT occ FROM public.recurring_occurrences_between(r.frequency, r.anchor_date, r.day_of_month, v_floor, v_ceiling) AS occ
      ORDER BY occ
      LIMIT 6
    LOOP
      -- Primera conversión — regla (`r.currency_code`) → cuenta
      -- (`r.account_currency_code`), a la fecha de ESTA ocurrencia (un
      -- catch-up de meses atrás no puede usar la cotización de hoy).
      IF r.currency_code = r.account_currency_code THEN
        v_amount := r.expected_amount;
        v_original_amount := NULL;
        v_original_currency := NULL;
        v_original_rate := NULL;
      ELSE
        v_capture_rate := NULL;
        -- Misma regla que `/api/fx` y el cliente (`fx_override_rate`): ambas
        -- direcciones, desempate por valid_from / created_at / id. Una cuenta
        -- tarjeta suma además la tasa de tarjeta de ese día (#018).
        v_capture_rate := public.fx_override_rate(
          r.household_id, r.currency_code, r.account_currency_code, v_day,
          CASE WHEN r.account_kind = 'credit_card' THEN 'credit_card' ELSE 'all' END
        )::numeric(24, 12);

        IF v_capture_rate IS NULL THEN
          SELECT fr.rate INTO v_capture_rate
          FROM public.fx_rates fr
          LEFT JOIN public.household_fx_preferences pref
            ON pref.household_id = r.household_id AND pref.currency_pair = fr.base || '/' || fr.quote
          WHERE fr.base = r.currency_code AND fr.quote = r.account_currency_code AND fr.as_of <= v_day
          ORDER BY (fr.provider = COALESCE(pref.preferred_provider, fr.provider)
                AND fr.quote_kind = COALESCE(pref.preferred_quote_kind, fr.quote_kind)) DESC, fr.as_of DESC
          LIMIT 1;
        END IF;

        IF v_capture_rate IS NULL THEN
          -- Diferir: ni se inserta esta ocurrencia ni ninguna posterior en
          -- esta corrida (`EXIT` corta el `FOR v_day` entero) — si esta
          -- fecha no consiguió cotización, seguir de largo con la
          -- siguiente ocurrencia dejaría un hueco sin marcar en el medio
          -- del historial. `v_last_processed` conserva la última
          -- ocurrencia realmente insertada (o `NULL`), así que
          -- `last_materialized_on` nunca avanza más allá de acá.
          EXIT;
        END IF;

        v_original_amount := r.expected_amount;
        v_original_currency := r.currency_code;
        v_original_rate := v_capture_rate;
        v_amount := public.convert_minor(
          r.expected_amount, v_capture_rate,
          public.currency_decimals(r.currency_code), public.currency_decimals(r.account_currency_code)
        );
      END IF;

      v_last_processed := v_day;

      -- Segunda conversión — cuenta → base. Sin cambios de fondo respecto
      -- a `20260812130000`; ahora parte del monto YA convertido
      -- (`v_amount`/`r.account_currency_code`), no de
      -- `r.expected_amount`/`r.currency_code` directo.
      IF r.account_currency_code = r.base_currency THEN
        v_fx_source := 'identity';
        v_rate := 1;
        v_amount_base := v_amount;
      ELSE
        v_rate := NULL;
        -- Segunda conversión: la tasa de tarjeta NUNCA entra acá (scope 'all').
        v_rate := public.fx_override_rate(
          r.household_id, r.account_currency_code, r.base_currency, v_day, 'all'
        )::numeric(24, 12);

        IF v_rate IS NULL THEN
          SELECT fr.rate INTO v_rate
          FROM public.fx_rates fr
          LEFT JOIN public.household_fx_preferences pref
            ON pref.household_id = r.household_id AND pref.currency_pair = fr.base || '/' || fr.quote
          WHERE fr.base = r.account_currency_code AND fr.quote = r.base_currency AND fr.as_of <= v_day
          ORDER BY (fr.provider = COALESCE(pref.preferred_provider, fr.provider)
                AND fr.quote_kind = COALESCE(pref.preferred_quote_kind, fr.quote_kind)) DESC, fr.as_of DESC
          LIMIT 1;
          IF v_rate IS NOT NULL THEN v_fx_source := 'api'; END IF;
        ELSE
          v_fx_source := 'manual';
        END IF;

        IF v_rate IS NULL THEN
          v_fx_source := 'pending';
          v_amount_base := NULL;
        ELSE
          v_amount_base := public.convert_minor(
            v_amount, v_rate,
            public.currency_decimals(r.account_currency_code), public.currency_decimals(r.base_currency)
          );
        END IF;
      END IF;

      INSERT INTO public.transactions (
        id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code,
        original_amount, original_currency, original_rate,
        fx_rate, fx_source, amount_base, category_id, source, status, visibility, recurring_id, recurring_occurrence_date
      ) VALUES (
        gen_random_uuid(), r.household_id, r.created_by, r.kind, (v_day::text || ' 12:00:00+00')::timestamptz, r.account_id, v_amount, r.account_currency_code,
        v_original_amount, v_original_currency, v_original_rate,
        v_rate, v_fx_source, v_amount_base, r.category_id, 'recurring', 'cleared', 'household', r.id, v_day
      )
      ON CONFLICT (recurring_id, recurring_occurrence_date) WHERE recurring_id IS NOT NULL DO NOTHING;
    END LOOP;

    IF v_last_processed IS NOT NULL THEN
      UPDATE public.recurring_rules SET last_materialized_on = v_last_processed, updated_at = now() WHERE id = r.id;
    END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'materialize_recurring_transactions: regla % omitida: %', r.id, SQLERRM;
    END;
  END LOOP;
END;
$$;
