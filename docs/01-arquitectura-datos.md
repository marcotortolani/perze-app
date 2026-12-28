# 01 — Arquitectura, stack y modelo de datos

---

## 1. Stack

### Confirmado por vos

| Capa | Elección | Notas para Next.js 16 |
|---|---|---|
| Framework | **Next.js 16** (App Router) | Turbopack por defecto; `middleware.ts` → **`proxy.ts`**; `params`/`searchParams`/`cookies()`/`headers()` son **async**; `next lint` fue removido; `revalidateTag(tag, profile)` ahora pide perfil de `cacheLife`; `updateTag()` para read-your-writes en Server Actions |
| Lenguaje | **TypeScript strict** | `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` |
| Estilos | **Tailwind CSS v4** | Config en CSS (`@theme`), tokens como CSS vars |
| Animación | **Motion** (`motion` — ex framer-motion) | + **React 19.2 View Transitions** para transiciones de ruta |
| Backend | **Supabase** | Postgres + Auth + Storage + Realtime + Edge Functions + pg_cron |
| UI base | **shadcn/ui** customizado | Con registry propio para tus componentes derivados |
| Distribución | **PWA** | Serwist |

### Recomendaciones adicionales

**Estado y datos**

- **TanStack Query v5** — server state, cache, mutaciones optimistas, reintentos. Es el corazón del comportamiento offline.
- **Zustand** — estado de UI efímero (scope activo, borrador de la transacción en curso, estado del keypad). Nada de Context para esto.
- **Dexie.js** (IndexedDB) — cola de mutaciones offline + cache local de las últimas N transacciones para arranque instantáneo.
  - Alternativa más ambiciosa si querés sync local-first de verdad: **PowerSync** o **ElectricSQL** (ambos con integración Supabase). Más potente, más complejidad. Sugerencia: arrancá con Dexie + TanStack Query; migrás si te duele.

**Dinero y fechas**

- **Dinero.js v2** o implementación propia con `bigint`. Nunca `number` para montos.
- **date-fns v4** (soporte de timezone) + **`@internationalized/date`** para los pickers.
- `Intl.NumberFormat` para formateo, siempre con la locale del usuario.

**Formularios y validación**

- **Zod v4** como fuente de verdad de los tipos (schema → tipo TS → validación cliente y servidor).
- **react-hook-form** solo donde haya formularios reales (ajustes, cuentas, instrumentos). La captura rápida no es un formulario, es una máquina de estados.
- **next-safe-action** para Server Actions tipadas con validación y manejo de errores uniforme.

**Interacción**

- **@use-gesture/react** — drag, swipe, scrub, pinch. Es lo que hace posible el input sin teclado.
- **Vaul** — bottom sheets con drag-to-dismiss (ya viene en shadcn como `Drawer`).
- **cmdk** — command palette (⌘K en desktop, búsqueda global en mobile).
- **Sonner** — toasts con acción de deshacer.
- **Lucide** — iconos. **Rive** o **Lottie** para las 3–4 micro-animaciones celebratorias (Rive pesa menos y es interactivo).
- **virtua** o **@tanstack/react-virtual** — listas largas de transacciones.

**Gráficos**

- **shadcn charts (Recharts)** para barras, líneas, áreas, donuts.
- **@visx/\*** o **nivo** para Sankey, treemap y calendar heatmap.
- Ver `02-design-system.md` para la paleta y reglas de color de datos.

**Infra y calidad**

- **Serwist** — service worker, precaching, runtime caching, offline fallback.
- **Vercel** para hosting + **Vercel Cron** o **Supabase pg_cron + Edge Functions** para snapshots diarios de FX y precios.
- **Biome** en vez de ESLint + Prettier (Next 16 sacó `next lint`; Biome es un solo binario y es rápido).
- **T3 Env** (`@t3-oss/env-nextjs`) — variables de entorno tipadas y validadas en build.
- **Vitest** (unit: motor de FX, cálculo de saldos, XIRR) + **Playwright** (e2e: flujo de captura, offline).
- **Sentry** o **PostHog self-hosted** — opt-in, apagado por defecto.
- **Supabase CLI** — migraciones versionadas en el repo, tipos generados (`supabase gen types typescript`).

**Auth (fácil, rápida, segura)**

- Supabase Auth con: **magic link** (sin password), **OAuth Google/Apple**, y **passkeys/WebAuthn** para reingreso instantáneo.
- **Bloqueo local de la app** con biometría del dispositivo (WebAuthn) o PIN de 4–6 dígitos usando el mismo keypad de la app. Sesión de Supabase larga + gate local.
- **Modo privacidad**: blur de todos los montos con un tap, para abrir la app en público.

---

## 2. Modelo de datos (Postgres / Supabase)

Convenciones:

- `id uuid` generado en el **cliente** (UUID v7) para idempotencia offline. **Excepción acotada:** las cuentas `payable` de Facturación (§ 2.10) usan UUID v5, para que dos dispositivos offline creen la misma fila (ver `CLAUDE.md`).
- **Montos**: `bigint` en unidades mínimas, sin excepción. **Cantidades y precios** de instrumentos: `numeric(38,12)`. **Rates**: `numeric(24,12)`. Un importe nunca es `numeric`; una cantidad nunca es `bigint`.
- **Códigos de moneda**: `text` en todas las tablas (nunca `char(3)` — no entra `USDT` y `char` padea con espacios). FK contra `currencies(code)`.
- **Entidades raíz** (las que cuelgan directo del household: `accounts`, `categories`, `tags`, `payees`, `transactions`, `budgets`, `goals`, `recurring_rules`, `debts`, `portfolios`, `settlements`, `visibility_grants`, `fx_overrides`, `rules`, `insights`, `import_batches`, `invoices`, `invoice_partners`): llevan `household_id`, `created_by`, `created_at`, `updated_at`, `deleted_at`. `archived_at` es distinto de `deleted_at`: archivar es del usuario, borrar es soft delete.
  **`instruments` NO es raíz**: es catálogo global con clonado, Patrón C de § 3. La clasificación completa de las 14 tablas que no entran en ninguna de las dos listas está en § 3, *Clasificación de tablas*.
- **Entidades hijas** (`account_balance_snapshots`, `transaction_tags`, `transaction_splits`, `transaction_shares`, `budget_lines`, `debt_schedule`, `trades`, `price_snapshots`, `target_allocations`, `portfolio_snapshots`): **no** llevan `household_id`. Heredan el acceso vía la clave foránea al padre, con el patrón de RLS de § 3.
- RLS en **todas** las tablas, sin excepción. Las políticas van en la misma migración que la tabla.

### 2.1 Identidad y household

```sql
profiles (
  id uuid PK REFERENCES auth.users,
  display_name text, avatar_url text,
  locale text default 'es', timezone text,
  default_household_id uuid,
  settings jsonb default '{}'   -- tema, acento, intensidad de animación, modo privacidad
)

households (
  id uuid PK, name text,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  deleted_at timestamptz NULL,
  base_currency text NOT NULL,      -- moneda de reporte
  base_country char(2),
  period_start_day smallint default 1, -- día de cierre del mes (no todos cierran el 1)
  week_start smallint default 1,
  enabled_modules text[] default '{}',
  -- la lista canónica es SIETE y vive acá, no en un comentario:
  CONSTRAINT enabled_modules_valid CHECK (
    enabled_modules <@ ARRAY['budgets','goals','recurring','debts','investments','family','invoicing']::text[]
  ),
  settings jsonb default '{}',
  created_by uuid
)

household_members (
  household_id uuid, profile_id uuid,
  role text CHECK (role IN ('owner','admin','member','viewer')),
  display_name text, color text,
  -- J10 muestra "miembro que se va" y J3 muestra la invitación pendiente:
  -- las dos necesitan un estado, no solo la ausencia de la fila
  status text CHECK (status IN ('active','invited','former')) default 'active',
  joined_at timestamptz, left_at timestamptz NULL,
  updated_at timestamptz default now(),
  PRIMARY KEY (household_id, profile_id)
)

household_invites (
  id uuid PK, household_id uuid, code text UNIQUE,
  email text, role text,
  created_at timestamptz default now(),
  expires_at timestamptz,
  revoked_at timestamptz NULL,     -- cancelar una invitación, distinto de esperar a que venza
  accepted_by uuid
)
```

> El household existe **siempre**, incluso para un usuario solo. Así el módulo "familiar" se enciende sin migrar nada.

