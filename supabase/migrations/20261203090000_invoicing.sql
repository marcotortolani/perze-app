-- #065 [E7-1] — Módulo Facturación: esquema.
--
-- Qué hace:
--   1. `invoice_partners` (socios) e `invoices` (facturas), raíces del hogar (Patrón A), con
--      `client_rev` (conflictSensitive en el sync), soft delete e inmutabilidad de
--      `household_id`/`created_by` por trigger.
--   2. `transactions.invoice_id` + `invoice_leg` ('own' | 'tax' | 'partner') y el índice único
--      de "pata viva": a lo sumo una pata viva por (factura, pata). Es la garantía del servidor
--      contra el doble cobro desde dos dispositivos offline (C03). Una vez seteados, no cambian
--      (trigger); solo se permite NULL -> valor, y tiene que pasar el mismo chequeo de hogar.
--   3. `accounts.kind` suma 'payable' (pasivos de facturación) y `households.enabled_modules_valid`
--      suma 'invoicing' (séptimo módulo).
--   4. RLS con USING + WITH CHECK reales. El SELECT NO filtra `deleted_at` (C01: el soft delete es
--      un UPDATE y Postgres exige que la fila resultante pase el SELECT; ver
--      `20260801020000_fix_soft_delete_rls.sql`). El pull y Dexie filtran `deleted_at`.
--   5. CHECKs de montos y de socio que aplican solo fuera de borrador (C04): un borrador puede
--      tener socio y no tener neto; una `issued` puede tener `partner_amount = 0` (neto chico).
--   6. `invoices.tax_overridden`: el impuesto se calcula half-even pero se puede corregir a mano
--      para que el total coincida con la factura real; acá queda guardado si se corrigió.
--   7. Pertenencia al hogar de las FK (`invoices` -> cuenta, tag y socio; `transactions` ->
--      factura) con `EXISTS` en INSERT y UPDATE (`tx_insert` y `tx_update` incluidos). La cuenta de
--      cobro tiene que ser del hogar y COMPARTIDA (`visibility = 'household'`, decisión de Marco):
--      el `EXISTS` corre con la RLS de quien escribe, y una cuenta privada haría fallar con 42501
--      cualquier edición de otro miembro. Su moneda tiene que ser la de la cuenta (trigger).
--   8. Purga: `purge_household_data_step` borra facturas y socios en el paso 'transactions',
--      antes de 'accounts' y 'categories_rules' (C09). `admin_purge_user` no cambia: recorre
--      esa función.
--   9. Move: `check_move_accounts_preconditions` (helper compartido por `preflight_move_accounts` y
--      `move_accounts_to_household`) rechaza mover cuentas 'payable', cuentas con CUALQUIER factura
--      (anulada o borrada incluidas) y cuentas con CUALQUIER movimiento con `invoice_id` (borrado
--      incluido): mover dejaría facturas o patas apuntando a un hogar ajeno y trabaría la purga.
--      Se reemplaza el helper y no la RPC de 300 líneas: las dos RPCs lo llaman.
--
-- Quién edita: cualquier miembro con escritura del hogar puede editar y anular facturas ajenas
-- (decisión 9 de Marco, `can_write`). Deshacer un cobro es más estricto: solo quien cobró (autor de
-- las patas) u owner/admin del hogar, y lo hacen cumplir el cliente y `tx_update` (que solo deja
-- editar a su autor o a owner/admin).
--
-- ⚠️ Orden de aplicación: DESPUÉS de `20261202090000_fx_overrides_scope_tiebreak.sql` (#018, E6).
--    Esta migración no depende de su contenido, pero el orden de `db:push` acordado es E6 y
--    luego E7-1. Nunca se aplica sola contra la base de uso real: la aplica Marco.
--
-- Nota de despliegue (#066 / E7-6):
--   - Aplicar esta migración sola no rompe el cliente actual (las columnas nuevas no viajan en el
--     pull y nadie manda 'invoicing' ni 'payable'). El riesgo aparece con el primer cobro: otro
--     dispositivo con una PWA vieja recibe cuentas 'payable' que no conoce. Antes de prender
--     Facturación: actualizar la PWA en todos los dispositivos del hogar, y que el lookup de labels de
--     kind caiga a 'other' si no conoce el valor.
--   - #066: la UI no debe permitir pasar a privada una cuenta que tiene facturas (el `EXISTS` de
--     `invoices_update` fallaría con 42501 para los demás miembros).
--   - Pendiente para #067: tras un 23505 al crear un pasivo v5, el cliente tiene que verificar que
--     la fila existente sea de SU `household_id` antes de tomarlo como éxito.
--   - Si una pata sube antes que su factura, la rechaza `tx_insert` (42501) y no la FK (23503):
--     `sync-worker` reintenta con backoff igual, pero el estado de sync no debe asumir 23503.
--
-- Verificación previa (SOLO LECTURA, correr con `supabase db query --linked` antes del push):
--
--   -- A. Que E6 ya esté aplicada (debe devolver >= 20261202090000).
--   SELECT max(version) FROM supabase_migrations.schema_migrations;
--
--   -- B. El CHECK de `accounts.kind` (inline, sin nombre explícito). Debe devolver EXACTAMENTE 1 fila,
--   --    con la lista de 9 kinds sin 'payable'. El `DO` de esta migración aborta si no hay exactamente 1.
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--   WHERE conrelid = 'public.accounts'::regclass AND contype = 'c'
--     AND pg_get_constraintdef(oid) LIKE '%kind%' AND pg_get_constraintdef(oid) LIKE '%credit_card%';
--
--   -- C. Qué módulos hay hoy encendidos (el CHECK nuevo es un superconjunto: no debería fallar).
--   SELECT m, count(*) FROM public.households h, unnest(h.enabled_modules) AS m GROUP BY m;
--
--   -- D. Que nada de lo que crea esta migración exista ya (todas deben devolver 0 filas).
--   SELECT table_name FROM information_schema.tables
--   WHERE table_schema = 'public' AND table_name IN ('invoices', 'invoice_partners');
--   SELECT column_name FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'transactions' AND column_name IN ('invoice_id', 'invoice_leg');
--
--   -- E. Que la purga y el helper de move vigentes sean EXACTAMENTE los de las migraciones del repo
--   --    (sin hotfix a mano que el CREATE OR REPLACE pise). Debe devolver 2 filas, las dos con ok = true:
--   --    el md5 es el del cuerpo entre `$$` de `20260823090000` § 1 y de `20260808120000` § 2.
--   SELECT proname,
--          md5(prosrc) = CASE proname
--            WHEN 'purge_household_data_step' THEN '6ce3189173b7c1da4325dab7b04df79b'
--            WHEN 'check_move_accounts_preconditions' THEN '46d10b75d0722da8867d3b905669876b'
--          END AS ok
--   FROM pg_proc
--   WHERE pronamespace = 'public'::regnamespace
--     AND proname IN ('purge_household_data_step', 'check_move_accounts_preconditions');
--
--   -- F. La policy de INSERT y la de UPDATE de transactions vigentes (deben ser las originales, sin
--   --    `invoice_id`: with_check de tx_insert = can_write + created_by; el de tx_update, household_id y
--   --    created_by).
--   SELECT policyname, with_check FROM pg_policies
--   WHERE tablename = 'transactions' AND policyname IN ('tx_insert', 'tx_update');
--
--   -- G. El CHECK de módulos: debe devolver 1 fila con los seis módulos actuales (sin 'invoicing').
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--   WHERE conrelid = 'public.households'::regclass AND conname = 'enabled_modules_valid';
--
-- Rollback (NO va en `migrations/`; si hace falta, es una migración nueva con OK de Marco).
-- ⚠️ Borra datos de facturación. Solo si no hay facturas reales. En este orden (las funciones se
-- restauran ANTES de borrar las tablas: si no, una purga o un move en el intervalo fallaría):
--   1. Revertir primero el cliente (con las tablas fuera, el sync de `invoices` falla).
--   2. `CREATE OR REPLACE FUNCTION public.purge_household_data_step` con el cuerpo exacto de
--      `20260823090000_admin_purge_user.sql` § 1, y
--      `CREATE OR REPLACE FUNCTION public.check_move_accounts_preconditions` con el cuerpo exacto de
--      `20260808120000_move_accounts_to_household.sql` § 2.
--   3. UPDATE public.transactions SET invoice_id = NULL, invoice_leg = NULL WHERE invoice_id IS NOT NULL;
--      (con el trigger `transactions_invoice_immutable` primero:
--       DROP TRIGGER transactions_invoice_immutable ON public.transactions;
--       DROP FUNCTION public.transactions_invoice_immutable();)
--      Las patas ya cobradas quedan como movimientos comunes; revisar saldos de los pasivos antes.
--   4. ALTER POLICY tx_insert ON public.transactions
--        WITH CHECK (public.can_write(household_id) AND created_by = (SELECT auth.uid()));
--      ALTER POLICY tx_update ON public.transactions
--        WITH CHECK (household_id = (SELECT transactions.household_id) AND created_by = (SELECT transactions.created_by));
--   5. DROP INDEX public.transactions_invoice_leg_uniq; DROP INDEX public.transactions_invoice_idx;
--      ALTER TABLE public.transactions DROP CONSTRAINT transactions_invoice_pair;
--      ALTER TABLE public.transactions DROP CONSTRAINT transactions_invoice_leg_check;
--      ALTER TABLE public.transactions DROP COLUMN invoice_leg, DROP COLUMN invoice_id;
--   6. DROP TABLE public.invoices; DROP TABLE public.invoice_partners;
--      DROP FUNCTION public.invoices_currency_matches_account();
--   7. Pasivos: reasignar o archivar antes de restaurar el CHECK
--        (UPDATE public.accounts SET kind = 'other' WHERE kind = 'payable';).
--      ALTER TABLE public.accounts DROP CONSTRAINT accounts_kind_check;
--      ALTER TABLE public.accounts ADD CONSTRAINT accounts_kind_check CHECK (
--        kind IN ('cash', 'checking', 'savings', 'credit_card', 'wallet', 'broker', 'loan', 'receivable', 'other'));
--   8. UPDATE public.households SET enabled_modules = array_remove(enabled_modules, 'invoicing');
--      ALTER TABLE public.households DROP CONSTRAINT enabled_modules_valid;
--      ALTER TABLE public.households ADD CONSTRAINT enabled_modules_valid CHECK (
--        enabled_modules <@ ARRAY['budgets', 'goals', 'recurring', 'debts', 'investments', 'family']::text[]);
--   9. NOTIFY pgrst, 'reload schema';
--   Después: `pnpm db:types` (nunca a mano).

-- ---------------------------------------------------------------------------
-- 1. invoice_partners (raíz)
-- ---------------------------------------------------------------------------
CREATE TABLE public.invoice_partners (
  id uuid PRIMARY KEY, -- generado en el cliente (UUIDv7)
  household_id uuid NOT NULL REFERENCES public.households (id),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  default_share_bps int NOT NULL DEFAULT 5000 CHECK (default_share_bps BETWEEN 1 AND 10000),
  archived_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_rev int NOT NULL DEFAULT 1
);

CREATE INDEX invoice_partners_household_idx ON public.invoice_partners (household_id) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 2. invoices (raíz)
-- ---------------------------------------------------------------------------
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY, -- generado en el cliente (UUIDv7)
  household_id uuid NOT NULL REFERENCES public.households (id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'collected', 'void')),
  number text,
  -- Borrar un tag de cliente en uso es válido: la factura queda sin cliente (por eso el
  -- cliente no se exige en `invoice_complete`).
  client_tag_id uuid REFERENCES public.tags (id) ON DELETE SET NULL,
  issued_on date,
  account_id uuid REFERENCES public.accounts (id),
  currency_code text REFERENCES public.currencies (code), -- = moneda de la cuenta
  net_amount bigint CHECK (net_amount > 0),
  tax_rate_bps int CHECK (tax_rate_bps BETWEEN 0 AND 10000),
  tax_amount bigint CHECK (tax_amount >= 0),
  tax_overridden boolean NOT NULL DEFAULT false,
  total_amount bigint,
  partner_id uuid REFERENCES public.invoice_partners (id),
  partner_share_bps int CHECK (partner_share_bps BETWEEN 1 AND 10000),
  partner_amount bigint CHECK (partner_amount >= 0),
  note text,
  collected_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_rev int NOT NULL DEFAULT 1,

  -- C04: las relaciones de montos aplican solo fuera de borrador.
  CONSTRAINT invoice_complete CHECK (
    status = 'draft' OR (
      number IS NOT NULL AND issued_on IS NOT NULL AND account_id IS NOT NULL
      AND currency_code IS NOT NULL AND net_amount IS NOT NULL AND tax_rate_bps IS NOT NULL
      AND tax_amount IS NOT NULL AND total_amount IS NOT NULL
    )
  ),
  CONSTRAINT invoice_totals CHECK (status = 'draft' OR total_amount = net_amount + tax_amount),
  -- Socio y % se eligen juntos: vale también en borrador.
  CONSTRAINT invoice_partner_pair CHECK ((partner_id IS NULL) = (partner_share_bps IS NULL)),
  -- Admite partner_amount = 0 (neto chico al 50 % con half-even).
  CONSTRAINT invoice_partner_amount CHECK (
    status = 'draft'
    OR (partner_id IS NULL AND COALESCE(partner_amount, 0) = 0)
    OR (partner_id IS NOT NULL AND partner_amount IS NOT NULL AND partner_amount <= net_amount)
  ),
  CONSTRAINT invoice_collected CHECK ((status = 'collected') = (collected_at IS NOT NULL))
);
-- Sin UNIQUE de número: dos empresas de un hogar pueden repetir numeración (la UI avisa).

