# Self-hosting PERZE

PERZE es local-first: la app misma no tiene backend propio más allá de Supabase (Postgres +
Auth + Storage). Correrla vos mismo significa: un proyecto de Supabase (propio o cloud) más un
deploy de este repo Next.js.

## 1. Creá tu proyecto de Supabase

1. Creá un proyecto en [supabase.com](https://supabase.com) (el free tier alcanza para uso
   personal/familiar) o levantá tu propio stack de self-host de Supabase — ver la
   [documentación oficial de self-hosting de Supabase](https://supabase.com/docs/guides/self-hosting).
2. Instalá el [CLI de Supabase](https://supabase.com/docs/guides/cli) y logueate:

   ```bash
   supabase login
   supabase link --project-ref TU_PROJECT_REF
   ```

3. Aplicá el schema completo (todas las migraciones en `supabase/migrations/`):

   ```bash
   supabase db push --linked
   ```

   > **Nota:** las migraciones se escriben a mano a partir de `docs/01-arquitectura-datos.md`,
   > no se generan por diff. `supabase db diff`/`db pull` sin `--linked` no aplican acá.

4. (Opcional) Si vas a usar notificaciones push (K12), desplegá la Edge Function:

   ```bash
   supabase functions deploy send-push
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:vos@tudominio.com
   ```

   `supabase/config.toml` ya define el `verify_jwt` de cada función; no hace falta pasar flags.
   Generá tu propio par de claves VAPID (por ejemplo con `web-push generate-vapid-keys` o
   cualquier generador de claves EC P-256) — no reutilices las de otro deploy.

5. Desplegá la Edge Function de cotizaciones diarias (E20 — sin esto, `fx_rates` queda vacía
   para siempre):

   ```bash
   supabase functions deploy daily-fx-sync
   ```

   Y, si vas a usar el módulo de inversiones (I), la de precios de instrumentos (sin esto,
   `price_snapshots` queda vacía para siempre — el precio a mano sigue funcionando igual):

   ```bash
   supabase functions deploy daily-price-sync
   ```

   Data912 (mercado argentino) y CoinGecko (crypto) no necesitan key. Para acciones/ETFs de
   EE.UU. (Finnhub, NYSE/NASDAQ) hace falta una `FINNHUB_API_KEY` — ver el paso a paso completo
   en la § "Activar Finnhub" más abajo. `price_provider = 'argentinadatos-fci'` (FCI) tampoco
   necesita key — mismo `daily-price-sync` de arriba, no hace falta un deploy aparte.

   Y, si vas a usar el ajuste por inflación (H7 — "gasto en pesos de hoy"), la Edge Function que
   carga `price_index` (sin esto queda vacía para siempre, igual criterio que `fx_rates`):

   ```bash
   supabase functions deploy daily-inflation-sync
   ```

   Fuente: ArgentinaDatos (BCRA), sin key, solo pesos argentinos (`currency_code = 'ARS'`) —
   households en otra moneda base ven H7 sin ajuste hasta que haya otra fuente. La serie
   histórica arranca en enero de 1992 (Plan de Convertibilidad) a propósito: componer la serie
   completa desde 1943 desborda `numeric(24,12)` — la inflación acumulada de Argentina desde
   entonces es ~3,85×10¹⁸ — ver el comentario de `MIN_PERIOD` en el código de la función.

6. Los cron jobs de `20260801160000_cron_engines.sql` (materializar recurrentes, cerrar
   resúmenes de tarjeta vencidos, purgar `audit_log`, podar `push_subscriptions`) quedan
   activos apenas se aplica la migración — no necesitan ningún paso más. Los que además llaman
   a una Edge Function (`daily-fx-sync`, `daily-inflation-sync` de `20260807220000_inflation_sync_cron.sql`,
   y el disparador de notificaciones hacia `send-push`) sí necesitan que registres dos secrets
   en **Vault** (Settings → Vault en el dashboard, o `select vault.create_secret(...)` por SQL)
   — sin ellos, esos cron jobs corren igual pero salen en silencio sin hacer nada, no fallan:

   | Nombre del secret            | Valor                                                    |
   | ----------------------------- | --------------------------------------------------------- |
   | `perze_project_url`           | `https://TU_PROJECT_REF.supabase.co`                      |
   | `perze_service_role_key`      | La **secret key** (`sb_secret_…`) — **Settings → API Keys** en el dashboard |

   > `perze_service_role_key` es un nombre histórico: guarda la secret key (`sb_secret_…`), no
   > la `service_role` legacy. Se conserva para no recrear las 10 funciones SQL que lo leen.
   >
   > **Por qué Vault y no una variable de entorno:** estas funciones SQL corren dentro de
   > Postgres (llamadas por `pg_cron`), no en la app ni en una Edge Function — no tienen
   > acceso a `.env`. Vault es el lugar donde Supabase guarda secretos que un `SECURITY
   > DEFINER` puede leer sin que RLS ni un cliente autenticado los vea nunca.
   >
   > **Por qué las Edge Functions de sistema tienen `verify_jwt = false`:** la secret key
   > (`sb_secret_…`) no es un JWT, así que el gateway la rechazaría. Es intencional (ver
   > `supabase/config.toml`): la autorización vive en el código de cada función, en
   > `supabase/functions/_shared/auth.ts`, que acepta la secret key y, mientras dure la
   > transición, la `service_role` legacy. Nunca despliegues `config.toml` sin ese código: dejaría
   > las funciones abiertas. `bash scripts/db/check-functions-auth.sh` comprueba que respondan
   > `401` sin credencial.
   >
   > **Apagar la `service_role` legacy sin redeploy:** `supabase secrets set
   > PERZE_DISABLE_LEGACY_KEYS=1` hace que las funciones dejen de aceptarla (dan `401`). Ponelo
   > antes de desactivar las keys legacy en el dashboard; `supabase secrets unset
   > PERZE_DISABLE_LEGACY_KEYS` lo revierte.

   La notificación de tipo `insights` (detección de anomalías) no se dispara sola: no hay un
   motor de detección del lado servidor todavía — queda como feature pendiente, no como bug.

7. (Opcional) Avisos por mail: al operador cuando alguien nuevo pide acceso, y al owner/admin
   de un hogar cuando alguien acepta su invitación. Los dos disparan desde triggers de Postgres
   (`handle_new_user()` y `household_invites_notify_accepted`) con los mismos dos secrets de
   Vault del punto 6, y necesitan sus propios secrets de Edge Function con las credenciales de
   Resend:

   ```bash
   supabase functions deploy notify-access-request
   supabase functions deploy notify-invite-accepted
   supabase functions deploy delete-user    # borrar usuarios pendientes desde el panel de operador
   supabase secrets set RESEND_API_KEY=... EMAIL_FROM=notificaciones@tudominio.com SITE_URL=https://tudominio.com
   ```

   Si usás los resúmenes mensuales por mail, desplegá también `monthly-summary`
   (`supabase functions deploy monthly-summary`, ver `docs/resumen-mensual-por-mail.md`).

   Son las mismas credenciales de Resend que usa el mail transaccional de la app (§ 6 de
   `docs/mejora-auth-oauth-y-email.md`), pero cargadas **acá también** — los secrets de Edge
   Function y las variables de entorno de Next.js son dos lugares separados, aunque el valor
   sea el mismo. Sin estos dos secrets, el alta y la invitación funcionan igual — el mail
   simplemente no sale.

## 2. Variables de entorno

Copiá `.env.example` a `.env.local` (desarrollo) o cargalas como variables de entorno reales
en tu plataforma de deploy:

```bash
cp .env.example .env.local
```

Completá `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`)
desde **Settings → API Keys** en el dashboard de tu proyecto. Si todavía usás la anon key legacy,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` se acepta como fallback (deprecada). Las demás son opcionales —
ver los comentarios de `.env.example`. Para el login con Google con dominio propio, `GOOGLE_CLIENT_ID` y
`GOOGLE_CLIENT_SECRET` (solo servidor; ver § 4).

### Migrar un deploy existente a las keys nuevas

El orden importa: si cambiás el Vault antes de desplegar las funciones, los crons dan `401` en
silencio. Con las legacy todavía activas:

1. Creá las keys nuevas (Settings → API Keys → "Create new API keys"). No afecta nada.
2. Desplegá las 8 Edge Functions: `supabase functions deploy`. Aceptan las keys legacy **y** las nuevas.
   La legacy se acepta solo si el valor de Vault es **idéntico, carácter por carácter**, al
   `SUPABASE_SERVICE_ROLE_KEY` que Supabase inyecta en las funciones. Puede ser otro JWT
   `service_role` válido y no coincidir: en TEST pasó, y los crons ya daban `401` antes de este
   cambio. Para comprobarlo sin ver ningún valor, compará el hash que muestra
   `supabase secrets list` para `SUPABASE_SERVICE_ROLE_KEY` con:

   ```sql
   select encode(extensions.digest(decrypted_secret, 'sha256'), 'hex')
   from vault.decrypted_secrets where name = 'perze_service_role_key';
   ```

   Si no coinciden, hacé el paso 4 inmediatamente después de este: entre los dos, los crons dan `401`.
3. Verificá: `bash scripts/db/check-functions-auth.sh --prod` (o sin `--prod` contra tu proyecto de
   TEST) debe dar `401` sin credencial y con un JWT inválido.
4. Cambiá el secret `perze_service_role_key` de Vault por tu `sb_secret_…` y comprobá con
   `select public.trigger_daily_fx_sync();` que la respuesta en `net._http_response` es `200`.
5. En tu plataforma de deploy, agregá `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y redeployá (las
   `NEXT_PUBLIC_*` se inlinean en el build).
6. Esperá un tiempo, poné `PERZE_DISABLE_LEGACY_KEYS=1` y recién después desactivá las keys legacy.

Para volver atrás se deshace en orden inverso (5, 4, 2): primero Vault de nuevo en la legacy.

## Activar Finnhub (cotizaciones de acciones/ETFs de EE.UU.)

Opcional, y el módulo de inversiones funciona igual sin esto: Data912 (mercado argentino,
CEDEARs) y CoinGecko (crypto) no necesitan ninguna key. Finnhub es el segundo proveedor de
cotizaciones — cubre acciones y ETFs de **NYSE/NASDAQ** (no otras bolsas), tanto para el
buscador de instrumentos como para el precio en vivo del detalle de una posición.

1. **Creá una cuenta gratis** en [finnhub.io](https://finnhub.io/register) y copiá tu API key
   desde el dashboard (**Overview → API key**, es una key sola, sin distinguir dev/prod). El
   free tier alcanza para uso personal: 60 llamadas/minuto.

2. **Cargá la key en DOS lugares separados** — comparten el mismo valor, pero son dos sistemas
   de secretos distintos que no se leen entre sí:

   - **La app (Next.js)**, para el buscador de instrumentos (`/api/instruments/search`) y el
     precio en vivo (`/api/prices`): en `.env.local` para desarrollo, o como variable de
     entorno en tu plataforma de deploy (Vercel u otra) — mismo lugar que
     `NEXT_PUBLIC_SUPABASE_URL`.

     ```bash
     # .env.local
     FINNHUB_API_KEY=tu_key_de_finnhub
     ```

   - **La Edge Function `daily-price-sync`**, que corre en Deno y no lee `.env.local` —
     necesita su propio secret de Supabase:

     ```bash
     supabase secrets set FINNHUB_API_KEY=tu_key_de_finnhub
     ```

     Si todavía no desplegaste la función (paso 5 de la § 1 de arriba), hacelo primero:
     `supabase functions deploy daily-price-sync`.

3. **Verificá que funciona** sin esperar al cron diario: entrá a Inversiones → cualquier
   portfolio → "Registrar operación" → buscador de instrumento, y escribí un ticker de EE.UU.
   que Data912 no tiene (por ejemplo `MSFT` o `SPY`). Si aparece en los resultados, la key de
   la app está bien cargada. El precio en vivo del detalle de una posición ya existente
   (botón "Actualizar") confirma lo mismo del lado de `/api/prices`.

4. **Qué pasa si te olvidás de un lugar o no configurás nada de esto**: ningún error visible.
   Sin la key de la app, el buscador y el precio en vivo simplemente no traen resultados de
   Finnhub — Data912/CoinGecko siguen funcionando. Sin el secret de la Edge Function, el cron
   diario de precios sigue actualizando todo lo demás y las posiciones en NYSE/NASDAQ quedan
   con el precio manual o el último conocido, sin romper nada. `createFinnhubProvider()`/
   `searchFinnhubInstruments()` (`src/lib/prices/providers/finnhub.ts`) están escritos para
   devolver vacío, nunca para tirar una excepción, cuando falta la key.

## 3. Desarrollo local

```bash
pnpm install
pnpm dev
```

Abre en `http://localhost:3000`. Supabase se usa contra
tu proyecto remoto (local o cloud), enlazado con `supabase link`.

### Dos proyectos: producción y TEST

Si la app ya tiene datos reales, desarrollá contra un **segundo proyecto de Supabase** (TEST) y
dejá el de producción solo para la app publicada:

| | Producción | TEST |
| --- | --- | --- |
| Quién lo usa | La app publicada | `pnpm dev`, los previews y los tests |
| `NEXT_PUBLIC_PERZE_ENV` | sin definir | `dev` |
| Migraciones | `pnpm db:push:prod` (dry-run y confirmación con el ref) | `pnpm db:push` |
| Datos | Reales | Ficticios, con `pnpm db:seed` |

- Enlazá el repo a TEST (`supabase link --project-ref TU_REF_DE_TEST`) y poné en `.env.local` la URL y la
  publishable key de TEST.
- Poné el ref de producción en `SUPABASE_PROD_PROJECT_REF`. Con eso, `db:push`, `db:test`, `db:seed` y
  `db:reset` se niegan a correr si el proyecto enlazado es el de producción. `db:push:prod` es el único
  camino a producción: muestra un dry-run y pide escribir el ref para confirmar.
- Con `NEXT_PUBLIC_PERZE_ENV=dev` la app muestra una franja ámbar "TEST · datos de prueba", el prefijo
  `TEST ·` en el título y su propio ícono y manifest, para no confundirla nunca con producción.
- `pnpm db:test` corre los tests pgTAP de `supabase/tests/database/` contra TEST.
- Con `SUPABASE_TEST_PROJECT_REF` en `.env.local`, una copia nueva del repo (un worktree, una corrida
  automatizada) que todavía no está enlazada se enlaza sola a TEST la primera vez que corre un `pnpm db:*`.
  Si ese ref es el de producción, se niega.
- `pnpm db:seed` carga usuarios y datos ficticios (`supabase/seed/test-data.sql`). La contraseña de esos
  usuarios sale de `PERZE_TEST_PASSWORD` en `.env.local`. Solo con `pnpm dev` contra TEST, `/onboarding`
  muestra un login con contraseña para entrar con ellos. Un build nunca lo incluye.

## 4. Deploy en producción

### Vercel (o cualquier plataforma que soporte Next.js)

Conectá el repo, configurá las mismas variables de entorno de `.env.example` en el dashboard
de la plataforma, y deployá. `pnpm build && pnpm start` es el comando estándar.

Si usás dos proyectos de Supabase, separá los entornos de Vercel:

- **Production:** URL y publishable key de producción, sin `NEXT_PUBLIC_PERZE_ENV`.
- **Preview:** URL y publishable key de TEST, más `NEXT_PUBLIC_PERZE_ENV=dev`. Así cada preview
  de una rama muestra la franja TEST y nunca escribe en la base real. Dejá también acá
  `RESEND_API_KEY` y `EMAIL_FROM`: el ingreso por código de email los necesita.

### Login con Google con tu propio dominio

Con `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (secretos de servidor, un cliente OAuth de Google por
entorno), Google muestra tu dominio en vez de `<ref>.supabase.co`. Sin ellas, el login cae al flujo
de Supabase, que sigue funcionando. TEST puede tener un dominio fijo (por ejemplo
`test.perze.tortolani.cc`, asignado a la rama `test` en Vercel) con su propio cliente de Google y
`NEXT_PUBLIC_SITE_URL` apuntando a ese dominio; los previews de cada PR (`*.vercel.app`) no llevan
las dos variables. El checklist por entorno (Google Cloud, Supabase, Vercel, DNS) está en
[`docs/mejora-auth-oauth-y-email.md`](mejora-auth-oauth-y-email.md) § 2.1.

## 5. Datos de ejemplo

Para producción no hay seed: el onboarding (`/onboarding`) te lleva por el flujo real de
creación del primer household y la primera cuenta. Para un proyecto TEST, `pnpm db:seed` carga
usuarios y datos ficticios (ver "Dos proyectos: producción y TEST"). Si querés
explorar la app con datos de prueba antes de cargar los tuyos, `/onboarding` ofrece un atajo
para sembrar un household de demostración (sin datos personales, ver
`src/lib/seed/demo-household.ts`).

## Preguntas frecuentes

**¿Puedo usar mi propia moneda/país?** Sí — `currencies`/`countries`/`institutions` son
catálogos globales sembrados por migración, pero cualquier household puede clonar y
personalizar una fila (ver el patrón "copy-on-write" en `docs/01-arquitectura-datos.md` § 3).

**¿Qué pasa con mis datos si dejo de pagar Supabase / apago el servidor?** Los datos viven
primero en tu dispositivo (IndexedDB, vía Dexie) y se sincronizan con tu proyecto de Supabase.
Podés exportar un backup completo en JSON en cualquier momento desde
**Más → Exportar y backup**.