### 2.2 Referencias

```sql
currencies (
  code text PK,             -- 'USD','ARS','UYU','BTC','USDT'
  name text, symbol text,
  decimals smallint default 2,
  kind text CHECK (kind IN ('fiat','crypto')),
  is_active boolean
)

countries (code char(2) PK, name text, default_currency text, flag_emoji text)

institutions (            -- bancos, billeteras, brokers. Globales o del household.
  id uuid PK, household_id uuid NULL,   -- NULL = catálogo global sembrado
  name text, country_code char(2), kind text, logo_url text, color text
)
```

### 2.3 Cuentas

```sql
accounts (
  id uuid PK, household_id uuid, owner_id uuid,
  name text, kind text CHECK (kind IN (
    'cash','checking','savings','credit_card','wallet','broker','loan','receivable','payable','other')),
  -- 'payable': pasivo de Facturación (impuesto a pagar, parte del socio). Ver § 2.10.
  institution_id uuid NULL,
  country_code char(2), currency_code text,

  opening_balance bigint default 0, opening_date date,
  current_balance bigint default 0,       -- mantenido por trigger

  -- tarjetas de crédito
  credit_limit bigint NULL, statement_day smallint NULL, due_day smallint NULL,

  -- préstamos
  interest_rate numeric(8,4) NULL, term_months int NULL,

  include_in_net_worth boolean default true,
  -- 'private'   = solo owner_id
  -- 'household'  = todos los miembros
  -- 'custom'     = mirá visibility_grants (§ 2.4b). Camino lento, caso raro.
  visibility text CHECK (visibility IN ('private','household','custom')) default 'household',
  color text, icon text, sort_order int, archived_at timestamptz
)

account_balance_snapshots (
  account_id uuid, as_of date, balance bigint,
  PRIMARY KEY (account_id, as_of)
)
```

### 2.4 Clasificación

```sql
categories (
  id uuid PK, household_id uuid, parent_id uuid NULL,
  name text, icon text, color text,
  kind text CHECK (kind IN ('expense','income')),
  nature text CHECK (nature IN ('fixed','variable','discretionary')) default 'variable',
  is_system boolean default false, sort_order int, archived_at timestamptz,
  -- J4 muestra visibilidad por categoría, no solo por cuenta
  visibility text CHECK (visibility IN ('private','household','custom')) default 'household',
  owner_id uuid NULL          -- requerido cuando visibility = 'private'
)

tags (id uuid PK, household_id uuid, name text, color text)

payees (
  id uuid PK, household_id uuid, name text,
  default_category_id uuid, default_account_id uuid,
  logo_url text, aliases text[]
)
```

### 2.4b Visibilidad por miembro

`visibility` resuelve el caso frecuente con una comparación de columna. `visibility_grants` guarda **solo las excepciones**: las filas marcadas `'custom'`.

```sql
visibility_grants (
  id uuid PK,
  household_id uuid NOT NULL,
  subject_type text NOT NULL CHECK (subject_type IN ('account','category')),
  subject_id uuid NOT NULL,
  member_id uuid NOT NULL,              -- profile_id del miembro que SÍ ve
  granted_by uuid NOT NULL,
  granted_at timestamptz default now(),
  revoked_at timestamptz NULL,          -- J9 audita altas y bajas
  UNIQUE (subject_type, subject_id, member_id)
)

CREATE INDEX ON visibility_grants (member_id, subject_type, subject_id)
  WHERE revoked_at IS NULL;
CREATE INDEX ON visibility_grants (household_id, subject_type, subject_id);
```

**El `WITH CHECK` de escritura tiene que validar que el `subject_id` pertenece a ese household.** `subject_id` es un uuid suelto sin FK —apunta a `accounts` o a `categories` según `subject_type`—, así que sin esa validación un miembro podría otorgarse visibilidad sobre una fila de otro household escribiendo su uuid a mano. Es un problema de política, no de columnas:

```sql
CREATE POLICY grants_write ON visibility_grants FOR ALL
USING (public.can_write(household_id))
WITH CHECK (
  public.can_write(household_id)
  AND CASE subject_type
    WHEN 'account'  THEN EXISTS (SELECT 1 FROM public.accounts a
                                 WHERE a.id = subject_id AND a.household_id = visibility_grants.household_id)
    WHEN 'category' THEN EXISTS (SELECT 1 FROM public.categories c
                                 WHERE c.id = subject_id AND c.household_id = visibility_grants.household_id)
  END
);
```

**Por qué una tabla y no `shared_with uuid[]`.** J9 audita los cambios de visibilidad y necesita quién y cuándo, que un array no puede llevar. Y van a aparecer más tipos compartibles —metas, presupuestos—: con arrays es una columna nueva por tabla, con `subject_type` son filas.

**Por qué no la tabla sola.** El caso común es "todo compartido" o "todo privado". Resolverlo con un join en cada política es pagar el precio del caso raro en el caso frecuente. Con el tercer valor, el 95% de las filas se resuelve sin tocar `visibility_grants`.

**El helper que lo hace barato** — mismo patrón que `current_households()`:

```sql
CREATE OR REPLACE FUNCTION public.can_see(p_type text, p_id uuid, p_visibility text, p_owner uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE p_visibility
    WHEN 'household' THEN true
    WHEN 'private'   THEN p_owner = (SELECT auth.uid())
    WHEN 'custom'    THEN p_owner = (SELECT auth.uid()) OR EXISTS (
      SELECT 1 FROM public.visibility_grants g
      WHERE g.subject_type = p_type AND g.subject_id = p_id
        AND g.member_id = (SELECT auth.uid())
        AND g.revoked_at IS NULL
    )
    ELSE false
  END;
$$;
```

**Modo espejo (J4).** Leer como otro miembro **no se implementa en RLS**: una función que devuelva filas ajenas rompe el aislamiento. Se implementa como una consulta del lado servidor que aplica `can_see` con el `member_id` del otro en vez de `auth.uid()`, y **solo devuelve lo que ese miembro ya podría ver por sí mismo** — nunca amplía el acceso de quien mira.

### 2.5 Transacciones — el corazón