CREATE INDEX invoices_household_status_idx ON public.invoices (household_id, status) WHERE deleted_at IS NULL;
-- Índices de FK: `account_id` para el chequeo de move y la FK; `client_tag_id` para el
-- `ON DELETE SET NULL` al borrar un tag; `partner_id` para la FK de socios.
CREATE INDEX invoices_account_idx ON public.invoices (account_id) WHERE account_id IS NOT NULL;
CREATE INDEX invoices_client_tag_idx ON public.invoices (client_tag_id) WHERE client_tag_id IS NOT NULL;
CREATE INDEX invoices_partner_idx ON public.invoices (partner_id) WHERE partner_id IS NOT NULL;

-- La moneda de la factura es la de su cuenta (no se puede expresar con un CHECK: consulta otra
-- tabla). SECURITY DEFINER para leer la cuenta aunque la RLS de quien escribe no la vea.
CREATE FUNCTION public.invoices_currency_matches_account()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.account_id IS NOT NULL AND NEW.currency_code IS NOT NULL
    AND NEW.currency_code IS DISTINCT FROM (SELECT a.currency_code FROM public.accounts a WHERE a.id = NEW.account_id)
  THEN
    RAISE EXCEPTION 'La moneda de la factura tiene que ser la de su cuenta de cobro'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.invoices_currency_matches_account() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER invoices_currency_matches BEFORE INSERT OR UPDATE OF account_id, currency_code ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.invoices_currency_matches_account();

