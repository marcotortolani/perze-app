-- #088 — Endpoint de captura con token personal, sobre el modelo del #089
-- (odd/tasks/token-captura.md; decisión de Marco: "Adaptar #13 sobre el
-- modelo del #11"). Depende de `20261212090000_wallet_capture.sql`: el token,
-- su tabla `capture_tokens` (un token activo por perfil y hogar, con
-- `default_account_id`) y `create_capture_token`/`revoke_capture_token` son
-- los del #089 y no se tocan. Una sola credencial sirve para el atajo de
-- Wallet y para `POST /api/capture`.
--
-- 1. (S4) `capture_tokens.window_started_at` / `window_count`: rate limit de
--    30 pedidos por minuto por token, ventana fija con lock de la fila.
--    Cuentan los pedidos autenticados, válidos o no. Nada de eso se expone en
--    la UI.
-- 2. (S2-S3) `capture_draft(token, amount, currency, merchant, date,
--    account_id, source) RETURNS jsonb` (SECURITY DEFINER, GRANT a `anon` y
--    `authenticated`): la única puerta de `POST /api/capture`, que la llama
--    con la clave publicable (sin sesión ni service role). El hash se calcula
--    adentro (como `capture_wallet_expense`): token revocado, desconocido o
--    de un dueño que ya no escribe en el hogar → `unauthorized`. Inserta un
--    gasto `status = 'draft'` (`source` 'shortcut' o 'mcp') a nombre del dueño
--    del token y devuelve solo el id (S6: el token no lee datos).
--    Devuelve `{ok, id}` o `{error}` en vez de lanzar, para que el contador
--    del rate limit quede escrito aunque el payload sea inválido.
--
-- Cuenta: la pedida (mismo hogar, visible para el dueño, ni archivada, ni
-- borrada, ni `payable`; otra → `forbidden`, de otra moneda → `invalid
-- currency`). Sin `account_id`: primero la `default_account_id` del token si
-- sirve y es de la moneda pedida (es la elección explícita del usuario al
-- crear el token, la misma que usa el atajo de Wallet); si no, la última
-- usada en esa moneda (criterio de `lastUsedAccount`,
-- src/lib/analytics/account-usage.ts: `created_at` más reciente, sin
-- borradores ni patas de factura) y, sin historial, la primera por
-- `sort_order`. Sin cuenta en esa moneda → `invalid account`.
--
-- ROLLBACK (manual, no se aplica sola; correr como owner `postgres`):
--   DROP FUNCTION public.capture_draft(text, numeric, text, text, date, uuid, text);
--   ALTER TABLE public.capture_tokens
--     DROP COLUMN window_started_at, DROP COLUMN window_count;
-- Los borradores ya creados quedan como movimientos normales del hogar.

ALTER TABLE public.capture_tokens
  ADD COLUMN window_started_at timestamptz,
  ADD COLUMN window_count integer NOT NULL DEFAULT 0;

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

  SELECT ct.* INTO v_token FROM public.capture_tokens ct
  WHERE ct.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  FOR UPDATE;

  IF NOT FOUND OR v_token.revoked_at IS NOT NULL OR NOT EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.household_id = v_token.household_id
      AND hm.profile_id = v_token.profile_id
      AND hm.status = 'active'
      AND hm.role IN ('owner', 'admin', 'member') -- viewer queda afuera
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

  SELECT c.decimals INTO v_decimals FROM public.currencies c WHERE c.code = p_currency;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid', 'field', 'currency');
  END IF;

  v_minor := p_amount * (10::numeric ^ v_decimals);
  IF p_amount IS NULL OR p_amount <= 0 OR v_minor <> trunc(v_minor) OR v_minor > 9007199254740991 THEN
    RETURN jsonb_build_object('error', 'invalid', 'field', 'amount');
  END IF;
  v_amount := v_minor::bigint;

  -- Cuenta.
  IF p_account_id IS NOT NULL THEN
    SELECT a.* INTO v_account FROM public.accounts a
    WHERE a.id = p_account_id
      AND a.household_id = v_token.household_id
      AND a.kind <> 'payable'
      AND a.archived_at IS NULL
      AND a.deleted_at IS NULL
      AND public.can_see_as('account', a.id, a.visibility, a.owner_id, v_token.profile_id);
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'forbidden');
    END IF;
    IF v_account.currency_code <> p_currency THEN
      RETURN jsonb_build_object('error', 'invalid', 'field', 'currency');
    END IF;
  ELSE
    SELECT a.* INTO v_account FROM public.accounts a
    WHERE a.id = v_token.default_account_id
      AND a.household_id = v_token.household_id
      AND a.currency_code = p_currency
      AND a.kind <> 'payable'
      AND a.archived_at IS NULL
      AND a.deleted_at IS NULL
      AND public.can_see_as('account', a.id, a.visibility, a.owner_id, v_token.profile_id);
    IF NOT FOUND THEN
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
        AND public.can_see_as('account', a.id, a.visibility, a.owner_id, v_token.profile_id)
      ORDER BY u.last_at DESC NULLS LAST, a.sort_order NULLS LAST, a.created_at, a.id
      LIMIT 1;
      IF NOT FOUND THEN
        RETURN jsonb_build_object('error', 'invalid', 'field', 'account');
      END IF;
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

REVOKE EXECUTE ON FUNCTION public.capture_draft(text, numeric, text, text, date, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.capture_draft(text, numeric, text, text, date, uuid, text) TO anon, authenticated;