```sql
transactions (
  id uuid PK,                               -- generado en el cliente (UUIDv7)
  household_id uuid, created_by uuid,

  kind text CHECK (kind IN ('expense','income','transfer','adjustment')),
  occurred_at timestamptz NOT NULL,

  account_id uuid NOT NULL,
  counter_account_id uuid NULL,             -- solo transfer

  -- SON DOS CONVERSIONES, NO UNA. Ésta es la capa que mueve el saldo.
  -- `amount` y `currency_code` están SIEMPRE en la moneda de la cuenta: por eso
  -- `current_balance` nunca necesita FX y un movimiento sin cotización no lo afecta.
  amount bigint NOT NULL,                   -- unidades mínimas, en moneda de la cuenta
  -- Signo: para expense/income/transfer, `amount` es SIEMPRE POSITIVO y el signo lo
  -- da `kind`. Para `adjustment` puede ser negativo (la conciliación baja el saldo).
  -- CHECK (kind = 'adjustment' OR amount > 0)
  currency_code text NOT NULL,              -- = accounts.currency_code, siempre

  -- Lo que el usuario gastó de verdad, cuando difiere de la moneda de la cuenta.
  -- Caso típico: pagás USD con una tarjeta en pesos. Lo que sale de la cuenta son
  -- pesos al cambio del banco (`amount`), y esto guarda el dato original.
  original_amount bigint NULL,
  original_currency text NULL,
  original_rate numeric(24,12) NULL,        -- original_currency → currency_code
  CONSTRAINT original_triple CHECK (
    (original_amount IS NULL) = (original_currency IS NULL)
    AND (original_amount IS NULL) = (original_rate IS NULL)
  ),

  -- Segunda conversión: moneda de la cuenta → moneda base del household.
  -- ACÁ vive needs_fx, y solo acá. NULLABLE a propósito. Nunca se cae a 1.
  fx_rate numeric(24,12) NULL,
  fx_source text CHECK (fx_source IN
    ('identity','api','manual','inherited','pending')) default 'identity',
  fx_provider text NULL,                    -- 'dolarapi','frankfurter','coingecko',...
  fx_quote_kind text NULL,                  -- 'oficial','blue','mep','ccl','custom'
  fx_resolved_at timestamptz NULL,          -- cuándo se congeló el rate
  amount_base bigint NULL,
  -- invariante: o están los dos, o no está ninguno
  CONSTRAINT fx_pair CHECK ((fx_rate IS NULL) = (amount_base IS NULL)),

  -- lado destino de una transferencia entre monedas distintas
  counter_amount bigint NULL,
  counter_currency_code text NULL,
  counter_fx_rate numeric(24,12) NULL,

  category_id uuid NULL, payee_id uuid NULL,
  note text, 
  attachments jsonb default '[]',           -- [{path, mime, size, thumb}]
  location jsonb NULL,                      -- {lat, lng, label}

  -- 'draft' = "Por revisar" (#087): entró solo (atajo, OCR, MCP) y no cuenta en
  -- saldos, resúmenes ni alertas hasta que el usuario lo confirma (draft -> cleared).
  -- Un movimiento confirmado no vuelve a 'draft' (trigger transactions_draft_guard).
  status text CHECK (status IN ('cleared','pending','scheduled','void','draft')) default 'cleared',
  visibility text CHECK (visibility IN ('private','household')) default 'household',

  recurring_id uuid NULL,
  installment_group_id uuid NULL, installment_number int NULL, installment_total int NULL,

  -- Estado de sincronización. Lo que NUNCA llegó al servidor vive solo en el outbox
  -- de Dexie y no tiene fila acá. Esta columna es para lo que llegó y salió mal:
  -- D2 filtra por ella dentro de la lista servida y L3 escala a warning a los 7 días.
  sync_state text CHECK (sync_state IN ('ok','rejected','conflict')) default 'ok',
  sync_error text NULL,

  created_at timestamptz default now(), updated_at timestamptz default now(),
  deleted_at timestamptz NULL,
  client_rev int default 1,
  source text default 'manual',             -- 'manual','voice','import','recurring','rule','shortcut','ocr','mcp'

  -- Facturación (§ 2.10): las patas del cobro apuntan a su factura. Las dos o ninguna.
  invoice_id uuid NULL REFERENCES invoices (id),
  invoice_leg text NULL CHECK (invoice_leg IN ('own','tax','partner')),
  CONSTRAINT transactions_invoice_pair CHECK ((invoice_id IS NULL) = (invoice_leg IS NULL))
)
-- Pata viva única: a lo sumo una pata viva por (factura, pata). Es la garantía del
-- servidor contra el doble cobro desde dos dispositivos offline; tras un soft delete
-- (deshacer cobro) la pata se puede volver a crear.
-- CREATE UNIQUE INDEX transactions_invoice_leg_uniq ON transactions (invoice_id, invoice_leg)
--   WHERE invoice_id IS NOT NULL AND deleted_at IS NULL;
-- `tx_insert` exige que `invoice_id` sea de una factura del mismo household.

transaction_tags (transaction_id uuid, tag_id uuid, PRIMARY KEY (transaction_id, tag_id))

transaction_splits (                        -- un gasto repartido entre varias categorías
  id uuid PK, transaction_id uuid,
  category_id uuid, amount bigint,
  amount_base bigint NULL, note text
  -- El invariante es el mismo que en transactions —o hay conversión o no la hay—
  -- pero acá NO puede ser un CHECK: un CHECK no puede consultar otra tabla.
  -- Va como trigger, ver abajo.
)

transaction_shares (                        -- reparto entre miembros del household
  id uuid PK, transaction_id uuid, member_id uuid,
  share_amount bigint, share_amount_base bigint NULL,
  share_pct numeric(6,3) NULL,              -- J5 muestra "62 y 38"
  split_mode text CHECK (split_mode IN ('equal','income_pro_rata','exact','percent')),
  settled_at timestamptz NULL, settlement_id uuid NULL
  -- mismo invariante que splits, por el mismo trigger
)
```

**El trigger que hereda el estado de `needs_fx`.** Los hijos de una transacción no pueden tener conversión si el padre no la tiene:

```sql
CREATE OR REPLACE FUNCTION public.inherit_fx_state()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE parent_has_fx boolean;
BEGIN
  SELECT t.fx_rate IS NOT NULL INTO parent_has_fx
  FROM public.transactions t WHERE t.id = NEW.transaction_id;

  IF NOT parent_has_fx THEN
    NEW.amount_base := NULL;          -- o share_amount_base, según la tabla
  ELSIF NEW.amount_base IS NULL THEN
    RAISE EXCEPTION 'el padre tiene fx_rate: el hijo necesita amount_base';
  END IF;
  RETURN NEW;
END;
$$;
```

Y cuando una transacción `pending` se resuelve, el mismo camino tiene que recalcular el `amount_base` de sus hijos. Es la única vez que un `amount_base` se escribe después de la inserción, y es legítima porque antes era `NULL`, no un valor congelado.

```sql

settlements (                               -- liquidaciones entre personas
  id uuid PK, household_id uuid,
  from_member uuid, to_member uuid,
  amount bigint, currency_code text,
  -- una liquidación en moneda distinta de la base es un agregado como cualquier otro
  fx_rate numeric(24,12) NULL,
  fx_source text CHECK (fx_source IN
    ('identity','api','manual','inherited','pending')) default 'identity',
  amount_base bigint NULL,
  CONSTRAINT settlements_fx_pair CHECK ((fx_rate IS NULL) = (amount_base IS NULL)),
  method text CHECK (method IN ('cash','transfer','forgiven','other')),
  status text CHECK (status IN ('pending','done','forgiven')) default 'done',
  settled_at timestamptz, transaction_id uuid NULL
)
```

**Índices críticos:**

```sql
CREATE INDEX ON transactions (household_id, occurred_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX ON transactions (account_id, occurred_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX ON transactions (household_id, category_id, occurred_at DESC) WHERE deleted_at IS NULL;
-- 'simple' y no 'spanish': la app es multi-idioma y un stemmer español rompe la
-- búsqueda de notas en inglés o portugués. Para acentos, unaccent en la query.
CREATE INDEX ON transactions USING gin (to_tsvector('simple', coalesce(note,'')));

-- los movimientos que esperan tipo de cambio: pocos, consultados seguido
CREATE INDEX ON transactions (household_id, occurred_at)
  WHERE fx_rate IS NULL AND deleted_at IS NULL;
```

### El estado `needs_fx`

El caso: cargás un gasto en una moneda que nunca cotizaste, **sin conexión**. No hay rate en cache, no hay forma de obtenerlo, y el usuario no tiene por qué saber cuál poner.

Las dos salidas malas son bloquear el guardado (el usuario pierde lo que cargó, que es la única cosa que la app no puede hacer nunca) y guardar con `fx_rate = 1` (corrompe el patrimonio de forma permanente, porque `amount_base` se congela y no se recalcula).

La salida correcta es **guardar el movimiento sin conversión**: `fx_rate` y `amount_base` en `NULL`, `fx_source = 'pending'`. La transacción existe, tiene su monto y su moneda originales —que es el dato verdadero—, y lo único que le falta es la traducción a moneda base.

Consecuencias que atraviesan toda la app y hay que implementar:

| Dónde | Qué tiene que pasar |
|---|---|
| Saldo de la cuenta | **No se afecta, y ahora es literalmente cierto**: `amount` está siempre en la moneda de la cuenta, así que el saldo no necesita ninguna conversión. Si el usuario cargó en otra moneda, esa conversión es `original_rate` y ocurre en la captura, no acá. |
| Patrimonio neto y KPIs | Excluyen los pendientes y muestran un aviso con el conteo: "1 movimiento sin convertir". Nunca los cuentan como 0 ni como monto original. |
| Presupuestos | Igual: excluidos del consumido, con aviso en la pantalla del presupuesto afectado. |
| Analytics | Excluidos de todo agregado en moneda base, listados aparte. |
| Lista de movimientos | Badge propio en la fila, distinto del de "pendiente de sincronizar". Son dos cosas distintas y se confunden fácil. |
| Resolución | Al recuperar conexión se intenta automático. Si falla, entrada en el home: "Falta el tipo de cambio de N movimientos" → pantalla de resolución en lote. |

**Inmutabilidad del rate — la regla y su única excepción.** Un `fx_rate` ya resuelto no se recalcula nunca: es el que estaba vigente cuando ocurrió el movimiento. La única excepción es el rate `inherited` —el que se tomó de un cache viejo estando sin conexión—: al sincronizar, la app ofrece **una sola vez** reemplazarlo por el real del día del movimiento. Si el usuario dice que no, o si ya pasó esa ventana, queda congelado como cualquier otro. Fuera de esa ventana no hay ninguna vía para reescribir un rate.