CREATE TRIGGER invoices_immutable BEFORE UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.enforce_immutable_columns('household_id', 'created_by');

CREATE TRIGGER invoice_partners_immutable BEFORE UPDATE ON public.invoice_partners
FOR EACH ROW EXECUTE FUNCTION public.enforce_immutable_columns('household_id', 'created_by');

-- ---------------------------------------------------------------------------
-- 3. RLS (las dos tablas, C01)
-- ---------------------------------------------------------------------------
ALTER TABLE public.invoice_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

-- SELECT sin `deleted_at IS NULL` (C01).
CREATE POLICY invoice_partners_select ON public.invoice_partners FOR SELECT
USING (household_id IN (SELECT public.current_households()));

CREATE POLICY invoice_partners_insert ON public.invoice_partners FOR INSERT
WITH CHECK (public.can_write(household_id) AND created_by = (SELECT auth.uid()));

-- WITH CHECK real (no la tautología `household_id = (SELECT t.household_id)`): la fila resultante
-- tiene que seguir en un hogar donde el usuario escribe. La inmutabilidad de household_id y
-- created_by la da el trigger.
CREATE POLICY invoice_partners_update ON public.invoice_partners FOR UPDATE
USING (household_id IN (SELECT public.current_households()) AND public.can_write(household_id))
WITH CHECK (household_id IN (SELECT public.current_households()) AND public.can_write(household_id));

