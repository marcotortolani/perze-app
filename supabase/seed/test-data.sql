-- Datos de prueba para el proyecto DEV/TEST (#095). NUNCA contra producción:
-- se corre solo con `pnpm db:seed`, que pasa por el guard de entorno
-- (`scripts/db/guard.sh`) y reemplaza __PERZE_TEST_PASSWORD__ con la
-- variable PERZE_TEST_PASSWORD de `.env.local` (la contraseña no vive en git).
--
-- Todo es ficticio (dominio reservado `.test`) y relativo a "hoy", así sirve
-- cualquier día. Es idempotente: primero purga lo de los usuarios
-- `@perze.test` con la misma función que usa el operador para borrar un
-- usuario (`purge_household_data_step`) y después lo recrea.
--
-- Usuarios:
--   ana@perze.test   — hogar compartido "Casa Test" (dueña).
--   bruno@perze.test — mismo hogar (miembro). UYU + USD, tarjeta con resumen y
--                      cuotas, recurrentes, presupuestos con rollover, meta,
--                      deuda con interés, gastos compartidos, facturación,
--                      movimientos sin cotización.
--   caro@perze.test  — sola, multi-país: UYU, ARS, USD y USDT, con inversiones.
--   dani@perze.test  — sin hogar, para probar el onboarding.

-- ---------------------------------------------------------------------------
-- 0. Purga de una corrida anterior
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_household_id uuid;
  v_step text;
BEGIN
  -- `household_members_guard_owner` impide borrar al último owner activo, y acá
  -- se borra el hogar entero. Se apaga solo dentro de este bloque (atómico: si
  -- algo falla, el ALTER también se revierte).
  ALTER TABLE public.household_members DISABLE TRIGGER household_members_guard_owner;
  FOR v_household_id IN
    SELECT DISTINCT hm.household_id
    FROM public.household_members hm
    JOIN auth.users u ON u.id = hm.profile_id
    WHERE u.email LIKE '%@perze.test'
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
  ALTER TABLE public.household_members ENABLE TRIGGER household_members_guard_owner;

  DELETE FROM public.push_subscriptions WHERE profile_id IN (SELECT id FROM auth.users WHERE email LIKE '%@perze.test');
  DELETE FROM public.profile_notification_preferences WHERE profile_id IN (SELECT id FROM auth.users WHERE email LIKE '%@perze.test');
  UPDATE public.audit_log SET actor_id = NULL WHERE actor_id IN (SELECT id FROM auth.users WHERE email LIKE '%@perze.test');
  DELETE FROM auth.users WHERE email LIKE '%@perze.test'; -- cascada a profiles e identities
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Helpers de la sesión (pg_temp: desaparecen al terminar)
-- ---------------------------------------------------------------------------

-- Usuario de Auth con email confirmado y su identidad de email. Los tokens van
-- en '' y no en NULL: GoTrue falla al leer NULL en esas columnas.
CREATE FUNCTION pg_temp.make_user(p_id uuid, p_email text, p_name text)
RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  INSERT INTO auth.users (
    id, instance_id, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, aud, role, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) VALUES (
    p_id, '00000000-0000-0000-0000-000000000000', p_email,
    extensions.crypt('__PERZE_TEST_PASSWORD__', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_name),
    'authenticated', 'authenticated', now(), now(), '', '', '', ''
  );
  INSERT INTO auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), p_id, p_id::text, 'email',
          jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
          now(), now(), now());
END;
$f$;

-- Cotización sembrada (provider 'seed') de p_from a p_to vigente en p_day.
-- ARS y USDT se cruzan por USD, igual que la resolución cruzada de la app.
CREATE FUNCTION pg_temp.rate(p_from text, p_to text, p_day date)
RETURNS numeric LANGUAGE plpgsql AS $f$
DECLARE
  v numeric;
BEGIN
  IF p_from = p_to THEN RETURN 1; END IF;
  SELECT r.rate INTO v FROM public.fx_rates r
  WHERE r.base = p_from AND r.quote = p_to AND r.provider = 'seed' AND r.as_of <= p_day
  ORDER BY r.as_of DESC LIMIT 1;
  IF v IS NOT NULL THEN RETURN v; END IF;
  RETURN round(pg_temp.rate(p_from, 'USD', p_day) * pg_temp.rate('USD', p_to, p_day), 12);
END;
$f$;

