-- #018a — Tasa de tarjeta del día + una sola regla de desempate para los
-- overrides de FX.
--
-- Qué hace:
--   1. `fx_overrides.scope` ('all' | 'credit_card'). Las filas existentes quedan
--      'all'. Una fila 'credit_card' es siempre de UN día (`valid_to <= valid_from`):
--      `valid_to = valid_from` está vigente, `valid_to = valid_from - 1` está anulada.
--   2. `CHECK (rate > 0)` y `CHECK (rate BETWEEN 1e-9 AND 1e9)`, ambos `NOT VALID`
--      (protegen lo nuevo sin fallar por datos viejos; cada uno se valida acá mismo
--      solo si no hay filas fuera de rango). El rango garantiza que la inversa
--      `round(1 / rate, 12)` entra en `numeric(24, 12)`: un `rate = 1e-12` la
--      desbordaría y abortaría el cron de recurrentes de TODOS los hogares.
--   3. Inmutabilidad: `scope`, `base_currency`, `quote_currency`, `rate`, `valid_from`
--      y `created_at` no se editan. `created_by`, `valid_to` y `reason` sí (el primero
--      a propósito: `admin_purge_user` puede necesitar anonimizarlo).
--   4. `public.fx_override_rate(...)`: ÚNICA regla de desempate (ambas direcciones,
--      `valid_from DESC, created_at DESC, id DESC`, alcance específico primero).
--      Devuelve TEXTO para no perder precisión por PostgREST.
--   5. Policy `fx_overrides_update`: el `WITH CHECK` era tautológico
--      (`household_id = (SELECT fx_overrides.household_id)`); ahora repite el criterio de
--      `USING` (`current_households()` + `can_write()`).
--   6. Trigger `BEFORE INSERT` que acota `created_at` a `now()`: lo manda el cliente
--      (para que local y servidor desempaten igual) y sin tope un reloj adelantado
--      ganaría siempre el desempate. Un `created_at` pasado se respeta; el insert
--      repetido sigue dando `23505` (la PK decide antes que el valor de la columna).
--   7. `materialize_recurring_transactions()` pasa a usarla, y cada regla corre en su
--      propio bloque con `EXCEPTION WHEN OTHERS`: una regla que falla se omite con un
--      WARNING y no tira el batch de todos los hogares. Cambio de comportamiento:
--      el cron ahora ve overrides guardados en la dirección inversa y desempata entre
--      direcciones; en una cuenta tarjeta la 1ª conversión suma la tasa de tarjeta.
--
-- Verificación previa (SOLO LECTURA, correr con `supabase db query --linked` antes del push):
--
--   -- A. Pares con overrides abiertos en las dos direcciones (cambiará qué tasa gana).
--   SELECT a.household_id, a.base_currency, a.quote_currency, a.rate AS directa, b.rate AS inversa
--   FROM public.fx_overrides a
--   JOIN public.fx_overrides b ON b.household_id = a.household_id
--     AND b.base_currency = a.quote_currency AND b.quote_currency = a.base_currency
--   WHERE a.valid_to IS NULL AND b.valid_to IS NULL AND a.base_currency < a.quote_currency;
--
--   -- B. Reglas auto_post en otra moneda que su cuenta, con override solo inverso.
--   SELECT rr.id, rr.currency_code, ac.currency_code AS cuenta, ac.kind
--   FROM public.recurring_rules rr
--   JOIN public.accounts ac ON ac.id = rr.account_id
--   WHERE rr.archived_at IS NULL AND rr.auto_post AND rr.currency_code <> ac.currency_code
--     AND NOT EXISTS (SELECT 1 FROM public.fx_overrides fo WHERE fo.household_id = rr.household_id
--       AND fo.base_currency = rr.currency_code AND fo.quote_currency = ac.currency_code AND fo.valid_to IS NULL)
--     AND EXISTS (SELECT 1 FROM public.fx_overrides fo WHERE fo.household_id = rr.household_id
--       AND fo.base_currency = ac.currency_code AND fo.quote_currency = rr.currency_code AND fo.valid_to IS NULL);
--
--   -- C. Filas con rate <= 0 (si da 0, ese CHECK queda validado por esta migración).
--   SELECT count(*) FROM public.fx_overrides WHERE rate <= 0;
--
--   -- D. Filas fuera de rango 1e-9..1e9 (si da 0, el CHECK de rango queda validado).
--   SELECT count(*) FROM public.fx_overrides WHERE rate < 0.000000001 OR rate > 1000000000;
--
-- Rollback (NO va en `migrations/`; ver docs/_local/proyectos/2026-12-02-auditoria/rollback-018.sql).
-- ⚠️ Requiere OK de Marco y borra datos. En este orden:
--   1. Revertir primero el cliente de 018b (si se saca la columna con 018b desplegado,
--      `listActive` filtra por `scope` y devuelve 400: dejan de sincronizar los overrides).
--   2. Nueva migración:
--      - `CREATE OR REPLACE` de `materialize_recurring_transactions()` con el cuerpo exacto
--        de `20260812130100_*`; `DROP FUNCTION public.fx_override_rate`.
--      - `DROP TRIGGER fx_overrides_cap_created_at` y `DROP FUNCTION public.fx_overrides_cap_created_at`.
--      - `DROP POLICY fx_overrides_update` y recrearla como en `20260801010800_*`
--        (`USING` igual; `WITH CHECK (household_id = (SELECT fx_overrides.household_id))`).
--      - Recrear `fx_overrides_immutable` solo con `household_id`.
--   3. ⚠️ Irreversible: `DELETE FROM public.fx_overrides WHERE scope = 'credit_card';`
--      (se pierden las tasas de tarjeta cargadas; los movimientos no cambian: su rate
--      está congelado).
--   4. `DROP` de `fx_overrides_scope_check`, `fx_overrides_card_is_daily`,
--      `fx_overrides_rate_positive`, `fx_overrides_rate_range`, `fx_overrides_card_day_idx`
--      y de la columna `scope`.

