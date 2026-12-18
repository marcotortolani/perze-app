-- #089 — Atajo de iOS: gastos de Apple Pay/Wallet que entran solos como
-- borrador en "Por revisar" (odd/tasks/atajo-ios-wallet.md, plan aprobado
-- por Marco en la tarjeta). Depende de `20261211090000_transactions_draft.sql`
-- (status 'draft' y source 'shortcut').
--
-- 1. (S1) `public.capture_tokens`: token personal por (perfil, hogar). Solo se
--    guarda el sha256 en hex (`token_hash`, único); el token en claro se
--    devuelve una única vez al crearlo. Un token activo por (perfil, hogar)
--    (índice único parcial sobre `revoked_at IS NULL`). RLS: el dueño lee sus
--    filas; nadie inserta/actualiza/borra directo (sin policies de escritura
--    y sin GRANT de escritura): todo pasa por las RPC.
--    - `create_capture_token(p_household_id, p_default_account_id) RETURNS text`
--      (solo `authenticated`): miembro activo del hogar y cuenta viva
--      (no archivada ni borrada) del mismo hogar; revoca el token activo
--      anterior y devuelve `perze_` + 64 hex.
--    - `revoke_capture_token(p_household_id) RETURNS void` (solo `authenticated`).
-- 2. (S2) `public.wallet_card_accounts`: nombre de tarjeta de Wallet → cuenta,
--    único por (hogar, lower(btrim(card_name))). RLS: miembros activos leen,
--    crean y borran; la cuenta debe ser del mismo hogar y estar viva. Sin
--    policy de UPDATE (se borra y se vuelve a crear).
-- 3. (S3) `capture_wallet_expense(p_token, p_merchant, p_amount, p_card,
--    p_occurred_at) RETURNS uuid` (SECURITY DEFINER, GRANT a `anon` y
--    `authenticated`): token inválido/revocado/miembro inactivo → 28000;
--    monto mal formado, ≤ 0 o que no entra en bigint → 22023; sin cuenta
--    disponible (mapeada o por defecto: visible, no archivada, no borrada) → P0002.
--    Solo roles que escriben (owner/admin/member); viewer → 28000. Cuenta = mapeo
--    de `p_card` o la `default_account_id` del token. Inserta un gasto
--    `status = 'draft'`, `source = 'shortcut'`, `note` = comercio (la tabla no
--    tiene columna de descripción; `note` es el texto libre), `created_by` = dueño
--    del token. FX como una carga normal: `identity` solo si la cuenta está en
--    la moneda base del hogar; si no, `pending` sin tasa ni `amount_base`
--    (nunca una tasa 1 inventada entre monedas). Actualiza `last_used_at`.
-- 4. (S4) `notification_preferences.draft_received boolean NOT NULL DEFAULT true`
--    y push `draft_received` al dueño del token (`net.http_post` a `send-push`
--    con los secretos de Vault, como `dispatch_due_notifications`). Sin los
--    secretos, o si el envío falla, la captura sigue y no avisa.
--
-- ROLLBACK (manual, no se aplica sola; correr como owner `postgres`):
--   DROP FUNCTION public.capture_wallet_expense(text, text, text, text, timestamptz);
--   DROP FUNCTION public.create_capture_token(uuid, uuid);
--   DROP FUNCTION public.revoke_capture_token(uuid);
--   DROP TABLE public.wallet_card_accounts;
--   DROP TABLE public.capture_tokens;
--   ALTER TABLE public.notification_preferences DROP COLUMN draft_received;
--   -- Los borradores ya capturados (source = 'shortcut') quedan: son movimientos
--   -- del hogar; descartarlos desde "Por revisar" si no se quieren.

-- (S4) Preferencia.
ALTER TABLE public.notification_preferences
  ADD COLUMN draft_received boolean NOT NULL DEFAULT true;