-- Un movimiento. Moneda = la de la cuenta; la conversión a la moneda base del
-- hogar sale de las cotizaciones sembradas, salvo p_pending (needs_fx: sin
-- rate ni amount_base, nunca rate = 1 inventado).
CREATE FUNCTION pg_temp.tx(
  p_by uuid, p_kind text, p_day date, p_acc uuid, p_amount bigint,
  p_cat uuid DEFAULT NULL, p_payee uuid DEFAULT NULL, p_note text DEFAULT NULL,
  p_pending boolean DEFAULT false,
  p_counter uuid DEFAULT NULL, p_counter_amount bigint DEFAULT NULL,
  p_recurring uuid DEFAULT NULL,
  p_inst_group uuid DEFAULT NULL, p_inst_n int DEFAULT NULL, p_inst_total int DEFAULT NULL,
  p_trade uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql AS $f$
DECLARE
  v_id uuid := gen_random_uuid();
  v_hh uuid;
  v_cur text;
  v_base text;
  v_counter_cur text;
  v_rate numeric;
  v_source text;
BEGIN
  SELECT a.household_id, a.currency_code, h.base_currency INTO v_hh, v_cur, v_base
  FROM public.accounts a JOIN public.households h ON h.id = a.household_id WHERE a.id = p_acc;
  IF p_counter IS NOT NULL THEN
    SELECT currency_code INTO v_counter_cur FROM public.accounts WHERE id = p_counter;
  END IF;

  IF v_cur = v_base THEN v_rate := 1; v_source := 'identity';
  ELSIF p_pending THEN v_rate := NULL; v_source := 'pending';
  ELSE v_rate := pg_temp.rate(v_cur, v_base, p_day); v_source := 'api';
  END IF;

  INSERT INTO public.transactions (
    id, household_id, created_by, kind, occurred_at, account_id, amount, currency_code,
    fx_rate, fx_source, fx_provider, amount_base,
    counter_account_id, counter_amount, counter_currency_code,
    category_id, payee_id, note, source,
    recurring_id, recurring_occurrence_date,
    installment_group_id, installment_number, installment_total, trade_id
  ) VALUES (
    v_id, v_hh, p_by, p_kind, (p_day + time '15:00') AT TIME ZONE 'UTC', p_acc, p_amount, v_cur,
    v_rate, v_source, CASE WHEN v_source = 'api' THEN 'seed' END,
    CASE WHEN v_rate IS NULL THEN NULL ELSE round(p_amount * v_rate)::bigint END,
    p_counter,
    CASE WHEN p_counter IS NOT NULL AND v_counter_cur <> v_cur THEN p_counter_amount END,
    CASE WHEN p_counter IS NOT NULL AND v_counter_cur <> v_cur THEN v_counter_cur END,
    p_cat, p_payee, p_note, CASE WHEN p_recurring IS NULL THEN 'manual' ELSE 'recurring' END,
    p_recurring, CASE WHEN p_recurring IS NULL THEN NULL ELSE p_day END,
    p_inst_group, p_inst_n, p_inst_total, p_trade
  );
  RETURN v_id;
END;
$f$;

-- Gasto compartido 50/50 entre Ana y Bruno (lo paga p_by).
CREATE FUNCTION pg_temp.shared(p_tx uuid, p_a uuid, p_b uuid)
RETURNS void LANGUAGE plpgsql AS $f$
DECLARE
  t RECORD;
  v_half bigint;
  v_half_base bigint;
BEGIN
  SELECT amount, amount_base, fx_source INTO t FROM public.transactions WHERE id = p_tx;
  v_half := t.amount / 2;
  v_half_base := CASE WHEN t.amount_base IS NULL THEN NULL ELSE t.amount_base / 2 END;
  INSERT INTO public.transaction_shares (id, transaction_id, member_id, share_amount, share_amount_base, share_pct, split_mode, fx_source)
  VALUES (gen_random_uuid(), p_tx, p_a, t.amount - v_half, CASE WHEN v_half_base IS NULL THEN NULL ELSE t.amount_base - v_half_base END, 50, 'equal', t.fx_source),
         (gen_random_uuid(), p_tx, p_b, v_half, v_half_base, 50, 'equal', t.fx_source);
END;
$f$;

-- Monedas cripto que la app agrega a pedido (`add_currency`) y que un proyecto
-- recién creado no trae. Mismo insert que esa función; los decimales son los
-- de `src/lib/money/decimals.ts`, que es lo que usa la app para la plata.
INSERT INTO public.currencies (code, name, symbol, decimals, kind, is_active) VALUES
  ('USDT', 'Tether', 'USDT', 2, 'crypto', true),
  ('BTC', 'Bitcoin', 'BTC', 8, 'crypto', true)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Cotizaciones sembradas (globales, provider 'seed'), 190 días hasta hoy
-- ---------------------------------------------------------------------------
INSERT INTO public.fx_rates (base, quote, as_of, provider, quote_kind, rate, fetched_at)
SELECT p.base, p.quote, d::date, 'seed', 'default', p.rate_fn, now()
FROM generate_series(current_date - 190, current_date, interval '1 day') AS d
CROSS JOIN LATERAL (
  VALUES
    ('USD', 'UYU', round((39.2 + 1.6 * (1 - (current_date - d::date) / 190.0) + 0.15 * sin(extract(doy FROM d) / 4.0))::numeric, 4)),
    ('USD', 'ARS', round(1180 + 260 * (1 - (current_date - d::date) / 190.0), 2)),
    ('USDT', 'USD', round((0.9995 + 0.0008 * sin(extract(doy FROM d) / 3.0))::numeric, 6))
) AS v(base, quote, rate_fn)
CROSS JOIN LATERAL (
  VALUES (v.base, v.quote, v.rate_fn), (v.quote, v.base, round(1 / v.rate_fn, 12))
) AS p(base, quote, rate_fn)
ON CONFLICT (base, quote, as_of, provider, quote_kind) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Usuarios y perfiles
-- ---------------------------------------------------------------------------
SELECT pg_temp.make_user('5eed0000-0000-4000-8000-00000000a0a1', 'ana@perze.test', 'Ana Test');
SELECT pg_temp.make_user('5eed0000-0000-4000-8000-00000000b0b1', 'bruno@perze.test', 'Bruno Test');
SELECT pg_temp.make_user('5eed0000-0000-4000-8000-00000000c0c1', 'caro@perze.test', 'Caro Test');
SELECT pg_temp.make_user('5eed0000-0000-4000-8000-00000000d0d1', 'dani@perze.test', 'Dani Test');

-- Aprobados: el gate de acceso (`access_status`) solo deja pasar `approved`.
SELECT set_config('perze.access_admin_write', 'true', false);
UPDATE public.profiles
SET access_status = 'approved', access_reviewed_at = now(), locale = 'es', country = 'UY'
WHERE id IN (SELECT id FROM auth.users WHERE email LIKE '%@perze.test');
SELECT set_config('perze.access_admin_write', 'false', false);

-- ---------------------------------------------------------------------------
-- 4. Hogar "Casa Test" (Ana + Bruno)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_ana uuid := '5eed0000-0000-4000-8000-00000000a0a1';
  v_bruno uuid := '5eed0000-0000-4000-8000-00000000b0b1';
  v_hh uuid := '5eed0000-0000-4000-8000-0000000a0001';
  v_start date := current_date - 182;
  -- cuentas
  a_cash uuid := gen_random_uuid();
  a_itau uuid := gen_random_uuid();
  a_bcash uuid := gen_random_uuid();
  a_brou uuid := gen_random_uuid();
  a_visa uuid := gen_random_uuid();
  a_loan uuid := gen_random_uuid();
  -- categorías
  c_super uuid := gen_random_uuid();
  c_rest uuid := gen_random_uuid();
  c_transp uuid := gen_random_uuid();
  c_viv uuid := gen_random_uuid();
  c_salud uuid := gen_random_uuid();
  c_entret uuid := gen_random_uuid();
  c_hogar uuid := gen_random_uuid();
  c_int uuid := gen_random_uuid();
  c_sueldo uuid := gen_random_uuid();
  c_freel uuid := gen_random_uuid();
  -- comercios
  p_disco uuid := gen_random_uuid();
  p_tienda uuid := gen_random_uuid();
  p_pedidos uuid := gen_random_uuid();
  p_mcd uuid := gen_random_uuid();
  p_ancap uuid := gen_random_uuid();
  p_stm uuid := gen_random_uuid();
  p_ute uuid := gen_random_uuid();
  p_ose uuid := gen_random_uuid();
  p_farma uuid := gen_random_uuid();
  p_netflix uuid := gen_random_uuid();
  p_cine uuid := gen_random_uuid();
  -- recurrentes
  r_netflix uuid := gen_random_uuid();
  r_ute uuid := gen_random_uuid();
  r_gym uuid := gen_random_uuid();
  r_sueldo uuid := gen_random_uuid();
  v_inst uuid := gen_random_uuid();
  v_debt uuid := gen_random_uuid();
  v_partner uuid := gen_random_uuid();
  v_settlement uuid := gen_random_uuid();
  v_tx uuid;
  v_day date;
  v_month date;
  v_ute_day int := LEAST(GREATEST(extract(day FROM current_date - 4)::int, 1), 28);
  v_net bigint;
  v_paid uuid;
  i int;
  c RECORD;
BEGIN
  PERFORM setseed(0.095);

  INSERT INTO public.households (id, name, base_currency, base_country, period_start_day, week_start, enabled_modules, created_by)
  VALUES (v_hh, 'Casa Test', 'UYU', 'UY', 1, 1,
          ARRAY['budgets', 'goals', 'recurring', 'debts', 'family', 'invoicing'], v_ana);
  INSERT INTO public.household_members (household_id, profile_id, role, display_name, status, joined_at)
  VALUES (v_hh, v_ana, 'owner', 'Ana', 'active', now() - interval '200 days'),
         (v_hh, v_bruno, 'member', 'Bruno', 'active', now() - interval '200 days');
  UPDATE public.profiles SET default_household_id = v_hh WHERE id IN (v_ana, v_bruno);

  INSERT INTO public.categories (id, household_id, name, icon, color, kind, nature, is_system, sort_order, created_by) VALUES
    (c_super, v_hh, 'Supermercado', 'shopping-cart', 'var(--data-1)', 'expense', 'variable', true, 0, v_ana),
    (c_rest, v_hh, 'Restaurantes', 'fork-knife', 'var(--data-2)', 'expense', 'discretionary', true, 1, v_ana),
    (c_transp, v_hh, 'Transporte', 'bus', 'var(--data-3)', 'expense', 'variable', true, 2, v_ana),
    (c_viv, v_hh, 'Vivienda', 'house', 'var(--data-4)', 'expense', 'fixed', true, 3, v_ana),
    (c_salud, v_hh, 'Salud', 'heartbeat', 'var(--data-5)', 'expense', 'variable', true, 4, v_ana),
    (c_entret, v_hh, 'Entretenimiento', 'film-slate', 'var(--data-1)', 'expense', 'discretionary', true, 5, v_ana),
    (c_hogar, v_hh, 'Hogar', 'couch', 'var(--data-2)', 'expense', 'variable', true, 6, v_ana),
    (c_int, v_hh, 'Intereses', 'percent', 'var(--data-3)', 'expense', 'fixed', true, 7, v_ana),
    (c_sueldo, v_hh, 'Sueldo', 'briefcase', 'var(--data-4)', 'income', 'fixed', true, 8, v_ana),
    (c_freel, v_hh, 'Freelance', 'laptop', 'var(--data-5)', 'income', 'variable', true, 9, v_ana);

  INSERT INTO public.payees (id, household_id, name, default_category_id) VALUES
    (p_disco, v_hh, 'Disco', c_super), (p_tienda, v_hh, 'Tienda Inglesa', c_super),
    (p_pedidos, v_hh, 'Pedidos Ya', c_rest), (p_mcd, v_hh, 'McDonald''s', c_rest),
    (p_ancap, v_hh, 'ANCAP', c_transp), (p_stm, v_hh, 'STM', c_transp),
    (p_ute, v_hh, 'UTE', c_viv), (p_ose, v_hh, 'OSE', c_viv),
    (p_farma, v_hh, 'Farmashop', c_salud), (p_netflix, v_hh, 'Netflix', c_entret),
    (p_cine, v_hh, 'Cinemark', c_entret);

  INSERT INTO public.accounts (id, household_id, owner_id, name, kind, country_code, currency_code, opening_balance, opening_date, credit_limit, statement_day, due_day, interest_rate, term_months, created_by) VALUES
    (a_cash, v_hh, v_ana, 'Efectivo Ana', 'cash', 'UY', 'UYU', 1500000, v_start, NULL, NULL, NULL, NULL, NULL, v_ana),
    (a_itau, v_hh, v_ana, 'Itaú Caja de Ahorro', 'savings', 'UY', 'UYU', 12000000, v_start, NULL, NULL, NULL, NULL, NULL, v_ana),
    (a_bcash, v_hh, v_bruno, 'Efectivo Bruno', 'cash', 'UY', 'UYU', 800000, v_start, NULL, NULL, NULL, NULL, NULL, v_bruno),
    (a_brou, v_hh, v_bruno, 'BROU Dólares', 'savings', 'UY', 'USD', 250000, v_start, NULL, NULL, NULL, NULL, NULL, v_bruno),
    (a_visa, v_hh, v_ana, 'Visa Test', 'credit_card', 'UY', 'UYU', 0, v_start, 15000000, 5, 15, NULL, NULL, v_ana),
    (a_loan, v_hh, v_ana, 'Préstamo Banco Test', 'loan', 'UY', 'UYU', -6000000, current_date - 125, NULL, NULL, NULL, 18, 12, v_ana);

  -- Recurrentes: al día (Netflix, sueldo), vencido (UTE) y salteado (gimnasio).
  INSERT INTO public.recurring_rules (id, household_id, name, kind, category_id, account_id, expected_amount, currency_code, day_of_month, frequency, anchor_date, auto_post, created_by) VALUES
    (r_netflix, v_hh, 'Netflix', 'expense', c_entret, a_visa, 59000, 'UYU', 10, 'monthly',
       (date_trunc('month', v_start) + interval '9 days')::date, false, v_ana),
    (r_sueldo, v_hh, 'Sueldo Ana', 'income', c_sueldo, a_itau, 8500000, 'UYU', 1, 'monthly',
       (date_trunc('month', v_start) + interval '1 month')::date, false, v_ana),
    (r_ute, v_hh, 'UTE', 'expense', c_viv, a_itau, 320000, 'UYU', v_ute_day, 'monthly',
       (date_trunc('month', v_start) + interval '1 month' + (v_ute_day - 1) * interval '1 day')::date, false, v_ana),
    -- Salteado: el mes pasado no se cargó y se salteó (el ancla quedó en este mes).
    (r_gym, v_hh, 'Gimnasio', 'expense', c_salud, a_cash, 180000, 'UYU', 20, 'monthly',
       (date_trunc('month', current_date) + interval '19 days')::date, false, v_ana);

  -- 6 meses de movimientos, mes a mes.
  FOR i IN REVERSE 6..0 LOOP
    v_month := (date_trunc('month', current_date) - i * interval '1 month')::date;

    -- Sueldo Ana (día 1) e ingreso de Bruno en dólares (día 3).
    v_day := v_month;
    IF v_day <= current_date AND v_day >= (SELECT anchor_date FROM public.recurring_rules WHERE id = r_sueldo) THEN
      PERFORM pg_temp.tx(v_ana, 'income', v_day, a_itau, 8500000, c_sueldo, NULL, 'Sueldo', p_recurring => r_sueldo);
    END IF;
    v_day := v_month + 2;
    IF v_day <= current_date THEN
      -- Uno de los ingresos en dólares queda sin cotización (needs_fx).
      PERFORM pg_temp.tx(v_bruno, 'income', v_day, a_brou, 150000 + (i * 2500), c_freel, NULL, 'Proyecto freelance', p_pending => (i = 1));
    END IF;

    -- Netflix con la Visa (día 10): al día.
    v_day := v_month + 9;
    IF v_day <= current_date AND v_day >= (SELECT anchor_date FROM public.recurring_rules WHERE id = r_netflix) THEN
      PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_visa, 59000, c_entret, p_netflix, NULL, p_recurring => r_netflix);
    END IF;

    -- UTE: cargada todos los meses menos el actual (queda vencida).
    v_day := v_month + (v_ute_day - 1);
    IF i > 0 AND v_day >= (SELECT anchor_date FROM public.recurring_rules WHERE id = r_ute) THEN
      PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_itau, 300000 + (random() * 60000)::bigint, c_viv, p_ute, NULL, p_recurring => r_ute);
    END IF;
    -- OSE, compartida.
    v_day := v_month + 14;
    IF v_day <= current_date THEN
      v_tx := pg_temp.tx(v_ana, 'expense', v_day, a_itau, 140000 + (random() * 30000)::bigint, c_viv, p_ose, NULL);
      PERFORM pg_temp.shared(v_tx, v_ana, v_bruno);
    END IF;

    -- Gimnasio: pagado en los meses anteriores al salteado.
    v_day := v_month + 19;
    IF i >= 2 AND v_day <= current_date THEN
      PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_cash, 180000, c_salud, NULL, NULL, p_recurring => r_gym);
    END IF;

    -- Supermercado semanal con la Visa; uno de cada dos lo paga Bruno en efectivo y se comparte.
    FOR v_day IN SELECT d::date FROM generate_series(v_month + 1, v_month + 27, interval '7 days') d LOOP
      IF v_day <= current_date THEN
        PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_visa, 250000 + (random() * 250000)::bigint, c_super,
                           CASE WHEN random() < 0.5 THEN p_disco ELSE p_tienda END, NULL);
        IF extract(day FROM v_day)::int % 2 = 0 THEN
          v_tx := pg_temp.tx(v_bruno, 'expense', v_day + 1, a_bcash, 60000 + (random() * 60000)::bigint, c_super, p_disco, 'Feria');
          PERFORM pg_temp.shared(v_tx, v_ana, v_bruno);
        END IF;
      END IF;
    END LOOP;

    -- Restaurantes, transporte, salud, salidas.
    FOR v_day IN SELECT d::date FROM generate_series(v_month + 4, v_month + 26, interval '5 days') d LOOP
      IF v_day <= current_date THEN
        PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_visa, 80000 + (random() * 120000)::bigint, c_rest,
                           CASE WHEN random() < 0.6 THEN p_pedidos ELSE p_mcd END, NULL);
        PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_cash, 4600 + (random() * 3000)::bigint, c_transp, p_stm, NULL);
      END IF;
    END LOOP;
    v_day := v_month + 11;
    IF v_day <= current_date THEN
      PERFORM pg_temp.tx(v_bruno, 'expense', v_day, a_bcash, 250000 + (random() * 100000)::bigint, c_transp, p_ancap, 'Nafta');
      PERFORM pg_temp.tx(v_ana, 'expense', v_day + 6, a_visa, 90000 + (random() * 80000)::bigint, c_salud, p_farma, NULL);
      v_tx := pg_temp.tx(v_bruno, 'expense', v_day + 9, a_bcash, 120000, c_entret, p_cine, 'Cine');
      PERFORM pg_temp.shared(v_tx, v_ana, v_bruno);
    END IF;

    -- Bruno pasa dólares a pesos una vez por mes (transferencia con conversión).
    v_day := v_month + 5;
    IF v_day <= current_date THEN
      PERFORM pg_temp.tx(v_bruno, 'transfer', v_day, a_brou, 30000, NULL, NULL, 'Cambio',
                         p_counter => a_bcash,
                         p_counter_amount => round(30000 * pg_temp.rate('USD', 'UYU', v_day))::bigint);
    END IF;
  END LOOP;

  -- Un gasto compartido en dólares sin cotización: el saldo entre los dos lo declara excluido.
  v_tx := pg_temp.tx(v_bruno, 'expense', current_date - 2, a_brou, 4500, c_rest, NULL, 'Cena en dólares', p_pending => true);
  PERFORM pg_temp.shared(v_tx, v_ana, v_bruno);

  -- Compra en 6 cuotas con la Visa, empezada hace 3 meses (cuotas 1 a 4 ya cargadas).
  FOR i IN 1..4 LOOP
    v_day := (current_date - (4 - i) * interval '1 month' - interval '10 days')::date;
    PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_visa, 800000, c_hogar, NULL, 'Heladera',
                       p_inst_group => v_inst, p_inst_n => i, p_inst_total => 6);
  END LOOP;

  -- Resúmenes de la Visa: los ciclos cerrados se pagan desde Itaú; el último
  -- queda cerrado e impago (vence en los próximos días) y el cron abre el actual.
  FOR c IN
    SELECT DISTINCT cy.* FROM generate_series(1, 7) m
    CROSS JOIN LATERAL public.card_statement_cycle(5, 15, (current_date - m * interval '1 month')::date) cy
    WHERE cy.closing_date < current_date AND cy.closing_date >= v_start
    ORDER BY cy.period_start
  LOOP
    v_net := COALESCE((SELECT sum(t.amount) FROM public.transactions t
                       WHERE t.account_id = a_visa AND t.kind = 'expense'
                         AND t.occurred_at >= c.period_start AND t.occurred_at < c.closing_date + 1), 0);
    IF c.due_date < current_date THEN
      v_paid := pg_temp.tx(v_ana, 'transfer', c.due_date, a_itau, v_net, NULL, NULL, 'Pago Visa', p_counter => a_visa);
      INSERT INTO public.card_statements (id, account_id, period_start, period_end, closing_date, due_date, statement_balance, currency_code, paid_amount, status, projection_status, settlement_transaction_id)
      VALUES (gen_random_uuid(), a_visa, c.period_start, c.period_end, c.closing_date, c.due_date, v_net, 'UYU', v_net, 'paid', 'confirmed', v_paid);
    ELSE
      INSERT INTO public.card_statements (id, account_id, period_start, period_end, closing_date, due_date, statement_balance, currency_code, paid_amount, status, projection_status)
      VALUES (gen_random_uuid(), a_visa, c.period_start, c.period_end, c.closing_date, c.due_date, v_net, 'UYU', 0, 'closed', 'confirmed');
    END IF;
  END LOOP;

  -- Deuda con interés: préstamo de $U 60.000 al 18 %, 4 cuotas pagas.
  -- Cada pago es una transferencia a la cuenta del préstamo y el interés va
  -- como gasto en "Intereses" (decisión de Marco, 2026-12-02).
  INSERT INTO public.debts (id, household_id, account_id, kind, name, principal, currency_code, interest_rate, term_months, start_date, counterpart, direction, amortization_system, created_by)
  VALUES (v_debt, v_hh, a_loan, 'loan', 'Préstamo Banco Test', 6000000, 'UYU', 18, 12, current_date - 125, 'Banco Test', 'owe', 'french', v_ana);
  FOR i IN 1..4 LOOP
    v_day := (current_date - 125 + i * interval '1 month')::date;
    PERFORM pg_temp.tx(v_ana, 'transfer', v_day, a_itau, 500000, NULL, NULL, 'Cuota préstamo', p_counter => a_loan);
    PERFORM pg_temp.tx(v_ana, 'expense', v_day, a_itau, 90000 - i * 7000, c_int, NULL, 'Interés préstamo');
  END LOOP;

  -- Presupuestos con rollover.
  INSERT INTO public.budgets (id, household_id, category_id, name, amount_limit, currency_code, rollover_surplus, rollover_deficit, rollover_since, created_by) VALUES
    (gen_random_uuid(), v_hh, c_super, 'Supermercado', 1500000, 'UYU', true, false, (date_trunc('month', current_date) - interval '3 months')::date, v_ana),
    (gen_random_uuid(), v_hh, c_rest, 'Restaurantes', 700000, 'UYU', true, true, (date_trunc('month', current_date) - interval '2 months')::date, v_ana),
    (gen_random_uuid(), v_hh, c_entret, 'Salidas', 300000, 'UYU', false, false, NULL, v_ana);

  -- Meta en dólares.
  INSERT INTO public.goals (id, household_id, name, icon, target_amount, currency_code, target_date, account_id, created_by)
  VALUES (gen_random_uuid(), v_hh, 'Viaje', 'airplane', 300000, 'USD', (current_date + interval '8 months')::date, a_brou, v_ana);

  -- Saldar lo compartido de hace más de 60 días: Bruno le pagó a Ana.
  SELECT COALESCE(sum(CASE WHEN t.created_by = v_ana AND s.member_id = v_bruno THEN s.share_amount_base
                           WHEN t.created_by = v_bruno AND s.member_id = v_ana THEN -s.share_amount_base END), 0)
    INTO v_net
  FROM public.transaction_shares s JOIN public.transactions t ON t.id = s.transaction_id
  WHERE t.household_id = v_hh AND t.occurred_at < current_date - 60 AND s.share_amount_base IS NOT NULL;
  IF v_net <> 0 THEN
    INSERT INTO public.settlements (id, household_id, from_member, to_member, amount, currency_code, fx_rate, fx_source, amount_base, method, status, settled_at, created_by)
    VALUES (v_settlement, v_hh,
            CASE WHEN v_net > 0 THEN v_bruno ELSE v_ana END, CASE WHEN v_net > 0 THEN v_ana ELSE v_bruno END,
            abs(v_net), 'UYU', 1, 'identity', abs(v_net), 'transfer', 'done', now() - interval '60 days', v_bruno);
    UPDATE public.transaction_shares s SET settled_at = now() - interval '60 days', settlement_id = v_settlement
    FROM public.transactions t
    WHERE t.id = s.transaction_id AND t.household_id = v_hh AND t.occurred_at < current_date - 60 AND s.share_amount_base IS NOT NULL;
  END IF;

  -- Facturación: una socia al 30 %, una factura emitida sin cobrar y un borrador.
  INSERT INTO public.invoice_partners (id, household_id, name, default_share_bps, created_by)
  VALUES (v_partner, v_hh, 'Socia Test', 3000, v_ana);
  INSERT INTO public.invoices (id, household_id, status, number, issued_on, account_id, currency_code, net_amount, tax_rate_bps, tax_amount, total_amount, partner_id, partner_share_bps, partner_amount, note, created_by) VALUES
    (gen_random_uuid(), v_hh, 'issued', 'A-0001', current_date - 12, a_itau, 'UYU', 4000000, 2200, 880000, 4880000, v_partner, 3000, 1200000, 'Diseño de sitio', v_ana),
    (gen_random_uuid(), v_hh, 'draft', NULL, NULL, a_itau, 'UYU', 1500000, 2200, 330000, 1830000, NULL, NULL, NULL, 'Mantenimiento mensual', v_ana);