CREATE POLICY invoices_select ON public.invoices FOR SELECT
USING (household_id IN (SELECT public.current_households()));

-- Pertenencia al mismo hogar de account_id / client_tag_id / partner_id, con EXISTS (sin función nueva).
-- La cuenta de cobro además tiene que ser compartida (`visibility = 'household'`): decisión de Marco, y
-- así el EXISTS (que corre con la RLS de accounts) no falla para otros miembros.
CREATE POLICY invoices_insert ON public.invoices FOR INSERT
WITH CHECK (
  public.can_write(household_id)
  AND created_by = (SELECT auth.uid())
  AND (account_id IS NULL OR EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = invoices.account_id AND a.household_id = invoices.household_id AND a.visibility = 'household'))
  AND (client_tag_id IS NULL OR EXISTS (
    SELECT 1 FROM public.tags t WHERE t.id = invoices.client_tag_id AND t.household_id = invoices.household_id))
  AND (partner_id IS NULL OR EXISTS (
    SELECT 1 FROM public.invoice_partners p WHERE p.id = invoices.partner_id AND p.household_id = invoices.household_id))
);

CREATE POLICY invoices_update ON public.invoices FOR UPDATE
USING (household_id IN (SELECT public.current_households()) AND public.can_write(household_id))
WITH CHECK (
  household_id IN (SELECT public.current_households())
  AND public.can_write(household_id)
  AND (account_id IS NULL OR EXISTS (
    SELECT 1 FROM public.accounts a
    WHERE a.id = invoices.account_id AND a.household_id = invoices.household_id AND a.visibility = 'household'))
  AND (client_tag_id IS NULL OR EXISTS (
    SELECT 1 FROM public.tags t WHERE t.id = invoices.client_tag_id AND t.household_id = invoices.household_id))
  AND (partner_id IS NULL OR EXISTS (
    SELECT 1 FROM public.invoice_partners p WHERE p.id = invoices.partner_id AND p.household_id = invoices.household_id))
);
-- DELETE no se expone: el borrado es un UPDATE que setea deleted_at.

