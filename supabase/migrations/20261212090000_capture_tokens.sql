-- #088 — Token personal y endpoint de captura (odd/tasks/token-captura.md,
-- plan aprobado por Marco en la tarjeta).
--
-- Algo externo (atajo de iOS, script, MCP) crea borradores con un token
-- personal: solo escritura de borradores, revocable, sin sesión.
--
-- 1. (S1) `capture_tokens`: un token por fila, atado a un hogar y a su
--    dueño. Se guarda solo el sha256 del token (`token_hash`) y un prefijo
--    para reconocerlo en la UI; el token en claro sale una sola vez, de
--    `create_capture_token`. `authenticated` lee solo sus propios tokens y
--    solo las columnas de presentación (ni el hash ni el contador del rate
--    limit). No hay INSERT/UPDATE/DELETE directos: se crea y se revoca por
--    RPC.
-- 2. `create_capture_token(household, name)`: requiere `can_write` del
--    hogar. Genera `perze_` + 32 bytes al azar en hex.
-- 3. `revoke_capture_token(id)`: el dueño revoca su token (`revoked_at`).
--    Revocar es definitivo.
-- 4. (S2-S4) `capture_draft(token, ...)`: la única puerta del endpoint
--    `POST /api/capture`, que la llama con la clave publicable (rol `anon`,
--    sin sesión). El hash se calcula acá adentro: si la ruta mandara el
--    hash, quien tuviera los hashes podría escribir. Valida token no
--    revocado, que el dueño siga siendo miembro con escritura del hogar
--    (viewer no), el rate limit (30 por minuto por token, ventana fija con
--    lock de la fila del token), el payload y que la cuenta sea del mismo
--    hogar y visible para el dueño. Inserta un `expense` con
--    `status = 'draft'` y devuelve solo su id: el token no lee datos (S6).
--    Devuelve `{ok, id}` o `{error}`; no lanza, para que el contador del
--    rate limit quede escrito aunque el payload sea inválido.
--
-- No escribe datos existentes ni cambia funciones existentes.
--
-- ROLLBACK (manual, no se aplica sola; correr como owner `postgres`):
--   DROP FUNCTION public.capture_draft(text, numeric, text, text, date, uuid, text);
--   DROP FUNCTION public.revoke_capture_token(uuid);
--   DROP FUNCTION public.create_capture_token(uuid, text);
--   DROP TABLE public.capture_tokens;
-- Los borradores ya creados quedan como movimientos normales del hogar
-- (`source` 'shortcut'/'mcp'); no hace falta tocarlos.

CREATE TABLE public.capture_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
  token_prefix text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  -- Rate limit (S4): ventana fija de un minuto.
  window_started_at timestamptz,
  window_count integer NOT NULL DEFAULT 0
);

CREATE INDEX capture_tokens_profile_idx ON public.capture_tokens (profile_id, household_id);

ALTER TABLE public.capture_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY capture_tokens_select ON public.capture_tokens FOR SELECT USING (
  profile_id = (SELECT auth.uid())
  AND household_id IN (SELECT public.current_households())
);

REVOKE ALL ON public.capture_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, household_id, profile_id, name, token_prefix, created_at, last_used_at, revoked_at)
  ON public.capture_tokens TO authenticated;

CREATE FUNCTION public.create_capture_token(p_household_id uuid, p_name text)
RETURNS TABLE (id uuid, token text, token_prefix text)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_token text;
  v_name text := btrim(coalesce(p_name, ''));
BEGIN
  IF v_uid IS NULL OR NOT public.can_write(p_household_id) THEN
    RAISE EXCEPTION 'Sin permiso para crear tokens en este hogar' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_name) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'El nombre del token tiene que tener entre 1 y 60 caracteres' USING ERRCODE = '22023';
  END IF;

  v_token := 'perze_' || encode(extensions.gen_random_bytes(32), 'hex');

  RETURN QUERY
  INSERT INTO public.capture_tokens AS ct (household_id, profile_id, name, token_hash, token_prefix)
  VALUES (p_household_id, v_uid, v_name, pg_catalog.sha256(convert_to(v_token, 'UTF8')), left(v_token, 12))
  RETURNING ct.id, v_token, ct.token_prefix;
END;
$$;

