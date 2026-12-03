-- #067 [E7-2b] ronda 2 — Facturación: endurecimiento en el servidor (solo triggers, append-only).
--
-- OK de Marco: 2026-12-03 (triggers solamente; sin tablas, columnas ni policies nuevas).
--
-- Qué hace:
--   1. `public.perze_uuid_v5(name text)`: UUID v5 (RFC 4122) con el namespace de PERZE
--      (`PERZE_UUID_NAMESPACE` de `src/features/invoices/liability-accounts.ts`). El repo NO habilita
--      `uuid-ossp` (solo `pgcrypto`, en el esquema `extensions`), así que se calcula con
--      `extensions.digest(..., 'sha1')`: SHA-1(namespace || nombre), los primeros 16 bytes, versión 5
--      en el byte 6 y variante en el byte 8. Un test de vitest replica estos mismos pasos en JS y los
--      compara contra la librería `uuid` que usa el cliente.
--   2. D1 — `invoices_collected_guard` (BEFORE UPDATE en `invoices`):
--        a. `collected` -> otro estado se rechaza mientras existan patas "vivas" (`transactions` con ese
--           `invoice_id` y `deleted_at IS NULL`, de CUALQUIER `status`: ver I02 abajo).
--        b. Mientras la fila era `collected` y sigue `collected`, no cambian neto, tasa, impuesto,
--           `tax_overridden`, total, monto/porcentaje/id del socio, `account_id`, `currency_code`,
--           `issued_on` ni `collected_at` (`checkLegs` usa `collected_at` como la fecha esperada de las patas).
--        c. Una factura con patas vivas no se puede soft-deletear (`deleted_at` NULL -> valor).
--      I02 (definición de "pata viva"): se cuenta por `deleted_at IS NULL` sin mirar `status`, y D3 bloquea
--      el cambio de `status` de una pata. Se eligió bloquear en D3 y contar todas en D1 porque `status IN
--      ('void','scheduled')` hace que `recompute_account_balance` ignore la pata: sin el bloqueo se podría
--      neutralizar un cobro (la pata deja de mover saldo) sin tocar ninguna columna protegida, y la factura
--      seguiría "cobrada". Contarlas igual en D1 evita que una pata anulada deje deshacer la factura sin
--      borrarla. Las dos reglas juntas cierran el hueco.
--      Orden de las escrituras del cliente: `invoicesRepo.undoCollect` hace el soft delete de las patas
--      y DESPUÉS parchea la factura, en una transacción Dexie, así que en el outbox los ids de las patas
--      son menores que el de la factura y se suben en ese orden. Si el patch de la factura llegara antes,
--      falla con 23514 y `sync-worker` lo reintenta con backoff, pero SOLO 8 veces (~11 min): después la
--      entrada queda `dead` (visible en Más > Sincronización). Y si el borrado de una pata queda en
--      `conflict` (p. ej. `change_base_currency_refx` sube su `client_rev`), el patch de la factura
--      también muere. Recuperación: resolver el conflicto de la pata y reintentar la entrada de la factura
--      desde Sincronización, o usar "Rehacer cobro". Lo de fondo (factura bloqueada por patas) va como
--      tarjeta aparte. "Rehacer cobro" no cambia la factura (`status` sigue `collected`, montos intactos).
--   3. D2 — `accounts_payable_id_guard` (BEFORE INSERT OR UPDATE OF kind, id, currency_code, household_id en
--      `accounts`):
--        a. Si `NEW.kind = 'payable'` y es un INSERT, o cambió `kind`, `id`, `currency_code` o `household_id`:
--           el id tiene que ser `perze_uuid_v5('invoice-tax:' || household_id || ':' || currency_code)` o
--           `perze_uuid_v5('invoice-partner:' || partner_id || ':' || currency_code)` de un socio que EXISTA
--           en ese mismo hogar (la moneda queda cubierta por el UPDATE OF currency_code).
--        b. Un `payable` no deja de serlo (`OLD.kind = 'payable' AND NEW.kind <> 'payable'`).
--        c. I01: ninguna cuenta que no sea `payable` puede tener un id con versión 5 (nibble de versión del
--           uuid = '5'). Sin esto, alguien podría ocupar con una cuenta común el id v5 del pasivo de otro
--           hogar y trabar su primer cobro (23505 que su RLS no ve). El cliente usa v7 para todo lo demás.
--      Si el socio todavía no llegó al servidor, el INSERT falla con 23514 y el sync reintenta (8 veces).
--   4. D4 — se extiende `transactions_invoice_immutable` (D3): con `invoice_id` seteado, una pata no cambia
--      `amount`, `account_id`, `counter_account_id`, `kind`, `currency_code`, `counter_amount`,
--      `counter_currency_code`, `counter_fx_rate`, `status` ni `occurred_at`. NO se bloquean las columnas
--      `fx_*` / `amount_base` (las reescribe `change_base_currency_refx` legítimamente; no mueven el saldo
--      de la cuenta). El soft delete (`deleted_at`) y el resto siguen permitidos (los acota `tx_update`).
--      El trigger se redefine con `CREATE OR REPLACE TRIGGER` y escucha esas columnas.
--
-- ⚠️ Orden: DESPUÉS de `20261203090000_invoicing.sql`. Los pgTAP `36_invoicing.sql` y
--    `37_invoicing_hardening.sql` asumen las dos migraciones. La aplica Marco.
--
-- Verificación previa (SOLO LECTURA, correr con `supabase db query --linked` antes del push):
--
--   -- A. Qué migraciones de Facturación están aplicadas. Debe devolver EXACTAMENTE 1 fila:
--   --    20261203090000. Si aparece 20261204090000 (o una posterior), esta migración ya se aplicó: no repetir.
--   SELECT version FROM supabase_migrations.schema_migrations WHERE version >= '20261203090000' ORDER BY version;
--
--   -- B. Que pgcrypto esté en `extensions` (debe devolver 1 fila, con nspname = extensions).
--   SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pgcrypto';
--
--   -- C. Que nada de lo que crea esta migración exista ya (las dos deben devolver 0 filas).
--   SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
--     AND proname IN ('perze_uuid_v5', 'invoices_collected_guard', 'accounts_payable_id_guard');
--   SELECT tgname FROM pg_trigger WHERE tgname IN ('invoices_collected_guard', 'accounts_payable_id_guard');
--
--   -- D. (I04) El algoritmo v5 de esta migración, con el cuerpo inline, contra Postgres REAL. Debe devolver
--   --    1 fila con ok = true: tax = e996c084-a15c-5d2a-992d-8956b94a8aa9 y partner =
--   --    0fb30388-666d-524f-8228-f4f2552c49c1 (los dos vectores fijados en `liability-accounts.test.ts`).
--   --    Si da false, NO aplicar: D2 rechazaría todo primer cobro.
--   WITH v AS (
--     SELECT 'tax' AS k, substring(extensions.digest(
--              decode(replace('2261aad4-d061-461f-9e49-1d638451dfb1', '-', ''), 'hex') || convert_to('invoice-tax:hh-1:UYU', 'UTF8'), 'sha1') from 1 for 16) AS h
--     UNION ALL
--     SELECT 'partner', substring(extensions.digest(
--              decode(replace('2261aad4-d061-461f-9e49-1d638451dfb1', '-', ''), 'hex') || convert_to('invoice-partner:p-1:UYU', 'UTF8'), 'sha1') from 1 for 16)
--   ), r AS (
--     SELECT k, encode(set_byte(set_byte(h, 6, (get_byte(h, 6) & 15) | 80), 8, (get_byte(h, 8) & 63) | 128), 'hex')::uuid AS id FROM v
--   )
--   SELECT bool_and(CASE k
--            WHEN 'tax' THEN id = 'e996c084-a15c-5d2a-992d-8956b94a8aa9'::uuid
--            WHEN 'partner' THEN id = '0fb30388-666d-524f-8228-f4f2552c49c1'::uuid END) AS ok
--   FROM r;
--
--   -- E. (I01) Cuentas que NO son payable con id versión 5: debe dar 0 (el trigger nuevo las rechazaría).
--   SELECT count(*) FROM public.accounts WHERE kind <> 'payable' AND substr(id::text, 15, 1) = '5';
--
--   -- F. Facturas cobradas sin patas vivas, o con patas vivas pero no cobradas (informativo: el trigger no
--   --    las toca hasta el próximo UPDATE; si hay filas, revisarlas con `checkLegs`). Esperado: 0 filas.
--   SELECT i.id, i.status, (SELECT count(*) FROM public.transactions t WHERE t.invoice_id = i.id AND t.deleted_at IS NULL) AS live_legs
--   FROM public.invoices i
--   WHERE (i.status = 'collected') <> EXISTS (SELECT 1 FROM public.transactions t WHERE t.invoice_id = i.id AND t.deleted_at IS NULL);
--
--   -- G. El trigger de inmutabilidad vigente (debe devolver 1 fila: BEFORE UPDATE OF invoice_id, invoice_leg).
--   SELECT tgname, pg_get_triggerdef(oid) FROM pg_trigger
--   WHERE tgrelid = 'public.transactions'::regclass AND tgname = 'transactions_invoice_immutable';
--
--   -- H. (POSTERIOR al push, informativo) Pasivos existentes que NO cumplen el id determinista. Esperado: 0
--   --    filas si Facturación no se usó. Usa `perze_uuid_v5`, que esta migración crea: no correr antes.
--   SELECT a.id, a.household_id, a.currency_code FROM public.accounts a
--   WHERE a.kind = 'payable'
--     AND a.id <> public.perze_uuid_v5('invoice-tax:' || a.household_id || ':' || a.currency_code)
--     AND NOT EXISTS (SELECT 1 FROM public.invoice_partners p WHERE p.household_id = a.household_id
--       AND a.id = public.perze_uuid_v5('invoice-partner:' || p.id || ':' || a.currency_code));
--
-- Rollback (NO va en `migrations/`; si hace falta, es una migración nueva con OK de Marco). No borra datos:
--   1. DROP TRIGGER invoices_collected_guard ON public.invoices;
--      DROP FUNCTION public.invoices_collected_guard();
--   2. DROP TRIGGER accounts_payable_id_guard ON public.accounts;
--      DROP FUNCTION public.accounts_payable_id_guard();
--   3. DROP TRIGGER transactions_invoice_immutable ON public.transactions;
--      CREATE OR REPLACE FUNCTION public.transactions_invoice_immutable() RETURNS trigger LANGUAGE plpgsql
--        SET search_path = '' AS $$
--        BEGIN
--          IF OLD.invoice_id IS NOT NULL
--            AND (NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.invoice_leg IS DISTINCT FROM OLD.invoice_leg)
--          THEN
--            RAISE EXCEPTION 'invoice_id e invoice_leg son inmutables una vez seteados' USING ERRCODE = '23514';
--          END IF;
--          RETURN NEW;
--        END;
--        $$;
--      CREATE TRIGGER transactions_invoice_immutable BEFORE UPDATE OF invoice_id, invoice_leg ON public.transactions
--        FOR EACH ROW EXECUTE FUNCTION public.transactions_invoice_immutable();
--   4. DROP FUNCTION public.perze_uuid_v5(text);
--      ⚠️ `supabase/tests/database/36_invoicing.sql` llama a `perze_uuid_v5` en sus fixtures de pasivos: tras
--      el rollback hay que volver esos dos ids a `gen_random_uuid()` o 36 deja de correr. 37 no aplica.
--   5. NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 1. UUID v5 con el namespace de PERZE
-- ---------------------------------------------------------------------------
-- IMMUTABLE: depende solo de `name`. `extensions.digest` es de pgcrypto (esquema `extensions`).
CREATE FUNCTION public.perze_uuid_v5(p_name text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT encode(
    set_byte(
      set_byte(h, 6, (get_byte(h, 6) & 15) | 80),
      8, (get_byte(h, 8) & 63) | 128
    ),
    'hex'
  )::uuid
  FROM (
    SELECT substring(
      extensions.digest(
        decode(replace('2261aad4-d061-461f-9e49-1d638451dfb1', '-', ''), 'hex') || convert_to(p_name, 'UTF8'),
        'sha1'
      ) from 1 for 16
    ) AS h
  ) AS s;
$$;

-- Los triggers (SECURITY DEFINER, dueño postgres) la siguen llamando; nadie más la necesita como RPC, y
-- exponerla a `anon` regalaría el cálculo de ids de pasivos ajenos.
REVOKE EXECUTE ON FUNCTION public.perze_uuid_v5(text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. D1 — una factura cobrada no cambia mientras tenga patas vivas
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER: el chequeo de patas vivas tiene que ver TODAS las del hogar, no solo las que la RLS de
-- quien escribe deja leer (una pata puede ser de otro miembro).
CREATE FUNCTION public.invoices_collected_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (OLD.status = 'collected' AND NEW.status <> 'collected')
    OR (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  THEN
    IF EXISTS (
      SELECT 1 FROM public.transactions t WHERE t.invoice_id = OLD.id AND t.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'La factura tiene patas de cobro vivas: deshacé el cobro (borrá las patas) antes de cambiar su estado o borrarla'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  IF OLD.status = 'collected' AND NEW.status = 'collected' THEN
    IF NEW.net_amount IS DISTINCT FROM OLD.net_amount
      OR NEW.tax_rate_bps IS DISTINCT FROM OLD.tax_rate_bps
      OR NEW.tax_amount IS DISTINCT FROM OLD.tax_amount
      OR NEW.tax_overridden IS DISTINCT FROM OLD.tax_overridden
      OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
      OR NEW.partner_amount IS DISTINCT FROM OLD.partner_amount
      OR NEW.partner_id IS DISTINCT FROM OLD.partner_id
      OR NEW.partner_share_bps IS DISTINCT FROM OLD.partner_share_bps
      OR NEW.account_id IS DISTINCT FROM OLD.account_id
      OR NEW.currency_code IS DISTINCT FROM OLD.currency_code
      OR NEW.issued_on IS DISTINCT FROM OLD.issued_on
      OR NEW.collected_at IS DISTINCT FROM OLD.collected_at
    THEN
      RAISE EXCEPTION 'Una factura cobrada no cambia montos, tasa, fechas, socio, cuenta ni moneda: deshacé el cobro primero'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invoices_collected_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER invoices_collected_guard BEFORE UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.invoices_collected_guard();

-- ---------------------------------------------------------------------------
-- 3. D2 — los pasivos de Facturación tienen id determinista (e ids v5 solo para pasivos)
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER: el `EXISTS` sobre `invoice_partners` no puede depender de qué filas ve quien inserta.
-- `UPDATE OF` dispara aunque la columna vaya en el SET con el mismo valor (PostgREST manda el patch
-- completo): por eso un UPDATE sin cambios en kind/id/currency/household se deja pasar.
CREATE FUNCTION public.accounts_payable_id_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.kind = 'payable' AND NEW.kind <> 'payable' THEN
    RAISE EXCEPTION 'Un pasivo de Facturación no deja de ser pasivo'
      USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE'
    AND NEW.kind IS NOT DISTINCT FROM OLD.kind
    AND NEW.id IS NOT DISTINCT FROM OLD.id
    AND NEW.currency_code IS NOT DISTINCT FROM OLD.currency_code
    AND NEW.household_id IS NOT DISTINCT FROM OLD.household_id
  THEN
    RETURN NEW;
  END IF;

  IF NEW.kind <> 'payable' THEN
    -- I01: el nibble de versión del uuid (carácter 15 del texto) es '5' solo en ids v5; el cliente usa v7.
    IF substr(NEW.id::text, 15, 1) = '5' THEN
      RAISE EXCEPTION 'Los ids UUID v5 están reservados a los pasivos de Facturación'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.id = public.perze_uuid_v5('invoice-tax:' || NEW.household_id::text || ':' || NEW.currency_code) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.invoice_partners p
    WHERE p.household_id = NEW.household_id
      AND NEW.id = public.perze_uuid_v5('invoice-partner:' || p.id::text || ':' || NEW.currency_code)
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Un pasivo de Facturación tiene que usar el id determinista de su hogar o de un socio del hogar'
    USING ERRCODE = '23514';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.accounts_payable_id_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER accounts_payable_id_guard
BEFORE INSERT OR UPDATE OF kind, id, currency_code, household_id ON public.accounts
FOR EACH ROW EXECUTE FUNCTION public.accounts_payable_id_guard();

-- ---------------------------------------------------------------------------
-- 4. D3 — una pata de factura no cambia de monto, cuentas, tipo, moneda, estado ni fecha
-- ---------------------------------------------------------------------------
-- No incluye `fx_*` ni `amount_base`: `change_base_currency_refx` los reescribe legítimamente y no mueven el
-- saldo de la cuenta.
CREATE OR REPLACE FUNCTION public.transactions_invoice_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.invoice_id IS NOT NULL THEN
    IF NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.invoice_leg IS DISTINCT FROM OLD.invoice_leg THEN
      RAISE EXCEPTION 'invoice_id e invoice_leg son inmutables una vez seteados'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.amount IS DISTINCT FROM OLD.amount
      OR NEW.account_id IS DISTINCT FROM OLD.account_id
      OR NEW.counter_account_id IS DISTINCT FROM OLD.counter_account_id
      OR NEW.kind IS DISTINCT FROM OLD.kind
      OR NEW.currency_code IS DISTINCT FROM OLD.currency_code
      OR NEW.counter_amount IS DISTINCT FROM OLD.counter_amount
      OR NEW.counter_currency_code IS DISTINCT FROM OLD.counter_currency_code
      OR NEW.counter_fx_rate IS DISTINCT FROM OLD.counter_fx_rate
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
    THEN
      RAISE EXCEPTION 'Una pata de factura no cambia monto, cuentas, tipo, moneda, estado ni fecha: deshacé el cobro y volvé a cobrar'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER transactions_invoice_immutable
BEFORE UPDATE OF invoice_id, invoice_leg, amount, account_id, counter_account_id, kind, currency_code, counter_amount,
  counter_currency_code, counter_fx_rate, status, occurred_at
ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.transactions_invoice_immutable();

NOTIFY pgrst, 'reload schema';