### 2.6 Tipos de cambio

```sql
fx_rates (
  base text, quote text,
  as_of date,
  provider text, quote_kind text default 'default',
  rate numeric(24,12),
  bid numeric(24,12) NULL, ask numeric(24,12) NULL,
  fetched_at timestamptz,
  PRIMARY KEY (base, quote, as_of, provider, quote_kind)
)

household_fx_preferences (
  household_id uuid, currency_pair text,     -- 'ARS/USD'
  preferred_provider text, preferred_quote_kind text,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  PRIMARY KEY (household_id, currency_pair)
)

-- El paso 1 de la cadena de resolución. Es un HECHO CON FECHA, no una preferencia:
-- E6.3 dice "fija un rate hasta que lo cambies", así que tiene que ser consultable
-- por la fecha del movimiento y no por "el último". Sin esta tabla, la cadena
-- arranca en el paso 2 y K8 no es implementable.
fx_overrides (
  id uuid PK, household_id uuid NOT NULL,
  base_currency text NOT NULL, quote_currency text NOT NULL,
  rate numeric(24,12) NOT NULL,
  valid_from date NOT NULL,
  valid_to date NULL,                        -- NULL = vigente
  scope text NOT NULL DEFAULT 'all',         -- 'all' | 'credit_card'
  reason text NULL, created_by uuid, created_at timestamptz default now()
)

CREATE INDEX ON fx_overrides (household_id, base_currency, quote_currency, valid_from DESC);
```

**Alcance (`scope`) y tasa de tarjeta del día.** `'all'` es el override general del hogar (el de `/currencies`). `'credit_card'` es la tasa ajustada en la captura de un gasto o ingreso con una cuenta tarjeta en otra moneda ("dólar tarjeta"): vale **solo para tarjetas**, nunca para otras cuentas, patrimonio ni inversiones, y solo para la primera conversión (moneda tipeada → cuenta), nunca para cuenta → base. Una fila `'credit_card'` es siempre de un día (`CHECK`: `valid_to IS NOT NULL AND valid_to <= valid_from`): `valid_to = valid_from` está vigente y `valid_to = valid_from - 1` está anulada (deshacer el gasto). `rate` va acotado por `CHECK` a `1e-9 ≤ rate ≤ 1e9` (así la inversa `round(1/rate, 12)` entra en `numeric(24,12)` y un valor absurdo no aborta el cron de recurrentes). `scope`, el par, `rate`, `valid_from` y `created_at` son inmutables; `valid_to`, `reason` y `created_by` no.

**Regla de desempate (única, `public.fx_override_rate`).** Para resolver `from → to` en el día `D` con alcance `S`: candidatas del par en **cualquiera de las dos direcciones**, `rate > 0`, vigentes en `D`, con `scope IN ('all', S)`. Orden: alcance específico primero (tarjeta gana a una general aunque ésta sea más nueva), `valid_from DESC`, `created_at DESC`, `id DESC`. La inversa devuelve `1 / rate` a 12 decimales. **Redondeo:** SQL `round()` es half-up y `invertRate` en TS (`lib/fx/rate.ts`) es half-even; solo difieren en un empate EXACTO en el decimal 13 (diferencia de 1 en el 12.º decimal, sin efecto práctico en montos enteros menores), y no hay fixture que lo pise a propósito. La función devuelve **texto** para no perder precisión por PostgREST. La usan el cron de recurrentes, `/api/fx` y el cliente. El cliente sincroniza los overrides abiertos y los ya cerrados que rigieron en los últimos 62 días (la ventana del cron), así una carga retroactiva congela la misma tasa en los dos lados. `created_at` lo decide el reloj del dispositivo que inserta: un celular atrasado unos minutos pierde contra la PC aunque su ajuste sea más nuevo (aceptado). Un trigger `BEFORE INSERT` acota `created_at` a `now()`: un reloj adelantado no gana siempre el desempate (uno atrasado se respeta y pierde).

**Regla de oro:** el cliente **nunca** llama a la API externa. Un Route Handler `/api/fx` (o Edge Function) consulta la tabla; si no hay dato del día, va a la fuente, lo guarda y lo devuelve. Un cron diario precarga los pares que el household usa.

**Cadena de resolución, en orden estricto:**

1. Override manual vigente del household para ese par **a la fecha del movimiento** (`fx_overrides`) → `fx_source = 'manual'`
2. Cotización del día en `fx_rates` → `'api'`
3. Último valor conocido, de cualquier fecha → `'inherited'`, con badge de antigüedad
4. Nada → **`'pending'`**: se guarda sin conversión (ver § 2.5, *El estado `needs_fx`*)

Nunca hay un paso 5 con `rate = 1`. Un `1` inventado es indistinguible de un `1` legítimo (una transacción en la propia moneda base) y contamina el patrimonio sin dejar rastro.

**Fuentes:**