END;
$$;

-- El cron abre el ciclo actual de la Visa y recalcula su saldo.
SELECT public.open_card_statements();

-- ---------------------------------------------------------------------------
-- 5. Hogar de Caro (sola, multi-país, con inversiones)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_caro uuid := '5eed0000-0000-4000-8000-00000000c0c1';
  v_hh uuid := '5eed0000-0000-4000-8000-0000000c0001';
  v_start date := current_date - 182;
  a_sant uuid := gen_random_uuid();
  a_mp uuid := gen_random_uuid();
  a_wise uuid := gen_random_uuid();
  a_bin uuid := gen_random_uuid();
  a_broker uuid := gen_random_uuid();
  c_super uuid := gen_random_uuid();
  c_rest uuid := gen_random_uuid();
  c_viajes uuid := gen_random_uuid();
  c_viv uuid := gen_random_uuid();
  c_trabajo uuid := gen_random_uuid();
  v_port uuid := gen_random_uuid();
  i_aapl uuid := gen_random_uuid();
  i_btc uuid := gen_random_uuid();
  v_trade uuid;
  v_day date;
  v_month date;
  v_qty numeric;
  v_price numeric;
  v_net bigint;
  i int;
BEGIN
  PERFORM setseed(0.0951);

  INSERT INTO public.households (id, name, base_currency, base_country, period_start_day, week_start, enabled_modules, created_by)
  VALUES (v_hh, 'Caro', 'UYU', 'UY', 1, 1, ARRAY['investments', 'budgets'], v_caro);
  INSERT INTO public.household_members (household_id, profile_id, role, display_name, status, joined_at)
  VALUES (v_hh, v_caro, 'owner', 'Caro', 'active', now() - interval '200 days');
  UPDATE public.profiles SET default_household_id = v_hh WHERE id = v_caro;

  INSERT INTO public.categories (id, household_id, name, icon, color, kind, nature, is_system, sort_order, created_by) VALUES
    (c_super, v_hh, 'Supermercado', 'shopping-cart', 'var(--data-1)', 'expense', 'variable', true, 0, v_caro),
    (c_rest, v_hh, 'Restaurantes', 'fork-knife', 'var(--data-2)', 'expense', 'discretionary', true, 1, v_caro),
    (c_viajes, v_hh, 'Viajes', 'airplane', 'var(--data-3)', 'expense', 'discretionary', true, 2, v_caro),
    (c_viv, v_hh, 'Vivienda', 'house', 'var(--data-4)', 'expense', 'fixed', true, 3, v_caro),
    (c_trabajo, v_hh, 'Trabajo', 'laptop', 'var(--data-5)', 'income', 'variable', true, 4, v_caro);

  INSERT INTO public.accounts (id, household_id, owner_id, name, kind, country_code, currency_code, opening_balance, opening_date, created_by) VALUES
    (a_sant, v_hh, v_caro, 'Santander Pesos', 'savings', 'UY', 'UYU', 6000000, v_start, v_caro),
    (a_mp, v_hh, v_caro, 'Mercado Pago', 'wallet', 'AR', 'ARS', 45000000, v_start, v_caro),
    (a_wise, v_hh, v_caro, 'Wise USD', 'checking', 'US', 'USD', 400000, v_start, v_caro),
    (a_bin, v_hh, v_caro, 'Binance USDT', 'wallet', 'US', 'USDT', 150000, v_start, v_caro),
    (a_broker, v_hh, v_caro, 'Broker Test', 'broker', 'US', 'USD', 500000, v_start, v_caro);

  FOR i IN REVERSE 6..0 LOOP
    v_month := (date_trunc('month', current_date) - i * interval '1 month')::date;
    -- Cobra en dólares (Wise) y pasa una parte a pesos.
    v_day := v_month + 4;
    IF v_day <= current_date THEN
      PERFORM pg_temp.tx(v_caro, 'income', v_day, a_wise, 280000 + i * 4000, c_trabajo, NULL, 'Cliente exterior', p_pending => (i = 2));
      PERFORM pg_temp.tx(v_caro, 'transfer', v_day + 1, a_wise, 100000, NULL, NULL, 'A pesos',
                         p_counter => a_sant, p_counter_amount => round(100000 * pg_temp.rate('USD', 'UYU', v_day + 1))::bigint);
      -- Pesos argentinos para los gastos en Buenos Aires: la billetera nunca queda en negativo.
      PERFORM pg_temp.tx(v_caro, 'transfer', v_day + 1, a_wise, 12000, NULL, NULL, 'A Mercado Pago',
                         p_counter => a_mp, p_counter_amount => round(12000 * pg_temp.rate('USD', 'ARS', v_day + 1))::bigint);
      PERFORM pg_temp.tx(v_caro, 'transfer', v_day + 2, a_wise, 30000, NULL, NULL, 'A USDT',
                         p_counter => a_bin, p_counter_amount => round(30000 * pg_temp.rate('USD', 'USDT', v_day + 2))::bigint);
    END IF;
    v_day := v_month + 7;
    IF v_day <= current_date THEN
      PERFORM pg_temp.tx(v_caro, 'expense', v_day, a_sant, 2200000, c_viv, NULL, 'Alquiler');
    END IF;
    FOR v_day IN SELECT d::date FROM generate_series(v_month + 2, v_month + 26, interval '6 days') d LOOP
      IF v_day <= current_date THEN
        PERFORM pg_temp.tx(v_caro, 'expense', v_day, a_sant, 180000 + (random() * 150000)::bigint, c_super, NULL, NULL);
        -- Gastos en Buenos Aires con Mercado Pago (ARS).
        PERFORM pg_temp.tx(v_caro, 'expense', v_day + 1, a_mp, 1500000 + (random() * 2500000)::bigint, c_rest, NULL, 'Buenos Aires');
      END IF;
    END LOOP;
    v_day := v_month + 18;
    IF v_day <= current_date THEN
      PERFORM pg_temp.tx(v_caro, 'expense', v_day, a_bin, 2500 + (random() * 4000)::bigint, c_viajes, NULL, 'Pago en USDT');
    END IF;
  END LOOP;

  -- Inversiones: una acción y cripto, con compras mensuales desde el broker.
  INSERT INTO public.portfolios (id, household_id, name, base_currency, broker_account_id, visibility, created_by)
  VALUES (v_port, v_hh, 'Cartera Test', 'USD', a_broker, 'household', v_caro);
  INSERT INTO public.instruments (id, household_id, symbol, name, asset_class_id, currency_code, country_code, is_manual) VALUES
    (i_aapl, v_hh, 'AAPL', 'Apple Inc. (ejemplo)', '00000000-0000-0000-0000-00000000ac01', 'USD', 'US', true),
    (i_btc, v_hh, 'BTC', 'Bitcoin (ejemplo)', '00000000-0000-0000-0000-00000000ac04', 'USD', NULL, true);

  FOR i IN 1..5 LOOP
    v_day := (current_date - (6 - i) * interval '1 month' + interval '3 days')::date;
    -- AAPL
    v_price := 210 + i * 4.5;
    v_qty := 2;
    v_net := round(v_qty * v_price * 100)::bigint;
    v_trade := gen_random_uuid();
    INSERT INTO public.trades (id, portfolio_id, instrument_id, created_by, kind, executed_at, quantity, price, currency_code, gross_amount, net_amount, settlement_account_id, fx_rate, fx_source, amount_base)
    VALUES (v_trade, v_port, i_aapl, v_caro, 'buy', (v_day + time '12:00') AT TIME ZONE 'UTC', v_qty, v_price, 'USD', v_net, v_net, a_broker,
            pg_temp.rate('USD', 'UYU', v_day), 'api', round(v_net * pg_temp.rate('USD', 'UYU', v_day))::bigint);
    PERFORM pg_temp.tx(v_caro, 'investing', v_day, a_broker, -v_net, NULL, NULL, 'Compra AAPL', p_trade => v_trade);
    -- BTC
    v_price := 92000 + i * 1500;
    v_qty := 0.0008;
    v_net := round(v_qty * v_price * 100)::bigint;
    v_trade := gen_random_uuid();
    INSERT INTO public.trades (id, portfolio_id, instrument_id, created_by, kind, executed_at, quantity, price, currency_code, gross_amount, net_amount, settlement_account_id, fx_rate, fx_source, amount_base)
    VALUES (v_trade, v_port, i_btc, v_caro, 'buy', (v_day + time '12:00') AT TIME ZONE 'UTC', v_qty, v_price, 'USD', v_net, v_net, a_broker,
            pg_temp.rate('USD', 'UYU', v_day), 'api', round(v_net * pg_temp.rate('USD', 'UYU', v_day))::bigint);
    PERFORM pg_temp.tx(v_caro, 'investing', v_day, a_broker, -v_net, NULL, NULL, 'Compra BTC', p_trade => v_trade);
  END LOOP;

  INSERT INTO public.price_snapshots (instrument_id, as_of, provider, close, currency_code) VALUES
    (i_aapl, current_date, 'manual', 241.30, 'USD'),
    (i_btc, current_date, 'manual', 99850, 'USD')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.budgets (id, household_id, category_id, name, amount_limit, currency_code, created_by)
  VALUES (gen_random_uuid(), v_hh, c_rest, 'Salidas', 1200000, 'UYU', v_caro);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Resumen de lo cargado (lo imprime `pnpm db:seed`)
-- ---------------------------------------------------------------------------
SELECT u.email,
       (SELECT count(*) FROM public.household_members hm WHERE hm.profile_id = u.id) AS hogares,
       (SELECT count(*) FROM public.transactions t JOIN public.household_members hm ON hm.household_id = t.household_id
         WHERE hm.profile_id = u.id) AS movimientos,
       (SELECT count(*) FROM public.transactions t JOIN public.household_members hm ON hm.household_id = t.household_id
         WHERE hm.profile_id = u.id AND t.fx_source = 'pending') AS sin_cotizacion
FROM auth.users u WHERE u.email LIKE '%@perze.test' ORDER BY u.email;