-- (S1) Tokens.
CREATE TABLE public.capture_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  household_id uuid NOT NULL REFERENCES public.households (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  default_account_id uuid NOT NULL REFERENCES public.accounts (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

CREATE UNIQUE INDEX capture_tokens_one_active_idx
  ON public.capture_tokens (profile_id, household_id) WHERE revoked_at IS NULL;
CREATE INDEX capture_tokens_account_idx ON public.capture_tokens (default_account_id);

ALTER TABLE public.capture_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY capture_tokens_select ON public.capture_tokens FOR SELECT
USING (profile_id = (SELECT auth.uid()));

REVOKE ALL ON public.capture_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.capture_tokens TO authenticated;

-- (S2) Mapeo tarjeta → cuenta.
CREATE TABLE public.wallet_card_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id uuid NOT NULL REFERENCES public.households (id) ON DELETE CASCADE,
  card_name text NOT NULL CHECK (btrim(card_name) <> '' AND char_length(card_name) <= 100),
  account_id uuid NOT NULL REFERENCES public.accounts (id) ON DELETE CASCADE,
  -- SET NULL: el mapeo es del hogar; si se purga a quien lo creó, el mapeo
  -- sigue sirviendo y la purga del perfil no choca con esta FK.
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX wallet_card_accounts_card_idx
  ON public.wallet_card_accounts (household_id, lower(btrim(card_name)));
CREATE INDEX wallet_card_accounts_account_idx ON public.wallet_card_accounts (account_id);

ALTER TABLE public.wallet_card_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY wallet_card_accounts_select ON public.wallet_card_accounts FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.household_id = wallet_card_accounts.household_id
      AND hm.profile_id = (SELECT auth.uid())
      AND hm.status = 'active'
  )
);

CREATE POLICY wallet_card_accounts_insert ON public.wallet_card_accounts FOR INSERT
WITH CHECK (
  created_by = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.household_id = wallet_card_accounts.household_id
      AND hm.profile_id = (SELECT auth.uid())
      AND hm.status = 'active'
  )
  AND EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = wallet_card_accounts.account_id
      AND a.household_id = wallet_card_accounts.household_id
      AND a.deleted_at IS NULL
  )
);

CREATE POLICY wallet_card_accounts_delete ON public.wallet_card_accounts FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.household_id = wallet_card_accounts.household_id
      AND hm.profile_id = (SELECT auth.uid())
      AND hm.status = 'active'
  )
);

REVOKE ALL ON public.wallet_card_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.wallet_card_accounts TO authenticated;