GRANT SELECT, INSERT, UPDATE ON public.invoice_partners, public.invoices TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. transactions: factura de origen y pata
-- ---------------------------------------------------------------------------
ALTER TABLE public.transactions
  ADD COLUMN invoice_id uuid REFERENCES public.invoices (id),
  ADD COLUMN invoice_leg text,
  ADD CONSTRAINT transactions_invoice_leg_check CHECK (invoice_leg IN ('own', 'tax', 'partner')),
  ADD CONSTRAINT transactions_invoice_pair CHECK ((invoice_id IS NULL) = (invoice_leg IS NULL));

-- Pata viva única: garantía del servidor contra el doble cobro. Tras un soft delete (deshacer
-- cobro) la pata se puede volver a crear.
CREATE UNIQUE INDEX transactions_invoice_leg_uniq ON public.transactions (invoice_id, invoice_leg)
WHERE invoice_id IS NOT NULL AND deleted_at IS NULL;
-- Índice de la FK (el anterior es solo de patas vivas): purga y patas borradas de una factura.
CREATE INDEX transactions_invoice_idx ON public.transactions (invoice_id) WHERE invoice_id IS NOT NULL;

ALTER POLICY tx_insert ON public.transactions
WITH CHECK (
  public.can_write(household_id)
  AND created_by = (SELECT auth.uid())
  AND (invoice_id IS NULL OR EXISTS (
    SELECT 1 FROM public.invoices i WHERE i.id = transactions.invoice_id AND i.household_id = transactions.household_id))
);

-- `tx_update` no validaba `invoice_id`: un writer podía apuntar un movimiento a la factura de OTRO
-- hogar (ocupa su pata viva, filtra su existencia por 23505, traba su purga). Se mantienen las dos
-- condiciones originales y se suma el mismo EXISTS que `tx_insert`.
ALTER POLICY tx_update ON public.transactions
WITH CHECK (
  household_id = (SELECT transactions.household_id)
  AND created_by = (SELECT transactions.created_by)
  AND (invoice_id IS NULL OR EXISTS (
    SELECT 1 FROM public.invoices i WHERE i.id = transactions.invoice_id AND i.household_id = transactions.household_id))
);