| Fuente | Cubre | Key | Uso |
|---|---|---|---|
| [DolarApi](https://dolarapi.com/docs/) | AR, UY, CL, VE, MX, BO, BR, CO — oficial, blue, MEP, CCL, mayorista, paralelo | No | La clave para LatAm |
| [Frankfurter](https://frankfurter.dev/) | ~30 monedas del BCE, histórico | No | FX internacional y series históricas |
| [ArgentinaDatos](https://argentinadatos.com/) | Dólares, inflación, UVA, plazo fijo | No | Ajuste por inflación e IPC |
| CoinGecko | Crypto | Free tier | Crypto |
| open.er-api.com / exchangerate.host | Fallback general | Free tier | Respaldo |

### 2.7 Presupuestos, metas, recurrentes, deudas

```sql
budgets (
  id uuid PK, household_id uuid, name text,
  period text CHECK (period IN ('weekly','monthly','quarterly','yearly','custom')),
  start_date date, end_date date NULL,
  currency_code text, rollover boolean default false,
  scope text CHECK (scope IN ('household','personal')) default 'household',
  owner_id uuid NULL, is_active boolean default true
)
budget_lines (
  id uuid PK, budget_id uuid, category_id uuid NULL, tag_id uuid NULL,
  amount bigint, rollover_balance bigint default 0
)

goals (
  id uuid PK, household_id uuid, name text, icon text, color text,
  target_amount bigint, currency_code text, target_date date NULL,
  current_amount bigint default 0,
  linked_account_ids uuid[], contribution_strategy jsonb, archived_at timestamptz
)

recurring_rules (
  id uuid PK, household_id uuid, name text,
  template jsonb,                            -- transacción modelo
  rrule text,                                -- 'FREQ=MONTHLY;BYMONTHDAY=5'
  next_run_at timestamptz, last_run_at timestamptz, end_date date NULL,
  auto_post boolean default false,           -- crear sola o solo recordar
  detected boolean default false,            -- detectada automáticamente
  amount_history jsonb default '[]',         -- para avisar de aumentos
  is_active boolean default true
)

debts (
  id uuid PK, household_id uuid, account_id uuid NULL,
  kind text CHECK (kind IN ('installment_plan','loan','credit_line','personal')),
  name text, principal bigint, currency_code text,
  interest_rate numeric(8,4), term_months int,
  start_date date, counterpart text, direction text CHECK (direction IN ('owe','owed'))
)
debt_schedule (
  id uuid PK, debt_id uuid, due_date date, number int,
  principal_amount bigint, interest_amount bigint,
  paid_at timestamptz NULL, transaction_id uuid NULL
)

-- E4 — resúmenes de tarjeta de crédito. Hija de accounts (Patrón B), sin
-- sync offline (bajo volumen, igual que payees/tags). `paid_amount` se
-- acumula con cada liquidación parcial; `status` pasa a 'paid' recién
-- cuando `paid_amount >= statement_balance`. `settlement_transaction_id`
-- apunta a la transferencia real que liquidó el resumen (mismo patrón que
-- `debt_schedule.transaction_id`) — de esa transferencia sale la
-- reconciliación: si se paga desde una cuenta en otra moneda, el monto
-- aplicado en la moneda de la tarjeta puede diferir del `statement_balance`
-- nominal (caso "dólar tarjeta" en Argentina). La app nunca calcula ese
-- impuesto/recargo: solo expone la diferencia entre lo nominal y lo
-- efectivamente aplicado.
card_statements (
  id uuid PK, account_id uuid,
  period_start date, period_end date, closing_date date, due_date date,
  statement_balance bigint, minimum_payment bigint NULL, currency_code text,
  paid_amount bigint default 0,
  status text CHECK (status IN ('open','closed','paid','overdue')),
  settlement_transaction_id uuid NULL
)
```

### 2.8 Inversiones (módulo opcional)

```sql
asset_classes (                              -- 100% editable por el usuario
  id uuid PK, household_id uuid NULL,        -- NULL = plantilla global
  name text, icon text, color text, sort_order int,
  default_risk text NULL
)
-- Semilla: Acciones, CEDEARs, Bonos soberanos, ONs, Letras, FCI,
--          Plazo fijo, Crypto, ETFs, Inmuebles, Efectivo, Otros

instruments (
  id uuid PK, household_id uuid NULL,        -- NULL = catálogo compartido
  symbol text, name text,
  asset_class_id uuid, currency_code text, country_code char(2),
  exchange text, isin text, cusip text,
  ratio numeric(12,6) NULL,                  -- CEDEAR: acciones subyacentes por CEDEAR
  underlying_symbol text NULL,
  price_provider text, provider_symbol text,
  -- renta fija
  maturity_date date NULL, coupon_rate numeric(8,4) NULL,
  coupon_frequency int NULL, amortization_schedule jsonb NULL, issuer text NULL,
  metadata jsonb default '{}', is_manual boolean default false
)

portfolios (
  id uuid PK, household_id uuid, name text,
  base_currency text, broker_account_id uuid NULL,
  visibility text default 'household'
)

trades (
  id uuid PK, portfolio_id uuid, instrument_id uuid, created_by uuid,
  kind text CHECK (kind IN (
    'buy','sell','dividend','coupon','amortization','interest',
    'split','merger','fee','tax','deposit','withdrawal','transfer_in','transfer_out','revaluation')),
  executed_at timestamptz,
  quantity numeric(38,12), price numeric(38,12), currency_code text,
  -- Importes en bigint (unidades mínimas), igual que en el resto del sistema.
  -- quantity y price son numeric porque son cantidades, no plata.
  fees bigint default 0, taxes bigint default 0,
  gross_amount bigint, net_amount bigint,
  settlement_account_id uuid NULL,           -- de qué cuenta salió/entró la plata
  -- MISMA forma que transactions: una operación en USD sin cotización se guarda
  -- igual, sin conversión. Sin esto, inversiones nace violando la regla de needs_fx.
  fx_rate numeric(24,12) NULL,
  fx_source text CHECK (fx_source IN
    ('identity','api','manual','inherited','pending')) default 'identity',
  fx_resolved_at timestamptz NULL,
  amount_base bigint NULL,
  CONSTRAINT trades_fx_pair CHECK ((fx_rate IS NULL) = (amount_base IS NULL)),
  note text, created_at timestamptz, deleted_at timestamptz
)

price_snapshots (
  instrument_id uuid, as_of date, provider text,
  close numeric(38,12), currency_code text,
  open numeric(38,12) NULL, high numeric(38,12) NULL,
  low numeric(38,12) NULL, volume numeric(38,4) NULL,
  PRIMARY KEY (instrument_id, as_of, provider)
)

target_allocations (
  id uuid PK, portfolio_id uuid,
  dimension text CHECK (dimension IN ('asset_class','currency','country','instrument','sector')),
  key text, target_pct numeric(6,3), band_pct numeric(6,3) default 5
)

portfolio_snapshots (                        -- para TWR y gráficos históricos
  portfolio_id uuid, as_of date,
  market_value bigint, cost_basis bigint, cash_flow bigint,
  PRIMARY KEY (portfolio_id, as_of)
)
```

**Fuentes de precios:**

| Fuente | Cubre | Notas |
|---|---|---|
| [Data912](https://data912.apidocs.ar/) | Acciones AR, CEDEARs, bonos, ONs, letras | Comunitaria, gratuita, sin key. Buena para BYMA. |
| [BYMA APIs](https://www.byma.com.ar/en/byma-apis) | Mercado argentino oficial | Producto pago |
| CoinGecko | Crypto | Free tier generoso |
| [Finnhub](https://finnhub.io/) | Acciones/ETFs de EE.UU. (NYSE/NASDAQ) | Free tier (60 llamadas/min), necesita `FINNHUB_API_KEY` |
| **Manual** | Todo | Siempre disponible. Instrumentos ilíquidos, FCI, plazo fijo, inmuebles. |

El `price_provider` es una columna por instrumento, no un supuesto global. Y siempre se puede ingresar precio a mano — sin eso, no sirve para ONs poco líquidas ni para un departamento.

**`settlement_account_id` mueve saldo de verdad, vía una transacción propia — no queda solo
documentado acá.** Comprar o vender genera una fila en `transactions` con un quinto
`kind = 'investing'` (`transactions_kind_check` amplía la lista de arriba en § 2.5;
`amount_sign` permite negativo para este `kind`, igual que `adjustment`) y `trades.id` en la
columna `transaction_id`. El signo viaja en el propio `amount`: negativo en una compra (plata que
sale de la cuenta de liquidación), positivo en una venta — nunca se infiere con un join a `trades`
en cada cálculo de saldo. `recompute_account_balance` ya lo suma con signo.

`kind = 'investing'` **cuenta como flujo de caja pero no como consumo** — la distinción vive en
`src/lib/analytics/cash-flow.ts` (`classifyCashFlow` vs. `classifyConsumption`), el único mapper
`kind → signo`. Ingresos/Egresos del período, el flujo de dinero (H4) y el patrimonio neto (H5)
incluyen las compras y ventas de instrumentos; presupuestos, gasto por categoría y el mapa de calor
del calendario los excluyen, porque comprar un activo no es gasto. La cuenta de liquidación nunca
puede ser una tarjeta de crédito (`tradeSettlementAccounts()` en `card-cycle.ts`, con guarda
espejo en la capa lógica) — liquidar una operación con una tarjeta no tiene sentido en este modelo.

### 2.9 Sistema

```sql
rules (                                      -- auto-categorización
  id uuid PK, household_id uuid, name text, priority int,
  match jsonb,      -- {field:'note', op:'contains', value:'uber'}
  actions jsonb,    -- {category_id, tags, payee_id}
  is_active boolean, hit_count int default 0,
  -- las crea y edita el usuario: entidad raíz como cualquier otra
  created_by uuid, created_at timestamptz default now(),
  updated_at timestamptz default now(), deleted_at timestamptz NULL
)

insights (
  id uuid PK, household_id uuid, kind text, severity text,
  payload jsonb, period_start date, period_end date,
  dismissed_at timestamptz,        -- hace de archived_at
  created_at timestamptz default now()
  -- sin created_by a propósito: las genera el sistema, no el usuario
)

audit_log (
  id bigserial PK, household_id uuid, actor_id uuid,   -- created_by con otro nombre
  entity text, entity_id uuid, action text,
  diff jsonb, at timestamptz default now()             -- created_at con otro nombre
)
-- Append-only por diseño: sin updated_at ni deleted_at. Una bitácora que se
-- puede editar o borrar no es una bitácora.
-- Retención: purga por pg_cron según AUDIT_RETENTION_MONTHS (default 12).
-- En self-host es variable de entorno: el que se auto-hospeda decide su storage.
-- Nunca se purgan las entradas de borrado ni de cambio de permisos: son
-- justamente las que se consultan tarde.

import_batches (
  id uuid PK, household_id uuid, filename text,
  mapping jsonb,                   -- K9b guarda el mapeo de columnas para reutilizarlo
  row_count int, status text,
  created_by uuid,                 -- quién corrió el import
  created_at timestamptz default now(),
  updated_at timestamptz default now()   -- el estado cambia mientras dura el flujo de K9
)
```

### 2.10 Facturación (módulo opcional `invoicing`)

Registra las facturas emitidas por alguien del hogar. La cuenta de cobro muestra el **total cobrado**; ingresos, análisis y patrimonio cuentan como propio solo **neto − parte del socio**. El impuesto y la parte del socio quedan como pasivos (cuentas `payable`). Migraciones `20261203090000_invoicing.sql` y `20261204090000_invoicing_hardening.sql` (triggers de endurecimiento).

```sql
invoice_partners (                          -- socios
  id uuid PK, household_id uuid,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  default_share_bps int NOT NULL DEFAULT 5000 CHECK (default_share_bps BETWEEN 1 AND 10000),
  archived_at timestamptz NULL,             -- un socio con saldo 0 se archiva, nunca se borra
  created_by uuid, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz NULL,
  client_rev int NOT NULL DEFAULT 1
)

invoices (
  id uuid PK, household_id uuid,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','collected','void')),
  number text, issued_on date,
  client_tag_id uuid NULL REFERENCES tags (id) ON DELETE SET NULL,  -- borrar el tag deja la factura sin cliente
  account_id uuid NULL REFERENCES accounts (id),   -- cuenta de cobro: del hogar y COMPARTIDA (visibility = 'household'), la base lo exige
  currency_code text REFERENCES currencies (code), -- = moneda de la cuenta (trigger `invoices_currency_matches`)
  net_amount bigint CHECK (net_amount > 0),
  tax_rate_bps int CHECK (tax_rate_bps BETWEEN 0 AND 10000),
  tax_amount bigint CHECK (tax_amount >= 0),
  tax_overridden boolean NOT NULL DEFAULT false,   -- el impuesto (half-even) se corrigió a mano
  total_amount bigint,                      -- = net_amount + tax_amount, exacto
  partner_id uuid NULL REFERENCES invoice_partners (id), partner_share_bps int CHECK (partner_share_bps BETWEEN 1 AND 10000),
  partner_amount bigint CHECK (partner_amount >= 0),   -- puede ser 0 con netos chicos
  note text, collected_at timestamptz NULL,
  created_by uuid, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz NULL,
  client_rev int NOT NULL DEFAULT 1,

  -- Las relaciones de montos aplican solo fuera de borrador: un borrador puede tener
  -- socio y no tener neto todavía.
  CONSTRAINT invoice_complete CHECK (status = 'draft' OR (number, issued_on, account_id,
    currency_code, net_amount, tax_rate_bps, tax_amount, total_amount IS NOT NULL)),   -- el cliente no se exige
  CONSTRAINT invoice_totals CHECK (status = 'draft' OR total_amount = net_amount + tax_amount),
  CONSTRAINT invoice_partner_pair CHECK ((partner_id IS NULL) = (partner_share_bps IS NULL)),
  CONSTRAINT invoice_partner_amount CHECK (status = 'draft'
    OR (partner_id IS NULL AND COALESCE(partner_amount,0) = 0)
    OR (partner_id IS NOT NULL AND partner_amount IS NOT NULL AND partner_amount <= net_amount)),
  CONSTRAINT invoice_collected CHECK ((status = 'collected') = (collected_at IS NOT NULL))
)
-- Sin UNIQUE de número. Índice (household_id, status) WHERE deleted_at IS NULL, más índices parciales de FK
-- (account_id, client_tag_id, partner_id; y transactions.invoice_id).
```

Estados: `draft → issued → collected`, `issued → void`, y las vueltas (`collected → issued` al deshacer el cobro, `void → issued`). "Se cobró" crea tres patas en `transactions` con `invoice_id` + `invoice_leg`: ingreso propio (`own`), transferencia impuesto → cuenta (`tax`) y transferencia socio → cuenta (`partner`). Una pata en cero no se genera.

**Pasivos.** Cuentas `kind = 'payable'`: una por (hogar, moneda) para el impuesto y una por (socio, moneda). Sus ids son **UUID v5** (`invoice-tax:{householdId}:{currency}`, `invoice-partner:{partnerId}:{currency}`): excepción acotada a v7, documentada en `CLAUDE.md`, que hace idempotente la creación entre dispositivos offline. No se borran (solo se archivan con saldo 0) y no se ofrecen en la captura.

**RLS** (Patrón A, las dos tablas): SELECT solo por `current_households()`, **sin** `deleted_at IS NULL` (el soft delete es un UPDATE; ver `20260801020000`); INSERT con `can_write` + `created_by = auth.uid()` + pertenencia al mismo household de `account_id`, `client_tag_id` y `partner_id`; UPDATE con `USING` y `WITH CHECK` reales; sin DELETE. La cuenta de cobro tiene que ser `visibility = 'household'` (el `EXISTS` corre con la RLS de `accounts`: una cuenta privada haría fallar con 42501 las ediciones de otros miembros), y su moneda la de la cuenta (trigger). `household_id` y `created_by` inmutables por trigger (`*_immutable`). El pull y Dexie filtran `deleted_at`.

**Quién puede qué.** Cualquier miembro con escritura (`can_write`) del hogar edita y anula facturas, aunque no sean suyas: es intencional (decisión 9). **Deshacer un cobro** es más estricto: solo quien lo cobró (autor de las patas) u owner/admin del hogar. Lo valida el cliente (`undoCollect`) y lo hace cumplir `tx_update` (autor u owner/admin). `tx_insert` y `tx_update` exigen que `invoice_id` sea de una factura del mismo hogar, y un trigger (`transactions_invoice_immutable`) impide cambiar `invoice_id`/`invoice_leg` una vez seteados (solo NULL → valor).

**Garantías del servidor (`20261204090000_invoicing_hardening.sql`).** Tres grupos de triggers que no dependen del cliente:

1. **Factura cobrada** (`invoices_collected_guard`, `BEFORE UPDATE`): pasar de `collected` a otro estado, o soft-deletear la factura, se rechaza (23514) mientras existan patas vivas (`transactions` con ese `invoice_id` y `deleted_at IS NULL`, de cualquier `status`). Mientras siga cobrada no cambian neto, tasa, impuesto, `tax_overridden`, total, monto/porcentaje/id del socio, cuenta, moneda, `issued_on` ni `collected_at`. Deshacer un cobro borra primero las patas y después cambia la factura; el cliente las encola en ese orden. Si el patch de la factura llegara antes, falla y el sync lo reintenta con backoff **8 veces (~11 min) y después queda `dead`** (visible en Más → Sincronización). Si el borrado de una pata queda en `conflict` (p. ej. `change_base_currency_refx` sube su `client_rev`), el patch de la factura también muere. Se recupera resolviendo el conflicto de la pata y reintentando la entrada de la factura desde Sincronización, o con "Rehacer cobro".
2. **Pasivos con id determinista** (`accounts_payable_id_guard`, `BEFORE INSERT OR UPDATE OF kind, id, currency_code, household_id`): una cuenta `payable` solo existe con `perze_uuid_v5('invoice-tax:' || household_id || ':' || currency_code)` o `perze_uuid_v5('invoice-partner:' || partner_id || ':' || currency_code)` de un socio que existe en ese mismo hogar; un `payable` no deja de serlo, y ninguna cuenta que no sea `payable` puede tener un id UUID v5 (el cliente usa v7), para que nadie ocupe el id del pasivo de otro hogar. `perze_uuid_v5` implementa el UUID v5 con `pgcrypto` (`extensions.digest`): el proyecto no habilita `uuid-ossp`. Un test replica el algoritmo contra la librería `uuid` del cliente y una consulta previa de la migración lo verifica contra Postgres.
3. **Patas inmutables** (`transactions_invoice_immutable`, extendido): con `invoice_id` seteado, una pata no cambia `amount`, `account_id`, `counter_account_id`, `kind`, `currency_code`, `counter_amount`, `counter_currency_code`, `counter_fx_rate`, `status` ni `occurred_at`. Bloquear `status` es deliberado: una pata `void` o `scheduled` deja de mover saldo (`recompute_account_balance`) sin tocar ninguna otra columna. No se bloquean `fx_*` / `amount_base`: `change_base_currency_refx` los reescribe legítimamente. El soft delete sigue permitido (lo acota `tx_update`).

**En las listas** (historial de la cuenta de cobro, Movimientos, home y búsqueda) las patas de un mismo cobro se muestran como **una fila por el total** que entró en la cuenta de cobro (`src/features/movements/invoice-collection-rows.ts`). Es solo presentación, calculada en lectura: no hay columnas ni triggers nuevos, y los agregados (Ingresos, patrimonio, análisis) siguen sobre las patas. Si un filtro deja visible solo parte del cobro, las patas salen sueltas. El detalle de cualquier pata muestra el desglose.

**Purga y move.** `purge_household_data_step` borra `invoices` e `invoice_partners` en el paso `'transactions'`, antes de `'accounts'` y `'categories_rules'`. `check_move_accounts_preconditions` rechaza mover cuentas `payable`, cuentas con **cualquier** factura (anulada o borrada incluidas) y cuentas con cualquier movimiento con `invoice_id` (borrado incluido): mover dejaría facturas o patas apuntando a otro hogar y trabaría la purga.

---

## 3. Row Level Security

### Helper

```sql
-- search_path = '' obligatorio: sin esto, un search_path manipulado puede
-- redirigir la consulta a una tabla falsa. Por eso todo va calificado.
CREATE OR REPLACE FUNCTION public.current_households()
RETURNS setof uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT hm.household_id
  FROM public.household_members hm
  WHERE hm.profile_id = (SELECT auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.can_write(h uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.household_members hm
    WHERE hm.household_id = h
      AND hm.profile_id = (SELECT auth.uid())
      AND hm.role IN ('owner','admin','member')   -- viewer queda afuera
  );
$$;
```

### Patrón A — entidad raíz (tiene `household_id`)

```sql
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY tx_select ON transactions FOR SELECT USING (
  deleted_at IS NULL
  AND household_id IN (SELECT public.current_households())
  AND (visibility = 'household' OR created_by = (SELECT auth.uid()))
  -- una cuenta privada oculta sus transacciones aunque la transacción sea household
  AND EXISTS (
    SELECT 1 FROM accounts a WHERE a.id = transactions.account_id
      AND (a.visibility = 'household' OR a.owner_id = (SELECT auth.uid()))
  )
);

CREATE POLICY tx_insert ON transactions FOR INSERT WITH CHECK (
  public.can_write(household_id) AND created_by = (SELECT auth.uid())
);

-- USING filtra qué filas se pueden tocar; WITH CHECK valida la fila RESULTANTE.
-- Sin WITH CHECK, un miembro puede mover una fila a otro household o reescribir
-- created_by. Toda política de UPDATE lleva las dos cláusulas. Sin excepción.
CREATE POLICY tx_update ON transactions FOR UPDATE
USING (
  household_id IN (SELECT public.current_households())
  AND public.can_write(household_id)
  AND (created_by = (SELECT auth.uid()) OR EXISTS (
    SELECT 1 FROM household_members m
    WHERE m.household_id = transactions.household_id
      AND m.profile_id = (SELECT auth.uid()) AND m.role IN ('owner','admin')))
)
WITH CHECK (
  household_id IN (SELECT public.current_households())
  AND created_by = (SELECT transactions.created_by)   -- created_by es inmutable
);
```

`DELETE` no se expone: el borrado es un `UPDATE` que setea `deleted_at`.

### Patrón B — entidad hija (no tiene `household_id`)

Hereda el acceso del padre. Nunca duplica `household_id`.

```sql
ALTER TABLE transaction_splits ENABLE ROW LEVEL SECURITY;

CREATE POLICY splits_all ON transaction_splits FOR ALL
USING (EXISTS (
  SELECT 1 FROM transactions t
  WHERE t.id = transaction_splits.transaction_id
    AND t.household_id IN (SELECT public.current_households())
    AND t.deleted_at IS NULL
))
WITH CHECK (EXISTS (
  SELECT 1 FROM transactions t
  WHERE t.id = transaction_splits.transaction_id
    AND public.can_write(t.household_id)
));
```

Requiere índice en la FK al padre (`transaction_splits(transaction_id)`), si no la política escanea toda la tabla.

### Patrón C — catálogo global (`household_id IS NULL`)

`institutions`, `instruments` y `asset_classes` tienen filas globales sembradas y filas del household. Ninguno de los dos patrones anteriores las cubre, y sin embargo I7 crea instrumentos e I8 renombra y borra clases.

**Lectura para todo autenticado, escritura nunca desde el cliente, y clonado al editar.**

```sql
CREATE POLICY inst_select ON institutions FOR SELECT USING (
  household_id IS NULL                                    -- catálogo global
  OR household_id IN (SELECT public.current_households())
);

-- Solo filas propias. Una fila global no se modifica NUNCA desde el cliente:
-- las siembran los seeds y las mantiene una Edge Function.
CREATE POLICY inst_write ON institutions FOR ALL
USING  (household_id IS NOT NULL AND public.can_write(household_id))
WITH CHECK (household_id IS NOT NULL AND public.can_write(household_id));
```

**El Patrón C tiene dos variantes, y la diferencia importa.**

*Con clonado* — `institutions`, `instruments`, `asset_classes`. Tienen filas globales **y** filas propias del household, porque el usuario las edita: I7 crea instrumentos e I8 renombra clases.

*Puro* — `currencies`, `countries`, `fx_rates`. **Nunca tienen fila propia de un household**: nadie edita una moneda ni una cotización de mercado. Lectura para todo autenticado, escritura solo por seeds y cron. **No llevan `source_id` ni columnas de auditoría de usuario**, porque no hay usuario que las cree.

**Clonado al editar (copy-on-write), solo en la variante con clonado.** Cuando I8 renombra una clase de activo global o I7 modifica un instrumento del catálogo, **no se muta la fila global**: se clona al household con un `source_id` que apunta al original.

```sql
-- en institutions, instruments y asset_classes:
source_id uuid NULL   -- si vino de una fila global, cuál era. Permite re-sincronizar
                      -- el catálogo sin pisar lo que el usuario cambió.
```

Es lo que mantiene el catálogo compartido utilizable: sin esto, un usuario que le corrige el nombre a un CEDEAR se lo cambia a todos los demás.

### Clasificación de tablas

Las que no entran en las dos listas de § 2. La regla: **raíz** lleva `household_id` y ancla su propia política; **hija** se alcanza con `EXISTS` sobre el padre y nunca duplica `household_id`.

| Tabla | Clasificación | Columnas de auditoría |
|---|---|---|
| `profiles` | **Fuera del patrón household.** Ancla en `id = auth.uid()`, no en `household_id`. No hay padre que le aplique | Vida atada a `auth.users`. No necesita `created_by` ni `deleted_at` propios |
| `households` | **Raíz ancla.** No lleva `household_id` porque *es* el household. RLS: `id IN (SELECT current_households())` | `created_at`, `updated_at`, `deleted_at` |
| `household_members` | Raíz (Patrón A). Es la tabla que consulta `current_households()` | `joined_at`, `left_at`, `status`, `updated_at` |
| `household_invites` | Raíz (Patrón A) | `created_at`, `expires_at`, `revoked_at`, `accepted_by` |
| `visibility_grants` | Raíz (Patrón A) | `granted_by`, `granted_at`, `revoked_at` — el ciclo entero |
| `household_fx_preferences` | Raíz (Patrón A), PK compuesta con `household_id` | `created_at`, `updated_at` |
| `fx_overrides` | Raíz (Patrón A) | `created_by`, `created_at`. `valid_from`/`valid_to` hacen de bitácora inmutable: un cambio crea fila nueva, no pisa la anterior. `scope` (`'all'` \| `'credit_card'`): la de tarjeta es de un día (§ 2.6) |
| `rules` | Raíz (Patrón A) | Las cuatro: las crea y edita el usuario |
| `insights` | Raíz (Patrón A) | `created_at`, `dismissed_at`. **Sin `created_by`**: las genera el sistema |
| `audit_log` | Raíz (Patrón A), solo lectura | `at` y `actor_id` son `created_at` y `created_by` con otro nombre. **Sin `updated_at` ni `deleted_at`**: append-only |
| `import_batches` | Raíz (Patrón A) | `created_by`, `created_at`, `updated_at`, `status` |
| `invoices` · `invoice_partners` | Raíz (Patrón A), § 2.10 | Las cuatro más `client_rev`. SELECT sin `deleted_at` |
| `currencies` · `countries` · `fx_rates` | **Patrón C puro** | Ninguna de usuario: nadie las crea |
| `institutions` · `instruments` · `asset_classes` | **Patrón C con clonado** | `source_id` cuando la fila vino de una global |

### Reglas transversales

- **Toda política de UPDATE lleva `USING` y `WITH CHECK`.** Es el error de RLS más común y el más caro.
- **Toda función es `SECURITY DEFINER` + `SET search_path = ''`** con los objetos calificados por esquema.
- `auth.uid()` siempre envuelto en `(SELECT auth.uid())`: el planner lo evalúa una vez en vez de por fila.
- El rol `viewer` no escribe nada, nunca.
- La secret key (`sb_secret_…`, antes `service_role`) **solo** en Edge Functions y cron. Jamás en el bundle del cliente.
- Cada política nace con su test. Sin test de RLS, la migración no se mergea.
- **Toda FK usada por una política lleva índice.** Sin él, la política escanea la tabla entera en cada consulta. El documento declaraba cinco índices y los cinco eran de `transactions`; los que faltan como mínimo:

```sql
CREATE INDEX ON transactions (household_id, payee_id, occurred_at DESC) WHERE deleted_at IS NULL;  -- H9, B8, K6
CREATE INDEX ON transaction_splits (transaction_id);
CREATE INDEX ON transaction_shares (transaction_id);
CREATE INDEX ON transaction_shares (member_id, settled_at);      -- J7
CREATE INDEX ON accounts (household_id) WHERE archived_at IS NULL;
CREATE INDEX ON categories (household_id) WHERE archived_at IS NULL;
CREATE INDEX ON trades (portfolio_id, executed_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX ON trades (instrument_id, executed_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX ON price_snapshots (instrument_id, as_of DESC);
CREATE INDEX ON settlements (household_id, settled_at DESC);
CREATE INDEX ON household_members (profile_id);                  -- lo usa current_households()
```

---

## 4. Estrategia offline y sincronización

```
UI (optimista)
  → TanStack Query mutation
     → Dexie: outbox (id, table, op, payload, client_rev, created_at, status)
        → si hay red: POST a Supabase
        → si no: queda encolada; Background Sync API reintenta
  ← Supabase Realtime empuja cambios de otros miembros → invalida queries
```

Reglas:

- **ID en el cliente**: reenviar la misma mutación no duplica (upsert por PK).
- **Resolución de conflictos**: last-write-wins por campo, comparando `updated_at`; si dos miembros tocan el mismo campo en un margen corto, se registra en `audit_log` y se muestra un aviso no bloqueante.
- **Precarga**: al abrir, se hidrata desde Dexie (arranque instantáneo) y se revalida en background.
- **Indicador de sync** siempre visible pero discreto: `<SyncDot>` en el header. Los tres estados canónicos están definidos en `02-design-system.md` § 6.
- **Serwist**: precache del app shell, `NetworkFirst` para datos, `CacheFirst` para assets, página de fallback offline.

---

## 5. Estructura de carpetas propuesta

```
docs/                  ← estos 6 documentos, versionados con el código
  00-producto.md
  01-arquitectura-datos.md
  02-design-system.md
  03-prompts-wireframes.md
  04-prompts-ui.md
  05-prompts-desarrollo.md
CLAUDE.md              ← memoria de proyecto (ver 05 § PROMPT C0)
src/
  app/
    (auth)/            login, callback
    (onboarding)/      pasos del setup inicial
    (app)/
      layout.tsx       shell con tab bar + FAB + scope switcher
      page.tsx         home
      add/             captura rápida (route intercepted → modal)
      transactions/
      accounts/
      budgets/
      goals/
      analytics/
      investments/
      household/
      settings/
    api/
      fx/route.ts
      prices/route.ts
      cron/            snapshots diarios
  components/
    ui/                shadcn base
    money/             AmountDisplay, Keypad, CurrencyChip, FxEditor, AmountScrubber
    charts/            wrappers con los tokens del design system
    motion/            primitivas: SpringSheet, CountUp, MorphButton, SharedCard
    domain/            TransactionRow, AccountCard, CategoryBubble, BudgetRing
  lib/
    supabase/          client, server, types generados
    money/             bigint math, formateo, conversión FX
    fx/                providers + cache
    analytics/         cálculos: net worth, XIRR, TWR, presupuestos
    offline/           dexie, outbox, sync
    validation/        schemas Zod
  stores/              zustand
  hooks/
  i18n/                es, en, pt
supabase/
  migrations/
  functions/           edge functions
  seed/                monedas, países, categorías, instituciones, clases de activo
```

---

## 6. Cálculos que conviene aislar y testear

Estos son los que se rompen silenciosamente. Todos en `lib/analytics/`, todos con tests de Vitest:

| Cálculo | Cuidado con |
|---|---|
| Saldo de cuenta | Transferencias contadas dos veces; transacciones `pending`; redondeo |
| Patrimonio neto multi-moneda | Qué rate se usa (histórico vs. actual); pasivos con signo |
| Presupuesto consumido | Reembolsos, splits, rollover, período que no empieza el día 1 |
| Safe to spend | Recurrentes futuros del período aún no posteados |
| Efecto FX | Descomposición `Δ = flujo + retorno + FX` tiene que cerrar exacto |
| XIRR / MWR | Convergencia con flujos irregulares; casos sin solución |
| TWR | Sub-períodos entre cada flujo de caja |
| Ajuste por inflación | Índice base, meses faltantes, interpolación |
| Amortización de bonos | Cupones, amortizaciones parciales, precio limpio vs. sucio |
| Ratio de CEDEAR | Conversión a subyacente, splits corporativos |


---

## 7. Decisiones cerradas de la sesión 0

La reconciliación encontró nueve violaciones de reglas cerradas dentro de este mismo documento y seis decisiones sin tomar que bloqueaban la primera migración. Todas quedaron resueltas arriba, en el lugar donde se leen. Este es el registro de qué cambió y por qué, para no volver a abrirlas.

| # | Qué era | Cómo quedó |
|---|---|---|
| 1 | La visibilidad era binaria y `categories` no tenía ninguna, pero J4 dibuja visibilidad por miembro y por categoría | `visibility` suma el valor `'custom'` como camino rápido y **`visibility_grants` guarda solo las excepciones** (§ 2.4b). El helper `can_see()` la resuelve; el modo espejo se implementa del lado servidor y nunca amplía el acceso de quien mira |
| 2 | Ningún patrón de RLS cubría las filas de catálogo global | **Patrón C**: lectura para todo autenticado, escritura solo por seeds y Edge Functions, y **clonado al editar** con `source_id` |
| 3 | `trades` tenía `fx_rate` y `amount_base` sin `fx_source` ni `CHECK` pareado: inversiones nacía violando `needs_fx` | Misma forma que `transactions`, con `trades_fx_pair`. Ídem `transaction_splits`, `transaction_shares` y `settlements` |
| 4 | El estado de sincronización no existía en el servidor y D2 filtra por él dentro de la lista servida | `sync_state` en `transactions` para lo que **llegó y salió mal** (`rejected`, `conflict`). Lo que nunca llegó vive solo en el outbox de Dexie: no puede tener columna en el servidor |
| 5 | El paso 1 de la cadena de resolución de FX no tenía dónde guardarse | Tabla `fx_overrides` con `valid_from` / `valid_to`. Es un hecho con fecha, no una preferencia, y tiene que consultarse por la fecha del movimiento |
| 6 | `households.enabled_modules` era `text[]` sin `CHECK` y la lista canónica vivía en un comentario | `CONSTRAINT enabled_modules_valid` con los seis (siete desde Facturación, `20261203090000`) |
| 7 | Cinco índices declarados, los cinco sobre `transactions`, ninguno sobre las FK que las políticas usan | Once índices más en § 3, incluido `household_members(profile_id)` que usa `current_households()` |
| 8 | `settlements` no tenía forma de expresar método ni condonación, y J7/J10 los muestran | `method` y `status`, más `share_pct` y `split_mode` en `transaction_shares` para el "62 y 38" de J5 |

**V9 quedó resuelta, y era más grande de lo que decía el hallazgo original.** No era solo que el patrimonio no reconciliara: era que **el schema modelaba una sola conversión donde hay dos**. Un gasto en dólares contra una cuenta en pesos, sin cotización, no tenía forma de actualizar el saldo — `fx_rate` va de la moneda del movimiento a la base, no a la de la cuenta.

Resuelto separando las dos capas. `amount` y `currency_code` están **siempre en la moneda de la cuenta**: mueven `current_balance` y no necesitan FX nunca. `original_amount` / `original_currency` / `original_rate` guardan lo que el usuario gastó cuando difiere, que es lo fiel a la realidad — pagás USD con tarjeta en pesos y lo que sale de la cuenta son pesos. Y `fx_rate` / `amount_base` van de moneda de cuenta a moneda base: **ahí vive `needs_fx`, y solo ahí**. El patrimonio reconcilia sin necesidad de un segundo saldo en `accounts`.

**La clasificación raíz/hija de las tablas que quedan sin clasificar** es mecánica y la propone Claude Code en una pasada: raíz es la que lleva `household_id` y ancla la política; hija es la que se alcanza con `EXISTS` sobre su padre y nunca duplica `household_id`.