CREATE FUNCTION public.revoke_capture_token(p_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.capture_tokens
  SET revoked_at = now()
  WHERE id = p_id
    AND profile_id = (SELECT auth.uid())
    AND revoked_at IS NULL;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.capture_draft(
  p_token text,
  p_amount numeric,
  p_currency text,
  p_merchant text,
  p_date date,
  p_account_id uuid DEFAULT NULL,
  p_source text DEFAULT 'shortcut'
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c_limit constant integer := 30;
  v_token public.capture_tokens%ROWTYPE;
  v_decimals smallint;
  v_minor numeric;
  v_amount bigint;
  v_merchant text := nullif(btrim(coalesce(p_merchant, '')), '');
  v_account public.accounts%ROWTYPE;
  v_base text;
  v_payee uuid;
  v_id uuid := gen_random_uuid();
  v_identity boolean;
BEGIN
  -- Token: existe, no revocado, dueño con escritura en su hogar.
  IF p_token IS NULL OR p_token NOT LIKE 'perze\_%' THEN
    RETURN jsonb_build_object('error', 'unauthorized');
  END IF;

  SELECT * INTO v_token FROM public.capture_tokens
  WHERE token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
  FOR UPDATE;

  IF NOT FOUND OR v_token.revoked_at IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.household_id = v_token.household_id
      AND hm.profile_id = v_token.profile_id
      AND hm.status = 'active'
      AND hm.role IN ('owner', 'admin', 'member')
  ) THEN
    RETURN jsonb_build_object('error', 'unauthorized');
  END IF;

  -- Rate limit: cuenta todo pedido autenticado, válido o no.
  IF v_token.window_started_at IS NULL OR v_token.window_started_at <= now() - interval '1 minute' THEN
    UPDATE public.capture_tokens SET window_started_at = now(), window_count = 1 WHERE id = v_token.id;
  ELSIF v_token.window_count >= c_limit THEN
    RETURN jsonb_build_object('error', 'rate_limited');
  ELSE
    UPDATE public.capture_tokens SET window_count = window_count + 1 WHERE id = v_token.id;
  END IF;

  -- Payload.
  IF p_source IS NULL OR p_source NOT IN ('shortcut', 'mcp') THEN
    RETURN jsonb_build_object('error', 'invalid', 'field', 'source');
  END IF;
  IF p_date IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid', 'field', 'date');
  END IF;
  IF v_merchant IS NULL OR char_length(v_merchant) > 120 THEN
    RETURN jsonb_build_object('error', 'invalid', 'field', 'merchant');
  END IF;

  SELECT decimals INTO v_decimals FROM public.currencies WHERE code = p_currency;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid', 'field', 'currency');
  END IF;

  v_minor := p_amount * (10::numeric ^ v_decimals);
  IF p_amount IS NULL OR p_amount <= 0 OR v_minor <> trunc(v_minor) OR v_minor > 9007199254740991 THEN
    RETURN jsonb_build_object('error', 'invalid', 'field', 'amount');
  END IF;
  v_amount := v_minor::bigint;

  -- Cuenta: la pedida (del mismo hogar, visible para el dueño y no
  -- 'payable') o, sin cuenta, el criterio de `lastUsedAccount`
  -- (src/lib/analytics/account-usage.ts) acotado a la moneda pedida: la del
  -- movimiento cargado más recientemente (`created_at`, sin borradores ni
  -- patas de factura) y, si no hay, la primera por `sort_order`.
  IF p_account_id IS NOT NULL THEN
    SELECT a.* INTO v_account FROM public.accounts a
    WHERE a.id = p_account_id
      AND a.household_id = v_token.household_id
      AND a.kind <> 'payable'
      AND a.archived_at IS NULL
      AND a.deleted_at IS NULL
      AND (
        a.visibility = 'household'
        OR a.owner_id = v_token.profile_id
        OR (a.visibility = 'custom' AND EXISTS (
          SELECT 1 FROM public.visibility_grants g
          WHERE g.subject_type = 'account' AND g.subject_id = a.id
            AND g.member_id = v_token.profile_id AND g.revoked_at IS NULL
        ))
      );
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'forbidden');
    END IF;
    IF v_account.currency_code <> p_currency THEN
      RETURN jsonb_build_object('error', 'invalid', 'field', 'currency');
    END IF;
  ELSE
    SELECT a.* INTO v_account FROM public.accounts a
    LEFT JOIN LATERAL (
      SELECT max(t.created_at) AS last_at FROM public.transactions t
      WHERE t.account_id = a.id
        AND t.deleted_at IS NULL
        AND t.invoice_id IS NULL
        AND t.status <> 'draft'
        AND (t.visibility = 'household' OR t.created_by = v_token.profile_id)
    ) u ON true
    WHERE a.household_id = v_token.household_id
      AND a.currency_code = p_currency
      AND a.kind <> 'payable'
      AND a.archived_at IS NULL
      AND a.deleted_at IS NULL
      AND (
        a.visibility = 'household'
        OR a.owner_id = v_token.profile_id
        OR (a.visibility = 'custom' AND EXISTS (
          SELECT 1 FROM public.visibility_grants g
          WHERE g.subject_type = 'account' AND g.subject_id = a.id
            AND g.member_id = v_token.profile_id AND g.revoked_at IS NULL
        ))
      )
    ORDER BY u.last_at DESC NULLS LAST, a.sort_order NULLS LAST, a.created_at, a.id
    LIMIT 1;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'invalid', 'field', 'account');
    END IF;
  END IF;

  -- Comercio: va a la nota; payee solo si ya existe uno con ese nombre.
  SELECT p.id INTO v_payee FROM public.payees p
  WHERE p.household_id = v_token.household_id AND lower(p.name) = lower(v_merchant)
  ORDER BY p.id
  LIMIT 1;

  -- FX a la moneda base: identidad o pendiente, nunca una cotización inventada.
  SELECT h.base_currency INTO v_base FROM public.households h WHERE h.id = v_token.household_id;
  v_identity := v_account.currency_code = v_base;

  INSERT INTO public.transactions (
    id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code,
    fx_rate, fx_source, fx_resolved_at, amount_base, payee_id, note, status, visibility, source
  ) VALUES (
    v_id, v_token.household_id, v_token.profile_id, 'expense', (p_date::text || 'T12:00:00Z')::timestamptz,
    v_account.id, v_amount, v_account.currency_code,
    CASE WHEN v_identity THEN 1 END,
    CASE WHEN v_identity THEN 'identity' ELSE 'pending' END,
    CASE WHEN v_identity THEN now() END,
    CASE WHEN v_identity THEN v_amount END,
    v_payee, v_merchant, 'draft', 'household', p_source
  );

  UPDATE public.capture_tokens SET last_used_at = now() WHERE id = v_token.id;

  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_capture_token(uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.revoke_capture_token(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.capture_draft(text, numeric, text, text, date, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_capture_token(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_capture_token(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.capture_draft(text, numeric, text, text, date, uuid, text) TO anon, authenticated;