-- (S1) Crear token: revoca el activo anterior y devuelve el nuevo en claro.
CREATE FUNCTION public.create_capture_token(p_household_id uuid, p_default_account_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_token text;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.household_id = p_household_id AND hm.profile_id = v_uid AND hm.status = 'active'
      AND hm.role IN ('owner', 'admin', 'member') -- viewer queda afuera (como can_write)
  ) THEN
    RAISE EXCEPTION 'No sos miembro activo de este hogar' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = p_default_account_id AND a.household_id = p_household_id
      AND a.deleted_at IS NULL AND a.archived_at IS NULL
      AND public.can_see_as('account', a.id, a.visibility, a.owner_id, v_uid)
  ) THEN
    RAISE EXCEPTION 'La cuenta por defecto no es válida' USING ERRCODE = '22023';
  END IF;

  UPDATE public.capture_tokens SET revoked_at = now()
  WHERE profile_id = v_uid AND household_id = p_household_id AND revoked_at IS NULL;

  v_token := 'perze_' || encode(extensions.gen_random_bytes(32), 'hex');

  INSERT INTO public.capture_tokens (profile_id, household_id, token_hash, default_account_id)
  VALUES (v_uid, p_household_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_default_account_id);

  RETURN v_token;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_capture_token(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_capture_token(uuid, uuid) TO authenticated;

CREATE FUNCTION public.revoke_capture_token(p_household_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.capture_tokens SET revoked_at = now()
  WHERE profile_id = (SELECT auth.uid()) AND household_id = p_household_id AND revoked_at IS NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.revoke_capture_token(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_capture_token(uuid) TO authenticated;

-- (S3) Captura de un gasto de Wallet.
CREATE FUNCTION public.capture_wallet_expense(
  p_token text,
  p_merchant text,
  p_amount text,
  p_card text,
  p_occurred_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token public.capture_tokens%ROWTYPE;
  v_account public.accounts%ROWTYPE;
  v_base text;
  v_decimals int;
  v_minor numeric;
  v_amount bigint;
  v_merchant text;
  v_id uuid := gen_random_uuid();
  v_identity boolean;
  v_project_url text;
  v_service_key text;
BEGIN
  SELECT ct.* INTO v_token FROM public.capture_tokens ct
  WHERE ct.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    AND ct.revoked_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.household_members hm
      WHERE hm.household_id = ct.household_id AND hm.profile_id = ct.profile_id AND hm.status = 'active'
        AND hm.role IN ('owner', 'admin', 'member') -- viewer (p. ej. dueño degradado) queda afuera
    );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Token inválido' USING ERRCODE = '28000';
  END IF;

  -- Monto: decimal normalizado. Hasta 15 dígitos enteros para no desbordar bigint.
  IF p_amount IS NULL OR p_amount !~ '^[0-9]{1,15}(\.[0-9]+)?$' THEN
    RAISE EXCEPTION 'Monto inválido' USING ERRCODE = '22023';
  END IF;

  -- Cuenta: mapeo de la tarjeta (cuenta viva) o la por defecto del token.
  SELECT a.* INTO v_account
  FROM public.wallet_card_accounts w
  JOIN public.accounts a ON a.id = w.account_id
  WHERE w.household_id = v_token.household_id
    AND lower(btrim(w.card_name)) = lower(btrim(coalesce(p_card, '')))
    AND btrim(coalesce(p_card, '')) <> ''
    AND a.household_id = v_token.household_id
    AND a.deleted_at IS NULL AND a.archived_at IS NULL
    AND public.can_see_as('account', a.id, a.visibility, a.owner_id, v_token.profile_id);
  IF NOT FOUND THEN
    SELECT a.* INTO v_account FROM public.accounts a
    WHERE a.id = v_token.default_account_id AND a.household_id = v_token.household_id
      AND a.deleted_at IS NULL AND a.archived_at IS NULL
      AND public.can_see_as('account', a.id, a.visibility, a.owner_id, v_token.profile_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No hay una cuenta disponible' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  SELECT c.decimals INTO v_decimals FROM public.currencies c WHERE c.code = v_account.currency_code;
  v_minor := round(p_amount::numeric * power(10::numeric, v_decimals));
  IF v_minor <= 0 OR v_minor > 9223372036854775807 THEN
    RAISE EXCEPTION 'El monto debe ser mayor que cero y entrar en bigint' USING ERRCODE = '22023';
  END IF;
  v_amount := v_minor::bigint;

  v_merchant := left(btrim(coalesce(p_merchant, '')), 500);
  IF v_merchant = '' THEN
    v_merchant := 'Apple Pay';
  END IF;

  SELECT h.base_currency INTO v_base FROM public.households h WHERE h.id = v_token.household_id;
  v_identity := v_account.currency_code = v_base;

  INSERT INTO public.transactions (
    id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code,
    fx_rate, fx_source, fx_resolved_at, amount_base, note, status, source
  ) VALUES (
    v_id, v_token.household_id, v_token.profile_id, 'expense', coalesce(p_occurred_at, now()),
    v_account.id, v_amount, v_account.currency_code,
    CASE WHEN v_identity THEN 1 END,
    CASE WHEN v_identity THEN 'identity' ELSE 'pending' END,
    CASE WHEN v_identity THEN now() END,
    CASE WHEN v_identity THEN v_amount END,
    v_merchant, 'draft', 'shortcut'
  );

  UPDATE public.capture_tokens SET last_used_at = now() WHERE id = v_token.id;

  -- (S4) Push. Nunca rompe la captura.
  BEGIN
    SELECT decrypted_secret INTO v_project_url FROM vault.decrypted_secrets WHERE name = 'perze_project_url';
    SELECT decrypted_secret INTO v_service_key FROM vault.decrypted_secrets WHERE name = 'perze_service_role_key';
    IF v_project_url IS NOT NULL AND v_service_key IS NOT NULL THEN
      PERFORM net.http_post(
        url := v_project_url || '/functions/v1/send-push',
        headers := jsonb_build_object('Authorization', 'Bearer ' || v_service_key, 'Content-Type', 'application/json'),
        body := jsonb_build_object(
          'householdId', v_token.household_id,
          'profileIds', jsonb_build_array(v_token.profile_id),
          'kind', 'draft_received',
          'title', 'Entró un gasto',
          'body', v_merchant || ' — ' || round(v_amount::numeric / power(10::numeric, v_decimals), v_decimals)::text || ' ' || v_account.currency_code,
          'url', '/transactions/review'
        )
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.capture_wallet_expense(text, text, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.capture_wallet_expense(text, text, text, text, timestamptz) TO anon, authenticated;
