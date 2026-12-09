-- #098 — `admin_purge_user` fallaba en cualquier hogar con un solo owner.
--
-- `household_members_guard_owner` (BEFORE UPDATE OR DELETE) impide borrar al
-- último owner activo de un hogar. `admin_purge_user` borra los miembros
-- antes que el hogar (la FK de `household_members` no tiene CASCADE), así que
-- en un hogar de una sola persona, que es justo el caso que esa función
-- admite, tiraba "El hogar necesita al menos un owner activo" (23514) y la
-- purga no se podía completar. Lo encontró el seed de TEST (#095).
--
-- Arreglo: una marca de transacción `perze.purging_household = <id del hogar>`
-- que solo setea la purga, justo antes de borrar los miembros de ESE hogar.
-- Mismo patrón que `perze.access_admin_write` (`admin_set_access_status`).
-- El guard la respeta solo para DELETE y solo si coincide con el hogar de la
-- fila. Degradar, desactivar o sacar al último owner desde la app sigue
-- bloqueado: PostgREST no expone `set_config` y ninguna RPC pública la setea
-- salvo esta función, que exige `is_app_admin()`.
--
-- 1. `guard_household_owner_change`: cuerpo vigente
--    (`20260806060000_dedupe_owner_guard_trigger.sql`) más la salida temprana
--    marcada como NUEVO.
-- 2. `admin_purge_user`: cuerpo exacto de `20260823090000_admin_purge_user.sql`
--    más el bloque marcado como NUEVO. `CREATE OR REPLACE` conserva los grants.
--
-- Rollback: re-aplicar las dos funciones desde esas migraciones.

CREATE OR REPLACE FUNCTION public.guard_household_owner_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_remaining_owners integer;
BEGIN
  -- NUEVO (#098): el hogar entero se está purgando en esta transacción.
  IF TG_OP = 'DELETE'
     AND current_setting('perze.purging_household', true) = OLD.household_id::text THEN
    RETURN OLD;
  END IF;

  IF OLD.role = 'owner' AND OLD.status = 'active'
     AND (TG_OP = 'DELETE' OR NEW.status <> 'active') THEN
    SELECT count(*) INTO v_remaining_owners
    FROM public.household_members
    WHERE household_id = OLD.household_id
      AND role = 'owner'
      AND status = 'active'
      AND profile_id <> OLD.profile_id;
    IF v_remaining_owners = 0 THEN
      RAISE EXCEPTION 'El hogar necesita al menos un owner activo' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_purge_user(target_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_is_admin boolean;
  v_household_id uuid;
  v_step text;
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Solo el operador de la instancia puede eliminar usuarios'
      USING ERRCODE = '42501';
  END IF;

  IF target_id = (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'El operador no puede eliminarse a sí mismo'
      USING ERRCODE = '42501';
  END IF;

  SELECT access_status, is_app_admin INTO v_status, v_is_admin
  FROM public.profiles WHERE id = target_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El usuario no existe' USING ERRCODE = '22023';
  END IF;

  IF v_is_admin THEN
    RAISE EXCEPTION 'No se puede eliminar a otro operador de la instancia'
      USING ERRCODE = '42501';
  END IF;

  IF v_status = 'approved' THEN
    -- Dos pasos deliberados para una acción irreversible: primero
    -- deshabilitar/rechazar, recién después eliminar.
    RAISE EXCEPTION 'No se puede eliminar un usuario aprobado — primero deshabilitalo o rechazalo'
      USING ERRCODE = '42501';
  END IF;

  -- Si comparte CUALQUIER household con otra persona (activa o no),
  -- eliminarlo destruiría o dejaría huérfanos datos ajenos
  -- (transactions.created_by, accounts.owner_id, settlements.from_member
  -- son NOT NULL). Se rechaza con error claro en vez de decidir en
  -- silencio — para un usuario de prueba pending/rejected este caso no
  -- existe.
  IF EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.profile_id = target_id
      AND EXISTS (
        SELECT 1 FROM public.household_members other
        WHERE other.household_id = hm.household_id
          AND other.profile_id <> target_id
      )
  ) THEN
    RAISE EXCEPTION 'El usuario comparte un hogar con otras personas — no se puede eliminar automáticamente'
      USING ERRCODE = '42501';
  END IF;

  -- Households donde es el único miembro que existió: purge completo de
  -- datos (los 7 pasos, mismo orden-de-FK que "Borrar todos mis datos") y
  -- después la estructura que ese purge excluye a propósito. `audit_log`
  -- es append-only y nunca se purga para un household VIVO — acá el
  -- household entero deja de existir y sus filas de auditoría bloquearían
  -- el DELETE por FK: excepción consciente, se van con él.
  FOR v_household_id IN
    SELECT DISTINCT hm.household_id FROM public.household_members hm WHERE hm.profile_id = target_id
  LOOP
    FOREACH v_step IN ARRAY ARRAY['transactions', 'investments', 'recurring_debts', 'budgets_goals', 'accounts', 'categories_rules', 'fx_prefs'] LOOP
      PERFORM public.purge_household_data_step(v_household_id, v_step);
    END LOOP;
    UPDATE public.profiles SET default_household_id = NULL WHERE default_household_id = v_household_id;
    DELETE FROM public.audit_log WHERE household_id = v_household_id;
    DELETE FROM public.household_invites WHERE household_id = v_household_id;
    -- #098 — NUEVO: el hogar entero se borra en esta misma transacción, así
    -- que el guard de "último owner" no aplica a sus miembros. La marca es
    -- local a la transacción (`is_local = true`) y nombra ESTE hogar: no
    -- habilita nada sobre otro hogar ni sobrevive al COMMIT.
    PERFORM set_config('perze.purging_household', v_household_id::text, true);
    DELETE FROM public.household_members WHERE household_id = v_household_id;
    PERFORM set_config('perze.purging_household', '', true);
    DELETE FROM public.households WHERE id = v_household_id;
  END LOOP;

  -- Restos por perfil, fuera de cualquier household.
  DELETE FROM public.push_subscriptions WHERE profile_id = target_id;
  DELETE FROM public.profile_notification_preferences WHERE profile_id = target_id;
  DELETE FROM public.visibility_grants WHERE member_id = target_id OR granted_by = target_id;
  UPDATE public.household_invites SET accepted_by = NULL WHERE accepted_by = target_id;
  UPDATE public.households SET created_by = NULL WHERE created_by = target_id;
  UPDATE public.audit_log SET actor_id = NULL WHERE actor_id = target_id;

  -- `access_reviewed_by` de otros perfiles: columna protegida por
  -- `profiles_protect_access` — mismo GUC transaccional que
  -- `admin_set_access_status`.
  PERFORM set_config('perze.access_admin_write', 'true', true);
  UPDATE public.profiles SET access_reviewed_by = NULL WHERE access_reviewed_by = target_id;
  PERFORM set_config('perze.access_admin_write', 'false', true);

  -- `profiles` y `summary_sends` NO se tocan acá: caen por CASCADE cuando
  -- la Edge Function borre la fila de `auth.users`. Si esta función llegó
  -- hasta acá, ese DELETE ya no puede chocar con ninguna FK.
END;
$$;
