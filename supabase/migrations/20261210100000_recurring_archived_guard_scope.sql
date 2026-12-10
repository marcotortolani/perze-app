-- Recurrente archivada — corrección del guard (odd/tasks/recurrente-archivada.md,
-- S7/S8). `20261210090000_recurring_archived_guard.sql` ya está aplicada en
-- TEST y producción: append-only, se corrige con esta.
--
-- `guard_recurring_archived_insert()` cambia en tres cosas; el resto (solo
-- INSERT, solo `source = 'recurring'`, errcode `PZ001` y su mensaje) es igual.
--
-- 1. (S7) La regla se busca con `id = NEW.recurring_id AND household_id =
--    NEW.household_id`. Antes miraba la regla por id sin importar el hogar:
--    la función es SECURITY DEFINER (saltea RLS) y un movimiento que apunte a
--    la regla de otro hogar podía consultar su estado de archivado.
-- 2. (S7) El DETAIL del error ya no incluye la fecha de archivado (dato de la
--    regla); quedan solo el `recurring_id` y la ocurrencia, que manda el mismo
--    cliente que insertó.
-- 3. (S8) El corte es `(archived_at AT TIME ZONE 'UTC')::date`, no
--    `archived_at::date` (que dependía del `TimeZone` de la sesión que inserta).
--    UTC es la zona que usa el cron de recurrentes para "hoy":
--    `materialize_recurring_transactions()` usa `current_date` en la sesión
--    de pg_cron, en UTC (`20261202090000_fx_overrides_scope_tiebreak.sql`,
--    v_floor/v_ceiling; horarios en UTC según `20260801160000_cron_engines.sql`),
--    igual que los otros crons, que lo fijan explícito con
--    `(now() AT TIME ZONE 'UTC')::date`. No existe un huso por hogar en el
--    servidor (CLAUDE.md: el huso es el del dispositivo, nunca una preferencia
--    guardada), así que no hay otra zona "del hogar" consistente.
--    Borde aceptado: quien archiva de noche en un huso negativo (Uruguay,
--    Argentina: UTC-3, entre las 21:00 y las 00:00 locales) tiene como corte el
--    día UTC siguiente, así que una ocurrencia del día local siguiente todavía
--    entra. El camino real de ese caso (un dispositivo con copia vieja de las
--    reglas) ya lo corta el cliente con S1: no materializa antes del primer
--    pull exitoso de la sesión.
--
-- `CREATE OR REPLACE` conserva dueño, grants y el trigger
-- `transactions_recurring_archived_guard`; el REVOKE se repite igual que en la
-- original para que el estado quede explícito.
--
-- Rollback: re-aplicar la función desde `20261210090000_recurring_archived_guard.sql`.

CREATE OR REPLACE FUNCTION public.guard_recurring_archived_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_archived_at timestamptz;
BEGIN
  IF NEW.source <> 'recurring' OR NEW.recurring_id IS NULL OR NEW.recurring_occurrence_date IS NULL THEN
    RETURN NEW;
  END IF;

  -- (S7) Solo una regla del mismo hogar que el movimiento.
  SELECT rr.archived_at INTO v_archived_at
  FROM public.recurring_rules rr
  WHERE rr.id = NEW.recurring_id
    AND rr.household_id = NEW.household_id;

  -- (S8) Día del archivado en UTC, la zona del cron de recurrentes.
  IF v_archived_at IS NOT NULL
     AND NEW.recurring_occurrence_date > (v_archived_at AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'La regla recurrente está archivada: no se cargan ocurrencias posteriores a su archivado'
      USING ERRCODE = 'PZ001',
            DETAIL = format('recurring_id %s; ocurrencia %s', NEW.recurring_id, NEW.recurring_occurrence_date);
  END IF;

  RETURN NEW;
END;
$$;

-- Función de trigger: nadie la llama por RPC.
REVOKE EXECUTE ON FUNCTION public.guard_recurring_archived_insert() FROM PUBLIC, anon, authenticated;
