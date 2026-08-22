-- Eliminar un usuario NO aprobado (pending/rejected/disabled) desde el
-- panel del operador — el caso real: usuarios de prueba del onboarding
-- (alias de mail, mails de fantasía) que hoy quedan para siempre en la
-- lista y en la base, porque `rejected` es solo un gate de navegación y
-- no existe ningún camino que borre nada de `auth.users`.
--
-- Diseño en tres piezas (las otras dos viven fuera de esta migración):
--   1. Esta RPC `admin_purge_user()` — borra TODO lo de `public.*` del
--      usuario, con las mismas guardas que `admin_set_access_status()`
--      más una: jamás un usuario `approved` (a un aprobado primero se lo
--      deshabilita/rechaza — dos pasos deliberados para una acción
--      irreversible). Deja `auth.users`/`profiles` intactos.
--   2. La Edge Function `delete-user` (service_role) llama esta RPC con
--      el JWT del operador y, solo si terminó bien, ejecuta
--      `auth.admin.deleteUser()` — el CASCADE de `profiles → auth.users`
--      se lleva el perfil. Si algo de acá falla, el auth user sobrevive y
--      no queda ningún estado a medias del lado de identidad.
--   3. El route handler `/api/admin/delete-user` (patrón exacto de
--      `notify-app-update`) reenvía el token del operador — nunca
--      `service_role` en el bundle (`src/env.ts`).
--
-- Para poder reusar el orden-de-FK del purge sin duplicarlo (la lección
-- de `20260807155354`: una copia desalineada de una función es un bug en
-- diferido), el cuerpo de `purge_household_step()` se factoriza a
-- `purge_household_data_step()` SIN gate, ejecutable solo vía las dos
-- funciones DEFINER que la envuelven (REVOKE a `authenticated` incluido).
-- `purge_household_step()` queda como el wrapper gateado de siempre, con
-- la misma firma y el mismo comportamiento.

-- ---------------------------------------------------------------------------
-- 1. El cuerpo del purge, factorizado (idéntico a `20260812100000`)
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.purge_household_data_step(p_household_id uuid, p_step text)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted bigint := 0;
  v_count bigint;
BEGIN
  IF p_step = 'transactions' THEN
    UPDATE public.debts SET origin_transaction_id = NULL, account_id = NULL WHERE household_id = p_household_id;
    UPDATE public.debt_schedule SET transaction_id = NULL
      WHERE debt_id IN (SELECT id FROM public.debts WHERE household_id = p_household_id);
    UPDATE public.card_statements SET settlement_transaction_id = NULL
      WHERE account_id IN (SELECT id FROM public.accounts WHERE household_id = p_household_id);
    UPDATE public.trades SET settlement_account_id = NULL
      WHERE portfolio_id IN (SELECT id FROM public.portfolios WHERE household_id = p_household_id);
    UPDATE public.portfolios SET broker_account_id = NULL WHERE household_id = p_household_id;
    UPDATE public.goals SET account_id = NULL WHERE household_id = p_household_id;
    UPDATE public.payees SET default_account_id = NULL, default_category_id = NULL WHERE household_id = p_household_id;
    UPDATE public.accounts SET institution_id = NULL WHERE household_id = p_household_id;
    UPDATE public.instruments SET asset_class_id = NULL WHERE household_id = p_household_id;
    UPDATE public.budgets SET category_id = NULL WHERE household_id = p_household_id;
    UPDATE public.recurring_rules SET category_id = NULL WHERE household_id = p_household_id;

    DELETE FROM public.transaction_shares
      WHERE transaction_id IN (SELECT id FROM public.transactions WHERE household_id = p_household_id);
    DELETE FROM public.transaction_splits
      WHERE transaction_id IN (SELECT id FROM public.transactions WHERE household_id = p_household_id);
    DELETE FROM public.transaction_tags
      WHERE transaction_id IN (SELECT id FROM public.transactions WHERE household_id = p_household_id);
    DELETE FROM public.settlements WHERE household_id = p_household_id;
    DELETE FROM public.transactions WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;

  ELSIF p_step = 'investments' THEN
    DELETE FROM public.trades
      WHERE portfolio_id IN (SELECT id FROM public.portfolios WHERE household_id = p_household_id);
    DELETE FROM public.target_allocations
      WHERE portfolio_id IN (SELECT id FROM public.portfolios WHERE household_id = p_household_id);
    DELETE FROM public.portfolio_snapshots
      WHERE portfolio_id IN (SELECT id FROM public.portfolios WHERE household_id = p_household_id);
    DELETE FROM public.price_snapshots
      WHERE instrument_id IN (SELECT id FROM public.instruments WHERE household_id = p_household_id);
    DELETE FROM public.portfolios WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    DELETE FROM public.instruments WHERE household_id = p_household_id;
    DELETE FROM public.asset_classes WHERE household_id = p_household_id;

  ELSIF p_step = 'recurring_debts' THEN
    DELETE FROM public.debt_schedule
      WHERE debt_id IN (SELECT id FROM public.debts WHERE household_id = p_household_id);
    DELETE FROM public.debts WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    DELETE FROM public.recurring_rules WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;

  ELSIF p_step = 'budgets_goals' THEN
    DELETE FROM public.budgets WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    DELETE FROM public.goals WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;

  ELSIF p_step = 'accounts' THEN
    DELETE FROM public.card_statements
      WHERE account_id IN (SELECT id FROM public.accounts WHERE household_id = p_household_id);
    DELETE FROM public.account_balance_snapshots
      WHERE account_id IN (SELECT id FROM public.accounts WHERE household_id = p_household_id);
    DELETE FROM public.accounts WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    DELETE FROM public.account_groups WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;

  ELSIF p_step = 'categories_rules' THEN
    DELETE FROM public.payees WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    DELETE FROM public.categories WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;
    DELETE FROM public.tags WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;
    DELETE FROM public.rules WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;
    DELETE FROM public.insights WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;

  ELSIF p_step = 'fx_prefs' THEN
    DELETE FROM public.fx_overrides WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    DELETE FROM public.household_fx_preferences WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;
    DELETE FROM public.notification_preferences WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;
    DELETE FROM public.import_batches WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;
    DELETE FROM public.visibility_grants WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;
    DELETE FROM public.institutions WHERE household_id = p_household_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted + v_count;

  ELSE
    RAISE EXCEPTION 'Paso de borrado desconocido: %', p_step;
  END IF;

  RETURN v_deleted;
END;
$$;

-- Sin gate propio: ejecutable SOLO a través de los wrappers DEFINER de
-- abajo — ni siquiera `authenticated` puede llamarla directo.
REVOKE EXECUTE ON FUNCTION public.purge_household_data_step(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. `purge_household_step` pasa a ser el wrapper gateado (misma firma)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.purge_household_step(p_household_id uuid, p_step text)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_household_owner(p_household_id) THEN
    RAISE EXCEPTION 'Solo el owner del household puede borrar sus datos';
  END IF;
  RETURN public.purge_household_data_step(p_household_id, p_step);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_household_step(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purge_household_step(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. `admin_purge_user` — todo lo de `public.*` del usuario, con guardas
-- ---------------------------------------------------------------------------

CREATE FUNCTION public.admin_purge_user(target_id uuid)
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
    DELETE FROM public.household_members WHERE household_id = v_household_id;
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

REVOKE EXECUTE ON FUNCTION public.admin_purge_user(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_purge_user(uuid) TO authenticated;