-- 1. Alcance.
ALTER TABLE public.fx_overrides ADD COLUMN scope text NOT NULL DEFAULT 'all';

ALTER TABLE public.fx_overrides
  ADD CONSTRAINT fx_overrides_scope_check CHECK (scope IN ('all', 'credit_card')),
  ADD CONSTRAINT fx_overrides_card_is_daily
    CHECK (scope = 'all' OR (valid_to IS NOT NULL AND valid_to <= valid_from));

-- 2. Tasa positiva. NOT VALID: no revisa las filas viejas.
ALTER TABLE public.fx_overrides
  ADD CONSTRAINT fx_overrides_rate_positive CHECK (rate > 0) NOT VALID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.fx_overrides WHERE rate <= 0) THEN
    ALTER TABLE public.fx_overrides VALIDATE CONSTRAINT fx_overrides_rate_positive;
  END IF;
END;
$$;

-- Rango: 1e-9 <= rate <= 1e9 garantiza que `round(1 / rate, 12)` (la inversa de
-- `fx_override_rate`) cabe en numeric(24, 12). Mismo patrón NOT VALID + validar si limpio.
ALTER TABLE public.fx_overrides
  ADD CONSTRAINT fx_overrides_rate_range CHECK (rate >= 0.000000001 AND rate <= 1000000000) NOT VALID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.fx_overrides WHERE rate < 0.000000001 OR rate > 1000000000) THEN
    ALTER TABLE public.fx_overrides VALIDATE CONSTRAINT fx_overrides_rate_range;
  END IF;
END;
$$;

CREATE INDEX fx_overrides_card_day_idx
ON public.fx_overrides (household_id, valid_from) WHERE scope = 'credit_card';

-- 3. Inmutabilidad extendida.
DROP TRIGGER fx_overrides_immutable ON public.fx_overrides;
CREATE TRIGGER fx_overrides_immutable BEFORE UPDATE ON public.fx_overrides
FOR EACH ROW EXECUTE FUNCTION public.enforce_immutable_columns(
  'household_id', 'scope', 'base_currency', 'quote_currency', 'rate', 'valid_from', 'created_at'
);