-- `invoice_id` / `invoice_leg` no cambian una vez seteados (solo NULL -> valor, que pasó el WITH CHECK
-- de arriba). Cambiar de factura o de pata rompería la garantía de pata viva única.
CREATE FUNCTION public.transactions_invoice_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.invoice_id IS NOT NULL
    AND (NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.invoice_leg IS DISTINCT FROM OLD.invoice_leg)
  THEN
    RAISE EXCEPTION 'invoice_id e invoice_leg son inmutables una vez seteados'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER transactions_invoice_immutable BEFORE UPDATE OF invoice_id, invoice_leg ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.transactions_invoice_immutable();

-- ---------------------------------------------------------------------------
-- 5. accounts.kind (+ 'payable') y enabled_modules (+ 'invoicing')
-- ---------------------------------------------------------------------------
-- El CHECK de `kind` es inline y sin nombre explícito (C09): se busca por definición.
DO $$
DECLARE
  v_names text[];
BEGIN
  SELECT array_agg(conname) INTO v_names FROM pg_constraint
  WHERE conrelid = 'public.accounts'::regclass AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%kind%' AND pg_get_constraintdef(oid) LIKE '%credit_card%';
  -- Si no es exactamente uno, el ADD de abajo dejaría dos CHECK de `kind` y 'payable' seguiría rechazado
  -- por el viejo: se aborta en vez de pasar en silencio.
  IF coalesce(array_length(v_names, 1), 0) <> 1 THEN
    RAISE EXCEPTION 'Se esperaba exactamente 1 CHECK de accounts.kind y hay %: %',
      coalesce(array_length(v_names, 1), 0), v_names;
  END IF;
  EXECUTE format('ALTER TABLE public.accounts DROP CONSTRAINT %I', v_names[1]);
END;
$$;

ALTER TABLE public.accounts ADD CONSTRAINT accounts_kind_check CHECK (
  kind IN ('cash', 'checking', 'savings', 'credit_card', 'wallet', 'broker', 'loan', 'receivable', 'payable', 'other')
);

ALTER TABLE public.households DROP CONSTRAINT enabled_modules_valid;
ALTER TABLE public.households ADD CONSTRAINT enabled_modules_valid CHECK (
  enabled_modules <@ ARRAY['budgets', 'goals', 'recurring', 'debts', 'investments', 'family', 'invoicing']::text[]
);