-- Policy de UPDATE: el WITH CHECK original (`household_id = (SELECT fx_overrides.household_id)`)
-- comparaba la columna consigo misma (tautología). Mismo criterio que USING.
DROP POLICY fx_overrides_update ON public.fx_overrides;
CREATE POLICY fx_overrides_update ON public.fx_overrides FOR UPDATE
USING (household_id IN (SELECT public.current_households()) AND public.can_write(household_id))
WITH CHECK (household_id IN (SELECT public.current_households()) AND public.can_write(household_id));

-- `created_at` lo manda el cliente (local y servidor desempatan igual): se acota a now()
-- para que un reloj adelantado no gane siempre. Un valor pasado se respeta (un celular
-- atrasado pierde el desempate, que es el riesgo aceptado R13). El insert repetido de la
-- misma PK sigue dando 23505: este trigger no cambia la identidad de la fila.
CREATE FUNCTION public.fx_overrides_cap_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.created_at := least(coalesce(NEW.created_at, now()), now());
  RETURN NEW;
END;
$$;

CREATE TRIGGER fx_overrides_cap_created_at BEFORE INSERT ON public.fx_overrides
FOR EACH ROW EXECUTE FUNCTION public.fx_overrides_cap_created_at();

-- 4. Regla única de resolución. SECURITY INVOKER a propósito (excepción a la regla
-- de helpers SECURITY DEFINER, que es para policies): por RPC respeta la RLS de
-- `fx_overrides`; desde el cron (SECURITY DEFINER) corre como su dueño.
-- `fo.rate` acotado a 1e-9..1e9 (el mismo rango del CHECK) evita `division_by_zero` y el
-- desborde de `round(1 / rate, 12)` con filas viejas fuera de rango.
-- Redondeo de la inversa: SQL `round()` es half-up y `invertRate` (TS, `lib/fx/rate.ts`)
-- half-even; solo difieren en un empate EXACTO en el decimal 13 (1 unidad en el 12º).
CREATE FUNCTION public.fx_override_rate(
  p_household_id uuid, p_from text, p_to text, p_day date, p_scope text DEFAULT 'all'
)
RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT (CASE WHEN fo.base_currency = p_from THEN fo.rate ELSE round(1 / fo.rate, 12) END)::numeric(24, 12)::text
  FROM public.fx_overrides fo
  WHERE fo.household_id = p_household_id
    AND ((fo.base_currency = p_from AND fo.quote_currency = p_to)
      OR (fo.base_currency = p_to AND fo.quote_currency = p_from))
    AND fo.rate BETWEEN 0.000000001 AND 1000000000
    AND fo.valid_from <= p_day
    AND (fo.valid_to IS NULL OR fo.valid_to >= p_day)
    AND fo.scope IN ('all', p_scope)
  ORDER BY (fo.scope = p_scope AND p_scope <> 'all') DESC, fo.valid_from DESC, fo.created_at DESC, fo.id DESC
  LIMIT 1
$$;

REVOKE EXECUTE ON FUNCTION public.fx_override_rate(uuid, text, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fx_override_rate(uuid, text, text, date, text) TO authenticated;

-- 5. Cron: copia de `20260812130100_*` con tres cambios (`account_kind` en el
-- SELECT del loop y las dos consultas a `fx_overrides` reemplazadas por
-- `fx_override_rate`). El fallback a `fx_rates`, el diferimiento y el INSERT son
-- idénticos. `CREATE OR REPLACE` conserva el REVOKE de `20260808100000_*`.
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
          WHERE fr.base = r.currency_code AND fr.quote = r.account_currency_code AND fr.as_of <= v_day
          ORDER BY fr.as_of DESC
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
          WHERE fr.base = r.account_currency_code AND fr.quote = r.base_currency AND fr.as_of <= v_day
          ORDER BY fr.as_of DESC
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