-- ---------------------------------------------------------------------------
-- 6. Purga: facturas y socios en el paso 'transactions' (C09)
-- ---------------------------------------------------------------------------
-- Idéntica a `20260823090000_admin_purge_user.sql` § 1, salvo las dos líneas marcadas. Las facturas
-- referencian accounts y tags, así que tienen que caer antes de los pasos 'accounts' y
-- 'categories_rules'; y después de las transacciones, que las referencian.
CREATE OR REPLACE FUNCTION public.purge_household_data_step(p_household_id uuid, p_step text)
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
    -- NUEVO (#065): después de las transacciones (FK invoice_id), antes de accounts y tags.
    DELETE FROM public.invoices WHERE household_id = p_household_id;
    DELETE FROM public.invoice_partners WHERE household_id = p_household_id;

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
-- CREATE OR REPLACE conserva los privilegios: sigue revocada a PUBLIC/anon/authenticated.

-- ---------------------------------------------------------------------------
-- 7. Move: no mover pasivos de facturación ni cuentas usadas por una factura
-- ---------------------------------------------------------------------------
-- Idéntico a `20260808120000_move_accounts_to_household.sql` § 2, salvo el bloque marcado como NUEVO.
-- Mover la cuenta arrastraría sus movimientos (con `invoice_id`) y dejaría la FK y los pasivos
-- cruzando hogares.
CREATE OR REPLACE FUNCTION public.check_move_accounts_preconditions(p_account_ids uuid[], p_target_household_id uuid, OUT source_household_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_distinct_households int;
  v_owns_all boolean;
  v_blocked_broker int;
  v_missing_transfer_accounts text[];
  v_blocked_settlements int;
BEGIN
  SELECT count(*), (array_agg(household_id))[1] INTO v_distinct_households, source_household_id
  FROM (SELECT DISTINCT household_id FROM public.accounts WHERE id = ANY(p_account_ids) AND deleted_at IS NULL) d;
  IF source_household_id IS NULL THEN
    RAISE EXCEPTION 'Ninguna de las cuentas existe' USING ERRCODE = '02000';
  END IF;
  IF v_distinct_households > 1 THEN
    RAISE EXCEPTION 'Las cuentas a mover tienen que ser todas del mismo household' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) = array_length(p_account_ids, 1) INTO v_owns_all
  FROM public.accounts WHERE id = ANY(p_account_ids) AND owner_id = (SELECT auth.uid());
  IF NOT (public.is_household_admin(source_household_id) OR v_owns_all) THEN
    RAISE EXCEPTION 'Solo el dueño de las cuentas o un admin del household puede moverlas' USING ERRCODE = '42501';
  END IF;
  IF NOT public.can_write(p_target_household_id) THEN
    RAISE EXCEPTION 'No podés escribir en el household destino' USING ERRCODE = '42501';
  END IF;
  IF source_household_id = p_target_household_id THEN
    RAISE EXCEPTION 'El household de origen y destino son el mismo' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_blocked_broker
  FROM public.accounts a
  WHERE a.id = ANY(p_account_ids)
    AND (
      a.kind = 'broker'
      OR EXISTS (SELECT 1 FROM public.portfolios p WHERE p.broker_account_id = a.id AND p.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.trades tr WHERE tr.settlement_account_id = a.id AND tr.deleted_at IS NULL)
    );
  IF v_blocked_broker > 0 THEN
    RAISE EXCEPTION 'No se pueden mover cuentas de inversión ni las que financian trades' USING ERRCODE = '22023';
  END IF;

  -- NUEVO (#065)
  IF EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = ANY(p_account_ids) AND a.kind = 'payable') THEN
    RAISE EXCEPTION 'Los pasivos de Facturación quedan en este hogar: mové solo la cuenta de cobro, sin facturas'
      USING ERRCODE = '22023';
  END IF;
  -- Cualquier factura, de cualquier estado y borrada o no: la FK `account_id` quedaría cruzando hogares
  -- y el paso 'accounts' de la purga del destino fallaría con 23503.
  IF EXISTS (SELECT 1 FROM public.invoices i WHERE i.account_id = ANY(p_account_ids)) THEN
    RAISE EXCEPTION 'La cuenta tiene facturas (aunque estén anuladas o borradas): no se puede mover, dejala en este hogar'
      USING ERRCODE = '22023';
  END IF;
  -- Cualquier movimiento con `invoice_id` (vivo o borrado): su FK a la factura quedaría cruzando hogares.
  IF EXISTS (
    SELECT 1 FROM public.transactions t
    WHERE t.invoice_id IS NOT NULL
      AND (t.account_id = ANY(p_account_ids) OR t.counter_account_id = ANY(p_account_ids))
  ) THEN
    RAISE EXCEPTION 'La cuenta tiene movimientos de facturas (aunque estén borrados): no se puede mover, dejala en este hogar'
      USING ERRCODE = '22023';
  END IF;

  SELECT array_agg(DISTINCT other.name) INTO v_missing_transfer_accounts
  FROM public.transactions t
  JOIN public.accounts other ON other.id = CASE WHEN t.account_id = ANY(p_account_ids) THEN t.counter_account_id ELSE t.account_id END
  WHERE t.household_id = source_household_id AND t.deleted_at IS NULL AND t.kind = 'transfer'
    AND (t.account_id = ANY(p_account_ids) OR t.counter_account_id = ANY(p_account_ids))
    AND NOT (t.account_id = ANY(p_account_ids) AND t.counter_account_id = ANY(p_account_ids));
  IF v_missing_transfer_accounts IS NOT NULL THEN
    RAISE EXCEPTION 'Hay transferencias con % — sumalas juntas', array_to_string(v_missing_transfer_accounts, ', ')
      USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_blocked_settlements
  FROM public.transactions t
  WHERE t.household_id = source_household_id AND t.deleted_at IS NULL
    AND (t.account_id = ANY(p_account_ids) OR t.counter_account_id = ANY(p_account_ids))
    AND (
      EXISTS (SELECT 1 FROM public.settlements s WHERE s.transaction_id = t.id AND s.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM public.transaction_shares sh WHERE sh.transaction_id = t.id AND sh.settlement_id IS NOT NULL AND sh.deleted_at IS NULL)
    );
  IF v_blocked_settlements > 0 THEN
    RAISE EXCEPTION 'Hay movimientos ya liquidados entre miembros — liquidá o revertí antes de mover la cuenta' USING ERRCODE = '22023';
  END IF;
END;
$$;
