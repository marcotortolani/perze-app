# Changelog

Todos los cambios notables de este proyecto están documentados en este archivo.

Formato basado en [Keep a Changelog](https://keepachangelog.com/es/1.0.0/).

---

## [0.67.1] — 2026-12-29

### Sincronización, home e íconos más livianos

- **`pull.ts` / `invalidate-after-pull.ts`**: el solape de 5 s del watermark volvía a bajar el
  último movimiento en cada ciclo de 30 s y lo contaba como novedad, así que se invalidaba casi
  todo el caché aunque nadie hubiera cambiado nada. Ahora cada fila se compara por contenido, y cada pestaña
  recuerda lo último que vio (Dexie es compartida entre pestañas; el caché de queries, no). Eso
  también detecta cambios que antes solo se veían de rebote: saldos, tags, comercios, miembros y
  operaciones de inversión. Sin novedades se siguen refrescando las lecturas directas al servidor y
  las cotizaciones; si el pull falla a mitad de camino, se refresca lo local.
- **`home-data.tsx`**: la tendencia de 14 días formateaba dos fechas por movimiento y por día; ahora
  las calcula una vez por día.
- **`phosphor-weights-loader.mjs`**: cada ícono viajaba en seis pesos y la app usa tres. El loader
  saca los otros en el build: unos 67 KB gz menos de JavaScript en todas las rutas. Falla el build
  si el paquete cambia de formato.

---

## [0.67.0] — 2026-12-29

### Spike: ajuste de la cotización según las tasas reales (#054)

Solo documentación: sin cambios en la app, migración ni dependencias.

- **`docs/spike-ajuste-cotizacion.md`**: propone un factor por par y tipo de cuenta (mediana de los últimos 5 días con tasa real, desde 3 que coincidan), dónde se guarda, cómo se muestra y se apaga. Marco elige el modelo antes de implementar.
- **`docs/spike-ajuste-cotizacion/simular.mjs`**: simulación con datos sintéticos y semilla fija que respalda el mínimo de datos y la mediana.

### Resolver la cotización original → cuenta desde el detalle, y el mail con el mismo criterio (#055)

Sin migración ni dependencias nuevas. **La Edge Function `monthly-summary` la despliega Marco** (`supabase functions deploy monthly-summary`); el orden con el deploy de la web no importa.

- **Problema**: un gasto en otra moneda sin tasa quedaba con `amount` en 0 y `originalRate` null, y el detalle no ofrecía cómo resolverlo: "Resolver tipo de cambio" solo cubre cuenta → base.
- **`resolvePendingCaptureFx`**: escribe `originalRate`, recalcula `amount` y, si `fxRate` ya estaba congelado, `amountBase`. Va por `transactionsRepo.update` (saldo y outbox). Nunca pisa un `originalRate` y rechaza una tasa que deje el monto en 0. Solo gastos e ingresos.
- **`ResolveCaptureFxSheet`** en el detalle: tasa del día del movimiento (la de tarjeta si la cuenta es una tarjeta), en las dos direcciones y con el monto resultante a la vista. Sin cotización arranca en 0, nunca en 1. Con Deshacer.
- **Mail del resumen mensual y anual**: las capturas sin tasa quedan fuera de los totales y entran en el conteo de excluidos. La Edge Function las lee aparte y completa las filas de `summary_transactions` (`_shared/summary-captures.ts`); la RPC no cambia. Cierra `TODO(#053-mail)`.
- **Tests**: unitarios en bigint del monto, el saldo y el deshacer; del emparejado y de la ruta del mail; e2e `resolve-capture-fx.spec.ts` en demo.

### Las ramas retomadas se ponen al día antes de entregar (#144)

Sin migración ni dependencias nuevas.

- **`CLAUDE.md`**: la rama se mergea con su base antes de empezar y antes de entregar. Los PR 29 y 30 salieron con conflictos porque sus ramas eran del 23 y 24 de diciembre: se retomaron el 28 sin traer `test`, así que todavía tenían la regla vieja de editar la versión y los changelogs.
- **`AGENTS.md`**: apunta a `CLAUDE.md`. Los agentes que solo cargan `AGENTS.md` no veían las reglas del proyecto, incluida la de `changes/`.

---

## [0.66.4] — 2026-12-28

### `Modal` no falla al renderizar en el servidor y los e2e vuelven a pasar

Sin migración ni dependencias nuevas.

- **`src/components/modal.tsx`**: Next renderiza también en el servidor las rutas interceptadas (`/add`, `/accounts/new`), y ahí `document.body` no existe: el render fallaba con `document is not defined`. Ahora devuelve `null` sin DOM, igual que `Overlay`.
- **`e2e/modal-portal-orphan.spec.ts`**: la pastilla de avisos de Next en desarrollo tapaba el tab "Movim." y el test fallaba siempre. Se oculta en ese test; el click sigue siendo real, que es lo que detecta un overlay huérfano.
- **`playwright.config.ts`**: el proyecto PWA compila con `pnpm build`, que también genera `public/sw.js`. Con `next build` los tests usaban un service worker viejo y fallaban los cuatro.
- **`e2e/pwa-offline-add.spec.ts`**: la cuenta se elige dentro del panel; el selector encontraba primero el botón de atrás.

---

## [0.66.3] — 2026-12-28

### Un archivo de cambios por PR

Sin migración ni dependencias nuevas.

- **`changes/`**: cada PR deja su entrada en un archivo propio. Ya no edita la versión ni los changelogs, que eran la causa de 10 de los últimos 11 merges con conflictos.
- **`pnpm release`** (`scripts/release.mjs`): junta los archivos pendientes en una versión, escribe los dos changelogs y los borra. No commitea.

---

## [0.66.2] — 2026-12-28

### Los sheets toman el foco al abrir (#131)

Sin migración ni dependencias nuevas.

- **Problema**: al abrir un `Sheet` u `Overlay` desde cerrado, el efecto de foco corría antes de que el panel existiera; sin un `autoFocus` adentro, el foco quedaba en el botón que lo abrió.
- **`Overlay`**: el foco va al panel cuando termina de montarse y vuelve al disparador al cerrar. Un `autoFocus` del contenido se respeta. Antes, un sheet montado ya abierto enfocaba su primer botón; ahora también enfoca el panel, igual que `Modal`.
- **Misma causa**: el ciclo de Tab dentro del sheet y el teclado físico de un `Keypad` dentro de un sheet no funcionaban, y ahora sí.
- **`tabbable.ts`**: `tabbableIn` sale de `modal.tsx` y lo comparten `Modal` y `Overlay`.

---

## [0.66.1] — 2026-12-28

### Avisos detrás del notch en iPhone

Sin migración ni dependencias nuevas.

- **`src/components/ui/sonner.tsx`**: el `<Toaster>` global suma `--safe-top` al margen superior (`offset` y `mobileOffset`). Con `viewportFit: "cover"`, el margen fijo de sonner dejaba los avisos debajo de la barra de estado, y "Actualizar" no se podía tocar. Sin notch la posición no cambia.

---

## [0.66.0] — 2026-12-28

### Vista "Por categoría" en Movimientos (#133)

Sin migración ni dependencias nuevas.

- **Chip "Por categoría"** junto a Calendario e Historial (`?view=categories`): donut de las 5 mayores más "Otros", tabla y ranking de todas las categorías padre con monto y porcentaje. Respeta los filtros activos y el rango de fecha de la lista.
- **Foco** (`?cat=` / `?sub=`): al tocar una categoría la lista se filtra y el panel muestra sus subcategorías; queda como chip removible al cerrar. Abrir Calendario o Historial lo quita.
- **Solo gasto**: los movimientos sin cotización quedan fuera de los montos, con su conteo visible. Necesita un período cerrado.
- **`category-breakdown.ts`** (agregado sobre `expenseByCategory`, cuyos límites de fecha pasan a ser opcionales) y **`effective-date-range.ts`** (el rango de la lista, ahora compartido con el panel).

---

## [0.65.1] — 2026-12-28

### Migraciones 110 a 113 aplicadas en producción

Sin cambios de código. Marco aplicó `transactions_draft`, `wallet_capture`, `capture_draft` y `recurring_fx_preference` con `pnpm db:push:prod`; verificado en solo lectura: producción y TEST tienen las mismas 113 migraciones.

- **`supabase/MIGRACIONES.md`**: filas 110 a 113 con ✅ en producción, entrada nueva en Verificaciones y Pendientes vacía.

---

## [0.65.0] — 2026-12-22

### "Nueva cuenta": descartar con deshacer (#136)

Sin migración ni dependencias nuevas.

- **Esc y la X con campos tocados** cierran, muestran "Borrador descartado · Deshacer" y Deshacer reabre `/accounts/new` en el paso de detalles con los datos. Vale para la ventana de desktop, el modal de mobile y la pantalla completa. Editar una cuenta no cambia.
- **`account-draft.ts`**: `AccountDraft`, su estado inicial, `isAccountDraftDirty` y `accountDismissPolicy` (la réplica de `capture-dismiss`). "Tocado" ya no depende del paso: volver a la lista de tipos no hace que el click afuera tire lo tipeado.
- **`src/lib/discarded-draft.ts`**: el borrador descartado en memoria pasa a ser un slot genérico (`createDiscardedDraftSlot`), uno por flujo; la captura lo usa sin cambiar de comportamiento.

---

## [0.64.0] — 2026-12-22

### Riel de navegación y split desde 1024 px (#135)

Sin migración de Supabase ni dependencias nuevas.

- **Problema**: entre 1024 y 1279 px la lista quedaba en unos 364 px y el detalle se abría como ventana.
- **`Sidebar rail`**: riel de íconos de 72 px (`--sidebar-rail-width`) con tooltips y foco visible; se expande por encima del contenido y se cierra con Escape, click afuera, al salir el foco o al navegar.
- **Cortes**: `SPLIT_BREAKPOINT` pasa a 1024; `WIDE_BREAKPOINT` (1280) conserva la sidebar completa y el home en dos columnas. `Modal` en ventana queda solo para los flujos.
- **`MasterDetailSplit`**: lista ≥ 360 px y detalle ≥ 480 px; desde 1280 la geometría no cambia.
- **Listas angostas**: debajo de 1280, el botón "Pagar" de Facturación va debajo de la fila y la lista de usuarios con detalle abierto usa tarjetas.
- **Íconos**: "Tipos de cambio" (monedas) y "Reglas" (rayo) dejan de compartir ícono con "Recurrentes".

---

## [0.63.4] — 2026-12-21

### El cron de recurrentes respeta la cotización preferida del hogar (#059)

Migración `20261221090000_recurring_fx_preference` (aplicada en TEST; en producción la aplica Marco, después de `20261211090000`, `20261212090000` y `20261219090000`). Sin cambios de tablas, RLS ni dependencias.

- **`materialize_recurring_transactions()`**: sin override manual, las dos conversiones (regla → cuenta y cuenta → base) prefieren la fila de `fx_rates` que coincide con el `preferred_provider`/`preferred_quote_kind` del par en `household_fx_preferences`, aunque haya otra variante más reciente: la misma preferencia que ya usan el cliente y `/api/fx`. Sin preferencia, o sin filas de esa variante hasta ese día, sigue tomando la más reciente. Los movimientos ya cargados no se recalculan.
- **`supabase/MIGRACIONES.md`**: las filas 110 a 113 estaban marcadas en la columna de producción; están aplicadas solo en TEST.
- Test pgTAP `44_recurring_fx_preference.sql` (15 casos). Suite pgTAP completa en verde en TEST.

---

## [0.63.3] — 2026-12-21

### Saldo insuficiente con salida en transferencias, pago de tarjeta y gasto sin cotización (#057)

Sin cambios de esquema ni dependencias.

- **Captura**: las transferencias desde una cuenta de liquidez sin saldo muestran `FundsShortfallNotice` (Cargar ingreso, Ajustar saldo, Usar otra cuenta, nunca el destino) en vez de la línea crítica. "Usar {cuenta}" conserva la moneda del monto y el destino. La edición de un movimiento sigue igual y los pasivos pueden seguir en negativo.
- **`PayCardSheet`**: mismo aviso y salidas; "Cargar ingreso" abre `/add` precargado (`prefillAccountId`). La cuenta de origen se deriva por id (tras ajustar el saldo se ve el nuevo).
- **Sin cotización** (nunca rate 1): con saldo <= 0 se bloquea; con saldo positivo no se bloquea y el aviso propone cargar la tasa o usar otra cuenta.
- **Arreglos**: una transferencia tipeada en otra moneda que la del origen ahora se convierte para el chequeo de saldo; en `PayCardSheet`, confirmar mientras se edita el monto de origen guardaba con la tasa sugerida en vez de la tipeada. El teclado de tasa sin cotización arrancaba en 1: ahora arranca vacío, muestra "1 USD =" y ancla en USD si participa.

---

## [0.63.2] — 2026-12-22

### Cuentas: reordenar manteniendo presionada la fila, sin asa (#137)

Sin migración ni dependencias nuevas. No cambia el modelo ni el `sortOrder` persistido.

- **Problema**: a 375 el asa y el chevron se comían el ancho de la fila: nombres cortados y subtítulo en dos o tres líneas.
- **`SortableAccountGroup`** (local de `/accounts`): mantener presionado 400 ms levanta la fila (escala, sombra y vibración si existe) y arrastrar la mueve, con touch y con mouse, en la lista y en la grilla de escritorio. Moverse más de 8 px antes es scroll. Va con pointer events propios: `@dnd-kit` sigue restringido por lint al editor del home. No hay auto-scroll al arrastrar hasta el borde.
- **Alternativa sin arrastre**: en la lista, mantener presionado y soltar sin mover abre un menú con "Mover hacia arriba / abajo"; el mismo menú tiene un botón por fila para teclado y lector de pantalla, visible solo con foco. En la grilla siguen las flechas, y un click lento en ellas no levanta la tarjeta.
- **`ListRow`** suma `maxLines` (opcional; sin él nada cambia). Las filas de Cuentas usan dos líneas con elipsis para el nombre y el subtítulo, y pierden el chevron.
- **`useReorderAccounts`** (reemplaza a `reorderAccounts` de la pantalla): actualiza el caché antes de escribir, así la fila no vuelve a su lugar viejo al soltarla.
- **Tests**: unitarios de `reorderedSortOrders`, `closestSlot` y `slotOffset`; e2e `accounts-reorder.spec.ts` en demo.

---

## [0.63.1] — 2026-12-21

### El cliente conoce los overrides generales de tasa ya cerrados (#060)

Sin migración de Supabase ni dependencias nuevas. Dexie pasa a la versión 15 (tabla nueva, sin transformar datos).

- **Problema**: el cliente sincronizaba solo los overrides generales abiertos. Una carga retroactiva dentro de la vigencia de uno ya cerrado congelaba la cotización de la API en el dispositivo y la del override en el cron.
- **`fxOverridesRepo.listGeneralSince`** (reemplaza a `listActive`): trae en una consulta los abiertos y los cerrados que rigieron dentro de la ventana de 62 días del cron, sin los anulados.
- **`fxClosedOverrides`** (Dexie): los cerrados con `validFrom`/`validTo`, aparte de `fxRates`. `syncFromServer` los reemplaza enteros y el vaciado del hogar los borra.
- **`fxRepo.getManualOverride`** los suma a los abiertos y elige con `pickOverride`, la misma regla que `fx_override_rate`.

---

## [0.63.0] — 2026-12-19

### Token personal y endpoint de captura (#088)

Toca esquema y auth: migración `20261219090000_capture_draft` (sin aplicar; depende de `20261212090000_wallet_capture` del #089; la aplica Marco). Sin dependencias nuevas. Decisión de Marco: "Adaptar #13 sobre el modelo del #11": el token y su tabla son los del atajo de Wallet, sin segundo gestor de tokens.

- **Esquema**: `capture_tokens` (la del #089) suma `window_started_at` y `window_count` para el rate limit (30 por minuto por token, ventana fija con lock de fila). RPC `capture_draft` (SECURITY DEFINER, `anon`, la única puerta del endpoint): valida el token con su hash, que el dueño siga con escritura en el hogar, el payload y la cuenta (mismo hogar, visible, no `payable`), e inserta un gasto `status = 'draft'`. Sin `account_id`: la cuenta por defecto del token si es de esa moneda; si no, la última usada en esa moneda. Rollback documentado en la migración; test pgTAP `43_capture_draft.sql`.
- **`POST /api/capture`** (`Authorization: Bearer perze_…`, el mismo token del atajo): `{amount, currency, merchant, date?, account_id?, source?}` → 201 `{id}`; 400 payload malo, 401 sin token / inválido / revocado, 403 cuenta de otro hogar, 422 rechazo de la RPC (moneda distinta de la cuenta, sin cuenta en esa moneda), 429 con `Retry-After`. Sin service role y sin lectura de datos.
- **Tests pgTAP**: se corrigen dos fixtures de `42_wallet_capture.sql` (#089) que fallaban en TEST: el mapeo a una cuenta privada lo crea su dueña (la policy de INSERT consulta `accounts` con su RLS) y `confdeltype` se castea a `text` (`text || "char"` es ambiguo). La migración del #089 no cambia. Aplicadas en TEST `20261211090000`, `20261212090000` y `20261219090000`; suite pgTAP completa en verde.
- **UI**: sin cambios; el token se crea y revoca en Más › Atajo de Apple Pay (se saca la sección "Tokens de captura" de Seguridad).

---

## [0.62.0] — 2026-12-18

### Atajo de iOS: gastos de Apple Pay automáticos (#089)

Toca esquema, RLS y auth: migración `20261212090000_wallet_capture` (sin aplicar; la aplica Marco). Plan aprobado en la tarjeta. Sin dependencias nuevas.

- **Esquema**: `capture_tokens` (solo el hash sha256 del token personal, uno activo por perfil y hogar, RPC `create_capture_token`/`revoke_capture_token`), `wallet_card_accounts` (tarjeta de Wallet → cuenta, RLS por miembros activos) y `notification_preferences.draft_received`. Rollback documentado en la migración.
- **RPC `capture_wallet_expense`** (SECURITY DEFINER, `anon`): valida el token, elige la cuenta por tarjeta o la cuenta por defecto (visible para el dueño del token, no archivada ni borrada; si no hay ninguna, error `P0002`), exige un rol que escribe (un `viewer` no crea ni usa tokens), inserta un borrador `source='shortcut'` y manda el push `draft_received` por `send-push`. Sin secret key en Next.
- **`POST /api/capture/wallet`** con `Authorization: Bearer`: normaliza el monto como lo entrega Wallet (`$1.234,56`, `US$12.50`, `12,5 €`) sin floats. Rechaza montos mal formados o negativos (422) y responde 409 `NO_ACCOUNT` cuando no hay cuenta disponible.
- **Más → Atajo de Apple Pay**: generar/revocar token, URL del endpoint, mapeo de tarjetas, guía paso a paso ES/EN/PT y botón de atajo descargable cuando haya link de iCloud. Toggle "Entró un gasto" en Notificaciones.
- Test pgTAP `42_wallet_capture.sql` (sin correr: requiere el link a TEST).

---

## [0.61.0] — 2026-12-18

### Login con Google con dominio propio

Sin cambios de esquema ni dependencias. Toca auth: revisar el flujo antes de mergear.

- **`/auth/google/start` y `/auth/google/callback`**: code flow propio contra Google, así la pantalla de Google y el callback muestran `perze.tortolani.cc` (o `test.perze.tortolani.cc`) en vez de `<ref>.supabase.co`, sin el add-on pago de Supabase. `state` + nonce (SHA-256 hacia Google, crudo hacia Supabase) + `next` viajan en una cookie httpOnly de 10 min acotada a `/auth/google`; el callback compara `state` en tiempo constante, canjea el `code` por un `id_token` y abre la sesión con `signInWithIdToken`. Cualquier fallo vuelve a `/onboarding?error=link_invalido`; `next` pasa por `safeNextPath`.
- **Fallback**: sin `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (previews `*.vercel.app`, self-host sin configurar) el botón sigue usando `signInWithOAuth` de Supabase. Las dos variables son opcionales y solo de servidor (`src/env.ts`).
- **`proxy.ts`**: el reenvío de `?code=` a `/auth/callback` (B12) ahora excluye `/auth/google/*`, donde el `code` es el de Google (`shouldForwardToAuthCallback`).
- **`supabase/config.toml`**: `[auth.external.google]` con variables de entorno y `skip_nonce_check = false`; `https://test.perze.tortolani.cc/**` en `additional_redirect_urls`.
- Docs: checklist por entorno (Google Cloud, Supabase, Vercel, DNS) en `docs/mejora-auth-oauth-y-email.md` § 2.1 y `docs/self-hosting.md`.
- Tests: `google-oauth.test.ts`, `callback/route.test.ts`, `start/route.test.ts`, `has-auth-callback-params.test.ts`.

---

## [0.60.4] — 2026-12-18

### Modo TEST: look de cinta de peligro amarillo/negro (#096)

Solo con `NEXT_PUBLIC_PERZE_ENV=dev`; producción no cambia. Sin cambios de esquema, RLS, auth ni dependencias (usa `sharp`, que ya estaba).

- **Ícono**: `public/icons/icon-test.svg` pasa a ser franjas diagonales amarillo/negro a sangre con una placa amarilla y la Z de PERZE (legible a 48 px; placa y Z dentro de la zona segura maskable). `scripts/generate-test-icons.mjs` genera de ahí `icon-test-{192,512}.png`, `icon-test-{192,512}-maskable.png` y `apple-touch-icon-test.png` (180).
- **Manifest y layout**: en TEST el manifest lista los PNG any + maskable (más el SVG) y `background_color` (splash de Android) amarillo; el layout usa el apple-touch-icon PNG (antes apuntaba al SVG, que iOS no lee).
- **Detalle al abrir la app**: además de la franja superior, `TestModeBand` dibuja un filo de cinta de 6 px al borde inferior (`pointer-events: none`, `aria-hidden`, sin animación).
- **Splash y favicon (T2)**: en TEST los 16 `apple-touch-startup-image` de iOS pasan a `public/splash/test/<dispositivo>.png` (fondo amarillo como el splash de Android, cinta arriba y abajo, ícono al centro; una sola variante, sin dark/light); el favicon es `icons/favicon-test.ico` (16/32/48) + el SVG; el shortcut de captura usa íconos de la cinta (`shortcut-test-96.png`). Todo sale de `icon-test.svg` con `scripts/generate-test-icons.mjs`. Producción conserva sus splash, favicon y shortcut.
- Tests: `manifest.test.ts`, `layout.test.tsx`, `test-mode-band.test.tsx` (TEST vs. producción).

---

## [0.60.3] — 2026-12-18

### `pnpm db:*` en copias nuevas del repo

- Con `SUPABASE_TEST_PROJECT_REF` en `.env.local`, una copia sin `supabase/.temp` (worktree, corrida de la factory) se enlaza sola a TEST antes de correr; si ese ref es el de producción, se niega.
- `pnpm db:test <n>` con un número que no corresponde a ningún archivo lo dice claro, en vez de "error al ejecutar" con `<n>*`.

## [0.60.2] — 2026-12-18

### Sin Docker

- Se sacan `Dockerfile`, `docker-compose.yml` y `.dockerignore`: perze no se deploya con Docker (se deploya en Vercel). `docs/self-hosting.md` y `docs/00-producto.md` dejan de ofrecerlo.

## [0.60.0] — 2026-12-11

### Voz multi-gasto: varios gastos en una frase (#085)

Sin cambios de esquema, RLS, auth ni dependencias. Sin IA: parser de reglas.

- **`parseVoiceExpenses`** (`parse-voice.ts`): parte la frase en gastos por "y/e/and", coma, "después/then/depois" y "también/also/também" (ES/EN/PT); un tramo sin monto se une al vecino. Reconoce la cuenta por su nombre ("con la Visa"); si la frase nombra una sola cuenta, vale para todos los gastos. Con un solo gasto devuelve `[]` y la captura sigue como antes.
- **`VoiceExpenseList`**: lista de borradores en el sheet de voz con monto, comercio, categoría y cuenta editables; "Guardar N" se habilita cuando cada gasto tiene monto, categoría y cuenta, y frena si el lote deja una cuenta sin saldo.
- **`saveVoiceBatch`** (`voice-batch.ts`): guarda el lote en orden y, si uno falla, borra los ya guardados. Un toast "N gastos guardados" con Deshacer borra el lote entero.
- Tests: casos multi-gasto ES/EN/PT en `parse-voice.test.ts`, `voice-batch.test.ts`, `VoiceCaptureSheet.test.tsx` y e2e `voice-multi-expense.spec.ts` (modo demo, con capturas 375×812 y 1440×900).

---

## [0.59.0] — 2026-12-11

### Bandeja "Por revisar" para movimientos que entran solos (#087)

Toca esquema: migración `20261211090000_transactions_draft` (sin aplicar; la aplica Marco). RLS sin cambios. Sin dependencias nuevas.

- **Esquema**: `transactions.status` acepta `'draft'`; `transactions.source` suma `'shortcut'`, `'ocr'` y `'mcp'`. Trigger `transactions_draft_guard`: un movimiento confirmado no vuelve a borrador. Rollback documentado en la migración.
- **Un borrador no cuenta** en saldos (`recompute_account_balance` y el saldo optimista de Dexie), resúmenes por mail ni alertas de presupuesto, ni en nada que derive de `transactionsRepo.list()`, hasta confirmarse.
- **Bandeja `/transactions/review`** con Confirmar, Editar y Descartar (con deshacer); píldora "N por revisar" en el home y en Movimientos; el detalle de un borrador muestra "Por revisar" y Confirmar.
- **Demo**: el hogar de ejemplo trae un borrador.
- Test pgTAP `41_transactions_draft.sql` (sin correr: requiere el link a TEST).

---

## [0.58.58] — 2026-12-10

### Test pgTAP 39 independiente del TimeZone de la sesión

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Solo un test. Observación R3-001 de la revisión del rango publicado en 0.58.57.

- **`39_recurring_archived_guard.sql`**: las fechas se anclan a `(now() AT TIME ZONE 'UTC')::date` en vez de `current_date`, que es el corte del guard desde `20261210100000`. La sesión corre con `SET LOCAL timezone = 'Pacific/Kiritimati'` para fijarlo: con `current_date` fallaba el caso "mismo día del archivado" (9/10); ahora 10/10, y `40` sigue 6/6.

---

## [0.58.57] — 2026-12-10

### `20261210100000_recurring_archived_guard_scope` aplicada en producción

Sin cambios de código. Marco aplicó la migración de 0.58.56 con `pnpm db:push:prod`; verificado en solo lectura: producción y TEST tienen las mismas 109 migraciones y `guard_recurring_archived_insert()` filtra por hogar y corta en UTC.

- **`supabase/MIGRACIONES.md`**: fila 109 con ✅ en producción, entrada en Verificaciones y Pendientes vacía.

---

## [0.58.56] — 2026-12-10

### Guard de recurrentes archivadas: scope por hogar y corte en UTC

Migración de corrección `20261210100000_recurring_archived_guard_scope.sql`, aplicada solo en TEST; en producción la aplica Marco (`pnpm db:push:prod`). `20261210090000` no se toca. Spec: `odd/tasks/recurrente-archivada.md` (T4, S7-S8). Seguimiento de la revisión de 0.58.53 (R1, R4-002).

- **`guard_recurring_archived_insert()`** (`CREATE OR REPLACE`, trigger sin cambios): busca la regla con `household_id = NEW.household_id` (una función `SECURITY DEFINER` ya no revela si una regla de otro hogar está archivada); el DETAIL ya no incluye la fecha de archivado; el corte es `(archived_at AT TIME ZONE 'UTC')::date`, igual que el `current_date` UTC del cron, sin depender del TimeZone de la sesión. Queda aceptado el borde de un día para archivados de noche en UTC-3 (S1 ya evita el camino del dispositivo viejo). `PZ001`, mensaje, `search_path = ''` y REVOKE iguales.
- **`supabase/MIGRACIONES.md`**: fila 109 (✅ TEST, — producción) y entrada en Pendientes.
- Tests: pgTAP `40_recurring_archived_guard_scope` (6: misma regla del hogar sigue rechazada, DETAIL sin fecha, regla de otro hogar no bloquea, sesión en `Pacific/Kiritimati` usa el día UTC, día del archivado entra, sin EXECUTE para anon/authenticated); `39` sigue 10/10.

---

## [0.58.55] — 2026-12-10

### El cliente descarta al primer intento un movimiento recurrente rechazado con `PZ001`

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Spec: `odd/tasks/recurrente-archivada.md` (T3, S6). Seguimiento de la revisión de 0.58.53 (R3, R4-001).

- **`syncOne`** (`sync-worker.ts`): si el insert de un movimiento con `recurringId` vuelve con `PZ001` (regla archivada, trigger `guard_recurring_archived_insert`), descarta el movimiento local con `transactionsRepo.discardLocal` (revierte su efecto en el saldo) y la entrada sale del outbox, igual que la carrera 23505 de recurrentes. Antes reintentaba con backoff ~10 min hasta `dead`. Otro `PZ001` u otros códigos siguen el camino de siempre.
- Límite conocido, igual que en 23505: si el movimiento se editó offline, las entradas posteriores del outbox para él no se limpian.
- Tests (`sync-worker-recurring-archived.test.ts`, nuevo): `PZ001` descarta y restaura el saldo en un drain; un error genérico sigue en `failed` con backoff; la carrera 23505 de recurrentes sigue descartando.

---

## [0.58.54] — 2026-12-10

### `20261210090000_recurring_archived_guard` aplicada en producción

Sin cambios de código. Marco aplicó la migración de 0.58.53 con `pnpm db:push:prod`; verificado en solo lectura: producción y TEST tienen las mismas 108 migraciones, el trigger `transactions_recurring_archived_guard` existe y `dispatch_due_notifications()` filtra `archived_at IS NULL` en los dos.

- **`supabase/MIGRACIONES.md`**: fila 108 con ✅ en producción, entrada nueva en Verificaciones y Pendientes vacía.

---

## [0.58.53] — 2026-12-10

### Recurrente archivada: control en el servidor y push diario

Migración nueva `20261210090000_recurring_archived_guard.sql`, aplicada solo en TEST; en producción la aplica Marco (`pnpm db:push:prod`). Sin cambios de RLS, auth ni dependencias. Spec: `odd/tasks/recurrente-archivada.md` (T2, S3-S5).

- **`guard_recurring_archived_insert()`** + trigger `transactions_recurring_archived_guard` (`BEFORE INSERT`): rechaza con `PZ001` un movimiento `source='recurring'` cuya regla está archivada y cuya `recurring_occurrence_date` es posterior a `archived_at::date`. Las ocurrencias del día del archivado o anteriores (dispositivo offline que sube tarde) siguen entrando; solo INSERT, así que el deshacer (soft-delete) no cambia. `SECURITY DEFINER`, `search_path = ''`, EXECUTE revocado.
- **`dispatch_due_notifications()`**: copia exacta de la versión de `20260815220000` con una sola línea nueva, `AND rr.archived_at IS NULL` en el bucle `recurring_reminders`.
- **Cliente ante `PZ001`**: sin manejo especial; el outbox reintenta con backoff y a los 8 intentos (~10 min) la entrada queda `dead` y el movimiento local en `rejected`. Con el fix de 0.58.52 el caso debería ser raro; queda como seguimiento descartarlo al primer intento.
- **`supabase/MIGRACIONES.md`**: fila 108 (✅ TEST, — producción) y entrada en Pendientes.
- Tests: pgTAP `39_recurring_archived_guard` (10 checks: rechazo como owner y como miembro, sin filas residuales, día del archivado y anterior entran, deshacer, regla activa, `source='manual'`, push solo para reglas activas). Suite completa verde en TEST.

---

## [0.58.52] — 2026-12-10

### Recurrente archivada que se vuelve a cargar: motor cliente y aviso

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Spec: `odd/tasks/recurrente-archivada.md` (T1, S1-S2).

Caso real: "Monotributo Pau" archivada el 2026-10-20 se materializó el 2026-12-10 (ocurrencia 2026-11-20) desde el dispositivo de otro miembro, que tenía en Dexie la regla sin archivar: el motor cliente corría antes del primer pull. El aviso "se cargó solo" lo anunció igual.

- **`useSyncActivityStore`**: `pulledHouseholdId` + `markPulled(householdId)`. `useSyncLoop` lo marca después de un `pullFromRemote` exitoso (y en demo local, sin pull que esperar).
- **`useRecurringMaterializer`**: solo corre cuando `pulledHouseholdId === household.id`. Sin pull (offline) no materializa en el cliente; lo cubre el cron del servidor. Throttle de una hora y `visibilitychange` sin cambios.
- **`selectRecurringAnnouncement`** (`lib/recurring/announce.ts`, nuevo): la selección del aviso excluye movimientos con `deletedAt` y los de reglas archivadas o ausentes en Dexie; el nombre del aviso sale de la misma selección.
- Tests: 9 de `announce`, 3 del hook (no materializa antes del pull, ni con el pull de otro hogar, ni al volver de background), y `useSyncLoop` marca el hogar solo con pull exitoso.

---

## [0.58.51] — 2026-12-10

### `MIGRACIONES.md`: aclara de dónde sale el token del CLI

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Solo documentación.

- La sección "Cómo verificar" nombraba un "token de acceso de PERZE" sin definirlo (observación R2-001 de la revisión de 0.58.50). Ahora dice que el CLI toma `SUPABASE_ACCESS_TOKEN` del archivo de entorno local del repo solo si corre desde la raíz, y que desde otra carpeta usa el token del llavero de macOS (otra cuenta) y falla con 403.

---

## [0.58.50] — 2026-12-10

### Registro de migraciones por entorno

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Solo documentación y un mensaje en el script de push.

- **Verificación (solo lectura)** de `supabase_migrations.schema_migrations` en producción y TEST: los dos tienen las mismas 107 migraciones, idénticas a `supabase/migrations/` (#098, #099 y #100 incluidas en producción). Conteos del esquema `public` iguales: 50 tablas, 71 funciones, 105 políticas RLS, 41 triggers y 13 jobs de `pg_cron`.
- **`supabase/MIGRACIONES.md`** nuevo: tabla de migraciones con una columna ✅ por entorno, la regla de actualizarlo cada vez que se aplica una migración, la consulta para verificarlo sin escribir nada y un historial de verificaciones.
- **`CLAUDE.md`** ("Cómo trabajar"): la misma regla, junto a la de migraciones append-only.
- **`scripts/db/push.sh`**: después de `pnpm db:push` y `pnpm db:push:prod` recuerda marcar el ✅ en la columna del entorno.

---

## [0.58.49] — 2026-12-09

### Botón al pie sin hueco cuando se oculta la barra (#138)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Solo mobile (en desktop `--chrome-bottom` vale 0).

- **`chrome-follow-bottom`** (`globals.css`): con la barra oculta subía solo `--safe-bottom` y conservaba el padding inferior de quien lo usa (26 px de despeje del FAB en "Nueva factura"), así que el botón quedaba ~26 px más alto que el margen y el scroller se veía por debajo. Ahora la traslación oculta es `--follow-gap − --screen-padding − --safe-bottom`: el botón apoya en el margen estándar de los flujos de pantalla completa (`--screen-padding` sobre la safe area), y un `::after` de alto `--chrome-bottom` pinta `--page` hasta el borde. Sigue siendo solo `transform`.
- **`--follow-gap`** nuevo: lo declara quien usa la utility, igual a su padding inferior. `InvoicesListContent` (26 px) y la barra de selección de `TransactionsListContent` (12 px; su `style` pasó a clases).
- **e2e** `tabbar-scroll`: "Nueva factura" queda a 20 px del borde con la barra oculta.

---

## [0.58.48] — 2026-12-09

### `Modal` como ventana centrada en desktop (#129)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Mobile y las rutas duras (`/add`, `/accounts/new` fuera del interceptor) no cambian.

- **`Modal`** (`components/modal.tsx`) desde `lg` (`useIsDesktop`): ventana centrada `min(560px, 100vw − 48px)`, scrim, `--radius-sheet`, `--shadow-sheet`, header de 56 px con X a la derecha, `z-index` 150 (debajo de `Overlay`), cuerpo con scroll interno, escala 0.96 → 1 + fundido en 240 ms (reducida: fundido de 120 ms; mínima: 0). Foco a la ventana, trap de Tab y Esc solo para la capa de arriba: entra a la pila de `Overlay` con el nuevo `registerOverlay` (así `isInTopLayer` sigue habilitando el teclado físico del keypad).
- **Props nuevas:** `height: "auto" | "fixed"` (`fixed` = `min(800px, 90dvh)`) y `onDismiss(source: "backdrop" | "esc" | "close") => "close" | "block"`. Sin `size`. `useModalWindow()` avisa a `ScreenShell` (ahora cliente; llena la ventana sin `min-height: 100svh`) y a los flujos que están en la ventana.
- **Captura** (`height="fixed"`): el click afuera nunca cierra; Esc o la X con borrador (`isDraftDirty`, contra el borrador inicial) cierran y muestran "Borrador descartado · Deshacer" (`showUndoToast`), que reabre `/add` con el borrador restaurado (`discarded-draft.ts`, vence a los 10 s; se aplica en el efecto de `pathname` porque `<Activity>` remonta el flujo al ocultar). Sin borrador, cierra directo. Keypad de 440 px como máximo; keypad y botón primario fijos al pie (`sticky`). La X y el "volver" internos de `CaptureFlow` dejan lugar a la X de `Modal`.
- **Nueva cuenta** (`height="fixed"`, título "Nueva cuenta" en el header, skeleton mientras carga el hogar): el click afuera no cierra si se tocó algún campo (firma de campos contra la inicial); Esc y X cierran sin toast. Botón de guardar `sticky`.
- **Detalles** (movimiento, cuenta, factura, usuario admin, inversiones): ventana solo entre 1024 y 1279 px (desde 1280 siguen en split), alto según contenido con tope 85dvh, los tres cierres cierran. Se pasan títulos nuevos (solo en desktop, para no tocar la cabecera mobile).
- **i18n:** `ds.modal.close`, `ds.modal.dialog`, `capture.draftDiscarded`, `transactions.detail.windowTitle` (es/en/pt).
- **Docs:** ficha de `Modal` en `contrato-componentes.md`; en `02-design-system.md` la sombra deja de ser exclusiva de sheets y FAB y se agrega la fila "Modal en desktop".
- **Ajustes de QA visual:** el trap de foco ignora controles deshabilitados / ocultos (con "Siguiente" deshabilitado Tab se escapaba al fondo); en la captura, con alto de pantalla ≤ 800 las teclas bajan a 56 px, se compactan los espacios (`.capture-window` en `globals.css`) y un fundido sobre el keypad fijo avisa que hay más para scrollear; el detalle de movimiento deja de topear a 420 px dentro de la ventana (queda a todo el ancho, como cuenta y factura).
- Tests: 6 de `Modal` en desktop (fuente del cierre, bloqueo con `"block"`, Esc con otra capa encima, trap de foco), política de cierre de la captura + deshacer, `isDraftDirty`.

## [0.58.47] — 2026-12-09

### Keypad y PinKeypad aceptan el teclado físico (#130)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias.

- **`useKeypadKeyboard`** (`design-system/money/`): un listener en `window` que llama a la misma `onKey` que el tap. Dígitos 0-9 (fila superior y numpad), Backspace, `,`/`.` → separador de Formato (`Keypad`) y Enter → `onSubmit` (nueva prop opcional de `Keypad`; el caller la pasa solo con la acción primaria habilitada). Esc queda para el contenedor.
- **Cuándo escucha:** keypad visible y en la capa de arriba (nuevo `isInTopLayer` en `Overlay`, sobre su pila de capas), foco fuera de input/textarea/select/contenteditable, sin meta/ctrl/alt. Con dos keypads visibles en la misma capa, solo el último montado. `preventDefault` en las teclas manejadas (evita re-tocar la tecla enfocada y el back con Backspace). Enter respeta un botón/link enfocado fuera del keypad.
- **`PinKeypad`:** dígitos y Backspace, sin auto-repeat; el `aria-live` no anuncia dígitos.
- **`KeypadKey`:** prop `flash` para el estado presionado ~100 ms.
- **Enter conectado en:** captura (`AmountStep`: toca Siguiente/Guardar), ajustar saldo y pagar tarjeta. El resto de los keypads aceptan dígitos, separador y Backspace sin Enter.
- Tests: 14 unitarios del hook; e2e en `expense-2-taps.spec.ts` (tipear `1234,5`, Backspace, Enter deshabilitado y Enter guardando una transferencia).

## [0.58.46] — 2026-12-09

### Sheets en desktop: diálogo centrado de 560 px (#127)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Mobile no cambia.

- **`Overlay` (variant `sheet`)** desde `lg` (`useIsDesktop`): centrado vertical y horizontal, `width: 100%` + `maxWidth: 560`, `--radius-sheet` en las cuatro esquinas, `maxHeight: 85dvh`, padding inferior sin safe-area, fundido + escala 0.96 → 1 (la transición de la variant `dialog`, 240 ms; 0 con intensidad Mínima). Reemplaza el parche de v0.9.30 (`width: 90%`, `maxWidth: 1500`, ~1296 px a 1440) que estiraba inputs, filas y keypad en 61 de 70 `<Sheet>`. La auditoría midió 31 de 42 overlays estirados.
- **Sin agarradera ni franja de arrastre en desktop** (`Sheet` y `Overlay`).
- Se sacan los 9 `style={{ maxWidth: "var(--content-max-width)" }}` de callers (categories, `CategorySheet`, recurring edit, `CollectSheet`, `InvoiceDateSheet`, `PayLiabilitySheet` x4): quedan redundantes.
- Docs: `02-design-system.md` § 5.2 y ficha de `Sheet` en `contrato-componentes.md`.
- No se toca `src/components/modal.tsx` (pantalla completa en desktop: decisión aparte).

## [0.58.45] — 2026-12-09

### Filtros de movimientos: desplegables inline por grupo (#128)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Los params de la URL y el filtrado no cambian.

- **`FilterAccordion`** (feature-local, reemplaza a `FilterPickerRow` de #124): dentro del sheet de Filtros, un encabezado-botón (`aria-expanded`/`aria-controls`, 56 px, chevron que rota) por padre con hijas y por moneda (siempre, aunque tenga una sola cuenta). Despliega "Todas" (`toggleAll`) y las filas, con sangría de 16 px, con una fila propia (`CheckRow`) que dibuja la caja vacía y el check en tinta neutra (no violeta). Varios grupos abiertos a la vez; solo los padres sin hijas son filas simples.
- **Resumen por grupo:** "Todas", "N seleccionadas" o nada. Strings `movements.filters.summary.selectedCount` en es/en/pt.
- **Motion:** altura + opacidad con `motion`, 240 ms `--ease-standard` (Reducida 120 ms; Mínima solo fundido de 100 ms, sin transform ni rotación).
- `filter-summary.ts` y sus tests quedan, sin caller en la UI (el resumen ahora es por grupo).
- e2e: los casos de #124/#126 de `transactions-history.spec.ts` pasan al patrón nuevo (Cuentas por moneda; Supermercado → "Todas").

## [0.58.44] — 2026-12-09

### Modo demo: trae subcategorías (#126)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. El modelo de categorías no cambia (`parentId` ya existía).

- **Seed:** `seedDemoHousehold` crea las hijas de la plantilla "Completa" bajo los padres que ya tiene la básica: Supermercado (Almacén / Verdulería / Carnicería), Transporte (Nafta / Transporte público / Estacionamiento) y Salud (Farmacia / Consultas / Seguro médico). Reusa las claves `reference.category.*`, así que ya están en es/en/pt (sin mensajes nuevos).
- **Movimientos:** los gastos sembrados se reparten entre el padre y sus hijas por índice (`i % opciones`) en vez de al azar; el proveedor sigue saliendo del padre.
- e2e nuevo en `transactions-history.spec.ts`: Filtros → Categorías → "Todas" del primer grupo → resumen "Supermercado · todas" (sin correr). Se actualizó el comentario del caso de Cuentas (#124).

## [0.58.43] — 2026-12-09

### Fix: `formatAmountCompact` truncaba en vez de redondear half-up (#125)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Callers y umbrales (K/M/MM) no cambian.

- **Causa:** `(majorUnits * 10n) / threshold` es división de bigint (trunca) y además descartaba los centavos; el comentario decía "half-up". 9.768 salía "9,7 K".
- **Redondeo:** half-up en bigint sobre el monto en unidades mínimas (`(abs * 10n + unit / 2n) / unit`), así que los centavos cuentan (9.749,99 → "9,7 K"). Negativos simétricos (se redondea el valor absoluto). Por debajo de 1.000 sigue el formato completo.
- **Promoción de sufijo:** si el redondeo alcanza el umbral siguiente queda 1,0 de esa unidad (999.950 → "1,0 M", 999.999.950 → "1,0 MM") en vez de "1000,0 K". MM no tiene tramo superior.
- **Tests:** bordes 9.749 / 9.750 / 9.999 / 999.949 / 999.950, centavos, negativos, CLP (0 decimales) y BTC (8). Se actualizaron tres tests que dependían del truncado (1,25 M → "1,3 M"; 49.382,68 → "49,4 K").

## [0.58.42] — 2026-12-09

### Movimientos: Filtros usa un selector para Categorías y Cuentas en vez de chips agrupados (#124)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. La URL, `matchesNonDateFilters` y los chips de filtro activo del Historial no cambian.

- **Selector:** `FilterPickerRow` = `ListRow` con el valor resumido que abre un `Sheet` (patrón de picker de Ajustes, sin `<select>` nativo) con un encabezado por grupo y `SelectableRow` múltiple. Categorías: el grupo es el padre, con "Todas" (padre + hijas) y sus subcategorías; el padre no tiene fila propia (decisión de Marco: "Todas" o subcategorías; cambio de comportamiento respecto de los chips de #119). Cuentas: el grupo es la moneda, con "Todas" (desde 2 cuentas). "Todas" queda marcada con el grupo completo.
- `useId()` para el `aria-labelledby` de cada grupo; con una sola moneda (sin encabezado) el código va como `meta` de la fila de cuenta.
- **Resumen** (`filter-summary.ts`, reusa `summarizeCategorySelection` y `groupAccountsByCurrency` de #119): "Todas", "Comida · todas", "Super", "3 categorías"; igual en cuentas ("USD · todas", "2 cuentas").
- Se sacaron del sheet las grillas de chips de categorías y cuentas. i18n es/en/pt; tests de los resúmenes; un e2e nuevo (sin correr).

## [0.58.41] — 2026-12-09

### Movimientos: Filtros → Período suma "Este año", "Año pasado" y rango personalizado (#123)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias.

- **Presets:** "Este año" y "Año pasado" son el año CALENDARIO (1 ene – 31 dic, no el día de cierre del hogar), con medianoche local serializada a UTC vía `localMidnightIso` (UTC-3: `03:00Z`). Cerrados en `to` (1 ene del año siguiente, exclusivo), a diferencia de "Este mes", que queda abierto. Orden: Hoy, Este mes, Mes pasado, Últimos 7, Últimos 30, Este año, Año pasado, Personalizado, Todo.
- **Personalizado:** chip que muestra dos filas Desde/Hasta (`ListRow`) con el `DatePickerSheet` de la captura (exportado y parametrizado con `title` y `maxIso`; la captura conserva su tope hoy + 31), aquí con tope en hoy. Escribe `range=custom` + `from`/`to` en la URL (medianoche local de Desde y del día siguiente a Hasta): el param explícito distingue el rango de un día del día del calendario. Cada extremo es opcional (solo Desde = hasta hoy; solo Hasta = sin inicio); un extremo que pasa al otro se invierte. Elegir un día/mes del calendario o un período del Historial borra `range`.
- **Preset y "Limpiar todo" borran `from`/`to`/`range` SIEMPRE**, también un rango ajeno o roto (deep link del home con `to` a mitad de día), que muestra un chip genérico "Período personalizado" removible.
- **Chip activo** en la fila de filtros ("3 mar – 20 jun" / "Desde 3 mar" / "Hasta 20 jun", con año en los dos extremos si alguno no es el actual) que lo quita. Cuenta como filtro activo en el badge. Lista y resumen ya derivaban de `from`/`to`.
- **Lógica pura:** `custom-range.ts` (orden, ida y vuelta días↔params, parseo tolerante de la URL, etiqueta) + tests de bordes de año, rango invertido y parseo. i18n es/en/pt. e2e nuevos en `transactions-history.spec.ts` (sin correr).

## [0.58.40] — 2026-12-09

### Cobro de factura: Movimientos, home y buscador muestran la parte propia (#122)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Las patas, los agregados y el total del día no se tocan.

- `CollectionRow` recibe `amount: "own" | "total"` (obligatorio, sin default). `own` (Movimientos, home, buscador): monto = pata propia con polaridad de ingreso (neutro si vale 0) y subtexto "de {total}" (`transactions.collection.ofTotal`, es/en/pt). `total` (historial de cuenta): igual que antes.
- `CollectionItem` suma `own`, `ownBase` y `ownNeedsFx`, calculados solo desde la pata `own` (`noRate` de la fila "own" no se contagia de una pata de impuesto/socio sin cotización).
- Cobro sin pata propia (100% socio/impuesto): monto 0 en neutro + "de {total}".
- Detalle: el héroe es "Tu parte · ingreso"; el desglose conserva total cobrado, socio e impuesto (se quitó la línea de parte propia, que duplicaba el héroe).
- Test: la suma de las filas "own" de un día = `dayNetSummary` del día.

## [0.58.39] — 2026-12-09

### Header: el selector Personal/Compartido/Todo se oculta si no separa nada (#121)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias.

- **Regla:** `scopeSwitchDiscriminates` (`match-scope.ts`): 2+ miembros y al menos una cuenta `private` (`custom` cae en "Compartido", así que no separa nada). Los movimientos se filtran por la visibilidad de su cuenta (`useScopedTransactions`), así que mirar las cuentas alcanza: sin consulta nueva a Dexie ni remota. Mientras cargan miembros o cuentas, oculto (como antes).
- **Reset:** `scopeToResetWhenHidden` devuelve `all` si el switch queda oculto con un scope guardado `personal`/`household` (si no, filtraría sin control visible). No pisa el scope mientras carga. `app-shell.tsx` lo aplica en un efecto.
- **Reactivo:** crear una cuenta privada cambia `accounts` (TanStack) y el selector aparece.
- **Tests:** `match-scope.test.ts` (regla y reset).

## [0.58.38] — 2026-12-09

### Barras mobile superpuestas, animación suave y sin reaparición al final (#120)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias. Desktop (≥ 1024 px) no cambia.

- **Causa:** los slots del tab bar y del header colapsaban su alto EN EL FLUJO: todo el contenido saltaba ~64 px + safe area arriba y abajo en 240 ms `ease-out-expo` (animación "violenta"), se ocultaban tras 12 px y el slot oculto dejaba una franja sólida de `--safe-bottom`. La regla "al final reaparecen" existía solo para la oscilación que provocaba ese cambio de alto del scroller.
- **Barras superpuestas (`globals.css`, `app-shell.tsx`):** `.tabbar-slot` y `.header-slot` tienen alto fijo, margen negativo y `pointer-events: none`; `<main>` reserva el sitio con `--chrome-top`/`--chrome-bottom` (tokens nuevos, 0 en desktop). Ocultar es solo `transform`: el tab bar sale entero con su safe area (sin franja) y el header sube por detrás de la franja `--page` de safe-top (#115). Se quitó `.header-slot-clip`.
- **Reserva en el scroller, no en `<main>`:** en pantallas con scroller propio (home, Más, Ajustes, Categorías, Usuarios admin, Cuentas, Movimientos, Facturas) `<main>` no reserva nada: el scroller suma `--chrome-top`/`--chrome-bottom` a su padding y la lista pasa por detrás de ambas barras (sin franjas vacías). Sin scroller propio, `<main>` lleva `pt`/`pb`. La barra de selección de /transactions y "Nueva factura" (`.chrome-follow-bottom`) son bloques sólidos al pie que se suben `--chrome-bottom` y bajan a `--safe-bottom` al ocultarse. En mobile los bloques que en desktop van fijos arriba de la lista (totales de Cuentas, banner y filtros de Movimientos, banner y buscador de Facturas) pasan a ser el primer contenido DENTRO del scroller (desktop sin cambios); la franja de totales de Movimientos solo es sticky en desktop (en mobile scrollea con la lista). En Facturas el scroller llega al borde y "Nueva factura" va absoluto al pie. Wrapped (`fixed inset-0`) sube a `z-index: 20` para quedar sobre las barras (z 10). Tokens documentados en `02-design-system.md` § 5.1.
- **Animación:** 320 ms (`--duration-slow`) con `--ease-standard` (token nuevo, `cubic-bezier(0.4, 0, 0.2, 1)`); Reducida 120 ms; Mínima, fundido de 100 ms. `ANIMATION_MS` pasa a 320/120/100.
- **`tabbar-scroll.ts`:** `HIDE_AFTER_PX` 12 → 48, `SHOW_AFTER_PX` 8 → 24. Se eliminan la regla `atEnd`, `END_EPSILON_PX` y el "no ocultar cerca del final"; bajar hasta el final deja las barras ocultas. Se conservan zona superior, contenido corto, foco en input, cambio de ruta y recorte del rebote de iOS. El bloqueo tras un cambio queda en la duración de la animación (sin `LOCK_MARGIN_MS`: ya no hay ajuste de layout que esperar).
- **Recorte por contenido que se achica (`tabbar-scroll.ts`):** si `scrollTop` baja porque el `scrollHeight` se achicó (el virtualizador mide filas más bajas que su estimación), no cuenta como gesto hacia arriba; sin esto, bajar hasta el final de /transactions volvía a mostrar las barras.
- **Contenido corto:** el umbral baja de 2× a 1× el alto de las barras (ocultar ya no cambia el alto del scroller; con 2× la lista demo de Movimientos quedaba "corta" y nunca ocultaba). **Scroll al final en pantallas sin scroller propio:** `<main>` es flex en columna y su wrapper crece (`flex: 1 0 auto`) en vez de `height: 100%`: con alto fijo, el contenido que desbordaba no sumaba el padding inferior y el final quedaba bajo el tab bar (rompía `navigation-replace.spec.ts:98`, botón Guardar de `/goals/new`).
- **Tests:** unitarios de la lógica y del hook actualizados a los nuevos umbrales; e2e (`tabbar-scroll.spec.ts`, 40/40 con `--repeat-each=5`, sin `waitForTimeout`): layout idéntico al ocultar/mostrar y "bajar hasta el final la deja oculta". Docs: `02-design-system.md` § 8.

## [0.58.37] — 2026-12-09

### Movimientos: el sheet de Filtros agrupa categorías por padre y cuentas por moneda (#119)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias.

- **Categorías:** una sección por padre (subtítulo `t-caption` + chip "Todas" + sus hijas). "Todas" agrega al filtro el id del padre y los de las hijas: `matchesNonDateFilters` compara `categoryId` exacto (no incluye descendientes) y no se tocó. Raíces sin hijas y huérfanas van al final en "Sin subcategorías".
- **Cuentas:** una sección por moneda (base del hogar primero, luego por cantidad de cuentas). Prop nueva opcional `baseCurrency` en `MovementsFiltersSheet`.
- Con una sola moneda o sin jerarquía no hay subtítulos. Grupos con `role="group"` + `aria-labelledby`.
- **Lógica pura:** `group-filter-options.ts` con tests unitarios. i18n es/en/pt (`noSubcategories`, `allOfGroup`).

## [0.58.36] — 2026-12-09

### Historial de Movimientos: colores del balance y valor al tocar una barra (#118)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias.

- **Colores:** en la vista Balance los montos de la lista de períodos toman el matiz de su barra (aqua si es positivo, naranja si es negativo), siempre con signo; cero queda neutro. Egresos siguen neutros e Ingresos en aqua de polaridad. Los tokens de barra (`--diverge-*-2`) dan ~3,8:1 como texto en claro, así que el texto usa `--diverge-*-3` en claro y `--diverge-*-1` en oscuro (6,5:1 y 8,3:1; también AA sobre la fila seleccionada). Nuevo `HistoryRowValue`.
- **Tooltip:** `BarChart` y `DivergingBar` suman la prop opt-in `tooltip` (más `tooltipLabel` y, en `DivergingBar`, `display` por dato). Hover con mouse, tap en táctil (offset vertical de 48 px), foco por teclado con `aria-label` por barra, Escape o tap afuera cierra; la caja se acota al área del gráfico, sin recorte en la última barra. Lógica compartida en `charts/bar-tooltip.tsx` (interno, no se exporta desde `index.ts`). Los demás consumidores no cambian.
- **Tests:** color por signo y sin tokens del home; tooltip abre/cierra (hover, tap, foco, Escape, tap afuera) y `clampTooltipLeft`.

## [0.58.35] — 2026-12-09

### Movimientos: resumen y presets "Este mes"/"Mes pasado" siguen el período del hogar (#117)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias.

- **Causa:** `periodStartFor` (`calendar-scope.ts`) armaba "este mes"/"mes pasado" con el mes calendario, sin conocer `households.period_start_day`; con cierre 25 el strip Ingresos/Egresos/Balance no coincidía con la fila en curso del Historial (#116).
- **`periodStartFor(preset, now, periodStartDay = 1)`:** `this-month` y `last-month` usan `periodBoundsAt` (mismo helper y clamp 29-31 que el Historial). Con cierre 1 da lo de siempre; `this-month` sigue abierto (sin `to`).
- **`TransactionsListContent`:** `now` pasa a `todayIso()` + mediodía local (igual que el panel de Historial) y se pasa `periodStartDay`. Con cierre ≠ 1 los chips del sheet muestran el rango (`periodLabel`, prop nueva `datePresetLabels` de `MovementsFiltersSheet`). Calendario y Análisis no se tocan.
- **Tests:** bordes de `periodStartFor` (cierre 1/25/28/31 en febrero, cambio de año, antes/después/el día de cierre) y paridad strip vs. fila en curso de `historyBuckets`. e2e en `transactions-history.spec.ts` (no corrido).

## [0.58.34] — 2026-12-09

### Historial de Movimientos: respeta los filtros y deja elegir la vista (#116)

Sin cambios de esquema, RLS, migraciones, auth ni dependencias.

- **Causa:** `page.tsx` no le pasaba `filters` ni `?payee=` al panel y `TransactionsHistoryPanel` sumaba todo el año sin `matchesNonDateFilters`: con Tipo = Ingreso cada mes mostraba el neto de TODO. Además agrupaba por mes calendario (contra la decisión cerrada del Día de cierre) y los chips de período del sheet seguían visibles sin efecto con un período elegido.
- **`lib/analytics/history-series.ts` (nuevo, puro):** `historyPeriods` (12 períodos del household con `periodBoundsAt`), `historyBuckets` (bigint, solo `classifyCashFlow`; `needs_fx` excluido y contado; el conteo usa `collapseInvoiceCollections` como la lista, #113), `seriesValue`, `parseHistoryView`, `effectiveHistoryView` (Gasto/Ingreso fijan la vista y ocultan el selector; Transferencia/Ajuste no suman).
- **Panel:** reescrito con ventana de 12 períodos y flechas, `SegmentedControl` Balance/Ingresos/Egresos (`?hview=`, no filtra la lista), chips de filtros activos neutros que se quitan de a uno (`TransactionsHistoryFilterChips`), `NeedsFxBanner` con el conteo de la ventana, `ChartCard` con `DivergingBar`/`BarChart` y tabla (`TransactionsHistoryChart`, trae el historial completo solo en vista tabla, más reciente arriba), mínimo de 30 días y estados vacío por filtro / error / cargando. Etiquetas por rango ("25 nov – 24 dic") con cierre distinto de 1 (`history-labels.ts`).
- **Filtros:** `page.tsx` pasa `filters` y `payeeId`; las etiquetas del historial completo se piden solo con un filtro de etiqueta activo.
- **Períodos:** `periodKeyFromParams` (inversa de `periodBoundsAt`) en `calendar-scope.ts`; `useHistoryView` expone `selectedPeriod`/`selectPeriod`/`view`/`setView`; el chip "Quitar período" de la lista usa la etiqueta del período.
- **Lista:** con el historial abierto y sin período elegido el preset de fecha vuelve a mostrarse y contarse (`dateOwnedByView`).
- **`transactionsRepo.yearRange`:** suma `firstOccurredAt` (la misma lectura puntual) para el mínimo de historial y la flecha ‹.
- i18n es/en/pt: `transactions.history.*` (se retiran `year` y `chooseYear`); `formatMonthShort` y `formatMonthYearShort`.
- **Tests:** `history-series.test.ts` (agregación en bigint, cierre 1 y 25, bordes, needs_fx, cobros agrupados, matriz tipo/vista y paridad período-resumen de la lista con cada filtro), `calendar-scope.test.ts` (`periodKeyFromParams`), `transactions-repo.test.ts` (`firstOccurredAt`).

## [0.58.33] — 2026-12-09

### En mobile, el header se oculta con el tab bar y la zona superior queda sólida (#115)

Sin cambios de esquema, RLS ni dependencias. Desktop (≥ 1024 px) no cambia.

- **Un solo detector:** el header usa el mismo estado de `useTabBarScrollHide` que el tab bar (#112): mismos umbrales, zonas de "siempre visible" (arriba, final, contenido corto, cambio de ruta, foco en la barra) y campo con foco que lo congela. No hay segundo listener.
- **Mecanismo (`.header-slot` en `globals.css`), igual que `.tabbar-slot`:** el slot sigue en el flujo y colapsa su alto; el contenido sube con `transform` dentro de un clip. Se prefirió esta técnica y no un `position: fixed`/overlay: `<main>` crece solo y no hay que compensar `scrollTop`. Oscila menos de lo que parece: el scroller crece en `tabBar + header` al ocultar, y el shell le pasa esa suma a `measureTabBar`, así que "contenido corto" y la zona de no-ocultar al final (`suma + 12 px`) ya la cubren, más el bloqueo de duración + 80 ms existente.
- **Safe area:** el padding-top del shell (`safe-top + 12px`) pasa en mobile al slot, que tiene fondo sólido `--page` y un spacer de `--safe-top` que nunca colapsa: oculto, queda solo esa franja sólida y el contenido no se ve bajo la hora. ≥ 1024 px el shell conserva su padding.
- **Motion:** 240 ms `--ease-out-expo`; Reducida 120 ms; Mínima sin desplazamiento (fundido de 100 ms, `pointer-events: none`). Sin `inert`: el foco dentro del header lo muestra.
- **Zona superior limpia:** antes la banda de `safe-top + 12px` no tenía fondo y dejaba ver la grilla de puntos (`.page-backdrop::before`, `globals.css`, máscara radial que la difumina hacia los bordes) justo bajo la barra de estado, con el desvanecido de la máscara leyéndose como velo. Ahora es `--page` sólido en claro y oscuro. No se encontró en el código ningún `backdrop-filter`, `blur`, gradiente ni glow en el header o su entorno, y `theme-color`/`black-translucent` ya coinciden con `--page`; la mancha violeta de la captura no se pudo atribuir a una regla concreta (ver la entrega de la tarjeta).
- **Tests:** unitarios de la suma tab bar + header en la lógica pura y en el hook. e2e de `tabbar-scroll.spec.ts` extendido (header colapsa/vuelve, foco, cambio de ruta, desktop sin cambio); no corrido.

---

## [0.58.32] — 2026-12-09

### En una factura se elige la moneda, y la cuenta de cobro es de esa moneda (#114)

Sin cambios de esquema, RLS, migraciones ni dependencias (`invoices.currency_code` ya existía; el trigger `invoices_currency_matches` ya exigía cuenta y factura en la misma moneda).

- **Causa:** `InvoiceForm` derivaba la moneda de la cuenta elegida o de la base: no se podía facturar en otra moneda y la lista ofrecía cuentas de cualquier moneda.
- **`invoice-form.ts`:** `InvoiceFormState.currencyCode` (`null` = sugerida). `resolveFormCurrency` (elegida → la de la cuenta elegida → la de la cuenta sugerida por `defaultCollectionAccountId` → base), `accountsInCurrency`, `accountMatchesCurrency`, `resolveAccountForCurrency` (descarta una cuenta de otra moneda y re-sugiere entre las que coinciden) y `withCurrency`. Cambiar la moneda reinterpreta el neto con los decimales de la nueva (`convertMinorUnits`, bigint half-even, sin float; USD 12,50 → JPY 13) y descarta el impuesto corregido, con el aviso existente. Se elimina `withAccount` (elegir cuenta ya no puede cambiar la moneda).
- **`InvoiceForm.tsx`:** fila "Moneda" (Sheet + `SelectableRow`, chip de código, sin banderas) con las monedas de las cuentas del hogar; con una sola moneda la fila no se muestra (como `CurrencyPickerSheet`, no se ofrece lo que no se puede cambiar). La lista de cuentas se filtra por moneda; sin cuentas compartidas en esa moneda, mensaje con salida ("Crear cuenta en X" → `/accounts/new`). Cobrada: la moneda queda como solo lectura (#081). Aviso `currencyNotice.*` (reemplaza `accountChangedDiscarded`) cuando el neto se reajusta, se borra (queda en 0) o se descarta el impuesto corregido; el botón "Crear cuenta" usa `Button size="sm"` (44 px, el piso de touch del DS).
- **`invoices-repo.ts`:** `InvoiceInput.currencyCode` (opcional); con cuenta y moneda distintas lanza `currencyMismatch`. Sin cuenta se guarda la moneda elegida; un `update` sin cuenta ni moneda conserva la del borrador.
- i18n es/en/pt: `invoicing.form.rows.currency*`, `noAccountsInCurrency`, `createAccountInCurrency`, `accountChangedDiscarded` reescrito.
- **Tests:** `invoice-form.test.ts` (moneda por defecto, filtro, limpieza de cuenta, decimales, validación), `invoices-repo.test.ts` (`currencyMismatch`, moneda del borrador conservada), `InvoiceForm.test.tsx` (render: fila Moneda y estado sin cuentas en esa moneda).

## [0.58.31] — 2026-12-09

### Un cobro de factura se ve como una sola fila por el total, con su desglose (#113)

Opción A (solo presentación): sin cambios de esquema, RLS, migraciones, outbox ni dependencias. El modelo de patas (`own` / `tax` / `partner`) no cambia. (0.58.30 la toma #112.)

- **Causa:** cobrar una factura escribe 3 movimientos (ingreso propio + una transferencia por pasivo). Las listas mostraban una fila por pata: en la cuenta de cobro entraban 3 filas, en el home ocupaban 3 de los 5 lugares y el buscador devolvía 3 resultados.
- **`features/movements/invoice-collection-rows.ts` (nuevo, puro):** `collapseInvoiceCollections(visible, all)` agrupa por `invoiceId` + cuenta de cobro y colapsa solo si todas las patas vivas del cobro presentes en `all` están en `visible` y son al menos dos; si un filtro deja pasar solo parte, las patas salen sueltas (nunca un total que no corresponde). Total = efecto sobre la cuenta de cobro (`own.amount` + `transferCreditAmount`); `totalBase` es `null` (nunca 0) si alguna pata no tiene `amountBase`; `needsFx` usa `isMissingRate`; `syncState` = el peor de las patas; patas en monedas distintas no se agrupan. Sin imports de `features/invoices` (C16, cubierto en `payment-gate-imports.test.ts`).
- **Pantallas:** historial de la cuenta (rama no `payable`), Movimientos (por día; el neto del día y los totales siguen sobre las patas crudas), home (el cobro ocupa una de las 5 posiciones) y búsqueda (un resultado por cobro). Fila compartida `CollectionRow` sobre `TransactionRow`; título "nota · cliente" (nota de las patas + tag de la `own`). Tocarla abre el detalle de la pata ancla. En Movimientos no se edita ni se borra: swipe izquierdo = aviso existente "Se cambia desde la factura", sin swipe derecho ni selección.
- **Filtro por cuenta (`filter-predicate.ts`):** para transferencias con `invoiceId`, la cuenta de cobro (`counterAccountId`) también matchea, así filtrar por el banco trae el cobro completo. El resto de las transferencias no cambia; los agregados no cambian (las transferencias son estructurales en `classifyCashFlow`).
- **Detalle:** el héroe es el total del cobro (lo que entró en la cuenta, igual que la fila) cuando se agrupa; una pata suelta conserva su monto. `CollectionBreakdown` (nuevo) con lo que entró, tu parte, impuesto y socio a pagar (links a los pasivos), tomado de las patas hermanas: funciona con el módulo apagado. "Ver factura" solo con `invoicing` prendido.
- **`InvoiceSummary`:** cobrada, "Tu parte" se muestra también sin socio.
- **Pasivos:** su historial no cambia.
- **Home:** `recentTransactions` pasa a `CollapsedItem[]`; se actualizó el mock del test del bloque.
- i18n es/en/pt: `transactions.collection.*`. Docs: `01-arquitectura-datos.md` § 2.10.
- **Tests:** `invoice-collection-rows.test.ts` (agrupación, pata faltante/duplicada, needs_fx, sync por pata, filtros parciales, orden, monedas), `filter-predicate.test.ts`, gate C16.

## [0.58.30] — 2026-12-09

### En mobile, el tab bar se oculta al bajar y vuelve al subir (#112)

Sin cambios de esquema, RLS ni dependencias. `TabBar.tsx` no cambia; desktop (≥ 1024 px) tampoco.

- **Mecanismo:** el tab bar sigue en el flujo, dentro de un slot (`.tabbar-slot` en `globals.css`) cuyo alto pasa de `--tabbar-total-height` a `--safe-bottom`; el `<nav>` se desplaza con `transform`. `<main>` crece solo, así que lo apoyado en su borde inferior (botón "Nueva factura", barra de selección de `/transactions`) baja con la misma curva sin tocar pantallas, y ningún botón queda bajo el indicador de inicio. Se descartó el overlay con `--tabbar-offset` (tocaba ~10 pantallas); queda como plan B si la medición de rendimiento falla.
- **`lib/nav/tabbar-scroll.ts` (pura, con tests):** oculta tras 12 px acumulados hacia abajo, muestra tras 8 hacia arriba (histéresis: el acumulador se reinicia al cambiar de dirección). Siempre visible en los primeros 64 px, al final (≤ 2 px) y en contenido corto (rango scrolleable < 2 × alto de la barra). Anti-oscilación (ocultar achica el scroller y puede disparar otro `scroll`): bloqueo de duración + 80 ms tras cada cambio que solo re-basa la posición, no se oculta en los últimos 64 + 12 px, y `scrollTop` se recorta a `[0, máx]` (rebote de iOS). Excepción: arriba de todo, al final y contenido corto mandan también durante el bloqueo (un salto único hasta el tope, sin más eventos, dejaba la barra oculta arriba; hallazgo de los e2e). No reintroduce oscilación: ocultar exige estar a más de 76 px del final. Posición previa por scroller (`WeakMap`); un scroller horizontal (carrusel) no mueve la barra.
- **`hooks/use-tabbar-scroll-hide.ts`:** un listener `scroll` en captura y `passive` sobre la columna del shell; una lectura por frame (rAF) y `setState` solo si hay cambio. Ignora `[role="dialog"]` y todo fuera de `<main>`. Con un campo editable enfocado la barra queda quieta. Vuelve a visible al cambiar de ruta (ajuste de estado en render) y cuando el foco entra al slot; sin `inert` ni `aria-hidden`.
- **Motion:** 240 ms `--ease-out-expo` (sin spring: un overshoot en `height` haría temblar el contenido). Reducida y `prefers-reduced-motion`: 120 ms. Mínima: sin desplazamiento, fundido de 100 ms y `pointer-events: none` mientras está oculta. El "+" se oculta con la barra.
- **Tests:** 19 de la lógica pura (umbrales, zigzag, zona superior, final, contenido corto, rebote, bloqueo y re-base, scrollers por separado) y 9 del hook con scroll simulado (happy-dom). Docs: `02-design-system.md` § 8 y nota en `contrato-componentes.md`.
- Pendiente de verificar a mano: rebote de iOS/PWA, fluidez de la animación de `height` en `/transactions` (virtualizador) y safe area.

---

## [0.58.29] — 2026-12-09

### En mobile, "Nueva factura" ya no deja un hueco ni corta la lista (#111)

Sin cambios de esquema, RLS ni dependencias. No se toca el tab bar (otra tarjeta).

- **Causa:** `/invoices` no estaba en `OWN_SCROLLER_ROUTES`, así que `<main>` le sumaba `pb-[calc(var(--block-gap)+18px)]` (42 px, el despeje del FAB) por debajo de la pantalla, además del `pb-4` del área del botón: ~58 px vacíos entre "Nueva factura" y el tab bar, y un scroller más bajo de lo necesario (la fila se cortaba antes).
- **`app-shell.tsx`:** se suma `/invoices` a `OWN_SCROLLER_ROUTES`, igual que `/accounts` y `/transactions`: es el único cambio en el contenedor compartido y solo afecta esa ruta.
- **`InvoicesListContent.tsx`:** el despeje del FAB lo pone la pantalla: el área del botón lleva `pb-[26px]` en mobile (18 px que el FAB sube sobre el borde + 8 px de aire; `lg:pb-4` en desktop, donde no hay tab bar). El scroller conserva su `pb-6`, así que la última fila scrollea entera por encima del botón.
- Un scroller siempre recorta la fila que cruza su borde inferior mientras hay más para scrollear; lo que se elimina es el hueco y el alto perdido. Sin tests nuevos (layout/CSS).

---

## [0.58.28] — 2026-12-09

### Pista para pagar solo una parte al socio o al impuesto (#110)

Sin cambios de esquema, RLS ni dependencias. El pago ya se podía editar (el monto viene con todo lo que se debe y se cambia con el teclado); faltaba que se descubriera.

- **`PayLiabilitySheet.tsx`:** debajo del monto, "Tocá el monto para pagar solo una parte." mientras el monto siga siendo el prellenado (`pristine && amount === owed`). Clave `invoicing.pay.partialHint` en es/en/pt.
- Sin tests nuevos: es una línea condicional de UI sobre la lógica existente (`pay-liability.ts` ya está cubierta).

---

## [0.58.27] — 2026-12-09

### Buscar y ordenar facturas: ?q= y ?sort= (#109)

Sin cambios de esquema, RLS ni dependencias (`Intl.Collator` es nativo).

- **`invoice-list.ts` (lógica pura, con tests):** `compareInvoices` / `groupInvoices(rows, sort, ctx)` reemplazan a `newestFirst`. Orden por defecto: número natural **descendente** (lo más nuevo arriba; `Intl.Collator` numérico, "A4" < "A35", sin número al final en ambas direcciones). Otros campos: emisión, cobro (cae a emisión), importe y cliente. El importe agrupa por moneda (la base primero) y nunca compara montos de monedas distintas (C18). Desempate por `createdAt`. Se aplica dentro de cada sección. `matchesInvoiceQuery`: texto con `normalize` (número, cliente, nota) e importe en `bigint` con `parseAmountString` (separador del ajuste de formato y precisión de la moneda de cada factura; exacto contra total o neto, o prefijo de la parte entera si no hay decimales tipeados).
- **`use-invoice-list-params.ts`:** `q` (debounce 300 ms, `replace`) y `sort` (`<campo>-<dir>`, el default no se escribe) en la URL; abrir una factura los conserva. Copia de `use-admin-users-filters.ts`, pero lee los params vigentes por ref para que el debounce no pise un `?invoice=` abierto entre tanto, y no escribe la URL si `q` ya coincide.
- **`InvoicesControlBar.tsx`:** composición de feature (píldora de búsqueda + pill de orden con `Sheet` y `SelectableRow`, como `AdminUsersControlBar`) en una sola fila de 44 px: en 375 px no empuja el héroe fuera del pliegue. No se extrajo `SearchField` (queda para Backlog).
- **`InvoicesListContent.tsx`:** con búsqueda activa se ocultan el héroe y "A pagar", las secciones muestran solo lo que coincide, "Ver todas" de Cobradas y Anuladas se expanden solas; sin resultados, `EmptyState` que propone otro número o cliente.
- **i18n:** `invoicing.list.search.*` y `invoicing.list.sort.*` en es/en/pt.
- **Cambio de comportamiento:** el orden por defecto pasa de "fecha más reciente" a "número descendente" (decisión de Marco, 2026-12-09).

---

## [0.58.26] — 2026-12-09

### "A pagar" en una Card propia, debajo del héroe (#108)

Sin cambios de esquema, RLS ni dependencias. **Se aparta del diseño M1** (`docs/design/bloque-facturacion.html`, donde "A pagar" iba entre Pendientes y Cobradas), con OK de Marco (2026-12-09).

- **`InvoicesListContent.tsx`:** la sección "A pagar" sale del flujo de secciones de facturas y va en `<Card surface={2} padding={16}>` justo debajo del héroe, sin borde. Mismas filas y mismo `PayLiabilityButton` secundario: el único violeta sigue siendo "Nueva factura" (presupuesto de ruido).
- Sin tests nuevos: es solo composición de componentes existentes.
- **QA (375 px):** cada fila de "A pagar" apila el botón "Pagar" (ancho completo) debajo de la fila, para que título y subtítulo usen todo el ancho; en el split de desktop queda como estaba.

---

## [0.58.25] — 2026-12-09

### Eliminar facturas anuladas, con deshacer (#107)

Sin cambios de esquema, RLS ni dependencias: el borrado ya era soft delete (`deleted_at`) por el outbox.

- **`invoices-repo.ts`:** `softDelete` ahora solo acepta borrador y anulada; una emitida o cobrada lanza `InvoiceError("invalidStatus")` (antes solo rechazaba las cobradas). Decisión de Marco: una emitida primero se anula.

- **`InvoiceDetailContent.tsx`:** una anulada muestra "Eliminar factura" (ghost) debajo de "Deshacer anulación". `deleteDraft` pasa a `deleteInvoice`, con el texto del toast según el estado; toast con deshacer (`invoicesRepo.restore`) y `router.back()`, sin diálogo (reversible, no confirmable). En anuladas el botón exige `canWrite`; el de borradores queda como estaba.
- **`invoice-list.ts`:** `canDeleteInvoice(status)`: solo borrador y anulada. Una emitida primero se anula (queda el rastro) y una cobrada primero deshace el cobro. Las patas de una anulada ya están soft-borradas por `undoCollect`, así que el guard del servidor tampoco se activa.
- **i18n:** `invoicing.detail.deleteInvoice` e `invoiceDeleted` en es/en/pt.
- Tests: `canDeleteInvoice` y dos casos en `invoices-repo.test.ts` (anulada: eliminar + restaurar; cobrar → deshacer → anular → eliminar sin patas vivas).
- **QA:** el badge de una anulada dice solo "Anulada" (`badgeVoid` sin fecha): no hay columna `voided_at` y `updated_at` cambia también con eliminar/restaurar, así que mostrar la fecha de emisión como si fuera la de anulación era engañoso; agregarla pide esquema y queda fuera. Al eliminar se llama a `toast.dismiss()` antes del toast de deshacer para que "Factura X anulada" no se apile.

---

## [0.58.24] — 2026-12-09

### El resalte de la fila seleccionada de Facturación tiene aire a los lados (#106)

Sin cambios de esquema, RLS ni dependencias.

- **`InvoicesListContent.tsx`:** la fila activa usaba `rounded-card bg-selection-surface` sobre un `ListRow` sin padding horizontal, así que el texto y el monto quedaban pegados al borde del resalte. Ahora usa `row-selected-bleed` (sangra 12 px y el contenido no se mueve), con anillo y `aria-current`; el scroller suma `scroll-bleed-x` para que `overflow-x: hidden` no recorte el sangrado.
- **`globals.css`:** utilities nuevas `row-selected-bleed` y `scroll-bleed-x`. Movimientos e Historial no se migran (su resalte vive en un `style` absoluto del virtualizador): un cambio, una cosa.
- **Regla de diseño** en `docs/02-design-system.md` y nota en `docs/contrato-componentes.md` § ListRow.
- **Lint:** regla propia `perze-tokens/no-bare-row-selection` (`eslint-rules/no-bare-row-selection.mjs`, en `warn`) que marca `bg-selection-surface` sin `row-selected-bleed` y objetos `style` con el resalte sin inset horizontal. Test con `RuleTester` (`eslint-rules/no-bare-row-selection.test.ts`); `vitest.config.mts` incluye `eslint-rules/**/*.test.ts` y `eslint.config.mjs` comparte una sola instancia del plugin `perze-tokens`.

---

## [0.58.23] — 2026-12-09

### La fila de sincronización de Más dice "Sincronización" (#105)

- **`src/app/(app)/more/page.tsx`:** la fila usa la clave nueva `morePage.sync` ("Sincronización" / "Sync" / "Sincronização") en vez de `syncDiagnosticsPage.title`. Con el badge de cambios sin subir, "Estado de sincronización" no entraba en 375 px y `ListRow` corta el label a una línea. Se descartó permitir dos líneas en `ListRow` porque cambia el contrato y todos sus usos. La pantalla destino conserva el título largo.

---

## [0.58.22] — 2026-12-09

### El SyncDot del header muestra `syncing` mientras corre el pull (#104)

Sin cambios de esquema, RLS, dependencias ni del motor de sync; el contrato del `SyncDot` no cambia (`syncing` ya existía).

- **Store (`src/stores/sync-activity-store.ts`):** contador `pulls` (begin/end), no persistido. Contador y no booleano: los ticks pueden solaparse (`online`) y un loop viejo no debe apagar el pull del nuevo.
- **Loop (`src/lib/offline/use-sync-loop.ts`):** suma un pull alrededor de `pullFromRemote` y cada uno resta solo lo suyo, una vez, en `finally` (también si falla) o al desmontar el loop. En demo el tick sale antes: nunca queda en `syncing`.
- **Anti-parpadeo (`src/lib/offline/use-pull-indicator.ts`):** el pull se muestra recién a los 300 ms y, una vez visible, dura al menos 700 ms. Los ticks de 30 s contra una base al día terminan en pocos cientos de ms y un destello cada medio minuto se lee como parpadeo.
- **`app-shell.tsx`:** `syncing` si `pending > 0` o hay pull visible; `offline` sigue mandando.
- Tests: `use-pull-indicator.test.ts` y `use-sync-loop.test.tsx` (pull en curso, termina, falla, demo).

---

## [0.58.21] — 2026-12-09

### El service worker ya no intercepta los pedidos a Supabase (#103)

Sin cambios de esquema, RLS, migraciones ni dependencias. Interno, sin entrada en `CHANGELOG-PUBLIC`.

- **Causa:** `SUPABASE_NETWORK_ONLY` seguía llamando `respondWith`, y el catch-all de `defaultCache` cubría lo que no matcheaba. Cualquier falla de red a `/rest/v1/*` salía como "FetchEvent … network error response" / "no-response" desde `sw.js`.
- **Fix (`src/app/sw.ts`, `src/lib/pwa/supabase-bypass.ts`):** un listener de `fetch` registrado antes de `serwist.addEventListeners()` corta la propagación sin `respondWith` para Supabase y el navegador lo resuelve solo. Se reconoce por el origen de `NEXT_PUBLIC_SUPABASE_URL` (self-host con otro dominio), por `*.supabase.co` y por los paths `/rest|auth|realtime|storage|functions/v1/` en otro origen. Reemplaza a `SUPABASE_NETWORK_ONLY`; el resto de la estrategia de caché no cambia.
- **Build (`scripts/build-sw.mjs`):** carga los `.env*` (el entorno real gana) e inyecta el origen con `define`. Sin la variable avisa y queda el reconocimiento por host y path.
- **Tests:** `supabase-bypass.test.ts`.

---

## [0.58.20] — 2026-12-09

### El sync ya no deja filas congeladas ni cambios atascados sin avisar (#061)

Sin cambios de esquema, RLS, migraciones ni dependencias. Dexie no sube de versión.

- **Pull (`src/lib/offline/pull.ts`):**
  - `outboxBlocks` reemplaza a `blockedEntityIds` y separa `active` (pending/syncing/failed) de `keepLocal` (insert terminal). Las entradas `dead` y `conflict` ya no congelan la fila: recibe la versión del servidor y la entrada queda en el outbox con su `payload`. Caso que lo motivó: una cuenta con un `update` terminal no se refrescaba nunca (nombre ni saldo) en el dispositivo donde se atascó.
  - Un `insert` terminal es la única copia de la fila: la poda no la toca.
  - `pullTransactions`: el put sigue bloqueado para cualquier entrada (TEC-05 asume que la fila local es la local), pero el watermark solo lo retienen las entradas activas. Antes un `update` terminal hacía que cada pull volviera a bajar todo lo editado desde esa fila.
  - `cleanTerminalDeletes`: un `delete` terminal cuya fila ya no existe en el servidor (o llega con `deleted_at`) se limpia solo, con su espejo de `db.conflicts`. Solo para ids de la lista local del hogar que se refresca (el outbox es por usuario: un delete terminal de otro hogar no se toca). Los `update` e `insert` terminales nunca se borran solos.
- **Push (`sync-worker.ts`, `outbox.ts`):**
  - 42501 en el UPDATE y 23505/42501 en el fallback a insert pasan a `dead` al primer intento (`TerminalSyncError`), con el paso y el código.
  - `insert` de `transactions` con 23503 sobre la cuenta (se detecta por los nombres exactos `transactions_account_id_fkey` / `transactions_counter_account_id_fkey`): espera con `outbox.markWaiting` (reprograma sin `attempts++`) si el `insert` de la cuenta sigue activo en la cola; si no, `dead` con "la cuenta X no existe en el servidor". Un 23503 de otra FK sigue con el reintento normal.
  - `lastError` antepone el código (`[23505] …`). El 42501 transitorio de las patas de factura (rama de insert) no cambia.
- **Aviso:**
  - `useStuckSyncCount` cuenta `dead` de cualquier tabla y `conflict` de tablas que no son `transactions`. Filtra por `payload.householdId` cuando viene; sin él cuenta igual (en multi-hogar puede sumar entradas de otro hogar del mismo usuario).
  - Inicio: un solo `Banner status="error"` con el total (copy nuevo solo si hay atascados; si no, el de conflictos de siempre). Más: el `StatusBadge` de "Estado de sincronización" suma los atascados. Sin badge en el `Sidebar`.
  - Sync: una entrada terminal que no es `insert` y cuya fila ya no existe muestra "Ya no existe en el servidor" y solo ofrece Descartar (`isOrphanedEntry`, calculado al renderizar).
- **Manifest:** `share_target.enctype` = `application/x-www-form-urlencoded`. Es GET con params en la query y `/add` los lee de ahí, sin archivos.
- **Fuera de alcance:** `SyncDot` en `syncing` durante el pull, y el service worker (`/rest/v1/*`), quedan para tarjetas aparte.
- **Tests:** pull con terminales (`pull.test.ts`), clasificación de errores (`sync-worker-terminal.test.ts`), hook (`use-stuck-sync-count.test.tsx`) y `orphan-entry.test.ts`. Tres tests existentes ajustados al prefijo `[código]` de `lastError`.

## [0.58.19] — 2026-12-09

### Migración a las API keys nuevas de Supabase (#093)

Sin cambios de esquema, RLS ni dependencias. Las keys legacy siguen funcionando: durante la transición se aceptan las dos familias. Revocar las legacy y el runbook de producción los aplica Marco.

- **App:**
  - Variable nueva `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_…`). Si falta, cae a `NEXT_PUBLIC_SUPABASE_ANON_KEY`, ahora deprecada y opcional.
  - `src/env.ts` exige al menos una de las dos (`createFinalSchema`) y usa `emptyStringAsUndefined`, porque Docker Compose pasa `""` para las variables sin definir.
  - `src/lib/supabase/keys.ts` es la única fuente de la key para `client.ts`, `server.ts` y `proxy.ts`. Tiene test de precedencia y fallback.
  - `.env.example`, `Dockerfile` y `docker-compose.yml` con el nombre nuevo.
- **Edge Functions:**
  - Helper `supabase/functions/_shared/`: `auth-core.ts` (lógica pura, sin Deno) y `auth.ts` (wrapper Deno). Acepta cualquier valor de `SUPABASE_SECRET_KEYS`, la `service_role` legacy (salvo con `PERZE_DISABLE_LEGACY_KEYS` en `1` o `true`, que también la saca del cliente admin) y, en `send-push`, un JWT de usuario validado con `getUser`.
  - Comparación en tiempo constante (SHA-256 de ambos lados) y una key vacía nunca matchea.
  - Las 7 funciones de sistema pasan a `verify_jwt = false` y autorizan con `authorize()`. `daily-fx-sync`, `daily-price-sync` y `daily-inflation-sync` no tenían ningún chequeo en el código: antes las podía disparar cualquiera con la anon key (pública).
  - `send-push` autentica antes de VAPID y del body. Las reglas de membresía y `is_app_admin` no cambian.
  - `delete-user` queda con `verify_jwt = true` y solo cambia las keys que lee.
- **Vault y crons:** sin migración SQL. `perze_service_role_key` conserva el nombre y pasa a guardar el `sb_secret_…`.
- **Tests:** `vitest.config.mts` suma `supabase/functions/_shared/**/*.test.ts` (15 tests del helper puro). El wrapper Deno no se pudo chequear localmente (no hay `deno`): se verifica en el deploy a TEST.
- **Script:** `scripts/db/check-functions-auth.sh` (`pnpm db:check-functions-auth`) hace las pruebas negativas de las 8 funciones. Solo lee las keys públicas de `.env.local`. Con `--prod` corre solo los casos sin credencial.
- **Docs:** `docs/self-hosting.md` (Vault, por qué `verify_jwt = false`, `PERZE_DISABLE_LEGACY_KEYS`, deploy de `monthly-summary` y `delete-user`, guía de migración), `CLAUDE.md`, `docs/01-arquitectura-datos.md` y `docs/resumen-mensual-por-mail.md`.

## [0.58.18] — 2026-12-08

### Documentación de los dos entornos: producción y TEST (#097)

Solo documentación. Sin cambios de código, esquema ni dependencias.

- `docs/self-hosting.md`:
  - Nueva sección "Dos proyectos: producción y TEST". Tiene una tabla con quién usa cada proyecto, `NEXT_PUBLIC_PERZE_ENV`, migraciones y datos.
  - Explica el guard de `SUPABASE_PROD_PROJECT_REF`, `db:push:prod`, `db:test`, `db:seed` y el login con contraseña solo en dev.
  - Cómo separar Production y Preview en Vercel.
  - § 5 aclara que TEST se siembra con `pnpm db:seed`.
- `CLAUDE.md` § Stack: un párrafo sobre los dos proyectos remotos y los comandos `db:*`.
- La configuración de Preview en Vercel (URL y key de TEST, `NEXT_PUBLIC_PERZE_ENV=dev`) la carga Marco desde el dashboard: el CLI 62.2.0 no garantiza separar una variable compartida entre Preview y Production sin tocar Production.

## [0.58.17] — 2026-12-08

### `admin_purge_user` ya no falla en hogares de un solo owner (#098)

- **Bug:** `household_members_guard_owner` impide borrar al último owner activo. `admin_purge_user` borra los miembros antes que el hogar (la FK no tiene CASCADE). En un hogar de una sola persona, que es justo el caso que esa función admite, tiraba "El hogar necesita al menos un owner activo" y la purga del operador no terminaba. Lo encontró el seed de TEST (#095).
- **Migración** `20261208110000_admin_purge_single_owner.sql`:
  - `admin_purge_user` setea la marca de transacción `perze.purging_household = <id del hogar>` justo antes de borrar los miembros de ese hogar, y la limpia después. Es el mismo patrón que `perze.access_admin_write`.
  - `guard_household_owner_change` la respeta solo para DELETE y solo si coincide con el hogar de la fila.
  - Degradar, desactivar o sacar al último owner fuera de una purga sigue bloqueado.
  - Ya está aplicada en TEST. En producción la aplica Marco.
- **pgTAP** `38_admin_purge_single_owner` (8 asserts):
  - Comprueba que la purga funciona y no deja hogar ni membresías.
  - Comprueba que el guard sigue firme ante un DELETE o un UPDATE sin marca, una marca de otro hogar y un UPDATE con marca.
  - Se reprodujo el fallo antes de la migración (3 asserts en rojo). Suite completa en verde.
- **Seed de TEST:** deja de apagar el trigger con `ALTER TABLE` y usa la misma marca.

## [0.58.16] — 2026-12-08

### USDT y USDC con 2 decimales también en la base (#100)

Decisión de Marco: las stablecoins usan 2 decimales en todos lados.

- **Migración** `20261208100000_stablecoin_decimals_2.sql`: `currencies.decimals = 2` para USDT y USDC. En producción estaban en 8. Ya está aplicada y probada en TEST; en producción la aplica Marco.
- **Por qué importa:** `public.currency_decimals()` alimenta conversiones del servidor (recurrentes materializados, splits y shares, recordatorio de saldar). Con 8 en la base y 2 en la app, un monto en USDT convertido del lado servidor salía escalado por 10^6.
  - Verificado en producción: ninguna regla recurrente, split ni household base en esas monedas, así que no hay montos que reparar.
- **Causa:** el alta de una crypto desde el formulario de cuenta guardaba 8 para toda crypto. Ahora usa `decimalsForNewCurrency()` (`src/lib/money/decimals.ts`): si la tabla de la app conoce la moneda, manda la tabla; si no, el default es 8 para crypto y 2 para fiat. Tiene tests.

## [0.58.15] — 2026-12-08

### Modo TEST visible y login con contraseña solo en dev local (#096)

Sin cambios de esquema ni de dependencias. Producción no cambia: todo depende de `NEXT_PUBLIC_PERZE_ENV`, que en producción no está definida.

- `NEXT_PUBLIC_PERZE_ENV` validada en `src/env.ts` y documentada en `.env.example`. Con `dev`, la app se marca como TEST. Ausente o con cualquier otro valor, se comporta como producción. La lógica vive en `src/lib/env/perze-env.ts`, con tests.
- **Franja** (`src/components/test-mode-band.tsx`):
  - Va sticky arriba, con rayas ámbar y tinta, el texto "TEST · datos de prueba" y el safe area respetado.
  - Al tocarla abre una hoja con el entorno, el ref del proyecto de Supabase, la versión y el usuario.
  - Se monta dentro de `Providers` porque usa `useCurrentUserEmail`.
- **Título:** el título y el título de la PWA en iOS llevan el prefijo `TEST · `.
- **Favicon, ícono y manifest:**
  - El favicon y el apple icon pasan a `public/icons/icon-test.svg` (Z en tinta sobre ámbar).
  - El `theme-color` es `#fab219`.
  - El manifest se llama `PERZE TEST`, con ícono y color propios, para que la PWA instalada de TEST no se confunda con la real.
- **Tokens** `--env-dev` y `--env-dev-ink`:
  - Fijos en ambos modos, con un contraste de 10,7:1.
  - Expuestos a Tailwind como `env-dev` y `env-dev-ink`.
  - Nunca el violeta de la acción primaria.
- **Textos:** namespace `testMode` en ES, EN y PT, sumado al segmento raíz de mensajes.
- **Login con contraseña** (`src/components/dev-password-login.tsx`), para entrar con los usuarios de `pnpm db:seed` (decisión de Marco del 2026-12-08):
  - Aparece en `/onboarding` solo si `NODE_ENV=development` y `NEXT_PUBLIC_PERZE_ENV=dev`.
  - Se carga con un `dynamic()` detrás de `process.env.NODE_ENV === "development"`, así que en un build es código muerto. Verificado: `next build` con `PERZE_ENV=dev` no deja ni el componente ni `signInWithPassword({email…})` en `.next/static`.
  - Usa `signInWithPassword` y después el mismo `resolveOnboardingDestination()` que el OTP.
  - El resto de auth no cambia: OTP y OAuth siguen iguales y no hay contraseñas para usuarios reales.

## [0.58.14] — 2026-12-08

### Datos de prueba para el proyecto DEV/TEST: `pnpm db:seed` (#095)

Sin cambios de esquema, de dependencias ni de auth. Solo un script y un SQL de seed.

- `pnpm db:seed` (`scripts/db/seed.sh`): pasa por el guard de #094 (nunca corre contra producción), inyecta `PERZE_TEST_PASSWORD` de `.env.local` en una copia temporal de `supabase/seed/test-data.sql` y lo corre con `supabase db query --linked`. La contraseña no queda en el repo ni en la salida.
- Idempotente: primero purga los hogares de los usuarios `@perze.test` con `purge_household_data_step` (la misma purga del operador) y después recrea todo. Probado corriendo dos veces seguidas.
- Usuarios ficticios (dominio reservado `.test`), con 6 meses de historia relativa a hoy:
  - `ana@perze.test` y `bruno@perze.test`, hogar "Casa Test" (UYU + USD):
    - Visa con 7 resúmenes (pagados, uno cerrado sin pagar y el ciclo actual abierto por el cron) y una compra en 6 cuotas.
    - Recurrentes al día (Netflix, sueldo), vencido (UTE) y salteado (gimnasio).
    - 3 presupuestos (dos con rollover), una meta en USD y un préstamo al 18 % con pagos por transferencia e interés en "Intereses".
    - Gastos compartidos 50/50, con lo viejo saldado y lo reciente pendiente.
    - Facturación: una socia, una factura emitida y un borrador.
    - Movimientos sin cotización (`pending`), uno de ellos compartido.
  - `caro@perze.test`: UYU, ARS, USD y USDT, transferencias entre monedas y una cartera con AAPL y BTC (compras mensuales liquidadas desde el broker).
  - `dani@perze.test`: sin hogar, para probar el onboarding.
- Los movimientos pasan por las validaciones de la base (CHECKs, triggers de saldo y `open_card_statements()`). Las cuentas de liquidez quedan en positivo y la Visa debe exactamente sus dos resúmenes abiertos.
- Cotizaciones sembradas (`provider = 'seed'`) de USD/UYU, USD/ARS y USDT/USD para 190 días, ida y vuelta. Las de ARS y USDT contra UYU se cruzan por USD, igual que en la app.
- Monedas `USDT` y `BTC`: un proyecto nuevo no las trae (producción las sumó con `add_currency`). Se insertan con los decimales de `src/lib/money/decimals.ts`.
- La purga apaga `household_members_guard_owner` dentro de su bloque atómico, porque ese trigger impide borrar al último owner incluso cuando se borra el hogar entero.
- `guard.sh`: `db_guard_env_value` ya no corta el script con `pipefail` cuando la clave no está en `.env.local`.
- Verificación: login con contraseña de los 4 usuarios contra Auth de TEST con supabase-js y conteos por RLS (cada uno ve solo su hogar). La app no tiene login por contraseña, solo OTP por mail, así que el login por la UI queda pendiente (ver #096).

---

## [0.58.13] — 2026-12-08

### Tarjetas: confirmar un resumen antes del cierre nominal abre el ciclo siguiente (#099)

Migración nueva: `20261208090000_card_cycle_after_confirm.sql`. Solo funciones; sin cambios de tablas, RLS, grants existentes, dependencias ni auth.

- Origen: lo encontró el pgTAP `32` al correr en TEST desde cero (#094), donde había quedado como `todo()`.
- Causa: `confirm_card_statement()` y el cron `open_card_statements()` calculaban el ciclo abierto con `card_statement_cycle(..., current_date)`. Si el banco cerró antes del día configurado, o si se confirmaba el día del cierre, eso devolvía el mismo período recién cerrado y el `ON CONFLICT DO NOTHING` no abría nada. La tarjeta quedaba sin "ciclo actual" hasta pasado el cierre nominal.
- Fix: `card_current_cycle(account, statement_day, due_day, ref)` parte del último resumen no abierto de la cuenta. Toma el ciclo nominal siguiente al de ese resumen (por su `period_start`, que la confirmación no pisa) y lo hace arrancar el día después del cierre real, así ningún día queda sin resumen. Si `ref` ya cae en un ciclo nominal posterior (confirmación tardía), manda ese. Sin resumen cerrado, da el ciclo nominal de siempre.
- Las dos funciones usan el helper, así el cron no devuelve el ciclo abierto al período ya confirmado.
- `database.types.ts` regenerado desde TEST: suma `card_current_cycle` y `perze_uuid_v5` (que ya existía y faltaba en los tipos). `PostgrestVersion` pasa a 17.1 porque TEST corre una versión más nueva de PostgREST que producción (14.15).
- Tests: `32_account_groups_card_cycle.sql` pasa de 10 a 15 casos y ya no tiene `todo()`: el ciclo siguiente arranca el día después del cierre real, cierra en el nominal siguiente, el cron no lo mueve, y sin resumen cerrado o con confirmación tardía rige el ciclo nominal.
- Verificación en TEST: migración aplicada con `pnpm db:push`, `pnpm db:test` con 28 de 28 archivos en verde y sin TODO. Producción: el dry-run muestra solo esta migración pendiente.

---

## [0.58.12] — 2026-12-08

### Comandos de base protegidos por entorno y pgTAP en verde en TEST (#094)

Sin cambios de esquema, de dependencias ni de auth. Solo scripts y tests de base.

- Origen: PERZE pasa a tener dos proyectos de Supabase, producción (datos reales) y DEV/TEST. Hasta ahora `pnpm db:push` y los pgTAP corrían contra el único proyecto, el real.
- Guard (`scripts/db/guard.sh`): compara el ref linkeado (`supabase/.temp/project-ref`) con `SUPABASE_PROD_PROJECT_REF` (entorno o `.env.local`). Si coinciden, o si falta alguno de los dos, corta. Falla cerrado: sin saber cuál es producción no corre nada.
- Comandos:
  - `pnpm db:push`: solo contra el proyecto linkeado, que no puede ser producción.
  - `pnpm db:push:prod`: linkea una carpeta temporal a producción con `--workdir` (el repo sigue linkeado a TEST), muestra el `--dry-run` y pide escribir el ref para confirmar.
  - `pnpm db:test`: corre todo `supabase/tests/database` con `supabase db query --linked -f` y resume ok/not ok por archivo. Acepta prefijos (`pnpm db:test 25 31`). Sale con 1 si algo falla.
  - `pnpm db:reset` (`scripts/db-reset.sh`): suma el guard antes de borrar el esquema.
- `scripts/db/guard.test.sh`: 5 casos sobre repos falsos (TEST, producción, sin ref de prod, sin link, ref por variable de entorno).
- pgTAP que no corrían o fallaban en una base creada desde cero:
  - `35_fx_overrides_scope.sql`: tenía pegado un warning de node desde v0.51.1 y no parseaba. Además, F-inmutable `created_at` hacía `SET created_at = now()`, igual al valor recién insertado en la misma transacción; ahora usa `now() - 1 day`.
  - `31` y `32`: llamaban a `recompute_account_balance` y `open_card_statements` autenticados como usuario, y esas funciones tienen el EXECUTE revocado a `authenticated` (las corren triggers y el cron). Ahora se llaman sin autenticación.
  - `25`: el insert duplicado no llevaba `recurring_occurrence_date` (columna posterior al test) y saltaba antes el CHECK `transactions_recurring_occurrence_date_scope`, sin llegar a probar el índice único.
  - `32`: el plan decía 9 y corrían 10.
- Bug real encontrado (#099): `confirm_card_statement` calcula el próximo ciclo con `card_statement_cycle(..., current_date)`. Si se confirma antes del cierre nominal, devuelve el mismo período recién cerrado y el `ON CONFLICT DO NOTHING` no abre el siguiente. Queda como `todo()` de pgTAP; el runner lo lista sin cortar la corrida.
- Verificación en TEST: 28 de 28 archivos en verde (1 TODO conocido). Además, el esquema de TEST (las 104 migraciones aplicadas desde cero) se comparó con el de producción y es igual, salvo `rls_auto_enable()` y la publicación `realtime.messages`, que maneja la plataforma.

---

## [0.58.11] — 2026-12-08

### Recurrentes: saltear un período pendiente y gráfico en una sola moneda

Sin cambios de esquema, de dependencias ni de auth.

- Origen: un recurrente mensual de Marco mostraba "17/08" como próxima ocurrencia aunque septiembre, octubre y noviembre estaban cargados, y no había forma de resolverlo.
- Causa 1: "Próximas ocurrencias" y "Cargar ahora" arrancan en el primer período sin movimiento desde `anchorDate`. Un período que nunca se cargó (pagado por otro lado o cargado como gasto suelto) quedaba pendiente para siempre.
- Fix 1: botón "Saltear {fecha}" (ghost, debajo de "Cargar ahora", mismo gate `isChargeDue`). Adelanta `anchorDate` a la ocurrencia siguiente con `anchorAfterSkipping` (`src/lib/recurring/occurrences.ts`), que conserva la fase de la regla. Reversible con Deshacer (restaura el ancla anterior). Sin columna nueva: solo se saltea el período pendiente más viejo, así que mover el ancla equivale a saltearlo.
- Causa 2: `amountSeries` tomaba `amount` crudo. Un cobro que salió de la cuenta de respaldo en otra moneda (USDC) quedaba en el mismo gráfico que los cobros en ARS, con una barra casi invisible, y arrastraba el promedio sugerido y el detector de aumentos.
- Fix 2: `amountSeries(transactions, ruleCurrency)` usa `originalAmount` cuando el movimiento está en otra moneda y su original es la de la regla; si no se puede expresar sin convertir, lo excluye.
- Tests: `occurrences.test.ts` (4 casos de `anchorAfterSkipping`) y `recurring-history.test.ts` (2 casos de moneda).

### Pantalla en blanco con una cookie de demo sin datos

- Origen: `pnpm dev` quedaba en blanco en `localhost` (3000 y 3001). La cookie `perze-demo` seguía viva (las cookies de `localhost` se comparten entre puertos) pero Dexie no tenía household de demo.
- Causa: `OnboardingGate` eximía al demo de todo, también del household; el shell llegaba a `AppShell`, que hace `return null` sin household. Sin salida.
- Fix: el demo exime de la sesión, nunca del household (`gateDecision` en `src/lib/onboarding/gate-decision.ts`). Demo huérfano: se borra la cookie y se redirige a `/onboarding`. Verificado en el navegador: termina en `/start`.
- Tests: `gate-decision.test.ts` (5 casos).

---

## [0.58.10] — 2026-12-03

### Pantallas completas: el documento no scrolleaba al entrar desde una pantalla con tab bar (#082)

Sin cambios de esquema, de dependencias ni de auth. Solo CSS.

- Origen: Marco no podía scrollear "Nueva factura" en la PWA; Cliente, Fecha, Cuenta y Nota quedaban debajo del pliegue, inalcanzables.
- Causa: con `cacheComponents`, Next deja el shell de `(app)/` de la ruta anterior en el DOM, oculto por `<Activity>` con `display: none !important` inline. La regla `html:has(.app-shell), body:has(.app-shell) { overflow: hidden }` seguía aplicando sobre la pantalla full-screen nueva. Con carga dura no pasaba (no hay shell en el DOM).
- Fix en `globals.css`: el selector pasa a `.app-shell:not([style*="display: none"])`. Al volver a la lista el bloqueo vuelve (verificado).
- Alcanza a toda pantalla full-screen fuera de `(app)/` a la que se llega por navegación blanda, no solo a Facturación.

---

## [0.58.9] — 2026-12-03

### Facturación: editar una factura cobrada muestra sus datos y el estado real (#081, E10)

Sin cambios de esquema, de dependencias ni de auth. La regla no cambia: una cobrada solo edita número y nota.

- Origen: Marco no encontraba cliente, fecha ni nota al editar una factura cobrada (solo quedaban Número y Nota, con el botón sticky tapando la nota a 375×667).
- **Filas de solo lectura**: en modo cobrada, Cliente, Fecha y Cuenta se muestran como `ListRow` sin `onClick` ni chevron ("—" si falta el dato).
- **Estado del resumen**: `summaryStatus(invoiceStatus, plan)` en `invoice-form.ts` (con tests). Una cobrada nunca da `draft`. `InvoiceSummary` recibe `status` y `collectedDate` y muestra "Cobrada el {fecha}" en mobile y en la columna de 1440. Antes decía "Se guarda como borrador".
- **Salida propuesta**: botón ghost "Deshacer cobro" bajo el aviso, que lleva al detalle (`/invoices?invoice=<id>`), donde vive la acción.
- Claves nuevas `invoicing.form.collectedBadge` e `invoicing.form.undoCollect` (es/en/pt), duplicadas a propósito de `invoicing.detail.*` para no sumar ese namespace al segmento.

---

## [0.58.8] — 2026-12-03

### Facturación: 3 niveles tipográficos por pantalla y cifras héroe proporcionales (#079, E10)

Sin cambios de esquema, de dependencias ni de auth. Aplica la decisión de Marco del 2026-12-03: el `caption` cuenta como nivel.

- Lista, detalle, formulario, resumen de 1440, "Tasas usadas", paso principal de Pagar y ficha del pasivo: los `t-caption` pasan a `t-label`. Cada pantalla queda en hero, label y body.
- **`SectionGroup`**: prop aditiva `headerLevel?: "caption" | "label"` (default `caption`, el resto de la app no cambia). La lista de Facturación usa `label` con `--text-secondary`. Test nuevo y ficha del contrato actualizada.
- **Pagar, paso de tasa**: la cifra pasa de `t-body font-mono` a `t-hero-xl`, centrada, sin monoespaciada.
- **Saldo a pagar del pasivo**: sin `tabular` (las cifras héroe usan figuras proporcionales).

---

## [0.58.7] — 2026-12-03

### Refactor: layout master-detail compartido (#080, E10)

Sin cambio visual. Sin cambios de esquema, de dependencias ni de auth.

- **`src/components/master-detail-split.tsx` (nuevo) — `MasterDetailSplit`**: la receta del split de desktop (grilla, columna de detalle con scroller, `scroll-fade-bottom`, `useScrollOverflow` y `DetailPanelTransition` opcional) vive en un solo lugar. `size="default"` (340–504 px, Cuentas, Facturación y Usuarios de admin) y `size="wide"` (360–560 px, Movimientos).
- Cuentas, Movimientos, Facturación y Usuarios de admin lo usan; los `style={{}}` de tres de esas copias pasan a clases.
- **Header del detalle**: la lista ya no registra el header mientras el detalle está abierto en el split (`headerEnabled`). Antes ganaba el último en re-renderizar, y al entrar por URL a `/accounts?account=<id>` el título volvía a "Cuentas".
- Verificado contra la base con capturas en demo: 0 % de píxeles distintos a 1440 y a 375 en todas las pantallas, salvo el header corregido.

---

## [0.58.6] — 2026-12-03

### Docs: contrato de los componentes de Facturación y el caption como nivel tipográfico (#078, E10)

Solo documentación. Sin cambios de código, de esquema, de dependencias ni de auth.

- **`docs/contrato-componentes.md` § 4.2 (nueva) — composiciones de feature de Facturación**: fichas de `KeypadSheet`, `PartnerShareControl`, `InvoiceDateSheet`, `PayLiabilitySheet` y `PayableHistory`, sacadas del código. No son primitivos ni habilitan nuevos. `Keypad` no tiene modo porcentaje: el porcentaje se dibuja con `t-hero-xl` y sin `font-mono`.
- **§ 0, regla 6**: la dirección de una deuda (sube o baja lo que se debe, en `PayableHistory`) no es polaridad de dinero. Alcanza con signo y palabra.
- **§ 7.3 y `docs/02-design-system.md`**: el `caption` cuenta como uno de los 3 niveles tipográficos visibles (decisión de Marco del 2026-12-03).

---

## [0.58.5] — 2026-12-03

### Facturación: ajustes menores de design-qa de E7 (#077, E9)

Sin cambios de esquema, de dependencias ni de auth.

- **M4 — `style={{}}` a Tailwind**: el layout master-detail de `InvoicesPageContent` (grilla, columna de detalle con `border-l border-border`, `pl-8 pr-3 pb-8`, `max-w-126`) y el `Skeleton` de `InvoicesListContent` pasan a clases. El título de `modal.tsx` usa `ml-1 min-w-0 truncate`, equivalente exacto al `style` anterior. Quedan los `style` permitidos: custom property `--scroll-fade-inset-right`, y la prop `style` de `Banner` y `ScreenShell` (componentes del DS). No se extrae un layout compartido (fuera de alcance).
- **B1**: el porcentaje héroe de `PartnerShareControl` y `TaxRatePicker` ya no usa `font-mono` (las cifras héroe son proporcionales).
- **B3**: el sufijo `" %"` sale de la clave `invoicing.form.percent` (`25 %` en es/pt, `25%` en en); `"—"` de `invoicing.pay.noValue` y `"+"`/`"−"` de `invoicing.history.signAdd`/`signSubtract`. `segment-messages.ts` suma `invoicing.form.percent` al segmento `(app)`; el segmento `invoices` ya cubre `invoicing.form`.
- **B5**: `PayLiabilitySheet` no muestra "falta cotización" mientras carga la tasa sugerida (`shouldShowNoRateNotice` en `pay-liability.ts`, con test). El pago sigue bloqueado hasta tener tasa.
- **B6**: la fila de socio de `PartnerPicker` suma `chevron`, como el resto de las filas que abren una hoja.
- **`InvoiceDateSheet`**: tope de `--content-max-width` por defecto (antes ocupaba el 90% del ancho en desktop), igual que `CollectSheet`.
- Se elimina la clave sin uso `invoicing.list.pendingAge` de es/en/pt.

---

## [0.58.4] — 2026-12-03

### i18n: textos de Facturación fuera de la raíz y Deudas sin los tres catálogos (#075, E9)

Sin cambios de esquema, de dependencias ni de auth. Sale de la auditoría de performance del cierre de E7.

- **Segmento `invoices`** (`segment-messages.ts`): las rutas de pantalla completa `/invoices/new` y `/invoices/[id]/edit` montan su propio `SegmentIntlProvider` en `src/app/invoices/layout.tsx`, con `invoicing.errors`, `invoicing.form` e `invoicing.legNote`. La raíz conserva solo las 4 claves del aviso de movimiento generado (las usa la edición de movimientos); `(app)` suma las sub-rutas que usan el detalle, la hoja de cobro, Módulos y Sincronización. El escáner de `segment-messages.test.ts` reconoce el segmento nuevo.
- **Medido** (`next start`, HTML en español): `/about` 91.183 → 84.069 B crudos, 21.247 → 18.815 B gz; `/offline` queda en 73.166 B (17.161 gz). Sin textos del formulario de Facturación.
- **Deudas**: `interest-category.ts` usa la constante `INTEREST_CATEGORY_LABELS` en vez de importar `messages/{es,en,pt}.json`. Desaparece del build el chunk de 329 KB (104 KB gz) que los cargaba. `interest-category.test.ts` verifica que la constante coincide con los tres JSON.

---

## [0.58.3] — 2026-12-03

### Toasts: botón de acción con área táctil de 44×44 (#076, E9)

Sin cambios de esquema, de dependencias ni de auth.

- **`Toaster`** (`components/ui/sonner.tsx`): sonner dibuja sus botones de 24 px de alto (71×24 a 375 px). `actionButton` y `cancelButton` llevan `TOAST_BUTTON_HIT_AREA`, un `::before` transparente que extiende el área táctil 10 px arriba y abajo y 8 px a los lados (44×87 medido). Se ve igual; cabe dentro del padding de 16 px del toast. Aplica a todos los toasts de la app ("Deshacer", "Ver factura"…).
- **e2e**: `invoicing.spec.ts` mide con `elementFromPoint` que el botón "Deshacer" se ve de menos de 44 px pero responde en ≥44×44. Corrido a 375 (iPhone 13) y a 1440×900.

---

## [0.58.2] — 2026-12-03

### Facturación: hoja "Se cobró" con vista previa y montos en "Rehacer cobro" (#074, E8)

Sin cambios de esquema, de dependencias ni de auth. La lógica de `collect` no cambia.

- **`CollectSheet`** (`features/invoices/`): "Se cobró" del detalle abre una hoja con la fecha (`DateStrip`, hoy por defecto, "Otra fecha" con el calendario) y la vista previa de las patas: lo que suma la cuenta de cobro, el ingreso propio ("Facturación"), el IVA a pagar y la parte del socio. "Confirmar" es el único primario; al confirmar, toast con Deshacer como antes. Ancho acotado en desktop (`--content-max-width`, como `CategorySheet`).
- **Una sola fuente de montos**: `planCollection` (nuevo, `collection.ts`) pasa por `planLegs`, la misma función que usan `buildCollection` (y por lo tanto `invoicesRepo.collect`) y `checkLegs`. La vista previa no puede diferir de lo guardado.
- **Detalle**: se sacan la fila de fecha y la línea de resumen, que quedaron duplicadas con la hoja.
- **Rehacer cobro**: `checkLegs` devuelve además `rows` (`describeLegDifferences`): por cada pata que cambió, el monto esperado y el actual. El aviso del detalle los muestra.
- **i18n** ES/EN/PT (`invoicing.collectSheet.*`, `invoicing.detail.legsDiff*`); se quita `invoicing.detail.collectDate`.
- **Tests**: `planCollection` coincide con las patas que escribe `collect`; `describeLegDifferences` y `checkLegs.rows`. `e2e/invoicing.spec.ts` toca "Se cobró" y confirma en la hoja.

---

## [0.58.1] — 2026-12-03

### Facturación: pagar de más queda a favor (#073)

Sin cambios de esquema, de dependencias ni de auth. Decisión de Marco: "permití pagar más; al pagar más queda a cuenta".

- **`payLiabilityAccount`** (`features/debts/pay-debt.ts`): parámetro explícito `allowOverpay`. Solo se respeta en una cuenta
  `payable`; un préstamo o una tarjeta siguen con el tope de lo que se debe aunque se pase. `payDebt` (deudas) no cambia y
  sus tests tampoco.
- **`checkLiabilityPayment`** (`pay-liability.ts`): ya no existe el motivo `exceeds`; pagar de más no es error. Quedan monto en
  cero, sin cotización y liquidez insuficiente (el saldo mínimo de la cuenta de origen sigue igual). Helpers nuevos y puros:
  `liabilityOwed`, `liabilityCredit` y `creditAfterPayment`.
- **`PayLiabilitySheet` (M4)**: pasa `allowOverpay` y avisa, en texto neutro, "Es más de lo que debés. Queda X a tu favor en
  {pasivo}" (texto del diseño M4, nota 4), en el sheet y en el keypad. Se quitó el botón "Pagar hasta X" del caso de exceso;
  el de liquidez insuficiente se mantiene.
- **Saldo a favor en el pasivo (saldo positivo)**: el detalle M5 cambia "Saldo a pagar" por "A favor" (mismo héroe, sin color) con
  una línea que dice que se descuenta con el próximo cobro. En la lista "A pagar" la fila se muestra con "A favor" y el monto
  (el diseño no define este caso); el botón "Pagar" se oculta porque no hay nada que pagar (`PayLiabilityButton` ya devolvía
  `null` sin deuda). `liabilityRows` suma `credit`; `owed` queda en 0, nunca negativo.
- **El próximo cobro lo netea** sin tocar `invoicesRepo`: la pata de impuesto/socio es una transferencia desde el pasivo, así
  que suma sobre el saldo a favor. Test `overpay-netting.test.ts` con Dexie real: cobro (-22.000) → pago de 30.000 (+8.000) → cobro
  (-14.000).
- **Patrimonio neto**: sin cambios. `computeNetWorth` ya trataba un pasivo sobrepagado como saldo que suma, sin restar pasivo.
- **i18n** ES/EN/PT: `invoicing.pay.credit`, `invoicing.history.balanceLabelCredit`/`balanceHintCredit`,
  `invoicing.list.liabilityCreditMeta`; se quitó `invoicing.pay.exceeds` (el `exceeds` de Deudas queda).
- **Tests**: `pay-liability`, `pay-liability-account` (con el caso de que `allowOverpay` no relaja préstamos), `invoice-list` y
  `overpay-netting`.

---

## [0.58.0] — 2026-12-03

### Facturación: docs, demo y e2e (#072, E7-6) — cierra la etapa 7

Sin cambios de esquema, de dependencias ni de auth. Sin cambios de comportamiento del módulo.

- **`docs/00-producto.md`**: sección Facturación (estados, qué genera el cobro, deshacer y quién puede, pagar IVA o socio,
  solo cuentas compartidas, apagar oculta y nunca borra). Siete módulos en la tesis y en la tabla de módulos; diez
  tipos de cuenta en § 3.1 (`payable`, que no se elige al crear). `CLAUDE.md` ya decía siete: sin cambios.
- **`seedDemoInvoicing`** (`lib/seed/demo-invoicing.ts`): cliente, socio y tres facturas (borrador, pendiente y cobrada) con
  datos genéricos ("Cliente Ejemplo", "Socia Ejemplo"). La cobrada pasa por `invoicesRepo.collect`, sin insertar patas a
  mano. Cuenta de cobro: una compartida existente en la moneda base o, si no hay, se crea una. Local (`withoutOutbox`) e
  idempotente (marca `demo:invoicing-seeded` en `meta`, que ya borran `clearHousehold` y `exitDemoMode`; además no repite
  si ya hay facturas, por si una siembra quedó cortada).
- **Hook al prender el módulo** (`more/modules`): solo con `isLocalDemoData()`; import dinámico; si falla, el módulo queda
  prendido y vacío (se loguea). Invalida las queries de facturas, movimientos, cuentas y categorías.
- **`e2e/invoicing.spec.ts`**: hermético (URL ficticia, mismo chequeo de 0 pedidos y 0 websockets a Supabase que
  `demo-no-supabase`, más outbox en 0): prender el módulo y ver los datos de ejemplo, nueva factura, "Se cobró", "A pagar"
  con el IVA acumulado, pago parcial del IVA y su Deshacer, y bloqueo de una pata generada con "Ver factura".
- **Tests**: `demo-invoicing.test.ts` (tres estados, patas por `collect`, idempotencia, sin outbox, cuenta compartida).
- **`CHANGELOG-PUBLIC.md`**: entrada de Facturación para #066 a #072.
- **Cierre de etapa (auditorías de E7)**:
  - **Siembra atómica**: `seedDemoInvoicing` corre en una sola transacción Dexie (cuentas, tags, socios, facturas, movimientos, tags de movimiento, categorías, outbox y meta), con la marca incluida: un fallo o una pestaña cerrada
    no dejan nada a medias. Se quitó el atajo `list().length > 0`; un doble toggle comparte la siembra en vuelo. Es válido porque la cuenta de cobro está en la moneda base y `collect` no usa red ni timers.
    Fechas con `localDayIso` (no `toISOString().slice`). Ya no se reexporta desde el barrel de `lib/seed`. El módulo se enciende (`invalidateHousehold`) antes de sembrar.
  - **Bundle**: `ensure-invoice-income-category` ya no importa los tres `messages/*.json` (~100 KB gz en `/invoices`): usa una constante con los tres nombres, con un test que la compara con los JSON.
  - **Accesibilidad**: los botones de monto (neto y pago) llevan la cifra en su nombre accesible; los errores y avisos de `PayLiabilitySheet` y de `KeypadSheet` van en regiones vivas; los keypads de pago llevan `announceValue`.
    El selector de cliente tiene `label` y avisa si crear el cliente falla.
  - **Diseño**: la antigüedad de una factura pendiente en la lista sale por `StatusBadge` (`ageDays`), sin umbral propio; `t-caption` tal cual en la ficha del pasivo; peso de token en el detalle.

---

## [0.57.0] — 2026-12-03

### Facturación: pagar el IVA o al socio, con historial (#071, E7-5)

Cierra el ciclo del pasivo: lo que se acumuló con los cobros ahora se paga. Sin cambios de esquema, de
dependencias ni de auth. Sin `CHANGELOG-PUBLIC`, seed demo, e2e ni docs: son de #072.

- **`payLiabilityAccount`** (`features/debts/pay-debt.ts`, módulo neutral): la transferencia de una cuenta
  gastable hacia un pasivo, con su FX si las monedas difieren. Valida pasivo, origen de liquidez, monto, tope del
  saldo, saldo mínimo y cotización antes de escribir. Sin cotización entre monedas **no se paga**: nunca rate 1
  (`needs_fx`). `payDebt` pasa a usarla para el capital (mismo instante que el interés); su comportamiento y sus
  tests de #019 no cambian. Lanza `PayLiabilityError`, que extiende `PayDebtError`.
- **Pagar (M4)** `PayLiabilitySheet`: el monto llega con el saldo pendiente y se baja con el keypad (pago
  parcial: baja el acumulado). Si supera el saldo, el error propone la corrección ("Pagá hasta X"). Origen por
  defecto: la cuenta del último cobro (`defaultPaymentSourceId`); se cambia, solo entre gastables (`debtPaymentSources`,
  nunca un `payable`). Fecha: hoy, editable (`InvoiceDateSheet`). Otra moneda: fila de cotización con la sugerida y
  keypad para editarla. Liquidez: si el pago deja la cuenta bajo 0 se bloquea y ofrece pagar lo que alcanza, elegir
  otra cuenta o cargar un ingreso (`checkLiabilityPayment`, puro). Optimista por el outbox, con toast y Deshacer
  (`transactionsRepo.softDelete` del pago). Sin diálogos de confirmación.
- **Dónde está el botón**: en cada fila de "A pagar" de la lista de facturas (la fila ahora lleva al historial) y en
  el detalle de la cuenta `payable`. `PayLiabilityButton` no se dibuja sin saldo ni para un viewer.
- **Historial (M5)** `PayableHistory`: en el detalle de un pasivo, cada cobro sale como "Factura N · cliente" con
  link a `/invoices?invoice=<id>` y cada pago como "Pago desde {cuenta}". Signo y palabra ("+ suma" / "− resta"),
  nunca color; el sentido sale de `computeTransactionEffects`. Con el módulo apagado la fila usa la nota "Factura N"
  del cobro.
- **Gate (C16)**: el detalle de cuenta carga `PayableHistory` y `PayLiabilityButton` con `next/dynamic`, solo si la
  cuenta es `payable` y el módulo `invoicing` está prendido. Test que verifica que `pay-debt.ts` y
  `AccountDetailContent` no importan estáticamente de `features/invoices`.
- **Invalidaciones**: pagar y deshacer reusan `invoiceInvalidationKeys` (facturas, cuentas y movimientos).
- **i18n** ES/EN/PT (`invoicing.pay`, `invoicing.history`), con los namespaces nuevos en `segment-messages`.
- `liabilityKindFor` se extrae de `liabilityRows` para nombrar el pasivo (IVA o socio) desde el botón.

## [0.56.0] — 2026-12-03

### Facturación: "Se cobró", deshacer, anular y rehacer (#070, E7-4)

Conecta la UI de #069 con el repo de #067. Sin cambios de esquema, de dependencias ni de auth. Sin
`CHANGELOG-PUBLIC`: la entrada de cara al usuario es #072. Sin "Pagar" (#071).

- **Se cobró** (detalle de una pendiente): primaria con fecha (hoy por defecto, editable con `InvoiceDateSheet`),
  una línea que dice qué suma la cuenta y toast con Deshacer. Llama a `invoicesRepo.collect` con las labels i18n y
  el usuario real; el rol real del miembro (`useHouseholdMembers`) decide si se ofrece (un viewer no cobra). Editar
  baja a secundaria (un solo violeta). Sin diálogos de confirmación.
- **Deshacer cobro**: solo quien cobró o un owner/admin (`undoAccess`, la misma regla que `canUndoCollect`, que el
  repo vuelve a validar antes de escribir). Para el resto no hay botón: una línea con candado dice quién puede.
  El toast del deshacer ofrece volver a cobrar con la fecha original.
- **Anular una cobrada**: no hay botón (el diseño no lo muestra) y `markVoid` tira el nuevo `voidCollected`, que
  propone la salida: deshacer el cobro primero.
- **Rehacer cobro**: si `checkLegs` detecta que las patas cambiaron, el detalle muestra el aviso y "Rehacer cobro"
  como primaria (misma regla de permiso).
- **Errores tipados → i18n** (`invoice-errors.ts`): `InvoiceError`, `UndoCollectNotAllowedError`,
  `GeneratedTransactionLockedError` y `InvoicingConflictError` salen por `invoiceErrorKey`. Las clases de error se
  mudaron a ese archivo y `invoices-repo` las reexporta: las pantallas de movimientos las necesitan con el módulo
  apagado y no tienen que arrastrar el repo. Test que verifica la clave en ES/EN/PT.
- **Guarda C10 en la UI**: `useGeneratedLockNotice` cubre el detalle de movimiento (borrar y convertir en ajuste),
  la edición (`EditTransactionFlow`), el swipe de la lista y del home (`useDeleteTransactionWithUndo`, que ahora
  devuelve `false` si no borró) y el borrado en lote (saltea las patas y avisa una vez). Con el módulo prendido el
  aviso lleva el número y un link a la factura; apagado, dice cómo desbloquearlo. `INVOICE_OP` sigue importándose
  solo desde `invoices-repo`.
- **Queries**: `invoiceInvalidationKeys` (puro, con test) invalida facturas, patas, sync, movimientos, cuentas y
  saldos (los pasivos `payable` son cuentas) tras cobrar, deshacer, rehacer, anular y resolver un conflicto.
- **Sync**: el detalle muestra el estado (`invoiceSyncStatus`): sincronizada, en camino con conteo, o un banner
  "no se pudo sincronizar" / conflicto con acceso a Más → Sincronización. La lista agrega "falta sincronizar" /
  "no se pudo sincronizar" por fila con una sola lectura del outbox (`invoiceSyncStates`). La pantalla de Sync
  muestra los conflictos de factura y de socio con su número, total y estado (`summarizeInvoiceConflictSide`),
  en vez de un movimiento de "0".
- **Lista**: en desktop, con el detalle abierto, "Nueva factura" baja a secundaria. Cobradas y A pagar se
  alimentan de los datos reales tras el cobro (las invalida el mismo conjunto de keys).
- **i18n** ES/EN/PT, con los namespaces nuevos en `segment-messages`.

## [0.55.0] — 2026-12-03

### Facturación: módulo, lista y alta/edición de facturas (#069, E7-3)

Primera UI del módulo `invoicing`. Sin `CHANGELOG-PUBLIC`: la entrada de cara al usuario es #072. Sin cambios
de esquema, de dependencias ni de auth.

- **Módulo**: interruptor en Más → Módulos (se saca el `Exclude<EnabledModule, "invoicing">` de #066; la
  advertencia al apagar cuenta las facturas). Entrada en Más, `desktop-nav` y el buscador solo con el módulo
  encendido. El buscador arma sus atajos de módulo con `moduleQuickActions` (`lib/search/quick-actions.ts`, puro,
  con test) en vez de seis `if` inline.
- **Gate y carga diferida**: `(app)/invoices/layout.tsx` y `src/app/invoices/layout.tsx` (las pantallas completas
  viven fuera de `(app)`, así que no heredan el primero). Las páginas cargan su contenido con `next/dynamic`.
- **Lista (M1)** `(app)/invoices`: master-detail con `?invoice=<id>` (receta de `accounts/page.tsx`). Héroe
  "pendiente de cobro" por C18 (moneda base si tiene pendientes, si no la mayor; sin convertir), IVA de lo emitido
  sin cobrar, secciones Borradores / Pendientes / A pagar (solo con saldo; sin botón Pagar, es #071) / Cobradas /
  Anuladas, y los cinco estados.
- **Detalle**: solo lectura; Editar, Anular (toast + Deshacer) y Borrar borrador (toast + Deshacer). Sin "Se cobró"
  (#070): queda el lugar marcado, sin botón muerto.
- **Formulario (M2)** `invoices/new` y `invoices/[id]/edit`: neto como héroe con `Keypad`, `TaxRatePicker`
  (22 / 10 / Exento / Otro con tasas a medida guardadas), `TaxOverrideRow` (corregido a mano / calculado /
  volver al calculado), cliente como tag con "crear nuevo", `PartnerPicker` (crear y archivar; el bloqueo propone
  la salida), % del socio 25 / 50 / 75 / Otro, aviso no bloqueante de número + cliente repetidos, cuenta solo
  compartida / no archivada / no `payable`, y resumen en vivo en desktop. Una cobrada solo edita número y nota.
- **Lógica pura con tests**: `invoice-form.ts` (estado, `submitPlan`, reset del impuesto corregido, duplicado,
  cuentas elegibles), `invoice-format.ts` (texto del keypad <-> bigint / bps), `invoice-list.ts` (agrupación, C18,
  pasivos, `daysSince`).
- **Cuenta privada bloqueada**: el formulario de cuenta no deja pasar a privada una cuenta con facturas
  (`hasInvoicesForAccount`), muestra el motivo y propone la salida. El repo de Facturación se importa de forma
  diferida para que el formulario de cuentas no lo cargue con el módulo apagado.
- **i18n** ES / EN / PT: `invoicing.list`, `invoicing.detail`, `invoicing.form`; segmentos `root` (formulario) y
  `app` (lista y detalle).
- **Ronda de QA**: el contenedor master-detail pasa a `InvoicesPageContent.tsx` (carga diferida desde un `page.tsx`
  delgado, así `useInvoice` y el repo no llegan al cliente con el módulo apagado). Formulario a 1440 en dos
  columnas (form de 560 px + tarjeta Resumen con superficie), header de la lista con flecha atrás, filas del
  formulario con chevron, Nota como fila con sheet, fecha narrativa ("Hoy · 3 dic"), cuenta sugerida resuelta al
  cargar las cuentas (`resolveAccountId`), aviso en línea al descartar el neto por cambiar a una cuenta con otros
  decimales, `toast.error` en los errores y `account-visibility-guard` leyendo Dexie directo.

---

## [0.54.1] — 2026-12-03

### Cuentas a pagar fuera de la captura, el home y las sugerencias (#068, E7-2c)

Las cuentas `payable` (pasivos de Facturación) solo las mueve Facturación: no se ofrecen para cargar a mano.
Sin pantallas nuevas: sin `CHANGELOG-PUBLIC`.

- **`isSpendableAccount`** (`balances.ts`): `kind !== 'payable'`. `LIABILITY_ACCOUNT_KINDS` suma `payable`
  (sin saldo mínimo, cuenta como pasivo en el patrimonio); tarjeta y préstamo no cambian.
- **Fuera de**: `rankAccountsByUsage` / `rankRecentAccountsByUsage`, `lastUsedAccount` (que además ignora los
  movimientos con `invoiceId`), `AccountPickerSheet`, `DetailsSheet`, el destino de transferencia,
  `transfer-suggestion` y el carrusel del home (`splitHomeAccounts`).
- **Otros selectores** que ofrecerían una `payable`: cuenta del recurrente (y la de reserva), de la meta, del
  import CSV, de liquidación de un trade, la cuenta vinculada de una deuda nueva, el pago "era un pago" de un
  gasto y la elección de cuenta por voz.
- Ronda 2: `cardPaymentSources` (pago de tarjeta), la cuenta vinculada de una deuda (alta y edición) y
  `EditTransactionFlow` también la excluyen; `payDebt` y `addToDebt` la rechazan como cuenta de deuda (la paga
  `payLiabilityAccount`, #071). Las listas de los selectores viven en `lib/reference/account-pickers.ts`, con tests.
- Cuentas sigue mostrando la `payable`: ahí se ve el historial y se paga (#071).

---

## [0.54.0] — 2026-12-03

### Facturación: cálculos, cobro, pasivos y guarda de movimientos generados (#067, E7-2b)

Lógica y repos, sin pantallas (E7-3 en adelante): sin `CHANGELOG-PUBLIC`.

- **`invoice-math.ts`** (`features/invoices`, puro, `bigint`): impuesto half-even en bps, `total = neto +
  impuesto` exacto, impuesto corregido a mano (`tax_overridden`) que se descarta al cambiar neto o tasa
  (`applyTaxChange` avisa cuándo), parte del socio half-even con `propio + socio = neto` (puede dar 0, C04),
  presets 22 / 10 / 0 y tasas a medida reutilizables, y completitud (`missingForIssue`): un borrador vale con
  número, cliente o neto (decisión de Marco).
- **`liability-accounts.ts`**: ids UUID v5 de los pasivos (`invoice-tax:{hogar}:{moneda}` /
  `invoice-partner:{socio}:{moneda}`) con el namespace `PERZE_UUID_NAMESPACE` (constante nueva, fija) y
  `ensureLiabilityAccount`: crea, desarchiva o restaura, nunca un `add` a ciegas (C07).
  `assertLiabilityRowSameHousehold` cierra el pendiente de seguridad de #065 y `sync-worker` lo aplica tras un
  23505 de una cuenta `payable`.
- **`collection.ts`**: `buildCollection` arma las patas (ingreso propio + transferencias desde cada pasivo,
  `structural` en `classifyCashFlow`), con el mismo rate congelado y `pending` sin cotización; `diffLegs` compara
  lo esperado con lo vivo.
- **`invoicesRepo`** (nuevo): alta/edición/borrado/lista con la cuenta compartida y la moneda de la cuenta
  validadas como la base; `collect` en UNA transacción Dexie con el outbox; `undoCollect` valida ANTES de
  escribir (autor u owner/admin, C11 opción A) y lanza `UndoCollectNotAllowedError`; anular y deshacer la
  anulación; `checkLegs` + `redoCollect`; cambiar el número de una cobrada reescribe la nota de las patas (C19);
  `hasInvoicesForAccount` para que #069 bloquee pasar a privada una cuenta con facturas.
- **`invoicePartnersRepo`** (nuevo): CRUD sin borrado; archivar con saldo distinto de 0 en algún pasivo
  se bloquea, con saldo 0 archiva al socio y sus pasivos.
- **`accountsRepo`**: `create` con `id` opcional, `restore`, y guarda de las cuentas `payable` (no se borran,
  se archivan solo con saldo 0): `PayableAccountProtectedError`.
- **`transactionsRepo` (C10)**: guarda única en `update`, `softDelete` y `restore` para filas con `invoiceId`
  (rechaza monto, cuenta, contracuenta, fecha, tipo, moneda y borrado; permite categoría, nota y tags), con el
  flag `INVOICE_OP` solo para `invoicesRepo`. Error tipado `GeneratedTransactionLockedError`. No rige para el
  sync (`adoptServerRow`, `discardLocal`). Los tests de #066 que simulaban el deshacer con `softDelete` pasan
  `INVOICE_OP`.
- **`tagsRepo.remove`**: deja `clientTagId = null` en las facturas locales, sin encolar (C08).
- **`conflictsRepo`**: `keepLocal`/`keepServer` para `invoices` e `invoice_partners`, y
  `listInvoicingForHousehold`. La pantalla de Sync todavía no los lista (E7-3/4).
- **`ensureInvoiceIncomeCategory`**: categoría de ingreso "Facturación" al primer cobro (patrón de "Intereses").
- **Hooks**: `use-invoices.ts` (keys tipadas) e `invoice-sync-status.ts` (C06: estado de sync de la factura, sus
  patas y sus pasivos, leído del outbox).
- **i18n** ES/EN/PT: `invoicing.*` (nombres de categoría y pasivos, nota de las patas y un mensaje por código de
  error).

#### Ronda 2: correcciones de QA y seguridad, migración de endurecimiento

- **Conflictos de facturas**: el fetch del servidor usa `INVOICES_COLUMNS` / `INVOICE_PARTNERS_COLUMNS`
  (`conflictColumns` en `sync-config`) y el mapper normaliza montos que lleguen como número; antes
  `keepServer` rompía con `bigint`. `keepLocal` con el servidor ya cobrado se bloquea
  (`InvoicingConflictError`) y, si los dos están cobrados, estado, `collected_at`, montos, socio, cuenta y
  moneda salen del servidor. Se valida que el id y el hogar del conflicto coincidan antes de escribir.
- **Sync**: `LiabilityAccountOwnershipError` es terminal (`outbox.markDead`, sin reintentos) y el chequeo tras
  un 23505 exige `kind = 'payable'`, mismo hogar y misma moneda.
- **`redoCollect`**: valida el permiso ANTES de `prepareCollection` (y de nuevo adentro de la transacción),
  reusa el FX congelado de las patas viejas y deriva el día con `localDayIso` en vez de cortar el timestamp.
  La categoría "Facturación" se crea dentro de la transacción del cobro: si falla, no queda. Test de
  atomicidad con una falla a mitad del cobro.
- **`ensureLiabilityAccount`** restaura con `accountsRepo.restore`.
- **`invoice-math`**: bps no enteros o fuera de 0..10000 lanzan `InvalidBpsError`; tests de empates con 825 bps
  y neto grande. Una factura emitida que queda sin cliente sigue emitida.
- **Socios**: el error de socio archivado propone desarchivarlo, y archivar un socio con facturas emitidas sin
  cobrar se bloquea (`partnerHasPendingInvoices`).
- **ESLint**: `INVOICE_OP` solo se importa desde `invoices-repo.ts` y `transactions-repo.ts` (y tests).
- **Migración `20261204090000_invoicing_hardening.sql`** (solo triggers, OK de Marco; revisada por seguridad y
  por el crítico antes de aplicarse):
  - Factura cobrada: no cambia de estado ni se borra con patas vivas, y no cambia montos, tasa, fechas, socio,
    cuenta ni moneda.
  - Pasivos `payable`: solo con su id v5 (`perze_uuid_v5`, con `pgcrypto`) en INSERT y UPDATE de
    kind/id/moneda/hogar; no dejan de ser `payable`; ningún otro tipo de cuenta puede usar un id v5 (I01).
  - Patas de factura: inmutables en monto, cuentas, tipo, moneda, contramoneda, estado (`status`, I02) y fecha.
  - Las consultas previas incluyen la verificación del v5 contra Postgres real. Se documentó que un patch de
    factura rechazado se reintenta 8 veces y queda `dead`, y cómo se recupera.
  - pgTAP `37_invoicing_hardening.sql` verifica SQLSTATE y mensaje de cada trigger y cubre el patch de fila
    completa; `36_invoicing.sql` usa el id v5 en sus pasivos.
- **Sync (más → sincronización)**: resolver un conflicto de factura bloqueado (`keepLocalBlocked`,
  `conflictMismatch`) muestra el motivo en un aviso en vez de fallar en silencio. `transactionsRepo` también
  bloquea `status`, `counterCurrencyCode` y `counterFxRate` de las patas (paridad con el servidor).

---

## [0.53.0] — 2026-12-03

### Facturación: tipos, Dexie v14 y sync de facturas y socios (#066, E7-2a)

Solo capa de datos y sync: no hay pantallas ni lógica de cobro (E7-2b/2c/3 en
adelante), así que sin `CHANGELOG-PUBLIC`.

- **Tipos** (`db/schema.ts`): `EnabledModule` suma `invoicing`, `AccountKind` suma
  `payable`, filas `InvoiceRow` e `InvoicePartnerRow` (montos `bigint`, nulables
  en borrador) y `TransactionRow.invoiceId`/`invoiceLeg`. `NewTransactionInput`
  los deja opcionales (default `null`), igual que `tradeId`.
- **Dexie v14** (`db/client.ts`): tablas `invoices` e `invoicePartners` y el índice
  `transactions.invoiceId`. El upgrade backfillea `invoiceId`/`invoiceLeg` a `null`
  en las transacciones existentes; no se pierde nada.
- **Sync**: `invoices` e `invoice_partners` en `SYNC_TABLES` con `client_rev` y
  `conflictSensitive`; `transactions` manda `invoice_id`/`invoice_leg`. Columnas en
  `sync-columns.ts` (montos como `::text`) y mapeos `invoiceFromRow`/
  `invoicePartnerFromRow` en `hydrate.ts`.
- **Pull** (`pull.ts`): refresh completo de las dos tablas filtrando
  `deleted_at IS NULL` (C01: el SELECT de RLS no lo filtra); lo anulado en otro
  dispositivo se poda de Dexie. `PullResult` suma `invoices` e `invoicePartners`.
- **`sync-worker.ts`**: 23505 al insertar una pata de factura (C03, antes de la rama
  de recurrentes). Misma fila ya subida: éxito. La pata viva del servidor es una que
  este dispositivo soft-borró y tiene pendiente (deshacer + volver a cobrar): no
  descarta, reintenta. Si no, otro dispositivo cobró primero: descarta la pata local
  con sus tags y entradas de outbox, y el patch de la factura cae en el flujo de
  conflicto existente. Además, un 42501 de una pata cuya factura todavía no está en el
  servidor es transitorio (reintenta con backoff); con la factura ya en el servidor
  se propaga el error real.
- **Endurecido tras QA**: el descarte de la pata solo corre si el 23505 es del índice
  `transactions_invoice_leg_uniq` (otro constraint reintenta con el error original). El
  borrado pendiente solo cuenta si es un `update`/`delete` que soft-borra la pata del
  servidor: `pending`/`failed` reintenta; `dead`/`conflict` nunca va a subir, así que la
  pata nueva no se descarta y queda en `conflict` (visible, con la pata del servidor como
  versión remota). El error de espera por factura ausente incluye el `code` y el
  `message` del 42501.
- **Purga y demo**: `wipeLocalHouseholdData` y `clearHousehold` vacían las dos tablas
  (y sus entradas de outbox/conflictos).
- **Cuenta `payable`**: `accountKindSchema` la acepta (la crea `invoicesRepo`); el
  formulario de usuario no la ofrece (su lista de tipos es explícita, y el
  `onboarding-store` tampoco). `ACCOUNT_KIND_MESSAGE_KEY`, `ACCOUNT_KIND_ICON`,
  `ACCOUNT_KIND_LABEL` y `reference.accountKind.payable` en ES/EN/PT.
- **Módulos**: `more/modules` y `module-layouts.test` tipan con
  `Exclude<EnabledModule, "invoicing">` hasta que E7-6 sume la pantalla del módulo.
- **Tests**: `sync-worker-invoicing.test.ts` (servidor en memoria con el índice único
  de pata viva y el 42501/23503 de `tx_insert`: convergencia con el pasivo fallando una
  vez, factura rechazada, doble cobro, deshacer + recobrar, pata antes que factura) y
  casos nuevos en `sync-config`, `pull`, `client` (v14), `purge-household-local` y
  `validation/account`.

## [0.52.1] — 2026-12-03

### Tipos de Supabase regenerados tras aplicar E6 y E7

- `database.types.ts` regenerado con `pnpm db:types` después de aplicar `20261202090000` (#018) y `20261203090000` (#065): suma `fx_overrides.scope`/`reason`, `fx_override_rate`, `invoices`, `invoice_partners` y `transactions.invoice_id`/`invoice_leg`.
- `fx-overrides-repo.ts` y `/api/fx`: fuera la constante `SCOPE_COLUMN` y los casts provisorios de #018; los filtros usan `.eq("scope", ...)` tipado. Queda un solo cast justificado: `rate` viaja como texto para no perder precisión y los tipos generados lo declaran `number`.

## [0.52.0] — 2026-12-03

### Facturación: esquema de datos (#065, E7-1)

Solo base de datos y docs: no hay cambios de código de la app ni nada visible
para quien usa PERZE (por eso sin `CHANGELOG-PUBLIC`). Los tipos de Supabase y
el cliente van en #066.

- **Migración `20261203090000_invoicing.sql`** (la aplica Marco, después de
  `20261202090000` de #018; consultas previas A–G de solo lectura, rollback
  completo y nota de despliegue en el encabezado):
  - Tablas `invoice_partners` e `invoices` (Patrón A, `client_rev`, soft delete,
    `household_id`/`created_by` inmutables por trigger) con CHECKs de montos y
    de socio que aplican solo fuera de borrador (C04) e `invoices.tax_overridden`.
  - `transactions.invoice_id` + `invoice_leg` (`own`/`tax`/`partner`, pareados) y
    el índice único de pata viva `transactions_invoice_leg_uniq`: garantía del
    servidor contra el doble cobro (C03).
  - `accounts.kind` suma `'payable'` (el CHECK inline se busca en `pg_constraint`
    y se recrea como `accounts_kind_check`) y `enabled_modules_valid` suma
    `'invoicing'` (séptimo módulo).
  - RLS con `USING` y `WITH CHECK` reales y pertenencia al hogar de las FK; el
    SELECT no filtra `deleted_at` (C01). `tx_insert` y `tx_update` validan que
    `invoice_id` sea del mismo hogar, y el trigger `transactions_invoice_immutable`
    impide cambiar `invoice_id`/`invoice_leg` una vez seteados (solo NULL → valor).
  - La cuenta de cobro tiene que ser compartida (`visibility = 'household'`,
    decisión de Marco) y la moneda de la factura la de la cuenta (trigger).
    Cualquier writer edita y anula facturas ajenas (decisión 9); deshacer un
    cobro es solo del autor u owner/admin (cliente y `tx_update`).
  - Índices parciales de FK: `transactions.invoice_id`, `invoices.partner_id`,
    `account_id` y `client_tag_id`.
  - El `DO` que reemplaza el CHECK de `accounts.kind` aborta si no encuentra
    exactamente uno.
  - Purga: `purge_household_data_step` borra facturas y socios en el paso
    `'transactions'` (C09). Move: `check_move_accounts_preconditions` rechaza
    cuentas `payable`, cuentas con cualquier factura (anulada o borrada) y
    cuentas con cualquier movimiento con `invoice_id` (borrado incluido).
- **pgTAP `36_invoicing`** (61 aserciones): aislamiento A/B (también socios),
  viewer contra writer, soft delete de un escritor, CHECKs, pata viva única,
  `tx_update` entre hogares e inmutabilidad de la pata, cuenta privada, moneda,
  tag borrado, purga y move.
- **Docs:** `CLAUDE.md` (siete módulos, `kind = 'payable'`, `invoice_id`/
  `invoice_leg`, excepción acotada de UUID v5 para los pasivos de Facturación),
  `README.md` (siete módulos) y `docs/01-arquitectura-datos.md` (§ 2.3, § 2.5,
  § 2.10 nueva, § 3, § 7).
- **Desvíos del plan v2:** el move bloquea por cualquier factura y no solo las
  vivas; el helper de move que se reemplaza es
  `check_move_accounts_preconditions` (`20260808120000`; `20260812090000` no
  redefine `move_accounts_to_household`), así preflight y ejecución fallan
  igual; el `WITH CHECK` de UPDATE no usa la tautología
  `household_id = (SELECT t.household_id)` sino el criterio real del `USING`.

---

## [0.51.1] — 2026-12-03

### Dólar tarjeta del día: una sola regla de tasa y solo para tarjetas (#018)

- **Migración `20261202090000_fx_overrides_scope_tiebreak.sql`** (la aplica
  Marco; consultas previas A–D de solo lectura en el encabezado):
  `fx_overrides.scope` (`'all'` | `'credit_card'`), CHECK `rate > 0` y de rango
  `1e-9..1e9` (`NOT VALID`, validados si no hay filas fuera), tarjeta = override
  de un día, trigger de inmutabilidad extendido, `created_at` acotado a `now()`,
  policy de UPDATE con `USING` y `WITH CHECK` reales, y `fx_override_rate()` en
  SQL como **único desempate** (scope específico → `valid_from` → `created_at` →
  `id`). El cron de recurrentes usa esa regla y aísla cada regla con
  `EXCEPTION` (una rota ya no frena a las demás). pgTAP `35_fx_overrides_scope`.
- **Cliente:** `pickOverride` (`src/lib/fx/override-pick.ts`) replica la regla,
  probado con el mismo fixture F01–F09 que el pgTAP. `fxRepo.resolve({ scope })`;
  la tasa de tarjeta solo entra si la cuenta es `credit_card`
  (`captureScopeFor`): nunca otras cuentas, patrimonio ni inversiones.
- **Captura y edición:** ajustar la tasa en una tarjeta guarda el override del
  día para el hogar (`setCardDayOverride`, Dexie v13 `fxCardOverrides`); el
  aviso `CardRateNotice` ofrece **"Usar la habitual"**. En cuentas que no son
  tarjeta, el ajuste sigue siendo solo de ese movimiento (#054).
- **Cambios de comportamiento:** un override local de hoy ya no rige en fechas
  pasadas; entre las dos direcciones gana la más reciente. `/api/fx` lee el
  override por la RPC.
- Con la migración sin aplicar el cliente degrada (los overrides no
  sincronizan) sin bloquear la captura: **aplicar la migración antes de
  desplegar**. Después: `pnpm db:types` y quitar los casts `SCOPE_COLUMN`.
- Fuera: #059 (recurrentes con tarjeta sin override del día), #054.

## [0.51.0] — 2026-12-03

### Modo demo sin ningún pedido a Supabase (#052)

- **Guardia en el fetch** del cliente (`src/lib/supabase/demo-fetch.ts`) con
  dos señales (`src/lib/demo/demo-session.ts`): **fuerte** (cookie de demo, sin
  cookie de sesión, base `"perze"` y todos los households del usuario demo) y
  **débil** (solo cookie). Con la fuerte, un GET a `/rest/v1` devuelve `200 []`
  (o 406 si pide objeto) y el resto `400 PERZE_DEMO`; con la débil sola el
  pedido sale (fail-open) y se registra una vez. Sin cookie de demo,
  passthrough puro.
- `withAuthPassthrough` deja salir `/auth/v1/*` solo durante las acciones del
  usuario (pedir/verificar código, link del mail), con timeout de 30 s.
- Con la señal fuerte: el tick del sync no drena ni hace pull y limpia los
  restos con `clearDemoOutboxLeftovers` (revalida en su transacción);
  `pullFromRemote`/`hydrateFromRemote` no tocan Dexie (calculan la marca antes
  con `ensureDemoDbFlag`); Realtime no abre canal; `fx-repo`, monedas, precios
  e instrumentos no llaman a `/api`. `outbox.enqueue` encola **siempre** (nunca
  descarta: un caché viejo no puede perder un dato real).
- `pending-card-links`, `pending-debt-links`, `ensure-on-server` y la guarda
  del sync loop pasan a la señal fuerte: un usuario real con una cookie de demo
  vieja ya no pierde vínculos pendientes.
- E2E hermético `e2e/demo-no-supabase.spec.ts` (URL ficticia, corta HTTP y
  websockets; aborta si la URL es real) y `PW_ONLY_DEV=1` en
  `playwright.config.ts` para no levantar el servidor PWA.
- Fuera: deudas y resúmenes locales en demo (#052b).

## [0.50.13] — 2026-12-03

### Pagar una deuda con transferencia, interés como gasto y sumar a la deuda (decisión de Marco)

- **Pagar** (`PayDebtSheet`, `pay-debt.ts`): el capital es una transferencia
  cuenta → préstamo (no un gasto); el interés, opcional, es un gasto en la
  categoría "Intereses" (`interest-category.ts`, buscada por los tres nombres
  localizados y creada recién después del chequeo de fondos). Capital topeado
  al pendiente de la cuenta (`principalExceedsOutstanding`). Saldar arranca con
  interés 0.
- **Después de guardar el capital nada tira**: si falla el interés devuelve
  `interestFailed`, si falla el vínculo de la cuota devuelve `linkPending` — un
  reintento duplicaría la transferencia.
- **Cuotas**: una cuota con vínculo pendiente (`pending-debt-links.ts`, `meta`
  + set en memoria para demo) no se puede volver a pagar y se muestra
  "sincronizando".
- **Sumar a la deuda** (`AddToDebtSheet`): transferencia préstamo → cuenta.
- **Cuenta de la deuda** (`debt-account.ts`, `LinkDebtAccountSheet`): el alta
  con "¿Dónde entró la plata?" crea primero la deuda y después la cuenta
  `loan` y la transferencia; las deudas viejas se vinculan con solo el capital
  pendiente. Si falla el vínculo sin plata movida, la cuenta se archiva; si la
  transferencia ya se registró, queda activa y elegible en "Vincular una
  existente" (`linkLaterExisting`).
- `debtOutstanding`: con cuenta `loan` vinculada en su moneda, manda el saldo
  de la cuenta (incluye lo sumado); con una tarjeta, el cronograma.
- `transferBlockedByBalance` (`transfer-guard.ts`): bloquea transferir desde
  liquidez sin saldo; los orígenes pasivos pueden ir a negativo.
- Pago entre monedas **sin cotización**: se bloquea (Confirmar deshabilitado y
  `PayDebtError` en `payDebt`). Con el monto anclado al destino,
  `saveDraftAsTransaction` dejaba el origen en 0 y bajaba la deuda entera sin
  quedar pendiente (#020). Sumar a la deuda y el alta sí quedan pendientes.
- Integración sobre etapa/5: namespace `debtPayment` en `SEGMENT_MESSAGES.app`.
- Tests: `pay-debt.test.ts`, `debt-outstanding.test.ts`, `pending-debt-links`,
  `interest-category`, `transfer-guard`.

## [0.50.12] — 2026-12-02

### Saldo insuficiente: el aviso propone la salida

- El bloqueo con saldo mínimo 0 se mantiene en cuentas de liquidez; ahora el
  aviso inline (`FundsShortfallNotice`) muestra disponible y faltante exactos
  y ofrece: **Cargar ingreso** (estaciona el gasto en el store —`parked`,
  `parkDraft`, `resumeParked`— y lo restaura al guardar o volver), **Ajustar
  saldo** (`AdjustBalanceSheet` con Deshacer, vía
  `create-reconcile-adjustment.ts` extraído de reconcile) y **Usar {cuenta}**
  si otra de la misma moneda alcanza. Con PIN bloqueado solo "Cargar
  ingreso", sin cifras.
- Con `parked` activo, cambiar de tipo o la voz restauran el gasto antes;
  cualquier guardado con `parked` lo restaura.
- `Banner`: prop `actions` (44 px) y `message: ReactNode`.
- Tap en categoría sin saldo: háptico, pulso del aviso y re-anuncio.
- Con el aviso visible se ocultan Voz/Detalles y se compacta el layout
  (entra a 375×812).
- Transferencias y `PayCardSheet` sin cambios.

## [0.50.11] — 2026-12-02

### Transferencia entre monedas sin cotización: el destino no acredita 1:1

- Migración `20260824090000_transfer_pending_fx_no_identity_credit.sql`
  (**la aplica Marco**; correr antes el SELECT de detección del
  encabezado): `recompute_account_balance` y `summary_account_balances`
  acreditan 0 en el destino si la transferencia cruza monedas y
  `counter_amount` es NULL. Misma moneda sigue 1:1. Recalcula los saldos
  destino afectados. pgTAP `34_transfer_pending_fx.sql`.
- Cliente: `save-transaction` / `update-transaction` guardan sin
  `counter_amount` si no hay tasa; `transferCreditAmount` en
  `computeTransactionEffects`, `pay-card` y el detalle de cuenta.
- `isPendingTransfer`: cuenta en `isMissingRate`, en el filtro "sin
  cotización" y como `needsFx` de magnitud 0 en `classifyCashFlow` (Home y
  listas dan el mismo conteo).
- `/accounts/resolve-fx` resuelve transferencias pendientes:
  `resolvePendingTransferFx` completa `counter_amount` (bigint, half-even) y
  acredita el destino vía outbox.

## [0.50.10] — 2026-12-02

### Transferencia con cuentas sugeridas

- `resolveTransferDefaults` (`src/lib/analytics/transfer-suggestion.ts`):
  origen = cuenta de la captura o última usada; destino = par más frecuente
  desde ese origen o última transferencia. Excluye archivadas y origen =
  destino.
- Flujos precargados (`isPreloadedDraft`: el borrador trae destino, monto o
  pin): el origen queda vacío y solo vale el destino del prefill.
- `sourcePickerAccounts` excluye el destino del selector solo en
  transferencias; `setKind` limpia destino, override de tasa y pin al salir de
  transfer.

## [0.50.9] — 2026-12-02

### Gasto sin cotización: un solo criterio en filas, totales y resúmenes

- `isMissingRate` / `countMissingRate` (`src/lib/fx/missing-rate.ts`): un
  movimiento no tiene cotización si falta `originalRate` (con original
  presente), `fxRate` o `amountBase`. Transferencias y ajustes nunca.
- Lo comparten `classifyCashFlow`, `rowRateDisplay`, `dayNetSummary`,
  money-flow, detección de anomalías, colchón de metas y los conteos de Home,
  Análisis y Deudas. Antes, un gasto recién capturado sin tasa (`amount` 0)
  entraba como incluido: el día y el resumen mostraban `+$U 0,00` y el Home
  contaba 1 de 2.
- Resumen del período: `NeedsFxBanner variant="excluded"` ("N sin
  cotización, fuera del total") con acceso a resolver.
- Pendiente: el mail del resumen mensual (`TODO(#053-mail)`, Edge Function) y
  resolver el par original → cuenta desde el detalle.

## [0.50.8] — 2026-12-02

### Cuotas de tarjeta en otra moneda: totales en la moneda de la tarjeta

- `/accounts/[id]/installments` sumaba planes en moneda base con montos de
  una tarjeta en USD. Decisión de Marco: los totales van en la moneda de la
  tarjeta. `convertScheduleForProjection` (`installment-projection.ts`)
  convierte principal e interés (bigint, half-even) con la cotización de hoy
  (`useLiveFxRates`, un par por moneda distinta).
- Sin cotización (o deuda sin moneda conocida) el plan queda fuera del total,
  con aviso "N planes en otra moneda sin cotización"; nunca rate 1. Si quedan
  todos fuera, el total es "—" y no se dibuja el gráfico.
- Las filas de cada plan siguen en la moneda de su deuda.
- Tests: misma moneda, conversión, sin tasa, distinta precisión (JPY, BTC),
  half-even y dirección del par. Sigue de #045.

## [0.50.7] — 2026-12-02

### Separador decimal coherente en todas las pantallas (REC-07)

- Causa: `formatAmount`, `formatAmountCompact` y `formatNumber` tenían
  `locale = "es-UY"` por defecto, mientras `<Amount>` usa el idioma de la UI.
  Con "Según el idioma" y la UI en inglés, el hero del Home salía con punto y
  ~120 llamados sin `locale` con coma.
- Sin `locale` explícito, los formateadores toman el idioma de `<html lang>`
  (en el servidor, español). Con `locale` explícito (mails) nada cambia.
- Guardia: `no-adhoc-number-format.test.ts` falla si aparece
  `Intl.NumberFormat`, `toLocaleString` o `toFixed` fuera de `lib/money`
  (excepciones justificadas: mail mensual y coordenadas SVG).
- QA en demo: ES, EN y EN con coma forzada, 37 montos por combinación en 7
  pantallas, sin errores de hidratación.

## [0.50.6] — 2026-12-02

### Login y OTP: errores traducidos y autofill del código (UX-08, UX-16)

- `mapAuthError` (`src/lib/auth/auth-error.ts`) traduce el error de auth a
  `onboarding.authError.*`: red, rate limit, `otp_expired`, código inválido y
  genérico. Ya no se muestra `error.message` crudo de Supabase.
- Verify: un error de red conserva el código, no lo marca inválido y ofrece
  "Reintentar" (no gasta otro mail). Guard contra doble tap (`inFlight`).
- `OtpInput`: un valor de varios dígitos (autofill de iOS/Android o pegado) se
  distribuye en las casillas; sin `maxLength=1`; props `autoFocus` y
  `focusKey` (refoco tras error).
- Sin cambios en las llamadas de auth. Revisión de seguridad: sin
  enumeración de cuentas ni fugas en los mensajes.

## [0.50.5] — 2026-12-02

### Targets táctiles de 44 px en captura, home y onboarding (UX-06)

- `.tap-44` (`globals.css`): pseudo-elemento que amplía el área táctil a
  `--touch-min` sin agrandar lo visible. Se aplica en `Chip`,
  `SegmentedControl` (sm), `SectionGroup`, `InsightCard`, `DismissibleNotice`,
  `ContextualTooltip` y `ReminderBanner`.
- `/add`: selector de cuenta 24 → 44 px de alto; invertir y el ojo de
  privacidad del Home pasan a `IconButton` (44×44); voz y Detalles a 44.
- Onboarding y verify: "Tengo un código de invitación", "Probar con datos de
  ejemplo", "Reenviar código", "Cambiar email" y "Pegar código" a 44 de alto.
- Medición antes/después con `elementFromPoint` en demo. Quedan "Ver todos"
  (42) y USD con el tooltip abierto (41) por solape con controles vecinos.

## [0.50.4] — 2026-12-02

### Movimiento sin cotización: monto original y marca en vez de `$U 0` (REC-04)

- Un gasto en otra moneda sin cotización se veía `Restaurants $U 0.00` en la
  lista y "Unresolved — needs_fx" en el detalle. `rowRateDisplay` /
  `transactionRowRate` (`src/lib/fx/row-rate.ts`) deciden el monto a mostrar:
  si `amount` es el placeholder 0, la fila muestra el original con signo
  (`-AR$ 180,00`) y la marca "Sin cotización" (prop `noRate` de
  `TransactionRow`) en Movimientos, Home, Cuenta y ciclo de tarjeta.
- Detalle: hero con el monto original (`TransactionHeroAmount`) y copy i18n
  "Sin cotización ARS → UYU" en vez de `needs_fx`.
- Encabezado del día: si todas las filas del día quedan excluidas por falta de
  cotización, "—" en lugar de `+$U 0,00` (`dayNetSummary`).
- Pendiente (#053): un gasto recién capturado sin tasa se clasifica como
  incluido en `classifyCashFlow` y su día sigue mostrando `+$U 0,00`.

## [0.50.3] — 2026-12-02

### Deshacer al archivar o borrar (UX-10)

- Metas, presupuestos, recurrentes, portafolios, etiquetas y comercios
  archivaban o borraban con un toast sin acción. Ahora `showUndoToast`
  (`src/lib/undo-toast.ts`, 6 s) ofrece Deshacer en las 5 pantallas; si
  deshacer falla, toast de error (`common.undoFailed`).
- Repos: `unarchive` en goals, budgets y recurring rules (`archivedAt = null`
  por outbox); `restore` en portfolios (`deleted_at = null`, misma vía directa
  que `softDelete`); `restore(row)` en tags y payees reinserta la fila con el
  mismo id (`clientRev` + 2, queda detrás del delete en el outbox).
- Tests de `unarchive`/`restore`, del helper y de Deshacer por pantalla
  (repo + invalidación de la query).

## [0.50.2] — 2026-12-02

### Metas vinculadas a una cuenta en otra moneda: progreso convertido (TEC-10)

- El progreso de una meta usaba `account.currentBalance` con
  `goal.currencyCode`: una meta de $U 100.000 con una cuenta de US$ 2.000
  mostraba 2 %. Ahora el saldo se convierte a la moneda de la meta con la
  cotización de hoy (`useLiveFxRates`, una query por par, `liveRecalc`).
- `goal-progress.ts`: progreso puro en bigint (USD, BTC, JPY, misma moneda,
  sin rate).
- Sin cotización: saldo nativo + `StatusBadge` neutral "Sin cotización
  USD → UYU", sin barra ni %; en el detalle, "Cargar cotización" → `/currencies`.
  Nunca rate 1 ni 0 %.
- Alta de meta: el picker oculta cuentas archivadas y avisa la conversión.
- Cuotas de tarjeta en otra moneda quedan para #051 (decisión pendiente).

## [0.50.1] — 2026-12-02

### Patrimonio no cae a 0 si inversiones no carga (REC-02)

- `useNetWorth` hacía `await computeInvestmentsValue()` dentro del `queryFn`:
  si `portfolios` fallaba, toda la query quedaba en error (Home en skeleton
  infinito, Análisis en `$U 0,00`). Ahora la falla se captura, el patrimonio
  se calcula con las cuentas y el resultado expone `unavailableSources`.
- Resultado degradado con `staleTime: 0` para que se vuelva a pedir al
  remontar.
- Aviso `Banner status="warning"` ("Inversiones no disponibles: el patrimonio
  no las incluye") en Home, `/analytics`, `/analytics/net-worth` y Cuentas.
- Tests: falla de portfolios (rojo contra el código anterior), carga ok,
  pendiente sin `data` y refetch tras recuperarse.

## [0.50.0] — 2026-12-02

### `ModuleGate` en todas las sub-páginas de cada módulo (TEC-11)

- Un `layout.tsx` de servidor por módulo (`budgets`, `goals`, `recurring`,
  `debts`, `investments`, `family`) envuelve todo el subárbol en
  `<ModuleGate>`. Antes solo los `page.tsx` raíz tenían gate: con el módulo
  apagado, un deep link, el historial o el buscador renderizaban `new`,
  `[id]`, `edit`, `family/*` o `investments/*` y corrían sus queries.
- Se quitó el gate duplicado de los `page.tsx` raíz (mismo fallback:
  `null` + `router.replace("/")`).
- Test por módulo con el layout real: apagado no monta el hijo, prendido sí.

## [0.49.4] — 2026-12-02

### i18n: mensajes por segmento, no el catálogo entero (PERF-04, fase 1)

- `IntlBoundary` ya no serializa `getMessages()` completo: manda solo las rutas
  del mapa `SEGMENT_MESSAGES` (`src/i18n/segment-messages.ts`) para `root`, y
  los segmentos `onboarding` y `(app)` suman las suyas con
  `SegmentIntlProvider` + `SegmentIntlMerge` (un provider anidado reemplaza,
  no fusiona, así que se fusiona del lado cliente con `useMessages()`).
- `(app)/layout.tsx` pasa a ser layout de servidor; el shell cliente se movió
  tal cual a `(app)/app-shell.tsx`.
- Test de cobertura con la API de TypeScript: falla si una clave usada por un
  archivo de un segmento no está en su mapa ni en el de sus ancestros, si una
  ruta del mapa no existe o si un hijo repite lo del padre.
- HTML (ES, demo, gzip): `/add` 37,6 → 15,9 KB, `/start` 39,6 → 17,9 KB,
  `/onboarding/welcome` 38,5 → 19,4 KB. `/` sin cambio (fase 2 a decidir).

## [0.49.3] — 2026-12-02

### motion con LazyMotion (PERF-03)

- `MotionProvider` (en `Providers`) monta `LazyMotion` con `domAnimation`
  diferido y `strict`; los 15 archivos usan `m.*` de `motion/react-m` (el
  barrel de `motion/react` arrastraba el motor al first-load).
- `domMax` solo en el carrusel de `/onboarding/welcome` (único `drag`), con un
  `MotionMaxProvider` anidado.
- `CountUp` importa `animate` en diferido.
- First-load (gzip): `/` −28 KB, `/add` −27 KB; el chunk de 248 KB de motion ya
  no entra en las 117 rutas (quedan ~18 KB de core).
- QA en demo: morph de guardado, flex de `AmountStep`, swipe del onboarding y
  `PageEnter` sin cambios; sin errores de `strict`.

## [0.49.2] — 2026-12-02

### Radar de categorías en SVG propio, fuera recharts (PERF-02)

- `CategoryRadarChart` reescrito en SVG con el patrón de `LineChart`: geometría
  pura en `radar-geometry.ts` (radio que se adapta a etiquetas largas, recorte
  a 14 caracteres con `<title>`), dibujo 1:1 (máx. 320 px, etiquetas de 11 px),
  markers de 10 px y tooltip táctil que no tapa la etiqueta del eje.
- `recharts` eliminado de `package.json` y del lockfile (decisión de Marco:
  gráficos sin librerías).
- First-load (suma de `firstLoadChunkPaths`, gzip): `/` 720 → 629 KB,
  `/transactions` 740 → 648 KB, `/add` 671 → 580 KB.
- Sin toggle de tabla: el radar no vive dentro de `ChartCard` (pendiente aparte).

## [0.49.1] — 2026-12-02

### Precache del SW sin splash de iOS ni `/dev` (PERF-05)

- El SW precacheaba 209 entradas (6868 KiB): 32 eran los splash de iOS
  (2,48 MB) que Android y desktop nunca usan, y uno el chunk exclusivo de
  `/dev/*` (que en producción da `notFound()`).
- `scripts/build-sw.mjs`: `globIgnores` con `public/splash/**` y un
  `manifestTransform` que saca los chunks usados solo por rutas `/dev/*`
  (leyendo los `client-reference-manifest` de `next build`; si el formato
  cambia, avisa y no excluye nada).
- Resultado: 176 entradas (4357 KiB) — 2,5 MB menos en el primer install.
- Los splash siguen sirviéndose: iOS los guarda al "Agregar a inicio" y los
  pinta sin pasar por el SW; si se piden en runtime los toma la regla de
  imágenes de `defaultCache`.
- Funciones puras en `scripts/sw-precache-filter.mjs` con tests.

## [0.49.0] — 2026-12-02

### Sin fetch de inversiones con el módulo apagado y menos prefetch (PERF-06, PERF-08)

- `use-background-price-sync` (montado en `(app)/layout.tsx`) pedía
  `instruments` en cada arranque aunque `investments` estuviera apagado: ahora
  `useInstruments(investmentsEnabled ? id : undefined)`, como
  `balance-projection`.
- Sidebar de desktop: `SidebarNavGroup` acepta `prefetch` (default `true`) y el
  layout lo apaga en todo grupo que no sea `primary` (dinero, personas,
  sistema). Siguen con prefetch los cuatro principales, el logo y la TabBar.
  Antes, cargar `/transactions` disparaba ~16 prefetch RSC.
- Tests: `use-background-price-sync.test.tsx` y `Sidebar.prefetch.test.tsx`.

## [0.48.3] — 2026-12-02

### "Otras" categorías: tocar una burbuja guarda (UX-12 / REC-09)

- Elegir desde "Otras" costaba dos taps más que el chip (burbuja → "Listo" →
  monto → "Guardar"). Ahora tocar una hoja, una hija o "Usar general" guarda
  por el mismo camino que el chip; una madre con hijas solo abre las hijas
  (también en los resultados de búsqueda).
- `CaptureFlow`: el cuerpo de `onQuickCategory` pasa a `commitCategory`
  (monto en 0, gate de saldo, `runSave`, cierre), compartido por el chip y la
  grilla. Si no se guarda, la categoría queda marcada y vuelve al monto.
- `CategoryStep`: props `commitOnPick` y `onCommit`, con guardia propia
  contra el doble tap; sin `commitOnPick` (edición) nada cambia.
- 9 tests nuevos en `CategoryStep.test.tsx`.

## [0.48.2] — 2026-12-02

### Segunda oferta de instalar la PWA al décimo gasto (UX-07)

- `CLAUDE.md` pide ofrecer instalar después del primer gasto y, si se
  rechaza, una sola vez más al décimo. No existía contador ni segunda oferta,
  y fuera del onboarding no había ninguna.
- `pwa-store` ahora persiste (`perze-pwa`, `version: 1`, `sanitizedPersist`;
  `deferredPrompt` queda fuera): `expensesSaved`, `offerPhase`
  (pending/declined/done) y `declinedAtCount`.
- `decidePwaInstallOffer` (pura, con tests): nunca en standalone ni sin forma
  de instalar; solo cuentan los gastos; la segunda sale al décimo y una vez.
- `PwaInstallOffer` (en `Providers`) reusa los textos del onboarding y de
  Ajustes; reacciona solo a incrementos, no sale con el onboarding en curso
  ni con la captura abierta (`/add`, incluida la ráfaga): espera a que se
  cierre.
- `CaptureFlow` llama a `recordExpenseSaved()` al guardar un gasto.
- Quien ya había rechazado antes de este cambio no tiene la marca guardada:
  recibe la primera oferta en su próximo gasto.

## [0.48.1] — 2026-12-02

### Otra fecha: calendario en la captura (UX-03)

- La captura solo ofrecía la tira de ±3 días. Ahora, debajo de la tira, el
  botón "Otra fecha" abre un calendario de mes (`MonthCalendar` en un `Sheet`)
  con cualquier fecha pasada y hasta hoy+31 (decisión de Marco); lo de más
  allá queda deshabilitado y la flecha de mes siguiente se corta en el tope.
- La fecha elegida fuera de la tira se suma a ella con el mes ("2 ene") y se
  desplaza a la vista; se guarda a mediodía UTC (`toNoonUtcIso`).
- Fecha futura → `Banner` de aviso debajo del botón. No cambia cómo afecta
  el saldo. La edición usa el mismo `DetailsSheet`.
- `Overlay`: pila de overlays abiertos; solo el de arriba reacciona a Escape
  y atrapa Tab (antes Escape cerraba el calendario y la hoja de detalles).
- `MonthCalendar`: prop opcional `isDisabled`. Helper puro
  `lib/dates/capture-date.ts` con tests (bordes de mes/año, hoy+31, huso).

## [0.48.0] — 2026-12-02

### El toast de guardado dice qué se guardó (UX-13)

- Antes decía solo "Movimiento guardado": como el chip guarda en un tap, un
  tap equivocado recién se notaba en la lista.
- Ahora el título resume el movimiento: "Gasto $U 1.250,00 · Comida",
  "Transferencia $U 2.000,00 → Ahorro". Monto completo (no abreviado) en la
  moneda que se cargó; sin categoría o destino, se omite esa parte.
- Lo pendiente (FX sin tasa u offline) pasa a la descripción del toast; se
  mantienen Deshacer y la duración.
- Helper puro `buildSavedToast` con tests; textos en ES/EN/PT.

## [0.47.4] — 2026-12-02

### Descartar o resolver una entrada terminal no descuadra el saldo (TEC-05)

- Con una entrada `dead` o `conflict`, el pull pisaba `currentBalance` con el
  saldo del servidor (ya sin el efecto optimista); después descartar revertía
  el efecto local otra vez y `keepServer` sumaba el del servidor otra vez.
  `keepLocal` no re-aplicaba el delta local.
- El pull anota en `meta` (`terminalOverwritten:<id>`) las cuentas que pisó
  para movimientos con entradas solo terminales. Con esa marca, descartar y
  `keepServer` no tocan esas cuentas, y `keepLocal` aplica
  `efecto local − efecto del servidor` (`reapplyLocalEffect`).
- La marca se borra al resolver, al descartar y cuando la última entrada del
  movimiento sincroniza (`markSynced`); el deshacer del descarte la repone.
- Descartar lee la marca, revierte y la borra en una sola transacción Dexie;
  `keepLocal` tolera un `serverPayload` vacío.
- Límite conocido: una edición que movió el movimiento de la cuenta A a la B
  solo marca B (mismo límite que `blockingAccountIds`); se corrige en el
  siguiente pull.

## [0.47.3] — 2026-12-02

### Dos pestañas drenaban el outbox a la vez (TEC-07)

- `withSyncLock` era una cola por pestaña y `recoverInterrupted` re-encolaba
  toda entrada `syncing`, incluida la que otra pestaña estaba empujando: en
  `transactions` el re-push con el mismo `clientRev` daba un conflicto falso y
  un insert recurrente con 23505 se descartaba.
- `withSyncLock` además toma `navigator.locks.request("perze-sync")` cuando
  existe (serializa entre pestañas; sin la API queda la cola por pestaña).
- `markSyncing` setea `syncingSince`; `recoverInterrupted` solo re-encola las
  `syncing` de más de 2 min (`SYNCING_STALE_AFTER_MS`) o sin `syncingSince`
  (legado). Campo no indexado: sin bump de versión de Dexie.
- Tests nuevos en `sync-mutex.test.ts` y `outbox.test.ts`.

## [0.47.2] — 2026-12-02

### Una edición vieja en backoff ya no pisa una más nueva de la misma entidad (TEC-06)

- `listPending` salteaba las `failed` en backoff y seguía con `pending` más
  nuevas de la misma entidad: en tablas sin `conflictSensitive` el reintento
  de la edición vieja terminaba pisando la nueva en el servidor; en
  `transactions`, la nueva (`clientRev` n+2) daba un conflicto falso.
- Ahora devuelve una sola entrada por `table`+`entityId`: la más vieja sin
  sincronizar (`pending`, `failed` en backoff o `syncing` bloquean a las
  siguientes). `dead` y `conflict` no bloquean: los resuelve el usuario y
  bloquear congelaría la entidad para siempre.
- `doDrainOutbox` re-lista mientras la pasada anterior sincronice algo (tope
  10), así varias ediciones offline de la misma fila suben en un solo drain.
- Tests en `outbox.test.ts` y `sync-worker.test.ts` (escenarios A y B,
  entidades independientes, tres ediciones en un drain); dos tests de repos
  pasan de `listPending` a `listAll`.

## [0.47.1] — 2026-12-02

### La preferencia de cotización elegida sin señal se revertía en el pull (TEC-04)

- `setPreference`/`clearPreference` hacían el push best-effort sin anotar el
  fallo; `syncFromServer` pisaba la local con la del servidor (y un clear
  offline resucitaba la fila), así que los gastos siguientes congelaban el
  rate equivocado.
- Mismo patrón que los overrides: marca `fxPrefPush:<household>|<par>` en
  `meta` (set con provider/kind o `{clear: true}`). `syncFromServer` re-empuja
  las pendientes antes del pull y no pisa los pares que siguen sin llegar.
- `fx-repo.test.ts`: 5 casos (set y clear offline sobreviven y se re-empujan,
  re-push fallido conserva la marca, push exitoso no deja marca).

## [0.47.0] — 2026-12-02

### El pull revertía trades y miembros con edición pendiente (TEC-09)

- `refreshTrades` y `refreshMembers` calculaban `blocked` (entidades con
  entrada en el outbox) pero solo lo usaban para la poda: el `bulkPut` pisaba
  la edición optimista con la versión del servidor cuando el push fallaba y el
  pull no.
- Ahora filtran las filas bloqueadas antes del `bulkPut`, mismo criterio que
  `commitSimpleTable`.
- `pull.test.ts`: trade y miembro con pendiente conservan el valor local; sin
  pendiente se actualizan (rojo antes del fix).

## [0.46.4] — 2026-12-02

### Doble tap en un chip de categoría guardaba el gasto dos veces (REC-03 / UX-05)

- El atajo de categoría de `AmountStep` llamaba a `doSave()` sin guardia: dos
  taps en el mismo frame creaban dos movimientos. Si `doSave` fallaba, el
  rechazo quedaba sin manejar y no había aviso.
- `useSaveGuard` (nuevo, `src/features/capture/use-save-guard.ts`): `useRef`
  síncrono, un solo guardado a la vez; `run` nunca lanza y devuelve si guardó.
  Chip y botón Guardar comparten la guardia.
- Si falla, `toast.error(capture.saveFailed)` propone reintentar y el borrador
  queda intacto (sin reset ni cierre). El botón vuelve a idle en vez de animar
  un éxito falso.
- `MorphButton` suma `onError` opcional para no relanzar un error ya avisado
  (sin la prop, el comportamiento no cambia).
- `use-save-guard.test.tsx`: doble tap → un guardado; falla → aviso y borrador
  intacto; reintento posible.

## [0.46.3] — 2026-12-02

### Detalles de la captura mostraban saldos con el PIN bloqueado (UX-02)

- `DetailsSheet` dibujaba `AccountCarousel` sin `privacy` y con cuentas
  archivadas. La captura es pre-auth con el PIN activo ("escribir no revela
  nada, leer sí"): tocar Detalles mostraba el saldo de cada cuenta.
- Ahora pasa `privacy={!usePinUnlocked()}` y filtra `archivedAt`, mismo
  criterio que `AccountPickerSheet` (C22).
- `DetailsSheet.test.tsx`: PIN bloqueado → saldos ocultos; sin PIN → visibles;
  archivadas fuera (rojo antes del fix).

## [0.46.2] — 2026-12-02

### El drain del outbox empujaba entradas ya descartadas (TEC-02)

- `doDrainOutbox` trabajaba sobre una foto de `listPending()` y `markSyncing`
  era un update sin condición: descartar entre la foto y el push subía igual
  la mutación descartada, que volvía en el pull.
- `outbox.markSyncing` es compare-and-set en `db.transaction` y devuelve la
  entrada re-leída (o `null` → el drain la saltea); el push usa esa versión.
- `discardOutboxEntry` y `undoDiscardOutboxEntry` corren bajo `withSyncLock`.
- Tests de la carrera en `sync-worker.test.ts` y del CAS en `outbox.test.ts`.

## [0.46.1] — 2026-12-02

### Override de FX quitado en otro dispositivo seguía vivo localmente (TEC-03)

- `fxRepo.syncFromServer` solo hacía `put` de los overrides activos: si otro
  dispositivo o miembro quitaba o reemplazaba uno, este seguía resolviendo con
  el viejo (paso 1 de la cadena) y congelaba ese rate en cada movimiento nuevo.
- Ahora, después del `put`, borra las filas `provider === "manual"` del
  household cuyo par ya no está activo en el servidor, salvo las pendientes de
  subir. Filtro estricto al proveedor `manual`. 4 tests en `fx-repo.test.ts`.

## [0.46.0] — 2026-12-02

### "Hacer recurrente" precargaba el monto ×100

- `recurring/new` precargaba el keypad con `String(Number(origin.amount))`
  sobre unidades mínimas: un gasto de $ 1.500,00 (`150000n`) aparecía como
  150000 y la regla generaba movimientos por ese monto (×10^8 en BTC).
  Además era `Number()` sobre un monto.
- Nuevo `recurringExpressionFromOrigin` (`src/features/recurring/origin-prefill.ts`)
  sobre `amountToExpression`, igual que la edición de la regla. Tests de
  UYU, separador por locale, signo, BTC e ida y vuelta por el keypad.

## [0.45.7] — 2026-12-02

### Corregir movimientos mal cargados: convertir en ajuste o en pago

Conciliaciones y pagos de deuda que se cargaron como gasto (porque el camino
correcto no funcionaba) contaban como consumo en presupuestos, categorías y
"Egresos", y no había forma de corregirlos sin tocar la base.

#### Agregado

- Detalle de un gasto o ingreso → **Convertir en ajuste de saldo**
  (`buildAdjustmentPatch`, `src/features/movements/convert-to-adjustment.ts`):
  `kind = adjustment` con el signo del efecto que ya tenía, así el saldo de la
  cuenta y el total del ciclo de la tarjeta no cambian; sale de presupuestos y
  categorías (`classifyConsumption` → structural). `amountBase` solo invierte
  el signo, sin recalcular (el `fx_rate` congelado queda igual; un `pending`
  sigue `pending`). Toast con Deshacer (patch inverso), sin diálogo.
- No se ofrece para transferencias, ajustes, inversión, movimientos con trade,
  regla recurrente, cuotas, splits o shares de familia, ni el placeholder de
  captura sin cotización.
- Detalle de un gasto → **Era un pago (no un gasto)**: abre la edición como
  transferencia (`/transactions/<id>/edit?as=payment`) con el destino filtrado
  a tarjetas y préstamos. Solo si existe alguna cuenta pasiva activa.

## [0.45.6] — 2026-12-02

### Deudas: su propia moneda, pendiente correcto, editar capital y eliminar

- **Moneda:** una deuda nace en la moneda del movimiento de origen, si no en
  la de la cuenta vinculada, y recién al final en la base
  (`resolveDebtCurrency`). Antes siempre era la base: una compra en USD
  pasada a cuotas quedaba como deuda en pesos.
- **Pendiente:** `debtOutstanding` (`src/lib/analytics/debt-outstanding.ts`)
  lo calcula igual en la lista y el detalle: cuotas sin pagar; sin
  cronograma, el saldo de la cuenta pasiva vinculada en la misma moneda; si
  no, el capital. Antes una deuda sin cuotas mostraba "Pendiente 0" y la
  lista mostraba otro número. La lista trae los cronogramas en una consulta
  (`listScheduleByDebts`).
- **Editar capital:** permitido solo sin cuotas pagas; regenera el
  cronograma. `debtsRepo.update` rechaza antes de escribir si hay pagas.
- **Eliminar:** acción en el detalle → `archive` + toast con Deshacer
  (`debtsRepo.restore`). `useInvalidateDebts` invalida también
  `debts-by-account` y `debt-schedules`.
- El selector de cuenta del alta ya no lista cuentas archivadas.

Saldar una deuda moviendo plata queda para el pago con transferencia.

## [0.45.5] — 2026-12-02

### La captura recuerda la moneda de cada cuenta

La moneda por defecto salía de `transactions[0]` (el último movimiento de
cualquier cuenta, ordenado por `occurredAt`): con una cuenta en USD y otra en
UYU la moneda "saltaba", un gasto con fecha atrasada la cambiaba, y elegir
otra cuenta no aplicaba la moneda con la que se suele cargar en ella. Además,
cambiar de cuenta desde Detalles no limpiaba la tasa ajustada a mano de otro
par.

#### Corregido

- `lastCaptureCurrencyFor(accountId, transactions)`: moneda del último
  gasto/ingreso de esa cuenta por `createdAt`.
- `CaptureFlow`: un solo `handleSelectAccount` para el selector principal y
  `DetailsSheet`; limpia los dos overrides de tasa y aplica la moneda de la
  cuenta salvo que se haya elegido a mano en esta captura (`CurrencyPicker`,
  voz o prefill).
- Decisión extraída a funciones puras (`account-currency.ts`) con tests.

## [0.45.4] — 2026-12-02

### Pagar una tarjeta y pasar una compra a cuotas ya no fallan por FK

Las transacciones se guardan en Dexie + outbox y suben cada 30 s, pero
`card_statements.settlement_transaction_id`, `debt_schedule.transaction_id`
y `debts.origin_transaction_id` viven solo en Supabase y tienen FK a
`transactions`. `payCard` llamaba a `markPaid` enseguida → `23503`: la
transferencia quedaba guardada, el resumen sin marcar, no se creaba el ajuste
de "con esto queda saldada" y un reintento pagaba dos veces. Lo mismo al crear
una deuda desde una compra recién cargada, y ahí el error se tragaba sin aviso.

#### Corregido

- `ensureTransactionOnServer(id)` (`src/lib/offline/ensure-on-server.ts`):
  si la transacción tiene un INSERT pendiente en el outbox, drena (bajo el
  `sync-mutex`) y dice si quedó en el servidor. En demo, sin red o con error
  devuelve `false` sin tirar.
- `payCard`: el ajuste de conciliación se crea siempre, antes de vincular.
  Si la transacción no está en el servidor o la vinculación falla, queda un
  vínculo pendiente en `meta` (`pending-card-links.ts`) y el resultado lleva
  `linkPending: true`; nunca tira después de guardar la transferencia.
  `statementLinked` evita volver a sumar `paid_amount` (`markPaid` acumula).
- `useSyncLoop`: después de drenar completa los vínculos pendientes cuya
  transacción ya está en el servidor (fuera de demo).
- `PayCardSheet`: "pago guardado, el resumen se actualiza al sincronizar"
  separado del error real.
- `debts/new`: con `fromTransaction`, si la compra no está en el servidor la
  deuda se crea sin `origin_transaction_id` y el toast lo avisa. `debts/new`
  y `debts/[id]/edit` muestran el error al guardar en vez de tragarlo.

#### Tests

- `ensure-on-server.test.ts` (outbox real sobre fake-indexeddb).
- `pay-card.test.ts`: el 23503 original, vínculo pendiente, nunca dos
  transferencias, procesamiento en el sync.

## [0.45.3] — 2026-12-02

### Un ajuste de conciliación ya no se puede editar como gasto

El swipe a la derecha de la lista de movimientos ofrecía editar un
`adjustment` (solo excluía `investing`), aunque el detalle ya escondía
"Editar". `EditTransactionFlow` no tiene modo ajuste y lo abría como
`expense`: al guardar, la conciliación pasaba a contar como consumo y, si era
negativa, el servidor la rechazaba por `amount_sign` (`sync_state =
rejected`).

#### Corregido

- `isEditableKind` (`src/features/movements/editable-kind.ts`) es la única
  regla para el "Editar" del detalle, el swipe de la lista y la ruta de
  edición: `adjustment` e `investing` no se editan.
- `/transactions/[id]/edit` sobre un ajuste (link viejo) muestra un estado
  vacío que explica borrarlo y volver a conciliar.

## [0.45.2] — 2026-12-02

### Conciliación de tarjetas y préstamos con el signo correcto

`/accounts/[id]/reconcile` pedía "¿cuánto dice el banco que tenés?" y restaba
lo tipeado contra `currentBalance`. En una tarjeta (deuda guardada en
negativo) el banco dice "debés 50.000": tipear eso sobre una tarjeta en
-48.000 daba un ajuste de +98.000 que daba vuelta la deuda, y tipear el mismo
número que mostraba la pantalla daba +96.000. Para tipear un negativo no había
camino: el "−" inicial del keypad se evaluaba como 0.

#### Corregido

- `computeReconcileDiff` recibe `isLiability`: en tarjetas y préstamos
  (`LIABILITY_ACCOUNT_KINDS`) lo tipeado es lo que se debe y se invierte antes
  de restar. Devuelve también `negativeLiquidity`.
- Pantalla de conciliación: en pasivos pregunta "¿Cuánto debés según…?",
  muestra la deuda registrada en positivo y la diferencia como "la deuda sube
  o baja X". La diferencia pasa a texto neutro (fuera del home lo negativo no
  va en rojo).
- Cuentas de liquidez: si lo tipeado las deja en negativo, no se puede
  confirmar y el mensaje propone cargarlo como préstamo o tarjeta (criterio de
  saldo mínimo 0).
- `evaluateKeypadExpression`: un "−" inicial es el signo del primer número
  ("−50000" → -50.000), no 0.

#### Tests

- `reconcile-diff.test.ts`: tarjeta contra deuda mayor, tarjeta sin
  diferencia, caja de ahorro en negativo.
- `keypad.test.ts`: signo inicial, signo más operación, "−" solo.

## [0.45.1] — 2026-12-02

### Botón de guardar trabado en la tilde tras cargas seguidas

Con `cacheComponents: true` (`next.config.ts`), Next 16 no desmonta la ruta
interceptada de la captura al cerrarla: la oculta con `<Activity>`, que corre
los cleanups de efectos al ocultar y los setups al volver a mostrar, pero
conserva el estado. `MorphButton` tenía un efecto solo-cleanup que ponía
`mountedRef` en `false` y cancelaba los timeouts de la secuencia: si el modal
se ocultaba entre el tilde (440 ms) y el reset a "idle" (700 ms) —el
`router.back()` del modal corre a ~680 ms—, el botón quedaba con el tilde y
deshabilitado hasta matar la app. Y después de cualquier ocultamiento,
`mountedRef` quedaba en `false` para siempre (en dev, StrictMode lo hacía
desde el primer render).

#### Corregido

- `MorphButton`: el setup del efecto vuelve a marcar el componente montado; el
  cleanup cancela la secuencia y deja el botón en "idle".
- `MorphButton`: guard síncrono (`busyRef`) contra dos toques en el mismo
  frame, que disparaban `onConfirm` dos veces (movimiento duplicado).
- `Modal`: cada reapertura monta los hijos de cero (`<Fragment key={openId}>`,
  `openId` sube en el cleanup que corre al ocultar), así la captura no hereda
  el borrador ni la fase del botón de la apertura anterior.

#### Tests

- `MorphButton.test.tsx`: StrictMode, ocultar entre tilde y reset, ocultar en
  idle y guardar de nuevo, doble toque. Fallaban con el código anterior.
- `modal.test.tsx` (nuevo): ocultar y mostrar con `<Activity>` remonta los hijos.

## [0.45.0] — 2026-08-23

### Panel de admin: eliminar usuarios no aprobados

Antes no existía ningún camino que borrara nada de `auth.users`: un
usuario `rejected` conservaba su fila, su perfil y sus datos para siempre
— la lista del operador acumulaba usuarios de prueba sin salida. Ahora el
operador puede eliminarlos de verdad, con el diseño de tres piezas que la
arquitectura del repo permite:

#### Agregado

- **RPC `admin_purge_user(target_id)`**
  (`20260823090000_admin_purge_user.sql`): todas las guardas
  (`is_app_admin`, nunca self, nunca otro operador, **nunca un
  `approved`** — a un aprobado primero se lo deshabilita/rechaza —, nunca
  alguien que comparte hogar con otra persona) y todo el borrado de
  `public.*`: purge completo de sus households (los 7 pasos del purge
  existente), estructura que ese purge excluye (`household_invites`,
  `household_members`, `households`, con `profiles.default_household_id` a
  NULL antes), restos por perfil (`push_subscriptions`,
  `profile_notification_preferences`, `visibility_grants`), y referencias
  nullable a NULL (`audit_log.actor_id`, `households.created_by`,
  `household_invites.accepted_by`, `profiles.access_reviewed_by` con el
  GUC del trigger de protección). Excepción consciente: el `audit_log` de
  un household que deja de existir se borra con él (append-only aplica a
  households vivos; sin esto la FK bloquea el DELETE).
- Para no duplicar el orden-de-FK, `purge_household_step()` se factorizó:
  el cuerpo vive en `purge_household_data_step()` (sin gate, con EXECUTE
  revocado a `authenticated` — solo alcanzable vía los dos wrappers
  DEFINER) y el wrapper original conserva firma, gate y comportamiento.
- **Edge Function `delete-user`**: fase 1 llama la RPC con el JWT del
  operador; solo si terminó bien, fase 2 hace `auth.admin.deleteUser()`
  con `service_role` (el CASCADE `profiles → auth.users` se lleva perfil y
  `summary_sends`). Sin CORS a propósito, mismo criterio E13 que
  `send-push`. Deployada.
- **Route handler `/api/admin/delete-user`** (patrón calcado de
  `notify-app-update`): valida sesión + `is_app_admin` y reenvía el access
  token del operador — nunca `service_role` en el bundle. Los mensajes de
  las guardas (403/400) se propagan al panel; el resto queda opaco.
- **UI en la ficha del usuario** (`AdminUserDetailContent`): acción
  "Eliminar usuario…" solo para no-admin con estado
  `pending`/`rejected`/`disabled`. Excepción deliberada al patrón
  "reversible, no confirmable": es irreversible, así que va con Sheet de
  confirmación explícita en vez de toast con Deshacer. `adminRepo` gana
  `deleteUser()`; claves `adminPage.users.delete*` en los tres idiomas.
- Efecto documentado: el email eliminado puede volver a registrarse y
  entra como `pending` nuevo — el "ban" sigue siendo `rejected` sin
  eliminar.

## [0.44.0] — 2026-08-22

### Ayuda (FAQs), mail de OTP copiable e idea de acompañamiento guiado

#### Agregado

- **Más → Ayuda** (`/more/faq`): preguntas frecuentes con buscador rankeado
  y chips de categoría. Mismo par de piezas que Novedades: `FAQ.md` en la
  raíz (contenido solo en español, reglas de edición dentro del propio
  archivo, ~21 preguntas iniciales — carga básica y multi-moneda, cuentas,
  tarjeta multimoneda por grupo, pago de tarjeta, moneda base, overrides y
  cotización cruzada, `needs_fx`, categorías, tags, módulos, PIN, familia,
  export, PWA), parser de línea `src/lib/faq/parse-faq.ts` (categorías
  `##`, preguntas `###`, párrafos/listas, línea `Buscar:` de sinónimos
  invisibles; con test contra el archivo real), page server que lee y
  parsea + `FaqContent` cliente. Búsqueda con `normalize`/`scoreMatch` de
  `lib/search/rank` (pregunta > keywords ×0,9 > cuerpo ×0,5); pregunta →
  respuesta en `Sheet` (patrón de `/more/about`, cero componentes nuevos).
  Entrada de menú en Sistema con claves `morePage.faq`/`faqPage.*` en los
  tres idiomas.
- `docs/idea-acompanamiento-guiado.md` — registro de la idea (sin diseño
  ni plan) de guiar al usuario en los umbrales de complejidad: preguntas
  en el momento de crear cuenta/tarjeta ("¿maneja varias monedas?" → la
  respuesta elige el camino), primer gasto en moneda nueva, primer cierre
  de tarjeta. Piezas existentes anotadas (`ContextualTooltip` L5, flags de
  progresividad, slugs de FAQ como ancla de deep-link).

#### Mejorado

- **Mail del código OTP** (`src/emails/auth/magic-link.tsx`): el código va
  en su propia caja (surface-2, radio de input) con la instrucción
  "Mantené presionado el código para copiarlo — en la app, «Pegar código»
  lo completa solo". Un botón de copiar real es imposible en un mail (sin
  JS no hay portapapeles); la caja + el patrón palabra-"código"+dígitos
  favorecen el chip "Copiar código" que Gmail dibuja solo, y el input de
  la app ya tenía `one-time-code` (sugerencia de iOS sobre el teclado),
  paste nativo distribuido y botón "Pegar código". Plantillas re-exportadas
  (`pnpm email:export`) — **pendiente pegar el HTML nuevo de
  `supabase/templates/magic_link.html` en el Dashboard** (Authentication →
  Emails; `config push` lo rechaza en plan free).
- `OtpInput.applyPasted`: eliminada la cadena muerta
  `padEnd("").slice().trimEnd()` (equivalía a `onChange(pasted)`).

## [0.43.0] — 2026-08-22

### Cobertura mundial, FX cruzado, edición de cuenta y fix de la poda de sync

Cuatro problemas reportados sobre uso real: el onboarding no dejaba elegir
España (ni casi ningún país), un gasto en EUR contra una cuenta en ARS
quedaba `pending` para siempre, "no me deja cambiar la cuenta de un
movimiento", y una subcategoría nueva "desaparecía a los segundos" — que
resultó no ser ningún límite de 8, sino una carrera del motor de sync.

#### Agregado

- **Cobertura ISO completa de países y monedas.**
  `src/lib/reference/countries-currencies.ts` pasa de 6 países a ~240
  (ISO 3166-1 alfa-2 con su moneda default) y el catálogo `currencies` de
  ~33 a ~160 monedas (`20260822090100_seed_world_countries_currencies.sql`,
  con decimales ISO 4217 — los faltantes de 0 decimales también entraron a
  `lib/money/decimals.ts`, salvo ISK que queda en 2 para no reinterpretar
  `bigint` ya guardados). Los nombres ya no viven en `messages/*.json`
  (`COUNTRY_MESSAGE_KEY`/`CURRENCY_MESSAGE_KEY` eliminados): salen de
  `Intl.DisplayNames` vía `countryDisplayName()`/`currencyDisplayName()`,
  localizados en los tres idiomas sin mantener ~750 strings.
- `src/components/country-catalog-sheet.tsx` y
  `src/components/currency-catalog-sheet.tsx` — sheets de catálogo completo
  con buscador. Los usan: onboarding A4 (más un buscador inline sobre la
  lista de `OptionCard`), perfil, alta/edición de cuenta (los chips de
  país/moneda no escalaban a 240/160) y Ajustes → moneda base, que era el
  único picker que seguía leyendo las 7 monedas estáticas.
- **Resolución cruzada de FX** (`fxRepo.resolve`): cuando la cadena directa
  de un par termina en `pending`, se intenta `base → pivote → quote` con la
  moneda base del household y USD como pivotes (`crossRates()` nuevo en
  `lib/fx/rate.ts`, half-even fixed-point). EUR→ARS ahora resuelve como
  EUR→USD × USD→ARS sin que el usuario cargue nada. `provider:
  "cross:<pivote>"` (con etiqueta traducida en `/currencies`); la pata más
  débil define el `source` — cualquier pata heredada/stale hace heredada a
  la compuesta, nunca se disfraza de cotización del día. Cada pata pasa por
  la cadena completa (override manual y preferencia de `quoteKind` del par
  incluidos). Documentado en `CLAUDE.md` § FX.
- Presets de bancos de España en A6 (CaixaBank, Santander, BBVA, Bizum).

#### Corregido

- **La poda del pull incremental podía borrar una fila recién creada**
  (síntoma reportado: una subcategoría nueva aparece y "desaparece a los
  segundos" — no existe ningún límite de 8). Tres causas, tres fixes en
  `src/lib/offline/`:
  - `sync-mutex.ts` nuevo: `drainOutbox` y `pullFromRemote` se serializan
    en una sola cola por pestaña. Antes el tick de 30s, el pull de
    Realtime (300ms) y los pulls forzados de los repos podían solaparse:
    un push concurrente insertaba la fila y vaciaba su entrada de outbox
    mientras otro pull comparaba contra una foto del servidor anterior al
    insert — y `commitSimpleTable` la podaba.
  - Guarda de timestamp en la poda: una fila local con `updatedAt`
    posterior al inicio del fetch no se poda aunque el outbox ya no la
    bloquee (red de seguridad para cualquier camino que no pase por el
    lock).
  - `withoutOutbox` eliminado del `bulkPut` de transactions en `pull.ts`:
    el flag de supresión es global al módulo y quedaba encendido durante el
    await — un `create()` real de otro flujo en esa ventana se escribía en
    Dexie sin entrada de outbox (local-only, podado en el pull siguiente).
- `commitSimpleTable` ahora también **respeta la regla § 5 al pisar**: una
  fila con entrada de outbox no se sobreescribe con la versión del
  servidor (antes el `bulkPut` era incondicional y revertía ediciones
  optimistas hasta que el push terminara), y emite una señal de novedad
  real (`changedTables` en `PullResult`): un alta/edición hecha en otro
  dispositivo invalida el cache en el mismo tick — antes quedaba invisible
  en Dexie hasta la próxima transacción o poda.
- **Editar un movimiento para moverlo a una cuenta en otra moneda usaba la
  tasa del par viejo** (`EditTransactionFlow` precarga
  `captureFxRateOverride = originalRate` y el picker de cuenta no lo
  reseteaba — `CaptureFlow` sí lo hacía). Ahora ambos pickers de la edición
  resetean las tasas solo cuando la moneda de la cuenta elegida cambia; con
  la misma moneda el rate congelado se conserva.
- **`amount_sign` rechazaba el placeholder legítimo de `needs_capture_fx`**
  (`20260822090000_amount_sign_allow_capture_fx_placeholder.sql`): guardar
  o editar con `amount = 0` + `original_rate NULL` moría con 23514 en
  Postgres, la entrada del outbox reintentaba hasta `dead` y el movimiento
  quedaba local-only — el síntoma visible era "no me deja cambiar la cuenta
  del movimiento". El CHECK ahora permite `amount = 0` exactamente cuando
  `original_amount IS NOT NULL AND original_rate IS NULL` (la misma
  expresión de la columna generada); un 0 tipeado a mano sigue rechazado.
- El fallback offline de `useCurrencies()` inventaba `symbol = code` y
  `decimals = 2` (rompía CLP antes del primer sync) — ahora usa el símbolo
  y los decimales reales de la lista estática.
- Test de `monthly-summary` alineado con el copy real del asunto anual
  ("Tu año en PERZE") — fallaba desde antes de estos cambios.

#### Tests

- `pull.test.ts`: tres casos nuevos — la carrera de la poda (fila más
  nueva que el fetch sobrevive), fila con outbox no se pisa, y
  `changedTables` ante alta/edición remota.
- `fx-repo.test.ts`: seis casos de resolución cruzada — composición
  EUR→USD×USD→ARS, pata heredada degrada la compuesta, la directa le gana
  al cross, override manual en una pata, sin patas queda `pending`, y el
  pivote de la moneda base gana sobre USD.

## [0.42.1] — 2026-08-18

### Corregido — tipo de cambio ilegible y doble tap en subcategorías

Dos regresiones detectadas al probar en vivo lo que entregó v0.42.0.

- **El picker de moneda de `/add` (y `/currencies`) mostraba el tipo de
  cambio siempre anclado en la moneda tipeada** ("1 ARS = 0,000643 USD"),
  aunque valiera menos que la otra — ilegible. Ahora ancla en la moneda que
  vale más, cualquiera sea ("1 USD = 1555 ARS", "1 BTC = 64737 USD", "1 EUR
  = 1,1576 USD"), con `shouldInvertRateForDisplay` nuevo en `lib/fx/rate.ts`.
  El mismo criterio hardcodeado a "ancla en USD" vivía triplicado —
  `AmountStep` (transferencia y conversión de captura) y `/currencies` lo
  reimplementaban cada uno a su manera — y se consolidó en un solo lugar.
  De paso se corrigió que el rate invertido se mostraba con ruido de
  redondeo ("1554,999999323575" en vez de "1555").
- **Elegir una subcategoría en la grilla de "Otras" pedía dos toques.** El
  supresor de "click fantasma" agregado para el long-press (v0.42.0) asumía
  que el navegador siempre sintetiza un `click` después del gesto — en
  mobile real, cuando el nodo bajo el dedo cambia entre el `touchstart` y
  el `touchend` (justo lo que hace el swap a la vista de subcategorías),
  varios motores táctiles no lo sintetizan, y el listener quedaba vivo
  esperando el próximo click de cualquier lado: se comía el primer tap real
  sobre una subcategoría. Ahora se autolimpia sola a los 400ms si nada la
  consumió antes.

## [0.42.0] — 2026-08-18

### Revisión de `/add` — defaults, categorías y captura multi-moneda

Seis problemas reportados sobre uso real de la captura, más uno encontrado
al investigarlos: el picker de moneda solo ofrecía las de las cuentas, y
tipear en una moneda sin cotización no dejaba forma de cargar la tasa a
mano desde la captura.

#### Agregado

- `src/lib/analytics/account-usage.ts` — ranking de cuentas por uso real
  (`countAccountUsage`/`rankAccountsByUsage`/`rankRecentAccountsByUsage`/
  `lastUsedAccount`), espejo de `category-usage.ts` pero ordenado por
  `createdAt` del movimiento (cuándo se cargó), no por `occurredAt` (la
  fecha que se le puso al gasto) — antes cargar un gasto con fecha atrasada
  hacía "saltar" el default de cuenta a otra sin que el usuario cambiara
  nada.
- `src/hooks/use-tracked-currencies.ts` — monedas "trackeadas" de un
  household (cuentas activas ∪ movimientos ∪ overrides ∪ preferencias de
  `/currencies` ∪ moneda base), extraído de la lógica que ya tenía
  `/currencies` para que el picker de moneda de `/add` use la misma fuente.
- `AccountPickerSheet` ahora muestra una sección "Más usadas" (top 3 por
  uso real, solo con ≥5 cuentas activas y ≥2 con uso) más el resto
  agrupado por moneda — antes era la lista cruda de `accounts`, sin ningún
  orden.
- `CurrencyPickerSheet` suma una sección "En uso" con las monedas
  trackeadas (antes solo miraba cuentas y movimientos) y un buscador sobre
  el catálogo global de monedas al pie — un household con una sola cuenta
  ya puede tipear en una moneda que no tiene, con la conversión resuelta
  por FX. El chip que abre el picker (`AmountStep`) ya no depende de tener
  más de una cuenta con moneda distinta, sino de la lista trackeada.
- Sin cotización para la moneda tipeada, la línea "sin cotización" del
  keypad ahora es tocable y abre el mismo teclado de tasa que ya existía —
  antes era texto muerto y no había ninguna forma de cargar el tipo de
  cambio a mano desde la captura (`needs_capture_fx` no tiene, todavía,
  una pantalla de resolución en lote como sí tiene `needs_fx`).
- El paso de categoría (grilla completa) reemplaza el último de los 5 chips
  de "más usadas" por la categoría recién elegida cuando no estaba entre
  ellas — antes esa selección no se veía en ningún lado al volver al paso
  del monto.

#### Corregido

- Botón "Guardar" en la grilla de categorías: elegir una categoría desde
  "Otras" guardaba el movimiento en el acto, sin dejar completar nota,
  comercio o fecha. Ahora ese paso tiene su propio botón ("Listo") que solo
  confirma la selección y vuelve al monto; guardar vive únicamente en el
  paso del monto.
- Volver a entrar a `/add` después de elegir una categoría desde "Otras"
  dejaba la grilla abierta en vez del keypad — Next reutiliza a veces el
  mismo fiber de `Modal` entre aperturas (mismo mecanismo que ya documentaba
  `components/modal.tsx`), y el estado local (`step`/`sheet`) sobrevivía.
- Mantener presionada una categoría con subcategorías podía seleccionar una
  hija por accidente (la posición del dedo/mouse caía sobre la vista nueva
  al reemplazarse el árbol) y marcaba el texto como si fuera seleccionable.
  Ahora el long-press deja la general marcada y abre las hijas sin disparar
  un click fantasma, y el texto/ícono de `CategoryBubble` no es marcable.
- Recorte de la burbuja seleccionada (anillo + escala) contra el borde del
  contenedor, en la grilla raíz y en la de subcategorías — faltaba padding
  en el scroller.
- Default de cuenta y de moneda en `/add`, que a veces no coincidían con lo
  último usado: el default de cuenta caía a `transactions[0]` (ordenada por
  `occurredAt`, no por cuándo se cargó) sin filtrar archivadas, y el efecto
  que fija la moneda por defecto podía correr antes de que las cuentas
  terminaran de resolver, fijando una moneda de sobra o ninguna según cómo
  cayera la carrera.

### Agregado

- Cuatro íconos nuevos al picker de categorías: `ferry` (`BoatIcon`),
  `park` (`ParkIcon`), `toll` (`BarricadeIcon`) y `museum` (reutiliza
  `BankIcon`, mismo patrón que `cart`/`shopping-cart` — Phosphor no tiene
  glifo de museo). `ferry` y `toll` se suman al grupo `transport`; `park`
  y `museum` al grupo `leisure`. Traducciones en `es`/`en`/`pt`.

### Cambiado

- El ícono `road` (`RoadHorizonIcon`) estaba etiquetado "Peaje"/"Toll
  road" pese a ser un glifo genérico de ruta — no había mejor opción en
  Phosphor. Ahora que `toll` (`BarricadeIcon`) representa mejor una
  barrera de peaje, se le reasignó esa etiqueta y `road` pasó a
  "Ruta"/"Road"/"Estrada". No rompe categorías existentes que ya usan
  `icon: "road"`, solo cambia el texto mostrado en el picker.

## [0.41.1] — 2026-08-16

### Mantenimiento — cierre del merge de las 7 ramas de auditoría + migraciones aplicadas

Integra a `main` las siete ramas de cierre de la auditoría técnica
(v0.36.5 → v0.41.0: barrido mecánico, outbox de inversiones, rollover de
presupuesto, detección de anomalías, amortización de deudas, rebalanceo de
inversiones, proyección de saldo + settle-up), resuelve los conflictos de
`package.json`/`CHANGELOG.md`/`CHANGELOG-PUBLIC.md` que dejó bumpear la
versión en paralelo desde el mismo punto de `main` en cada rama, y aplica
lo que quedaba pendiente contra el proyecto remoto:

- **Colisión de timestamps de migración detectada antes de aplicar**:
  `20260816000000_target_allocations_risk_dimension.sql` compartía
  timestamp con `20260816000000_settle_up_reminders.sql` (esta última ya
  aplicada), y `20260816090000_budget_rollover.sql` /
  `_debts_amortization_system.sql` / `_trades_client_rev.sql` compartían
  timestamp entre sí — cuatro ramas independientes eligieron el mismo
  minuto sin verse entre ellas. Renombradas a
  `20260816000100`/`20260816090000`/`20260816090100`/`20260816090200`
  antes de `supabase db push --linked` (que ya había fallado una vez por
  esto, sin efecto en la DB — el error fue en el `INSERT` de
  `schema_migrations`, no en el DDL).
- `supabase db push --linked` aplicó las 4 migraciones pendientes;
  `pnpm db:types` regeneró `database.types.ts`. Se sacaron los casts
  temporales (`as any`/`as unknown as`) que las ramas de rollover y
  outbox de inversiones habían dejado documentados en `hydrate.ts`/
  `pull.ts` a la espera de este paso.
- **Conflictos de merge en `src/lib/db/client.ts`**: `feat/auditoria-outbox-inversiones`
  y `feat/auditoria-rollover-presupuesto` declararon cada una su propio
  `this.version(11)` de Dexie sin verse entre sí. La de rollover pasa a
  `version(12)`.
- **Conflicto en `budgets/[id]/page.tsx`**: la rama de rollover todavía
  montaba `NeedsFxBanner` condicionalmente por fuera (`{count > 0 ? ... : null}`),
  patrón que la fase 1/2 ya había invertido (el componente ahora decide
  solo, vía `AnimatePresence` interno). Se resolvió a favor del patrón
  nuevo, sumando el banner de cierre de presupuesto de la rama de rollover.
- **Conflicto en `installment-schedule.ts`/`.test.ts`**: la rama de deudas
  reescribió el archivo entero (dispatcher de 3 sistemas de amortización)
  reaplicando por su cuenta el fix de fecha de la fase 1/2, al haber
  partido de `main` sin ese commit — se tomó esa versión completa como
  superset, sin pérdida del fix.
- Versiones renumeradas de forma secuencial al mergear (cada rama había
  bumpeado independientemente desde `0.36.4`): 0.36.5 → 0.36.6 → 0.37.0 →
  0.38.0 → 0.39.0 → 0.40.0 → 0.41.0, con las entradas de `CHANGELOG.md`/
  `CHANGELOG-PUBLIC.md` reordenadas para que coincidan.
- `pnpm exec tsc --noEmit`, `pnpm lint` (0 errores) y `pnpm build` limpios
  después del merge completo y de sacar los casts temporales. `pnpm test`:
  1358/1359, la única falla es la preexistente de `monthly-summary/route.test.ts`
  (casing "Perze"/"PERZE"), sin relación con este trabajo.

**Nota aparte, ya conocida**: la migración de `settle_up_reminders`
(`20260816000000_settle_up_reminders.sql`) se había aplicado contra el
proyecto remoto en una sesión anterior a este merge, por un error de
consigna puntual — ver la entrada `[0.41.0]` de más abajo para el detalle.
El resto de las migraciones de este cierre nunca se había aplicado hasta
este commit.

## [0.41.0] — 2026-08-16

### Nuevo — proyección de saldo 30/60/90 días

Fase 4 del plan de cierre de auditoría (`docs/plan-analisis-comparativas.md`):
"cuánto vas a tener disponible" proyectado desde SOLO lo ya comprometido —
nunca una estimación de consumo nuevo, mismo criterio de cabecera que ya
declara `installment-projection.ts`.

- `src/lib/analytics/balance-projection.ts` (con tests) — módulo puro que
  combina el saldo actual con una lista de `ProjectedEvent[]` YA
  convertidos a moneda base por el caller y arma la serie acumulada más el
  snapshot de cada horizonte (30/60/90 días por defecto, configurable).
  No hace FX ni toca ningún repo — misma separación que
  `computeMonthlyCommitted` (puro) vs. su wrapper async.
- `/analytics/balance-projection` — pantalla nueva, registrada en el hub de
  Análisis sin gate de historial mínimo (es forward-looking, no una
  tendencia pasada). Compone tres fuentes: próximas ocurrencias de
  recurrentes (`occurrencesBetween`), cuotas de deuda pendientes
  (`debtsRepo.listSchedule`, con signo por `direction: 'owe' | 'owed'`) y
  renta fija contractual del primer portfolio del household
  (`computeFutureIncome`). `NeedsFxBanner` con el conteo excluido cuando
  algún componente no resuelve cotización — nunca se suma como si valiera
  cero.
- **Límite conocido de esta primera versión**: la renta fija solo se suma
  sobre el PRIMER portfolio del household (mismo fallback que
  `usePortfolioFromParam` sin query param) — un household con más de un
  portfolio de inversión subestima acá lo que `/investments/future-income`
  ya cuenta bien. Las cuentas `broker` quedan fuera del saldo base (su
  valor vive en posiciones, no en `currentBalance`).

### Nuevo — recordatorio de settle-up

`src/lib/analytics/settle-up.ts` (J7) ya calculaba el neto entre miembros
excluyendo `needs_fx` correctamente, pero saldar era 100% manual — dependía
de que alguien se acordara de abrir Familia. Se investigó la infraestructura
de push existente (`supabase/functions/send-push`, con seis `kind`
household-scoped ya andando, y el cron de `monthly-summary` como
referencia de "corre una vez al cierre de período") y se replicó el mismo
patrón en vez de construir un sistema nuevo:

- `supabase/migrations/20260816000000_settle_up_reminders.sql` — columna
  `notification_preferences.settle_up_reminders` (default `true`) y
  `trigger_settle_up_reminders()`: un `pg_cron` diario que, en households
  con el módulo `family` prendido, calcula el neto por par de miembros
  directo en SQL sobre `transaction_shares.share_amount_base` (ya
  resuelto y congelado por fila — sumar `bigint` ahí es seguro, sin
  reinventar ninguna regla; needs_fx —`share_amount_base IS NULL`—
  excluido siempre) y llama a `send-push` con un texto personalizado por
  miembro ("Llevás $X pendiente con Juan" / "Juan te debe $X"). Ventana de
  reintento e idempotencia por `audit_log`, mismo criterio que
  `trigger_monthly_summaries()`.
- **Esta migración YA SE APLICÓ contra el proyecto remoto** (`perze-app`)
  durante la sesión que la generó, a diferencia de las demás migraciones
  de este cierre de auditoría (todas las otras quedaron sin correr,
  pendientes de `supabase db push --linked` manual) — un error de consigna
  de esa tarea puntual, detectado después. El cron `perze-settle-up-reminders`
  (13:00 UTC diario) y la columna `settle_up_reminders` (default `true`
  para todos los households existentes) están activos en producción desde
  entonces. Confirmado con `supabase migration list --linked`.
- `send-push`: nuevo `kind: 'settle_up_reminder'`, household-scoped, con
  `profileIds` acotando a un miembro puntual del par por llamada (no es un
  broadcast).
- Toggle nuevo en `/more/notifications` (`settleUpReminders`).
- **Decisión documentada**: el texto del push se formatea a mano en SQL
  (sin separador de miles, sin la preferencia de decimales de
  `Ajustes → Formato`) — mismo criterio que ya usa `card_statement_due`
  para su fecha (`to_char(..., 'DD/MM')` fijo, unas migraciones más
  arriba): el cuerpo de un push es texto de servidor sin perfil de lectura
  al que ajustarle el formato, no un componente de UI. No se construyó
  además un banner in-app en Familia — el push cubre el caso de uso
  ("que no dependa de acordarse de mirar la pantalla") sin duplicar el
  mecanismo.

## [0.40.0] — 2026-08-16

### Agregado — rebalanceo de inversiones (`target_allocations`)

`target_allocations` existía en el schema desde el Bloque I pero no tenía
repo, hook ni pantalla. Se cierra con:

- `supabase/migrations/20260816000000_target_allocations_risk_dimension.sql`
  suma `'risk'` al `CHECK` de `dimension` (antes solo `asset_class` |
  `currency` | `country` | `instrument` | `sector`). El `CHECK` original es
  inline y sin nombre explícito — se asume el nombre por convención de
  Postgres (`target_allocations_dimension_check`, mismo patrón que
  `portfolios_visibility_check` en la misma migración de origen) y el
  `DROP` va con `IF EXISTS` como red de seguridad: sin acceso a la DB real
  desde este entorno (proyecto remoto sin Docker) no hay forma de
  confirmarlo con `\d`, y el `ADD` recrea el constraint con nombre propio
  de cualquier forma. **No se corrió `db push` — pendiente de aplicar.**
- `src/lib/repos/target-allocations-repo.ts` — CRUD directo a Supabase
  (sin Dexie/outbox, mismo patrón que `instruments-repo.ts`/`asset_classes`:
  se edita con poca frecuencia, no compite con el objetivo de 5s).
  `upsertMany` reemplaza TODOS los targets de una dimensión de una — la
  pantalla siempre edita la lista completa, así que un diff de updates
  individuales no ahorraba nada.
- `useTargetAllocations`/`useInvalidateTargetAllocations` en
  `use-investments.ts`.
- `AssetClass.defaultRisk` (`instruments-repo.ts`) — la columna
  `default_risk` ya existía en `asset_classes` (poblada en las 12 clases
  sembradas) pero el repo no la leía. Se propaga también en
  `cloneForEdit`/`createCustom`.
- `src/lib/analytics/position-valuation.ts` — extrae `valuePositionsInBase`
  del loop de FX/precio que antes vivía inline en
  `investments/allocation/page.tsx`. Ahora `allocation/page.tsx` y el
  rebalanceo llaman al mismo helper: antes de esto cada pantalla
  reimplementaba el mismo cálculo, y una quedando desactualizada es
  exactamente el tipo de bug que `cash-flow.ts` ya documenta para el signo
  de flujo.
- `src/lib/analytics/rebalance.ts` (`computeRebalance`, función pura,
  tests en `rebalance.test.ts`) — agrupa posiciones valuadas por la `key`
  de la dimensión elegida (asset_class → `assetClassId`; risk →
  `assetClass.defaultRisk`; currency → `instrument.currencyCode`;
  instrument → el propio id) y calcula `actualPct`/`driftPct`/
  `withinBand` (banda ±5pp, `band_pct` de la fila) más
  `suggestedAmount: bigint` vía `scaleByFraction`/`subtract` de
  `lib/money` — nunca `number`. `excludedCount` se propaga tal cual desde
  la valuación (`needs_fx`, CLAUDE.md: nunca se cuenta como si valiera 0).
- `/investments/rebalance?portfolio=<id>` — dos secciones en una pantalla:
  "Definir objetivo" (filas editables por dimensión, suma en vivo, save
  bloqueado si no cierra 100% ±0.01 — se eligió bloquear en vez de
  renormalizar en silencio los números del usuario) y "Ver desvío"
  (desvío en pp + monto sugerido vía `<Amount>`, fila fuera de banda con
  `StatusBadge status="warning"`, nunca violeta de marca ni paleta de
  datos). `NeedsFxBanner` cuando hay `excludedFxCount > 0`. Los 5 estados:
  `ErrorState` vía `useQueryErrorState` (offline lo cubre el layout
  global, `useOnlineStatus`, igual que el resto del módulo), `Skeleton`,
  `EmptyState` (sin portfolio, sin targets, sin holdings para la
  dimensión), con datos. Enlazada desde `OverviewContent.tsx` junto a
  "Asignación".
- El estado de edición se reinicia con `key={dimension}-{dataUpdatedAt}`
  en un subcomponente (`DefineTargetsSection`) en vez de un
  `useEffect`+`setState` — el lint del repo (`react-hooks/set-state-in-effect`)
  lo marca como error, no advertencia.
- Claves i18n nuevas en `rebalancePage.*`, es/en/pt.
- Alcance: **solo asesora, no ejecuta nada** — sin integración de broker,
  aclarado en la pantalla. Dimensiones expuestas en la UI: clase de
  activo, moneda, riesgo. `country`/`instrument`/`sector` quedan en el
  `CHECK` del schema para más adelante (`country` no tiene columna en
  `instruments` hoy; `instrument`/`sector` no se programaron por tiempo).

## [0.39.0] — 2026-08-16

### Agregado — amortización real de deudas + edición + marcar cuota a mano

Hasta ahora una deuda (`debts`) siempre se repartía en cuotas iguales de
capital con interés cero, sin importar la tasa cargada — el comentario
del propio código lo admitía. `debt_schedule` ya separaba
`principal_amount`/`interest_amount` por cuota pero nada la usaba de
verdad.

- **Migración** `20260816090000_debts_amortization_system.sql`: agrega
  `debts.amortization_system` (`'none' | 'french' | 'german'`, default
  `'none'` — el default no cambia, sigue siendo cuotas parejas sin
  interés). `interest_rate`/`term_months`/`start_date` ya existían en la
  tabla, solo dejan de hardcodearse en el cliente.
- **`src/lib/analytics/installment-schedule.ts`** — reescrito de una
  sola función (`generateEvenSchedule`) a un dispatcher de tres sistemas
  (`generateSchedule(system, input)`): `none` (la lógica de siempre),
  `german` (capital constante, interés = saldo × tasa mensual, cuota
  decreciente) y `french` (cuota total constante vía la fórmula estándar
  de anualidad, capital creciente/interés decreciente). Los cálculos
  intermedios de `french`/`german` pasan por floating point —no hay
  forma de resolver una anualidad en `bigint` puro— pero el resultado de
  cada cuota se redondea a `bigint` antes de salir de la función; la
  última cuota de cada sistema ajusta para que el capital total cierre
  exacto. De paso se reaplicó acá el fix de fecha de
  `feat/auditoria-fase-1-2-mecanico` (mediodía UTC + clamp de fin de
  mes), que esta rama no tenía por partir de `main` sin ese commit.
- **`debtsRepo.update()`** (nuevo) — actualiza los campos editables de
  una deuda (nunca `household_id`/`created_by`, que revienta el trigger
  `debts_immutable`) y, si el patch toca tasa/sistema/cantidad de
  cuotas, regenera el cronograma. Regenera SOLO las cuotas con `paid_at
  IS NULL` (`debtsRepo.replacePendingSchedule()`, borra e inserta) sobre
  el capital que queda (`principal - Σ principalAmount` de las pagadas)
  y arranca la primera fecha nueva desde el último vencimiento ya pago.
  Las cuotas pagadas nunca se tocan — mismo principio que `fx_rate`.
- **`debtsRepo.markInstallmentPaidManually()` / `unmarkInstallmentPaid()`**
  (nuevos) — marcar/desmarcar una cuota a mano desde
  `debts/[id]/page.tsx`, hoy read-only fuera del flujo de pago de
  tarjeta (`pay-card.ts`, el único lugar que llamaba a
  `markInstallmentPaid` hasta ahora). Reversible: mismo patrón que
  `useDeleteTransactionWithUndo` — se ejecuta y se ofrece "Deshacer" por
  `sonner` (5 s), nunca un diálogo de confirmación.
- **`debts/new/page.tsx`** — casilla opcional "¿Tiene interés?" que
  revela tasa anual + selector de sistema (`french` default, `german`
  alternativa). Con la casilla apagada el comportamiento es idéntico al
  de antes: cero fricción nueva para el caso simple (12 cuotas sin
  interés). No se agregó edición de fecha de inicio real en este
  formulario — no hay un componente de fecha en el design system para
  eso y `CLAUDE.md` prohíbe inventar uno sin pararlo antes; sigue
  hardcodeada a hoy, igual que antes.
- **`debts/[id]/edit/page.tsx`** (nueva pantalla, mismo molde que
  `budgets/[id]/edit/page.tsx`) — edita nombre, cuenta vinculada, tasa,
  sistema y cantidad de cuotas. Capital y fecha de inicio NO son
  editables: si ya hay cuotas pagadas son la base sobre la que se
  calculó lo ya pago, y tocarlos rompería el historial — la restricción
  se documenta en la UI (`editFrozenNotice`) en vez de escondida en
  silencio.
- `src/lib/supabase/database.types.ts` — `amortization_system` agregado
  a mano a la tabla `debts` (Row/Insert/Update) porque esta rama no
  corre `db push` contra el remoto; hay que correr `pnpm db:types`
  después de pushear la migración para que quede generado de verdad.
- Claves i18n nuevas en `es`/`en`/`pt`: `debtsPage.hasInterest`,
  `annualRate`, `systemFrench`, `systemGerman`; `debtDetailPage.editDebt`,
  `updated`, `editInstallmentsHint`, `editFrozenNotice`,
  `installmentMarked`, `installmentUnmarked`, `installmentPaidOn`.
- Tests: `installment-schedule.test.ts` reescrito para los 3 sistemas —
  suma de `principalAmount` exacta al capital en los tres, interés total
  de `french` contra la fórmula cerrada dentro de tolerancia de
  redondeo, `german`/`french` con tasa 0 caen a `none`, y el clamp de
  fin de mes.
- Falla preexistente sin relación:
  `src/app/api/emails/monthly-summary/route.test.ts` — "usa el asunto y
  el título del año, no los del mes" espera `"Tu año en Perze"` y recibe
  `"Tu año en PERZE: ..."` (mayúsculas). No se tocó nada de ese archivo
  en este trabajo.

## [0.38.0] — 2026-08-16

### Nuevo — detección de anomalías (auditoría técnica, gap declarado)

`lib/analytics/anomaly-detection.ts` — marca un movimiento individual
atípico dentro de su categoría, no una tendencia agregada de categoría.
Método: mediana + MAD (median absolute deviation), z-score modificado de
Iglewicz-Hoaglin (`mz = 0.6745 * (x - mediana) / MAD`, umbral canónico
`MODIFIED_Z_THRESHOLD = 3.5`). Se marca anomalía cuando se cumplen las
tres condiciones a la vez: `mz >= 3.5`, `monto >= 2.5 * mediana`
(`NOTABLE_MULTIPLIER` — sin este segundo filtro, una categoría con gasto
muy parejo dispara por diferencias chicas) y la categoría tiene al menos
`MIN_CATEGORY_TRANSACTIONS = 20` movimientos, el mínimo de historial
declarado para este análisis. Solo `kind === "expense"`, excluyendo
`needs_fx` (se cuenta, nunca se trata como 0 — CLAUDE.md § needs_fx). El
`amountBase` se convierte a `Number` solo para la aritmética estadística
intermedia; el monto que se muestra siempre sale del `bigint` original.

- Pantalla nueva `/analytics/anomalies`, mismo molde que
  `analytics/inflation/page.tsx`: gate por historial ("faltan N
  movimientos en una categoría" en vez de un análisis vacío),
  `NeedsFxBanner` cuando hay excluidos, cada anomalía en un `InsightCard`
  descartable. Se registra en el hub (`analytics/page.tsx`) en
  `AVAILABLE`/`NOT_YET` según si alguna categoría llega al mínimo.
- `stores/anomaly-dismissals-store.ts` — descarte permanente por
  `transactionId`, mismo molde que `recurring-suggestions-store.ts`
  (`sanitizedPersist`/`stringArrayOr`, `name: "perze-anomaly-dismissals"`,
  `version: 1`).
- Enganche en el home (`InsightBlock.tsx`): la anomalía más reciente sin
  descartar dentro de los últimos 14 días (`ANOMALY_RECENT_DAYS` en
  `home-data.tsx` — mismo horizonte que el sparkline del héroe) entra a la
  cadena de prioridad del bloque de insight, entre "movimientos sin
  cotizar" y "categoría con más gasto" — es información específica y
  accionable sobre UN movimiento, no un resumen genérico. `dismiss` local
  del bloque sigue efímero de sesión; descartar la anomalía puntual desde
  ahí también la manda al store persistente.
- Tests en `anomaly-detection.test.ts`: <20 movimientos no dispara nada,
  un movimiento ~3x la mediana con `mz >= 3.5` dispara, un movimiento
  1.2x la mediana con `mz` alto pero bajo `NOTABLE_MULTIPLIER` NO dispara
  (el caso que justifica el segundo filtro), `needs_fx` se excluye del
  cálculo y se cuenta, ingresos/borrados/anulados quedan afuera.
- Claves nuevas en `es`/`en`/`pt`: `analyticsPage.cards.anomalies`,
  `analyticsPage.gaps.anomaliesAnalyses`,
  `analyticsPage.missingCategoryTransactions`, namespace `anomaliesPage`
  completo, `home.anomalyInsight`/`home.seeAnomaly`. El copy explica la
  anomalía por el síntoma ("gastaste bastante más de lo habitual en
  Restaurantes: $X vs. tu típico $Y"), nunca menciona mediana/MAD/z-score.

Falla preexistente conocida, no de este cambio:
`monthly-summary/route.test.ts` — "usa el asunto y el título del año, no
los del mes" espera "Tu año en Perze" y recibe "Tu año en PERZE" (casing).

## [0.37.0] — 2026-08-16

### Nuevo — rollover de presupuesto + banner de cierre de período

Auditoría del bloque F: hasta ahora un presupuesto se reseteaba cada
período sin arrastrar el sobrante ni el exceso — la razón número uno por
la que un presupuesto tipo YNAB se abandona. Se agrega opt-in, apagado
por default, con dos flags **independientes** por presupuesto:

- `rolloverSurplus` — arrastra el sobrante (lo no gastado) al próximo
  período.
- `rolloverDeficit` — arrastra el exceso (resta del límite del próximo
  período).

Migración `20260816090000_budget_rollover.sql` (**pendiente de aplicar**,
`supabase db push --linked`): suma `rollover_surplus`/`rollover_deficit`
(boolean, default `false`) y `rollover_since` (date, nullable) a
`public.budgets`. Sin policy RLS nueva — las de `budgets` cubren la fila
entera, no columna por columna — y el trigger `budgets_immutable` no las
toca (solo protege `household_id`/`created_by`).

**No retroactivo**: activar cualquiera de los dos flags ancla
`rolloverSince` a la fecha de HOY (`todayIso()`), la primera vez, y solo
cuenta períodos que arrancaron en o después de esa fecha.

`src/lib/analytics/history.ts` — `periodBoundsAt(periodStartDay, now, offset)`
generaliza `currentPeriodBounds` (offset 0) y `previousClosedPeriodBounds`
(offset -1) a N períodos atrás/adelante — las dos funciones existentes se
reescriben sobre esta sin cambiar su firma pública.

`src/lib/analytics/budget-rollover.ts` (nuevo) — `computeBudgetRollover()`
itera los períodos cerrados desde `rolloverSince` con
`computeBudgetProgress()` sobre transacciones en memoria (sin round-trip
de red) y acumula `carry_i = clamp(amountLimit + carry_{i-1} - spent_i)`,
con el clamp dependiendo de qué flags están activos. El `excludedCount` de
`needs_fx` de cada período que entra en el cálculo se SUMA al del período
en curso — un arrastre calculado sobre datos parciales es tan parcial
como el gastado del mes. `computeBudgetProgressWithRollover()` e
`identifyBudgetAlertsWithRollover()` combinan el límite efectivo
(`amountLimit + carry`) con las funciones existentes de
`budget-progress.ts`, sin tocar sus firmas — los callers que no quieren
rollover pueden seguir usando las originales.

`src/lib/analytics/budget-closure.ts` (nuevo) — `computeBudgetClosureStatus()`
calcula cómo cerró el ÚLTIMO período completo de un presupuesto contra el
límite efectivo QUE REGÍA en ese momento (el carry acumulado hasta antes
de ese período, no el de hoy). `pickBudgetClosureCandidate()` elige, entre
varios presupuestos candidatos para el banner del home, el de MAYOR
DESVÍO del límite (`|spent/effectiveLimit - 1|`) — decisión de producto no
especificada en el encargo, documentada en el propio módulo.

Pipeline de sync de `budgets` (`schema.ts`, Dexie `client.ts` versión 11
con backfill de las tres columnas nuevas, `sync-columns.ts`,
`hydrate.ts`, `sync-config.ts`) suma los tres campos. `pull.ts`/`hydrate.ts`
llevan un cast `as any` temporal en el `.select()` de `budgets` — los
tipos generados de Supabase (`pnpm db:types`) todavía no conocen las
columnas nuevas porque requiere credenciales remotas que esta sesión no
tenía; sacar el cast en cuanto se regeneren.

UI: `budgets/new` y `budgets/[id]/edit` suman dos `Switch` para los dos
flags. `budgets/[id]` muestra el arrastre en línea propia (nunca fundido
en el límite) y el banner de cierre inline. Banner nuevo
(`BudgetClosureBanner`, mismo molde de card que `ReminderBanner`) también
en el home, con la prioridad MÁS BAJA de la cadena — después del
recordatorio informativo, nunca junto a él. Descarte persistido en
`useBudgetClosureBannerStore` (mismo molde que `birthday-banner-store.ts`),
con clave `"${budgetId}:${periodEnd}"` para que no reaparezca por
presupuesto+período ya visto.

## [0.36.6] — 2026-08-16

### Arreglado — `trades` pasa a local-first (Dexie + outbox)

`trades-repo.ts` escribía directo a Supabase, a diferencia de
`transactions-repo.ts`/`budgets-repo.ts`: una operación de bolsa cargada
sin conexión se perdía, rompiendo la promesa central de "la app nunca
pierde un movimiento" para ese dominio. Se migra al mismo patrón que el
resto — Dexie primero, outbox para el push, `pullFromRemote`/
`hydrateFromRemote` para el pull.

- **Migración** `20260816090000_trades_client_rev.sql` — agrega
  `trades.client_rev integer NOT NULL DEFAULT 1`, mismo patrón que
  `20260801150000_client_rev_conflict_sensitive.sql` usó para
  accounts/categories/tags/payees/budgets/goals/recurring_rules/rules/
  households. **Pendiente `supabase db push --linked`** — no se corrió
  desde acá (sin credenciales del proyecto remoto en este entorno).
- **`db/schema.ts`** — `TradeRow` nueva: hija de `portfolios` (Patrón B),
  sin `householdId` propio a propósito — el acceso se resuelve con
  `portfolioId`, igual que en RLS. Sin `updatedAt`: la tabla en Postgres
  nunca tuvo esa columna, y `detectRevisionConflict` compara solo
  `client_rev`.
- **`db/client.ts`** — store `trades` nuevo, `version(11)`, indexado por
  `id, portfolioId, instrumentId, deletedAt, executedAt` (no por
  `householdId`: `portfolios` no vive en Dexie todavía).
- **`offline/sync-columns.ts`/`hydrate.ts`/`sync-config.ts`** —
  `TRADES_COLUMNS`, `RawTrade`/`tradeFromRow()`, entrada `trades` en
  `SYNC_TABLES` (`conflictSensitive: true`, `toRow()` camel→snake). Sin
  `fees`/`taxes`: el cliente nunca los leyó ni los escribió antes de este
  cambio, quedan en su default de Postgres, mismo comportamiento que
  tenía el repo viejo.
- **`hydrate.ts`/`pull.ts`** — `trades` se hidrata/sincroniza scopeado por
  la lista de portfolios del household (una lectura puntual a
  `portfolios`, que sigue sin ser local-first — decisión explícita fuera
  de este alcance), no por `householdId` directo. `refreshTrades()` en
  `pull.ts` sigue el mismo criterio de fetch-completo + poda por diff de
  ids que `commitSimpleTable`, pero sin poder reusarlo (ese helper indexa
  por `householdId`, que `trades` no tiene).
- **`offline/invalidate-after-pull.ts`** — `["trades"]` sale de
  `NEVER_TOUCHED_BY_PULL`: antes estaba excluida porque `useTrades`/
  `useTrade` leían Supabase directo y el pull nunca la tocaba: ahora sí.
- **`trades-repo.ts`** reescrito entero: `Trade` pasa a ser literalmente
  `TradeRow` (ya tenía la misma forma que consumían los callers). `id`
  generado en el cliente (UUID v7, `newId()`), `fxRate` de `NewTradeInput`/
  `TradeUpdateInput` sigue siendo el decimal plano que entrega
  `fxRepo.resolve()`/`formatRate()`, convertido a `ScaledRate` internamente
  con `parseRate()` para guardarlo en Dexie (la conversión de vuelta a
  decimal para el outbox vive en `sync-config.ts`, `rateToString()`). El
  resto de los métodos (`get`/`listForPortfolio`/`create`/`update`/
  `softDelete`/`restore`) sigue el mismo patrón `db.transaction("rw", ...)`
  seguido de `outbox.enqueue()` que `budgets-repo.ts`.
- **Callers** (`trades/new`, `trades/[tradeId]/edit`, `use-investments.ts`,
  `ActivityList.tsx`, `PositionsTable.tsx`, `InstrumentDetailContent.tsx`,
  `positions.ts`, `lots.ts`, `investments-trend.ts`, `net-worth-value.ts`)
  no necesitaron cambios — el shape de `Trade`/`NewTradeInput`/
  `TradeUpdateInput` se mantuvo idéntico a propósito.
- **Test nuevo** `trades-repo.test.ts`, mismo criterio que
  `accounts-repo.test.ts`: create/update/softDelete/restore encolan lo
  esperado, `update()` sobre un id inexistente lanza en vez de resolver en
  silencio, y el redondeo de `fxRate` decimal → `ScaledRate` queda cubierto.
- **Cast temporal `as unknown as`** en `hydrate.ts`/`pull.ts` alrededor del
  `select` de `trades`: los tipos generados de Supabase (`database.types.ts`)
  todavía no conocen `client_rev` — **pendiente `pnpm db:types --linked`**
  después de aplicar la migración. Sacar el cast en cuanto corra.
- `pnpm exec tsc --noEmit`, `pnpm lint` y `pnpm build` pasan limpios con el
  cast puesto. `pnpm test` pasa completo salvo un fallo preexistente y no
  relacionado en `monthly-summary/route.test.ts` (mayúsculas de "Perze" en
  el asunto del email anual — falla igual en `main`, sin tocar).

## [0.36.5] — 2026-08-16

### Arreglado — auditoría fase 1/2, 9 ítems mecánicos independientes

- **Fechas fuera de los helpers oficiales.** 8 sitios reemplazados por
  `formatMonthYear`/`formatDateMedium`/`formatDateShort`/`formatNumericDate`
  de `@/i18n/formatting` (`TransactionsListContent.tsx`,
  `TransactionsHistoryPanel.tsx`, `TransactionDetailContent.tsx` — este
  último pasa además a `formatNumericDate`+`dateFormat` en vez de un
  `toLocaleDateString`/`toLocaleString` suelto —, `AccountDetailContent.tsx`,
  `recurring/new/page.tsx`, `recurring/[id]/edit/page.tsx`,
  `more/sync/page.tsx`). Se agrega `formatMonthName(locale, month1)` a
  `i18n/formatting.ts` y reemplaza el `new Date(2026, month1 - 1, 1)`
  hardcodeado que había en tres call sites (año fijo usado solo para tener
  una fecha válida — se corrige a `new Date().getUTCFullYear()`).
- **Bug de fecha en `installment-schedule.ts`.** `generateEvenSchedule`
  construía `dueDate` a medianoche local con `new Date(y, m, d).toISOString()`
  (cae en el día anterior en husos negativos) y sin clamp de día — un plan
  arrancando el 31 en un mes de 30 días desbordaba en silencio al mes
  siguiente. Ahora construye con `Date.UTC(year, month, day, 12)` (mediodía
  UTC) y clampea al último día real del mes destino. Tests nuevos para huso
  UTC-3 y para el clamp (mes corto + año bisiesto).
- **`style={{}}` → Tailwind** en `more/settings/page.tsx` (~25 usos) y
  `accounts/AccountsListContent.tsx` (10 usos) — solo `display`,
  `flexDirection`, `gap`, `padding`, `margin`, `alignItems`,
  `justifyContent` y colores de token, dejando intactos los `style` que son
  prop de un componente del DS, valores dinámicos/calculados en runtime, o
  custom properties.
- **Sankey por `classifyCashFlow`.** `money-flow.ts` reimplementaba a mano
  el signo de `investing` (compra resta, venta suma) en vez de usar el
  helper central de `cash-flow.ts` — mismo comportamiento observable,
  `money-flow.test.ts` sigue en verde.
- **Targets táctiles <44×44.** `AdminUsersControlBar.tsx` (un `IconButton`
  a 32) y `PositionsTable.tsx` (tres `IconButton` a 28, columna de acciones
  del lote ensanchada de 104px a 148px para que entren a 44 sin pisarse).
- **Salida animada de `NeedsFxBanner`.** El componente ahora se monta
  siempre y decide internamente mostrar/ocultar con `AnimatedBanner`
  (`count > 0`) en vez de que cada uno de sus ~13 callers lo
  monte/desmonte por fuera con `{count > 0 ? <NeedsFxBanner/> : null}` —
  mismo patrón que ya resuelve la salida animada de los banners del home.
- **Transición en `CategoryStep.tsx`.** El swap entre la grilla raíz y la
  vista de subcategorías expandidas (mantener presionada una burbuja con
  hijas) ahora pasa por `DetailPanelTransition` en vez de reemplazarse de
  golpe — mismo componente que ya anima el panel de detalle de
  `/transactions` y `/accounts`, respeta intensidad de motion y
  `prefers-reduced-motion`.
- **Foto de ticket sin acción.** Se saca el botón "Foto" de `AmountStep`
  (prop `onPhoto`, sin reemplazo hasta que exista OCR real) y sus dos
  callers (`CaptureFlow.tsx`, `EditTransactionFlow.tsx`). Claves
  `capture.photo`, `capture.photoLabel`, `capture.photoComingSoon` y
  `movements.editFlow.photoComingSoon` retiradas de `es`/`en`/`pt`.
- **Sugerencia de monto en recurrentes de monto variable.** Nueva
  `suggestedNextAmount(series)` en `recurring-history.ts` — promedio de los
  últimos 3 cargos reales de la regla. `ChargeRecurringPreviewSheet`
  (`recurring/[id]/`) la muestra como un `Chip` atajo en el teclado de
  "monto de origen": un tap prellena el monto con el promedio en vez de
  forzar a tipearlo desde cero, y sigue siendo editable después.

## [0.36.6] — 2026-08-16

### Arreglado — `trades` pasa a local-first (Dexie + outbox)

`trades-repo.ts` escribía directo a Supabase, a diferencia de
`transactions-repo.ts`/`budgets-repo.ts`: una operación de bolsa cargada
sin conexión se perdía, rompiendo la promesa central de "la app nunca
pierde un movimiento" para ese dominio. Se migra al mismo patrón que el
resto — Dexie primero, outbox para el push, `pullFromRemote`/
`hydrateFromRemote` para el pull.

- **Migración** `20260816090000_trades_client_rev.sql` — agrega
  `trades.client_rev integer NOT NULL DEFAULT 1`, mismo patrón que
  `20260801150000_client_rev_conflict_sensitive.sql` usó para
  accounts/categories/tags/payees/budgets/goals/recurring_rules/rules/
  households. **Pendiente `supabase db push --linked`** — no se corrió
  desde acá (sin credenciales del proyecto remoto en este entorno).
- **`db/schema.ts`** — `TradeRow` nueva: hija de `portfolios` (Patrón B),
  sin `householdId` propio a propósito — el acceso se resuelve con
  `portfolioId`, igual que en RLS. Sin `updatedAt`: la tabla en Postgres
  nunca tuvo esa columna, y `detectRevisionConflict` compara solo
  `client_rev`.
- **`db/client.ts`** — store `trades` nuevo, `version(11)`, indexado por
  `id, portfolioId, instrumentId, deletedAt, executedAt` (no por
  `householdId`: `portfolios` no vive en Dexie todavía).
- **`offline/sync-columns.ts`/`hydrate.ts`/`sync-config.ts`** —
  `TRADES_COLUMNS`, `RawTrade`/`tradeFromRow()`, entrada `trades` en
  `SYNC_TABLES` (`conflictSensitive: true`, `toRow()` camel→snake). Sin
  `fees`/`taxes`: el cliente nunca los leyó ni los escribió antes de este
  cambio, quedan en su default de Postgres, mismo comportamiento que
  tenía el repo viejo.
- **`hydrate.ts`/`pull.ts`** — `trades` se hidrata/sincroniza scopeado por
  la lista de portfolios del household (una lectura puntual a
  `portfolios`, que sigue sin ser local-first — decisión explícita fuera
  de este alcance), no por `householdId` directo. `refreshTrades()` en
  `pull.ts` sigue el mismo criterio de fetch-completo + poda por diff de
  ids que `commitSimpleTable`, pero sin poder reusarlo (ese helper indexa
  por `householdId`, que `trades` no tiene).
- **`offline/invalidate-after-pull.ts`** — `["trades"]` sale de
  `NEVER_TOUCHED_BY_PULL`: antes estaba excluida porque `useTrades`/
  `useTrade` leían Supabase directo y el pull nunca la tocaba: ahora sí.
- **`trades-repo.ts`** reescrito entero: `Trade` pasa a ser literalmente
  `TradeRow` (ya tenía la misma forma que consumían los callers). `id`
  generado en el cliente (UUID v7, `newId()`), `fxRate` de `NewTradeInput`/
  `TradeUpdateInput` sigue siendo el decimal plano que entrega
  `fxRepo.resolve()`/`formatRate()`, convertido a `ScaledRate` internamente
  con `parseRate()` para guardarlo en Dexie (la conversión de vuelta a
  decimal para el outbox vive en `sync-config.ts`, `rateToString()`). El
  resto de los métodos (`get`/`listForPortfolio`/`create`/`update`/
  `softDelete`/`restore`) sigue el mismo patrón `db.transaction("rw", ...)`
  seguido de `outbox.enqueue()` que `budgets-repo.ts`.
- **Callers** (`trades/new`, `trades/[tradeId]/edit`, `use-investments.ts`,
  `ActivityList.tsx`, `PositionsTable.tsx`, `InstrumentDetailContent.tsx`,
  `positions.ts`, `lots.ts`, `investments-trend.ts`, `net-worth-value.ts`)
  no necesitaron cambios — el shape de `Trade`/`NewTradeInput`/
  `TradeUpdateInput` se mantuvo idéntico a propósito.
- **Test nuevo** `trades-repo.test.ts`, mismo criterio que
  `accounts-repo.test.ts`: create/update/softDelete/restore encolan lo
  esperado, `update()` sobre un id inexistente lanza en vez de resolver en
  silencio, y el redondeo de `fxRate` decimal → `ScaledRate` queda cubierto.
- **Cast temporal `as unknown as`** en `hydrate.ts`/`pull.ts` alrededor del
  `select` de `trades`: los tipos generados de Supabase (`database.types.ts`)
  todavía no conocen `client_rev` — **pendiente `pnpm db:types --linked`**
  después de aplicar la migración. Sacar el cast en cuanto corra.
- `pnpm exec tsc --noEmit`, `pnpm lint` y `pnpm build` pasan limpios con el
  cast puesto. `pnpm test` pasa completo salvo un fallo preexistente y no
  relacionado en `monthly-summary/route.test.ts` (mayúsculas de "Perze" en
  el asunto del email anual — falla igual en `main`, sin tocar).

## [0.36.4] — 2026-08-16

### Arreglado — ventana de evolución de cuentas, 90 → 30 días

`AccountDetailContent.tsx` — con el muestreo diario agregado en v0.36.2,
90 días daban 91 puntos: una lista larga sin agregar mucho sobre lo que
ya dice "30 días" (dentro de un mes es donde un movimiento puntual se lee
bien contra el resto, y coincide con cómo se piensa "el mes" en el resto
de la app). `EVOLUTION_DAYS` pasa de 90 a 30, con el texto
`evolutionTitle` actualizado en `es`/`en`/`pt`.

## [0.36.3] — 2026-08-16

### Arreglado — tab "Más" no respondía al tocarlo de nuevo

`(app)/layout.tsx`: "Más" navega a `/more` como una página completa, no
un panel — tocar el tab ya activo era un `<Link href="/more">` a la
misma URL en la que ya se estaba, que Next.js no hace nada visible con
(no remonta, no resetea scroll), y eso se leía como "no responde/no
cierra". Se agrega seguimiento de la última ruta NO-"Más" visitada
(`useState` derivado durante el render, mismo patrón que `lastActive`/
`pendingActive` de `TabBar.tsx` — un `ref` mutado en render está
prohibido por el compilador de React) y el `href` del tab pasa a ser
dinámico: estando en la raíz `/more`, vuelve a esa última pantalla
(toggle real); desde cualquier subruta (`/more/settings`, etc.) sigue
yendo a la raíz `/more` como siempre. No se pudo verificar con clicks
reales en este entorno (el navegador de la sesión no renderiza el layout
mobile pese a los intentos de resize) — la lógica se trazó a mano contra
varios escenarios (Home→Más→toggle, Movimientos→Más→subpágina→toggle,
deep-link directo a `/more`) y pasa `tsc`/`eslint`/build.

## [0.36.2] — 2026-08-16

### Arreglado — dos ítems de la cola

**Sheet de crear/editar Tag y Comercio, muy chico con scroll innecesario.**
`src/app/(app)/more/tags/page.tsx:93` — `height={editing?.id ? 320 : 240}`
fijaba una altura en px al límite (o por debajo) de lo que el formulario
real necesita; cualquier título que envolviera a dos líneas o safe-area de
dispositivo lo hacía saltar a un scroll interno chico. Se saca la prop
`height` y cae al default `"auto"` de `Sheet` (crece con el contenido
hasta 80dvh), que es el patrón que el propio componente ya documenta como
correcto.

**Evolución de cuentas — muestreo semanal en vez de diario, gráfico y
tabla.** `src/lib/analytics/account-evolution.ts:86` — `i % 7 === 0`
empujaba un punto cada 7 días en una ventana de 90 días (~14 puntos),
escondiendo movimientos puntuales de un día específico detrás de una línea
que solo se movía semanalmente. Se saca la condición: ahora un punto por
día (hasta 91 en 90 días). `LineChart` no dibuja un label por punto (solo
máximo/mínimo + tooltip del activo), así que no hay amontonamiento en el
eje. La tabla debajo del gráfico usa el mismo array — un solo lugar
arregla las dos vistas — pero `DataList` no trae scroll propio, así que se
agrega un contenedor `maxHeight: 320, overflowY: "auto"` en
`AccountDetailContent.tsx` para que 91 filas no empujen el resto de la
pantalla.

### Investigado, sin cambio de código — "from PERZE" en push notifications

El sufijo "from &lt;origen&gt;" que agregan Chrome/Android sobre cualquier
notificación push web es UI nativa del navegador/SO (atribución de
seguridad de origen, como el indicador de permisos de cámara/ubicación) —
ni `send-push/index.ts` ni `sw.ts` generan o controlan ese texto, y la
Notifications API no da forma de suprimirlo o traducirlo desde el código.
Usa el idioma del navegador/SO del usuario, no el de la app.

## [0.36.1] — 2026-08-16

### Arreglado — orden de reglas recurrentes

`RecurringPageContent.tsx`: dentro de cada sección (Automáticos/Manuales),
las reglas quedaban en el orden que devolvía el repo (creación) — una
vencida hoy y una que recién entra el mes que viene se veían intercaladas,
sin ninguna pista de cuál mirar primero. Se agrega `byNextDate`, que reusa
`nextUnchargedDate` (ya calculaba "próxima ocurrencia sin saldar" para
cualquier regla, auto o manual — un auto-registro también tiene sus
ocurrencias pasadas marcadas en `chargedByRule`) como clave de orden
ascendente; sin próxima ocurrencia (regla terminada) queda al final.
Verificado en el navegador: la sección Manuales pasó de un orden sin
criterio a hoy → hoy → hoy → hoy → hoy → jueves 20 → 7 sept → 13 sept.

## [0.36.0] — 2026-08-16

### Agregado — auto-detección de recurrentes (Nivel 2 #2 de la auditoría)

`src/lib/analytics/recurring-detection.ts` — agrupa el historial por
`payeeId` + `kind`, detecta periodicidad (weekly/biweekly/monthly/yearly,
ventanas de tolerancia en días entre cargos consecutivos, tolera un
outlier) y estabilidad de monto (±15% del monto mediano — deja pasar una
factura de luz que varía mes a mes), con mínimo 3 repeticiones dentro de
una ventana de 6 meses. Excluye comercios que ya tienen una regla activa
(por nombre) o que ya tienen algún movimiento vinculado vía `recurringId`.
10 tests (`recurring-detection.test.ts`).

`src/stores/recurring-suggestions-store.ts` — descarte de una sugerencia
sin persistir en DB (mismo patrón que `reminder-banner-store.ts`,
`dismissedForever`-style: no reaparece salvo que el patrón real cambie —
la `key` incluye el monto, así que un cambio real de monto es una
sugerencia nueva, no la misma reapareciendo).

`RecurringPageContent.tsx` — nueva sección "¿Es esto un recurrente?"
antes de las secciones Auto/Manual existentes, con "Crear regla"
(navega a `/recurring/new` prefilleado) y "No, gracias" (descarta). Con
household sin ninguna regla pero con sugerencias detectadas, ya no cae al
`EmptyState` genérico — se muestran las sugerencias.

`/recurring/new/page.tsx` — nuevos query params `suggestedName`/
`suggestedFrequency` (validado contra la lista real de `RecurringFrequency`)
/`suggestedDay`, prefilleando lo que el prefill existente de
`fromTransaction` no cubría (el nombre nunca se prefilleaba ahí).

### Arreglado — `NeedsFxBanner` en 7 pantallas de analytics (Nivel 2 #5)

Categorías, comercios, tendencias, inflación, wrapped, insights y
calendario agregaban plata sin declarar cuántos movimientos `needs_fx`
excluyeron — en ningún caso el bug era "se suma como si valiera 0" (ya
estaban bien excluidos), el problema era la falta de declaración:

- **Categorías, inflación, insights**: la función de analytics YA
  calculaba `excludedCount` (`expenseByCategory`, `summarizePeriod`,
  `computeBudgetProgress` sumado por presupuesto activo) y la pantalla lo
  descartaba sin renderizarlo.
- **Comercios, tendencias, calendario**: el filtrado de `needs_fx` era
  inline y nunca contaba cuántos excluía — se agrega el contador.
- **Wrapped**: layout de `StoryFrame` (una cifra por pantalla) sin slot
  para un banner — se muestra solo en el frame de portada (frame 0), como
  overlay, para no competir con "una cifra, una pantalla" del resto de
  los frames.

## [0.35.8] — 2026-08-16

### Arreglado — resolución del Nivel 1 de la auditoría (seguridad + frontend)

**FX de trades resuelto contra la fecha de ejecución, no contra hoy.**
`trades/new/page.tsx` y `trades/[tradeId]/edit/page.tsx` llamaban a `fxRepo.resolve()`
con `date: todayIso()` en vez de `executedDate` — un trade backdateado congelaba el
rate del día de carga, no el de la operación. En edición además se reescribía
`amount_base`/`fx_rate` en CADA guardado, incluso por un cambio no monetario (cuenta
de liquidación, corrección de un typo), violando "el rate se congela, nunca se
recalcula". Ahora: `trades-repo.ts` expone `fxRate`/`fxSource` del trade (antes no
se seleccionaban), y la edición solo vuelve a resolver FX si el trade seguía
`pending` o si la fecha de ejecución cambió de verdad — el resto de las ediciones
reaplica el rate ya congelado sobre el monto nuevo.

**Dependencias.** `sharp` `^0.34.5` → `^0.35.0` (CVEs de libvips sin parchear,
dependencia real de producción vía Next Image). `shadcn` movido de `dependencies`
a `devDependencies` (es una CLI de generación de código, nunca se importa en
runtime, pero arrastraba 15 vulnerabilidades transitivas al install de producción).
Queda pendiente `nanoid@3.3.16` vía `next > postcss` — vulnerable solo si se llama
`customAlphabet` con `size=0`, nada en la app lo hace; no hay override de pnpm que
lo resuelva porque es una dependencia vendorizada del propio Next.

**Dos bugs de `todayIso()` con impacto real en FX.** `accounts/[id]/reconcile/page.tsx:57`
y `features/cards/pay-card.ts:124` usaban `new Date().toISOString().slice(0,10)` para
resolver la cotización de un ajuste de conciliación — en husos negativos (UY/AR),
entre las 21:00 y las 00:00 locales, eso pide la cotización de mañana. Mismo bug D10
documentado en `src/lib/dates/today.ts` como resuelto en 14 sitios; estos dos quedaron
afuera.

**9 pantallas sin manejo de error de query.** `budgets`, `recurring`, `investments`
(`PortfoliosListContent`), `family`, `debts`, `goals`, `analytics/categories`,
`analytics/flow`, `analytics/net-worth` no usaban `useQueryErrorState`/`ErrorState`
— quedaban en skeleton infinito si la query fallaba. El mecanismo ya existía (CON-20),
usado en home/accounts/transactions/more-categories; se aplicó el mismo patrón a
las 9, con su clave `loadError` en `es`/`en`/`pt`.

**Contraste de `--warning` sobre texto — fallaba AA.** `#fab219` da 1,76:1 contra
`--page` en modo claro. Se agrega el token `--warning-text` (idéntico a `--warning`
en oscuro, `#9a6400` en claro — 4,79:1, pasa AA) y se aplica en `StatusBadge`,
`SyncDot`, `ColumnMappingRow` y `EditTransactionFlow`, dejando `--warning` para
íconos/fills (3:1, donde ya pasaba).

**Banners del home sin animación de salida.** Mismo patrón `{cond ? <X/> : null}`
que tenían `Overlay`/`Modal` antes de arreglarse (v0.35.6) — animaban al entrar pero
desaparecían de golpe, con salto de layout en lo de abajo. Nuevo componente
`AnimatedBanner` (`src/components/motion/`) envuelve los 5 banners del home con
`AnimatePresence`. `NeedsFxBanner` (usado en ~10 pantallas) suma animación de
entrada — la de salida queda pendiente porque la mayoría de sus ~10 callers lo
montan/desmontan por fuera en vez de pasarle `count=0`, así que un `AnimatePresence`
adentro del componente no llegaría a animar la salida sin tocar cada caller.

## [0.35.7] — 2026-08-16

### Arreglado — modal de rutas interceptadas trabado en aperturas repetidas

`Modal.tsx` (usado por `/add`, `/accounts/new`) llevaba el estado de animación
(`visible`/`closing`) en un `useEffect` con dependencias `[]` — corría una sola
vez, asumiendo que el componente siempre monta fresco. Next a veces reutiliza
el mismo fiber del slot `@modal` interceptado entre una apertura y la
siguiente (cache de segmentos/back instantáneo del router), así que la
segunda apertura heredaba `closing: true` de la vez anterior y el panel
quedaba con `translateY(100%)` — en el DOM pero empujado fuera de la
pantalla, sin ninguna animación que lo trajera de vuelta. Reproducido y
confirmado en Chrome antes del fix (`transform: matrix(1,0,0,1,0,997)`
persistente en la segunda apertura).

Fix: el efecto de reset ahora está atado a `usePathname()` en vez de `[]` —
fuerza `closing: false` + `visible: false → true` cada vez que la URL vuelve
a apuntar a esta ruta, sea el mismo fiber o uno nuevo. Se suma un
`setTimeout(50ms)` de contención junto al `requestAnimationFrame`: si la
pestaña queda oculta justo al abrir (la app vuelve de background, se abre
desde una notificación con la pantalla recién prendida), el navegador
suspende `requestAnimationFrame` por completo y el panel quedaría invisible
indefinidamente en vez de solo tarde — `setTimeout` no se suspende igual
(se clampa a ~1s en pestañas ocultas, nunca se detiene del todo).

## [0.35.6] — 2026-08-16

### Arreglado — nueve detalles de UI reportados: navegación, animaciones, filtros y tarjetas

**Logo "PERZE" del sidebar sin navegación.** `Sidebar.tsx` lo renderizaba como `<Logo />`
suelto, sin `Link` ni `onClick`. Ahora envuelve en `<Link href="/" prefetch>`, mismo patrón
que `NavButton`.

**Tres transiciones faltantes:**

- `Overlay.tsx`: el `variant="dialog"` en mobile (usado por el buscador) solo fundía+escalaba
  (`scale(0.96)→1`); con el panel anclado abajo (`alignItems: "flex-end"`) eso se sentía casi
  estático. Ahora en mobile traslada (`translateY(24px)→0`) en vez de escalar — desktop no
  cambia.
- `Modal.tsx` (rutas interceptadas `/add`, `/accounts/new`): aparecía/desaparecía de golpe,
  cero transición. Ahora es una máquina de fases simple (monta oculto, un `requestAnimationFrame`
  después entra, `router.back()` real se retrasa `duration` para que la salida termine de
  animar). Se agrega `useModalClose()` (contexto expuesto por `Modal`) porque `CaptureFlow`/
  `AccountFormFlow` llamaban `router.back()` directo desde adentro del flujo — sin este hook la
  animación de salida solo corría para el botón "volver"/tocar el fondo, no para guardar o
  cancelar desde el propio formulario, que es el cierre más común.
- `/more/page.tsx`: sin ninguna animación de montaje a diferencia de `/` y `/transactions`
  (las otras dos raíces de tab). Se agrega `PageEnter`, mismo gesto que las otras dos — no un
  slide horizontal nuevo, para no sumar un segundo lenguaje de motion a la app.

**Subtotales de movimientos no respetaban los filtros.** `TransactionsListContent.tsx` sumaba
ingresos/egresos/balance sobre `dateFiltered` (transacciones crudas + solo rango de fecha),
mientras la lista visible salía de `filtered` (fecha + tipo/cuenta/categoría/etiqueta/
recurrente/pendientes). Filtrar por categoría o etiqueta mostraba 3 movimientos con el total
de todo el período al lado. Los subtotales ahora suman sobre `filtered` — el mismo array que
alimenta la lista, sin un segundo cálculo paralelo. Se elimina `dateFiltered`, sin otros usos.

**Filtro de cuentas y de período, dos ajustes chicos** (`MovementsFiltersSheet.tsx`,
`calendar-scope.ts`): el chip de cuenta ahora muestra `Nombre · MONEDA` (antes solo el
nombre, indistinguible entre cuentas homónimas en distinta moneda); se agrega el preset
`"today"` (`localMidnightIso(y, m, d)` a `d+1`, mismo patrón que `dayRange`), con sus claves
`movements.filters.date.today` en `es`/`en`/`pt`.

**Gráfico de tarjeta de crédito invertido.** `computeAccountEvolution` (D66) ya invierte el
signo para que el consumo sea positivo y creciente (cero abajo). `AccountDetailContent.tsx`
le aplicaba un segundo `*-1` "solo para el gráfico" que lo volvía a pasar a negativo-decreciente
— la base quedaba arriba y la deuda se dibujaba hacia abajo. Se elimina la segunda inversión;
`LineChart` recibe `evolution` tal cual.

**Fechas de ciclo de tarjetas agrupadas vacías.** Mismo archivo, la barra de progreso del ciclo
ya usaba `cardCycleConfig` (resuelve grupo→cuenta vía `effectiveCardCycleConfig`), pero el texto
de "Cierra el / Vence el" leía `account.statementDay`/`account.dueDay` directo — siempre `null`
para una tarjeta agrupada (el dato vive en `account_groups`, a propósito: mismo plástico, mismo
corte para ARS y USD). Se cambia a `cardCycleConfig?.statementDay`/`dueDay`.

## [0.35.5] — 2026-08-16

### Arreglado — cinco bugs reportados sobre recurrentes, captura y sync

**Fecha por defecto de `/add` mal calculada en husos negativos.** `capture-draft-store.tsx`
inicializaba `occurredAt` con `new Date().toISOString()` (UTC puro) en vez de `todayIso()`.
Cerca de medianoche UTC (21:00–00:00 en UYU/ARS), eso cae en el día siguiente en UTC, así que
`/add → Detalles` mostraba "mañana" preseleccionado aunque el `DateStrip` de arriba (que sí usa
`todayIso()`) marcara bien "hoy". Mismo patrón del bug documentado en `src/lib/dates/today.ts` —
ahora unificado en la misma fuente.

**`/add` no recordaba la última moneda usada.** La cuenta por defecto ya se derivaba del último
movimiento cargado (`CaptureFlow.tsx`); la moneda capturada (`draft.currency`) siempre arrancaba
en `""` y caía a la moneda de la cuenta elegida. Se agrega un efecto de una sola vez por montaje
que aplica la última moneda distinta usada, solo cuando difiere de la cuenta por defecto — no se
puede resolver por derivación pura como la cuenta porque `""` es ambiguo (también significa
"elegí explícitamente la misma moneda de la cuenta").

**Recordatorio de recurrentes manuales — dos causas separadas:**

- No existía ningún aviso visual en el home para un recurrente `auto_post = false` vencido o que
  vence hoy. Nuevo banner en `page.tsx`/`home-data.tsx` (mismo patrón que offline/conflictos),
  con el mismo cálculo (`occurrencesBetween` + `isChargeDue`) que ya usaba `recurring/[id]`, ahora
  de una sola pasada sobre todas las reglas.
- La push notification tenía una causa de raíz en SQL: `20260812090000_account_groups_card_multicurrency.sql`
  reescribió `dispatch_due_notifications()` completo copiándola desde una versión anterior a
  `20260807170000_recurring_manual_reminders.sql`, borrando sin querer el loop entero de avisos
  de recurrentes manuales (día previo/día exacto/día posterior). Cero filas
  `action = 'recurring_manual_reminder'` en `audit_log` desde el 12/08, confirmado contra el
  proyecto remoto, aunque el cron corría bien todos los días. `20260815220000_restore_recurring_manual_reminders.sql`
  fusiona las dos versiones y ya está aplicada en remoto.

**Dos errores acumulados y persistentes en Estado de sincronización (`sync-worker.ts`):**

- `transaction_tags` (`23505` en insert): el chequeo de idempotencia post-conflicto hacía
  `.select("id").eq("id", entry.entityId)`, pero esa tabla no tiene columna `id` (PK compuesta
  `transaction_id, tag_id`) — PostgREST devolvía `column transaction_tags.id does not exist` en
  cada reintento, sin converger nunca. Ahora usa la clave compuesta para esa tabla.
- `accounts` (RLS en `UPDATE`): cuando el `UPDATE` puro afectaba 0 filas, el código asumía
  siempre "la fila no existe todavía" y caía a un `INSERT` de respaldo — pero 0 filas también
  significa "la fila existe y la policy de `UPDATE` la bloqueó" (miembro sin permiso de
  escritura vigente en el household), y ese `INSERT` fallaba con un error de RLS distinto y
  confuso al real, reintentando para siempre. Ahora se distinguen los dos casos: si la fila
  existe, se tira un error explícito de permiso en vez de intentar el insert.

## [0.35.4] — 2026-08-14

### Actualizado — Next.js 16.2.6 → 16.3.1

Ya estábamos en los patrones de Next 16 (`proxy.ts`, `cacheComponents`, config de
Turbopack top-level), así que no hizo falta tocar código de la app: el codemod oficial
(`@next/codemod upgrade`) no encontró nada que migrar (`cache-components-instant-false` y
`remove-partial-prefetch` corrieron sin cambios). Se actualizó `react`/`react-dom` a
19.2.8 y `@types/react*` en paralelo.

El codemod también subió `eslint` a 10.8.1, pero eso rompe `eslint-plugin-react`
(usa `context.getFilename`, removido en ESLint 10, sin fix todavía en la 7.37.5 que
trae `eslint-config-next`). Se fijó de nuevo en `^9`, que es lo que
`eslint-config-next@16.3.1` realmente pide (`peerDependencies: eslint >=9.0.0`).

Verificado: `pnpm lint`, `tsc --noEmit`, `pnpm build` y `pnpm test` (1302/1303 — el
único que falla, un mismatch de mayúsculas en el asunto del resumen anual por mail,
ya fallaba igual en 16.2.6 y es preexistente, no una regresión de esta actualización).

Medido antes/después (build limpio, `next dev` y `next start`, mismo hardware): build
limpio ~7% más rápido, arranque de `next dev` ~11% más rápido, compilación en frío de
una ruta bajo Turbopack ~20% más rápida. La ganancia más grande es nueva: con la caché
persistente de build de Turbopack (`.next/cache`), un build sin borrar `.next` pasa de
~19s a ~6.7s — antes no existía ese modo. Sin cambios medibles en tiempos de respuesta
de `next start` (ya estaban en el rango de milisegundos de ruido) ni en memoria del
dev server para una sesión corta.

## [0.35.3] — 2026-08-13

Tercera vuelta sobre el micrófono en iOS: confirmado en el iPhone real del usuario que el
punto naranja de la barra de estado sigue prendido después de "Usar esto" incluso con
`stop()` en vez de `abort()` (v0.35.2). Investigado a fondo — es un bug sin fix confirmado
del lado del sitio en el motor de reconocimiento de voz de WebKit (WICG/speech-api#96,
varios hilos de Apple Developer Forums desde 2021 sin resolución). No hay ningún llamado de
JavaScript documentado que garantice apagarlo.

### Agregado — `nudgeAudioSessionRelease()`, mitigación best-effort sin garantía

Después de que `stopRecognition()` termina de verdad (nunca en paralelo con un
reconocimiento activo — esa fue la causa raíz de v0.34.1/v0.35.1), se abre y suelta
inmediatamente un stream de audio corto (`getUserMedia` + `stop()` de sus tracks), con
300ms de por medio para no competir con el propio cierre de WebKit. Es el único patrón que
la comunidad reporta como "a veces ayuda" a que el sistema reevalúe y libere la sesión de
audio activa — no una garantía. Se dispara desde los mismos caminos de salida reales
(cerrar, desmontar, aplicar, toggle manual, pantalla oculta), pero NUNCA desde el stop
defensivo que corre dentro de `startListening()` antes de arrancar una sesión nueva —
hacerlo ahí reabriría la carrera de dos streams de audio en paralelo que es la causa
original de todos estos bugs.

Si el punto naranja persiste incluso con esto, es una limitación de iOS/WebKit fuera del
alcance de lo que el código de la app puede resolver — no queda otra palanca conocida del
lado del sitio.

## [0.35.2] — 2026-08-13

Segunda vuelta sobre el dictado de voz (C9), a partir de probarlo en un iPhone real como PWA
instalada tras v0.35.1: el micrófono seguía quedando activo después de "Usar esto", y "gasté
1500 pesos en el súper" entraba en dólares en vez de en la moneda del household.

### Arreglado — el micrófono del sistema seguía prendido en iOS

`stopRecognition()` prefería `abort()` a `stop()`. Es un patrón documentado del motor de
WebKit en iOS/Safari/PWA: `abort()` corta de golpe sin pasar por el cierre normal del
reconocimiento, y ahí es donde se reportan indicadores de micrófono que quedan prendidos
después de cerrar aunque el JS ya no tenga ninguna referencia viva. Se invierte la
preferencia a `stop()`, que sí deja terminar el reconocimiento en curso — los handlers ya se
ponen en `null` antes de llamarlo, así que el resultado final que dispare no vuelve a tocar
el estado. Nota honesta: esto es la mitigación documentada, no una garantía — es una
limitación conocida y sin fix completo del lado del sitio en el motor de WebKit para esta
API (ver hilos de Apple Developer Forums y el issue #96 de `WebAudio/web-speech-api`), así
que puede seguir habiendo casos puntuales donde el indicador tarda en apagarse.

### Arreglado — "pesos" a secas ya no cae en dólares

`parseVoiceCapture` seguía sin resolver "pesos" sin calificar (a propósito: puede ser UYU,
ARS, MXN o CLP según quién hable). Sin moneda detectada, el monto entraba en la moneda de la
cuenta actualmente seleccionada en la captura (`resolveAmountCurrency`) — que por default es
la del último movimiento cargado, no necesariamente la moneda base del household. Si esa
cuenta resultaba estar en USD, "pesos" terminaba entrando en dólares sin que nada lo avisara.

Ahora `parseVoiceCapture(transcript, localCurrencyCode)` recibe la moneda base del household
(`household.baseCurrency`, ya disponible en `CaptureFlow` pero no conectada) y, si "pesos" se
dice sin calificar Y esa moneda base es alguna de peso latinoamericana (UYU/ARS/MXN/CLP), la
resuelve directo a esa — no es adivinar entre países, es la moneda de la propia persona que
dicta. Una moneda calificada explícita (p. ej. "dólares") nunca se pisa con este fallback, y
si el household usa una moneda no-peso, "pesos" a secas sigue sin resolver nada, tal como
antes.

## [0.35.1] — 2026-08-13

Fix del sheet de dictado por voz (C9) en mobile: abría con scroll innecesario, recortaba el
botón del micrófono, y cerrar/reabrir dejaba el reconocimiento sin arrancar o el micrófono
prendido de fondo. `cd35d94` (v0.34.1) había introducido las tres cosas de una: un segundo
stream de `getUserMedia` para animar el anillo con la amplitud real, y un remontaje por `key`
en `CaptureFlow` para resetear el estado en cada apertura.

### Arreglado — un solo consumidor del micrófono, un solo apagado

Se borra `use-mic-level.ts` (y su test): el anillo de amplitud abría un segundo
`getUserMedia` en paralelo al `SpeechRecognition`. En iOS/PWA instalada, abrir ese segundo
stream justo cuando arranca el reconocimiento frecuentemente lo mata (`audio-capture` /
`onend` inmediato) — el permiso ya concedido resuelve instantáneo la segunda vez y le pelea
la captura de audio al reconocimiento, que la primera vez no competía porque el prompt de
permiso lo demoraba. Era también la causa de que el indicador de mic del navegador quedara
prendido tras cerrar el sheet o cambiar de pantalla sin guardar. El anillo vuelve al pulso
sintético de dos ondas que ya estaba programado.

`stopRecognition()` pasa a ser la única puerta de apagado, invocada desde los cinco caminos
de salida (cerrar, desmontar, aplicar, toggle manual, pantalla oculta) — antes convivían un
`abort()` sin `try/catch` (podía tirar y cortar `onApply`/`onClose` a mitad de camino), un
`onend` que apagaba `listening` sin soltar `recognitionRef` (recognizer filtrado en WebKit
cuando `startListening()` lo pisaba sin abortarlo), y un `catch` de `start()` que no limpiaba
el ref. Se suma un listener de `visibilitychange`/`pagehide` como red de seguridad: cambiar
de pantalla o mandar la app a segundo plano con el sheet escuchando ahora apaga el
micrófono aunque `onClose` nunca se dispare.

Se saca el `key={sheet === "voice" ? ... }` de `CaptureFlow.tsx` — el reset de estado pasa a
un efecto explícito sobre `open` dentro del propio sheet, en vez de forzar un desmontar/
remontar completo. Recupera de paso la animación de entrada/salida de `Overlay`, que el
remontaje rompía (la fase `entering`/`leaving` nunca corría porque el componente viejo
desaparecía y el nuevo montaba directo en `"open"`).

### Arreglado — layout del sheet

`height={360}` fijo → `height="auto"` (el default de `Sheet`): con transcripción, el
contenido pedía 272–318px contra ~234px útiles dentro del alto fijo (que además cobraba
`env(safe-area-inset-bottom)` desde adentro), así que scrolleaba siempre. El wrapper del
botón de mic pasa de 72×72 a 120×120 con los anillos en `inset: 24` en vez de `inset: 0`: el
halo escalado (hasta 1.6×) sangraba ~22px fuera de una caja sin margen, lo que a la vez
recortaba el arco superior (primer hijo del `overflowY: auto`, bajo un panel con
`overflow: hidden`) y sumaba altura scrolleable de más incluso sin transcripción.

## [0.35.0] — 2026-08-13

Rediseño de `/more/admin/users` — pasa de dos secciones de cards apiladas (con cada pendiente
duplicado) a una sola lista con búsqueda/filtro/orden y un detalle master-detail por `?user=`,
para que la pantalla escale más allá de un puñado de usuarios.

### Nuevo — lista con búsqueda, filtros, orden y master-detail

Tabla real en desktop (grilla compartida header/filas, patrón `PositionsTable`) y cards de dos
líneas en mobile, con virtualización (`@tanstack/react-virtual`) a partir de 50 filas —
`filter-users.ts` es la lógica pura de filtrado/búsqueda/orden, testeada aparte de la UI.
Filtros en URL (`q`/`status`/`country`/`sort`), no `useState`: el flujo real es filtrar → abrir
un usuario → decidir → `router.back()` → seguir, y con la URL el back vuelve a la lista
filtrada. Búsqueda con `scoreMatch`/`normalize` de `lib/search/rank.ts` (acento-insensible),
debounce de 300ms para la URL vía `useDeferredValue` + `setTimeout`, nunca controlando el input
desde `searchParams` (eso metería un round-trip por tecla).

Detalle en `AdminUserDetailContent.tsx` con `?user=<id>` — mismo patrón de 7 pasos que
`/accounts` y `/transactions` (`SplitGrid`/`DetailHeaderBridge` duplicados por tercera vez a
propósito, con un TODO que justifica no extraerlos todavía). Reutiliza el cache de
`admin_list_access_requests()` vía `select` en `useAccessRequest()` — no hay RPC de detalle
individual, así que el detalle nunca dispara un fetch propio.

Banner de pendientes (`Banner status="warning"`) reemplaza la sección "Solicitudes pendientes"
duplicada: al tocarlo aplica `status=pending` sobre la misma lista, en vez de mostrar cada
pendiente dos veces.

### Nuevo — `formatRelativeDay` en `i18n/formatting.ts`

"hoy"/"ayer"/"hace N días" vía `Intl.RelativeTimeFormat`, diff sobre días calendario LOCALES
(no milisegundos) — mismo criterio de huso que `todayIso()`. Usado en la columna/campo de
última actividad.

### Arreglado

- El país se traduce con `COUNTRY_MESSAGE_KEY` en vez de mostrarse crudo (`UY`), como ya hacía
  el resto de la app.
- `setAccessStatus` ahora invalida el prefijo `["admin"]` completo (`useInvalidateAdmin()`), no
  solo `access-requests`/`metrics` — el badge de pendientes del tab "Más" quedaba desfasado
  hasta 60s después de aprobar o rechazar.
- Mientras el gating (`ownAccess === undefined`) no resolvió, la pantalla muestra un skeleton en
  vez de un `EmptyState` que le decía "no hay usuarios" a alguien que ni sabía si podía mirar.
- Las cuatro acciones de estado (aprobar/rechazar/deshabilitar/habilitar) pasan a optimistas con
  toast + Deshacer — verificado que `admin_set_access_status()` no dispara ningún trigger de
  email/push, así que las cuatro son reversibles de verdad ("reversible, no confirmable").
- `/more/admin/users` se agrega a `OWN_SCROLLER_ROUTES` (`(app)/layout.tsx`) — la lista maneja
  su propio scroller con el despeje del FAB, en vez de heredar el del shell.

---

## [0.34.1] — 2026-08-13

Corrección de la captura por voz (C9) en `/add`: exigía un segundo toque para arrancar a
escuchar y el reconocimiento podía quedar vivo si el sheet se cerraba por una vía que no
fuera "Usar esto".

### Arreglado — dictado de voz: auto-arranque y apagado garantizado del micrófono

`VoiceCaptureSheet` tenía dos problemas de ciclo de vida. Primero, tocar "Voz" solo abría el
sheet — recién un segundo toque sobre el botón circular llamaba a `startListening()`, con
`interimResults: false` (nada de transcripción en vivo) y como único feedback un cambio de
color de fondo, sin animación. Segundo, el único `stop()` vivía en un `useEffect` atado a
`open`: no había cleanup de unmount ni `abort()`, así que una salida que no pasara por ese
efecto — `router.back()` desde el modal, navegación dura, cierre del share target — dejaba el
`SpeechRecognition` corriendo, con el indicador de mic del navegador encendido y sus
`onresult`/`onend` disparando `setState` sobre un componente ya desmontado.

Ahora el sheet arranca a escuchar solo al abrirse (`useEffect` guardado por `startedRef`, sin
duplicarse en re-renders) y el botón es un toggle real (`aria-pressed`) que también permite
parar a mano — antes quedaba `disabled` mientras escuchaba. `interimResults: true` muestra la
transcripción mientras se habla; el parseo (`parseVoiceCapture`/`matchVoiceCategory`/
`matchVoiceTags`, sin cambios) sigue corriendo solo sobre el resultado `isFinal`.

Se centralizó el apagado en un único `stopRecognition()` (desregistra handlers, llama
`abort()`/`stop()`, limpia el ref) invocado desde los cuatro caminos de salida: el efecto de
`!open`, el cleanup de unmount (antes inexistente), `onApply` (antes detenía implícitamente,
si acaso), y el toggle de parar. Un `aliveRef` descarta cualquier `setState` que llegue tarde
sobre una instancia ya cerrada.

Nuevo hook `src/features/capture/use-mic-level.ts` (`useMicLevel`): segundo stream de audio en
paralelo al reconocimiento —`getUserMedia` + `AnalyserNode`, nunca condiciona si el dictado
funciona— que anima un anillo alrededor del botón con la amplitud real de la voz. Si el
permiso falla o no hay soporte, cae a un pulso sintético en loop; `intensity: "minimal"` no
monta ninguno de los dos. Teardown único (`cancelAnimationFrame` → `analyser.disconnect()` →
`stream.getTracks().forEach(t => t.stop())` → `audioContext.close()`) en el mismo efecto que
lo abre, para no dejar el indicador de mic encendido. `rmsFromTimeDomain()` queda exportada y
testeada aparte, sin necesitar `AudioContext` en el test.

Clave i18n nueva: `capture.voice_sheet.stopListening`, en los tres idiomas.

---

## [0.34.0] — 2026-08-12

Fase B del rediseño de portfolio (Fase A: layout ancho + tabla de posiciones, v0.32.0):
highlights del día/total + tab "Activity". "News and events" de Google Finance quedó
descartado a pedido del usuario — no aporta nada al caso de uso acá.

### Nuevo — highlights "Hoy"/"Total" arriba de la tabla, solo desktop

Dos `StatTile size="compact"` (nunca tiles de 30px — D20/D26 de `docs/auditoria-visual.md`
castigaron esa combinación en la versión vieja de I2) con el monto y el % agregados sobre
TODAS las posiciones en moneda base. "Hoy" reusa el mismo cálculo de `previousCloseFor()` que
ya alimenta la columna Change de `PositionsTable` (Fase A, v0.32.3), sumado por posición
antes de convertir a base — nunca se suman montos de monedas distintas sin convertir primero
(CLAUDE.md). "Total" es `totalValue - totalCostBasisBase`, con el mismo criterio de exclusión
needs_fx/sin-precio que ya usa el Donut de arriba: una posición que no entra en el total
tampoco entra acá.

### Nuevo — `ActivityList.tsx`, tab "Activity"

Todas las operaciones del portfolio (de todos los instrumentos, no filtradas a uno) en orden
cronológico, con Editar/Borrar inline por fila — decisión tomada con el usuario: vista
alternativa a nivel portfolio, **no reemplaza** el historial por instrumento que ya vive en
`InstrumentDetailContent`/`PositionsTable`. Borrar pasa por el mismo `Sheet` de confirmación
que `PositionsTable` (v0.32.3), con copy genérico ("esta operación", no "esta compra" —
Activity mezcla compras, ventas y el resto de los `kind`).

`SegmentedControl` de 2 opciones ("Investments"/"Activity", dentro del límite de 2-4 del
contrato) arriba de la tabla, en `OverviewContent.tsx` — solo en la rama desktop.

---

## [0.33.2] — 2026-08-12

Ajuste de proporciones en `PositionsTable` contra feedback directo: con números grandes
(varios millones de pesos en TSLA), la columna Valor quedaba apretada.

### Arreglado — más ancho a Valor, quitándoselo a Posiciones

`GRID_COLUMNS` reparte el ancho distinto: Posiciones baja de `1.6fr` a `1fr` (un símbolo
nunca pasa de 5-6 caracteres, no necesitaba la porción más grande de la grilla) y Valor sube
de `1fr` a `1.6fr`. El link "+ Agregar otra compra de {symbol}" pierde el `{symbol}` — pasa a
"+ Agregar compra", ya se entiende de qué instrumento por la fila expandida en la que vive.

---

## [0.33.1] — 2026-08-12

Tres ajustes sobre `PositionsTable` (Fase A) contra feedback directo del usuario probando la
pantalla.

### Arreglado — desalineación entre la fila del instrumento y sus lotes

Causa: la fila de cada lote agregaba una OCTAVA columna de grilla propia
(`${GRID_COLUMNS} 72px`) para los íconos de acción, y encima vivía indentada dentro de un
`marginLeft: 20` — mismas proporciones `fr` que la fila del instrumento pero calculadas sobre
un ancho total distinto en cada una, así que las columnas de datos (precio, cantidad, change,
ganancia, valor) no coincidían verticalmente entre el instrumento y sus compras. Fix: una sola
`GRID_COLUMNS` compartida (última columna fija en 104px, no `fr`) para las dos filas, sin
indentado — la distinción visual de "esto es un lote" queda en el fondo `--surface-1`
compartido y el tipo secundario, no en un corrimiento horizontal.

### Nuevo — fecha editable al cargar o editar una operación

`trades/new` no pedía fecha en ningún momento: `executedAt` salía hardcodeado a
`new Date().toISOString()`, así que una compra de hace días quedaba fechada "hoy" sin forma de
corregirlo ahí mismo. `trades/[tradeId]/edit` tampoco la exponía — reenviaba
`trade.executedAt` sin cambios. Las dos pantallas suman un `Input type="date"`, arrancando en
hoy (alta) o en la fecha ya cargada (edición), mediodía UTC al construir el timestamp — nunca
medianoche (CLAUDE.md § huso horario: medianoche UTC cae en el día anterior en cualquier huso
negativo).

### Nuevo — confirmación antes de borrar un lote

El tacho de cada lote en `PositionsTable` borraba directo, con el mismo criterio de
"reversible, no confirmable" (toast con deshacer) que usa el resto de la app — pero acá es un
tap directo sin ningún paso intermedio de por medio (a diferencia del historial por swipe, que
ya trae su propia confirmación en el gesto), así que un toque de más lo borraba sin querer.
Ahora abre un `Sheet` de confirmación primero (mismo patrón que "Eliminar posición" en
`InstrumentDetailContent`); el toast de deshacer sigue apareciendo después de confirmar.

---

## [0.33.0] — 2026-08-12

Recurrentes en una moneda distinta a la de la cuenta que los paga — el caso pedido: alquiler
pactado en pesos, pagado desde una cuenta en dólares, con el cambio calculado el día del
pago. `recurring_rules.currency_code` ya significaba "la moneda del monto pactado"; hasta
acá el formulario la forzaba a igualar la de la cuenta. Se generaliza la maquinaria que ya
existía para la cuenta de respaldo (`resolveChargeAccount`, `ChargeFallbackPreviewSheet`) en
vez de escribir un camino nuevo.

### Nuevo — moneda elegible al crear/editar un recurrente

`recurring/new/page.tsx` y `recurring/[id]/edit/page.tsx` suman el chip de moneda del monto
(mismo `CurrencyPickerSheet` de `/add`, mismo gate de progresividad — solo aparece si el
household usa más de una moneda). Debajo del monto, una línea informativa muestra a cuánto
equivale en la moneda de la cuenta con la cotización sugerida del día — no editable ahí, la
tasa real se congela recién al materializar.

### Nuevo — confirmación de tasa y monto al cargar un recurrente cross-currency

`ChargeFallbackPreviewSheet.tsx` se renombra `ChargeRecurringPreviewSheet.tsx` y se
generaliza: antes solo aparecía cuando el pago caía en la cuenta de respaldo, ahora aparece
siempre que la moneda de la regla difiera de la de la cuenta destino (principal o respaldo,
`chargeTargetAccount()`/`needsChargePreview()` en `src/lib/recurring/materialize.ts`). Suma
un tercer campo editable: el monto de origen (antes fijo), para servicios de consumo
variable (UTE, OSE) donde la boleta no coincide con lo esperado. Los tres valores —origen,
tasa, debitado— quedan enlazados: editar cualquiera de los dos primeros recalcula el
debitado; editar el debitado infiere la tasa real, nunca al revés. Si el monto de origen
confirmado difiere del esperado, la regla se actualiza sola (con un toast que lo dice) — el
historial de montos (G2) ya venía registrando esa serie.

### Nuevo — `convertRuleAmountToAccount()` en `src/lib/recurring/materialize.ts`

Primera conversión de un recurrente (regla → cuenta), espejo de la rama de captura de
`saveDraftAsTransaction()` — "SON DOS CONVERSIONES, NO UNA". Sin cotización disponible,
nunca reinterpreta el número pactado: el monto queda en 0 y la terna `original_*` se guarda
con `originalRate: null` (dispara `needs_capture_fx`), igual que el criterio A3 de `/add`.
`resolveChargeAccount()`, `materializeOne()` y `materializeDueRecurring()` pasan a usarla;
antes, el camino automático (sin cuenta de respaldo) ni siquiera intentaba esta conversión —
`materializeOne()` caía silenciosamente a `rule.currencyCode` cuando no había `charge`.

### Migraciones — `recurring_rule_currency` + `recurring_rule_currency_defer_no_capture_rate`

Reescriben `materialize_recurring_transactions()` (motor SQL/cron) con la misma primera
conversión. Divergencia deliberada del cliente: `amount = 0` es un placeholder válido en
Dexie (sin CHECK que lo rechace) pero viola `amount_sign` en Postgres para gasto/ingreso —
sin manejo por ocurrencia, un solo `INSERT` inválido abortaría la función entera para TODAS
las reglas de la corrida. Sin usuario presente para notar y corregir un $0 en el libro, la
corrida automática DIFIERE la ocurrencia entera cuando falta la cotización de la primera
conversión (no inserta, no avanza `last_materialized_on`) y reintenta en la próxima corrida.
"Cargar ahora" (cliente, manual) sigue pudiendo resolverla antes, con un usuario mirando la
pantalla. Suma dos helpers, `currency_decimals()`/`convert_minor()`, que de paso corrigen la
segunda conversión (cuenta → base): el `round(amount * rate)` que ya existía asumía la misma
cantidad de decimales en las dos monedas — silenciosamente mal para cualquier par con
JPY/CLP (0 decimales) o cripto (8).

`supabase/tests/database/33_recurring_rule_currency.sql` — cobertura nueva: con cotización
(convierte encadenando las dos conversiones) y sin ella (difiere, no inserta, no avanza el
cursor).

### Notas

- `docs/design/bloque-fg-presupuestos.html` (G3) no tiene selector de moneda ni pantalla de
  confirmación de tasa — es superficie nueva sin verdad de píxel, construida espejando
  `AmountStep` de `/add` y el sheet que ya existía. Pendiente de sumar al archivo de diseño
  si el bloque F+G se rediseña.
- Se detectó (no se tocó, fuera de alcance) una aserción vieja en
  `supabase/tests/database/25_recurring_materialize.sql` que ya fallaba antes de esta rama:
  el `INSERT` manual de su test de duplicados no incluye `recurring_occurrence_date`
  (columna sumada en `20260807160000_recurring_occurrence_date.sql`), así que choca con
  `transactions_recurring_occurrence_date_scope` antes de llegar a probar el índice único
  que el test dice cubrir.

---

## [0.32.2] — 2026-08-12

El campo "Comercio" de `DetailsSheet` (C3, `/add` y la edición de un movimiento) nunca
tuvo autocompletado ni se guardaba: `payeesRepo.findByName()` existía "para autocompletado"
y no lo llamaba nadie, y `save-transaction.ts`/`update-transaction.ts` escribían
`payeeId: null` fijo. El CHANGELOG del bloque C ya anunciaba "comercio autocompletado desde
`payees`" — quedó sin cablear. Reportado por el usuario: "no aparecen las opciones que se
hayan precargado de comercio si existieran, y lo que se escriba no queda guardado".

### Arreglado — el comercio tipeado en la captura ahora se resuelve, se crea si hace falta, y se guarda

`resolvePayeeId()` nuevo en `src/features/capture/resolve-payee.ts`: busca el comercio por
nombre o alias (case-insensitive, `payeesRepo.findByName`, ya existía sin consumidor) y, si
no existe, lo crea con `defaultCategoryId` sembrado en la categoría de ESE movimiento — es lo
que hace útil el autocompletado la próxima vez. Nunca bloquea el guardado: un fallo acá deja
`payeeId: null`, el movimiento se guarda igual. `saveDraftAsTransaction`
(`save-transaction.ts`) y `updateTransactionFromDraft` (`update-transaction.ts`) pasan a
llamarlo en vez del `payeeId: null` hardcodeado.

`CaptureDraft` suma `payeeId: string | null` — `null` mientras `payeeName` es texto libre sin
confirmar; se fija al tocar un chip de sugerencia, y escribir a mano siempre lo vuelve a
limpiar. Evita una búsqueda por nombre redundante al guardar y es inmune a que el texto
tipeado coincida por casualidad con otro comercio.

### Arreglado — el campo ahora sugiere comercios existentes

`DetailsSheet.tsx` suma `PayeeField`: con el campo vacío muestra las 5 más usadas
(`useFrequentPayees`/`rankPayeesByUsage`, espejo de `useFrequentTags`/`rankTagsByUsage` — el
uso de un comercio vive directo en `transactions.payeeId`, sin tabla puente); al tipear,
filtra por prefijo sobre nombre y aliases. Elegir un comercio con `defaultCategoryId`
precarga la categoría, pero solo si el usuario todavía no eligió una a mano — la misma regla
que ya rige la auto-categorización por reglas. `CaptureFlow.tsx` y `EditTransactionFlow.tsx`
pasan `payees`/`frequentPayees` al sheet.

### Arreglado — editar un movimiento con comercio ya no lo mostraba vacío

`EditTransactionFlow.tsx` no seteaba `payeeName`/`payeeId` al prefiltrar el draft desde el
movimiento existente (solo tenía `transaction.payeeId`, no el nombre) — el campo se abría
vacío y lo que se escribiera se perdía igual, porque el `patch` de `update-transaction.ts`
tampoco incluía `payeeId`. Las dos puntas se corrigen juntas.

### Notas

- `payeesRepo.get()` no existe — los tests nuevos resuelven por `payeesRepo.list().find()`.
  No se agregó: nadie más lo necesita todavía y el repo ya tiene el método que hace falta
  (`findByName`) para el caso real.
- Los demás creadores de transacciones que escriben `payeeId: null` fijo
  (`pay-card.ts`, `create-imported-transactions.ts`, `materialize.ts`,
  `reconcile/page.tsx`, `create-settlement-transaction.ts`) quedan sin tocar — correcto ahí,
  ninguno tiene un comercio que capturar.

## [0.32.1] — 2026-08-12

Ajustes de formato en `PositionsTable` (Fase A, v0.32.0) contra capturas reales de Google
Finance que mostró el usuario: el monto y el porcentaje de Change/Total Gain-Loss estaban en
el orden inverso, y la fila expandida no se distinguía visualmente de sus lotes.

### Arreglado — orden monto/porcentaje y agrupación visual del bloque expandido

`DeltaCell` nuevo (local a `PositionsTable.tsx`, no un componente de design-system — es un
patrón de presentación de esta tabla, no reusado en otro lado): monto arriba con color por
polaridad, porcentaje abajo entre paréntesis — mismo orden que Google Finance. **Color, no
copiado**: positivo en `--money-positive` (aqua), negativo en texto neutro — nunca rojo fuera
del home (CLAUDE.md), a propósito distinto de la captura de referencia. Un solo lugar para
las 4 celdas que repetían este patrón (Change y Total Gain/Loss, en la fila del instrumento y
en cada lote) — antes eran 4 bloques JSX casi idénticos.

Fila expandida: fondo `--surface-1` compartido entre el instrumento y sus lotes mientras está
abierta, para que se lean como un solo bloque en vez de filas sueltas — mismo criterio visual
que Google Finance, con el token de superficie de Perze en vez de un gris ad hoc.

---

## [0.32.0] — 2026-08-12

Rediseño del overview de portfolio en escritorio, a partir de capturas reales de Google
Finance que trajo el usuario — el panel angosto de detalle (donde vivían los lotes de las
Fases 1/2, v0.31.3/0.31.4) resultó denso y redundante. Fase A de 3: layout ancho + tabla de
posiciones con lotes inline. Fase B (highlights + tab Activity) y Fase C (gráfico de
tendencia con selector de rango) quedan para las próximas versiones.

### Nuevo — página ancha en desktop, sin el panel lateral de 504px

`src/app/(app)/investments/[portfolioId]/page.tsx` sacó enterito el `SplitGrid`/
`DetailPanelTransition`/`DetailHeaderBridge` que compartía con `accounts`/`transactions`
— un panel de 504px no tiene lugar para una tabla de 6 columnas. Mobile no se tocó: sigue
navegando `?position=` a `InstrumentDetailContent` en un `Modal contained`, con todo el
motor de lotes de la Fase 1/2 intacto. En desktop, `?position=` cambia de significado: en
vez de abrir un panel al lado, le dice a la tabla nueva qué fila arrancar expandida (deep
link desde el home, por ejemplo).

### Nuevo — `PositionsTable`: cada fila se expande in place mostrando sus lotes

`src/app/(app)/investments/[portfolioId]/PositionsTable.tsx` — columnas símbolo, precio,
cantidad, **Change** (variación del día, cálculo nuevo — ver abajo), **Total Gain/Loss**
(monto y % desde la compra, ya existía como `unrealizedPnl`/`changePct`), valor. Tocar la
fila la expande mostrando cada lote abierto (fecha de compra, precio, cantidad, Change,
ganancia de ESE lote, valor) con lápiz (→ `trades/[tradeId]/edit`, sin cambios) y tacho
(→ soft-delete + undo, sin cambios) por fila, y "+ Agregar otra compra de {symbol}" al pie.
Reusa `computeLots`/`computePositions`/`useTradeLotAllocations` de las Fases 1/2 tal cual —
esto es presentación, no toca el motor.

Atajo nuevo: cada lote suma un ícono de venta que navega a
`trades/new?instrumentId=X&kind=sell&lotId=Y`, saltándose el picker "¿De qué compra?" de la
Fase 2 porque ya se sabe cuál — `trades/new/page.tsx` ahora lee `kind`/`lotId` del search
param además de `instrumentId`.

### Nuevo — columna "Change" del día

`price-snapshots-repo.ts` suma `previousCloseFor()` (cierre de ayer, con carry-forward vía
`nearestPriceOnOrBefore` — reusado de `investments-trend-math.ts`, no reimplementado) y
`earliestFor()` (primer `as_of` por instrumento, preparado para la Fase C). Es una pregunta
distinta de "Total Gain/Loss": Change es precio de hoy contra el cierre de ayer; Total
Gain/Loss es la ganancia desde que se compró. Antes Perze solo tenía la segunda.

---

## [0.31.4] — 2026-08-12

Fase 2 de la revisión de inversiones (Fase 0 fue el fix de costo base v0.31.2, Fase 1 el
motor FIFO y la evolución por compra v0.31.3): elegir qué lote se vende.

### Nuevo — migración `trade_lot_allocations`

Tabla nueva, hija de `trades` (Patrón B, sin `household_id` propio, RLS por `EXISTS` sobre
`trades` → `portfolios`, `USING`+`WITH CHECK` en el `UPDATE`, DELETE no expuesto — mismo
criterio que `transaction_splits`/`transaction_shares`). `sell_trade_id`, `buy_trade_id`,
`quantity numeric(38,12) CHECK (quantity > 0)`. **Una venta sin filas acá cae a FIFO** —
todas las ventas cargadas antes de esta migración siguen funcionando sin migrar datos, y FIFO
queda como default permanente, no transitorio. Aplicada con `supabase db push --linked` y
tipos regenerados con `pnpm db:types`.

### Nuevo — `computeLots()` acepta asignaciones explícitas

`ExplicitAllocations` (`Map<sellTradeId, LotAllocation[]>`) se consume primero, en el orden
que el usuario eligió; lo que no cubra cae a FIFO sobre lo que quede abierto. La suma de
allocations de una venta se recorta a la cantidad vendida — un exceso cargado nunca vende de
más (`Math.min(alloc.quantity, lot.remainingQuantity, toConsume)`).

**`computePositions()` también pasa a aceptar `explicitAllocations`** — el total de costo
base remanente de una posición SÍ depende de qué lote se consumió (dos lotes a precios
distintos dejan costos distintos aunque la cantidad vendida sea la misma), así que sin esto
el agregado (P&L, precio promedio, `changePct`) podía divergir de lo que mostraba el detalle
de instrumento apenas alguien elegía un lote no-FIFO. Hook nuevo `useTradeLotAllocations()`
en `use-investments.ts`, cableado en los dos lugares que de verdad usan `costBasis`
(`OverviewContent`, `InstrumentDetailContent`) y en `trades/new` (para que el picker de lote
y el tope de cantidad a vender reflejen lo ya asignado, no FIFO puro). Los otros cinco call
sites de `computePositions` (`allocation`, `performance`, `future-income`, `instruments`,
`investments-trend`, `net-worth-value`) solo usan `quantity` — invariante a qué lote se
consumió — así que no necesitan la allocation explícita.

### Nuevo — `SelectableRow` (`docs/contrato-componentes.md` § SelectableRow)

Estaba especificado desde la reconciliación del contrato pero sin una sola implementación en
el repo (0 hits). `role="radio"`/`"checkbox"` según `multiple`, `aria-checked` obligatorio,
Espacio/Enter alternan, selección por superficie (`--selection-surface`/`--selection-ring`).
Primer caller real: el picker "¿De qué compra?" de `trades/new` al vender — un
`radiogroup` con "Automático" (FIFO, pre-seleccionado por default) más cada lote abierto con
fecha, cantidad remanente y precio. Elegir un lote específico persiste una fila en
`trade_lot_allocations` después de crear el trade — best-effort a propósito (si falla, la
venta ya se guardó bien y cae a FIFO igual, no vale la pena descartar el trade por esto, a
diferencia de la settlement que sí se revierte si falla).

---

## [0.31.3] — 2026-08-12

Fase 1 de la revisión de inversiones (Fase 0 fue el fix de costo base, v0.31.2): motor de
lotes FIFO, evolución por compra individual en el detalle de instrumento, y buscador de
instrumento al cargar una operación.

### Nuevo — motor de lotes FIFO (`src/lib/analytics/lots.ts`)

Cada compra (`buy`/`transfer_in`) abre un lote propio con su cantidad, precio y costo; cada
venta (`sell`/`transfer_out`) consume los lotes abiertos más antiguos primero — FIFO, la
decisión de producto tomada, no promedio ponderado. `computeLots()` devuelve los lotes por
instrumento y, por cada venta, qué lote(s) consumió.

`computePositions()` (`positions.ts`) se reescribe para derivarse de `computeLots()` sumando
lotes abiertos, en vez de reimplementar su propio prorrateo — una sola fuente de verdad. Esto
**cambia el costo base de promedio ponderado a FIFO**: con más de un lote a precios distintos,
vender ahora se lleva el costo de la compra más vieja entera, no una porción de todas. Es un
cambio de número intencional (ver el comentario largo en `lots.ts`), no una regresión — con un
solo lote por instrumento (el caso más común) da exactamente el mismo resultado que antes.

Los 8 call sites de `computePositions` ahora también pasan `price` (antes solo pasaban
`quantity`/`netAmount`) — lo necesita `computeLots` para el `unitPrice` de cada lote.

### Nuevo — evolución por compra individual en el detalle de instrumento

Cada fila de compra del historial suma una segunda línea con su evolución (flecha, % y monto)
desde el precio de compra hasta el precio actual — sin necesitar histórico de
`price_snapshots` (que solo existe desde que arrancó el cron diario, sin backfill). Tocar la
fila la expande con cantidad remanente / original y valor de hoy. Chip "Expandir todas" /
"Colapsar todas" arriba del historial. Las filas de venta muestran de qué compra salieron
(`allocationsBySellTradeId` de `computeLots`).

Componente nuevo `DeltaPct` (`src/design-system/finance/DeltaPct.tsx`) — variación porcentual
con flecha, siguiendo la polaridad del proyecto (ganancia en `--money-positive`, pérdida en
texto neutro, nunca rojo fuera del home). Reemplaza el `↑ X%` sin color que estaba escrito a
mano en `OverviewContent.tsx`.

### Mejorado — el selector de instrumento de "Registrar operación" ahora se puede buscar

`trades/new` mostraba una lista plana de todos los instrumentos del household sin filtro — el
wireframe I3 pide "buscable". Filtro por símbolo o nombre, visible desde 7 instrumentos en
adelante.

---

## [0.31.2] — 2026-08-12

Fase 0 de la revisión de inversiones (posiciones agregadas → lotes FIFO): un fix aislado del
costo base, previo a tocar nada del cálculo por lote.

### Arreglado — `computePositions` calculaba mal el costo base en cualquier instrumento con una venta

Causa: `computePositions` (`src/lib/analytics/positions.ts`) itera los trades **en el orden
en que llegan** y asume orden cronológico ascendente. `tradesRepo.listForPortfolio` devuelve
`executed_at DESC` (para mostrar lo más reciente primero en el historial) — con ese orden, una
venta se procesa ANTES que su compra: reduce una posición vacía (`current.quantity` es 0, no
hace nada) y la compra que sigue suma su costo completo sin descontar nada.

La cantidad final salía bien por casualidad (la suma es conmutativa, no depende del orden),
pero **el costo base quedaba sin reducir** — precio promedio de compra y P&L% inflados en
cualquier instrumento que tuviera una venta. Los 10 tests existentes de `positions.test.ts`
pasaban todos porque alimentaban los trades en orden ascendente, que no es el orden real de
producción — es exactamente el tipo de test que no atrapa este bug.

Fix: `PositionTradeInput` suma `id` y `executedAt`; `computePositions` ordena
cronológicamente (desempate estable por `id`) antes de iterar, en vez de asumir el orden de
entrada. Los ocho call sites (`OverviewContent`, `InstrumentDetailContent`,
`allocation/page.tsx`, `performance/page.tsx`, `future-income/page.tsx`,
`instruments/page.tsx`, `investments-trend.ts`, `net-worth-value.ts`) pasan `id`/`executedAt`
del trade. Test nuevo: mismo cálculo alimentado en orden ascendente y descendente debe dar el
mismo resultado — es el test que hubiera atrapado esto.

---

## [0.31.1] — 2026-08-12

### Arreglado — el modo edición del home quedaba a un cuarto de ancho

`HomeBlocksLayout.tsx` envolvía a `<HomeLayoutEditor>` en su propio `grid grid-cols-1
xl:grid-cols-2` — pero `HomeLayoutEditor` ya arma esa misma grilla de dos columnas puertas
adentro. Con un solo hijo, la grilla EXTERIOR lo auto-ubicaba en la columna 1 y dejaba la mitad
derecha de la pantalla vacía; la grilla INTERIOR volvía a partir esa mitad izquierda en dos,
así que las dos columnas reales del editor terminaban ocupando un cuarto del ancho cada una en
vez del ancho completo que sí usa la vista sin editar. Fix: sacar el wrapper redundante — el
editor recibe el `marginTop` de los banners por prop (`style`) y arma su propia grilla a ancho
completo, igual que el renderer estático.

---

## [0.31.0] — 2026-08-12

### Nuevo — dashboard reordenable por drag & drop (solo desktop)

Los siete bloques del home (patrimonio neto, inversiones, cuentas, tarjetas de crédito,
egresos/ingresos del período, sugerencia, últimos movimientos) se pueden reordenar, mover entre
las dos columnas y ocultar desde un botón "Personalizar" en el header — solo en desktop
(`SPLIT_BREAKPOINT`, 1280px). El orden se persiste por perfil, no por household
(`profiles.home_layout jsonb`, migración `20260812110000_profile_home_layout.sql`), y se aplica
igual en mobile (`left ++ right`), que es el requisito central del feature.

- **Refactor previo, sin cambio de comportamiento**: `(app)/page.tsx` bajó de 666 a ~65 líneas.
  Los siete bloques salieron a `src/features/home/blocks/*Block.tsx`; todos los hooks/queries que
  antes vivían inline en `HomePage()` se movieron a `useHomeDataState()`
  (`src/features/home/home-data.tsx`), que expone un contexto (`useHomeData()`) para que los
  bloques no necesiten prop-drilling. `HomeBlocksLayout.tsx` reemplaza el JSX estático de la
  grilla de dos columnas.
- **Modelo de layout puro** (`src/features/home/layout/{types,resolve-layout,layout-actions}.ts`):
  `resolveHomeLayout()` tolera doc corrupto/`v` desconocida (cae a default sin reescribir el
  servidor), preserva ids desconocidos de versiones futuras sin renderizarlos, e inserta un
  bloque del catálogo ausente del doc junto a su predecesor default — nunca al final.
  `moveBlock`/`hideBlock`/`showBlock`/`resetLayout` son las acciones puras, con 17 tests.
- **Persistencia**: `profile-home-layout-repo.ts` (mismo patrón que
  `profile-notification-preferences-repo.ts`) + `use-home-layout.ts` (TanStack Query,
  `createOptimisticMutation`, **sin outbox** — excepción declarada: es una preferencia de UI con
  semántica last-write-wins, no una entidad del household con historia de conflicto) + un espejo
  local en Zustand (`home-layout-mirror-store.ts`) para el primer pintado, el skeleton, y que el
  modo demo (sin sesión real, el `update` falla por RLS) siga funcionando en el dispositivo.
- **Modo edición** (`src/features/home/edit/`, único subárbol que importa `@dnd-kit/core`
  + `@dnd-kit/sortable` + `@dnd-kit/utilities`): `dynamic(..., { ssr: false })` en
  `HomeBlocksLayout.tsx` — el chunk (~38 kB gzip) solo se pide cuando `editing && isDesktop`, y
  una regla de ESLint (`no-restricted-imports`) impide que un import descuidado lo filtre a otro
  archivo del home. Bloques no disponibles (módulo apagado, sin datos) se muestran como
  placeholder en vez de desaparecer, para poder ubicarlos antes de que existan. El reordenado por
  teclado usa el `KeyboardSensor` de `@dnd-kit` dentro de una columna; cruzar de columna por
  teclado usa un botón dedicado (mismo límite que ya resolvió así el bento de cuentas en
  desktop), con anuncios de `aria-live` propios.
- Bug encontrado y corregido en el camino: `usePageHeader` registrado en `HomeBlocksLayout` (hijo)
  y en `page.tsx` (padre) en el mismo commit — React dispara `useLayoutEffect` de adentro hacia
  afuera, así que el del padre pisaba el del hijo en cada render y el botón "Personalizar" nunca
  se veía. Se resolvió con la opción `enabled` que el hook ya exponía para este caso exacto
  (`page.tsx` cede mientras `state.status === "ready"`).
- `src/components/home-skeleton.tsx` ahora lee el espejo local y arma su silueta con el orden
  guardado, en vez de una forma fija — sin red, para no demorar el primer frame.
- Tests: 17 (`resolve-layout`/`layout-actions`) + 3 (`use-home-layout`) + 2
  (`persist-migration`, doc corrupto/válido) nuevos en Vitest; `e2e/home-customize.spec.ts`
  (4 tests) cubre entrar al modo edición, ocultar/mostrar, reordenar por teclado + persistencia
  tras recargar, restablecer, y la ausencia del botón en mobile.

---

## [0.30.32] — 2026-08-12

v0.30.29 arregló el `trades_fx_pair` de SPCX, pero el retest sobre la misma posición inicial
siguió devolviendo 400 — mensaje distinto: `22003 numeric field overflow`,
`"A field with precision 24, scale 12 must round to an absolute value less than 10^12."`.

### Arreglado — `fx_rate` de un trade se mandaba escalado × 10^12, no como decimal

`resolution.rate` es un `ScaledRate` (bigint = rate × `RATE_SCALE`, `RATE_SCALE = 10^12`) — el
formato interno con el que se opera en `src/lib/fx/rate.ts`, nunca el que se persiste tal cual.
`trades/new/page.tsx` y `trades/[tradeId]/edit/page.tsx` (mismo Tanda 4 que originó v0.30.29)
lo serializaban con `resolution.rate.toString()`: para un rate de 1 eso manda el string
`"1000000000000"` (13 dígitos) a una columna `numeric(24,12)`, que solo admite 12 dígitos
antes del punto — desborda apenas el rate deja de ser 0, así que pasaba en cualquier trade
con fx resuelta, no solo en el caso `base === quote` de v0.30.29.

El patrón correcto ya vive en `src/lib/offline/sync-config.ts` (`rateToString`, vía
`formatRate()`) para transacciones — convierte el bigint escalado al decimal real
(`"1.000000000000"`) antes de mandarlo a Postgres. Las dos páginas de trades reimplementaban
la serialización a mano con `.toString()` en vez de usar `formatRate()`, que ya existe
exactamente para esto. Fix: `formatRate(resolution.rate)` en los dos lugares.

---

## [0.30.31] — 2026-08-12

v0.30.30 confirmó el fix en `/accounts` pero destapó la misma causa en `/transactions`, con
otra cara: seleccionar un movimiento → navegar afuera (Dashboard/Cuentas, cualquiera) →
volver mostraba el detalle viejo **y** el estado vacío "Elegí un movimiento…" apilados a la
vez, en vez de solo el que correspondía. Recargar la página lo arreglaba siempre — la pista
de que no era un problema de datos, sino de qué queda montado en el DOM.

### Arreglado — `DetailPanelTransition` sin `AnimatePresence`, en las dos pantallas de una

`mode="wait"` (bug de v0.30.28) y `mode="sync"` (fix de v0.30.30) son las dos caras de lo
mismo: los dos dependen de que el nodo que sale complete su animación de salida y se
desmonte para que `AnimatePresence` pueda limpiarlo. Con `wait`, mientras eso no pase, el
nodo nuevo no se muestra (`/accounts`). Con `sync`, el nuevo se muestra igual pero el viejo
queda dando vueltas sin desmontarse nunca (`/transactions`) — mismo síntoma de fondo,
maquillado distinto por el modo. Hipótesis con bastante confianza (no instrumentada del
todo): navegar afuera de la página y volver, dentro de la ventana del router cache de
Next.js (`staleTimes`), no desmonta el árbol de verdad — probablemente lo oculta y lo
reactiva — y ninguno de los dos modos de `AnimatePresence` está pensado para eso.

Fix de fondo, no otro ajuste de modo: se saca `AnimatePresence` del componente entero.
Queda un `motion.div` con `key={transitionKey}` sin envoltorio — el reconciliador de React
reemplaza el nodo viejo por el nuevo de forma inmediata e incondicional en cuanto cambia el
`key`, sin depender de ningún evento de animación. Se pierde el fundido de salida del panel
viejo (quedan la entrada del nuevo con fade+spring, y el respeto de `useMotionIntensity`);
se gana que la columna de detalle no puede quedar en un estado inconsistente pase lo que
pase con el router cache. El `initial={false}` que daba `AnimatePresence` para no animar el
primer render se reimplementa a mano con `useState` (ajuste de estado durante el render, no
un ref: un ref leído/escrito en render rompe bajo el React Compiler de este proyecto).

Afecta a `/accounts` y `/transactions` por igual, que comparten el componente.
`pnpm build` limpio (React Compiler no se queja de nada nuevo).

---

## [0.30.30] — 2026-08-12

Bug reportado en uso real, persistente incluso después de cerrar la PWA del todo (descarta
un Service Worker viejo): en `/accounts` (desktop, master-detail), después de
`?account=A` → `/transactions` → volver → elegir cuenta B, el header del panel actualizaba a
"B" pero el cuerpo del panel se quedaba mostrando el detalle de A indefinidamente.

### Arreglado — `DetailPanelTransition` podía quedar trabada en `mode="wait"`

No se pudo reproducir en vivo (sin sesión autenticada disponible para probar), pero la
lectura del código señala con bastante confianza a `AnimatePresence mode="wait"`
(`src/components/motion/DetailPanelTransition.tsx`) — la ÚNICA pieza cuyo comportamiento
depende de que un evento de "salida completa" dispare antes de montar el panel nuevo. Si ese
evento no dispara (razonable bajo navegación rápida entre selecciones, o al desmontar/montar
la página completa entre medio), `wait` deja el panel viejo colgado para siempre — coincide
exactamente con el síntoma: el header (fuera de esta animación, reactivo directo al search
param) sí actualiza, el cuerpo (adentro) no.

Cambiado a `mode="sync"`: entra y sale a la vez, sin depender de que la salida "termine" para
mostrar el panel nuevo — estructuralmente no puede quedar trabado, sea cual sea la causa
exacta. El costo es el que `wait` existía para evitar (un estirón de layout a mitad de
camino, porque el detalle de dos registros rara vez mide lo mismo de alto), aceptable frente
a mostrar datos de la cuenta equivocada sin límite de tiempo. Afecta también a
`/transactions`, que comparte el mismo componente — sin reporte de este bug ahí, pero
corre el mismo riesgo estructural.

**Pendiente de confirmar**: es un fix por diagnóstico de código, no verificado en vivo —
pedirle al usuario que confirme después del deploy.

---

## [0.30.29] — 2026-08-12

Bug de la cola: cargar la posición inicial de SPCX (Space Exploration Technologies, USD)
fallaba con 400 al guardar el trade. Consola del usuario: `POST .../trades ... 400`, además
de un 403 en `/accounts` que resultó ser ruido del bug de v0.30.28 ya resuelto (outbox
reintentando la edición vieja de Itau).

### Arreglado — cualquier trade en la moneda base del household violaba `trades_fx_pair`

Causa: `trades/new/page.tsx` y `trades/[tradeId]/edit/page.tsx` (Tanda 4/inversiones,
v0.30.20) resolvían el caso "misma moneda que la base" a mano —
`if (currency === household.baseCurrency) { amountBase = netAmount; fxSource = "identity" }`
— dejando `fxRate` en `null` mientras `amountBase` sí quedaba puesto. Viola
`CONSTRAINT trades_fx_pair CHECK ((fx_rate IS NULL) = (amount_base IS NULL))`: el insert
vuelve 400 en **cualquier** trade (no solo `transfer_in`) cuyo instrumento cotiza en la misma
moneda que la base del household — SPCX en USD con household en USD, el caso más simple
posible, lo disparaba siempre.

El patrón correcto ya existe en el código (`resolveFxForAccountCurrency`,
`src/features/capture/save-transaction.ts:38-50`, y `resolveFxRate` misma — `base === quote`
devuelve `rate = 1` **real**, no inventado: es un hecho, no un dato faltante disfrazado).
Los dos archivos de trades reimplementaban ese caso a mano en vez de llamar a
`fxRepo.resolve()` siempre — mismo antipatrón que `cash-flow.ts` ya existe para evitar en
otro dominio. Fix: sacar el atajo manual, llamar a `fxRepo.resolve()` incondicionalmente en
los dos archivos — la función ya maneja `identity` (rate=1 real) internamente.

---

## [0.30.28] — 2026-08-12

Bug grave reportado en uso real: editar el saldo inicial de una cuenta parecía "no
efectivizarse" — el cambio se veía un instante y volvía al valor anterior. Diagnóstico
contra la base (`supabase db query --linked`, solo lectura) de la cuenta reportada: seguía
en `client_rev: 1` (nunca sincronizó ninguna edición desde que se creó) y su
`created_by`/`owner_id` era el de **otro miembro del household** (`paulasanchez.arg@…`), no
el del usuario que la estaba editando (`mjtorto@…`, owner del household).

### Arreglado — editar una fila creada por otro miembro del household fallaba en silencio

Causa raíz, no acotada a `accounts`: el brazo `op === "update"` de `syncOne`
(`sync-worker.ts`) usaba `.upsert(row)` — `INSERT ... ON CONFLICT DO UPDATE`, que para
Postgres RLS sigue siendo estructuralmente un INSERT. Postgres evalúa el `WITH CHECK` de la
policy de INSERT contra la fila propuesta, no solo el de UPDATE — y la policy de INSERT de
`accounts` (y de todas las entidades raíz con `created_by`: `categories`, `transactions`,
`budgets`, `goals`, `recurring_rules`, `debts`, `portfolios`, `settlements`, `rules`,
`account_groups`) exige `created_by = auth.uid()`, correcto para bloquear que alguien
falsifique el autor en un alta real. Con upsert, esa misma condición se cuela en **cada
edición**: cualquier miembro de un household compartido que edite una fila creada por OTRO
miembro queda bloqueado con 403, aunque `can_write()` lo autorice de sobra y sea la policy
de UPDATE (sin ese requisito) la que de verdad debería aplicar.

El 403 no tenía ningún efecto visible: `enqueueAccountUpdate` sí escribe local (por eso el
número cambiaba un instante en pantalla), pero el outbox reintentaba para siempre en
background sin toast ni error — y el próximo `pull` incremental traía de vuelta el valor
real del servidor, que nunca cambió, pisando el optimista local. Mismo patrón,
probablemente, detrás de al menos parte del 403 en `/rest/v1/accounts` que aparece en la
consola al reportar el bug de SPCX (agregado a la cola por separado).

Fix: `.update(row).eq("id", entry.entityId).select("id")` — UPDATE puro, evalúa solo la
policy de UPDATE. Si no matchea ninguna fila (el caso borde real que el upsert original
quería cubrir: la fila se perdió en el servidor), recién ahí se cae a un `insert()` — donde
sí corresponde que la policy de INSERT se aplique. Dos tests nuevos en
`sync-worker.test.ts` (update nunca usa upsert; fila ausente cae a insert) más los dos
existentes que verificaban upsert, actualizados.

**Household afectado**: la edición del saldo inicial de esta sesión no se perdió — sigue en
el outbox local del dispositivo (reintentando o en `dead` por `DEAD_LETTER_THRESHOLD`, ver
`outbox.ts`). Con este fix debería sincronizar sola en el próximo drenaje; si quedó
`dead`, re-escribir el valor una vez más en Editar cuenta genera una entrada nueva y
evita depender del reintento manual desde Más → diagnóstico de sincronización.

---

## [0.30.27] — 2026-08-12

Bug reportado al probar v0.30.26: el placeholder del saldo inicial en edición mostraba
`"USD US$ 12,1 K"` (símbolo duplicado, monto abreviado a "K") y además era solo una vista
previa — tocar cualquier tecla la borraba entera en vez de editar sobre el número real.
El usuario lo dijo explícito: "así debería aparecer, y sobre ese número editarlo".

### Arreglado — el campo arranca con el valor real, editable en el lugar

Cambio de fondo, no solo de formato: `openingExpr`/`creditLimitExpr` dejan de arrancar
vacíos con un texto de reemplazo aparte (`formatAmountCompact`, con su propio símbolo y
redondeo a "K"/"M") y pasan a sembrarse con el valor existente **como el string crudo que
el `<Keypad>` habría producido si el usuario lo hubiera tipeado** — nueva función pura
`moneyToKeypadExpr` (inverso de `evaluateKeypadExpression`: sin separador de miles, sin
parte decimal si es cero). Backspace y dígitos editan ese número real desde el primer toque,
en vez de reemplazar una vista previa que no era el valor que se iba a guardar.

Simplificación derivada: como el expr ya no arranca vacío en edición, `handleSave` deja de
necesitar el caso especial "vacío = no tocado, conservar `existing.openingBalance`" — vacío
ahora significa lo mismo que al crear la cuenta (limpiaste el campo, el monto es 0),
consistente en los dos flujos. Y el estado `leftGroupCreditLimit` (agregado en el fix
anterior para no perder el límite del grupo al abandonar la tarjeta multi-moneda) se
elimina entero: alcanza con sembrar `creditLimitExpr` directo con el límite del grupo en el
mismo `onClick` de "Ninguna", sin threading extra hasta `handleSave`.

---

## [0.30.26] — 2026-08-12

Pregunta del usuario en uso real: creó una cuenta con un saldo inicial equivocado y no
encontraba forma de corregirlo sin generar un ajuste de conciliación — quería corregir el
punto de partida en sí, no dejar un movimiento extra.

### Arreglado — saldo inicial editable después de crear la cuenta

`AccountFormFlow.tsx` mostraba el keypad de saldo inicial solo con `!existing` (paso de
creación); en edición no había forma de tocarlo. Como el trigger `accounts_recompute_balance`
(v0.30.18) ya recalcula `current_balance` a partir de `opening_balance` + suma de
transacciones, el backend soportaba esto desde esa migración — solo faltaba exponerlo:

- El bloque de saldo inicial ahora se muestra también en edición, con el valor actual como
  placeholder (mismo patrón que `creditLimit`) y una `t-caption` aclarando que no es una
  conciliación: no queda ningún ajuste registrado, los movimientos ya cargados no se tocan.
- `handleSave`: si no se tipeó nada nuevo, se conserva `existing.openingBalance` tal cual
  (no hay reevaluación espuria de un expr vacío).
- Ajuste optimista local de `current_balance` (`existing.currentBalance + delta`) para que el
  saldo no se vea stale en este mismo dispositivo hasta el próximo pull — `sync-config.ts`
  nunca empuja `current_balance` al servidor (lo recalcula el trigger), así que este ajuste es
  puramente de UX local, no puede pisar el cálculo real.

---

## [0.30.25] — 2026-08-12

Causa raíz de v0.30.22/v0.30.24: investigando el "Sin categoría" del radar contra los datos
reales del household, se encontró que 53 movimientos locales (no 43 — los que tienen
`categoryId: null` también estaban muertos) no existían en el servidor. Confirmado por
lectura directa (`supabase db query --linked`, solo lectura): el purge de "Borrar todos mis
datos" corrido hace 2 días sí borró todo del lado servidor (0 transacciones anteriores al 10
de agosto), pero `households.purged_at` seguía en `null` — el marcador que le avisa a
`reconcileRemotePurge` que hubo un purge nunca se estampó.

### Arreglado — `finishPurge` ya no traga su error en silencio

`runPurge` (`/more/data/page.tsx`) hacía `await finishPurge(household.id).catch(() => {})` —
si el RPC fallaba (red, timeout), el error desaparecía y la pantalla mostraba "éxito" igual.
Sin `purged_at` estampado, ningún dispositivo (ni siquiera el mismo, reabierto después) tiene
forma de enterarse de que el purge fue real — quedan movimientos fantasma para siempre, sin
ninguna recuperación automática pese a que el borrado remoto SÍ se completó.

- `markPurgeFinishPending(householdId)` — marcador durable en `meta` (sobrevive un reload),
  escrito DESPUÉS de `wipeLocalHouseholdData` (el borrado local ya es irreversible en ese
  punto) y ANTES de intentar `finishPurge`.
- `retryPendingPurgeFinish(householdId)` — reintento automático enganchado a cada tick de
  `useSyncLoop` (cada 30s): si hay marcador pendiente, reintenta `finishPurge` solo, sin que
  el usuario tenga que volver a `/more/data`. `finishPurge` limpia el marcador al tener éxito.
- Tests nuevos en `purge-household-repo.test.ts` (éxito, fallo, reintento, reintento fallido).

### Arreglado — borrar un movimiento cuya cuenta ya no existe ya no tira

Al intentar limpiar los 53 movimientos fantasma se encontró un segundo bug: sus 53 cuentas
TAMBIÉN habían sido purgadas, y `bumpBalance` tira `Cuenta no encontrada` si la cuenta no
existe — usado sin condición por `softDelete`/`discardLocal`, así que ni el borrado normal ni
"Descartar" desde Más → Estado de sincronización podían limpiar estos movimientos: la
operación de limpieza fallaba con el mismo bug que la causó.

- `bumpBalanceIfExists()` (`transactions-repo.ts`) — si la cuenta no existe, no hay saldo
  vivo que corregir, no es un bug. La usan `softDelete`/`discardLocal`. `create`/`update`/
  `restore`/`adoptServerRow` siguen con `bumpBalance` estricto a propósito: ahí una cuenta
  ausente sí es un bug real (el picker solo ofrece cuentas vivas).
- Tests nuevos en `transactions-repo.test.ts` cubriendo el caso de cuenta fantasma, y
  confirmando que `create` sigue tirando (no se relajó por accidente).

### Datos — limpieza puntual

Los 53 movimientos fantasma del household de prueba se borraron a mano (sin outbox — el
servidor ya no tenía estas filas) tras confirmar contra el servidor que ninguno tenía cuenta,
categoría, split, share ni settlement vivos. No fue necesario tocar categorías ni cuentas
(esas ya eran reales, recreadas en los 2 días posteriores al purge).

---

## [0.30.24] — 2026-08-12

Seguimiento del fix de v0.30.22: el radar de `/transactions` seguía mostrando un vértice
"Sin categoría" enorme — no era una inversión (esas ya estaban excluidas), sino una
referencia a categoría genuinamente huérfana (ni activa, ni archivada, ni borrada — la fila
no existe en absoluto).

### Arreglado — categoría sin resolver ya no ocupa un slot propio en el top 5

- `useKnownCategoryIds()` (`use-category-directory.ts`) — set de ids que resuelven a una fila
  real, misma query que `useCategoryDirectory` (sin pedido extra).
- El radar de `/transactions` y el Donut de `/analytics/categories`: un `categoryId` sin
  fila real no es una categoría con la que el usuario se identifique — es un dato roto, no
  una elección de "sin categoría". Ya no compite por un vértice/slice propio: se funde en
  "Otros", igual que el resto que no entra en el top 5.
- Test nuevo cubriendo el caso (`useKnownCategoryIds` con activa/archivada/borrada/huérfana).

---

## [0.30.23] — 2026-08-12

Bug reportado en uso real (dos "Visa BBVA" indistinguibles en el selector de agrupar
tarjeta): el flujo de tarjeta multi-moneda (Tanda 4, v0.30.21) nunca terminaba de asociar
la segunda moneda si el primer intento se abandonaba a mitad de camino.

### Arreglado — grupo de tarjeta huérfano y selector ambiguo

Diagnóstico contra la base del usuario: `account_groups.name` se copia del nombre de la
cuenta que crea el grupo y nunca se resincroniza, así que dos tarjetas homónimas por moneda
(p. ej. "Visa BBVA" ARS y USD) terminan en dos grupos con el mismo nombre en cuanto el
segundo intento de agrupar crea un grupo propio en lugar de unirse al que ya existía —
indistinguibles en el picker de `AccountFormFlow.tsx`. Encontramos exactamente ese caso:
un grupo real con la cuenta ARS y un grupo huérfano (0 miembros) con los datos de un intento
sobre la cuenta USD que nunca se persistió. Saneo de datos vía `supabase db query --linked`
(no por outbox): grupo huérfano archivado (`archived_at`), `Visa BBVA USD` y `Master BBVA
USD` unidas a sus grupos reales con `statement_day`/`due_day`/`credit_limit` propios en
`null` (invariante de cuenta agrupada).

Cuatro cambios en `AccountFormFlow.tsx` para que no vuelva a pasar:

- El picker de "agrupar con otra tarjeta" muestra ahora la moneda de cada miembro vivo del
  grupo como `meta` (segunda línea), para desambiguar nombres repetidos.
- El grupo al que la cuenta ya pertenece deja de listarse como opción para "unirse" — unirse
  a sí misma no tiene sentido y era la fuente de la confusión original.
- Grupos huérfanos (0 miembros vivos) dejan de ofrecerse como destino: `joinableGroups`
  filtra por `groupMemberCurrencies(g.id).length > 0`.
- Un grupo se archiva automáticamente cuando la cuenta que lo abandona (elige "Ninguna" o se
  une a otro grupo) era su último miembro — evita que se repita el huérfano. Al abandonar, el
  día de cierre/vencimiento del grupo se precarga en los inputs propios de la cuenta (antes
  quedaban en blanco) y el límite viaja por un nuevo estado `leftGroupCreditLimit` hasta
  `handleSave`, para no perderlo silenciosamente como pasó acá (el límite de la USD había
  quedado en `null` después de un intento fallido de desagrupar).

### Datos

`scripts` no se agregó — el saneo fue puntual, ejecutado a mano por el usuario vía `!supabase
db query --linked -f`, con los 3 UPDATE + el SELECT de verificación pegados en la
conversación (no en un archivo versionado, es un caso de un solo household).

---

## [0.30.22] — 2026-08-12

Fix reportado en uso real: el radar "Gastos por categoría" de `/transactions` mostraba el
`categoryId` crudo en vez del nombre en varios de sus vértices.

### Arreglado — etiquetas de categoría que caían al UUID

La hipótesis inicial (movimientos de inversión filtrándose al agregado) no se confirmó:
`createSettlementTransaction` siempre crea las transacciones de trades con `categoryId: null`
y el agregado del radar ya descartaba todo lo que no fuera `kind === "expense"` con
`categoryId`. La causa real era `categoriesRepo.list()` (`categories-repo.ts`), que filtra a
propósito archivadas y soft-deleted — correcto para pickers, pero una transacción conserva su
`categoryId` para siempre, así que un gasto categorizado con algo que después se archivó o se
borró no encontraba fila y caía al id crudo.

- Sumado `categoriesRepo.listForLabels()`: trae TODAS las filas del household sin filtrar, para
  resolver nombres históricos — nunca para poblar un picker.
- Nuevo hook `useCategoryDirectory()` (`src/hooks/use-category-directory.ts`), la única
  resolución de "id → nombre" que debería usarse de acá en más. Devuelve el nombre real de la
  categoría exista, esté archivada o borrada; si el id es huérfano o nulo, "Sin categoría" —
  nunca el UUID.
- `TransactionsDetailEmpty.tsx` dejó de reimplementar el agregado inline (era la reimplementación
  número trece de la regla de `kind` que `cash-flow.ts` centraliza) y pasó a usar
  `expenseByCategory` de `period-summary.ts`, igual que `/analytics/categories`. También suma
  `NeedsFxBanner` con el conteo de `needs_fx` excluidos, que antes no declaraba (regla 6 de
  "terminado" de `CLAUDE.md`).
- Mismo fallback a UUID (o al `CategoryRow` sintético equivalente) sacado de
  `analytics/categories`, `analytics/flow`, `analytics/insights`, `analytics/export`,
  `analytics/weekly` y `family/compare` — todas usan `useCategoryDirectory` ahora.

Tests nuevos: `categories-repo.test.ts` (listForLabels vs list) y
`use-category-directory.test.tsx` (activa / archivada / borrada / huérfana / sistema con
i18nKey).

---

## [0.30.21] — 2026-08-12

Tanda 4 (última de la ronda de correcciones reportadas en uso real) — tarjetas de crédito.
La más grande: rediseño de modelo, no solo un fix puntual. Dos ejes independientes que
comparten la misma entidad nueva.

### Nuevo — `account_groups`, pieza reutilizable

Tabla nueva `account_groups` (`kind: 'credit_card'` por ahora, con columnas específicas de
ese kind nullable para dejarle lugar a un `kind` futuro sin romper la fila) más
`accounts.account_group_id`. No es un parche de tarjetas: es el patrón "una entidad agrupa
cuentas y les presta atributos compartidos", nombrado y modelado genéricamente para
reaparecer el día que haga falta agrupar cuentas de un mismo banco o una caja de ahorro con
su tarjeta de débito. Sincronizado offline igual que `accounts` (Dexie, outbox,
`client_rev` para conflictos) — `src/lib/repos/account-groups-repo.ts`,
`src/hooks/use-account-groups.ts`.

### Nuevo — tarjeta multi-moneda

Antes una tarjeta tenía una sola `currency_code`, así que no había forma de representar
"esta tarjeta permite pagar en ARS y en USD, con resumen y pago separados por moneda" (el
caso real de las tarjetas argentinas con dólar tarjeta). Se resuelve reusando el MISMO
mecanismo que ya existe para "BBVA ARS" / "BBVA USD" como cuentas separadas: una cuenta
`credit_card` por moneda, agrupadas bajo un `account_group` que es dueño del límite y del
ciclo — nunca la cuenta, porque es el mismo plástico, el mismo corte, y así es imposible por
construcción que dos monedas cierren en fechas distintas.

El % de "uso del límite" es un estimador visual, nunca un dato duro — mismo criterio que el
"dólar tarjeta": si el límite del grupo está en una moneda distinta a la de la cuenta que se
está mirando, no se muestra un % (mezclar monedas ahí sería un número falso), se muestra el
límite compartido como texto. Ninguna lógica de guardado depende de ese número.

Un consumo en una moneda no habilitada se convierte a la moneda "de exterior" con la tasa
del banco **congelada en el movimiento** (`original_amount`/`original_currency`/
`original_rate`, el mecanismo canónico de siempre) — nunca se recalcula después.

`AccountFormFlow`: al crear una segunda tarjeta, aparece "Agrupar con otra tarjeta" (solo si
ya existe un grupo — cero pasos extra para quien tiene una sola moneda). Un switch "Esta
tarjeta va a tener más de una moneda" crea el grupo desde cero, listo para que la próxima
cuenta se le sume.

### Nuevo — el ciclo ya no se cierra solo, se confirma

`statement_day`/`due_day` (ahora del grupo) pasan a ser una PROYECCIÓN, nunca la fecha real:
un banco que corre el cierre con reglas como "último jueves hábil del mes" deja la fecha
calculada desalineada de la real, y antes la app la daba por buena sin que nadie la mirara.

`card_statements` gana `projection_status` (`projected`/`confirmed`). El cron
(`open_card_statements`, corre todos los días) sigue abriendo/proyectando el ciclo en curso
y recalculando el total acumulado — pero **ya no lo cierra por fecha**:
`close_overdue_card_statements()` queda neutralizada (no-op, documentado, no se borra). El
cierre real ahora es exclusivo de la confirmación manual: "Llegó el resumen"
(`/accounts/[id]/card`, nuevo `ConfirmStatementSheet`), un tap con tres campos prellenados
con la proyección — cierre, vencimiento, total — que el usuario corrige con lo que dice el
resumen real y confirma. Confirmar corre la RPC `confirm_card_statement`: pisa los tres
valores, marca `confirmed`, cierra de verdad, y abre el próximo ciclo como una proyección
nueva (para no quedar sin "ciclo actual" hasta la próxima corrida del cron).

Un ciclo `projected` no dispara notificación de vencimiento — avisar "vence el DD/MM" con
una fecha que es una adivinanza propia sería mentir con confianza
(`dispatch_due_notifications()` actualizada).

**Principio que esto no cambia y por eso es seguro**: el saldo del pasivo
(`accounts.current_balance`) nunca dependió de estas fechas — sigue siendo
`opening_balance + Σ(transactions)` vía el trigger de siempre. Las fechas de ciclo son una
capa de agrupación y notificación por encima; si la proyección anda floja entre
confirmaciones, en el peor caso un consumo cae en el período que no es, pero el saldo real
nunca se corrompe.

### Alcance de esta tanda — qué queda para después

Por tamaño, se dejó fuera deliberadamente (no es una desviación silenciosa, es una decisión
de scope):

- El bloque de tarjetas del home (`(app)/page.tsx`) todavía no agrupa visualmente las
  cuentas de un mismo grupo bajo un encabezado común — cada una se sigue viendo como fila
  independiente. Funcionalmente correcto, falta la agrupación visual.
- La proyección del ciclo sigue siendo un día fijo del mes (`clamped_date`, sin cambios en
  el cálculo) — no un motor de reglas de recurrencia tipo "último jueves hábil". El fix real
  de esta tanda es que esa proyección deja de tratarse como verdad (nunca cierra sola, se
  confirma), no una fecha más inteligente. Sumar reglas de recurrencia (nth-weekday, día
  hábil) queda como mejora futura sobre esta misma base.
- Sin test e2e para el flujo de alta/agrupación de tarjeta ni para "Llegó el resumen" — los
  tests pgTAP nuevos (`32_account_groups_card_cycle.sql`) no se pudieron correr localmente
  (sin Docker, limitación ya documentada del proyecto); se verificó que la migración aplica
  limpio contra el remoto, que es la validación sintáctica disponible en este entorno.

---

## [0.30.20] — 2026-08-11

Tanda 3 de la ronda de correcciones reportadas en uso real: inversiones. Posición inicial
sin generar movimientos falsos, y el instrumento sin precio de mercado que no dejaba cargar
una operación (SPCX/SpaceX).

### Nuevo — posición inicial de inversiones (I3), sin generar ningún movimiento

Cargar lo que ya tenías antes de usar la app obligaba a pasar por una compra, y
`createSettlementTransaction` creaba SIEMPRE la transacción de liquidación —
incondicionalmente, sin excepción — así que esa "compra" inflaba plata ficticia en una
cuenta y encima aparecía como un movimiento real del mes en Egresos.

Se resuelve reusando el kind `transfer_in`, que ya estaba en el `CHECK` de `trades` desde
la migración original de inversiones pero nunca se conectó a la UI ni al cálculo de
posiciones — **sin migración nueva**. `src/lib/investments/trade-settlement-policy.ts`
(`tradeMovesCash`) centraliza qué kind mueve caja de verdad — mismo principio que
`classifyCashFlow` para transactions: una sola función, nunca un `if` inline en cada call
site. `computePositions` (`src/lib/analytics/positions.ts`) trata `transfer_in` igual que
`buy` (suma cantidad y costo base) y `transfer_out` igual que `sell` (resta proporcional).

En `trades/new` y `trades/[tradeId]/edit`, el tercer segmento "Posición inicial" saltea la
cuenta de liquidación por completo — ni la pide ni la muestra — con el copy "Registrá lo que
ya tenías. No mueve ninguna de tus cuentas." En la edición, si un trade cambia de kind y deja
de mover caja, la transacción de liquidación vieja se borra en vez de quedar como fantasma.

⚠️ Consecuencia esperada: una posición inicial sube el patrimonio neto sin bajar ninguna
cuenta — correcto (antes ese capital no estaba registrado en ningún lado), pero es un salto
visible en el gráfico de patrimonio la primera vez que se carga una.

### Fix — un instrumento sin precio de mercado (SPCX/SpaceX) no dejaba cargar la operación

Cuatro causas separadas, todas en el mismo flujo:

1. SpaceX es una empresa privada — Finnhub devuelve sin precio, el campo quedaba vacío y el
   botón "Guardar" se veía gris **sin explicar por qué**. Ahora hay un mensaje inline bajo
   el precio que distingue "este instrumento nunca tuvo proveedor" de "el proveedor no
   devolvió nada", y propone la corrección (poner el precio a mano) en vez de nombrar el error.
2. `handleSelectInstrument` tenía un `try/finally` sin `catch`: un fallo real del proveedor
   (red, 500) quedaba indistinguible de "este instrumento no tiene precio".
3. `handleSave` (alta y edición) tampoco tenía `catch`: cualquier fallo al crear el trade o
   la settlement se tragaba en silencio. Si el trade llegó a crearse pero la settlement
   falló, ahora se descarta el trade entero en vez de dejarlo como una operación fantasma.
4. El alta de instrumento (`instruments/new`) deduplicaba por `(symbol, priceProvider)`
   **sin la moneda** — el CEDEAR de SPCX en ARS y la acción de SPCX en USD, mismo proveedor
   (data912), se consideraban "el mismo instrumento": no se creaba nada, y aun así se
   mostraba el toast "creado" y se volvía atrás. Nuevo `findExistingInstrument()`
   (`src/lib/investments/find-existing-instrument.ts`) con la clave de tres partes
   `(symbol, priceProvider, currencyCode)`, reusado en la búsqueda y en la `key` de React
   (que colisionaba por el mismo motivo).

---

## [0.30.19] — 2026-08-11

Tanda 2 de la ronda de correcciones reportadas en uso real: presentación y FX. Orden de
cuentas en mobile, cifra héroe recortada, banner de sincronización mal acomodado, y el
diagnóstico de la cuenta en BTC sin equivalente en dólares.

### Fix — el carrusel de cuentas en mobile ignoraba el orden de `/accounts`

`(app)/page.tsx` ordenaba las cuentas del home solo por código de moneda y nunca leía
`sortOrder` (el orden que se define con drag&drop en `/accounts`) — en desktop no se notaba
porque el bento reordena por tamaño, pero en mobile el carrusel muestra el array tal cual
llega. Nuevo `compareAccountsForDisplay()` (`src/lib/reference/account-order.ts`): agrupa
por moneda (base primero, mismo criterio que `/accounts`) y dentro de cada grupo por
`sortOrder` — que solo tiene significado DENTRO de un grupo de moneda, porque
`reorderAccounts` lo reinicia en 0 por cada uno. Aplicado sobre `AccountRow[]` antes de
mapear a los summaries del home, no en el repo (que no conoce la moneda base del household).

### Fix — la cifra héroe del detalle de un movimiento se recortaba en montos grandes

`Amount` con `fit` tiene un piso de auto-fit (55% del tamaño nominal) y por debajo de eso
**recortaba en silencio** dentro de su `overflow: hidden` — un monto de 8+ dígitos en ARS no
entraba en un iPhone real. Tres cambios: (1) se saca `tabular` del héroe del detalle
(`TransactionDetailContent.tsx`) — la fuente mono es ~15% más ancha sin ninguna columna con
la que alinear, y `docs/design/bloque-d-movimientos.html` (D3) tampoco la usa; (2)
`fitFloor={0.4}` en ese mismo call site; (3) `--text-hero-xl-size`/`--text-hero-size` pasan
a `clamp()` en vez de un tamaño fijo, así que la cifra nace más chica en pantallas angostas
en vez de depender solo del auto-fit — que sigue existiendo como red de seguridad. Nuevo
`isTruncated()` (junto a `fitScale()`) para dejar de recortar en silencio: cuando ni el piso
alcanza, `Amount` marca `data-truncated` + `title` con el valor completo.

**Hallazgo aparte, no corregido acá**: `docs/design/bloque-d-movimientos.html` (D3) y la
regla ya documentada en `docs/02-design-system.md` § 3 ("`hero-xl` es solo para la cifra que
el usuario está construyendo activamente — el keypad; `hero` es para toda cifra protagonista
ya resuelta") coinciden en que el héroe del detalle de un movimiento debería ser `hero` (40px),
no `hero-xl` (64px) como está hoy en el código. No se tocó en esta tanda porque cambiar el
tamaño es una decisión de jerarquía visual aparte de la que se pidió (sacar el mono + bajar
el piso + clamp) — queda señalado para decidir en otra conversación.

### Fix — el banner de sincronización se veía torcido y roto en mobile

Dos causas en el home (`(app)/page.tsx`): (1) el banner vive dentro del scroller
`scroll-gutter-right`, que estira su propia caja 12px a la derecha y le agrega 20px de
padding — el contenido normal termina con un inset de 20px a la izquierda pero 28px a la
derecha, así que el `margin: 0 calc(-1 * var(--screen-padding))` simétrico del banner
cancelaba bien el lado izquierdo pero dejaba el derecho 8px corto. Ahora el margen es
asimétrico, compensando esos 8px. (2) `Banner.tsx` no tenía `minWidth: 0` en el mensaje ni
`flexShrink: 0`/`whiteSpace: nowrap` en el contador de pendientes o el botón de acción — a
390px el texto desbordaba en vez de hacer wrap, y el contador o el botón podían partirse en
dos líneas. (Se descartó agregar `--safe-left`/`--safe-right` al banner: ya se aplican una
sola vez en `app-shell`, más arriba en el árbol — sumarlos acá habría sido doble inset.)

### Fix — logging de diagnóstico para la cuenta en BTC sin equivalente en dólares

Diagnóstico contra el proyecto remoto: `BTC` YA está en `currencies` (activa) y la moneda
base real del household afectado (USD) SÍ está en `SUPPORTED_VS` de CoinGecko — ninguna de
las dos causas hipotéticas (moneda sin dar de alta / par no soportado) aplica. `fx_rates` no
tiene ni una sola fila histórica para BTC/USD, así que el fetch en vivo contra CoinGecko
nunca tuvo éxito — y se descartaba en silencio en dos lugares (`fetchAllQuotes` en
`api/fx/route.ts` ante un proveedor rechazado, `fx-repo.ts` ante un `!res.ok` o una excepción),
indistinguible de "nunca se intentó". Se agregó `console.warn` en los dos puntos para que la
próxima falla deje rastro real en los logs de Vercel — sospecha más probable: CoinGecko es
agresivo limitando IPs de infraestructura cloud compartida, pero hace falta el log real para
confirmarlo en vez de adivinar un fix a ciegas.

---

## [0.30.18] — 2026-08-11

Tanda 1 de la ronda de correcciones reportadas en uso real (11 fallas, entregadas en 4
tandas — ver el resto en próximas versiones). Esta tanda es la que corrompía datos o
bloqueaba el uso diario.

### Fix — saldo inicial de cuenta en 0 hasta el primer movimiento, duplicado al conciliar

`recompute_account_balance` (la única fuente de verdad del saldo) solo se disparaba desde
un trigger sobre `transactions` — nunca hubo uno sobre el `INSERT` de `accounts`. Una
cuenta creada con saldo inicial quedaba en `current_balance = 0` en el servidor hasta el
primer movimiento; el pull de otro dispositivo pisaba el valor local correcto con ese 0; y
conciliar contra ese 0 generaba un ajuste por el monto real completo, así que el servidor
terminaba con `opening_balance + adjustment` = el doble del saldo real.

Migración nueva `20260811220000_accounts_recompute_on_insert.sql`: trigger
`accounts_recompute_balance` sobre `AFTER INSERT OR UPDATE OF opening_balance`, con
backfill idempotente de las cuentas ya existentes en el remoto. Diagnóstico (sin tocar
datos) de las conciliaciones ya duplicadas en `scripts/sql/f2-conciliaciones-duplicadas.sql`
— la corrección de esos ajustes puntuales se hace desde la app, borrándolos, nunca por SQL
directo (no propagaría al outbox de Dexie de otros dispositivos).

Cálculo de la diferencia de conciliación extraído a `src/features/accounts/reconcile-diff.ts`
(puro, testeado) desde `accounts/[id]/reconcile/page.tsx`.

### Fix — el borrador de un movimiento nuevo arrastraba los datos del anterior

`useCaptureDraftStore` era un singleton global. `CaptureFlow` reseteaba al MONTAR, no al
salir — así que cualquier prefill escrito antes de navegar (la nota del share target en
`/add`, el kind sugerido desde onboarding) se perdía siempre, porque el reset corría
después y lo pisaba. Y `EditTransactionFlow` escribía en el mismo store sin limpiar al
salir, así que abrir "+" después de editar un movimiento heredaba sus campos.

El store pasa a ser por instancia: `CaptureDraftProvider` (`src/stores/capture-draft-store.tsx`,
renombrado de `.ts` porque ahora tiene JSX) crea un store nuevo por cada `CaptureFlow`/
`EditTransactionFlow` montado — no hay nada que resetear porque no hay nada que heredar.
Los prefills de query params (incluido el share target) se resuelven en
`draft-from-search-params.ts` ANTES de crear el store. El kind sugerido desde onboarding
(`onboarding/success`, `onboarding/first-expense`) ahora viaja por
`/add?prefillKind=income|expense` en vez de escribirse a mano sobre el store.

### Fix — el botón de guardar de la edición se moría después del primer guardado

`MorphButton` tenía una fase interna (`idle → morphing → check → done`) que nunca volvía a
`idle`, y quedaba `disabled` para siempre — solo se "recuperaba" si el componente se
desmontaba. En la edición de un movimiento el cierre es un `router.back()` asíncrono que no
siempre desmonta la pantalla, así que una segunda edición seguida se encontraba con el
tilde de la primera, sin responder. En modo ráfaga (C8) el botón tampoco se desmonta entre
cargas, así que solo se podía guardar una vez por ráfaga.

Ahora vuelve a `idle` al terminar la secuencia (240+200+260ms = 700ms, dentro del límite ya
documentado), limpia sus `setTimeout` al desmontar, y un `onConfirm` que falla libera el
botón en vez de dejarlo muerto en `morphing`.

---

## [0.30.17] — 2026-08-11

### Feat — historial como vista de `/transactions`, no una pantalla propia

El chip "Historial" hacía `router.push("/transactions/history")`: en desktop reemplazaba la
página entera y hacía desaparecer la lista y la segunda columna. Ahora es una vista más de
`/transactions`, gobernada por `?view=history` — mismo mecanismo que ya tenía el calendario
(`?view=calendar`), un solo param mutuamente excluyente entre los dos.

- `useHistoryView()` (`use-calendar-view.ts`) reusa el contrato de URL del calendario: `push` que
  clona `searchParams`, nunca `replace`. `openHistory()`/`closeHistory()`/`selectMonth()`.
  **Cerrar el panel NO borra `from`/`to`** —a diferencia de `closeCalendar()`— porque elegir un
  mes es una acción ("aplicá este período"), no un modo de exploración transitorio que se
  deshace solo al salir.
- `monthFromParams()` (`calendar-scope.ts`) — inversa de `monthRange`, análoga a la lectura de
  día de `scopeFromParams` pero para "el rango ES exactamente un mes calendario completo".
- `TransactionsHistoryPanel.tsx` — el cuerpo de la vieja `/transactions/history/page.tsx`,
  sin `usePageHeader` (es un panel, no una pantalla). En desktop va en la segunda columna
  (`page.tsx`, mismo lugar que el calendario); en mobile va inline arriba de la lista
  (`historySlot`, mismo patrón que `calendarSlot`).
- Chip de período aplicado en `TransactionsListContent.tsx`, hermano del chip de día del
  calendario — visible mientras `historyView.selectedMonth` no sea `null`, sobrevive a cerrar el
  panel, lo quita un click.
- `/transactions/history/page.tsx` pasa a ser un redirect de compatibilidad (`redirect("/transactions?view=history")`),
  mismo patrón que ya tenía `/transactions/calendar`.

### Fix — el calendario heredaba el período aplicado desde el historial

`openCalendar()` armaba su rango desde `scope.month`, derivado de `from`/`to` — como
`closeHistory()` deja `from`/`to` puestos a propósito, abrir el calendario después de elegir un
mes en el historial abría YA acotado a ese mes, con el chip de período todavía puesto: el
calendario, que tiene que ser un explorador libre mes a mes, quedaba encerrado en el filtro que
dejó el historial. `openCalendar()` ahora arranca siempre en el mes real de hoy
(`scopeFromParams(null, null, new Date())`), ignorando cualquier `from`/`to` que hubiera quedado
puesto — mismo comportamiento que ya tenía cualquier apertura de calendario antes de que
existiera el historial (`closeCalendar()` borra `from`/`to`, así que reabrir siempre caía en hoy).

### Fix — el heatmap del calendario pintaba días con movimientos que la lista no mostraba

Dos causas superpuestas, reportadas como "actividad fantasma" después de correr "Borrar todos
mis datos":

- El heatmap (`page.tsx`) filtraba solo con `matchesNonDateFilters`, sin el switch
  Personal/Compartido/Todo que sí aplicaba la lista (`accountMatchesScope` sobre `accounts`) — un
  movimiento cuya cuenta no matcheaba el scope activo pintaba el día pero no aparecía al tocarlo.
  Extraído a `useScopedAccounts`/`useScopedTransactions` (`hooks/use-scoped-transactions.ts`),
  usado ahora por el heatmap, la lista y el panel de historial — un solo dueño del filtro de
  scope, estructuralmente imposible que diverjan.
- El purge ("Borrar todos mis datos", `/more/data`) hace `DELETE` real en el servidor, pero el
  pull incremental de `transactions` (`pull.ts`) depende de soft-deletes para enterarse de un
  borrado remoto — ningún otro dispositivo (ni una segunda pestaña con otra sesión) se enteraba
  nunca, y sus `transactions` en Dexie sobrevivían para siempre. Se suma `households.purged_at`
  (migración `20260811210000_household_purge_marker.sql`) + `purge_household_finish` (RPC,
  SECURITY DEFINER) + `reconcileRemotePurge` (`purge-reconcile.ts`), que corre en cada
  `pullFromRemote` ANTES de `pullTransactions` y vacía Dexie si ve un `purged_at` más nuevo que
  el que ya aplicó ese dispositivo. También se suma limpieza de `outbox` (podía resucitar en el
  servidor filas que el purge acababa de borrar), el watermark de `meta`, `conflicts` y
  `fxRates` — antes solo se vaciaban las tablas raíz — y se llama a `purgeNavigationCaches()` y
  `clearHouseholdDataStores()` (precios de instrumentos, banners) al terminar el purge.

### Fix — un día/mes sin movimientos mostraba "Cargar mi primer gasto" aunque la household tuviera historial

`TransactionsListContent` usaba el mismo chequeo (`transactions.length === 0`) para "esta
household nunca cargó nada" (la pantalla de bienvenida con CTA a `/add`) y para "el rango/día
elegido no tiene movimientos" — un día del calendario sin gasto activaba la pantalla de
bienvenida completa, sin los chips de filtro/calendario/historial y con un CTA que no
correspondía. Ahora se distingue con `useTransactionYearRange` (`yearRange === null` = cero
movimientos en TODA la historia): el caso "rango vacío, household con datos" cae en el estado
vacío granular que ya existía pero estaba inalcanzable (`"Sin movimientos ese día" + "Todo el
mes"`, `"Sin movimientos este mes"`, `"Ningún movimiento coincide con estos filtros" + "Limpiar
filtros"`, según la vista activa).

### Fix — el resalte de selección del panel de historial no sangraba como el resto de la app

`TransactionsHistoryPanel` marcaba la fila del mes elegido con el fondo pegado exactamente al
ancho de la fila (`ListRow` no tiene padding horizontal propio) — se veía como una franja plana
en vez del mismo "chip flotante" con el que ya se marca la selección en todos lados (la fila de
movimiento activa, los días del calendario). Ahora usa la misma técnica `SELECTION_BLEED` que
`TransactionsListContent`: la caja del resalte sangra 12px más allá de la fila y el padding
compensa para que el ícono y el texto no se muevan de su posición sin selección.

---

## [0.30.16] — 2026-08-10

### Docs — diseño de "cierre de período" (`docs/cierre-de-periodo.md`)

Idea aprobada en principio el 10/08 (mismo día), diseñada en detalle esta sesión, sin
implementar todavía. Investigado contra el código real antes de decidir, no contra lo que el
documento suponía — tres hallazgos cambiaron el diseño:

- `account_balance_snapshots` solo guarda `balance` en moneda de cuenta (sin `amount_base`), así
  que el lock puede ser angosto: protege el libro mayor, nunca `fx_rate`/`amount_base`. Resuelve
  de raíz el caso borde que el documento marcaba como "el más incómodo" — completar un `pending`
  nunca choca con un período cerrado.
- El mecanismo para bloquear una columna sin que RLS lo vea (`WITH CHECK` no tiene `OLD`) ya
  existe: `enforce_immutable_columns()`. El cierre reutiliza el mismo patrón de trigger en vez de
  inventar uno nuevo.
- `household_period_start()` (Postgres, con clamp de fin de mes) y `periodStart()`
  (`src/lib/analytics/history.ts`, sin clamp) podían divergir — no explotable hoy porque
  `CLOSE_DAYS` limita a 1-28, pero el cierre depende de que cliente y servidor coincidan en qué
  período es cuál. Corregido antes de construir nada encima (ver Fix debajo).

Decisiones cerradas: lock angosto sobre el libro mayor; flag `households.period_lock_enabled` por
hogar, apagado por defecto; 7 días de gracia fijos en v1; un `INSERT` tardío del outbox nunca se
rechaza (la UI simplemente no ofrece fechas de un período cerrado, así que un insert que aterriza
ahí solo puede ser sync demorado, nunca una elección deliberada).

### Fix — `periodStart()` del cliente no clampeaba el día de cierre como el servidor

`src/lib/analytics/history.ts` construía la fecha de inicio de período con
`new Date(year, month, periodStartDay)`, que en un mes corto rueda al mes siguiente en vez de
clampear al último día — divergencia silenciosa con `household_period_start()` (Postgres), que sí
clampea. No era explotable hoy (`CLOSE_DAYS` en `/more/settings` limita a 1-28), pero el cierre de
período necesita que las dos coincidan siempre. Ahora `periodStart()` clampea igual, con test de
regresión para un `periodStartDay` fuera del rango actual.

### Fix — el botón de los mails quedaba con el texto corrido hacia arriba

`EmailButton.tsx` centraba con `height`+`lineHeight` en el `<a>` exterior, pero el `Button` de
`@react-email/components` calcula el centrado real (`mso-text-raise`) a partir de `padding` — sin
`padding`, el `<span>` interno que envuelve el texto queda con `vertical-align: baseline` en vez
de centrado. Afecta a los cuatro mails que usan este botón: resumen mensual/anual, invitación,
magic link y recovery. `pnpm email:export` regenerado — los dos de Auth (`magic_link.html`,
`recovery.html`) hay que volver a pegarlos a mano en el Dashboard de Supabase (plan free rechaza
`config push` de templates).

### Fix — "Perze" en minúscula-mixta en el CTA del resumen mensual/anual

`cta` y `annualSubject` de `emails.monthlySummary` en los tres idiomas decían "Perze" en vez de
"PERZE" — inconsistente con el resto de la app (p. ej. "Entrar a PERZE" en `auth`).

---

## [0.30.15] — 2026-08-10

### Arreglado

- **`/family/invite` pedía un email opcional y prometía mandar la invitación por mail, pero nunca
  entregaba nada** — el envío depende de tener el SMTP de Resend configurado (`docs/mejora-auth-oauth-y-email.md`
  § 0, todavía pendiente), y sin eso el Route Handler fallaba en silencio para quien la recibía.
  Se sacó el campo de email y el intento de envío de la pantalla: vuelve a generar solo código +
  link, que ya funcionan sin depender de nada externo. `household_invites.email`,
  `invites-repo.ts` y `src/app/api/emails/invite/route.ts` quedan sin llamar, no se borraron —
  retomar el día que Resend esté realmente configurado.

## [0.30.14] — 2026-08-10

### Arreglado

- **Un usuario nuevo, tras verificarse y quedar a la espera de aprobación del operador, entraba
  directo a `/add` con "ingreso" preseleccionado en cuanto lo aprobaban** — se saltaba por completo
  `/onboarding/profile` (A4a), `/country` (A4), `/format` (A4b), `/usage` (A5) y `/account` (A6), y
  el household se creaba con los defaults vacíos del store (`UYU`/`UY`/"Mi hogar"), nunca con datos
  reales. La causa: dos lugares distintos (`/onboarding` y `/onboarding/verify`, uno por cada forma
  de llegar — código tipeado o link del mail) chequeaban `access_status` y mandaban a `/pending`
  ANTES de llegar a `resolveOnboardingDestination()`, en vez de dejar que el gate de aprobación
  viviera únicamente en `/onboarding/success` (A11), justo antes de crear el household — que ya
  tenía el chequeo correcto puesto. Se sacaron los dos gates tempranos; ahora A4-A6 se completan
  siempre, sin importar el estado de aprobación, y recién A11 frena si todavía no está aprobado.

---

## [0.30.13] — 2026-08-10

### Feat — resumen anual

El mismo resumen sobre doce períodos. Reusa toda la cadena del mensual: las funciones de lectura,
`summary_emails_sent` (su `CHECK` ya aceptaba `'annual'`), la preferencia y la plantilla, ahora con
`variant="annual"` — comparte namespace de textos en vez de duplicar veinte claves por idioma para
cambiar tres.

Lo propio del anual son dos cosas. `household_period_cuts()` devuelve los trece cortes de los doce
períodos, y `biggestPeriodByExpense()` busca sobre ellos el período de mayor gasto: **el año de un
hogar son sus doce períodos, no el calendario**, así que agrupar por mes calendario metería dos
medias mitades en el mismo bucket. Y `trigger_annual_summaries()`, que dispara **una semana después**
del mensual de diciembre — el cierre del primer período del año dispara los dos y dos mails de
resumen el mismo día compiten entre sí.

Mínimo de tres períodos cerrados (`CLAUDE.md` § Mínimos de historial): con menos, un "resumen del
año" con tres meses adentro promete algo que no tiene. Se mira el primer movimiento del hogar, no
los de cada miembro: es una pregunta sobre si hay historia, no sobre qué ve cada uno.

### Fix — el mes de mayor gasto se mostraba corrido un mes

Los cortes de período son medianoche UTC porque así se recortan los buckets, pero al formatearlos
para mostrar hay que pasarlos a mediodía: en cualquier huso negativo, medianoche UTC se dibuja el día
anterior, y el corte del 1 de febrero salía como "enero". Es exactamente el bug que `CLAUDE.md`
documenta y que ya había pasado con las ocurrencias de recurrentes. Lo agarró el test antes de que
saliera un mail.

---

## [0.30.12] — 2026-08-10

### Feat — resumen mensual por mail, de punta a punta

Diseño completo en `docs/resumen-mensual-por-mail.md`. Un mail por miembro cuando cierra el período
del hogar (`households.period_start_day`), no el 1° de cada mes: si no, el mail no coincidiría con
lo que la app muestra como "este mes".

**Reparto: la Edge Function lee, Next calcula.** `supabase/functions/monthly-summary` usa
`service_role` para leer las filas visibles de cada miembro y las postea a
`/api/emails/monthly-summary`, que corre `buildMonthlySummary()` — el mismo TypeScript que las
pantallas — y renderiza con React Email + next-intl. Duplicar la agregación en Deno es el camino
que ya salió caro con `daily-fx-sync` (su set de monedas quedó en 14 contra 30 del cliente sin que
nadie se enterara); acá el modo de falla sería un mail cuyos números no coinciden con la app.

**Excepción, en SQL:** `summary_account_balances()` agrega apertura y cierre por cuenta. En
TypeScript exigiría mandar toda la historia de la cuenta por la red. Es la única regla de dinero
duplicada — espejo declarado de `computeTransactionEffects()` — y queda fijada en pgTAP con saldos
calculados a mano. El cierre sale de SQL también, y no de "apertura + lo del período": una cuenta
abierta a mitad de período tiene apertura 0 y cierre con su `opening_balance` adentro.

**Visibilidad:** `summary_transactions()` / `summary_account_balances()` repiten el predicado del
`tx_select` de RLS con `can_see_as` en vez de `can_see`. Toman un `p_viewer` arbitrario, así que
solo `service_role` puede ejecutarlas. Una categoría que el miembro no puede ver cuenta en el total
pero no viaja con nombre.

**Idempotencia — corrección contra el diseño:** la fila de `summary_emails_sent` se escribe ANTES
del envío y se borra si falla. El documento decía "después del envío exitoso", pero eso deja la
carrera que el `UNIQUE` venía a cerrar, y con el cron reintentando 4 días es un mail duplicado
real. Reservar + liberar conserva las dos propiedades.

**Cron:** `trigger_monthly_summaries()` despacha hogares cuyo período cerró dentro de la ventana de
reintento. No decide quién recibe — `net.http_post` es fire-and-forget y desde SQL no se sabe si el
mail salió.

**Corte del período: UTC en los tres lugares** (SQL, Edge Function y el recorte de la ruta). El
hogar no guarda huso horario. Borde conocido y documentado.

### Refactor — agregados extraídos para reusarse

- `expenseByCategory()` y `comparePeriods()` en `period-summary.ts` (el primero estaba inline en la
  pantalla de categorías y **descartaba los `needs_fx` sin declararlo**).
- `period-balances.ts`: `accountBalanceAt()`, `periodAccountBalances()`, `investingActivity()`.
- `monthly-summary.ts`: la composición.

### Chore

- `weekly_summary` queda como columna muerta con su `COMMENT`: prometía un envío semanal que nunca
  existió, ni push ni mail. Su toggle sale de `/more/notifications`.
- La preferencia nueva va en una sección "Por mail" aparte, sin colgar del switch de push — si
  colgara, quedaría deshabilitada para todo el que nunca aceptó notificaciones.
- Migración renombrada a `20260810180000` para quedar después de la de v0.30.10.

### Pendiente

El resumen anual, que reusa esta misma cadena con `kind = 'annual'`.

---

## [0.30.11] — 2026-08-10

### Arreglado

- **Un usuario rechazado no tenía forma de ser aprobado después.** `/more/admin/users` solo
  ofrecía la acción opuesta a "Rechazar" para estados `approved`/`disabled` (deshabilitar/habilitar);
  un `rejected` quedaba sin botón, así que si el operador se equivocaba o cambiaba de opinión no
  había cómo revertirlo — el usuario tampoco genera una solicitud nueva al reintentar el registro
  (correcto, ya tiene fila), así que quedaba encerrado. La sección "Todos los usuarios" ahora ofrece
  "Aprobar" también sobre `rejected` (`ACCESS_STATUS_NEXT_ACTION`, reemplaza el ternario
  `approved`/`disabled` de antes); no reaparece en "Solicitudes pendientes" a propósito, para no
  simular una solicitud nueva. Sin migración: `admin_set_access_status()` ya aceptaba `'approved'`
  desde cualquier estado de origen, con sus guardas de operador intactas.
- **`/pending` no ofrecía "Actualizar" a un usuario rechazado** — tenía sentido mientras el rechazo
  era terminal, pero ahora que el operador puede revertirlo, alguien recién aprobado quedaba sin
  forma de re-entrar salvo cerrar sesión y loguearse de nuevo. El botón se muestra para los tres
  estados no aprobados por igual.
- **`handleDecide` en `/more/admin/users` no tenía `catch`** — un rechazo de la RPC (por ejemplo, el
  operador intentando actuar sobre otro operador) quedaba como unhandled rejection sin feedback
  visible más que el spinner volviendo a su estado normal. Ahora muestra `adminPage.decideError`.

## [0.30.10] — 2026-08-10

### Nuevo — onboarding pide nombre, edad, moneda e idioma; el remate se invierte a ingreso→gasto

El onboarding pasaba de A2 (auth) directo a A4 (país) y de ahí a A5/A6, dejando que la app
decidiera en silencio el nombre (`handle_new_user()`), la moneda (derivada del país sin poder
cambiarla), el idioma (`Accept-Language`) y el formato de números (default `"locale"`). Ahora son
5 pasos: `/onboarding/profile` (A4a, nuevo — nombre + fecha de nacimiento opcional o solo la edad)
→ `/onboarding/country` (A4, moneda ahora editable aparte del país) → `/onboarding/format` (A4b,
nuevo — idioma + separador decimal + formato de fecha) → `/onboarding/usage` (A5) →
`/onboarding/account` (A6). Los tres primeros arrancan con lo auto-detectado pero son editables.

- **`profiles.birth_date_precision`** (migración `20260810171917_profile_birth_date_precision`,
  `'exact' | 'year'`, CHECK pareado con `birth_date`) — con la edad en años se guarda el 1 de julio
  del año calculado (`birthDateFromAge()`, `src/lib/analytics/age.ts`) y la precisión evita que el
  banner de cumpleaños y el recordatorio `birthdate` traten ese día sintético como real
  (`isBirthdayToday()` ahora exige el parámetro). `BirthDateField` (`src/features/profile/`) es el
  componente compartido entre A4a y `/more/profile`.
- **A7 (saldo inicial) se elimina del flujo, sin reemplazo** — decisión cerrada, registrada en
  `CLAUDE.md` § "Onboarding: preferencias del usuario y A7 eliminada". El saldo queda editable
  desde `/accounts/[id]/edit`.
- **El remate se invierte**: A11 manda a cargar el primer *ingreso* (la cuenta siempre arranca en
  0) y, recién después de guardarlo, una pantalla nueva —`/onboarding/first-expense`, salteable—
  ofrece el primer *gasto*. El estado de esta secuencia vive en `draft.firstTxStep`
  (`useOnboardingStore`, reemplaza a `pendingBalanceAccountId`, persist `version: 1 → 3`) y las
  transiciones están centralizadas en `src/lib/onboarding/first-tx-machine.ts` — cancelar una
  captura sin guardar nunca avanza el paso (`CaptureFlow.onClose` ahora reporta `{saved, kind}` en
  vez de disparar sin argumentos).

### Arreglado

- **`ProgressSteps` (barra de pasos del onboarding) era invisible en la práctica** — no solo por
  contraste (el segmento inactivo usaba `--surface-3` contra `--page`, ~1,3:1), sino porque el
  componente nunca recibía `flex: 1` de sus callers: el track interno (`flex:1` relativo a SU
  propia raíz) no tenía ancho real contra el cual crecer y colapsaba a 0px. Se corrigen las dos
  cosas en `src/design-system/core/ProgressSteps.tsx` — afecta a las seis pantallas del bloque A
  que usan el componente, no solo las nuevas.
- **`/onboarding/country` olvidaba el país elegido al volver desde `/onboarding/format`** — la
  pantalla siempre re-ejecutaba la auto-detección al montarse, sin distinguir "el usuario ya
  confirmó" de "está en el default sin tocar" (ambos casos empiezan en Uruguay). Nuevo campo
  `draft.countryConfirmed` (`useOnboardingStore`, persist `version: 2 → 3`) resuelve la
  ambigüedad: un país ya confirmado se restaura tal cual en vez de volver a detectarse.

### Mejorado

- El panel de operador (`/more/admin/users`) ahora muestra hora y minutos en las fechas de
  solicitud, registro y última conexión de cada usuario, no solo el día — usando
  `formatTimeOfDay()` (`src/i18n/formatting.ts`), mismo helper que ya usa la pantalla de
  inversiones.
- El tercer ítem de `/start` (`landingPage.features.private` → `.localFirst`) dejaba de ser
  cierto: prometía "código abierto, autohospedado" cuando el repo todavía no es público. Se
  reemplaza por el mensaje real de local-first (cargar movimientos sin conexión, sincronizar
  solo al volver).

### Refactor

- `format-preferences-store` y las opciones de separador decimal/formato de fecha/idioma se
  factorizaron a `src/lib/reference/format-options.ts`, compartido entre `/more/settings` y
  `/onboarding/format`.

---

## [0.30.9] — 2026-08-10

### Docs — idea del módulo de finanzas profesionales, anotada

Cambio puramente interno, sin `CHANGELOG-PUBLIC.md`. Surgió migrando el Excel histórico de
finanzas personales: la pestaña `Ahorros` de varios meses tenía un cronograma de pagos
pendientes con el socio de la empresa de Pau, que no tiene sentido mezclar con las finanzas
personales del household. Queda anotado en `docs/ideas-futuras.md` para evaluarlo más adelante
— nada decidido ni programado todavía.

---

## [0.30.8] — 2026-08-10

### Nuevo — cargar un gasto en la moneda del ticket, con la cuenta en otra moneda

Pagar 4.200 pesos uruguayos con una tarjeta emitida en dólares no se podía registrar sin ir a
averiguar afuera de la app cuántos dólares eran — una conversión que muchas veces el usuario ni
llega a ver. Ahora se tipea lo que dice el ticket, se elige la cuenta que lo paga, y la conversión
la hace la app.

**La invariante no cambió, y eso es lo importante.** `CLAUDE.md` § "son dos conversiones, no una"
ya describía exactamente este caso: `amount`/`currency_code` van SIEMPRE en la moneda de la cuenta
y lo capturado en otra moneda va a `original_amount`/`original_currency`/`original_rate`. El
guardado ya lo implementaba entero, incluido el caso sin cotización (no reinterpreta el número, deja
`amount` en 0, preserva lo tipeado y `needs_capture_fx` lo marca). Lo que faltaba era la interfaz:
`draft.currency` solo se podía setear por carga de voz o por un deep link con `prefillCurrency`.

- **Chip de moneda en la línea de la cuenta.** El nombre abre las cuentas, el código abre las
  monedas. **Solo aparece si el household usa más de una moneda** — "cantidad de monedas en uso" es
  uno de los flags de progresividad, y en un hogar mono-moneda esto no suma un elemento al
  presupuesto de ruido del keypad. Las opciones salen del uso real (monedas de las cuentas más las
  ya vistas en movimientos), no del catálogo, y sin banderas.
- **Línea de tasa debajo del monto, sin slider**: cuánto sale de la cuenta y a qué tasa. Es
  justamente el dato que hoy hay que ir a buscar afuera.
- **Dos ediciones, con el original fijo.** Tocar la tasa recalcula el monto que sale de la cuenta;
  tocar ese monto recalcula la tasa (`rateFromAmounts`). El monto original solo cambia editándolo a
  él: es el dato duro del ticket. `captureFxRateOverride` es un campo aparte de
  `counterFxRateOverride` a propósito — son las dos conversiones distintas, y en una transferencia
  cross-moneda pueden estar vivas a la vez; unificarlas es el defecto V9.
- **Una tasa escrita a mano vale incluso sin cotización del día.** Es un dato del usuario, no un 1
  inventado, que es lo único que `needs_fx` prohíbe.
- **Cambiar de cuenta o de moneda descarta la tasa tocada a mano**: el par ya no es el mismo, y
  dejarla puesta la aplicaría a otra conversión en silencio.

### Arreglado — "saldo insuficiente" sobre una cuenta con plata de sobra

`computeExpenseDebitAmount` devolvía el monto TIPEADO sin convertir y el llamador lo comparaba
contra `currentBalance`: 4.200 UYU contra un saldo en USD. Bloqueaba el guardado avisando saldo
insuficiente sobre una cuenta que tenía de sobra. Era alcanzable hoy por carga de voz ("gasté 4200
pesos" con una cuenta en dólares elegida); con el selector de moneda pasaba a ser el camino normal.

### Arreglado — editar un movimiento en otra moneda lo reinterpretaba

`EditTransactionFlow` cargaba el borrador con `transaction.currencyCode` (la moneda de la CUENTA) y
el monto ya convertido. Abrir un gasto de 4.200 UYU pagado en dólares y guardarlo sin tocar nada
reinterpretaba los USD 105 como si el usuario los hubiera tipeado, y `original_*` se perdía en
silencio. Ahora se reabre como se cargó —monto y moneda del ticket— con `originalRate` precargado
para que un guardado sin cambios no mueva la tasa (`fx_rate` se congela).

### Arreglado — la fila de demo "Cena en Buenos Aires"

Ponía `amount: 350_000n` con `currencyCode: "ARS"` sobre una cuenta en **UYU**: el defecto V9 en los
propios datos de ejemplo, que además restaba 3.500 del saldo como si fueran pesos uruguayos. Ahora
son 3.500 ARS en `original_*` sobre una fila en UYU sin cotización — exactamente lo que produce la
captura en ese caso, que es para lo que la fila existe.

### Arreglado — editar el monto dejaba todos los totales con el valor viejo

Encontrado probando en el navegador: la fila mostraba US$ 2,58 y el encabezado del día seguía
sumando 2,41. `updateTransactionFromDraft` solo recomputaba el bloque de FX si la tasa estaba sin
resolver (`existing.fxRate === null`), y de paso se salteaba `amount_base` — que no es una tasa,
es el producto `amount × fx_rate`. Así, editar guardaba el `amount` nuevo y dejaba el `amount_base`
viejo, y **todos** los agregados (total del día y del período, patrimonio neto, presupuestos,
análisis) seguían con el número anterior. El saldo de la cuenta sí quedaba bien —
`transactionsRepo.update` revierte los efectos viejos y aplica los nuevos— así que el desfase era
invisible salvo sumando las filas a mano.

Ahora se recalcula con **la misma tasa congelada**, sin volver a resolver ninguna cotización. La
regla de `CLAUDE.md` protege la tasa, no el derivado: un movimiento del pasado sigue valiendo lo que
valía, a la cotización que valía; lo que no puede pasar es que la fila diga una cosa y los totales
otra. Caso vecino contemplado: si el movimiento pasa a una cuenta en **otra** moneda, la tasa
congelada era de otro par y no aplica a esta conversión — ahí sí se re-resuelve, que no es
descongelar nada.

Los movimientos editados antes de este arreglo conservan su `amount_base` viejo: el fix corrige al
guardar, no repara lo ya guardado.

### Arreglado — "tipo de cambio usado" mostraba una conversión que nunca ocurrió

Un gasto de $10.000 pesos argentinos pagado con una cuenta en pesos argentinos mostraba
`1 USD = 1580,7 ARS`. Nadie cambió nada ahí: esa es la conversión a la moneda base, que existe para
poder sumar movimientos de cuentas en monedas distintas.

Esa tarjeta pasa a ser exclusivamente de la conversión **real** — cuando la moneda del gasto difiere
de la de la cuenta y el banco convirtió plata de verdad. La conversión a moneda base baja a una
caption bajo el héroe, junto al equivalente que ya se mostraba: sigue estando, porque está congelada
al momento del movimiento y es lo que hace auditables los totales, pero deja de presentarse como un
cambio que no hiciste.

**Excepción que se mantiene prominente:** si la conversión a moneda base está sin resolver, la
tarjeta vuelve con su botón. Ese movimiento queda excluido de todos los agregados hasta resolverlo —
no es decoración, es una acción pendiente, y esconderla dejaría los totales incompletos en silencio.

### Arreglado — el monto original se veía como un ingreso

`+$U 10.000,00` en verde, arriba de un `−US$ 240,96`. Se pasaba el monto crudo sin signo ni
polaridad. Es el mismo movimiento visto en otra moneda, así que lleva el mismo signo y la misma
polaridad que el héroe — y con eso vuelve a cumplir la regla de polaridad (fuera del home, lo
negativo va en texto neutro, nunca en verde ni en rojo).

### Arreglado — la línea de cuenta ocultaba la moneda de la cuenta

Con el chip de moneda distinto al de la cuenta, la línea decía solo "Itaú  UYU": no se sabía que
Itaú era una cuenta en dólares ni que UYU era la moneda del cobro. Ahora el orden es "moneda del
monto" (chip, pegado a la cifra que califica) y después "cuenta · su moneda". Son dos hechos
distintos y los dos hacen falta justo cuando se elige.

### Detalle de implementación

El nombre accesible del botón de cuenta sigue siendo `"<cuenta> · <moneda>"` aunque el código se
haya mudado al chip: es lo correcto para un lector de pantalla (qué cuenta y en qué moneda) y evita
romper los e2e que ubican ese botón sin depender de cuál sea la cuenta por defecto.

### Tests

Siete casos nuevos en `save-transaction.test.ts`: la conversión de captura con `original_*`, el
override ganándole a la tasa resuelta, el override valiendo sin ninguna cotización, el caso sin
nada (que guarda sin reinterpretar), y los tres de `computeExpenseDebitAmount` — incluido el que
cubre el bug del saldo insuficiente.

---

## [0.30.7] — 2026-08-09

### Nuevo — nombre e ícono del hogar editables, desde Grupo familiar en vez de Ajustes

`households.name` quedaba fijo en "Mi hogar" desde la creación y no tenía forma de diferenciar
un hogar de otro a simple vista. La primera versión de este cambio lo puso en Ajustes con un
ícono de lápiz aparte para abrir el editor — dos correcciones en el camino: Ajustes es el lugar
equivocado (es identidad del hogar, no una preferencia de formato, y con más de un household en
juego queda perdida ahí), y un ícono de lápiz de ~32px como único gatillo de edición viola el
mínimo de 44×44 de `CLAUDE.md` — en un teléfono real el tap fallaba y cascaba al `onClick` de la
fila entera (el switcher), leyéndose como "no es editable". Ahora la fila "Household name" de
`/family` (`FamilyPageContent.tsx`) abre el editor completo con solo tocarla — mismo patrón que
tags/payees y perfil, sin gatillo secundario — y el editor suma un `HouseholdIconPicker` (mismo
grid de 44px que `ProfileIconPicker`, set curado en `household-icons.ts`, sin emojis, íconos
Phosphor) guardado en `households.settings.icon` (jsonb existente, sin migración). Gateado a
`owner`/`admin` de punta a punta. Cambiar de hogar (para quien tiene más de uno) sigue en `/more`.

### Arreglado — "Exchange rates" era imposible de encontrar dentro de Ajustes

Vivía como una fila condicional (solo con más de una moneda en uso) enterrada en la sección
Datos de `/more/settings`, sin relación visual con el resto de las pantallas de dinero. Se movió
al grupo DINERO: en móvil, a `/more` antes de Presupuestos; en escritorio, al sidebar
(`buildDesktopNav()`, grupo `money`) en la misma posición. La condición de multi-moneda se
mantiene — no aparece si el hogar solo usa una.

---

## [0.30.6] — 2026-08-08

### Arreglado — la recuperación por chunk roto podía borrar la capacidad offline entera

`recoverFromStaleCache()` (`service-worker-register.tsx`, AC-16) borra TODO el Cache Storage y
recarga, y se disparaba ante cualquier error de carga de chunk sin mirar si había conexión. Con red
eso es una recuperación: se vuelve a bajar lo que falte. **Sin red es la destrucción de la única
copia que hay** — se va el precache, se va `/add`, y el reload aterriza en `/offline`. Es decir: la
app se autoinflige exactamente el estado que `CLAUDE.md` dice que nunca puede pasar, cargar un
movimiento no puede depender de internet.

Y el disparador coincide con el peor momento: `Failed to fetch dynamically imported module` es
justamente el error típico de estar sin conexión. Ahora, si `navigator.onLine` es falso, no se toca
nada y se registra el motivo en consola.

### Nuevo — la app avisa de una versión nueva al volver a primer plano

El navegador solo vuelve a pedir el script del service worker en una navegación real, y PERZE es
una SPA: cambiar de pestaña o abrir un movimiento son navegaciones blandas del router y no cuentan.
Resumir la PWA desde segundo plano tampoco. Consecuencia práctica: con la app viviendo en segundo
plano, una versión nueva podía tardar días en aparecer, y la única forma confiable de verla era
cerrar la app del todo y volver a abrirla — que fue exactamente lo que pasó al probar la v0.29.93 en
un celular.

Ahora se chequea al volver a primer plano (`visibilitychange`), con tres guardas:

- **Piso de dos horas** entre chequeos (`src/lib/pwa/update-check.ts`), para que cambiar de app diez
  veces seguidas no dispare diez requests. No es un valor conservador por las dudas: si hay versión
  nueva, instalarla baja el precache entero (~6,5 MB), y con datos móviles eso se nota. Encontrar la
  actualización rápido no es un objetivo del producto — quien la necesite ya mismo cierra la app y
  la vuelve a abrir, que es un camino que el usuario ya conoce.
- **Nada sin conexión**: un `registration.update()` offline solo puede fallar, y desde la v0.29.93 el
  fallo de registro se loguea, así que ese ruido taparía errores reales.
- **El toast solo se ofrece con red.** Aceptarlo dispara `SKIP_WAITING` → `controllerchange` →
  `reload()`, y una recarga sin conexión depende de que `/` esté en el cache de runtime (lo pone
  `pages-cache-warmup.tsx`, que puede no haber corrido). Si no está, tocar "actualizar" te manda a
  `/offline`. Se vuelve a ofrecer solo al reconectar, desde un listener de `online`.

El toast lleva `id: "sw-update"` porque `offerUpdate()` ahora se llama desde tres lugares (el
registro, `updatefound` y la reconexión) y si no se apilarían tres toasts idénticos y sin duración.

La marca de "último chequeo" vive en una variable de módulo, **no en `localStorage`**: solo tiene que
sobrevivir lo que viva el documento, y una recarga —lo único que la resetea— ya dispara el chequeo
del navegador por su cuenta. Una key persistida sería estado nuevo que limpiar en el logout a cambio
de nada.

### Decisión tomada, para que no la "arreglen" después

**El borrador de captura se pierde en una recarga, y se acepta.** `capture-draft-store` es un
`create()` de Zustand sin `persist`, así que aceptar la actualización con un monto a medio tipear lo
descarta. Son tres datos (monto, cuenta, categoría) y se vuelven a poner en segundos; persistirlo
tampoco es gratis, porque el store guarda un `bigint` (`counterFxRateOverride`) que JSON no
serializa. Si algún día se persiste, que sea por el caso real —Android matando la PWA en segundo
plano, que es mucho más frecuente— y no por este.

### Verificado en dispositivo

El flujo offline completo, probado en el celular con la v0.29.93: modo avión, cargar gastos, quedan
en cola, cerrar la app por completo, reabrir, cargar más gastos, restaurar la conexión y sincronizar
todo. Cierra el reporte que abrió esta serie de versiones.

### Tests

`src/lib/pwa/update-check.test.ts` — la decisión de chequear se extrajo a `shouldCheckForUpdate()`,
una función pura, para poder testearla sin montar React ni simular eventos: primer chequeo, dentro
del piso, justo en el límite, pasado el piso, y offline (que nunca chequea, ni siquiera la primera
vez).

---

## [0.30.5] — 2026-08-08

### Nuevo — sumar una cuenta al grupo familiar, con su historial

PR 5 (el último) del plan de multi-household (`necesito-hacerte-unas-consultas`) — hasta ahora
no había forma de que alguien con su propio household y movimientos se sumara a un grupo
familiar sin perder ese historial: aceptar una invitación solo daba de alta la membresía
(PR 3, household switcher), pero las cuentas se quedaban invisibles en el hogar personal.

- **Migración `20260808120000_move_accounts_to_household.sql`** — dos RPCs `SECURITY DEFINER`
  (`preflight_move_accounts` de solo lectura, `move_accounts_to_household` que ejecuta).
  Alcance real: solo `accounts`, `transactions` y los satélites que referencian una cuenta
  (`recurring_rules`, `goals`, `debts`) cambian de `household_id` — todo lo demás
  (`account_balance_snapshots`, `card_statements`, `transaction_splits/shares/tags`,
  `debt_schedule`) hereda por `EXISTS` sobre el padre y no se toca.
- **`enforce_immutable_columns()` gana una escapatoria acotada**: una variable de sesión
  transaccional que lleva el PAR exacto (household de origen, household de destino)
  autorizado por la RPC — no un flag suelto, así que no alcanza para mover una fila arbitraria
  a un household distinto del que la RPC ya validó. Verificado con un test explícito: un
  `UPDATE` directo fuera de la RPC sigue rechazado.
- **Categorías, payees, tags e instituciones se matchean por nombre o se clonan** — nunca se
  mueve la fila original (`categories_immutable`/etc. siguen protegiendo su `household_id`).
  Las categorías respetan la cadena de ancestros (padre antes que hijo). Devuelve cuántas
  entidades nuevas creó, para que la confirmación las muestre.
- **Precondiciones que fallan con el motivo exacto**: cuentas de todos los household distinto
  al de origen, sin permiso (dueño de las cuentas o admin del origen, y poder escribir en el
  destino), cuentas de inversión (`kind='broker'` o referenciadas por `portfolios`/`trades`),
  transferencias sin cerrar (hay que sumar las dos cuentas juntas), o movimientos ya
  liquidados entre miembros (`settlements`).
- **Monedas base distintas**: mismo criterio que `change_household_base_currency` (PR 4) —
  los movimientos ya resueltos se descartan a `pending`, nunca se recalculan; los que ya
  están en la moneda destino se resuelven gratis a identidad. Reescrito acá (no se llama a
  esa función) porque necesita estar scopeado al set de transacciones movidas, no al
  household entero.
- **UI**: `AccountDetailContent.tsx` gana "Sumar al grupo" (solo con el módulo `family`
  encendido y más de un household). Preflight antes de confirmar — la excepción a "reversible,
  no confirmable", igual que sacar a un miembro o cambiar la moneda base.
- pgTAP `27_move_accounts.sql` — 24 aserciones contra el proyecto remoto de desarrollo: camino
  feliz completo, las cuatro precondiciones que deben fallar, aislamiento cross-household, y
  que el trigger de inmutabilidad sigue protegiendo fuera de la RPC.
- **Fuera de alcance, a propósito**: mover portfolios/inversiones, mover varias cuentas de
  distintos households a la vez, seleccionar más de una cuenta desde la UI en un solo paso
  (hoy es una por una, con el error de transferencia guiando a sumar la otra), y deshacer.

## [0.30.4] — 2026-08-08

### Arreglado — cambiar la moneda base corrompía en silencio todo el histórico

PR 4 del plan de multi-household (`necesito-hacerte-unas-consultas`) — `Más → Ajustes → Moneda
base` reescribía `households.base_currency` con un `householdsRepo.update()` liso, sin tocar un
solo `amount_base`: todo lo histórico quedaba congelado contra la base VIEJA pero rotulado con
la nueva, y patrimonio/presupuestos/análisis empezaban a leer y mostrar esos números como si
fueran de la moneda nueva. Cero error visible. Es además el prerrequisito del caso cruzado de
"sumar una cuenta al grupo" cuando los dos hogares tienen bases distintas (PR 5).

- **Migración `20260808110000_change_base_currency_refx.sql`** — dos RPCs `SECURITY DEFINER`
  (`preflight_change_base_currency` de solo lectura, `change_household_base_currency` que
  ejecuta), ambas restringidas a `is_household_admin`. La regla cerrada es "un `fx_rate`
  resuelto nunca se recalcula" (CLAUDE.md), y `resolvePendingFx()` ya la hace cumplir al pie de
  la letra (se niega a pisar un `fxRate` no nulo) — así que la función no recalcula nada: los
  movimientos ya resueltos contra la base vieja se **descartan** a `pending` (nunca un valor
  inventado), entrando al mismo flujo de resolución que cualquier `needs_fx` legítimo (E8,
  manual). Única excepción, y no es una invención: un movimiento cuya moneda YA ES la base
  nueva tiene una conversión exacta y trivial (rate = 1) — alcanza incluso a uno que estaba
  `pending`, que se resuelve gratis. Alcance: `transactions` (+ `transaction_splits`/
  `transaction_shares`, tocados a mano porque ningún trigger existente cubre "el padre vuelve
  de resuelto a pending") y `settlements`. `trades`/`portfolios` quedan afuera a propósito:
  `portfolios.base_currency` es un campo propio, independiente del household.
- **`src/lib/repos/change-base-currency-repo.ts`** — va directo a Supabase, no por el outbox: la
  operación toca potencialmente miles de filas de golpe y `transaction_splits`/`shares` ni
  siquiera tienen espejo en Dexie. `apply()` fuerza un `pullFromRemote()` inmediato después de
  la RPC — sin eso, Dexie mostraría `fx_rate`/`amount_base` viejos hasta el próximo tick del
  sync loop.
- **UI**: el picker de moneda base ahora corre un preflight antes de aplicar — si hay algo real
  que cambia, confirma con los números reales (cuántos se resuelven solos, cuántos quedan
  pendientes de cotización) en vez de una advertencia genérica. Es la excepción a "reversible,
  no confirmable", igual que sacar a un miembro del hogar. Restringido a owner/admin, mismo
  criterio que "día de cierre".
- pgTAP `26_change_base_currency.sql` — 19 aserciones: identidad exacta, descarte a pending,
  propagación a hijos, aislamiento cross-household, y el permiso de admin.

## [0.30.3] — 2026-08-08

### Nuevo — household switcher

PR 3 del plan de multi-household (`necesito-hacerte-unas-consultas`) — hasta ahora la app era
efectivamente mono-household: `meta.currentHouseholdId` en Dexie no tenía ninguna UI para
cambiar, aunque el schema (RLS vía `current_households()`, PK compuesta de
`household_members`) siempre soportó que un usuario pertenezca a más de uno. Quien aceptaba una
invitación de grupo familiar teniendo su propio household quedaba con dos, veía uno, y el otro
desaparecía para siempre — hueco que la auditoría de aislamiento por household del PR 1 dejó
anotado.

- **`src/lib/repos/households-remote.ts`** — lista de TODOS los households del usuario, no solo
  el activo (Dexie no los tiene completos hasta que cada uno se hidrata). `households-repo.ts`
  suma `listLocal()` como fallback offline.
- **`HouseholdSwitcherSheet`**, compartido entre `/more` (arriba de todo, visible en mobile y
  desktop) y `/family` (junto a "Invitar" — el punto de entrada natural justo después de
  aceptar una invitación). Fuera del camino caliente a propósito: no vive en `/`, `/add` ni el
  tab bar, así que no toca la métrica de los 5 segundos. El switch nunca es accidental — tap
  explícito en una fila, ninguna otra superficie.
- El cambio en sí (`useSwitchHousehold`): hidrata el household destino solo si no está al día
  (mismo watermark que usa el pull incremental — evita re-bajar 11 tablas en cada switch),
  activa local y remoto, y limpia **todo** el cache de queries (`queryClient.clear()`, no
  invalidación selectiva) porque buena parte de las keys de la app no llevan `householdId`.
- `["households", "mine"]` se agrega a `NEVER_TOUCHED_BY_PULL` — no es una tabla que
  `pullFromRemote` sincronice.

## [0.30.2] — 2026-08-08

### Arreglado — la hidratación sin scope mezclaba households en el mismo Dexie

PR 2 del plan de multi-household (`necesito-hacerte-unas-consultas`): en `hydrateFromRemote()`,
el modo completo (sin `householdId`, el camino de `/onboarding/restore` en un dispositivo
nuevo) resolvía el household activo DESPUÉS de bajar las tablas hijas, y el helper `scoped()`
era un no-op mientras tanto — así que cuentas, movimientos, presupuestos y el resto de las diez
tablas hijas de TODOS los households del usuario se bajaban mezcladas a las mismas tablas de
Dexie, filtradas recién en cada query de pantalla. Es el prerrequisito directo del household
switcher: sin este fix, restaurar en un dispositivo nuevo con dos households ya dejaba el Dexie
local con ambos hogares entreverados.

`activeHouseholdId` se resuelve ahora antes de armar el filtro, y `scoped()` siempre filtra por
`household_id` — nunca no-op. La tabla `households` sigue sin scopear en modo completo (esa
lista completa es la que el switcher necesita); solo las tablas hijas quedan acotadas al
household activo. Los household_members de los hogares inactivos no quedan locales — no rompe
nada, `FamilyPageContent` ya los lee remoto.

## [0.30.1] — 2026-08-08

### Arreglado — endurecimiento de RLS: precios manuales de instrumentos, funciones de cron y `households`

Auditoría de aislamiento por household — encontró la única fuga real de lectura/escritura
cruzada del esquema, más tres endurecimientos que no filtran datos pero amplían la superficie de
ataque de más de lo necesario.

- **`price_snapshots` — fuga real.** `price_snapshots_select` era `USING (true)` desde que la
  tabla era solo dato de mercado global; `20260806090000_investment_prices_infra.sql` habilitó
  después precios manuales sobre instrumentos con `household_id` propio, y la policy de SELECT
  quedó abierta: cualquier autenticado leía la valuación manual que otro household cargó para un
  inmueble, un plazo fijo o una ON. `price_snapshots_manual_update` no tenía scope alguno —
  cualquiera podía reescribir el precio manual de cualquiera. Ambas policies quedan acotadas al
  household del instrumento (o `NULL` si es catálogo compartido).
- **9 funciones de cron `SECURITY DEFINER` sin `REVOKE`.** `materialize_recurring_transactions`,
  `dispatch_due_notifications`, `close_overdue_card_statements`, `purge_audit_log`,
  `prune_push_subscriptions`, `compute_fx_monthly_averages` y los tres `trigger_daily_*_sync`
  eran invocables por cualquier `authenticated` vía PostgREST y corren sobre todos los
  households. Ninguna filtra datos (todas devuelven `void`), pero cualquiera podía dispararlas.
  `REVOKE EXECUTE FROM PUBLIC, anon, authenticated` — pg_cron sigue funcionando porque los jobs
  corren como el rol que los agendó (el dueño), mismo patrón ya aplicado a
  `open_card_statements()`.
- **`households.created_by` mutable.** `households` no estaba en ninguno de los 21 triggers de
  `20260801130000_immutability_triggers.sql`. Se agrega `households_immutable` sobre `id` y
  `created_by` — `base_currency` queda deliberadamente afuera, porque cambiarla es una función
  real de producto (pendiente de su propia RPC de re-resolución de FX, no de un bloqueo).
- **`send-push` y el reenvío de invitación por mail no filtraban `status='active'`.** Un miembro
  removido (`'former'`) seguía pasando la autorización y podía mandar push al household del que
  lo echaron, o los destinatarios incluían miembros removidos/invitados. Mismo hueco en
  `api/emails/invite`. Se agrega el filtro en los tres puntos — el precedente correcto ya
  existía en `notify-invite-accepted`.
- **`16_investments_rls.sql` estaba en rojo.** Su última aserción decía "ningún autenticado
  puede insertar en `price_snapshots`", invariante que `20260806090000` eliminó. Reescrito con
  las aserciones reales: un autenticado puede cargar un precio manual sobre un instrumento
  visible, no puede con un `provider` real, y (nuevo, cubre el fix de arriba) no puede leer ni
  escribir el precio manual de un instrumento privado de otro household.

## [0.30.0] — 2026-08-08

### Arreglado — inversiones cuentan en el flujo de caja del período, tarjetas fuera de la liquidación de trades

Reportado por el usuario contra una captura de `/transactions`: dos operaciones de inversión
listadas en el día, y la tira de arriba mostrando `INGRESOS US$ 0,00 · GASTOS US$ 0,00 · BALANCE
+US$ 0,00`. El comentario de cabecera de `supabase/migrations/20260808000000_investing_transactions.sql`
declaraba esa exclusión a propósito (`investing` sumado a la lista de `transfer`/`adjustment`
porque comprar un activo no es consumo) — **esa decisión queda revertida**. El SQL no se toca (es
append-only y ya está pusheado); esto es una corrección de la capa de agregación, no del schema.

Comprar o vender un instrumento es plata real que sale o entra de la misma cuenta que financia el
resto del mes: si en agosto entraron US$ 3.000 y se consumieron todos, no hay con qué invertir, y
un agregado que no lo refleje muestra una liquidez que no existe. Pero sigue sin ser consumo, así
que la distinción no desaparece — se separan dos preguntas que antes respondía la misma variable
`kind`: ¿movió liquidez? (sí, incluida la inversión) vs. ¿fue consumo? (no).

- **Nuevo helper canónico `src/lib/analytics/cash-flow.ts`** (`classifyCashFlow`,
  `classifyConsumption`, `cashFlowNetBase`) — el único lugar que traduce `kind` a inflow/outflow.
  Reemplaza 12+ reimplementaciones inline del mismo `if (kind === "expense") ... else ...`, que es
  la causa raíz de tres bugs reales que aparecieron al auditar el código:
  - `period-summary.ts` metía `investing` en el `else` → sumaba a **ingresos**, y como el monto es
    negativo en una compra, *restaba* de los ingresos.
  - `analytics/net-worth/page.tsx` lo contaba como **gasto** con el signo invertido (doble error).
  - `transactions/history/page.tsx` lo descartaba en silencio del neto mensual y no lo contaba en
    `excluded` tampoco.
- **Agregados que ahora incluyen inversión** (vía `classifyCashFlow`): la tira de período y el
  total del día en `/transactions`, `period-summary.ts`, `money-flow.ts` (con nodo propio "Inversión"
  en el Sankey, sin caer en la categoría `__none`), `weekly-summary.ts`, `wrapped.ts`, el sparkline
  de 14 días y los totales del período del home.
- **Agregados que siguen siendo solo consumo** (vía `classifyConsumption`, sin cambio de
  comportamiento, migrados por consistencia): `budget-progress.ts`, el mapa de calor del calendario
  (`calendar-scope.ts`), gasto por categoría (`analytics/categories/page.tsx`).
- **Rename acotado "Gastos" → "Egresos"**, solo donde ahora se suma consumo + inversión
  (`transactions.list.outflows`, `home.outflowThisPeriod`) — presupuestos, categorías y el mapa de
  calor siguen diciendo "Gastos" porque siguen midiendo solo consumo.
- **Filtro nuevo "Inversiones"** en `/transactions` (`MovementsFiltersSheet`, `KindFilter`), con su
  whitelist de deep-link `?kind=investing`.
- **Tarjetas de crédito excluidas de la liquidación de un trade** — reportado en el mismo mensaje:
  los pickers de `trades/new` y `trades/[tradeId]/edit` listaban todas las cuentas sin filtrar, ni
  siquiera las archivadas. Nuevo `tradeSettlementAccounts()` en `card-cycle.ts` (reusa
  `isCreditCardAccount`, mismo patrón que `cardPaymentSources`), más una guarda en la capa lógica
  (`SettlementError` en `create-settlement-transaction.ts`, mismo criterio que `PayCardError`) para
  que `tradesRepo.create` no pueda aceptar una tarjeta aunque alguien se salte la UI. Un trade viejo
  que ya apunta a una tarjeta mantiene esa cuenta visible al editar (no se puede volver a elegir una
  tarjeta, pero tampoco queda en un callejón sin salida) con aviso explícito.

Suite completa 1021/1021, `pnpm lint` y `pnpm build` limpios. El e2e nuevo
(`e2e/investing-in-period-totals.spec.ts`) queda con `skip`, mismo motivo que los otros dos tests de
inversiones existentes: los repos de inversiones pegan directo a Supabase sin Dexie/outbox, así que
`/investments` no tiene camino de demo — confirmado corriendo el test contra el dev server.

## [0.29.93] — 2026-08-08

### Arreglado — en producción no había service worker, y nada lo avisaba

Al probar la v0.29.92 en el celular no apareció el toast de "nueva versión". El toast no estaba
roto: no tenía nada que anunciar. `GET https://perze.tortolani.cc/serwist/sw.js` devolvía **500**,
y los logs de runtime de Vercel daban la causa exacta:

```text
Error: Cannot find module '/var/task/node_modules/next/dist/server/config.js'
  imported from /var/task/.next/server/chunks/[root-of-the-server]__02zbz1n._.js
  code: 'ERR_MODULE_NOT_FOUND'
```

La cadena completa, que tiene tres eslabones y ninguno falla ruidosamente:

1. **`cacheComponents: true` ignora `export const dynamic = "force-static"`.** La route handler de
   `@serwist/turbopack` la declaraba justamente para prerenderizarse en el build. Se verificó
   quitando el flag y rebuildeando: sin él la ruta sale como `● /serwist/[path]` con
   `/serwist/sw.js` y `/serwist/sw.js.map` como archivos estáticos; con él sale como `ƒ`. Next no
   emite ninguna advertencia.
2. **Como función, la ruta recompila el worker en cada cold start**, y para eso `@serwist/turbopack`
   hace `import("next/dist/server/config.js")` marcado `/* webpackIgnore: true */` — invisible para
   el tracer, así que nunca entra al bundle de la función. Y no es solo ese módulo: cargar la
   config de Next implica leer `next.config.ts` y sus imports dentro de la lambda.
3. **`navigator.serviceWorker.register()` rechazaba y el `.catch()` se lo tragaba en silencio**, con
   un comentario que lo justificaba para el caso "sin red en el primer registro". O sea: cero
   precache, cero fallback offline, cero PWA — y la única señal externa era "offline no anda".

**El arreglo: el service worker vuelve a ser un artefacto estático del build.** Nuevo
`scripts/build-sw.mjs`, encadenado al script `build` (`next build && node scripts/build-sw.mjs`),
que arma el manifest con `getManifest()` de `@serwist/build` y bundlea `src/app/sw.ts` con esbuild
a `public/sw.js`. Reproduce exactamente lo que hacía el wrapper —mismos globs sobre
`.next/static/**` y `public/**`, mismo `dontCacheBustURLsMatching`, mismas transformaciones de URL,
mismas entradas adicionales `/offline` y `/add`— y el archivo generado sale idéntico byte a byte
al que producía la ruta (54.602 bytes, 193 entradas). Se elimina `src/app/serwist/[path]/route.ts`
y el registro pasa a `/sw.js`.

**Lo que se evaluó y se descartó:** sacar `cacheComponents`. Arregla la ruta, pero se midió el
costo — 108 rutas pierden su shell prerenderizado (`◐` → `ƒ`). No se paga eso por un archivo.

Cambios de acompañamiento, cada uno tapando un agujero que este mismo bug dejó ver:

- **`sw.js` y `sw.js.map` excluidos del matcher de `proxy.ts`.** Sin eso el proxy trata al worker
  como una navegación: sin sesión devuelve 307 a `/onboarding`, o sea HTML donde el navegador
  espera JavaScript, y el registro vuelve a fallar. Mismo modo de falla, otra puerta.
- **El fallo de registro ahora hace `console.error`.** No le sirve al usuario, pero es la
  diferencia entre diagnosticarlo abriendo la consola y no encontrarlo nunca.
- **Se desregistra el service worker viejo de `/serwist/sw.js`** si quedó alguno de una corrida
  local: dos registros con scope `/` se pisan.
- **`public/sw.js` y `public/sw.js.map` van al `.gitignore`** — son artefactos de build.
- **Nota en `next.config.ts`** sobre que `cacheComponents` anula `force-static` en silencio, al
  lado del flag, para que el próximo que necesite prerenderizar algo no pierda una tarde.
- `@serwist/turbopack` queda solo como `devDependency`, por su `defaultCache`; se deja de usar su
  `withSerwist` y su route handler. Se agrega `@serwist/build` como dependencia directa (era
  transitiva, y pnpm no la expone).

### Pendiente de verificar en el deploy

Que Vercel recoja `public/sw.js` cuando lo escribe un paso posterior a `next build` dentro del
mismo comando. Se intentó validar local con `vercel build` —que produce el Build Output API exacto
que se despliega— pero falla con `Failed to collect page data for /robots.txt`, un problema del
build del CLI y no del código (`pnpm build` pasa limpio). Se verifica curleando `/sw.js` en
producción apenas termine el deploy; el riesgo de intentarlo es nulo, porque hoy no hay service
worker en producción de todas formas.

---

## [0.29.92] — 2026-08-08

### Arreglado — cargar un movimiento sin conexión, con la PWA cerrada, de verdad

Reporte: "con la app instalada, sin internet y después de cerrarla del todo, no puedo cargar un
gasto". La auditoría encontró que la mitad del camino ya estaba construida —`/add` no hace un solo
fetch a Supabase para renderizar (household, cuentas, categorías y tags salen de Dexie), y D78 ya
precacheaba `/add`— pero cinco defectos rompían la cadena, y el más grave no era de PWA sino de
identidad.

- **La identidad se degradaba sin red (el que causaba el síntoma).** `useCurrentUserId()` corría
  `getUser()` en paralelo y, ante cualquier `error`, escribía `null` en el cache — y offline
  `getUser()` falla SIEMPRE (`AuthRetryableFetchError`). Peor: con el access token vencido (o sea,
  cualquier arranque en frío al día siguiente) `getSession()` intenta refrescar, falla y también
  devuelve `null`; se verificó en `@supabase/auth-js@2.111.0`, que solo preserva la sesión si
  `expires_at * 1000 > Date.now()`. La cadena resultante era: `userId = null` → `DbOwnerSync` deja
  activa la base Dexie anónima (vacía) en vez de `perze-<uid>` → sin household → `OnboardingGate`
  redirige a `/onboarding` → esa ruta no está precacheada → el service worker sirve `/offline`.
  Ahora un error de red no es un veredicto (`isAuthRetryableFetchError` **o**
  `navigator.onLine === false` → no se toca el cache), y cuando `getSession()` devuelve `null` se
  cae al nuevo `src/lib/auth/persisted-session.ts`, que lee el `user.id` de la cookie
  `sb-<ref>-auth-token` que `@supabase/ssr` ya escribe. Se eligió la cookie y **no** una key nueva
  de localStorage a propósito: un espejo de la identidad es una segunda fuente de verdad que se
  desincroniza (un `signOut()` que olvide limpiarla, un navegador que borre cookies pero no
  localStorage); la cookie *es* la credencial, así que identidad y credencial viven o mueren
  juntas. No amplía ningún acceso: RLS sigue exigiendo `auth.uid()` real por fila.
- **El precache estaba envenenado.** El service worker se instala en la primera visita, que es
  `/start` o `/onboarding`, o sea SIN sesión. `proxy.ts` redirigía `/add` y `/` a `/onboarding`, y
  `PrecacheStrategy.copyRedirectedCacheableResponsesPlugin` copia las respuestas redirigidas *a
  propósito*: el HTML de onboarding quedaba guardado **bajo la clave `/add`**, y `PrecacheRoute`
  —que se registra antes que todo `runtimeCaching`— lo servía cache-first, por encima de la red,
  hasta el próximo deploy. No se puede filtrar desde el service worker: si un `cacheWillUpdate`
  rechaza la respuesta, `_handleInstall` tira `bad-precaching-response` y falla la instalación
  entera. La única salida es que el servidor no redirija, así que `/add` pasa a `PUBLIC_PREFIXES`
  (`lib/auth/public-paths.ts`) — es `"use client"` sin un solo dato de servidor, y `CLAUDE.md` ya
  declara la captura pre-auth. Se verificó en un build real: antes `/add` daba 307, ahora 200.
- **`/` sale del precache y se reemplaza por un warm-up.** `/` no puede ser público (sin sesión el
  proxy lo manda a `/start`, y eso es producto), así que tampoco puede precachearse honestamente:
  guardaría la landing bajo la clave del home. Se saca de `additionalPrecacheEntries` y en su lugar
  `src/components/pages-cache-warmup.tsx` le manda `WARM_HOME` al service worker una vez por carga,
  ya con sesión y con red; el SW lo resuelve con la misma instancia de `NetworkFirst` que usa para
  navegaciones, así que hereda `DISCARD_REDIRECTS` sin repetir la regla. Se hace dentro del SW
  porque el nombre real del cache lleva prefijo y sufijo de Serwist (`serwist-pages-<scope>`).
- **El share target no matcheaba el precache.** `PrecacheRoute` ignora por defecto solo `utm_*` y
  `fbclid`, así que `/add?title=…&note=…&url=…` no encontraba la entrada `/add` y caía al runtime →
  offline, miss → `/offline`. Se agrega `precacheOptions.ignoreURLParametersMatching` en `sw.ts`
  con los parámetros del `share_target` más `prefill*`. Los dos defaults hay que repetirlos: pasar
  la opción reemplaza el default, no lo extiende.
- **`/add` exento de `OnboardingGate`, con guard propio.** El gate redirige incondicionalmente, y
  esa política es la correcta para las otras 40 pantallas pero no para la captura: sin red, mandar
  a `/onboarding` termina en `/offline`. El guard nuevo vive en `src/app/add/page.tsx` y es
  asimétrico — con red redirige igual que antes; sin red muestra un estado explicativo. La
  duplicación de la tríada del gate es deliberada y está comentada: meter `navigator.onLine` dentro
  del gate lo aplicaría a toda la app.

### Mejorado — `/offline` deja de ser un callejón sin salida

Pasa a client component con dos acciones: **"Cargar un movimiento"** como primaria (navegación
dura a `/add`, no `router.push` — un push blando pediría el payload RSC y esperaría los 3 s de
`networkTimeoutSeconds` antes de caer al fallback MPA; la dura pega directo contra `PrecacheRoute`)
y "Recargar la app" como secundaria. Debajo del primario, la caption de que el movimiento queda en
cola. Es el único lugar donde ese aviso va *antes* de guardar: dentro de la captura ya lo da el
toast `capture.savedOffline` después del hecho, y un banner permanente ahí gastaría presupuesto de
ruido en la pantalla donde menos sobra, además de sembrar la duda de si guardar funciona.

### Arreglado — el household de demo no podía guardar un gasto

Destapado al volverse determinista la resolución de la cuenta por defecto. Los 34 gastos
verosímiles del seed reparten ~$U 3.200 entre las tres cuentas de liquidez, pero "Efectivo" abría
en $U 800 y "Mercado Pago" en $U 3.500: las dos terminaban en negativo apenas corría el seed. Como
"Efectivo" es la cuenta por defecto de la captura y `CaptureFlow` bloquea el guardado con "Saldo
insuficiente" en cuentas de liquidez, quien entraba al demo, tocaba "+" y tipeaba un monto no podía
guardar nada. Saldos iniciales a $U 8.000 y $U 9.000. Esto explica además por qué
`e2e/expense-2-taps.spec.ts` venía fallando de forma intermitente.

### Tests

- `src/lib/auth/persisted-session.test.ts` — cookie única, cookie chunked **llegando desordenada**
  (el caso que se rompe si se concatena por orden de aparición en `document.cookie`), corte en el
  primer índice faltante, base64 corrupto, JSON sin `user.id`, y cookie de otro proyecto.
- `src/hooks/use-current-user.test.tsx` — un test por renglón de la matriz de estados. El de
  "sesión `null` + cookie + `AuthRetryableFetchError` → uid" es el de regresión del bug reportado.
  Los mocks de `getUser()` resuelven en un macrotask a propósito: un `mockResolvedValue` resuelve
  en el microtask siguiente y le gana a la escritura en cache de React Query, así que los tests
  medían la carrera del mock en vez del comportamiento real.
- `e2e/pwa-offline-add.spec.ts` + proyecto `mobile-chromium-pwa` en `playwright.config.ts`, con un
  segundo `webServer` que corre `next build && next start`. Es obligatorio: en dev el service
  worker no se registra, y la escotilla `NEXT_PUBLIC_ENABLE_SW_IN_DEV=1` probaría el bug de dev
  (Turbopack renombra los chunks en cada arranque), no el fix. Cuatro casos: arranque en frío sin
  red, share target sin red, guardar offline y que sobreviva a otro arranque, y que `/offline` no
  vuelva sobre sí misma. Se verificó que el del share target **falla** si se revierte
  `ignoreURLParametersMatching`, o sea que no es un assert vacío.

### Pendiente, para abrir aparte

- La fila de demo "Cena en Buenos Aires" pone `amount: 350_000n` con `currencyCode: "ARS"` sobre
  una cuenta **UYU**. `CLAUDE.md` cierra que `amount`/`currency_code` van siempre en la moneda de
  la cuenta y que lo extranjero va en `original_amount`/`original_currency`. No se tocó acá para no
  cambiar en el mismo release cuáles datos de demo existen, pero es una violación de invariante.
- `signOut()` hace `getDb().delete()` incondicional asumiendo que el caller ya consultó
  `countUnsyncedChanges()`. Con este cambio la ventana de "hay cosas en el outbox" se ensancha
  mucho (todo lo cargado offline con token vencido): hay que verificar que la pantalla que dispara
  el logout de verdad lo consulte antes de confirmar.
- Cuatro e2e siguen en rojo y ya lo estaban antes de esta rama (`expense-foreign-currency`,
  `offline-no-duplicates`, `onboarding-first-expense` y el "borrar un movimiento" de
  `navigation-replace`) — se verificó corriéndolos contra el commit base.

---

## [0.29.91] — 2026-08-08

### Arreglado — saneamiento de los stores persistidos: versión/migración, TTL de precios y logout

Revisando `localStorage` en DevTools surgió la pregunta de si convenía unificar las 16 keys
(`perze-*` y `perze:*`) por dominio. La respuesta quedó documentada en el plan de esta rama: no,
porque 11 de esas keys son el `name` de un `persist()` de Zustand y la granularidad la impone el
store, no una decisión de diseño — unificarlas obligaría a fusionar stores con consumidores
disjuntos o a reescribir el storage sobre un engine propio, y además empeoraría el costo real:
`perze-instrument-prices` se reescribe cada 5–20 minutos, y meterlo en la misma key que los
ajustes reserializaría preferencias que casi nunca cambian en cada refresh de precios. Lo que la
revisión sí destapó, y que este release corrige, son cuatro defectos reales:

- **Fuga de precios entre cuentas.** `perze-instrument-prices` no se limpiaba en el logout
  (`sign-out.ts`): los últimos precios vistos por un usuario sobrevivían al login del siguiente en
  el mismo navegador. Ahora se limpia junto con el resto del estado de cuenta, igual que
  `perze:pendingInvite` (un código de invitación de otra persona colgado del navegador).
- **Crecimiento sin techo.** `setPrices` hacía merge y nunca podaba — un precio con `asOf` de
  meses atrás se seguía mostrando como "último conocido", justo el tipo de número engañoso que el
  store (D36) existe para evitar. Se agrega `prunePrices()`: descarta toda entrada más vieja que
  `PRICE_CACHE_MAX_AGE_DAYS` (30 días) o con `asOf` no parseable, tanto al escribir como al
  rehidratar.
- **Cero `version`/`migrate` en los 11 stores de Zustand persistidos.** Sin ellos, el día que
  cambiara la forma de un draft o de una preferencia, una PWA ya instalada iba a rehidratar una
  forma vieja sin fallar ruidosamente — el modo de falla más caro de este proyecto. Se agrega
  `src/lib/stores/persist-sanitize.ts`, que generaliza el saneamiento defensivo que ya existía en
  `getStoredBackdropPreference()`: cada store bumpea a `version: 1` con un `sanitize()` propio que
  valida su forma y cae a defaults explícitos ante un valor corrupto. `pin-store` es el caso
  especial: `pinHash`/`pinSalt` no se regeneran ahí —son datos opacos con su propia migración
  legacy adentro de `verify()`— solo se valida que sean `string | null`.
- **Dos convenciones de nombre conviviendo.** `perze:sawWelcome` → `perze-saw-welcome` y
  `perze:pendingInvite` → `perze-pending-invite` (con trasvase automático desde el nombre viejo, una
  sola vez, para no perder el flag ni una invitación a mitad de un signup); `perze:pinUnlocked` →
  `perze-pin-unlocked` y `perze:chunkRecovery` → `perze-chunk-recovery` (sin trasvase: son
  `sessionStorage` de vida corta, el peor caso es un desbloqueo de más).

Suite completa 989/989, `pnpm lint` y `pnpm build` limpios. Verificación manual del riesgo real del
bump de versión (que un usuario instalado no pierda PIN/ajustes/scope al pasar de `version: 0` a
`1`) documentada en el plan de la rama.

## [0.29.90] — 2026-08-08

### Arreglado — los 2 tests de `/api/prices` que caducaban con el calendario

Los fixtures de `src/app/api/prices/route.test.ts` declaraban el snapshot con `as_of:
"2026-08-06"` literal, que era "hoy" cuando se escribieron. La ruta decide si un snapshot es de
hoy comparándolo contra el reloj real, así que desde el 7 de agosto el snapshot dejó de contar
como cache: el test del cache del mismo proveedor veía la llamada a la API que esperaba no ver, y
el del instrumento sin proveedor recibía `isStale: true`.

Se ancla el reloj en vez de seguirlo — `vi.useFakeTimers({ toFake: ["Date"], now:
"2026-08-06T12:00:00Z" })` en un `beforeAll`, con los fixtures colgados de la misma constante
`FIXTURE_TODAY`. Seguir la fecha real (`as_of: todayIso()`) también daba verde, pero deja el test
sin fecha fija que aserta y vuelve a acoplarlo al reloj de la corrida. Dos detalles del anclaje:
se falsea **solo `Date`** —con los timers completos falseados cualquier `await` sobre la cola de
macrotareas quedaría colgado, el problema ya anotado en `outbox.test.ts`— y el ancla es mediodía
UTC, para que el día calendario sea el mismo en cualquier huso (verificado corriendo la suite con
`TZ=Pacific/Kiritimati` y `TZ=Pacific/Midway`).

`route.ts` **no se tocó**: su `serverTodayIso()` con `toISOString().slice(0, 10)` no es el bug de
huso que `CLAUDE.md` prohíbe, es la misma decisión deliberada que documenta `/api/fx/route.ts` —
corre en el servidor, sin conocer la zona del usuario, y responde una pregunta de fecha de
mercado, no de calendario personal. Usar la zona del proceso servidor ahí sería tan arbitrario
como UTC.

Suite completa 965/965. `docs/pendiente-tests-api-prices.md` se elimina: era la nota de este
pendiente y queda cerrada acá (la referencia en la entrada de 0.29.89 apunta a un archivo que ya
no existe, a propósito — esa entrada es el registro de lo que pasó en ese release).

## [0.29.89] — 2026-08-08

### Arreglado — saldos divergentes entre dispositivos por outbox atascado, y descarte de entradas

Causa raíz de la divergencia reportada (saldos distintos en el celular vs localhost contra el
mismo backend): el guard que protege el `currentBalance` optimista durante el pull
(`hasPendingOutboxFor`) era un booleano por household completo y contaba también entradas
terminales (`conflict`/`dead`), que nunca se resuelven solas — una sola entrada atascada
congelaba el saldo local de TODAS las cuentas del household en ese dispositivo, indefinidamente.
Ahora `blockingAccountIds()` (`pull.ts`) bloquea solo las cuentas afectadas por entradas ACTIVAS
(`pending`/`syncing`/`failed`), uniendo los payloads de todas las entradas de cada entidad para
cubrir también la edición que mueve un movimiento de una cuenta a otra.

El resto de la cadena, salido del fix más una revisión multi-agente (`/code-review` high, 10
hallazgos confirmados, todos aplicados):

- `keepLocal()`/`keepServer()` limpian la entrada `conflict` original del outbox
  (`outbox.clearConflict`) en la misma transacción Dexie — antes quedaba huérfana para siempre.
  `keepServer()` además revierte el efecto optimista local y adopta la fila del servidor con su
  delta de saldo (`discardLocal` + `adoptServerRow`): el `put` directo dejaba la cuenta desfasada
  por el delta de la edición hasta el próximo pull (offline: indefinidamente).
- Descarte manual en Más → Estado de sincronización: botón "Descartar" para
  `failed`/`dead`/`conflict`, "Reintentar" extendido a `failed`. `discardOutboxEntry()` (nuevo
  `outbox-actions.ts`, módulo aparte para no ciclar imports con `transactions-repo`): claim
  atómico que aborta si el sync-worker ya tomó la entrada, descarta TODAS las entradas hermanas
  de la entidad (una `pending` sobreviviente re-empujaría lo descartado), revierte el saldo
  optimista, re-adopta la versión del servidor (fetch puntual, porque el watermark ya pasó su
  `updated_at`; sin red cae al `serverPayload` del conflicto) y borra la fila espejo de
  `db.conflicts`. El toast ofrece "Deshacer" 5 s con snapshot completo (fila local + efecto de
  saldo + entradas + conflictos) — reversible, no confirmable.
- Al pasar una entrada a `dead`, la transacción local se marca `syncState: 'rejected'` — la
  lista ya renderiza `syncIssue`, así "fila visible pero saldo que no la cuenta" queda
  señalizado en vez de mudo.
- FX entre dispositivos: `fxRepo.syncFromServer()` corre en cada `pullFromRemote()`
  (best-effort) — overrides y preferencia blue/CCL se propagan sin pasar por `/currencies`. Un
  push de override que falló sin red queda anotado en `db.meta` y se re-empuja en el próximo
  pull, sin que el pull pise el valor local más nuevo (mismo tratamiento para borrar un override
  offline).
- FX intradía: `resolve({ liveRecalc: true })` en los agregados en vivo (`useNetWorth`,
  `useNetWorthInCurrency`, valor y tendencia de investing, allocation) revalida contra `/api/fx`
  una cotización de hoy con más de 15 min — con `AbortSignal.timeout` (4 s en ese camino, 10 s
  en el resto) y cooldown de 15 min por par si el proveedor no resuelve, para no colgar el
  patrimonio neto en una red muerta ni repetir el round-trip en cada recálculo. El camino de
  captura (rate congelado) no cambia.
- Bug preexistente corregido en `resolve()`: tras un refetch, el record fresco con la misma
  identidad (`asOf`+`provider`+`quoteKind`) que uno cacheado ahora lo REEMPLAZA en la resolución
  devuelta — antes el viejo ganaba el empate y el caller recibía el rate desactualizado aunque
  Dexie ya tuviera el corregido (afectaba también al botón "Actualizar" de E6).
- Tests: 7 nuevos (`outbox-actions.test.ts`: descarte de insert/update dead, sin fila remota,
  conflicto + espejo, claim vs `syncing`, hermanas, deshacer; `fx-repo.test.ts`: TTL revalida /
  cache fresco / captura intacta). Suite 963/965 — las 2 que fallan son de `/api/prices`,
  preexistentes y ajenas a este cambio: fechas hardcodeadas en los fixtures, documentado en
  `docs/pendiente-tests-api-prices.md` para resolver aparte.

## [0.29.88] — 2026-08-08

### Arreglado — contenido pegado al borde inferior en `/start` y `/about`

El `paddingBottom` del `ScreenShell` (`calc(var(--screen-padding) + env(safe-area-inset-bottom))`)
solo se aplica al borde de SU PROPIA caja. Con `height` fijo (`calc(100svh - var(--safe-top))`,
el fix de doble-scroll de v0.29.87) y contenido que excede esa altura —el caso de `/about`, con
4 features + el bloque de privacidad—, ese padding queda en el medio del documento, no después
del contenido real: el botón/footer terminaban pegados al borde real de la pantalla sin aire.
Se movió `paddingBottom: calc(8px + env(safe-area-inset-bottom))` al ÚLTIMO hijo real (el bloque
del CTA) en las dos pantallas — ahí el aire está garantizado exista o no overflow. En `/start`
además se subió el padding del `ScreenShell` de `--screen-padding` (20px) a 32px fijos, más
generoso para la zona del pulgar.

## [0.29.87] — 2026-08-08

### Agregado — demos animadas en los 3 slides de onboarding (A1)

Los tres slides de `onboarding/welcome` (`docs/design/bloque-a-onboarding.html` marca cada card
como "Demo de X en loop, 3 s") mostraban un placeholder de texto en vez del demo. Nuevo archivo
`src/app/onboarding/welcome/OnboardingDemos.tsx` con tres componentes decorativos, `aria-hidden`
en bloque (lo que cuenta ya está en título/subtítulo, en texto real): `KeypadDemo` tipea un monto
dígito a dígito y "guarda"; `CurrencyDemo` resalta tres cuentas en monedas distintas; `ModulesDemo`
prende los switches de módulos opcionales uno a uno. Recrean el lenguaje visual de
`Keypad`/`CurrencyChip`/`Switch` con marcado propio, no los componentes interactivos — un
`<button>` real dentro de un loop que nadie puede tocar sería un trap de foco.

Bug real encontrado y corregido en el camino: Motion (`animate={{backgroundColor: ...}}`) no
sabe interpolar entre dos strings `var(--token)` — la primera vez que lo intenta se queda pegado
en el último valor que sí pudo aplicar (una tecla del keypad quedaba violeta para siempre). Los
tres demos cambiaron a `transition` CSS plano para color/box-shadow, mismo patrón que ya usaba
`KeypadKey`; `Motion` queda solo para transforms numéricos reales (`x`, `scale`, `opacity`).

3 keys nuevas de i18n (`onboarding.welcome.demoSaved`, `.demoAccounts.{salary,savings,trip}`) en
`es`/`en`/`pt` — los labels de módulos reusan `morePage.budgets/goals/family` y `nav.investments`
en vez de duplicarlos.

### Arreglado — doble scroll en `/start`

`ScreenShell` ya pone `min-height: 100svh` en su wrapper, y `body` (`globals.css`) lo vuelve a
poner globalmente — el `style` de `/start` sumaba una TERCERA capa independiente del mismo
`minHeight: 100svh` en el div interno. Tres cálculos de `100svh` recalculando por separado en
cada resize (la barra de Safari mobile se esconde/aparece) es la receta del "doble scroll" que
se sentía en el celular. Cambiado a `height: calc(100svh - var(--safe-top))` (definido, no un
mínimo sin techo) — mismo patrón ya probado en `onboarding/welcome/page.tsx`, que lo documenta
en un comentario largo por la misma razón.

### Cambiado — `/about` unificada al mismo lenguaje visual que `/start`

Era un bloque de texto centrado; ahora comparte la maqueta editorial de `/start` (dot backdrop,
`ZMark` de fondo, hero alineado a la izquierda, CTA anclado a los últimos 200px). Los 4 features
y el bloque de privacidad pasan a lista numerada con hairlines. Sin cifra héroe propia (el "< 5 s"
queda exclusivo de `/start`). Mismo fix de `height` que `/start` para el scroll.

## [0.29.86] — 2026-08-08

### Arreglado — badge de filtros activos en movimientos contaba el default

`countActiveFilters` (`src/features/movements/MovementsFiltersSheet.tsx`) comparaba el preset de
fecha contra `"all"`, así que el default `"this-month"` (fijado en `defaultMovementsFilters()`)
ya venía contando como filtro activo apenas se abría la pantalla — el badge verde se prendía sin
que el usuario tocara nada. Ahora compara contra `"this-month"`: el badge queda apagado en el
estado por defecto y se enciende recién al elegir cualquier otro preset, incluido "Todo".

De paso, reordena `DATE_PRESETS` en el sheet: "Este mes" pasa a ser la primera opción (coincide
con el default) y "Todo" queda última.

## [0.29.85] — 2026-08-08

### Cambiado — rediseño de `/start` (landing pública)

La landing (`src/app/start/page.tsx`) tenía un layout genérico: todo centrado, sin cifra héroe,
tres bloques de features apilados. Rediseño editorial alineado a la izquierda de punta a punta —
nada se centra ni horizontal ni verticalmente. El contenido fluye top-down; el CTA queda anclado
a los últimos ~200px con un spacer `flex: 1`, como pide `02-design-system.md` § 4.

Agrega una cifra héroe real (`< 5 s`, en `t-hero-xl`) que retoma literalmente la métrica que
define todo el producto (`CLAUDE.md`, primera línea) en vez de dejar la pantalla sin ninguna
cifra protagonista. La lista de features pasa de tres bloques centrados a una lista numerada
(01/02/03) con hairlines, mismo copy que ya existía. Suma `ZMark` (la marca que ya usan los
estados vacíos, `EmptyState`) como textura de identidad grande y recortada en la esquina superior
derecha — no es un ícono decorativo nuevo, es la marca existente a otra escala, con `--zmark-ink`
sin tocar. Entrada con `PageEnter` (respeta `prefers-reduced-motion` y el ajuste de intensidad).

3 keys nuevas de i18n (`landingPage.eyebrow`, `.heroStatValue`, `.heroStatLabel`) en `es`/`en`/`pt`.
No toca `/about`, que sigue centrada a propósito (es la superficie de verificación de OAuth).

## [0.29.84] — 2026-08-08

### Agregado — saldo del período en el resumen gastado/ingresado del home

Debajo de "Spent this period"/"Income this period" ahora se muestra el superávit o déficit del
período (`income − expense`, ambos ya en moneda base): flecha arriba + verde si sobró, flecha
abajo + rojo si se pasó, nada si son exactamente iguales. No es una tendencia vs. otro período —
por eso no lleva "vs. last week" como el patrimonio neto/investing de al lado — sino la diferencia
entre las dos cifras que ya están en pantalla, para no obligar a restar a ojo. Convierte a USD
solo cuando las dos conversiones (`expenseThisPeriodUsd`/`incomeThisPeriodUsd`) ya resolvieron;
si una quedó pendiente, calcula en moneda base para no mezclar monedas en un `subtract` (tiraría
`CurrencyMismatchError`).

Se evaluaron y descartaron tres alternativas sin verde/rojo (delta en texto, micro-barra
comparativa, `StatusBadge`) a favor de reusar el lenguaje visual que el usuario ya reconoce de
Patrimonio neto/Investing. Como esto contradice la regla de polaridad ("nunca verde/rojo"),
`CLAUDE.md` § Interfaz suma una excepción cerrada y acotada al home: fuera de esa pantalla, la
regla original sigue sin excepciones (positivo puede ir en verde, negativo siempre queda neutro,
nunca rojo).

## [0.29.83] — 2026-08-08

### Agregado — sección "Investing" en el dashboard del home

Nueva sección en el home, gateada por `enabled_modules.includes('investments')` y por tener al
menos una posición real (`hasPositions`) — un household con el módulo prendido pero sin ninguna
operación cargada no muestra nada acá. Mismo lenguaje visual que Patrimonio neto: valor actual,
delta vs. hace 7 días (flecha + monto + color) y sparkline de 14 días.

La serie histórica sale de `price_snapshots` (el cron `daily-price-sync` que ya corre, sin nada
nuevo que sincronizar) — `computeInvestmentsTrend` reconstruye el valor día a día con
carry-forward de precio (`nearestPriceOnOrBefore`, mismo criterio que `inherited` en FX) para
fines de semana/feriados sin snapshot nuevo. Dos simplificaciones documentadas en el propio
código, no datos inventados: la cantidad se mantiene fija en la de HOY para toda la ventana (no
hay `portfolio_snapshots` poblada para reconstruir el histórico real), y la conversión a moneda
base usa la cotización de HOY, no una histórica por día. El cálculo puro
(`investments-trend-math.ts`) queda separado de la orquestación async con repos
(`investments-trend.ts`) para que sus tests no necesiten las env vars de Supabase — mismo
criterio que separa `lib/` de `lib/repos/` en el resto del proyecto.

Nuevo `priceSnapshotsRepo.historyFor()` (serie completa desde una fecha, no solo el último
precio). De paso, un bug de arrastre que este trabajo dejó visible: el sparkline de Patrimonio
neto del home solo excluía `transfer` del cálculo diario — un `adjustment` o el `investing`
agregado en la versión anterior caían en el `else` y se contaban como gasto. Corregido a filtrar
explícitamente por `expense`/`income`. También se llevó el ícono/label/meta de una transacción
`investing` (agregado antes solo en `/transactions`) a la lista de "Recent transactions" del
home, que es un componente aparte con su propia lógica duplicada.

## [0.29.82] — 2026-08-08

### Corregido — scroll fantasma en el sidebar de escritorio

`<nav>` (`Sidebar.tsx`) mostraba scrollbar aunque el contenido entrara con aire de sobra: el
presupuesto vertical (gap de 24px entre grupos + 32px de padding-bottom) dejaba el alto real del
contenido apenas unos px por encima del alto disponible en resoluciones de escritorio comunes,
así que `overflow-y: auto` activaba un scroll de un puñado de píxeles — imperceptible como
contenido pero visible como scrollbar. Gap de grupos a 16px y padding-bottom a 24px (mismo grid de
4px), suficiente margen para que el caso común no dispare el scroll sin comprimir visualmente la
lista.

## [0.29.81] — 2026-08-08

### Corregido — comprar/vender una inversión no movía el saldo de la cuenta de liquidación

`trades.settlement_account_id` era informativo: hacer un trade nunca tocaba
`accounts.current_balance` ni dejaba un movimiento — comprar una acción hacía "desaparecer" la
plata sin que ninguna cuenta reflejara la salida, y vender la hacía "aparecer" de la nada. La
otra cara del mismo bug: el patrimonio neto sumaba el efectivo pero no el valor de mercado de las
posiciones, así que comprar un activo bajaba el patrimonio en vez de mantenerlo.

Se agrega un 5º `kind` de transacción, `'investing'`, y `transactions.trade_id` (FK al trade que
la generó) — el trade espeja su `net_amount` (signo invertido) como un movimiento real en la
cuenta de liquidación, resuelto igual que un `adjustment` tanto en `recompute_account_balance`
(servidor) como en `computeTransactionEffects` (cliente). `src/lib/investments/` nuevo agrupa el
cálculo y el alta/resync/borrado/restauración de esa transacción — crear o editar un trade la
crea o la resincroniza; borrar el instrumento la borra con el mismo undo simétrico que el resto
de la app. Patrimonio neto (`useNetWorth`) suma ahora el valor de mercado de las posiciones
(`computeInvestmentsValue`), no solo el efectivo.

De paso, un segundo bug relacionado: vender más cantidad de la que se tiene hacía desaparecer la
posición en `computePositions` en vez de rechazar la venta — el teclado de cantidad en el flujo
de venta ahora valida en vivo contra lo efectivamente tenido.

Un movimiento `investing` se trata como `transfer`/`adjustment` en toda la UI de transacciones:
polaridad neutra, excluido de presupuestos/resumen de período/semanal/wrapped/proyección de
metas (los agregados ya excluían cualquier `kind` no contemplado explícitamente), sin editar ni
borrar desde la lista de movimientos — la edición redirige al editor del trade, que es la fuente
real de verdad para ese movimiento.

Nombres de clase de activo pasan a salir de `useAssetClassLabel()` (nuevo hook) en vez de texto
suelto, para que salgan traducidos donde sea que se muestren.

### Agregado — sincronización diaria de índice de inflación (ARS)

`daily-inflation-sync` (Edge Function nueva) + migración de cron, alimentando `price_index` vía
ArgentinaDatos/BCRA — mismo patrón que `daily-price-sync`, que de paso suma una rama para FCIs
(`argentinadatos-fci`, nuevo proveedor de precios/búsqueda). Documentado en
`docs/self-hosting.md`. Solo ARS por ahora — households en otra moneda base no reciben ajuste
(decisión conocida, no un bug).

## [0.29.80] — 2026-08-08

### Agregado — `/transactions` abre acotado a "este mes" + `/transactions/history` para el resto

`/transactions` siempre traía TODO el historial de movimientos de la household desde Dexie
(`useTransactions(household?.id)` sin filtros, en dos lugares — la lista y el heatmap del
calendario de `page.tsx`) y recién filtraba por fecha en JS, sobre el array completo. El repo ya
soportaba una consulta acotada por rango vía el índice compuesto `[householdId+occurredAt]`
(`transactionsRepo.list()`) pero nada la usaba — el `from`/`to` que ya se calculaba
(`periodStartFor`) se aplicaba solo como `.filter()` posterior. Con un mes de datos no se nota;
con años de historial, cada apertura escanea y filtra todo cada vez.

- **`defaultMovementsFilters()`** (`MovementsFiltersSheet.tsx`): `datePreset: "all"` →
  `"this-month"`.
- **`TransactionsListContent.tsx`**: el cálculo de `{ from, to }` se movió a ANTES de
  `useTransactions`, que ahora lo recibe (`useTransactions(household?.id, { from, to })`) —
  acota la consulta real, no solo lo que se renderiza. Con `datePreset: "all"` elegido a mano
  sigue sin acotar, igual que siempre.
- **`page.tsx`**: la segunda consulta sin acotar (para el heatmap del calendario) pasa a acotarse
  a `monthRange(calendarView.scope.month)` — el heatmap solo necesita el mes visible, nunca el
  historial completo.
- **Deep links** (`?category=`/`?tag=`/`?kind=`/`?pending=`, del buscador global y del home):
  ahora fuerzan `datePreset: "all"` al sembrar el filtro — si no, tocar una categoría desde el
  buscador mostraría solo sus movimientos de este mes, escondiendo el resto sin aviso. El deep
  link de "período" del home (`?from=`/`?to=` explícitos) no se ve afectado: ya le ganaba al
  preset antes de este cambio.

**Nueva página `/transactions/history`** — navegador año → mes para el historial completo, sin
reimplementar la lista: elegir un mes hace `router.push('/transactions?from=&to=')`, el mismo
mecanismo que ya usaba el deep link de "período" del home, así que el mes elegido se ve con el
100% de la funcionalidad real (swipe, detalle, filtros, resumen). Botón de entrada en
`/transactions`, junto a "Filtros"/"Calendario".

- `transactionsRepo.yearRange()` (`src/lib/repos/transactions-repo.ts`, con tests): primer y
  último año con movimientos, vía dos lecturas puntuales (`.first()`/`.last()`) sobre el índice
  `[householdId+occurredAt]` — no un scan completo.
- `useTransactionYearRange()` (`use-transactions.ts`).
- La página agrupa el año elegido (una sola consulta acotada) por mes en JS usando
  `monthOfDay(dayKeyOf(...))` — mismo criterio de día/mes LOCAL que el resto de la pantalla,
  nunca un slice de UTC. Un mes sin movimientos se muestra en cero, no tappable. `NeedsFxBanner`
  si el año tiene movimientos sin cotización resuelta (nunca se suman como si valieran cero).

## [0.29.79] — 2026-08-08

### Agregado — mostrar y filtrar por el recurrente de origen en un movimiento

Un movimiento generado por un recurrente mostraba categoría y cuenta, pero no qué regla lo
originó — con dos recurrentes de la misma categoría (dos alquileres, dos suscripciones) no había
forma de distinguirlos ni de filtrarlos. Se evaluó resolverlo con un tag automático (tomar el
nombre de la regla como tag, crearlo si no existe) y se descartó: cada movimiento ya tiene
`recurringId`, un FK real seteado siempre por `materializeOne()`
(`src/lib/recurring/materialize.ts`) — un tag se desincroniza si la regla se renombra, colisiona
si dos reglas comparten nombre, y ensucia una lista de tags que es 100% de autoría del usuario.
Se expone el vínculo que ya existe en vez de duplicarlo.

Nuevo hook `useRecurringRule(id)` (`src/hooks/use-recurring-rules.ts`), mismo patrón que
`useTransaction(id)` — a diferencia de `useRecurringRules()`/`.list()`, no filtra por
`archivedAt`: un movimiento viejo de una regla ya archivada sigue mostrando su nombre.
`TransactionDetailContent.tsx` suma un `ListRow` "Recurrente" (ícono `clock`, tappable a
`/recurring/{id}`) junto a categoría/cuenta/fecha; de paso, "Convertir en recurrente" deja de
ofrecerse en un movimiento que YA viene de una regla (invitaba a crear una segunda regla
duplicada para el mismo gasto).

Filtro por recurrente en `/transactions`: `MovementsFilters` suma `recurringIds: string[]`
(`MovementsFiltersSheet.tsx`, `filter-predicate.ts`, `TransactionsListContent.tsx`) — mismo
patrón línea a línea que ya usan cuentas/categorías/tags ahí, sin map auxiliar (a diferencia de
tags, `recurringId` es escalar en la fila). El heatmap del calendario lo hereda gratis porque
comparte el mismo predicado.

Búsqueda global (`search-overlay.tsx`): el nombre del recurrente entra a las `keywords` de un
movimiento, mismo criterio D30 que ya usan los nombres de tags (puntúa sin mostrarse en la fila).

De paso, la lista de movimientos repetía la categoría dos veces sin aportar nada ("Housing" como
título y "Itaú · Housing" como subtítulo) — `buildMeta()` en `TransactionsListContent.tsx` ahora
prioriza el nombre del recurrente ahí (mismo orden que ya tenía: tags primero, si hay; si no,
recurrente; si no, categoría), evitando la repetición y mostrando algo que sí distingue el
movimiento sin tener que abrir el detalle.

## [0.29.78] — 2026-08-07

### Agregado — preview editable de tasa/monto al cargar un recurrente manual con respaldo en otra moneda

Caso real encontrado probando: "Cargar ahora" convirtió UYU 39.200 a USD 982,46 con la
cotización resuelta automáticamente, pero el banco descontó USD 1.000,00 de verdad. No había
forma de corregir eso sin ir a Movimientos a editar el monto a mano — lo que además nunca
corregía la cotización guardada (`original_rate` quedaba con la vieja).

`resolveChargeAccount()` y `chargeRecurringNow()` (`src/lib/recurring/materialize.ts`) ganan un
parámetro opcional `rateOverride: ScaledRate | null` — si viene definido, se usa tal cual y NUNCA
se vuelve a resolver por su cuenta (mismo criterio WYSIWYG que `counterFxRateOverride` en
`save-transaction.ts`/`pay-card.ts`). Nueva función pura `needsFxPreview(rule, primaryAccount,
fallbackAccount)` — espeja las condiciones de `resolveChargeAccount()` sin llamar a `fxRepo`,
para decidir ANTES de tocar nada si hace falta mostrar la preview.

Nuevo componente `src/app/(app)/recurring/[id]/ChargeFallbackPreviewSheet.tsx` — mismo patrón
de `Sheet` con vista de teclado que ya usa `/accounts/resolve-fx` (`FxEditor` + slider ±5% +
teclado para la tasa), sumando un segundo campo editable: el monto final convertido en la
cuenta de respaldo. Editar el monto "hacia atrás" infiere la tasa real con `rateFromAmounts()`
(mismo mecanismo que `PayCardSheet.focusCardField()`) — el monto de la regla nunca se toca acá,
solo la tasa y el monto convertido, siempre derivados uno del otro, nunca un monto suelto
desincronizado.

`recurring/[id]/page.tsx`: "Cargar ahora" solo abre la preview cuando `needsFxPreview()` da
`true` (respaldo en juego + otra moneda) — para cualquier otro caso (cuenta principal, o
respaldo en la misma moneda) sigue siendo un solo tap, sin fricción extra. Tests nuevos en
`materialize.test.ts` para el override (con y sin cotización automática disponible) y para
`needsFxPreview`.

La preview también suma el toggle de dirección que ya usa `/accounts/resolve-fx` y `/currencies`
(`SegmentedControl`, "1 X = Y" / "1 Y = X"): arranca mostrando la moneda ancla más legible — si
USD participa, siempre es "1 USD = X" (`rateNumeratorIsSource` en `PayCardSheet`, mismo
criterio) — y el usuario puede invertir en cualquier momento. `rateOverride`/`effectiveRate`
siguen viviendo siempre en la dirección canónica (`rule.currencyCode → fallbackAccount.currencyCode`)
por dentro; `inverted` es puramente de presentación.

## [0.29.77] — 2026-08-07

### Corregido — "Cargar ahora" dejaba encadenar cargas de meses futuros tocando el botón varias veces

Prueba en vivo: tocar "Cargar ahora" repetidas veces en un recurrente manual creó 3 movimientos —
uno por cada período (mes actual + 2 futuros), todos con `occurredAt` de hoy. No era un problema
de idempotencia (el índice único `(recurringId, recurringOccurrenceDate)` siguió funcionando: cada
tap cargó un período DISTINTO) sino de diseño: `isDue` solo pedía que quedara algún período sin
saldar dentro del horizonte de 2 años, así que el botón habilitaba precargar cualquier cantidad de
meses futuros sin ningún aviso de que cada tap ya había disparado un movimiento real.

Se agrega `isChargeDue()` (`src/lib/recurring/occurrences.ts`, con tests) — "Cargar ahora" pasa a
requerir `nextChargeableDate <= today`: solo lo vencido o lo que vence hoy. Ponerse al día con
varios períodos atrasados en la misma visita sigue andando igual (todos son `<= today`); lo que se
cierra es la posibilidad de pre-pagar meses que todavía no llegaron. Decisión de producto
confirmada con el usuario tras ver el caso real.

### Corregido — key duplicada en `BarChart` cuando dos puntos caen en el mismo día

`src/design-system/charts/BarChart.tsx` usaba `d.label` (el texto formateado, p. ej. "Aug 7") como
`key` de React en las barras y en las etiquetas — con las tres cargas del bug anterior, las tres
cayeron el mismo día calendario y React tiraba "Encountered two children with the same key" en
consola. `key={i}` (el índice, ya usado para la posición del slot) en vez del label — cualquier
gráfico con dos puntos que formateen al mismo texto corto queda cubierto, no solo este caso.

## [0.29.76] — 2026-08-07

### Corregido — "Cargar ahora" quedaba con estado viejo hasta salir y volver a entrar a la pantalla

`useInvalidateTransactions()` (`src/hooks/use-transactions.ts`) invalidaba `transactions` y
`recurring-occurrences`, pero no `["recurring-rule-history", recurringId]`
(`use-recurring-rule-history.ts`) — la query que alimenta `chargedDates`, `nextChargeableDate` e
"Upcoming occurrences" en `recurring/[id]/page.tsx`. Resultado: después de tocar "Cargar ahora" el
movimiento se creaba bien (visible en Movimientos), pero la pantalla del recurrente seguía
mostrando la ocurrencia recién cargada como pendiente hasta refrescar a mano. Se agrega
`invalidateQueries({ queryKey: ["recurring-rule-history"] })` sin el segundo elemento de la key —
por prefijo, alcanza a cualquier regla, no solo a la que originó la mutación (deshacer o borrar un
movimiento ligado a un recurrente también lo dispara).

De paso, "Upcoming occurrences" mostraba la grilla cruda del calendario
(`nextOccurrenceAfter` + `occurrencesBetween`, sin filtrar contra `chargedDates`), así que un
período cargado por adelantado seguía apareciendo ahí como si el recordatorio siguiera vigente.
Ahora arranca en `nextChargeableDate` (mismo criterio que ya usa el botón, incluye atrasos) y
filtra por las mismas `chargedDates`.

También el toast de "Cargar ahora" reusaba `recurringPage.autoPosted` ("se cargó solo") — copy
del motor automático, incorrecta para una acción que el usuario acaba de disparar a mano. Nueva
clave `recurringPage.charged` ("{name} cargado").

Mismo bug, un nivel más arriba: `computeUpcomingCharges()` (`src/lib/analytics/recurring-schedule.ts`)
calculaba el "Next: ..." de `/recurring` con la grilla cruda del calendario, sin mirar
`chargedByRule` — un recurrente manual cargado por adelantado seguía apareciendo como "próximo:
mañana" aunque ya estuviera pago. Ahora acepta un `chargedByRule` opcional (mismo mapa que ya
arma `RecurringPageContent.tsx` para la sección "Manuales") y lo usa para saltear períodos ya
saldados. Tests nuevos en `recurring-schedule.test.ts`.

## [0.29.75] — 2026-08-07

### Agregado — cuenta de respaldo para "Cargar ahora" en recurrentes manuales

`recurring_rules` suma `fallback_account_id` (nullable, `CHECK` de que no sea la misma que
`account_id` — migración `20260807214830_recurring_fallback_account.sql`). Resuelve el caso real
de un recurrente manual (`auto_post = false`) cuya cuenta principal casi siempre está en cero (el
alquiler en UYU, por ejemplo): antes "Cargar ahora" siempre posteaba ahí y dejaba la cuenta en
negativo.

`resolveChargeAccount()` (`src/lib/recurring/materialize.ts`), nueva, decide dónde termina el
movimiento: la principal, salvo que sea un gasto (`kind = 'expense'`) sin fondos suficientes
(`currentBalance - expectedAmount < 0`) y la regla tenga respaldo configurado — ahí se usa el
respaldo, convertido a SU moneda con la cotización del día efectivo si hace falta (regla cerrada
de `CLAUDE.md`, "SON DOS CONVERSIONES, NO UNA": el monto de la regla va a `original_*`, la segunda
conversión a la moneda base sigue igual que siempre vía `resolveFxForAccountCurrency`). Sin
cotización disponible para esa primera conversión, el respaldo NO se aplica — se carga en la
principal, nunca un movimiento en $0 que no mueve la plata real. Un solo salto, sin cadena; solo
lo consume `chargeRecurringNow` (gesto de usuario) — el motor automático server-side
(`materialize_recurring_transactions()`) no la mira, porque sin usuario presente no hay a quién
avisarle que la plata salió de otro lado.

UI: campo opcional "Cuenta de respaldo" en `recurring/new` y `recurring/[id]/edit`, visible solo
cuando `!autoPost && kind === 'expense'`; el detalle (`recurring/[id]`) la muestra si existe y el
toast de "Cargar ahora" distingue los tres desenlaces (cargado normal · cargado en el respaldo ·
cargado en la principal por falta de cotización). Tests en
`src/lib/recurring/materialize.test.ts`.

## [0.29.74] — 2026-08-07

### Corregido — E8 (`/accounts/resolve-fx`) mostraba una fuente inventada y no tenía el toggle de dirección de `/currencies`

`FxEditor` es compartido entre `/currencies` y `/accounts/resolve-fx`, pero `resolve-fx` solo
usaba `resolution.rate` de `fxRepo.resolve()` y descartaba `source`/`provider`/`isStale`: el
`source` de `FxEditor` quedaba `undefined` y el componente caía siempre a su placeholder por
defecto (`ds.fxEditor.source`, literalmente "DolarApi · oficial"), sin importar si el proveedor
real era otro o si el usuario ya tenía un override manual para ese par. Ahora `openEditor` guarda
la `FxResolution` completa y se la pasa a `FxEditor` (`source`, `suggested`, `stale`) igual que
`/currencies`.

De paso se agregó el mismo toggle de dirección que ya tiene `/currencies`
(`1 {moneda} = {base}` / `1 {base} = {moneda}`, `SegmentedControl` + `invertRate`): el rate en
pantalla vive en la dirección mostrada y se invierte a la canónica (`moneda → base`) recién al
guardar, que es lo único que persiste `setManualOverride` y lo que se propaga a
`resolvePendingFx`. No se portaron los chips de blue/CCL/tarjeta ni "eliminar moneda de la
lista": son acciones de gestión general de monedas sin cuenta propia y no aplican acá, donde
editar un par siempre tiene transacciones reales pendientes detrás.

## [0.29.73] — 2026-08-07

### Corregido — "Nuevo recurrente" vuelve adentro de `(app)/`, y la causa real de las 5 rondas: el padding de `<main>` es invisible en páginas que desbordan

La 0.29.71 movió la pantalla a `src/app/recurring/new` (fuera del shell, sin tab bar) apoyándose
en el `tabs="{{ false }}"` del diseño de G3. El usuario la rechazó: quiere la pantalla **con** la
tab bar de navegación mobile, scrolleando entera, y con aire libre al final para que el FAB "+"
no pise "Guardar". Se revierte el movimiento: vuelve `src/app/(app)/recurring/new/page.tsx` (la
versión de la 0.29.70, con `usePageHeader`, layout de 2 columnas en desktop y flujo normal sin
`sticky`) y se borra la ruta standalone. El fix de la 0.29.72 (`overscroll-behavior` acotado a
`:has(.app-shell)`) se conserva: es correcto en general y lo necesitan `/add` y `accounts/new`,
que sí viven fuera del shell.

Y al verificar en vivo apareció **por qué ninguna ronda de padding funcionó nunca**: el hijo
directo de `<main>` lleva `height: 100%` (lo necesita el virtualizador de Movimientos para
resolver su altura), así que en cualquier página más alta que el viewport el contenido
**desborda ese wrapper**, y el `padding-bottom` de `<main>` — que se dibuja después de la caja
del wrapper, no después del contenido desbordado — queda enterrado en el medio del scroll,
invisible al final. Medido: con `pb: 144px` aplicado y computado, "Guardar" terminaba a 1px del
FAB en el fondo del scroll. Es el mismo fenómeno que el comentario de `layout.tsx` ya documentaba
para las `OWN_SCROLLER_ROUTES` ("el padding queda como banda fija, no se scrollea a través"), con
la misma solución que ese comentario prescribe: **el despeje se le pasa a la pantalla**. Se
elimina `EXTRA_PADDING_ROUTES` del layout (no hacía nada) y el padding vive en el root de la
página (`pb-10` = 40px, `lg:pb-0` porque en desktop no hay tab bar), donde sí forma parte del
contenido que scrollea. Se probó primero con 144px y 80px y se bajó a 40px a ojo del usuario —
era más aire del que usa el resto de la app. Verificado con `getBoundingClientRect()` al fondo
del scroll: "Guardar" queda con aire libre real antes del FAB.

Aparte: se elimina el worktree residual `.claude/worktrees/calendar-mobile-scroll` (limpio, con
su commit ya en `main`) — su `.next/` compilado hacía fallar `pnpm lint` con ~2800 errores.

## [0.29.72] — 2026-08-07

### Corregido — "Nuevo recurrente" no scrolleaba después de sacarla de `(app)/`

Efecto secundario de la 0.29.71: `overscroll-behavior: none` estaba en `html, body` sin
condición (para evitar que el scroll de `.app-shell-main` rebote el documento en PWA
standalone), mientras que el `overflow: hidden` que lo acompaña sí estaba acotado a
`:has(.app-shell)`. Mientras "Nuevo recurrente" vivió adentro de `(app)/`, nunca importó —
ahí el documento no scrollea nunca, así que la propiedad no tenía nada que romper. Al moverla
a `ScreenShell` (0.29.71), pasó a depender del scroll nativo del documento, y algunas
versiones de WebKit tratan `overscroll-behavior: none` en `<body>` como "no hay nada legítimo
que scrollear acá" en vez de solo "no rebotes en el límite" — bloqueando el gesto táctil por
completo, aunque el scroll programático (`window.scrollTo`) seguía funcionando (por eso no lo
agarré probando en Chrome desktop). Se mueve `overscroll-behavior: none` adentro de la regla
`:has(.app-shell)`, junto al `overflow: hidden` que ya estaba ahí — ambos existen por el mismo
motivo y tienen el mismo alcance real.

## [0.29.71] — 2026-08-07

### Corregido — "Nuevo recurrente" vivía adentro de `(app)/` por error: la causa raíz de las 4 rondas anteriores

Cuatro rondas seguidas (0.29.67 a 0.29.70) intentaron resolver el botón "Guardar" tapado por
el FAB "+" ajustando padding, `sticky`, y el tamaño del hueco — todas atacando el síntoma. La
causa raíz apareció al comparar `/recurring` (funciona) contra `/recurring/new` (no funciona)
y volver a mirar el diseño: `docs/design/bloque-fg-presupuestos.html`, las cuatro variantes de
estado de G3 ("Crear recurrente"), llevan `tabs="{{ false }}"` — **el diseño nunca tuvo tab
bar acá**. El proyecto ya tiene la convención para esto (`CLAUDE.md` § convención de rutas):
un flujo de pantalla completa vive *fuera* de `(app)/`, como `/add` y `accounts/new`. Esta
pantalla se había implementado *adentro*, heredando una tab bar y un FAB (`translateY(-18px)`,
sobresale a propósito por encima de la barra) que el diseño no pedía — cada parche de padding
estaba compensando algo que nunca debió estar ahí.

Se mueve `src/app/(app)/recurring/new/page.tsx` → `src/app/recurring/new/page.tsx`, con
`ScreenShell` (mismo patrón que `AccountFormFlow`) en vez del shell de `(app)/`: header propio
(`IconButton` + título), sin `usePageHeader` (no hay contexto de layout fuera de `(app)/`), una
sola columna (se saca el layout de 2 columnas con `ZMark`, que era específico del shell ancho —
`AccountFormFlow` tampoco lo tiene). Sin tab bar, no hay FAB con el que superponerse: se
revierte todo el padding/sticky especial de `(app)/layout.tsx` para esta ruta, que ya no hace
falta. Verificado en vivo: `document.querySelector('nav')` es `null` en `/recurring/new`, el
botón "Guardar" queda con aire libre real hasta el borde del viewport, y el flujo completo
(navegar desde "Nuevo recurrente" en la lista, volver con el botón de atrás) funciona igual
que antes.

## [0.29.70] — 2026-08-07

### Corregido — "Nuevo recurrente": se revierte el `sticky` de la ronda pasada

El usuario rechazó explícitamente el enfoque `sticky` (bloque de monto+teclado+Guardar fijo
cerca del fondo): quiere la página scrolleando entera, como venía pidiendo desde la primera
ronda, con más aire libre al final — no contenido pinneado. Se revierte a flujo normal sin
`sticky` ni contenedor propio, y se vuelve a agregar el padding extra al final del scroll de
`<main>` (renombrado `EXTRA_PADDING_ROUTES`), esta vez más generoso —
`calc(var(--fab-size) + 2*var(--block-gap) + 32px)` = 144px, con el tamaño real del FAB en la
fórmula en vez de un múltiplo arbitrario del espaciado— para dejar margen de sobra contra
cualquier variación de viewport entre dispositivos. Verificado con `getBoundingClientRect()`
tras forzar el scroll al fondo: "Guardar" con 64px libres antes del borde del viewport.

## [0.29.69] — 2026-08-07

### Nuevo — recordatorios de recurrentes con auto-registro OFF

`dispatch_due_notifications()` (migración `20260807170000`) suma tres avisos por ocurrencia
de una regla manual, cada uno con su propia clave de dedup (`recurring_manual_reminder` +
`occurrence_date` + `phase`): el día previo, el día exacto, y el día posterior si todavía no
se cargó — excluyendo cualquier ocurrencia que ya tenga movimiento (`recurring_occurrence_date`,
no `occurred_at`). Mismo `kind` de push que el aviso reactivo existente (`recurring_reminders`,
la misma preferencia de usuario), corre en el mismo cron ya programado (`perze-dispatch-notifications`,
09:15 UTC) — no hace falta un job nuevo. Verificada la lógica de selección contra el proyecto
real antes de aplicar (sin disparar pushes de prueba).

## [0.29.68] — 2026-08-07

### Corregido — "Nuevo recurrente": el scroll interno de la ronda pasada no era lo pedido

La 0.29.67 resolvía el desborde con una región de scroll interna solo para los campos
(nombre/frecuencia/cuenta/categoría/auto-registro), dejando monto+teclado+Guardar pinneados
siempre visibles fuera de esa región. Funcionaba, pero el usuario lo rechazó: quiere que la
página entera scrollee como cualquier otra de `(app)/`, no una sub-región escondida sin
affordance clara. Se revierte a un layout simple sin `h-full`/`min-h-0`/`overflow-y-auto`
propios — el contenido fluye de punta a punta y es `<main>` (`app-shell-main`, que ya scrollea
todo lo demás) el que maneja el desborde. El padding duplicado de `layout.tsx`
(`DOUBLE_PADDING_ROUTES`) sigue dando la separación contra el FAB al llegar al final del
scroll. Verificado con `getBoundingClientRect()`: al scrollear `main` hasta el fondo, "Guardar"
queda con aire libre antes de la TabBar.

## [0.29.67] — 2026-08-07

### Corregido — "Nuevo recurrente" en mobile: el diagnóstico anterior era incorrecto

El fix de `calc()` de la ronda pasada no era el problema real — Tailwind v4 ya normaliza el
espaciado de `calc()` al compilar (`calc(2*var(--block-gap)+36px)` y la versión con
`_+_` generan exactamente el mismo `padding-bottom` válido; confirmado leyendo el CSS
compilado). El usuario reportó que seguía viendo el botón tapado con una captura idéntica a
antes — inspeccioné el DOM en vivo (`getBoundingClientRect()`) y recién ahí apareció la causa
real: el contenido de este formulario **ya desbordaba la altura visible en mobile antes de
tocar nada** (`Save` renderizaba en `y:1020` con el viewport visible terminando en `y:803`).
Agregar más padding-bottom no crea espacio: solo alarga un contenedor que ya no entra,
empujando el desborde más abajo — el padding duplicado de la ronda anterior lo empeoraba.

Se revierte el enfoque de padding y se reestructura el formulario: los campos (nombre,
frecuencia, cuenta, categoría, auto-registro) scrollean en su propia región angosta
(`overflow-y-auto` + `min-h-0`, la clave que faltaba — un hijo flex vale `min-height: auto`
por default y nunca cede espacio al resto), mientras el monto + teclado + "Guardar" quedan
SIEMPRE visibles sin scroll, en vez de empujados con `mt-auto` dentro de una caja que
desbordaba. Verificado con `getBoundingClientRect()`: `main.scrollHeight` ahora es igual a
`main.clientHeight` (sin desborde) y `Save` renderiza dentro del viewport visible, lejos del
FAB.

## [0.29.66] — 2026-08-07

### Corregido — padding roto por `calc()` inválido, "Cargar ahora" condicionado a fecha vencida, y lista de recurrentes sin distinguir automático/manual

- **`calc(var(--block-gap)+18px)` es CSS inválido** — falta el espacio alrededor del `+`, que
  la spec de `calc()` exige (a diferencia de `*`/`/`). El navegador descarta el valor completo
  en silencio: ese padding **nunca se aplicó en ningún lado**. No es un bug nuevo de la ronda
  anterior — encontrado al debuggear el padding de "Nuevo recurrente" con un bloque de color a
  propósito (gracias al usuario por el método), pero el mismo patrón sin espacio estaba en
  `(app)/page.tsx`, `more/settings/page.tsx`, `more/page.tsx`, `TransactionsListContent.tsx` y
  `AccountsListContent.tsx`. Se corrige en los 6 lugares con el escape de espacio de Tailwind
  (`_`).
- **"Cargar ahora" solo aparecía si la ocurrencia ya había vencido** (`isDue` exigía
  `dueOccurrences.length > 0`, calculado solo hasta hoy). Con auto-registro OFF la fecha de la
  regla es aviso/organización, no una restricción — el usuario decide cuándo pagar. Ahora el
  botón aparece siempre que haya algún período sin saldar (vencido o futuro, buscado con el
  mismo horizonte de 2 años que ya usa "Próximas ocurrencias").
- **La lista de recurrentes no distinguía automáticos de manuales a simple vista** — una sola
  lista ordenada por fecha. Se separa en dos secciones fijas por `autoPost`, reemplazando la
  vieja "Próximos 30 días" + "Pendientes de cargar" (que solo mostraba los manuales vencidos).

## [0.29.65] — 2026-08-07

### Corregido — recurrentes: fila que desaparecía en silencio, loop de 409 y fecha/cotización de la carga manual tardía

Cuatro problemas reportados por el usuario probando el bloque de recurrentes, todos con la
misma raíz o adyacentes:

- **`sync-worker.ts` trataba cualquier `23505` en un insert como "ya sincronizado antes"** sin
  verificar que la fila realmente existiera en el servidor. Confirmado contra el proyecto real:
  dos reglas `recurring_rules` creadas por el usuario no tenían rastro ni en el servidor ni en
  el outbox local — se perdieron en silencio. Ahora, antes de descartar un `23505`, se verifica
  la fila por `id`; si no existe, se relanza el error real (queda visible en Ajustes → Estado de
  sincronización en vez de desaparecer).
- Esa verificación por `id` no cubre la carrera legítima de `transactions_recurring_occurrence_uniq`
  (cliente y cron materializando la misma ocurrencia con ids distintos — el conflicto es por
  índice único, no por id duplicado). Antes se detectaba con un `error.message.includes(...)`
  frágil; cuando PostgREST no formateaba el mensaje igual, cada reintento volvía a chocar con el
  mismo 409 **para siempre** (el loop que el usuario vio en la consola). Ahora se reconoce por
  `entry.table === "transactions" && payload.recurringId`, sin depender del texto del error.
- **"Pending to charge" mostraba un botón de acción en vez de una fila navegable** — sin forma
  de llegar al detalle para editar la regla. Ahora es una fila igual a las demás (fecha vencida +
  cuenta) que lleva al detalle, donde ya vive "Cargar ahora".
- **Carga manual tardía usaba la fecha y la cotización del período programado, no la del día
  real de pago.** Se agrega `transactions.recurring_occurrence_date` (migración
  `20260807160000_recurring_occurrence_date.sql`) para desacoplar "qué período salda este
  movimiento" (idempotencia) de "cuándo ocurrió de verdad" (`occurred_at` + FX). El motor
  automático no cambia; `chargeRecurringNow` ahora resuelve `occurred_at` y la cotización con la
  fecha real de carga. De paso, la lista de recurrentes pendientes ahora excluye los períodos ya
  cargados (antes no lo hacía, aunque el detalle sí).

También: el padding inferior de "Nuevo recurrente" en mobile se había duplicado dentro de un
contenedor de altura fija (no ganaba aire real, solo exigía scroll) — se movió al contenedor que
de verdad reserva espacio contra la TabBar/FAB (`(app)/layout.tsx`).

## [0.29.64] — 2026-08-07

### Corregido — desactivar el bloqueo por PIN no pedía el PIN

Apagar el switch de "Bloqueo por PIN" en `/more/security` llamaba `disable()` directo, sin
verificar nada — cualquiera con el teléfono desbloqueado podía sacar la protección sin conocer
el PIN. Se agrega un cuarto paso al flujo (`"disable"`, junto a `"create"`/`"confirm"`) que pide
el PIN vigente y solo llama `disable()` si `usePinStore().verify()` da `true`. Reusa el mismo
`PinKeypad` y el mismo criterio de bloqueo de `PinGate`/`LockScreen` — 3 intentos errados
seguidos disparan la espera de 30s ya existente en el store (`lockoutSecondsRemaining()`),
nunca borra nada.

## [0.29.63] — 2026-08-07

### Corregido — "By age range" en el panel de operador no mostraba nada

Reporte del usuario con captura: la sección quedaba vacía pese a que los usuarios aprobados
tenían `birth_date` cargado (confirmado en `/more/profile`). Causa: `admin_metrics()` había
perdido el bucket `byAgeRange` — `20260807130849_admin_metrics_disabled_count.sql` (que sumó
el conteo `disabled`) se escribió `CREATE OR REPLACE` a partir de una copia de la función
anterior a `20260803010000_admin_age_ranges.sql`, y el reemplazo pisó esa columna en silencio.
Se restaura `byAgeRange` junto con `disabled` en la misma función.

## [0.29.62] — 2026-08-07

### Corregido — el scope switcher también quedaba pegado al borde superior en mobile

D59 (v0.29.29) había arreglado esto solo para desktop (`lg:`, 1024px) porque en ese momento
"en mobile `--safe-top` ya deja el aire justo del notch". Reporte del usuario con captura: en
mobile el segmentado Personal/Compartido/Todo seguía pegado, apenas debajo de la isla
dinámica — `--safe-top` absorbe el notch pero no deja ningún margen propio arriba del
`AppHeader`, el mismo problema que ya se había diagnosticado para desktop. Se saca el
`@media (width >= 64rem)` que limitaba el fix: los `+12px` de aire van siempre, en cualquier
ancho.

## [0.29.61] — 2026-08-07

### Cambiado — Ajustes separado en Datos vs. Visual

`/more/settings` mezclaba en la misma columna cosas que cambian un cálculo (moneda base,
cotizaciones, separador decimal, formato de fecha, inicio de semana, día de cierre) con cosas
puramente estéticas (idioma, tema, cuarto acceso del tab bar, fondo de puntos) — el criterio de
agrupación anterior era "regional/moneda" vs "app y apariencia", que dejaba idioma del lado
"regional" cuando en realidad no toca ningún cálculo. Dos secciones con encabezado propio,
Datos y Visual, mismo criterio que separa el resto de la app entre lo que cambia un número y
lo que solo cambia cómo se ve.

## [0.29.60] — 2026-08-07

### Nuevo — Ajustes → Formato: qué día arranca la semana

Antes había DOS grillas semanales inconsistentes entre sí, ninguna configurable: el calendario
de movimientos (`monthGrid`/`weekdayAnchors`, `features/movements/calendar-scope.ts`) arrancaba
lunes; el calendario de recurrentes (`design-system/charts/MonthCalendar.tsx`, compartido con
presupuestos) tenía el domingo hardcodeado en el cálculo de `leadingBlanks`. Un tercer lugar, el
resumen semanal (`analytics/weekly/page.tsx`), tenía su propio `startOfWeek()` con lunes fijo
para decidir qué transacciones cuentan como "esta semana".

Nuevo `weekStart` en `useFormatPreferencesStore` (`"monday" | "sunday"`, default `"monday"` —
conserva el comportamiento de `WEEK_STARTS_ON` que ya tenía `calendar-scope.ts`), con
`useWeekStartsOn()` devolviendo directo el `0 | 1` de `Date.getDay()` que consumen
`monthGrid`/`weekdayAnchors` y el nuevo prop obligatorio `weekStartsOn` de `MonthCalendar`. Las
tres pantallas pasan a leer la misma preferencia — mismo criterio que
`useDateFormatPreference()`: un ajuste, todas las pantallas lo reflejan solas.

## [0.29.59] — 2026-08-07

### Cambiado — "Enable more features" e "Install app" se mudan de Ajustes a Más

Las dos filas vivían en `/more/settings`, un nivel más adentro de lo necesario para acciones
que no son preferencias — "activar módulos" y "instalar la PWA" no son un ajuste que se
configura una vez, son una acción que se dispara. Pasan a la card de Sistema de `/more`, justo
debajo de "Settings".

Todo el estado de instalación (`usePwaStore`, `detectInstallPlatform`/`isStandalonePwa`, el
Sheet de la guía por plataforma) se mueve entero a `more/page.tsx` — `settings/page.tsx` deja
de importar `usePwaStore`/`@/lib/pwa/platform` porque ya no los usa para nada.

## [0.29.58] — 2026-08-07

### Cambiado — Más variedad en el picker de ícono de perfil, curada por identidad de persona

El set tenía 24 íconos y varios no decían nada de quién sos — una taza de café, un moño de
regalo, confetti, un reloj, una nota musical genérica. Se sacan esos siete (`coffee`, `gift`,
`confetti`, `watch`, `bag`, `paw`, `music`) y se suman 15 nuevos, todos evaluados contra el mismo
criterio: tiene que poder leerse como avatar de una persona, no como objeto decorativo —
`alien`, `robot`, `ghost`, `skull`, `crown`, `sunglasses`, `rabbit`, `bird`, `horse`,
`butterfly`, `dice`, `headphones`, `paint-brush`, `mask-happy`, `rocket`. `guitar` se mantiene
como ejemplo de instrumento específico que sí funciona (a diferencia de un ícono de nota
musical genérica).

`ICONS` (`src/design-system/core/Icon.tsx`) suma los 15 glifos nuevos de Phosphor —única
librería de íconos del proyecto, sin agregar una dependencia nueva. `PROFILE_ICON_OPTIONS`
(`src/lib/reference/profile-icons.ts`) pasa de 24 a 31 entradas; los siete sacados siguen
existiendo en `ICONS` porque los sigue usando `category-icons.ts`, solo dejan de ofrecerse en
el picker de perfil. Nuevas claves `reference.icon.*` en los tres locales para las 15
incorporaciones.

## [0.29.57] — 2026-08-07

### Cambiado — "Avisar sobre nueva versión" pasa a ser "Generar anuncio", genérico por tipo

El único disparador de push del panel de operador solo sabía anunciar una versión nueva. Se
generaliza a un flujo de anuncio con tipo: `SegmentedControl` con cuatro opciones (Nueva versión,
Nueva función, Nuevo módulo, Otro), cada una con su propio título y mensaje predeterminado
editable — igual que antes prellenaba `APP_VERSION` para "Nueva versión", ahora "Nueva función" y
"Nuevo módulo" traen su propio copy de arranque, y "Otro" arranca vacío. El botón de envío deja el
`variant="danger"` (dabas la sensación de ser una acción destructiva, cuando es un envío
irreversible pero no un borrado) por `variant="primary"`.

Es un cambio puramente de cliente: el `kind: "app_update"` que recibe `send-push` no cambia, ni
la columna de preferencia `profile_notification_preferences.app_updates` — el "tipo" solo decide
qué título y qué cuerpo por defecto arma la UI antes de mandarlo, no una taxonomía nueva de
notificaciones del lado servidor.

## [0.29.56] — 2026-08-07

### Arreglado — Un operador podía deshabilitarse a sí mismo o a otro operador

Bug real reportado: `mjtorto@gmail.com`, con `is_app_admin = true`, se veía a sí mismo en "Todos
los usuarios" con el botón "Deshabilitar acceso" disponible — y nada del lado servidor lo
impedía salvo el caso de auto-modificación, que `admin_set_access_status()` ya bloqueaba.
Ningún operador debería poder deshabilitar a otro operador, ni verse a sí mismo con esa opción.

Cerrado en las dos puntas (migración `20260807141354_admin_protect_admin_rows.sql`):
`admin_list_access_requests()` ahora devuelve `is_app_admin` por fila, y el cliente
(`AdminUsersPage`) oculta el botón cuando `isAppAdmin` es `true` — self o no. Del lado servidor,
`admin_set_access_status()` rechaza cualquier intento de cambiar el estado de una fila con
`is_app_admin = true`, por si se invoca la RPC a mano. `CREATE OR REPLACE FUNCTION` no admite
agregar una columna a un `RETURNS TABLE` — la migración usa `DROP FUNCTION` + `CREATE FUNCTION`
y vuelve a otorgar el `GRANT` que el `DROP` se lleva puesto.

De paso, un segundo bug encontrado al verificar el fix manualmente: `admin_list_access_requests()`
nunca había funcionado — `auth.users.email` es `character varying(255)`, y `RETURN QUERY` exige
coincidencia exacta de tipo contra `RETURNS TABLE`, no solo asignabilidad. PostgREST devolvía
42804 en cada llamada y "Todos los usuarios" jamás cargó una fila. Corregido con un cast
explícito (`u.email::text`) en la migración `20260807142556_admin_list_access_requests_email_cast.sql`.

### Cambiado — Listado de usuarios separado del panel de métricas

"Solicitudes pendientes" y "Todos los usuarios" se mudan de `/more/admin` a una pantalla nueva,
`/more/admin/users`, con un link de acceso ("Gestionar usuarios") desde el panel. `/more/admin`
queda solo con Métricas, Actividad, Por país, Por rango etario y Notificaciones — mezclar
acciones sobre cuentas con las métricas de la instancia hacía la pantalla más larga de lo que
tenía que ser.

## [0.29.55] — 2026-08-07

### Arreglado — PWA offline: `/add` caía a la pantalla de "sin conexión" tras un cierre completo

Bug real reportado: cerrar la PWA del todo (no solo mandarla a segundo plano) sin conexión y
abrirla para cargar un gasto mostraba `/offline` en vez de la captura. `/add` nunca estaba
precacheado — solo `/offline` lo estaba (`src/app/serwist/[path]/route.ts`). El único momento en
que el navegador pide `/add` como navegación DURA (no la selección blanda dentro de la SPA ya
abierta, que usa la ruta interceptora del modal) es exactamente el escenario del bug: shortcut de
la PWA / share target / notificación, después de un kill completo. El runtime cache
(`NetworkFirst`) solo guarda una ruta DESPUÉS de una navegación dura exitosa con red — la primera
vez que se dispara esa navegación offline no hay entrada todavía, la red falla, y Serwist cae al
fallback. `/` (`start_url` del manifest) y `/add` (shortcut + `share_target`) se suman a
`additionalPrecacheEntries`, mismo tratamiento que ya tenía `/offline`, así que quedan
disponibles desde el primer arranque sin depender de haber navegado ahí antes con red.

De paso, `NAVIGATION_HTML_NETWORK_FIRST_WITH_TIMEOUT` (`src/app/sw.ts`) comparaba
`request.headers.get("Content-Type")`, un header de RESPUESTA que una navegación GET normal
nunca manda en la request — la regla nunca matcheaba nada y toda navegación de documento caía en
el catch-all `others` de `defaultCache` (`NetworkFirst` sin `networkTimeoutSeconds`), el mismo
problema de "espera a la red sin límite" que este archivo ya había resuelto para RSC pero nunca
aplicado al documento. Corregido a `request.destination === "document"`, mismo chequeo que ya usa
el `matcher` del fallback de `/offline`.

## [0.29.54] — 2026-08-07

### Nuevo — Panel de operador: listado completo de usuarios + deshabilitar/rehabilitar acceso

El panel solo listaba solicitudes `pending` — un usuario ya `approved` no tenía forma de que se
le corte el acceso después del alta, ni de que se lo devuelva.

Nuevo estado `disabled` (migraciones `20260807130421_access_status_disabled.sql` y
`20260807130849_admin_metrics_disabled_count.sql`), cuarto valor del `CHECK` de
`profiles.access_status` — distinto de `rejected` (una solicitud que nunca entró): esta cuenta sí
tenía acceso y el operador se lo corta a propósito, reversible en cualquier momento con el mismo
botón. `admin_set_access_status()` y `admin_metrics()` actualizados; `protect_access_columns()` y
el GUC `perze.access_admin_write` de `20260801180000_access_control.sql` cubren el estado nuevo
sin cambios — siguen siendo el único camino de escritura.

Nueva sección "Todos los usuarios" en `/more/admin` (`admin_list_access_requests()` ya traía la
lista completa, la sección de pending solo la filtraba — no hizo falta query nueva): email, fecha
de registro, última conexión, badge de estado, y "Deshabilitar acceso"/"Habilitar acceso" para
`approved`/`disabled`. `src/proxy.ts` ya redirigía a `/pending` para cualquier estado distinto de
`approved`, así que `disabled` cae ahí solo — `/pending` suma un tercer branch de copy/ícono,
compartiendo el botón "Actualizar" con `pending` (a diferencia de `rejected`, esto es reversible).

## [0.29.53] — 2026-08-07

### Nuevo — Ícono de perfil por persona + "Cargado por" en el detalle de un movimiento

Con más de un miembro en el household, todos compartían el mismo ícono genérico ("users") en
Familia, y un movimiento no decía quién lo había cargado.

Migración `20260807120000_profile_icon.sql`: `profiles.icon` (identidad de la cuenta, igual que
`display_name`) sincronizado a `household_members.icon` con el mismo trigger que ya sincroniza
`display_name` (generalizado a `sync_household_member_identity`, cubre las dos columnas) —
`profiles_select` es self-only por RLS, así que el resto del household solo puede leer la copia
denormalizada. `accept_invite()` puebla `icon` al aceptar, igual que ya hacía con el nombre.

Set curado de 24 íconos (`src/lib/reference/profile-icons.ts`) — deliberadamente distinto del set
de categorías (rubros de gasto, no identidad de persona): usuario, animales, hobbies, objetos
personales. `ProfileIconPicker` (`src/features/profile/`) es el mismo grid de 44px/`aria-pressed`
que ya usa el picker de categorías, sin agrupar por tema ni buscador — con 24 íconos entra entero
en una sola grilla. Nueva fila "Ícono" en Perfil, aplica al tocar (mismo patrón que "País").

`FamilyPageContent` ya no fija `icon="users"` — usa el ícono real de cada miembro
(`useRemoteHouseholdMembers`). `TransactionDetailContent` suma una fila "Cargado por" que resuelve
`transaction.createdBy` (ya existía en el schema, poblado desde D1, solo faltaba mostrarlo) contra
`useHouseholdMembers` (Dexie, funciona offline) — solo se muestra con más de un miembro activo, un
household de una sola persona no necesita que le digan "cargado por vos".

## [0.29.52] — 2026-08-06

### Arreglado — More (mobile): el módulo sacado del 4to tab desaparecía, y el que quedó puesto se duplicaba

El tab bar tiene 4 candidatos posibles para su 4ta posición (`FourthTab` en `nav-store.ts`:
analytics/accounts/investments/budgets). El menú "More" (`src/app/(app)/more/page.tsx`) tenía
filas fijas e incondicionales para Accounts/Investments/Budgets que no chequeaban si ese módulo
ya estaba en el tab bar — así que elegirlo como 4to tab lo duplicaba (tab bar + More). Analysis
no tenía ninguna fila propia en More — su única puerta de entrada era el tab bar, así que en
cuanto dejaba de ser el 4to tab desaparecía del todo, no reaparecía en ningún lado. Ahora las
cuatro filas candidatas leen `fourthTab` (`useNavStore`) y se ocultan exactamente cuando esa es
la elegida — el que se saca del tab bar siempre reaparece en More, el que queda puesto nunca se
repite. Se agregó la fila de Analysis, que no existía.

## [0.29.51] — 2026-08-06

### Arreglado — Detalle de transacción: tipo de cambio ilegible ("1 ARS = 0,000506072874 USD")

`TransactionDetailContent.tsx` armaba el string a mano con `fx_rate` crudo en la dirección
origen→base literal y `formatRateTrimmed` sin más — que solo saca ceros finales, no decide
decimales por magnitud ni elige qué moneda va primero. Con un par ARS/USD eso da una tasa
invertida con 12 decimales. `/currencies` (`src/app/(app)/currencies/page.tsx`) ya resuelve
exactamente este problema con `roundRateForDisplay` + `invertRate` + `RATE_SCALE`
(`src/lib/fx/rate.ts`): elige mostrar 1 unidad de la moneda MÁS FUERTE en vez de al revés, y
redondea a la cantidad de decimales que corresponde a esa magnitud. El detalle de transacción
ahora reusa el mismo criterio (no el componente `RateRow`, que tiene otra forma pensada para
una fila de lista, no para esta card) — nunca toca el `fx_rate` guardado, solo decide cómo
mostrarlo. De paso, el separador decimal pasa a `decimalSeparatorForLocale`, que la versión
anterior no respetaba.

## [0.29.50] — 2026-08-06

### Mejorado — Allocation: rango de color secuencial por peso, mismo que el heatmap de Transactions

El treemap de D73 pintaba todos los bloques con el mismo `--surface-1` plano — el tamaño ya
codificaba el peso, pero nada distinguía visualmente una posición del 40% de una del 5% más allá
del área. Ahora reusa `heatMixPercent` (`src/features/movements/calendar-scope.ts`, la misma
función que ya usa `TransactionsMonthCalendar` para el heatmap del calendario) para mezclar
`--data-1` sobre `--surface-1` en `color-mix()`, con el peso del bloque más grande del portfolio
como "máximo" en vez del máximo del mes. Mismo techo de intensidad (70%) y misma escala no lineal
(raíz cuadrada, para no aplastar contra el piso las posiciones chicas). Las tres líneas de texto
de cada bloque pasan de `text-secondary`/`text-muted` a `text-primary` — a esa intensidad los
grises perdían contraste contra el violeta, y la jerarquía entre líneas queda en tamaño/peso en
vez de en gris. Nueva leyenda al pie (mismo patrón que la del calendario: "menos peso" ·
degradado · "más peso"), porque un heatmap sin escala no se puede leer.

### Arreglado — Historial de operaciones de una posición: la fecha volvía a envolver la fila a dos líneas

D61 ya había acortado la fecha a 3 letras, pero seguía viviendo adentro del mismo `meta` que la
cantidad y el precio unitario ("jue, 6 ago · 14 × AR$ 24.661,00") — con un precio de varios
dígitos esa línea seguía sin entrar y envolvía a dos renglones. Mismo patrón que ya usa
Transactions (D1): la fecha pasa a ser la cabecera del grupo de operaciones de ESE día
(`instrumentTrades`, ya ordenado desc por `executedAt`, se agrupa por día consecutivo), y cada
fila de operación queda solo con cantidad × precio unitario.

## [0.29.49] — 2026-08-06

### Documentación — Paso a paso para activar Finnhub

`docs/self-hosting.md` tenía la configuración de Finnhub repartida en dos menciones de paso
(el secret de la Edge Function `daily-price-sync` dentro de la § 1, y `FINNHUB_API_KEY` como
comentario en `.env.example`), sin un lugar único que explicara los dos lugares donde carga
la misma key, por qué son sistemas de secretos separados, y cómo verificar que quedó bien
configurada. Nueva sección "Activar Finnhub" que consolida las dos menciones existentes en un
paso a paso: cuenta en finnhub.io → cargar la key en la app (`.env.local`/plataforma de
deploy) y en el secret de la Edge Function (`supabase secrets set`) → verificar buscando un
ticker de EE.UU. que Data912 no tiene → qué pasa si falta uno de los dos (degradación
silenciosa, nunca un error). De paso, `MD028` (blockquotes consecutivos separados por una
línea en blanco) en la sección de Vault, que `markdownlint-cli2` ya señalaba antes de este
cambio.

## [0.29.48] — 2026-08-06

### Mejorado — Allocation: de bento grid a treemap cuadrado, área proporcional real sin scroll

D73. El bento grid de `assignBentoSlots` (`src/lib/layout/bento.ts`, D55) elige FORMAS de fila
de una lista fija de combinaciones de columna (`[5,4,3]`, `[7,5]`, etc.) — el peso de cada
posición solo decide QUÉ ITEM va al slot más ancho de su fila, nunca el tamaño real del slot. Con
más de 3-4 posiciones esto apila filas y fuerza scroll, y el "porcentaje" de cada bloque nunca es
literal: dos posiciones con 40% y 15% podían terminar con anchos de columna casi iguales si caían
en la misma fila de 3.

Nuevo `src/lib/layout/treemap.ts` con el algoritmo "squarified" (Bruls/Huizing/van Wijk): dado un
ancho/alto real en píxeles, reparte el área total entre los items de forma que el ÁREA de cada
rectángulo sea literalmente `peso/pesoTotal * áreaTotal`, minimizando el aspect ratio fila a fila
para que ningún bloque quede como una tira ilegible. `src/hooks/use-element-size.ts` (nuevo, patrón
`useScrollOverflow`: callback ref + `ResizeObserver`) mide el contenedor real — nunca un porcentaje
fijo, el aspect ratio del contenedor cambia el layout óptimo entre mobile y desktop.

`allocation/page.tsx` reescrito: el contenedor del treemap es `flex:1, minHeight:0` dentro de una
columna `height:100%` — llena exacto el espacio que sobra debajo del header/banners, sin invitar
scroll, en vez de una `<div className="bento-grid">` de altura libre. Bloques por debajo de
88×64px (`COMPACT_WIDTH`/`COMPACT_HEIGHT`) caen a una variante compacta (solo símbolo + %) — ni el
nombre de la clase de activo ni el monto completo entran en un rectángulo así de chico.
`assignBentoSlots`/`bentoLayout` no se tocan: el carrusel de cuentas del home los sigue usando tal
cual, ese caso (una fila fija de cards, no un área a llenar) sigue siendo bento, no treemap.

## [0.29.47] — 2026-08-06

### Arreglado — Presupuestos no incluían subcategorías, ni en el picker ni en el cálculo de gasto

`computeBudgetProgress` (`src/lib/analytics/budget-progress.ts`) comparaba `tx.categoryId`
contra `budget.categoryId` con igualdad exacta: un presupuesto en "Supermercado" no sumaba el
gasto de "Almacén"/"Verdulería"/"Carnicería", sus subcategorías. Ahora recibe `categories` y
resuelve, con el nuevo helper `getCategoryAndDescendantIds` (`src/lib/categories/category-descendants.ts`),
el set de ids padre+hijos contra el que matchear — dado que la jerarquía tiene exactamente dos
niveles (raíz → hijos, sin nietos, decisión de producto ya cerrada), un filtro simple alcanza,
sin recursión. Se resuelve en cada cálculo, no al crear el presupuesto, así que una subcategoría
agregada después de crear el presupuesto también suma sola. `identifyBudgetAlerts` y los tres
callers (`BudgetsPageContent`, `budgets/[id]/page.tsx`, `analytics/insights/page.tsx`,
`use-budget-alerts.ts`) propagan `categories`.

El picker de `budgets/new` y `budgets/[id]/edit` solo listaba categorías raíz
(`parentId === null`). Ahora reusa el mismo patrón de long-press que `CategoryStep.tsx` (captura
de transacciones): mantener presionada una categoría con subcategorías las despliega debajo,
para acotar el presupuesto a una específica en vez de a la categoría padre entera (que ya suma
todo). Un tap corto sigue seleccionando la categoría general.

### Arreglado — Investments: la columna de la lista no scrolleaba independiente del detalle

`OverviewContent` (columna izquierda del split `/investments/[portfolioId]`) no tenía scroller
propio — a diferencia de `AccountsListContent`, que sí lo tiene — así que su contenido
desbordaba la celda del grid y hacía scrollear a `<main>` entero (el documento), arrastrando
también la columna derecha en vez de que cada una scrollee por su cuenta. El `SplitGrid` local
de `investments/[portfolioId]/page.tsx` ahora le da a la columna izquierda el mismo wrapper
scrolleable (`height:100%` + `overflow-y:auto`, con su propio `scroll-fade-bottom`) que ya tenía
la derecha, en vez de tocar `OverviewContent` — que sigue usándose sin scroller propio en mobile,
donde el `<main>` de siempre es el único scroller y eso está bien.

### Arreglado — 409 al eliminar una posición de inversión + panel de detalle que quedaba stale

`handleDeletePosition` (`InstrumentDetailContent.tsx`) soft-eliminaba las operaciones y
llamaba a `instrumentsRepo.deleteUnused(instrument.id)`, que intentaba un `DELETE` real sobre
`instruments` — la FK de `trades.instrument_id` seguía viendo esas filas soft-deleted
(`deleted_at` no las hace desaparecer para una foreign key) y Postgres rechazaba el borrado con
409 (código `23503`). Ese error, sin capturar, saltaba directo al `finally` sin pasar por
`router.back()`: la posición ya se veía sin operaciones (la lista sí refleja el soft-delete) pero
el panel de detalle se quedaba abierto, mostrando el instrumento vaciado. `deleteUnused` ahora
traga puntualmente ese `23503` — el instrumento queda en el catálogo del household (su
historial, aunque soft-deleted, todavía necesita algo a lo que apuntar) en vez de desaparecer, y
la ejecución sigue hasta `router.back()`, que cierra el panel como corresponde. De paso,
`canRemoveFromWatchlist` ("sacar de seguimiento") pasó a exigir cero operaciones activas
(`instrumentTradeCount === 0`) en vez de solo `position.quantity === 0` — una posición comprada y
vendida del todo tiene cantidad neta cero pero sí tiene historial, y ese botón intentaba el mismo
`deleteUnused` contra una FK que también lo iba a rechazar.

## [0.29.46] — 2026-08-06

### Arreglado — Evolución de saldo: `opening_balance` no cero se seguía graficando plano antes de `opening_date` (D66b)

D66 (0.29.37) sacó la dependencia de `currentBalance` stale, pero asumía `opening_balance =
0`. Una cuenta que arranca con saldo real (dinero que ya existía antes de empezar a usar la
app) seguía mostrando ese valor como una recta plana durante los 90 días completos de la
ventana, aunque la cuenta se haya creado hace 4 días — mismo bug de fondo que D66, con un
valor distinto de cero. `computeAccountEvolution` (`src/lib/analytics/account-evolution.ts`)
ahora recibe `account.openingDate` y omite todo punto anterior a esa fecha: antes de
`opening_date` la cuenta no existía, no es que valiera `opening_balance`. El punto exacto de
`opening_date` se fuerza aunque no caiga en el muestreo semanal (`i % 7 === 0`), para que el
salto de "no existía" a `opening_balance` sea visible y no quede escondido hasta el próximo
múltiplo de 7. Cuentas viejas sin `opening_date` poblada mantienen el comportamiento anterior,
a falta de una fecha real de corte.

### Arreglado — Gráfico de evolución de tarjeta de crédito: la curva bajaba en vez de subir con el consumo

`computeAccountEvolution` ya invertía el signo para tarjetas de crédito (consumo positivo en
vez de saldo negativo crudo), pensado para que la TABLA se lea bien. El gráfico de línea
consumía el mismo array y heredaba esa inversión, pero para una curva "cero abajo, consumo
sube" necesita el signo contrario: con el valor ya invertido para la tabla, la línea arrancaba
en 0 y bajaba a negativo según se gastaba, que se lee al revés de lo esperado.
`AccountDetailContent.tsx` ahora aplica un segundo `*-1` solo al array que recibe
`<LineChart>`, sin tocar el que alimenta `<DataList>` — dos consumidores del mismo cálculo,
cada uno con la lectura que le corresponde.

## [0.29.45] — 2026-08-06

### Nuevo — Finnhub como proveedor de cotizaciones de EE.UU. (NYSE/NASDAQ)

Data912 solo cubre el mercado argentino (CEDEARs incluidos, pero no la acción de origen en
su bolsa real) — Finnhub llena ese hueco para acciones y ETFs de EE.UU. Investigado con un
agente en paralelo contra las alternativas (Alpha Vantage 25 pedidos/día, Polygon 5/min +
solo EOD, IEX Cloud dado de baja definitivamente en 2024): Finnhub gana por 60
llamadas/minuto reales, `/quote` para precio puntual y `/search` gratis para autocompletar.

Mismo patrón que los dos proveedores existentes (`src/lib/prices/providers/{data912,coingecko}.ts`):
`createFinnhubProvider()` (`fetchPrice(providerSymbol)`, señal de "no existe" = `t === 0`
de la respuesta de Finnhub, no `c === 0` — un precio real en `$0` es indistinguible de un
ticker inválido si se usa el campo equivocado) y `searchFinnhubInstruments(query)`, sumado
al mapa de proveedores de `/api/prices/route.ts` y al `Promise.all` de
`/api/instruments/search/route.ts`. Filtra a `Common Stock`/`ETF` (mapeados a las clases de
activo ya sembradas "Acciones"/"ETFs") y descarta tickers con sufijo de otra bolsa
(`AAPL.MX`, `AAPL.L`) — el alcance pedido es NYSE/NASDAQ, no cualquier bolsa del mundo que
Finnhub también indexa para la misma búsqueda. Siempre USD, sin heurística de moneda (a
diferencia de D52 en Data912): Finnhub no mezcla monedas en una misma búsqueda.

`FINNHUB_API_KEY` nueva en `src/env.ts`, server-only y opcional — sin ella, la búsqueda y
`/api/prices` simplemente no devuelven resultados de Finnhub (Data912/CoinGecko siguen
andando), un self-host sin la key no se rompe. `supabase/functions/daily-price-sync/index.ts`
(Deno, no lee `.env`) gana su propio `fetchFinnhubPrices()`, secuencial con 1.1s entre
pedidos (el free tier no tiene un endpoint de cotización en lote) y su propio secret
(`supabase secrets set FINNHUB_API_KEY=...`), documentado en `docs/self-hosting.md`.

## [0.29.44] — 2026-08-06

### Nuevo — `/investments/[portfolioId]` migrado a master-detail con `?position=`

Mismo patrón exacto que `/accounts?account=<id>` y `/transactions?tx=<id>` (CLAUDE.md
§ convención de rutas): la posición seleccionada ya no es una ruta propia
(`positions/[instrumentId]/page.tsx`) sino un search param sobre la misma pantalla del
overview — `SplitGrid` en desktop (≥1280px, `SPLIT_BREAKPOINT`), `Modal contained` en
mobile. `OverviewContent` es la lista (sin cambios de contenido), `InstrumentDetailContent`
el detalle. Ruta vieja convertida en redirect de compatibilidad (`replace`, la PWA
instalada con historial largo no debe ver un 404). Deliberadamente NO se migra la
selección de portfolio en sí (`/investments` → `/investments/[portfolioId]`): a
diferencia de una cuenta o un movimiento, un portfolio es un destino de navegación
completo con sub-rutas propias (alta de instrumento, carga/edición de operación) que ya
cuelgan de `[portfolioId]/` — forzarlo a un tercer nivel de panel no tiene precedente en
el resto de la app y `PortfoliosListContent` ya lo decidió así (ver su propio
comentario). Queda documentado en el código, no reabierto en silencio.

`InstrumentDetailContent` deja de llamar a `usePageHeader` por sí mismo — el patrón de
detalle-por-param no tiene un slot `right` en el header (ni `AccountDetailContent` ni
`TransactionDetailContent` lo usan): "actualizar precio" y "sacar de seguimiento" se
mueven del header al cuerpo del panel, y el símbolo del instrumento pasa a mostrarse ahí
también (en mobile `Modal contained` no dibuja título, así que la identidad del
instrumento no puede depender solo del header).

**Bug real encontrado durante la migración, corregido en `usePageHeader` mismo**: el
overview de un portfolio se sigue re-renderizando solo mientras el detalle de una
posición está abierto al lado (el refresco de precios en vivo, cada
`FOREGROUND_REFRESH_MS`) — y como `usePageHeader` registra su config en CADA render sin
dependencias (a propósito, ver su propio comentario, es lo que le permite a un detalle
"ganarle" a una lista con solo montarse después en el JSX), ese re-render del overview
reintroduce su propio título y le arrebata el header al detalle, que sigue seleccionado
pero deja de aparecer arriba. Nuevo segundo parámetro `{ enabled }` en `usePageHeader` —
`OverviewContent` lo usa para ceder el registro mientras el contenedor
(`[portfolioId]/page.tsx`) le indica que hay una posición seleccionada en split de
escritorio. Este bug es estructural al patrón (cualquier lista con estado async propio
que se re-renderiza sola mientras su detalle está abierto lo sufre), no específico de
inversiones — queda resuelto de forma reusable para el próximo caso.

También corregido de paso: `allocation`, `performance`, `future-income` e
`instruments` asumían siempre `portfolios?.[0]`, un bug real en cualquier household con
más de un portfolio (el schema y el repo ya lo soportan, `PortfoliosListContent` no es
nueva). Nuevo `usePortfolioFromParam()` — `?portfolio=<id>` cuando se llega desde
`OverviewContent` (que sí sabe cuál es), `portfolios?.[0]` como único fallback para el
acceso directo (nav lateral, deep link) donde no hay portfolio en contexto.

## [0.29.43] — 2026-08-06

### Nuevo/Corregido — `/investments/allocation` rediseñada como bento grid por posición

Reemplaza el `SplitBar` (riel horizontal agrupado por clase de activo) por un bento grid
de 12 columnas agrupado por **posición**: cada instrumento es su propio bloque, sized por
peso — el más pesado ocupa el slot más ancho, sin deformar la grilla en tabla. Si dos
posiciones comparten símbolo pero son instrumentos distintos (una acción y su CEDEAR),
cada una ya tenía su propio `instrumentId` en `computePositions()`, así que no hizo falta
mergear nada — cada una sale con su propio bloque solo con usarlo.

El motor del bento (`bentoLayout()`/`assignBentoSlots()`) se extrae de
`AccountCarousel.tsx` (el carrusel de cuentas del home, que ya lo tenía) a
`src/lib/layout/bento.ts`, generalizado con un `weightOf` genérico en vez de medir
`formatAmountCompact(...).length` de un `Money` — así ambas pantallas comparten un solo
motor probado (148 tests movidos y extendidos) en vez de tener cada una el suyo.
`AccountCarousel` pasa a llamarlo con su propio `weightOf`, sin cambio de comportamiento.

De paso, dos defectos documentados en `docs/auditoria-visual.md` quedan resueltos como
consecuencia del rediseño, no a propósito:

- **D4**: `SplitBar` pintaba sus partes con la paleta de datos, prohibida por
  `charts.css` — ya no se usa acá.
- **V9**: el `SplitBar` viejo sumaba `quantity * price.close` crudo entre posiciones de
  **monedas distintas** sin convertir (un CEDEAR en pesos + una acción en dólares no se
  pueden sumar así) — el bento nuevo convierte cada posición a la moneda base del
  household antes de comparar pesos, mismo patrón `toBase`/`needs_fx` que
  `OverviewContent`: sin cotización, la posición se excluye del total y se cuenta con
  `NeedsFxBanner`; sin precio de mercado, con el mismo aviso propio que `OverviewContent`
  (D60, nunca el copy de `NeedsFxBanner`, que es específico de FX).

## [0.29.42] — 2026-08-06

### Nuevo — editar/eliminar operaciones de inversión y eliminar una posición completa

`trades-repo.ts` solo tenía `create()` — sin `update`/`softDelete`/`restore`, ninguna
pantalla podía corregir una operación cargada mal ni deshacer una. Se agregan los tres,
mismo patrón `deleted_at` que `portfoliosRepo.softDelete()`/`transactionsRepo.softDelete()`
(el `select` de `listForPortfolio` ya filtraba `deleted_at is null`, así que el soft
delete es transparente para el resto del módulo sin tocar nada más). De paso, `Trade`
ganó `settlementAccountId` — existía en `NewTradeInput` pero nunca se leía de vuelta, así
que no había forma de precargarlo al editar.

Nueva ruta `/investments/[portfolioId]/trades/[tradeId]/edit`, mismo layout que
`trades/new` pero con el instrumento fijo (a qué instrumento pertenece una operación no
se edita, se carga una operación distinta) y prefilled con tipo/cuenta/cantidad/precio
vigentes.

En el historial de `InstrumentDetailContent`, cada fila de operación es ahora un
`SwipeableRow` (D1, el mismo componente que Transactions): swipe izquierda borra (con su
propia confirmación en la fila — soft delete + "Deshacer" por sonner, "reversible, no
confirmable"), swipe derecha abre la edición.

Eliminar la **posición completa** es la excepción explícita a "reversible, no
confirmable" que pidió el usuario: borra TODAS las operaciones del instrumento en el
portfolio de una vez, sin deshacer razonable para un borrado en lote, así que lleva un
`Sheet` de advertencia con el conteo real de operaciones afectadas antes de ejecutar. Si
el instrumento es propio del household (no del catálogo global) y queda sin posición,
también se limpia de seguimiento — mismo criterio que "sacar de seguimiento" del header.

## [0.29.41] — 2026-08-06

### Nuevo — editar un presupuesto existente

`budgetsRepo.update()` ya existía (lo usaba `archive()`) pero no había pantalla que lo
llamara para el límite o la categoría — un presupuesto se creaba con un estimado y
quedaba fijo para siempre, sin forma de ajustarlo cuando la realidad cambiaba. Nueva
ruta `/budgets/[id]/edit`, mismo layout que crear (`new/page.tsx`) precargado con la
categoría y el límite vigentes: el keypad arranca mostrando el monto actual como
placeholder editable (`expr` en `null` hasta la primera tecla, con `s ?? displayExpr` en
las dos ramas del handler — tanto tipear como borrar parten del valor prefilled, no solo
backspace) y lo reemplaza recién con la primera tecla tocada. Solo cambian límite y
categoría; lo ya gastado sigue leyendo `computeBudgetProgress` sobre las transacciones
reales, esta pantalla no las toca. Botón "Editar presupuesto" agregado junto al de
eliminar en el detalle (`[id]/page.tsx`).

## [0.29.40] — 2026-08-06

### Nuevo — el buscador global ahora incluye movimientos recurrentes

`SearchOverlay` indexaba cuentas, categorías, comercios, tags y movimientos, pero
ninguna `recurring_rule` — buscar "Netflix" no encontraba la suscripción recurrente
aunque sí encontrara cada cargo ya materializado. Nuevo grupo `"recurring"` en
`SearchGroup` (`lib/search/rank.ts`), indexado hacia `/recurring/{id}` con el mismo
monto compacto que ya usa la lista, excluyendo reglas archivadas. Gateado por
`enabled_modules`: se le pasa `undefined` como `householdId` a `useRecurringRules()`
cuando el módulo `recurring` está apagado, así el hook nunca dispara la query (no hace
falta lazy-load del componente entero, es un hook de 20 líneas que ya vivía en el
bundle del shell vía otras rutas).

## [0.29.39] — 2026-08-06

### Corregido — recurrentes: ingresos y gastos se veían idénticos, sin signo ni color

`RecurringPageContent`, `RecurringMonthCalendar` y `/recurring/[id]` mostraban todos los
montos con `polarity="neutral"` y `showSign={false}` hardcodeado, sin importar
`rule.kind`. Desde que un recurrente puede ser ingreso o gasto (no solo gasto, que era
el único caso cuando se escribió ese código), la lista quedó sin la codificación de
polaridad que el resto de la app sí tiene: mismo color, mismo signo, imposible
distinguir un ingreso de un gasto de un vistazo. Se alinea con el patrón ya establecido
en `TransactionsListContent` — `polarity` por `kind` (`income` → `positive`/aqua,
`expense` → `negative`/texto neutro) y el signo saliendo del propio `value` (negativo
para gasto), no de un prop separado.

### Corregido/Mejorado — varios de la cola de recurrentes

- Botón primario de `/recurring`: "Nueva recurrente" → "Nuevo recurrente" — con
  ingresos y gastos conviviendo, el sustantivo implícito es "movimiento recurrente"
  (masculino), no "regla recurrente".
- En mobile, el botón "Nuevo recurrente" quedaba pegado contra el FAB "+" de la
  TabBar sin aire propio (`pb-6 lg:pb-0` en el wrapper, sin efecto en desktop porque
  ahí no hay TabBar).

## [0.29.38] — 2026-08-06

### Corregido — primera card del carrusel de cuentas en mobile con texto destacado sin motivo

`AccountCarousel` decide qué cuenta es la "destacada" (texto `title` en vez de `body`) y
en qué orden se renderizan las cards a partir de la prop `gridOnDesktop` — pero
`(app)/page.tsx` la pasa fija en `true` (shorthand `gridOnDesktop`), pensada para que el
CSS de `.account-grid-lg` decida el layout real por breakpoint. El componente, sin
embargo, leía esa prop como si significara "estoy renderizando el grid de escritorio
ahora mismo": en mobile heredaba igual el reordenamiento por peso del bento (la cuenta de
mayor saldo primero, no el orden natural del swipe) y el tamaño de texto `title` de la
primera card — resto de cuando esa posición mostraba un total, ya reemplazado por el
patrimonio neto del héroe de arriba. Se agrega `useIsDesktop()` (mismo hook que ya usan
`Overlay`/`AppHeader` para el corte de 1024px) y ambas decisiones —orden y card
destacada— ahora solo aplican cuando `gridOnDesktop && isDesktop`, nunca solo por la
prop.

## [0.29.37] — 2026-08-06

### Corregido — evolución de saldo (90 días) mostraba valores fabricados, no cero antes del primer movimiento

`AccountDetailContent.tsx` reconstruía el gráfico/tabla de evolución arrancando de
`account.currentBalance` y restándole hacia atrás los efectos de cada movimiento dentro
de la ventana — pero `currentBalance` es un campo que el pull en background
(`src/lib/offline/pull.ts`) puede pisar con el valor del servidor a medio recalcular
mientras el outbox todavía tiene transacciones en tránsito: el guard existente
(`hasPendingOutboxFor("transactions")`) es un booleano de household entero, no por
transacción, así que hay una ventana entre el drenado de una entrada del outbox y la
siguiente en la que un pull disparado por realtime puede pisar el `currentBalance` local
(correcto) con un parcial del servidor. Como la reconstrucción arrancaba de ese valor, el
error se propagaba a los dos síntomas reportados a la vez: todos los días anteriores a la
primera transacción real quedaban en una recta plana no-cero (en vez de $0), y el punto de
"hoy" mostraba un valor distinto en cada render, según qué tan a medio terminar estuviera
el último pull.

Reescrito para reconstruir desde `account.opening_balance` sumando los efectos de TODAS
las transacciones locales (que siempre están al día, porque los writes de Dexie son
síncronos y no dependen de la carrera de sync) en vez de restar desde un campo
sincronizado — elimina la dependencia del timing de sync por completo, no solo la
mitiga. Extraída a una función pura y testeada, `computeAccountEvolution()` en
`src/lib/analytics/account-evolution.ts` (antes vivía inline en el `useMemo` del
componente, sin tests).

De paso, `formatValue` del `LineChart` y la columna de la tabla reconvertían el número de
unidades mayores a bigint con `BigInt(Math.round(v * 100))` — un `* 100` hardcodeado que
asume 2 decimales para toda moneda (la misma clase de bug que ya se corrigió en D53 para
el separador numérico). Para ARS el redondeo daba casualmente el valor correcto porque
`decimalsFor("ARS") === 2`, pero para una cuenta en una moneda de 0 decimales (CLP, JPY)
o de 8 (cripto) el resultado hubiera estado mal por varios órdenes de magnitud.
Reemplazado por `fromMajorUnitsUnsafe(v, currencyCode)`, que deriva la escala real en vez
de asumirla.

## [0.29.36] — 2026-08-06

### Corregido — porcentajes con `.toFixed()` hardcodeado, ignoraban el ajuste de decimal

Cola pendiente de la auditoría de formato (D53): ocho lugares mostraban un `%` con
`.toFixed(1)`/`.toFixed(0)` directo — siempre punto decimal, sin importar el ajuste de
Ajustes → Formato. Reemplazados por `formatNumber(value, decimals)`, mismo resolver
central que ya usa el resto de la app: `analytics/page.tsx` (tasa de ahorro),
`analytics/currencies/page.tsx` (% del patrimonio por moneda), `analytics/wrapped/page.tsx`
(tasa de ahorro, cifra grande), `analytics/inflation/page.tsx` (% de inflación, interpolado
en el texto), `analytics/trends/page.tsx` (variación semanal), `OverviewContent.tsx`
(variación de posición), `InstrumentDetailContent.tsx` (peso en el portfolio) y
`performance/page.tsx` (XIRR). Deliberadamente sin tocar `Sparkline.tsx`/`LineChart.tsx`:
sus `.toFixed(1)` son coordenadas de un `<path>` SVG, no números visibles al usuario —
agregarles separador de miles hubiera roto el path.

## [0.29.35] — 2026-08-06

### Corregido — el total del portfolio sumaba posiciones sin precio como si valieran $0

En `OverviewContent`, una posición sin ningún precio de mercado conocido caía en
`value = price ? ... : 0n` y ese `0n` se sumaba igual al `totalValue` del Donut hero — un
patrimonio falso (más bajo del real), el mismo problema que `needs_fx` mueve pero para un
dato distinto (precio de mercado ausente, no FX pendiente). Ahora se excluye del total
(mismo criterio que ya existía para `toBase() === null`) y se cuenta aparte. Nuevo aviso
`investmentsPage.excludedNoPrice`, mismo peso visual que `NeedsFxBanner` pero copy propio
— no se reutiliza el de `NeedsFxBanner`, que está redactado específicamente para FX
pendiente, no para esta causa. `InstrumentDetailContent` ya excluía correctamente estas
posiciones de su propio cálculo de `portfolioTotalValue` (para el peso %) — no tenía el
bug, solo `OverviewContent`.

## [0.29.34] — 2026-08-06

### Cambiado — historial de operaciones: fecha corta con día abreviado, precio sin redondear

Pedido del usuario: la fecha de cada operación en el historial de instrumento pasa de
`formatDateShort` ("6 ago") a `formatDateMedium` ("mié, 6 ago") — mismo formato que ya usa
`TransactionsListContent`, día de la semana incluido. Y el precio unitario de esa misma
línea deja de pasar por `formatAmountCompact`: para una moneda con muchos dígitos (pesos
argentinos, típicamente) redondeaba a "K"/"M" ("AR$ 24,7 K" en vez de "AR$ 24.660,00"),
justo el número completo que esta línea existe para mostrar. Pasa a `formatAmount`, sin
abreviar.

## [0.29.33] — 2026-08-06

### Corregido — data912 mezclaba pesos y dólares bajo la misma moneda "ARS"

Reporte del usuario buscando "YPF" al agregar un instrumento: aparecían "YPFD" y "YPFDD",
los dos etiquetados "Acciones · ARS" sin ninguna forma de distinguirlos. Investigado contra
la API en vivo de data912: **son instrumentos distintos y en monedas distintas**. `YPFD` es
el ticker real de YPF S.A. en pesos (~$7.840). `YPFDD` es `YPFD` + el sufijo "D" — la
variante dólar-cable/MEP del mismo papel, cotizada directamente en dólares (~US$5,18).
Confirmado con el mismo patrón en bonos: `AL30` cierra ~85.850 (pesos) mientras
`AL30D`/`AL30C` cierran ~56 (dólares, coherente con el tipo de cambio implícito).

El código asumía "data912 no separa pesos de dólares" (comentario textual en
`data912.ts`) y hardcodeaba `currencyCode: "ARS"` para absolutamente todo — dato falso
para cualquier ticker con sufijo dólar, de los que hay bastantes en bonos y algunas
acciones. Nueva `detectCurrency()`: un símbolo que termina en "D" o "C" es la variante
dólar SOLO si el símbolo sin esa última letra existe como otro instrumento en la misma
categoría (heurística estructural, no un patrón de texto — `YPFD` también termina en "D"
y es en pesos, así que "termina en D → dólar" habría dado un falso positivo).

Con el fix, la búsqueda ahora muestra "YPFD — Acciones · ARS" y "YPFDD — Acciones · USD":
la distinción que el usuario pedía para no comprar sin saber en qué moneda. Cubierto con 2
tests nuevos en `data912.test.ts` (incluido el caso YPFD que descarta el falso positivo).

## [0.29.32] — 2026-08-06

### Agregado — refresh en vivo, fecha/hora y botón "Actualizar" en el detalle de instrumento

`InstrumentDetailContent` (I4) nunca pedía el precio en vivo por sí misma — solo mostraba
lo que `OverviewContent`/`instruments/page.tsx` hubieran cacheado al montarse ellas. Entrar
acá por link directo (o después de que el cache quedó viejo) mostraba un precio sin que
nada avisara su antigüedad.

Nuevo `refreshPrice()` (mismo patrón que las otras dos pantallas): pide la cotización real
para ESTE instrumento, escribe al cache de `useLatestPrices` de esta misma query, y —vía
el efecto de `useCachedLatestPrices` que ya estaba— al store persistido (D36) para la
próxima visita. Corre al entrar y cada `FOREGROUND_REFRESH_MS` (D50) mientras la pantalla
sigue montada. Header suma un ícono de actualizar manual (junto al de "eliminar de
seguimiento" cuando corresponde — los dos conviven en un wrapper propio, `usePageHeader`
solo acepta un nodo en `right`) y, debajo de la grilla de cantidad/precio, "Valores de
mercado, última actualización: {fecha} a las {hora}" — mismo copy que ya usaba
`OverviewContent`.

## [0.29.31] — 2026-08-06

### Agregado — cadencia de refresco de precios, dentro y fuera de inversiones

Pedido del usuario: definir cuándo y con qué frecuencia se actualizan las cotizaciones.
Antes `OverviewContent`/`instruments/page.tsx` solo pedían el precio real UNA vez al
entrar — quedarse parado en la pantalla con la pestaña abierta nunca reflejaba una
variación, y salir de `/investments` cortaba cualquier actualización por completo hasta
la próxima visita.

Dos cadencias, una sola fuente (`lib/prices/refresh-cadence.ts`):

- **`FOREGROUND_REFRESH_MS` (5 min)** — mientras una pantalla de inversiones está
  montada, además del fetch al entrar. Aplicado a los mismos efectos de refresh en vivo
  que ya existían en `OverviewContent` e `instruments/page.tsx` (solo se agregó el
  `setInterval`, sin tocar la lógica de fetch/escritura de cache).
- **`BACKGROUND_REFRESH_MS` (20 min)** — nuevo `useBackgroundPriceSync()`, montado una
  sola vez en `(app)/layout.tsx` (todo el shell autenticado, no solo `/investments`):
  mientras el household tiene el módulo `investments` habilitado y tiene instrumentos con
  proveedor real, refresca en segundo plano aunque el usuario esté en cualquier otra
  pantalla de la app. Escribe SOLO en el store persistido (`useInstrumentPricesStore`,
  D36) — nunca en el cache de `useLatestPrices`, porque cada pantalla arma su query key
  con un subconjunto distinto de instrumentIds (tenidos vs. todo el catálogo) y no hay una
  sola key a la que escribirle; el store persistido es el canal que de verdad propaga a
  cualquier pantalla montada, sea cual sea su key. No dispara si la pestaña está en
  background (`document.visibilityState === "hidden"`) — no vale la pena la red/batería
  por un dato que nadie está mirando en ese instante.

`InstrumentDetailContent` queda fuera de esta pasada a propósito — nunca tuvo su propio
refresh en vivo (solo lee lo que otras pantallas ya cachearon) y agregarle uno con botón
"Actualizar" + fecha/hora es la tarea siguiente, ya pedida aparte.

## [0.29.30] — 2026-08-06

### Corregido — una posición sin precio conocido mostraba "$0,00" en vez de "—"

D36/D45 ya resolvían "sin dato todavía, se usa el último cache mientras resuelve la API" —
pero el caso "nunca hubo ningún dato, ni cache ni API" seguía cayendo en el fallback
`0n` de `value = price ? ... : 0n`, así que una posición realmente tenida (con cantidad
> 0) pero sin ninguna cotización se veía como si valiera literalmente cero — un P&L de
"−100%" incluido, ambos números inventados. `OverviewContent` (fila de posición: valor,
variación, precio) e `InstrumentDetailContent` (hero de valor y P&L no realizado) ahora
muestran "—" en ese caso puntual, distinto del fallback "Sin cotización" que ya existía
para needs_fx (causa distinta: FX pendiente vs precio de mercado ausente — no se
conflaron). `Instrumentos` ya lo hacía bien desde la reescritura anterior.

## [0.29.29] — 2026-08-06

### Corregido — el scope switcher quedaba pegado al borde superior en desktop

Reporte del usuario con captura: en desktop, el segmentado Personal/Compartido/Todo del
header quedaba a ~10px del borde del viewport. Causa: `.app-shell` solo reserva
`padding-top: var(--safe-top)` (el inset del notch/isla dinámica, que en desktop vale 0) y
el `AppHeader` de 56px centra su contenido — sin nada de aire propio, ese centrado deja
poco margen. Se agrega `padding-top` extra en el breakpoint `lg:` (1024px, mismo que usa
el resto del shell) — mobile no se toca, ahí el header sí tiene que quedar pegado arriba,
justo después del safe-area.

## [0.29.28] — 2026-08-06

### Corregido — separador de miles y decimal podían quedar iguales ("1,500,00")

Reporte del usuario, con captura: un monto se veía como "AR$ 1.500,00" con el separador de
miles y el decimal siendo el mismo carácter en algunos casos, según la combinación de
idioma de la UI y el ajuste de Ajustes → Formato. Causa raíz: **dos fuentes de verdad
distintas para los dos separadores**. El decimal ya pasaba por
`decimalSeparatorForLocale()`, que sí lee el ajuste guardado — pero el de MILES salía de
`Intl.NumberFormat(numberLocaleForUiLocale(locale))`, atado únicamente al idioma de la UI,
sin ninguna noción del ajuste. Con el ajuste en "coma" y la UI en inglés: `Intl` agrupaba
con coma (así agrupa en-US) y el decimal —correcto según el ajuste— también era coma. Dos
separadores iguales, número ambiguo.

Nuevo `src/lib/money/number-format.ts`: `resolveSeparators()`/`currentSeparators()`
resuelven AMBOS caracteres de una sola vez (el de miles siempre el opuesto del decimal ya
resuelto, nunca de una fuente aparte) y `groupDigits()` inserta el separador de miles a
mano, sin pasar por `Intl.NumberFormat` en ningún punto de la app. Reemplaza el
agrupamiento en `formatAmount`/`formatAmountCompact`/`formatNumber`
(`lib/money/format.ts`), en `<Amount>` (el único componente JSX que formatea plata) y en
`FxEditor` (mismo bug, mismo patrón, encontrado en la misma pasada). `decimalSeparatorForLocale()`
en `i18n/formatting.ts` pasa a delegar en el mismo resolver, sin cambiar su contrato
público — todo el código de parseo de teclado numérico que ya la llamaba sigue igual.

Verificado en vivo forzando el ajuste a "coma" con la UI en inglés: antes de este fix el
comportamiento habría sido "1,500,00"; con el fix, "1.500,00" — separadores distintos,
sin ambigüedad. Cubierto con tests nuevos en `number-format.test.ts` y casos agregados a
`format.test.ts` que reproducen exactamente la combinación que rompía.

Pendiente, anotado aparte (no en esta pasada): varios `%` en analytics/inversiones siguen
usando `.toFixed(1)` hardcodeado en vez de este mismo resolver — cosmético (solo el
carácter decimal, sin colisión de separadores posible en un porcentaje), no la causa del
reporte del usuario.

## [0.29.27] — 2026-08-06

### Quitado — gráfico de fluctuación del detalle de instrumento

Pedido del usuario: la fluctuación histórica (selector de rango + `LineChart`, agregada en
la pasada anterior) demanda más trabajo del que vale ahora mismo — no es el foco actual de
la app. Se saca por completo de `InstrumentDetailContent`, junto con todo lo que existía
solo para sostenerla: `priceSnapshotsRepo.historyFor()`, `usePriceHistory()` y
`src/lib/prices/history-range.ts` (+ su test) se eliminan — no quedaba ningún otro
consumidor. También se va la variación "↑ X% hoy" que vivía pegada al precio actual, ya
que dependía de la misma serie histórica. El resto del detalle (valor, P&L, cantidad,
precio promedio/actual, toggle de moneda, historial de operaciones, registrar operación,
eliminar de seguimiento) queda intacto.

## [0.29.26] — 2026-08-06

### Corregido — "Registrar operación" arrastraba el instrumento/precio del anterior

Reporte del usuario: entrar al detalle de un instrumento, tocar "Registrar operación",
volver atrás, entrar a OTRO instrumento y tocar "Registrar operación" de nuevo mostraba el
ticket y precio del instrumento ANTERIOR, no del que se acababa de abrir.

Causa: `trades/new/page.tsx` es la misma ruta (`/investments/[portfolioId]/trades/new`)
para cualquier instrumento — solo cambia `?instrumentId=`. Next.js reutiliza la misma
instancia del componente entre esas navegaciones, así que el `useState` de
instrumento/cantidad/precio/cuenta quedaba pegado. Se separa en un componente interno
(`NewTradeForm`) con `key={instrumentIdParam}`: un `key` distinto por cada instrumento (o
por "ninguno") fuerza a React a desmontar y remontar limpio en vez de reusar la instancia
— mismo criterio que "`key={id}` en el detalle" del recipe de master-detail de
`CLAUDE.md`, aplicado acá aunque esta ruta todavía no sea master-detail en sí. El ref que
evita reaplicar el prefill dos veces ya no necesita trackear el id anterior: el `key` del
padre garantiza que arranca en `false` en cada instrumento distinto.

Verificado en vivo contra el dev server: detalle de AAPL → Registrar operación (prefill
AAPL, $24.660) → atrás → detalle de GOOGL → Registrar operación (prefill GOOGL, $9.750,
sin rastro de AAPL).

## [0.29.25] — 2026-08-06

### Cambiado — toggle de moneda más compacto: "Original"/"{currency}"

Pedido del usuario, con referencia visual: "Moneda original"/"En {currency}" ocupaba
demasiado texto para un `SegmentedControl` de dos opciones. Ahora dice "Original"/"USD"
(o la moneda base que corresponda) — mismo componente, mismo comportamiento, solo el
copy de `investmentsPage.viewOriginalCurrency`/`viewBaseCurrency` en los tres idiomas.

## [0.29.24] — 2026-08-06

### Corregido — bug de escala: los precios de inversión se mostraban 100 veces más chicos

Reporte del usuario, verificado contra Investing.com: el CEDEAR de Tesla figuraba a AR$
150,00 cuando el valor real ronda los AR$ 33.000+. La causa era doble:

1. **Bug de escala (el grave, afecta a TODOS los instrumentos con datos reales).**
   `price_snapshots.close`/`trades.price` son `numeric` en unidades MAYORES (pesos,
   dólares — un AAPL CEDEAR real a $24.660 se guarda como `24660`, no como centavos).
   Pero en la UI ese número pasaba directo a `BigInt(Math.round(price.close))` y de ahí a
   `money()`, que espera el bigint ya en unidades MÍNIMAS — el mismo `24660` se
   interpretaba como "24660 centavos" = "$246,60", cien veces menos. Nuevo
   `fromMajorUnitsUnsafe(value, currency)` en `lib/money/money.ts` (inverso de
   `toMajorUnitsUnsafe`, que ya existía) hace la conversión real
   (`value × 10^decimalsFor(currency)`) en los ocho puntos afectados:
   `OverviewContent` (valor de posición ×2, precio en `PositionRow`), `InstrumentDetailContent`
   (valor, precio actual, precio de cada operación del historial), `instruments/page.tsx`
   (precio de la lista) y `performance/page.tsx` (valor actual para el XIRR). De paso,
   `trades/new/page.tsx` dejaba de asumir `* 100` fijo al construir `netAmount` — ahora usa
   `10 ** decimalsFor(instrument.currencyCode)`, mismo criterio, para cuando algún día haya
   un instrumento en una moneda de más o menos de 2 decimales.

2. **Un `price_snapshots` manual "de hoy" tapaba la cotización real del proveedor.**
   `/api/prices` devolvía el snapshot más reciente de HOY sin verificar de dónde salía: si
   alguien cargó un precio a mano en un instrumento que además tiene proveedor real
   (`data912`/`coingecko`), esa entrada manual ganaba todo el día, aunque el proveedor
   tuviera un dato fresco. Ahora el snapshot de hoy solo se usa como cache si su `provider`
   coincide con `instrument.price_provider` — o si el instrumento no tiene proveedor
   (FCI, plazo fijo, inmuebles: ahí el manual sigue siendo la fuente legítima, sin cambios).
   Cubierto con 3 tests nuevos en `src/app/api/prices/route.test.ts`.

## [0.29.23] — 2026-08-06

### Agregado — editar nombre y eliminar un portfolio de inversiones

Reporte del usuario: después de crear un portfolio no había forma de renombrarlo ni de
eliminarlo.

`portfoliosRepo` suma `rename()` y `softDelete()` (`deleted_at`, mismo patrón que el resto
de las entidades raíz — la policy de `UPDATE` de `portfolios` ya lo permitía, no hizo falta
migración). El ícono de lápiz en el header de `OverviewContent` abre una `Sheet` con el
nombre editable y, debajo, "Eliminar portfolio".

**El borrado se bloquea si el portfolio tiene operaciones cargadas** — son movimientos
reales y `CLAUDE.md` no los deja tocar; se sigue el mismo criterio de A2 para el botón
"muerto": en vez de un botón deshabilitado sin explicación, directamente no se dibuja y
queda un texto explicando por qué. Sin operaciones (justo el caso donde el overview cae en
el `EmptyState` temprano en vez del render completo), el borrado sí está disponible — la
`Sheet` de edición vive en las dos ramas del componente para cubrir ese caso. Sin
confirmación adicional (CLAUDE.md § "reversible, no confirmable" — mismo criterio que
`goals/[id]/page.tsx`): borra y vuelve a la lista con un toast.

## [0.29.22] — 2026-08-06

### Cambiado — "Instrumentos" ahora es solo símbolo + precio de mercado, sin badges

Pedido del usuario: quería la lista de "Instrumentos" como una tabla de cotizador (tipo
Investing) — símbolo, nombre y precio de mercado, sin el badge "Actualizado"/"Manual" por
fila ni el botón de actualizar/editar individual que traía desde D34/D42.

Se saca `PriceStatus` (badge + botón) de cada fila y se muestra directo el precio cacheado
(D36) formateado con `<Amount>`/`formatAmountCompact`, sin estado visible. Las dos
capacidades que vivían en la hoja de edición de esta lista ya estaban duplicadas en el
detalle del instrumento (I4) desde la pasada anterior — no se perdió nada, se sacó la
redundancia:

- Cargar precio a mano para un instrumento sin proveedor (I12: FCI, plazo fijo, inmuebles)
  → ya existía en `InstrumentDetailContent` ("Cargar precio a mano").
- Sacar un instrumento de seguimiento → ya existía ahí mismo (D39, ícono bookmark).

Con eso, `src/app/(app)/investments/instruments/page.tsx` pierde el estado `editing`, la
`Sheet` de edición/borrado y sus imports (`Input`, `Button`, `Sheet`, `PriceStatus`,
`instrumentsRepo`) — el clic en la fila sigue yendo al detalle del instrumento, que es
donde viven esas dos acciones ahora. `classify()`/`STALE_HOURS` (el cálculo de fresco/viejo
para el badge) también se van, sin reemplazo: no hay ningún indicador de antigüedad en esta
pantalla. "Actualizar" en el header sigue igual, refrescando todos los instrumentos con
proveedor de una vez.

Namespace `instrumentsListPage`: se borran las claves `removeFromList`/`removed`
(exclusivas de la Sheet que se fue) en los tres idiomas. `updatePrice`/`price` se quedan —
las sigue usando la Sheet de precio manual de `InstrumentDetailContent`.

## [0.29.21] — 2026-08-06

### Corregido — el bloqueo por PIN/biométrico no se activaba al pasar a background

Reporte del usuario: con el PIN o el biométrico activados, minimizar la PWA, pasar a otra
app y volver mostraba el contenido directo, sin pedir desbloqueo — solo cerrar la PWA por
completo (matar el proceso) re-armaba el gate.

Causa: `PinGate` guardaba el estado "desbloqueado en esta sesión" en `sessionStorage`, que
sobrevive minimizar/cambiar de app — solo se pierde al cerrar la pestaña/proceso de verdad.
Y aunque hubiera existido una forma de invalidarlo, minimizar no dispara un remount de
React, así que nada iba a releerlo de todos modos. Se agrega un listener de
`visibilitychange`: apenas `document.visibilityState` pasa a `"hidden"` (la señal real de
"salió de primer plano" en una PWA — a diferencia de un `blur` de ventana, que dispara con
cualquier cambio de foco sin salir de la app), se limpia el desbloqueo de la sesión. Al
volver a mostrarse, el gate ya está re-armado.

De paso se corrige un bug latente relacionado: `PinGate` y `usePinUnlocked()` (usado por
`AccountPickerSheet`/`PayCardSheet` para ocultar saldos pre-auth) cada uno mantenía su
propio `useState(readSessionUnlocked)` — dos copias del mismo booleano, sin suscripción
entre sí. Aunque el `visibilitychange` de `PinGate` limpiara `sessionStorage`, la copia de
`usePinUnlocked()` en otro componente ya montado no se habría enterado hasta su próximo mount.
Ahora las dos leen de un store de Zustand compartido (sin `persist`: `sessionStorage` sigue
siendo la persistencia real; el store es solo la capa reactiva), así que un cambio en
cualquiera de los dos lugares se ve en el otro al instante.

## [0.29.20] — 2026-08-06

### Corregido — el mensaje de "no coinciden" quedaba pegado al reingresar el PIN

Reporte del usuario: al activar el bloqueo por PIN (Ajustes → Seguridad), si la confirmación
no coincidía con el PIN elegido, el mensaje de error se mantenía en pantalla durante todo el
reintento — daba la sensación de que algo seguía mal aunque el usuario ya estuviera tipeando
de nuevo desde cero. `handleKey()` en `src/app/(app)/more/security/page.tsx` solo limpiaba
`mismatch` en la rama de `backspace`; al tipear un dígito nuevo después de un error, el
mensaje quedaba visible hasta completar los 6 dígitos otra vez. Ahora se limpia apenas se
toca cualquier tecla, dígito o backspace.

## [0.29.19] — 2026-08-06

### Corregido — el changelog público se veía cortado a mitad de frase

Reporte del usuario: algunas entradas de "Novedades" (Más → Acerca de) se veían truncadas
dentro de la app. `CHANGELOG-PUBLIC.md` no tenía nada faltante — la propia regla del
archivo permite "dos líneas como máximo" por ítem cuando hace falta, y varias entradas ya
usaban esa segunda línea envuelta (indentada, sin el guion inicial (`-`), convención
estándar de Markdown para continuar un ítem de lista).

`parsePublicChangelog()` (`src/lib/changelog/parse-public-changelog.ts`) es un parser de
línea, no de Markdown genérico, y su regex de ítems (`/^-\s+(.+)$/`) solo reconocía la
primera línea de cada bullet. La segunda línea no matcheaba ningún patrón del loop (no es
versión, no es heading, no arranca con el guion (`-`)) y cayó siempre en el `continue` genérico —
se perdía en silencio, así que el texto se veía cortado justo donde envolvía la línea.
Ahora una línea no vacía que no matchea nada, con un grupo de ítems activo, se une con un
espacio al último ítem — no es un parser de Markdown completo (sigue sin soportar
sub-listas ni otra sintaxis), pero cubre exactamente el caso que la propia guía de estilo
del archivo declara como válido.

## [0.29.18] — 2026-08-06

### Agregado — toggle "moneda original / moneda base" en el detalle de instrumento (I4)

Pedido del usuario: ver un CEDEAR en pesos argentinos (su moneda de cotización) con la
opción de pasarlo a dólares (la base del household), igual que ya existía en el overview
del portfolio (D34) pero ahí era por-instrumento-en-cartera, no dentro del detalle de uno
en particular.

Mismo mecanismo que `OverviewContent`: `fxRepo.resolve()` una sola vez para el par
`instrument.currencyCode → household.baseCurrency` (acá acotado a un instrumento, no a la
lista de monedas en cartera), `convert()` sobre el valor/P&L/precio promedio/precio actual,
y `needs_fx` respetado — sin cotización, se muestra "pendiente de cotizar", nunca un
número inventado. El toggle (`SegmentedControl`) solo se dibuja cuando la moneda del
instrumento difiere de la base del household; si coinciden, sería puro ruido.

## [0.29.17] — 2026-08-06

### Agregado — "Instrumentos" reemplaza a "Estado de los precios"; fluctuación histórica en I4

Pedido del usuario: "estado de los precios" no comunicaba nada útil — los precios siempre son
los de mercado, y el ajuste manual (I12) ya se resuelve desde ahí mismo. Se reemplaza por
"Instrumentos" (`/investments/instruments`, antes `/investments/prices`, que queda como
`redirect` de compatibilidad — CLAUDE.md § convención de rutas, punto 5), con dos secciones:
"En tu portfolio" (lo que ya se compró — obligatorio, son los precios que de todas formas hay
que mantener actualizados) y "En seguimiento" (instrumentos sin posición que el household
agregó solo para hacerles seguimiento). Cada fila ahora navega al detalle del instrumento
(`positions/[instrumentId]`, I4) — antes solo se llegaba ahí desde una posición con operaciones
cargadas, así que un instrumento en seguimiento puro no tenía forma de abrir su detalle.

El botón de actualizar precio de cada fila vive en el `right` de `ListRow` (no en `value`) con
`stopPropagation()` — con la fila ahora clickeable, ponerlo en `value` habría anidado un
`<button>` dentro del `<button>` que `ListRow` arma cuando `onClick` está presente sin `right`.

"Agregar instrumento" se saca de `OverviewContent` (el overview del portfolio) y queda solo
en "Instrumentos" — la navegación pasa a ser mi portfolio → Instrumentos → Agregar instrumento,
como pidió el usuario.

`InstrumentDetailContent` (I4) suma un gráfico de fluctuación con selector de rango (semana /
mes / 6 meses / año — `PRICE_HISTORY_RANGES`, `sinceIsoForRange()`) sobre `price_snapshots`
(nuevo `priceSnapshotsRepo.historyFor()` / `usePriceHistory()`). **Decisión explícita, no un
recorte silencioso**: no hay rango "día". `price_snapshots` guarda un cierre por instrumento
por día (lo escribe el cron `daily-price-sync`) — no hay granularidad intradía, así que un
gráfico de "hoy" mostraría como mucho dos puntos, exactamente lo que CLAUDE.md § "Mínimos de
historial" dice que no hay que hacer ("un gráfico con dos puntos enseña una tendencia que no
existe"). Además `SegmentedControl` tiene un tope duro de 4 opciones en su propio contrato
("más de 4 es un Sheet"), y 5 rangos lo hubiera violado. La variación del día se sigue
mostrando — como texto ("↑ 2.3% hoy") junto al precio actual, calculada entre los dos cierres
más recientes, no como gráfico. Mismo criterio de mínimos para cualquier rango: con menos de
`MIN_HISTORY_POINTS` (3) cierres reales, se muestra cuánto historial falta en vez del gráfico.

Nuevo botón "Eliminar de seguimiento" (ícono bookmark, `IconButton` en el header) en I4 — solo
visible cuando el instrumento es propio del household (no del catálogo global, Patrón C) y no
tiene posición, mismo criterio que ya tenía la hoja de edición de "Instrumentos". Reutiliza
`instrumentsRepo.deleteUnused()`, ya existente.

Namespace de i18n `pricesStatusPage` renombrado a `instrumentsListPage` en los tres idiomas.

## [0.29.16] — 2026-08-06

### Agregado — "Registrar operación" desde el detalle de instrumento (I4)

Antes la única forma de cargar una compra/venta era desde el listado de "mi portfolio" y
elegir el instrumento a mano en la hoja de `trades/new`, aunque ya se estuviera parado en el
detalle de ese mismo instrumento con su ticket, su moneda y su cotización a la vista.

`InstrumentDetailContent` suma un botón "Registrar operación" que navega a
`/investments/[portfolioId]/trades/new?instrumentId=<id>`. No se duplicó la pantalla de carga:
`trades/new/page.tsx` lee `?instrumentId=` con un `useEffect` (antes del `if (!household ||
!userId) return null`, porque es un hook y tiene que correr siempre) y llama al mismo
`handleSelectInstrument` que ya usa la hoja de selección manual — mismo camino, mismo
`priceSnapshotsRepo.refreshFromProvider()` para prellenar el precio de mercado. Un `useRef`
evita reaplicar el prefill si `instruments` todavía no cargó en el primer render o si el
usuario después cambia el instrumento a mano.

### Corregido — falso positivo de TypeScript en `family-invite-email.spec.ts`

`npx tsc --noEmit -p .` fallaba en `e2e/family-invite-email.spec.ts:47` con `Property
'inviteId' does not exist on type 'never'` — no relacionado con este cambio, preexistente
desde J3 (v0.29.x). Causa: `sendRequestBody` es un `let` de módulo cuya única reasignación
vive dentro del closure de `page.route(...)`; TypeScript no hace control-flow analysis a
través de ese límite de función, así que en el punto de uso lo sigue viendo con su tipo
inicial (`null`), y `?.` sobre un tipo ya reducido a `null` colapsa a `never`. Es un límite
conocido de TS con variables mutadas solo dentro de callbacks, no un bug del test en sí — se
resuelve con un cast explícito en el punto de lectura (`(sendRequestBody as {...} | null)?.`),
sin tocar el comportamiento del test.

## [0.29.15] — 2026-08-06

### Agregado — cache persistido de precios: nunca más "$ 0,00" al entrar al portfolio

A veces entrar a "mi portfolio" no llegaba a cargar/actualizar los valores de mercado a tiempo
(API lenta, sin red, timing) y esas posiciones se mostraban en `$ 0,00` — el fallback de `value =
price ? ... : 0n` cuando todavía no había ningún precio. Nuevo `useInstrumentPricesStore`
(Zustand + `persist`, localStorage) guarda el último precio conocido por instrumento, sobrevive
recargas y sesiones. Nuevo `useCachedLatestPrices()` envuelve `useLatestPrices()`: mientras la
consulta real (cache de `price_snapshots` o el refresh en vivo que ya se agregó en D34) no
resolvió, rellena con el último valor conocido — nunca al revés, un dato fresco siempre gana.

`OverviewContent`, `InstrumentDetailContent` y `/investments/prices` dejan de bloquear el render en
`pricesQuery.isLoading`: con el cache persistido ya hay algo real para mostrar de entrada, así que
esperar la consulta ya no tiene sentido — es exactamente el escenario que generaba el "$ 0,00".

## [0.29.14] — 2026-08-06

### Agregado — push notifications para invitaciones recibidas, nuevo miembro del hogar y nueva versión

Auditoría previa (D35): `recurring_reminders` ya mandaba push cuando se materializa un
recurrente — nada que construir ahí. Los otros tres pedidos solo tenían el camino de mail; el
push nunca existía porque los dos primeros no encajan en el modelo de `send-push`
(household-scoped, filtrado por `notification_preferences` de household+profile) — "te
invitaron" es ANTES de ser miembro de nada, y "nueva versión" no es de ningún hogar en particular.

`send-push` suma un segundo modo de destinatario: `profileIds` explícito sin `householdId`,
filtrado por la nueva `profile_notification_preferences` (una fila por perfil, sin household) en
vez de `notification_preferences`. Sin `profileIds` en ese modo es un broadcast a todo dispositivo
suscrito — reservado a `service_role` o a `profiles.is_app_admin`.

- **Invitación recibida** (`household_invite`): nuevo trigger `notify_invite_created()` en
  `household_invites` — busca si el mail de la invitación coincide con una cuenta ya existente
  (`auth.users`, consultado directo desde la función SQL) y le manda push. Sin cuenta todavía, el
  mail sigue siendo el único camino — nadie recibe un push sin haberse registrado antes.
- **Alguien se unió a tu hogar** (`household_joined`): `notify_invite_accepted()` (el trigger que
  ya mandaba el mail al owner/admin) suma una segunda llamada a `send-push` con los mismos
  destinatarios. Nueva columna `notification_preferences.household_joined`.
- **Nueva versión disponible** (`app_update`): sin disparador automático — encender un envío que
  sale solo con cada deploy es una decisión de producto que no se toma sola (mismo criterio que ya
  regía para el resto de `send-push`). Nuevo botón "Avisar sobre nueva versión" en el panel del
  operador, con confirmación explícita (es un broadcast, no se puede deshacer) — pega a un Route
  Handler propio (`/api/admin/notify-app-update`) que reenvía la sesión del operador a `send-push`,
  nunca `service_role` fuera de una Edge Function/cron.

`/more/notificaciones` suma los tres toggles nuevos (`householdJoined` junto a los household-scoped
existentes; `inviteReceived`/`appUpdates` en una sección aparte, por perfil).

## [0.29.13] — 2026-08-06

### Agregado — "Estado de precios" ahora es una lista de seguimiento editable

Antes esa pantalla solo listaba instrumentos con al menos una operación cargada. Ahora lista todo
el catálogo visible del household (Patrón C: global + propio) — un instrumento se puede querer
seguir de precio sin haber comprado nada todavía. "+" reusa el mismo buscador de I7 (no una
segunda forma de crear un instrumento), y un botón "Actualizar" en el header dispara el mismo
refresh en vivo que ya corría solo al entrar. Nuevo `instrumentsRepo.deleteUnused()` — solo se
ofrece eliminar un instrumento propio del household sin ninguna operación cargada; uno del
catálogo global o con historial no se puede borrar (la FK de `trades` lo rechazaría igual, la UI
ya lo filtra antes).

### Cambiado — el overview y el detalle de instrumento dejan de mostrar un badge de frescura por fila

`PositionRow` (overview) e `InstrumentDetailContent` (I4) mostraban "Actualizado"/"Manual" por
posición, sin reflejar nunca un precio en vivo (solo el cache de `price_snapshots`, que escribe el
cron diario). Ahora, al entrar a un portfolio, se piden en vivo las cotizaciones de todo lo que
está en cartera una sola vez — escritas directo en el cache compartido de `useLatestPrices`, así
que el detalle de un instrumento las ve sin volver a pedirlas — y la pantalla declara un único
"Valores de mercado, última actualización: {fecha} a las {hora}" en vez de un badge por fila. Nuevo
`formatTimeOfDay()` (`i18n/formatting.ts`) para la hora, derivada del locale vía `Intl` como el
resto de las fechas — no hay ajuste de 12h/24h en Ajustes → Formato todavía. El detalle de
instrumento sin proveedor (FCI, plazo fijo) conserva un link simple "Cargar precio a mano", sin
badge ni botón de "actualizar" que reimplique volver a pedir el mercado.

**Diverge a propósito del diseño real** (I3/I4 en `bloque-i-inversiones.html` sí llevan un badge de
frescura condicional) — decisión de producto tomada en vivo con el usuario, documentada acá para
que quede explícita y no se "restaure" mirando el archivo de diseño viejo.

## [0.29.12] — 2026-08-06

### Agregado — histórico completo en el changelog público, desde el origen del proyecto

`CHANGELOG-PUBLIC.md` solo tenía las últimas versiones (desde 0.29.4). Se completa hacia atrás
hasta 0.1.0, agrupando ~90 versiones técnicas en ~20 entradas por hito user-facing real (mismo
criterio ya documentado en el archivo: nada de refactors, RLS, tipos o infraestructura) más una
sección narrativa "El principio" con el origen del proyecto (basada en `docs/00-producto.md`).

`parsePublicChangelog()` suma soporte para un heading `##` que no matchea el formato de versión — antes
esas líneas se perdían en silencio (ni error ni contenido, el parser las ignoraba sin más). Ahora
son una entrada `type: "narrative"` con párrafos de prosa real (líneas consecutivas sin blanco se
unen en un párrafo, como Markdown estándar), intercalada en su lugar cronológico. Un único heading
está en una lista de exclusión explícita (`"Cómo escribir una entrada acá"`, las reglas de edición
del archivo) para que nunca se renderice dentro de la app. `ChangelogContent.tsx` la muestra con el
mismo tratamiento visual que la cita de `/more/about` (borde izquierdo, cursiva) — prosa
subordinada al listado de versiones, no un dato de la app.

## [0.29.11] — 2026-08-06

### Agregado — changelog público dentro de la app (Más → Acerca de → Novedades)

`CHANGELOG.md` es técnico — pensado para quien programa Perze, no para quien la usa. Nuevo
`CHANGELOG-PUBLIC.md`: un documento paralelo, en español, con sus propias reglas de tono/formato/
longitud escritas adentro del archivo (qué entra, qué no, cómo describir un bug arreglado desde el
síntoma y no la causa técnica). `CLAUDE.md` suma la regla de mantenerlo actualizado junto con
`CHANGELOG.md` cuando el cambio es user-facing, y de no forzar una entrada cuando no lo es.

Nueva pantalla `/more/changelog` (Server Component: lee y parsea el `.md` en el servidor, sin
cliente de Supabase — `parsePublicChangelog()` es un parser de línea a medida del formato fijo del
archivo, no un parser de Markdown genérico) con un `ListRow` nuevo desde `/more/about`. El
contenido queda deliberadamente solo en español — traducir cada entrada a los tres idiomas en cada
versión es un costo de mantenimiento recurrente que no se paga para este proyecto; la UI alrededor
(título, estado vacío) sí pasa por `next-intl` como el resto de la app.

## [0.29.10] — 2026-08-06

### Corregido — la captura por voz no reconocía "ingresaron", moneda ni tags

Bug reportado en vivo: dictar "ingresaron 2500 dólares de sueldo" no cambiaba el toggle
gasto/ingreso, no detectaba USD, y no encontraba la categoría "Sueldo". La causa real era una
sola — `detectKind()` (`parse-voice.ts`) solo cubría 1ª persona singular ("ingresé"/"ingrese");
"ingresaron" (3ª plural, la forma real en que alguien narra "me depositaron el sueldo") no
matcheaba nada, así que `kind` quedaba `null`, y sin `kind` la categoría se buscaba entre las de
GASTO en vez de las de ingreso — "Sueldo" nunca iba a aparecer ahí. La cadena de wiring
kind→categoría ya estaba bien armada (`CaptureFlow.tsx` ya llamaba `setKind()` cuando `kind` venía
no-nulo); el fix es sumar más conjugaciones a las tres listas de verbos (gasto/ingreso/transferencia).

### Agregado — la captura por voz ahora reconoce moneda y tags

`parseVoiceCapture()` suma `currencyCode`: reconoce dólares/euros/reales y "pesos" calificado por
país (uruguayos/argentinos/mexicanos/chilenos) — "pesos" a secas se queda en `null` a propósito,
es ambiguo entre cuatro monedas y adivinar mal es peor que no tocar nada. Si hay UNA sola cuenta en
la moneda detectada, `CaptureFlow` la selecciona sola (el destino es obvio); con cero o más de una,
no adivina — el monto entra como "moneda original" sobre la cuenta ya elegida, convertido a su
moneda (mismo mecanismo que ya usa el prefill de "pagar tarjeta"), y el usuario cambia de cuenta a
mano si hacía falta otra.

Nuevo `matchVoiceTags()` — a diferencia de la categoría (una sola), los tags no son excluyentes:
busca cada tag del household en la frase completa (no solo en el comercio) y aplica todos los que
aparecen, p. ej. "es reembolsable y del cliente" aplica los dos tags a la vez.

### Arreglado — `SegmentedControl` quedaba más ancho que sus opciones dentro de una columna flex

Dentro de cualquier `display: flex; flex-direction: column` (el contenedor más común de la app),
`align-items: stretch` —el default del padre— estiraba el control al ancho completo aunque su
`display` interno fuera `inline-flex`, dejando el relleno de superficie con un hueco vacío del lado
derecho de las opciones. `alignSelf: "flex-start"` en la raíz lo saca de ese estiramiento sin
importar el padre — afecta a las ~13 pantallas que usan el componente, no solo al toggle de `/add`
donde se reportó.

## [0.29.9] — 2026-08-06

### Corregido — agregar una moneda sin tocar el rate la marcaba "Custom" y "Estándar" la borraba de la lista

Dos bugs relacionados en `/currencies`. Primero: `handleSaveOverride` era el único botón para
"agregar una moneda", así que aceptar la cotización sugerida tal cual (sin editarla) igual creaba
un override manual con `quoteKind: "custom"` — el chip decía "Custom" aunque nadie hubiera tocado
nada. Ahora, solo para el flujo de agregar (`addedResolution` presente) y solo si el rate final
coincide con el sugerido, se guarda una preferencia en vez de un override; editar el valor, o
reabrir una moneda ya existente, sigue guardando "custom" siempre — "Guardar override" ahí significa
exactamente eso.

Segundo, más grave: `currencies` (la lista visible) salía de `accounts ∪ overrides` — una moneda sin
cuenta propia (como EUR agregada solo para trackear su cotización) dependía por completo de tener un
override vigente para aparecer. Elegir "Estándar" en el picker de blue/CCL llama a
`clearManualOverride`, así que esa moneda desaparecía de la lista entera sin ningún rastro. Con
USD↔ARS y USD↔UYU no se notaba porque esas monedas ya tienen cuentas que las anclan por otro lado.
Nuevo `fxRepo.listPreferenceCurrencies()` — las monedas con una preferencia elegida (aunque nunca
hayan tenido override) también cuentan como ancladas, y `handleSelectQuoteKind` ya guardaba esa
preferencia junto con limpiar el override, así que el fix es sumar esta tercera fuente al `useMemo`
de `currencies`.

### Agregado — eliminar una moneda de la lista de tipos de cambio

Nuevo botón (solo si ninguna cuenta usa esa moneda — con una cuenta, la moneda sigue necesitando su
cotización a la base pase lo que pase) que borra las dos anclas juntas (`fxRepo.forgetCurrency()`):
el override si lo hay y la preferencia. Dejar cualquiera de las dos viva la resucitaría en la lista
sola.

## [0.29.8] — 2026-08-06

### Agregado — Permisos y visibilidad distingue cuentas homónimas por ícono, moneda y país

`/family` → Permisos y visibilidad listaba las cuentas solo por nombre: dos cuentas "Itaú" (una en
UYU, otra en USD, o una en cada país) eran indistinguibles sin abrir cada una a ciegas. Cada fila
ahora lleva el mismo ícono de tipo de cuenta con su color (`ACCOUNT_KIND_ICON`/`accountColorVar`,
ya usados en `/accounts`) más `tipo · moneda · país` en el `meta` — el mismo trío que
`AccountsListContent`, agregando la moneda explícita porque ahí la aporta el saldo formateado y acá
no hay saldo que mostrar.

## [0.29.7] — 2026-08-06

### Corregido — el total del portfolio sumaba montos de monedas distintas sin convertir

Bug de plata real, no solo UX: `totalValue` en el overview de un portfolio sumaba el `value` crudo
de cada posición **sin convertir a la moneda base**, aunque instrumentos de distinta moneda (un
CEDEAR en ARS junto a una acción en USD, con base UYU) dieran un bigint sin sentido. No se había
manifestado antes porque hasta 0.29.4 el buscador de instrumentos (I7) no traía nada fuera de la
moneda base con la que se probaba. `OverviewContent.tsx` ahora resuelve el rate de cada moneda en
cartera (`fxRepo.resolve`, mismo criterio que cualquier otra conversión de la app) antes de sumar,
y **excluye del total las posiciones sin cotización disponible** en vez de tratarlas como si
valieran 0 — declarado con `NeedsFxBanner`, igual que cualquier otro agregado (CLAUDE.md §
needs_fx).

### Agregado — moneda original vs moneda base en el overview del portfolio

Nuevo toggle (`SegmentedControl`) sobre la lista de posiciones — solo aparece si hay alguna en
moneda distinta a la base, para no sumar ruido cuando no hace falta. "Moneda original" es el
comportamiento de siempre (cada posición en la moneda del instrumento); "En {moneda base}" usa la
misma conversión que ahora protege el total, con "Sin cotización" para lo que quedó afuera.

### Agregado — cantidad con stepper y teclado, precio con teclado y moneda indicada, cuenta con moneda visible

En `trades/new` (cargar una operación): la cantidad pasa de un `<Input type="text">` a un número
centrado con ±1 a los costados para el caso común (unidades enteras) y teclado numérico propio
(tocando el número) para cantidades grandes o fraccionarias — mismo patrón de teclado que
`/currencies`, reutilizando `appendKeypadRateDigit` (es un acumulador de dígitos genérico pese al
nombre, no específico de tipos de cambio). El precio unitario indica la moneda del instrumento en
la etiqueta ("Precio unitario (USD)") y también se edita por teclado numérico, nunca `<input
type="number">` (CLAUDE.md). La cuenta de liquidación ahora muestra su moneda junto al nombre —
antes "Itaú" a secas no alcanzaba para distinguir dos cuentas Itaú en monedas distintas.

### Agregado — los precios ahora se piden en vivo al entrar a "Estado de precios" (I12)

Antes esa pantalla solo mostraba `price_snapshots` cacheado (el cron diario), así que un
instrumento podía figurar "viejo" con el mercado ya teniendo un valor fresco. Al entrar se pide la
cotización en vivo de cada instrumento con proveedor — `refreshFromProvider` no escribe
`price_snapshots` (esa persistencia es del cron), así que el resultado se guarda aparte y gana
sobre el cache al mostrar el estado.

### Arreglado — dos modales de inversiones con `height` fija y contenido corto

"Editar clase" (Clases de activos) y "Actualizar precio" (Estado de precios) forzaban una altura
de sheet mayor a la de su contenido real (un `Input` + uno o dos `Button`), dejando aire vacío en
vez de ajustarse — mismo defecto reportado para este modal puntual, corregido sacando el `height`
fijo (`Sheet` por defecto ya es `"auto"`).

### Cambiado — "Agregar instrumento" en vez de "Crear instrumento a mano"

Quedó desactualizado por 0.29.4: la pantalla de creación de instrumentos arranca en modo búsqueda
desde esa versión, "a mano" ya no es lo que hace el botón por default.

## [0.29.6] — 2026-08-06

### Agregado — el buscador flotante ahora cubre tags y cualquier sección de la app

Tres huecos en `SearchOverlay`. Primero: un movimiento se encontraba por categoría pero nunca por
sus tags — "Cliente" como tag no aparecía en ningún resultado aunque el movimiento estuviera
etiquetado así. `rank.ts` suma `keywords` a `Searchable`: puntúan igual que título/subtítulo pero
nunca se muestran en la fila (ya se ven en el detalle del movimiento), y hay un nuevo grupo "Tags"
que además deja buscar el tag directo como destino (`/transactions?tag=<id>`, mismo patrón que
`?category=`/`?payee=` — nuevo en `filter-predicate`/`page.tsx`, ya existía el campo
`filters.tagIds` sin ninguna forma de sembrarlo por URL). Las notas/descripción del movimiento en
realidad ya se buscaban (título si no hay categoría, subtítulo si la hay) — confirmado, sin cambios
ahí.

Segundo, más grande: los "accesos rápidos" del buscador eran 6 rutas fijas (agregar, dashboard,
movimientos, cuentas, análisis, más), así que escribir "grup" no encontraba "Grupo familiar" — la
sección ni siquiera estaba en la lista, no era un problema de scoring. Se reemplaza por el mismo
inventario de `/more` (categorías, tags y comercios, reglas, tipos de cambio, perfil, seguridad,
notificaciones, sincronización, ajustes, datos y backup, acerca de, panel del operador si es admin,
y presupuestos/metas/recurrentes/deudas/inversiones/familia si el módulo está prendido — mismo
gating por `enabled_modules` que ya usa `/more`), reusando los mismos `next-intl` keys que esas
pantallas ya tienen, sin duplicar ningún string.

Tercero: el matching de esos accesos era un `.includes()` crudo sin normalizar acentos — se
reemplaza por el mismo `scoreMatch`/`normalize` que ya usa el resto del buscador, por consistencia
("seguridad" sin tilde encontraba igual por casualidad del substring, pero "análisis" sin tilde no
hubiera matcheado "Análisis").

## [0.29.5] — 2026-08-06

### Agregado — el override manual de FX ahora se sincroniza con el servidor

`fx_overrides` y `household_fx_preferences` existían en el schema desde `01-arquitectura-datos.md`
§ 2.6 (la primera con RLS desde `20260801010800_fx_overrides.sql`, la segunda desde el día 1 de
identidad), pero ningún caller les escribía nunca: `setManualOverride`/`clearManualOverride`/
`setPreference` (`fx-repo.ts`) solo tocaban Dexie. Consecuencia doble — cargar un rate a mano en
un dispositivo no se veía en los demás del household, y el cron
`materialize_recurring_transactions()` (`perze-materialize-recurring`), que sí consulta
`fx_overrides` server-side, nunca encontraba nada ahí.

Nuevos `fx-overrides-repo.ts` y `fx-preferences-repo.ts` escriben directo a Supabase (mismo patrón
que `currencies-repo.ts`, sin outbox — no es una mutación de plata) con push-through best-effort
desde `fx-repo.ts`: si falla (offline, error del servidor) el valor local ya quedó aplicado, nunca
bloquea. `fx_overrides` es bitácora inmutable (`valid_from`/`valid_to`) — cambiar el rate cierra la
vigencia anterior un día antes de abrir la nueva, nunca se pisa `rate` de una fila existente.
`/currencies` y `/accounts/resolve-fx` ahora pasan `createdBy` (antes ninguno de los dos llamaba
con el usuario real).

Nuevo `fxRepo.syncFromServer()` trae los overrides/preferencias vigentes y los cachea en Dexie —
deliberadamente NO vive dentro de `resolve()` (que corre en cada guardado de movimiento y violaría
el objetivo de <5s de CLAUDE.md), se llama explícito al entrar a `/currencies` y al tocar
"Actualizar".

`fx-overrides-repo.ts`/`fx-preferences-repo.ts` se importan con `import()` dinámico desde
`fx-repo.ts`, no estático — ambos arrastran `supabase/client.ts`, que valida `env.ts` al cargar el
módulo, y un import estático rompía cualquier test que importe `fx-repo.ts` sin mockear Supabase
(la mayoría: lógica pura de captura/movimientos). `fx-repo.test.ts` suma un mock de
`../supabase/client` para las nuevas rutas que sí lo ejercitan.

## [0.29.4] — 2026-08-06

### Agregado — buscador de instrumentos al crear una inversión, con precio de mercado precargado

I7 pedía inventar el símbolo y el nombre de memoria (`TSLA`, `AAPL`...) en un formulario manual
como única vía. Ahora `/investments/[portfolioId]/instruments/new` arranca en modo búsqueda:
un input contra `/api/instruments/search` (nueva ruta, único punto de egreso — el cliente nunca
llama a Data912 ni a CoinGecko directo, mismo criterio que `/api/fx`/`/api/prices`) que combina
acciones/CEDEARs/bonos/ONs/letras del mercado argentino (Data912) con el listado curado de
cryptos. Elegir un resultado deriva `priceProvider`/`providerSymbol`/`currencyCode` — nadie vuelve
a escribir esos tres campos a mano — y si el household ya tiene ese instrumento con ese proveedor,
lo reusa en vez de duplicar el catálogo ("Ya la tenés"). El formulario manual sigue existiendo
para lo que ninguna fuente cubre (FCI, plazo fijo, inmuebles, ETFs internacionales), accesible con
"¿No lo encontrás? Crear a mano", nunca como paso obligatorio.

Al cargar una operación (`trades/new`), elegir un instrumento con `priceProvider` ahora dispara
`priceSnapshotsRepo.refreshFromProvider()` y precarga el precio unitario con la cotización del
momento — editable, nunca de solo lectura — en vez de dejar el campo vacío esperando que el
usuario recuerde el valor de mercado.

`navigation-uses-replace.test.ts` — el buscador sumó un tercer punto de salida (elegir un
resultado también hace `router.back()`, igual que guardar a mano); el guardarraíl de conteo de
`instruments/new/page.tsx` pasa de 2 a 3.

## [0.29.3] — 2026-08-06

### Arreglado — elegir blue/CCL/mayorista no hacía nada con un override manual vigente

El override manual es siempre el primer paso de la cadena de resolución de FX — gana incluso
sobre una preferencia de `quoteKind` recién elegida en el picker de `/currencies` (0.28.9):
`setPreference` guardaba la elección, pero `resolveFxRate` ni siquiera llegaba a mirarla mientras
hubiera un override vigente para el par. Un household que alguna vez cargó un valor a mano
quedaba sin forma de volver a elegir una cotización de mercado real. Elegir una variante ahora
limpia el override del par antes de guardar la preferencia — es una decisión explícita de "quiero
esta cotización, no la que tipeé a mano".

## [0.29.2] — 2026-08-06

### Arreglado — dos detalles visuales en mobile: el banner de recordatorios y la barra de scroll

- **El banner de recordatorios (0.28.3) bleedeaba edge-to-edge con `border-radius` puesto** —
  la combinación no tiene sentido: al pintar exactamente ancho completo, las esquinas quedan
  recortadas contra el borde del viewport y se ven cuadradas, con el ícono pegado al borde
  lateral. Se saca el `margin` negativo, mismo tratamiento que `InsightCard` (el card de alerta
  de presupuesto, que sí se ve como card de verdad).
- **La barra de scroll nativa quedaba mucho más adentro del borde real del viewport en mobile**
  que en `/transactions` — no era solo el dashboard: las 5 pantallas con scroller propio
  (`OWN_SCROLLER_ROUTES`) salvo `/transactions` tenían el mismo problema, un `paddingRight: 8`
  sumado ARRIBA del padding lateral que ya reserva `<main>`. `/transactions` se veía bien de
  pura casualidad — tiene un `margin`/`padding` propio para una razón completamente distinta (el
  sangrado del resalte de fila seleccionada) que de paso corregía esto. Nuevo utility
  `scroll-gutter-right` (`globals.css`) aplicado a las 5 pantallas: deja el contenido exactamente
  donde estaba y acerca la barra al borde real, documentado en `02-design-system.md` § 4 para que
  cualquier pantalla nueva con scroll propio lo use en vez de un `paddingRight` suelto.

## [0.29.1] — 2026-08-06

### Arreglado — el switch Personal/Compartido/Todo aparecía en pantallas donde no filtraba nada

Se mostraba en CUALQUIER pantalla raíz de tab con 2+ miembros — `/investments`, `/recurring`,
`/more`, cualquier cuarto slot — sin que esas pantallas leyeran `scope` en absoluto: aparecía,
prometía filtrar, y no hacía nada. Ahora solo se muestra en las 4 pantallas que de verdad lo
usan (`SCOPE_AWARE_ROUTES` en `(app)/layout.tsx`): dashboard, movimientos, cuentas y análisis. En
el resto, el logo (mobile) o el título de la pantalla (desktop) vuelven a ocupar ese lugar, como
en cualquier otra pantalla de la app.

De paso, se cierra el hueco real: `/transactions`, `/accounts` y `/analytics` no filtraban por
scope aunque el dashboard sí lo hacía desde la sesión anterior — ahora las tres respetan el
mismo criterio (`accountMatchesScope`, `visibility` de cada cuenta) para sus cuentas,
movimientos, patrimonio neto y resúmenes.

## [0.29.0] — 2026-08-06

### Agregado — núcleo del bloque I: portfolios múltiples, detalle de instrumento y precios reales

Alcance acordado como "núcleo" tras auditar todo el bloque I (I1-I12 en distinto estado, la
mayoría ya funcional): los tres huecos pedidos explícitamente, dejando I6 (registrar renta), I1
(activación con cuenta broker), TWR/benchmarks y el objetivo de allocation para una fase
siguiente.

- **Portfolios múltiples de verdad.** El schema y el repo ya soportaban varios portfolios por
  household, pero cada pantalla asumía `portfolios[0]` — sin selector, sin forma de crear un
  segundo. `/investments` pasa a ser la lista (mismo rol que `/accounts` para cuentas, "+ Nuevo
  portfolio" incluido); el overview de siempre se mueve a `/investments/[portfolioId]`, mismo
  patrón de ruta que ya usaban `trades/new`/`instruments/new`.
- **I4 — detalle de instrumento, antes un link roto en producción.** `OverviewContent` ya
  navegaba a `positions/[instrumentId]`, pero esa ruta nunca se había escrito. Ahora muestra la
  posición (valor + P&L no realizado), precio promedio, peso en el portfolio, estado del precio
  con botón de actualizar, y el historial completo de operaciones de ese instrumento — cuánto
  creció desde la compra hasta hoy, no solo el número final.
- **Cotizaciones reales de mercado.** Cero proveedores implementados hasta ahora, pese a que la
  fuente ya estaba decidida en `01-arquitectura-datos.md`. Se agrega **Data912** (mercado
  argentino — acciones, CEDEARs, bonos, ONs, letras, comunitaria, sin API key) y **CoinGecko**
  para instrumentos cripto, con el mismo patrón ya probado en FX: un cron diario
  (`daily-price-sync`) que puebla `price_snapshots`, y `/api/prices` como única puerta para un
  refresh puntual — el cliente nunca llama a un proveedor externo directo. Al crear un
  instrumento (I7b), la clase de activo elegida ahora deriva automáticamente `price_provider`/
  `provider_symbol`; el resto (FCI, plazo fijo, inmuebles) sigue con precio a mano, el camino de
  primera clase, no un fallback.
- **De paso, un bug de RLS real en producción**: `price_snapshots` solo tenía policy de `SELECT`
  — "cargar un precio a mano" (I12) hacía un `.upsert()` desde el cliente que la base rechazaba
  en silencio. Nueva policy acotada a `provider = 'manual'`: cualquier autenticado puede agregar
  su precio manual, nunca puede escribir con el `provider` de una fuente real.

## [0.28.9] — 2026-08-06

### Arreglado — "Actualizar" no traía nada, y el rate se mostraba como "0,0000025"

- **`/currencies` con `baseCurrency = UYU` (el default de cualquier household nuevo) nunca tenía
  cotización real.** Ninguno de los dos proveedores implementados cubre UYU: `dolarapi.ts` solo
  hace USD↔ARS, `frankfurter.ts` no cubre monedas LatAm. Tocar "Actualizar" corría el flujo
  entero sin ningún bug de caché/invalidación — simplemente no había a dónde ir a buscar el dato.
  Se agrega `dolarapi-uy.ts` (`uy.dolarapi.com/v1/cotizaciones`), que cierra el hueco para
  USD/EUR/ARS/BRL/GBP/CHF/PYG contra UYU.
- **El rate se mostraba siempre en la dirección `moneda → base`**, sin importar cuál de las dos
  valía más — así que cualquier moneda más débil que la base (el caso común: ARS/UYU contra USD)
  arrancaba mostrando una fracción minúscula tipo "0,0000025" en vez de "1 USD = 1.520 ARS". Ahora
  el default muestra la dirección donde 1 unidad de la moneda fuerte equivale a varias de la
  débil; el botón de invertir sigue disponible para pisar ese default. De paso, `roundRateForDisplay`
  pasa de un corte fijo de 6 decimales a escalar según la magnitud real (~4 cifras significativas),
  para que un par con más orden de magnitud de diferencia no termine igual de ilegible.
- **Dólar blue/CCL/tarjeta ya estaban soportados de punta a punta en el modelo de datos**
  (`fx_rates.quote_kind`, `household_fx_preferences`, `dolarapi.ts` ya trae las 7 variantes) pero
  no había ninguna UI para elegir — la ruta `/api/fx` resolvía UNA sola y descartaba el resto en
  silencio. Ahora la ruta devuelve todas las variantes conocidas del día y `/currencies` las
  ofrece como chips clickeables por moneda; elegir una la guarda como preferencia del household
  para ese par (`fxRepo.setPreference`, ya existía, sin ningún caller hasta ahora).
- **Cripto sin ningún proveedor real** — estaba en el diseño desde el origen (`fx_provider`
  admitía `'coingecko'` como valor desde la primera migración) pero nunca se escribió el módulo.
  Se agrega `coingecko.ts` (`/simple/price`, sin API key), con las cryptos más comunes
  (BTC/ETH/USDT/USDC/BNB/SOL/XRP/ADA/DOGE/DOT/LTC) contra los fiat que CoinGecko cotiza
  directo — UYU no está en su lista de `vs_currencies`, así que cripto↔UYU sigue sin cobertura.
- El cron diario (`daily-fx-sync`) se actualiza en paralelo con los mismos dos proveedores nuevos,
  y de paso se corrige su lista de monedas Frankfurter, que tenía solo 14 de las 30 reales —
  estaba desalineada de `frankfurter.ts` del cliente desde que ese archivo se corrigió.

## [0.28.8] — 2026-08-06

### Agregado — landing pública en `/start`

El link que se comparte de afuera hoy caía directo en el formulario de email de A2, sin contarle
a un visitante nuevo de qué se trata la app. `proxy.ts` ahora manda a `/start` (no a `/onboarding`)
a cualquier sesión sin autenticar que entra a "/" — el resto de las rutas protegidas sigue yendo
directo a `/onboarding`, un deep link ya trae intención propia. El CTA de la landing entra por
`/onboarding/welcome` (A1, los 3 slides deslizables que ya existían en código), no directo al
formulario de email.

Mismo patrón que `/about` (server component, sin sesión, indexable, fuera del shell de `(app)/`),
sumada a las tres allowlists que tienen que coincidir (`PUBLIC_PREFIXES`, `EXEMPT_PREFIXES` de
`OnboardingGate`, `PIN_EXEMPT_PREFIXES` de `PinGate`) y a `robots.ts`/`sitemap.ts`. El fondo de
puntos con degradé fundido hacia los bordes es decorativo y siempre está prendido acá — recicla
los tokens de `page-backdrop` (`--dot-gap`/`--dot-size`/`--dot-ink`) sin depender del atributo
`data-backdrop`, que es opt-in y un visitante nuevo nunca activó.

## [0.28.7] — 2026-08-06

### Arreglado — las monedas nuevas no se agregaban de verdad, en ningún lado

Dos síntomas del mismo problema de fondo: `currencies` es un catálogo global de solo lectura para
el cliente (Patrón C — CLAUDE.md), y nada en la app tenía forma real de escribir ahí.

- **`/currencies` (E6) dejaba tipear cualquier código libre** y lo trataba como válido apenas
  pasaba una regex de forma (`/^[A-Z0-9]{2,10}$/), sin chequear que existiera en el catálogo real.
  Localmente "parecía" funcionar (el override de FX quedaba en Dexie), pero rompía después:
  `fx_rates.base` tiene una foreign key contra la tabla `currencies`, así que el sync fallaba, y
  `/api/fx` respondía `MONEDA_DESCONOCIDA` apenas alguna otra pantalla pedía esa cotización.
  Ahora, si el código tipeado no está en el catálogo, se pide nombre y tipo (fiat/cripto) y se crea
  de verdad antes de seguir.
- **El selector de moneda al crear una cuenta era una lista estática de 7 monedas hardcodeadas**
  (`countries-currencies.ts`), sin leer el catálogo real (33+ monedas sembradas) ni forma de
  agregar una nueva — ni siquiera cripto, que el catálogo nunca tuvo sembrada. Ahora lee el
  catálogo real vía `useCurrencies()` y suma un chip "Otra moneda" que abre el mismo flujo de alta.

La escritura pasa por una función nueva, `add_currency` (`SECURITY DEFINER`), documentada como
excepción puntual al Patrón C — cualquier autenticado puede sumar una fila al catálogo global
(útil para cripto y monedas fuera de la cobertura actual), pero solo con datos que pasan
validación de forma, nunca pisando una fila existente.

## [0.28.6] — 2026-08-06

### Arreglado — el switch Personal/Compartido/Todo no aparecía y, cuando aparecía, no filtraba nada

Dos bugs distintos en el mismo control, encontrados al revisar por qué no se veía con un household
de 2 miembros:

- **`(app)/layout.tsx` calculaba la visibilidad del switch con `useHouseholdMembers`, que lee
  Dexie local** — y Dexie local solo tiene la fila del propio dueño del dispositivo: un miembro
  que otro invitó y aceptó desde SU dispositivo nunca baja ahí sin un pull-sync que todavía no
  existe. Resultado: el switch nunca aparecía para el owner, aunque el household tuviera 2+
  miembros de verdad. Se cambia a `useRemoteHouseholdMembers` (la misma fuente que ya usa
  correctamente Grupo familiar), que lee Supabase directo.
- **Aunque apareciera, no hacía nada.** El store (`useScopeStore`) y el `SegmentedControl` en
  `AppHeader` estaban completos —tal como pide el contrato tras la migración de
  `ScopeSwitcher`—, pero ningún hook de datos leía `scope`: cambiar entre Personal/Compartido/Todo
  no alteraba ni una cifra del dashboard. Ahora el home filtra cuentas por `visibility`
  (`private` → Personal, `household`/`custom` → Compartido, sin filtro → Todo) y de ahí se derivan
  patrimonio neto, gastado/ingresado del período y movimientos recientes — todo lo que ya se
  mostraba, ahora respeta el scope elegido. Se suma un estado vacío distinto ("nada en este
  scope") para no confundirlo con el de onboarding cuando el household tiene datos pero no en el
  scope actual.

## [0.28.5] — 2026-08-06

### Arreglado — el mail de aviso al operador nunca llegaba (proyecto migrado al sistema de API keys nuevo)

`notify-access-request` devolvía `401 unauthenticated` en silencio en cada intento, incluso con
los dos secrets de Vault (`perze_project_url`/`perze_service_role_key`) cargados correctamente.
Causa real, confirmada probando el Edge Function directo con `curl`: el proyecto ya migró al
sistema de API keys nuevo de Supabase (`sb_secret_...`), y un Edge Function con `verify_jwt = true`
deja de aceptar el `service_role` **legacy** (el JWT viejo) como credencial válida — sin ningún
error visible del lado de la app, solo el 401 de la plataforma. Se actualizó el secret de Vault al
`sb_secret_...` correcto y se verificó de punta a punta contra el trigger real. Documentado en
`docs/self-hosting.md` para que ningún self-host futuro pierda el tiempo con el mismo síntoma.

### Agregado — aviso al owner/admin cuando alguien acepta su invitación al hogar

Mismo patrón que el aviso de "nueva solicitud de acceso" (0.28.0), del otro lado del flujo J3:
`supabase/functions/notify-invite-accepted`, disparada por un trigger nuevo en
`household_invites` que dispara `net.http_post` cuando `accepted_by` pasa de `NULL` a un valor
real. Manda a todo owner/admin activo del hogar (nunca al que se acaba de unir), con el mismo
criterio de "sale en silencio sin los secrets de Resend" que el resto de los avisos por mail.

## [0.28.4] — 2026-08-06

### Arreglado — remover a alguien del hogar no le cortaba el acceso real (seguridad)

Auditoría del bloque J completa tras el primer invitado real de producción. Tres brechas reales,
encontradas antes de que las explotara nadie más que esta sesión de pruebas:

- **`current_households()` y `can_write()` nunca filtraban `status`.** Son la base de
  prácticamente toda la RLS del esquema (cuentas, movimientos, presupuestos, invitaciones, lo que
  cuelga de estas dos funciones). Marcar a un miembro `status: 'former'` (sacarlo del hogar) lo
  sacaba de la lista en la UI, pero su sesión seguía leyendo y escribiendo el household completo
  para siempre — vía la API directa, no solo por la app. Los tres fixes de la 0.28.2 arreglaron el
  síntoma visual, no el corte de acceso real. Ahora las dos funciones exigen `status = 'active'`.
- **Cualquier miembro veía el código de cualquier invitación pendiente del household**, no solo
  las propias — la policy de `household_invites` no filtraba por rol, y la UI lo pintaba en
  pantalla. Con el código, cualquiera podía canjear una invitación ajena y actualizarse el propio
  rol (`accept_invite()` deja que el `role` de la invitación se aplique al canjear). Ahora la
  policy de `SELECT` exige `is_household_admin()`.
- **Un household podía quedarse sin ningún owner activo** por la vía de "sacar del hogar"
  (`markHouseholdMemberFormer`, que solo toca `status`, nunca `role`). Ya existía una guarda
  (`enforce_household_role_changes()`) para cambios de `role`, pero no cubría este caso porque no
  toca `role`. Trigger nuevo, acotado a ese hueco puntual — sin duplicar la guarda que ya
  funcionaba bien para lo suyo.
- De paso, se revocaron 3 invitaciones de prueba que habían quedado sin aceptar ni revocar en el
  household de producción (una con un email corrupto, `"M"`, de una prueba vieja).

## [0.28.3] — 2026-08-06

### Arreglado — "Efectivo"/"Otro" hardcodeados, CTA de gasto contra saldo cero, instalar PWA en un paso

- **`accountPreset` guardaba el `AccountKind` a mano comparando el nombre del preset contra el
  string literal `"Efectivo"`** — imposible de traducir sin romper la inferencia, y de paso
  perdía el `kind` real de cualquier banco (`Itaú` caía al default `"wallet"` en vez de
  `"savings"`, porque nunca se guardaba). `useOnboardingStore` ahora guarda `accountKind`
  directo, separado del label — A6 lo fija al elegir el preset (traducido con
  `reference.accountKind.*`, el mismo catálogo que usa el resto de la app) y A11 lo lee tal cual.
- **El CTA de éxito del onboarding ofrecía "Cargar mi primer gasto" sobre una cuenta que siempre
  arranca en 0** — A7 (el saldo real) se pide recién después, así que el primer gasto real
  llevaría el saldo a negativo sin ningún movimiento que lo explique. Ahora, si la cuenta está en
  cero, ofrece cargar un ingreso primero (mismo botón, mismo destino — `/add` con el tipo de
  captura en `income`).
- **Instalar la PWA después del primer gasto (A10) tenía tres mensajes fijos y un botón que solo
  aparecía con `beforeinstallprompt` disponible** — sin chequear si la app ya estaba instalada.
  Ahora reusa el mismo patrón maduro de Ajustes → Instalar app: un solo botón que instala en un
  toque donde el navegador lo permite (Chrome/Edge en Android, Windows, macOS), y abre la guía
  exacta por plataforma donde no hay API programática (iOS/iPadOS Safari nunca dispara ese
  evento — restricción de Apple, no evitable desde el código). Si `isStandalonePwa()` ya da
  `true`, el paso se saltea entero.

### Agregado — recordatorios de baja intensidad en el dashboard

- Banner opcional en el home que sugiere, de a uno por vez y rotando por día, cosas que se pueden
  ajustar y que nadie encuentra si no las busca: cumpleaños, formato de fecha y números, tema,
  fondo de puntos, instalar la app, o activar más módulos. Nunca una lista ("3 cosas
  pendientes"), nunca compite con los banners más urgentes (offline, conflicto, cumpleaños de
  hoy — si hay alguno de esos, el recordatorio no se muestra). Dos niveles de silencio: la X
  calla hasta mañana, "No mostrar más recordatorios" apaga el sistema entero, para siempre, en
  este dispositivo.

## [0.28.2] — 2026-08-06

### Arreglado — un miembro invitado al grupo familiar quedaba sin ver nada del hogar al que entró

Encontrado en vivo probando la invitación real de punta a punta, tres bugs distintos en la misma
cadena:

- **`/join` nunca marcaba el household aceptado como activo en este dispositivo.** `accept_invite`
  y la hidratación scoped funcionaban bien, pero nadie llamaba a
  `householdsRepo.setCurrentHouseholdId()` después: `useCurrentHousehold()` lee solo ese puntero
  local (`meta.currentHouseholdId`), así que un invitado que ya tenía su propio household (por
  ejemplo, alguien que ya había pasado por A11 antes de recibir la invitación) seguía viendo el
  suyo — cuentas, movimientos y todo — después de "aceptar" el del otro. Ahora `/join` fija el
  household activo y publica `profiles.default_household_id` (mismo patrón AC-3 de
  `onboarding/success`) apenas el canje sale bien.
- **`household_members.display_name` nunca se sincronizaba con `profiles.display_name`.** Es una
  copia denormalizada a propósito (el resto del hogar no tiene tu perfil en su Dexie local), pero
  `accept_invite()` insertaba la fila sin ella (quedaba `NULL` → "Sin nombre" para siempre) y
  ningún trigger la actualizaba si alguien se renombraba después desde `/more/profile` — ni
  siquiera el propio dueño del hogar. Migración nueva: `accept_invite()` la puebla al aceptar, y
  un trigger `AFTER UPDATE OF display_name ON profiles` la mantiene sincronizada para siempre, con
  backfill de las filas que ya habían quedado desincronizadas en producción.
- **Sacar a alguien del hogar no lo sacaba de la lista.** `markHouseholdMemberFormer()` sí
  marcaba `status: 'former'` en la base, pero `listRemoteHouseholdMembers()` nunca filtraba por
  `status`, así que J1 seguía mostrando al miembro removido como si nada. Peor: si después se lo
  volvía a invitar y aceptaba de nuevo, `accept_invite()` tenía `ON CONFLICT DO NOTHING` sobre esa
  misma fila `former` — el "aceptar" no tiraba error, pero la fila nunca volvía a `active`, así
  que no había forma real de que alguien removido volviera a entrar. Se corrigen los dos: el
  `SELECT` ahora excluye `status = 'former'`, y el `ON CONFLICT` pasa a `DO UPDATE` que reactiva la
  fila (`status`, `role`, `display_name`, `joined_at` al día, `left_at` en `NULL`).
- Además, sacar a alguien del hogar ahora pide confirmación explícita con las consecuencias antes
  de ejecutarse — la excepción justificada al patrón "reversible, no confirmable" de `CLAUDE.md`,
  porque a diferencia de la mayoría de las acciones de la app esta corta el acceso de OTRA
  persona al instante, no solo el propio.

## [0.28.1] — 2026-08-06

### Arreglado — la causa real de "solicitudes pendientes" vacío (el `LEFT JOIN` de 0.28.0 no era)

- El `INNER JOIN` → `LEFT JOIN` de la 0.28.0 fue una mejora legítima, pero no era la causa: la
  función seguía fallando igual después de aplicarla, confirmado en producción con tres
  solicitudes reales. La causa real, encontrada recién ahora con el mensaje de error completo del
  lado del navegador: `42804 — structure of query does not match function result type` — `auth.users.email`
  es `character varying(255)`, no `text`, y Postgres exige coincidencia exacta de tipo en el
  `RETURN QUERY` de una función `RETURNS TABLE` (a diferencia de un `SELECT` suelto, donde
  `varchar`/`text` son intercambiables sin quejarse — por eso correr el mismo `SELECT` a mano
  nunca mostraba el problema). Cast explícito: `u.email::text`.
- Este bug es anterior a todo lo demás: estaba en la función desde que se creó
  (`20260801180000_access_control.sql`) y nunca se había notado porque nadie había llamado a
  `admin_list_access_requests()` con una fila real de por medio — el operador siempre nace
  aprobado, así que el panel jamás se había ejercitado con una solicitud pendiente de verdad hasta
  esta sesión de pruebas.
- De paso, el panel tragaba cualquier error de esta consulta en silencio y lo mostraba igual que
  "no hay nada" — un fallo real y una lista genuinamente vacía se veían idénticos. Ahora
  distingue los dos casos con un `ErrorState` y reintento.

## [0.28.0] — 2026-08-06

### Agregado — aviso al operador de una solicitud de acceso nueva

- Hasta ahora la única forma de enterarte de que alguien pidió entrar era abrir la app y entrar a
  Panel del operador a mano. Ahora hay dos avisos, sumados juntos:
  - **Mail al operador** — `handle_new_user()` dispara la Edge Function nueva
    `supabase/functions/notify-access-request` vía `net.http_post` apenas nace un perfil
    `pending`, mismo patrón de Vault (`perze_project_url`/`perze_service_role_key`) que
    `dispatch_due_notifications()`. Con branding liviano (wordmark, tokens de marca), manda a
    **todos** los `is_app_admin` de la instancia, no solo al primero. Necesita sus propios
    secrets de Edge Function (`RESEND_API_KEY`, `EMAIL_FROM`, `SITE_URL` —
    `docs/self-hosting.md` § 1.7): sin ellos, el alta funciona igual y el mail simplemente no
    sale, nunca bloquea a nadie.
  - **Badge en la tab bar** — el contrato de `TabItem` ya soportaba un `badge` numérico (CON-13,
    pensado justo para esto) y no se usaba. El tab "Más" ahora lo muestra con la cantidad de
    solicitudes pendientes, solo para el operador; la fila "Panel del operador" adentro de Más
    repite el conteo como texto.

### Arreglado — la lista de "solicitudes pendientes" del panel del operador aparecía vacía

- Las métricas contaban bien ("Pendientes: 1"), pero la lista de abajo — de donde se aprueba o
  rechaza — mostraba "No hay solicitudes esperando aprobación" al mismo tiempo. La causa: el JOIN
  contra `auth.users` para traer el email era `INNER`, y perdía la fila en silencio para al menos
  un caso real en producción; `admin_metrics()` cuenta bien porque consulta `profiles` sola, sin
  ese join. Pasa a `LEFT JOIN` — una solicitud real nunca desaparece de la lista por un problema
  de resolución del email; en el peor caso el email sale vacío y la fila cae a mostrar el nombre o
  el id.

## [0.27.2] — 2026-08-06

### Arreglado — la invitación al household nunca se canjeaba para un invitado sin aprobar

- El gate de acceso controlado (`access_status !== "approved"` → `/pending`) corría **antes** de
  chequear si había un código de invitación pendiente, en los tres lugares que deciden destino
  después de verificar sesión: `/onboarding` (link clickeado), `/onboarding/verify` (código
  tipeado) y `/pending` (al quedar aprobado). Un invitado nuevo, que por diseño siempre entra sin
  aprobar, quedaba varado en "tu acceso está esperando aprobación" con el código sin canjear —
  `household_invites.accepted_by` nunca se escribía, así que ni figuraba como usado para quien
  invitó, y al aprobarlo el sistema le creaba un household propio por default en vez de sumarlo al
  que lo invitó.
- El canje de una invitación no depende de la aprobación del operador — `/join` es pública y
  `accept_invite()` solo exige `auth.uid()` — así que el chequeo del código pendiente pasa a correr
  primero en los tres lugares.

## [0.27.1] — 2026-08-06

### Arreglado — A3 con código ignoraba el household existente y creaba uno nuevo

- Verificar el código de 6 dígitos hacía `router.push` directo a `/onboarding/country` (A4) sin
  chequear si el usuario ya tenía un household en el servidor — a diferencia del camino del link
  clickeado (`/onboarding`), que sí llama a `resolveOnboardingDestination()`. Cualquier reingreso
  por código (dispositivo o `localStorage` limpio, el caso típico de cerrar sesión para probar algo
  en dev) mandaba a crear una cuenta nueva en vez de restaurar la existente.
- Bug preexistente que nunca se disparaba en la práctica: con `NEXT_PUBLIC_AUTH_OTP_CODE` apagado
  por default, A3 nunca mostraba el input de código. Quedó expuesto recién en la 0.27.0, cuando el
  código pasó a ser el único camino de A3.

### Arreglado — `robots.txt` y `sitemap.xml` redirigían a `/onboarding`

- No existían: `/robots.txt` caía en `proxy.ts` como cualquier ruta sin sesión y volvía un 307 a
  `/onboarding`. Un robots.txt que redirige a un login se lee como "todo el sitio requiere sesión" —
  probablemente la causa de que la verificación de marca de Google Auth Platform siguiera fallando
  aunque `/about` respondiera bien al pedirla directo. Se agregan ambos (`src/app/robots.ts`,
  `sitemap.ts`), excluidos del matcher de `proxy.ts`, permitiendo solo `/about`.
- Se suma `applicationName: "PERZE"` a los metadatos globales — señal explícita de nombre de app
  que Google compara contra la pantalla de consentimiento OAuth al verificar la marca.

## [0.27.0] — 2026-08-06

### Agregado — Google OAuth y Resend con el branding de Perze, de punta a punta

- El mail de Auth default de Supabase entregaba **solo a miembros del proyecto** y con tope de
  2/hora: ningún usuario real podía recibir su código. Las plantillas de magic-link y recovery se
  reescriben con react-email (`src/emails/`) — wordmark, tokens de color en modo claro, tipografía
  Inter (Geist no existe en un cliente de mail) — y se exportan a `supabase/templates/*.html` con
  `pnpm email:export`, para pegar a mano en el Dashboard (plan free sigue rechazando
  `config push` para plantillas, con o sin SMTP propio).
- **Google OAuth**, ya programado y apagado por falta de credenciales, se enciende con
  `NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS=google`. Faltaba una sola cosa: el colapso del email bajo
  "Usar mi email" que exige `CLAUDE.md` § "Orden de A2" — el archivo de diseño lo dibuja siempre
  visible, pero `CLAUDE.md` es la autoridad mayor y es categórico.
- **Invitación al household (J3) por email** — `household_invites.email` se guardaba y nadie la
  usaba; el código se compartía a mano. Ahora `/family/invite` dispara el mail vía
  `POST /api/emails/invite` (Route Handler + Resend, no Edge Function: corre con la sesión del
  usuario y RLS como barrera, sin necesitar `service_role`). Es la única plantilla con i18n real
  (ES/EN/PT) — las de Auth van fijas en español porque el Dashboard de Supabase no tiene noción de
  locale por plantilla.
- **Se revierte la solución de transición de contraseñas** (`/login`, `/onboarding/register`,
  `/forgot-password`, `/reset-password`, cookie `perze_registered`) que existía desde principios de
  agosto mientras el mail no funcionaba de verdad. `CLAUDE.md` es categórico: sin contraseñas, ni
  acá ni nunca. Las rutas viejas no se borran — quedan como stubs `redirect("/onboarding")`
  (una PWA instalada con historial largo no puede recibir un 404) — se borran del todo en una
  release futura. `NEXT_PUBLIC_AUTH_OTP_CODE` se elimina: el código de 6 dígitos es el único camino
  de A3, no un flag. La hoja de "Contraseña" de `/more/security` se saca (queda PIN + biométrico).
- **Página pública `/about`** — Google Auth Platform exige, para verificar el logo de la pantalla de
  consentimiento OAuth, que la "Application home page" sea un URL público (sin login) que explique
  el propósito de la app. `/` no servía: sin sesión, `proxy.ts` redirige a `/onboarding` (login)
  antes de renderizar nada. `/about` es nueva, pública e indexable, sin tab bar, y sirve tanto de
  home page como de privacy policy link ante Google.

### Agregado — páginas de not-found y error con la marca de Perze

- El 404 y el error boundary eran los genéricos de Next, sin ningún token de marca, tanto dentro
  del shell autenticado como fuera. Ahora hay `not-found.tsx`/`error.tsx` en dos niveles — la raíz
  (sin sidebar) y dentro de `(app)/` (con sidebar/tab bar, para una navegación de cliente rota ya
  adentro de la app) — reusando `EmptyState`/`ErrorState` del design system, que ya traen el `ZMark`
  de marca. `global-error.tsx` es la red de último recurso si el layout raíz mismo falla: la única
  pantalla de la app sin next-intl, a propósito, porque reemplaza `Providers`/`IntlBoundary` enteros.

### Arreglado — cerrar sesión se colgaba para siempre en `pnpm dev`

- `signOut()` llama primero a `unsubscribeFromPush()`, que hacía `await navigator.serviceWorker.ready`
  sin chequear si había un service worker activo. En dev el SW no se registra por default
  (`CLAUDE.md` § gotchas: Turbopack cambia los nombres de chunk en cada arranque), así que esa
  promesa nunca resolvía — ni rechazaba, quedaba pendiente para siempre — y el cierre de sesión
  entero se colgaba en el primer `await`, sin ningún error visible. Ahora chequea
  `navigator.serviceWorker.controller` antes de esperar `.ready`.

## [0.26.0] — 2026-08-05

### Arreglado — el heatmap del calendario ignoraba los filtros activos

- Filtrabas por una categoría, la lista se angostaba, y la grilla seguía pintando el gasto **total**
  de cada día. El color decía "gastaste esto" cuando en realidad decía "gastaste esto en todo": dos
  lecturas distintas en la misma pantalla, y la que engaña es la que se lee de un vistazo.
- La causa era de arquitectura, no de cálculo. El estado de filtros vivía dentro de
  `TransactionsListContent` y el calendario lo dibuja `page.tsx`, que no lo veía. El estado sube al
  ancestro común, junto con el efecto que siembra los prefiltros del deep link (`?category=`,
  `?kind=`, `?pending=`); la lista los recibe por prop y sigue derivando lo suyo.
- El criterio compartido se extrae a **`matchesNonDateFilters`** en vez de duplicarlo: si cada
  punta lo reimplementara, volveríamos exactamente al bug que esto arregla.
- La **fecha** queda deliberadamente afuera del predicado. Es el eje que el propio calendario
  maneja: con el rango aplicado, elegir un día apagaría el resto del mes y la visualización se
  borraría a sí misma.

### Arreglado — las ~20 pantallas que quedaban rotas en modo demo

- Quinto y siguientes casos del patrón que ya rompió Categorías (v0.22.0) y la captura más el modal
  de cuenta nueva (v0.23.0): `useCurrentUserId()` resuelve a `null` **para siempre** cuando no hay
  sesión de Supabase —el modo demo, que nunca crea una—, así que toda pantalla que gatea su render
  con `if (!userId)` se queda en "Cargando…" y toda escritura nunca dispara.
- Barrido completo, 21 archivos: familia (las cuatro), ajustes, perfil, importar, datos,
  notificaciones, home, detalle de cuenta, resumen de tarjeta, recurrentes (las tres), inversiones,
  repartir y editar un movimiento, y `/accounts/new` full-screen.
- **Dos no estaban en la lista y son los más silenciosos**: el materializador de recurrentes, que
  **escribe** y en demo no materializaba ninguna ocurrencia jamás, y `useOwnAccess`, cuya query
  quedaba deshabilitada.
- Quedan **dos** consumidores del hook crudo, a propósito, y son los dos donde la diferencia entre
  "no hay sesión" y "hay una sesión demo" importa de verdad: `onboarding-gate` (con el sustituto
  nunca mandaría a onboarding) y `db-owner-sync` (namespacea la base Dexie por usuario real y tiene
  una rama explícita para `null`).
- **La regla quedó escrita en el docblock de `useEffectiveUserId`**, con esas dos excepciones
  nombradas: si la pantalla escribe, o necesita saber cuál de los miembros del household sos, va el
  hook efectivo. Es el lugar donde alguien la va a leer antes de escribir la sexta pantalla rota —
  que es más valioso que el barrido en sí.

### Cambiado — `pnpm lint` vuelve a ser una señal

- Los 16 errores que lo dejaban en rojo permanente estaban todos en `docs/library/perze-v2.jsx`,
  `docs/design/support.js` y un `_ds_bundle.js`: el bundle del design system y la biblioteca de
  origen, versionados como **referencia** para portar a mano. No son código de la app y no se van a
  arreglar.
- `eslint.config.mjs` ya ignoraba `perze-design/**` con exactamente ese argumento; `docs/` había
  quedado afuera por olvido. Un comando que siempre falla no avisa de nada, que es peor que no
  tenerlo.

## [0.25.0] — 2026-08-05

### Arreglado — la escala del heatmap del calendario aplastaba los días chicos

- Un día con gasto chico se veía **igual que un día sin nada**, y mirando el mes entero casi no
  había diferencia visual entre días. Medido: con la escala anterior, gastos de **80, 40, 20 y 1**
  contra un máximo de 1000 daban **todos exactamente 8%** de mezcla. No se parecían: eran el mismo
  color, y el mismo que el piso.
- **La calibración estaba por debajo del propio diseño.** El piso efectivo era 8% (`Math.max(0.12,
  …)` × 70) contra el **10%** que es el mínimo que dibuja `bloque-d-movimientos.html:457`. Y la
  normalización era lineal contra el máximo del mes, así que un solo día caro empuja a todos los
  demás contra el piso — que es el caso **normal**, no el raro: el gasto diario tiene una
  distribución muy sesgada, pocos días caros y muchos chicos.
- Ahora el piso es 10 y la curva es **raíz cuadrada**, que levanta la zona baja sin perder el
  significado de magnitud (un día más caro siempre pinta más, cosa que un ranking por cuantiles sí
  rompería). Los mismos seis días pasan de `70/28/19/15/12/11` a `70/43/33/27/22/19`.
- **Cero se reserva para "no hubo gasto"**: esa celda queda idéntica al fondo, y eso es
  información, no ausencia de estilo.
- **El techo queda en 70%, y no es una decisión estética.** El número del día vive DENTRO de la
  celda, y los tonos medios no admiten texto chico: medido con la fórmula de luminancia relativa
  WCAG, **entre 80% y 87% de mezcla ninguna tinta llega a 4,5:1**, ni la clara ni la oscura, en
  ninguno de los dos temas. Subir el techo obligaría a invertir la tinta —con el punto de inversión
  **opuesto por tema**, porque en oscuro la celda se aclara al subir la mezcla y en claro se
  oscurece— y además a saltear esa banda, dejando un escalón en una rampa que debe ser continua.
  Verificado en el navegador sobre la celda más intensa real: **5,33:1 en oscuro y 5,58:1 en
  claro**.
- **La leyenda ahora nombra la métrica**: "Menos gasto / Más gasto". El heatmap codifica solo
  gastos, así que un día con un ingreso grande y sin gastos se ve vacío — correcto, pero parecía un
  bug. Es el único lugar de la pantalla donde se puede decir de qué habla el color.
- La escala vive en `calendar-scope.ts` y no inline en el componente porque es la parte testeable,
  y ya se calibró mal una vez. El test de **separación mínima entre días consecutivos** es el que
  falla si alguien vuelve a la escala lineal.
- Fuera de alcance, declarado: el diseño además baja la tinta del número a `--text-secondary` por
  debajo del 30%. No entra — atenuar los días tranquilos trabaja en contra de que se vean, que es
  lo que motivó este cambio.

### Arreglado — un e2e del calendario fallaba de forma intermitente

- El test contaba botones del DOM para verificar que elegir un día angostaba la lista, y la lista
  es **virtualizada**: cuántas filas hay en el DOM depende del scroll y del overscan, no de los
  datos. Pasa a contar **cabeceras de día**, que sí es un ancla estable — el mes entero tiene
  varias, el día elegido tiene exactamente una.
- Tenía además una segunda causa, encontrada en paralelo en la v0.24.0 y conservada al mergear:
  el test entraba por la URL `?view=calendar`, que deja la vista abierta pero **sin `from`/`to`**,
  así que la lista arrancaba con su preset y no con el mes. Ahora entra por el chip, que es quien
  fija el rango. Las dos correcciones son independientes y quedaron las dos.
- Nota de entorno, por si vuelve a aparecer: `playwright.config.ts` usa `reuseExistingServer`, así
  que un `next dev` colgado en el puerto **3100** de una corrida anterior hace que la suite corra
  contra código viejo. Y sin `.env.local` el `webServer` ni arranca (`Invalid environment
  variables`), lo que se manifiesta como timeouts masivos y no como un error de configuración.

## [0.24.0] — 2026-08-05

### Arreglado — entrar con contraseña te devolvía al login

- `signInWithPasswordAction` crea la sesión **en el servidor**, así que el cliente de GoTrue del
  navegador nunca emite `SIGNED_IN`. `useCurrentUserId()` cachea con `staleTime: Infinity` y se
  invalida solo con ese evento: su valor —resuelto al cargar `/login`, sin sesión— quedaba en
  `null` para toda la vida de la página. Con la navegación de cliente que venía después,
  `OnboardingGate` leía ese `null`, concluía que no había sesión y hacía `replace("/login")`.
  Volvías al login, con el formulario vacío, la sesión creada y ni un error que lo explicara.
- La salida del login pasa a ser **navegación de documento** (`window.location.assign`): después
  de un cambio de sesión hay que rearrancar el cliente de Supabase, el cache de TanStack Query y
  el proxy desde las cookies, los tres a la vez.
- `/login` con sesión viva ahora se va a la app. Era una calle sin salida: recargar no cambiaba
  nada y el único escape era escribir la URL a mano.

### Arreglado — el service worker guardaba redirecciones y servía `/login` con sesión válida

- Serwist cachea cualquier respuesta 200, y una redirección seguida **es** un 200: pedir `/` sin
  sesión devolvía, tras seguir el 307 del proxy, el HTML de `/login` con status 200 — guardado
  **bajo la clave `/`**. Después, ya con sesión, alcanzaba con que la red tardara más que
  `networkTimeoutSeconds` para servir ese `/login` cacheado.
- Las tres estrategias de navegación descartan ahora las respuestas redirigidas. Cuidado con el
  detalle de Serwist: el filtro por defecto (200 u opaca) solo se agrega si ningún plugin declara
  `cacheWillUpdate`, así que el nuestro repite esa condición además de la suya.
- `purgeNavigationCaches()` tira los caches de navegación al iniciar sesión: el filtro evita que
  se vuelva a envenenar, pero no desaloja lo que la PWA instalada ya tenía.

### Arreglado — el service worker corría en `next dev` y dejaba la app en blanco

- Con Turbopack los chunks cambian de nombre en cada arranque, así que el precache de la sesión
  anterior servía HTML que apuntaba a archivos inexistentes: pantalla en blanco **sin un solo
  error en consola** —los pedidos se resolvían desde el cache, así que ni siquiera había un chunk
  error que disparara `recoverFromStaleCache()`—. Además el cache es compartido entre worktrees,
  porque para el navegador `localhost` es un solo origen.
- En desarrollo ya no se registra y **se desregistra el que hubiera quedado**, limpiando el Cache
  Storage. `NEXT_PUBLIC_ENABLE_SW_IN_DEV=1` lo enciende para probar offline o instalación local.

### Agregado — `/join`: canjear una invitación es un flujo completo

- Nada en la app linkeaba a `/join`. Ahora J3 copia el link (`/join?invite=CÓDIGO`, que la
  pantalla prellena) y A2 ofrece "tengo un código de invitación" para quien lo recibió dictado.
- El parámetro **no puede llamarse `code`**: `proxy.ts` intercepta cualquier URL con `?code=` como
  canje PKCE de Supabase y la manda a `/auth/callback` antes de que la pantalla renderice.
- El invitado sin cuenta no podía canjear nada (`accept_invite` exige `auth.uid()`) y, si se
  registraba, `resolveOnboardingDestination()` lo mandaba a A4 y **terminaba creando su propio
  hogar**. Ahora el código se guarda (`pending-invite.ts`) y esa misma función lo devuelve a
  `/join` apenas hay sesión.
- La pantalla lleva el wordmark —como A2 y login— y limpia lo que se pega desde un chat: comillas,
  espacios, saltos de línea, minúsculas.

### Arreglado — el email se cargaba con la primera letra en mayúscula

- Cuatro pantallas (A2, login, recuperar contraseña, J3) repetían la misma regex de validación y
  ninguna normalizaba. `useEmailField()` unifica las cuatro: minúscula forzada en el estado y en
  el campo, `autoCapitalize="none"` —`type="email"` no alcanza en Android—, validación por Zod y
  error que propone la corrección al salir del campo.
- No era cosmético: si la invitación lleva email, `accept_invite` la vuelve **nominal** y compara
  contra el de la sesión.

### Agregado — A1 son los tres slides que el diseño prometía

- El mockup dibujaba tres puntos y un solo slide, y el código copió los puntos: un indicador de
  tres páginas que no se podía pasar. Ahora hay tres slides con swipe, el primario dice
  "Siguiente" hasta el último, y el gesto es el que el bloque A declara (24 px horizontales y
  opacidad, 240 ms).
- El título estaba en `t-hero-xl` (64 px) cuando A1 lo especifica en 40 px. Con eso corregido, más
  huecos por `flex-basis` y altura acotada del contenedor, **entra completo en un iPhone SE**
  (375×667) sin scroll y con el primario sobre el pliegue.

### Cambiado — en Movimientos, el detalle y el calendario se turnan

- La segunda columna del split la ganaba siempre el detalle: con un movimiento abierto, tocar el
  chip no mostraba el calendario y no había forma de salir. Pasa a tener **un solo ocupante, y
  gana la última acción explícita**: el chip deselecciona el movimiento, elegir un movimiento
  apaga el calendario, y tocar el movimiento ya abierto lo cierra.
- El rango `from`/`to` no se toca nunca: el día que se venía mirando sigue filtrando la lista.
- La regla de "elegir un movimiento apaga el calendario" es **solo de escritorio**. En móvil no
  compiten —el calendario es contenido arriba de las filas y el detalle abre en un `Modal`— y
  apagarlo sería sacarle al usuario el mes que estaba recorriendo.

### Arreglado — texto en español con la app en inglés

- Grupo familiar mostraba "Vos" en tu propia fila. No era una string de UI: `completeOnboarding()`
  escribía ese literal en `household_members.display_name`, que además es **lo que ven los demás**
  — tu pareja te iba a ver listado como "Vos". Ahora se guarda el nombre real del registro, y tu
  propia fila se rotula con el idioma de la app.
- La preview de plantillas de categorías imprimía el `name` en español, que es el fallback que se
  persiste, no lo que se muestra. Traduce por `i18nKey`, igual que `useCategoryLabel()`. De paso
  `CategoryTemplateItem.i18nKey` pasó de `string` a la unión de claves reales: agregar un ítem sin
  su mensaje ya no compila.

### Arreglado — tests de la vista de calendario que fallaban antes de este cambio

- Dos contaban botones apenas terminaba el `goto`, antes de que la lista renderizara. Uno daba 0;
  el otro fallaba por una fila porque navegar a `?view=calendar` a mano deja la vista abierta pero
  **sin** `from`/`to` —es `openCalendar()` quien fija el rango—, así que "volver al mes entero"
  comparaba contra otro conjunto de filas.

## [0.23.0] — 2026-08-05

### Arreglado — en modo demo no se podía cargar un gasto

- `CaptureFlow` gatea su render con `if (!household || !userId)` usando `useCurrentUserId()`, y ese
  hook resuelve a `null` **para siempre** cuando no hay sesión de Supabase — el caso del modo demo,
  que nunca crea una. La pantalla de captura quedaba en **"Cargando…"** eternamente: en demo era
  imposible cargar un gasto, que es la única métrica por la que se juzga esta app. Pasa a
  `useEffectiveUserId()`.
- Mismo bug en `@modal/(.)accounts/new`, que además hacía `return null`: se abría la URL del modal
  y no se dibujaba nada.
- Es el tercer y cuarto caso del mismo patrón (el primero fue Categorías, en la v0.22.0). **Quedan
  ~13 pantallas más usando `useCurrentUserId()`**, varias de ellas de escritura: familia, ajustes,
  perfil, importar, datos, notificaciones, detalle de cuenta, resumen de tarjeta, recurrentes,
  inversiones, repartir un movimiento, editar un movimiento y `/accounts/new` full-screen. No se
  tocaron en este cambio, pero hay que revisarlas una por una: `useCurrentUserId()` es correcto
  solo donde se necesita la sesión REAL (`OnboardingGate`, `DbOwnerSync`).

### Agregado — el riesgo de "portal huérfano" queda cubierto por un test

- `docs/auditoria-rutas-interceptoras.md` § 4 advertía que un `Modal` portaleado a `document.body`
  podía sobrevivir a un "volver" y tapar la pantalla entera, porque con `cacheComponents: true`
  `Activity` oculta su propio subárbol pero no lo que ese subárbol portaleó afuera. Estaba
  verificado solo en escritorio.
- `e2e/modal-portal-orphan.spec.ts` lo cubre ahora en **mobile** para las dos rutas interceptoras
  que quedan. **El overlay no sobrevive en ninguna de las dos.** La aserción fuerte no es que el
  contenido desaparezca sino que la pantalla de abajo reciba eventos de puntero: un `click` de
  Playwright falla si otro elemento los intercepta, que es lo que haría un overlay huérfano aunque
  fuera invisible.
- Los dos modales se comportan distinto y los dos están bien: al volver, `/add` desmonta su
  subárbol y `/accounts/new` lo deja montado pero oculto. Por eso el test afirma `toBeHidden()` y
  no `toHaveCount(0)` — exigir que desaparezca del DOM sería fijar un detalle de implementación.

## [0.22.0] — 2026-08-05

### Arreglado — Categorías no renderizaba nada en modo demo

- `/more/categories` usaba `useCurrentUserId()` en su barrera de carga, y ese hook resuelve a
  `null` **para siempre** cuando no hay sesión de Supabase — que es exactamente el caso del modo
  demo, que nunca crea una. La pantalla quedaba en skeleton eternamente. Ahora usa
  `useEffectiveUserId()`, que es el hook que `use-current-user.ts` documenta para las pantallas
  que ESCRIBEN, y esta crea, edita, archiva y borra categorías.
- Está así desde la v0.3.0. No se detectó antes porque el e2e que lo cubre venía sin ejecutarse
  (ver abajo).

### Arreglado — la suite de e2e de navegación llevaba mucho tiempo sin correr entera

- `navigation-replace.spec.ts` tenía **1 test fallando y 11 que nunca llegaban a ejecutarse**: el
  `describe` es serial, así que el primer fallo dejaba a todos los siguientes en `skipped` o
  `did not run`. El id del test fallado coincide con el registrado el 4 de agosto, o sea que la
  falla es anterior a los cambios de navegación de las v0.18–v0.20. Ahora **pasan los 8** que no
  están explícitamente en `skip`.
- **La causa raíz era una aserción mal ubicada, no la app.** Diez comprobaciones de toast estaban
  escritas DESPUÉS de `expectReplaceNotPush`, que termina con un `goBack()`: para cuando esa
  navegación termina, el toast ya expiró. La traza lo confirmó — el toast se renderizaba y
  desaparecía antes de que la aserción lo buscara. Las otras nueve pasaban por llegar a tiempo,
  no por estar bien. El helper gana un parámetro `afterSave` que corre en el momento correcto.
- Tres tests asumían seguir parados en el detalle o la lista después de llamar al helper, que
  deja la página una entrada más atrás en el historial.
- El de editar un movimiento esperaba aterrizar en `/transactions`; el editor hace `router.back()`
  y desde que el detalle es un search param vuelve a `/transactions?tx=<id>`. Su comentario decía
  lo contrario y también se corrigió.
- `categories-manage.spec.ts` se actualizó al copy nuevo ("Archivar categoría", que antes decía
  "Borrar categoría" sin borrar) y a que archivar ya no hace desaparecer la categoría de la
  pantalla sino que la baja a "Archivadas".

## [0.21.0] — 2026-08-05

### Cambiado — el calendario dejó de ser una pantalla y pasó a ser una vista de Movimientos

- **`/transactions/calendar` era una ruta que el diseño nunca pidió.**
  `docs/design/bloque-d-movimientos.html` dibuja D5 con el `AppHeader` de Movimientos, **sin botón
  de volver**, y un toggle de vista. Se había programado como pantalla propia, con su header y su
  back: tocar un chip costaba una navegación de ruta entera.
- **Y la pantalla duplicaba lo que ya existía.** Reimplementaba la lista virtualizada, el
  `TransactionsSummaryStrip`, el `NeedsFxBanner`, las cabeceras por día y los estados vacíos. La
  copia además era **peor que el original**: sin swipe, sin selección múltiple, sin etiquetas en el
  `meta`, sin `syncIssue` y sin el resalte de la fila abierta.
- Ahora es **`?view=calendar`** sobre `/transactions`. Elegir un día no abre nada: escribe
  `from`/`to`, los mismos search params que ya gobernaban el rango de la lista, y la única lista se
  angosta. El resumen ya se calculaba solo por rango de fecha, así que los totales del día salieron
  sin escribir una línea.
- **El alcance no tiene estado propio.** Mes visible y día elegido se **derivan** de `from`/`to`
  (`features/movements/calendar-scope.ts`), así que la grilla no puede desincronizarse de lo que la
  lista muestra. `use-calendar-view.ts` es el único lugar que traduce entre URL y alcance, y lo
  comparten el contenedor y la lista.
- **En escritorio el calendario ocupa la segunda columna**, la misma que el detalle. Con `?tx=`
  abierto gana el detalle, y volver restaura el calendario con el día todavía elegido porque el
  param nunca se pierde. Las columnas pasaron de `minmax(340px,420px)` a `minmax(360px,560px)`:
  ~54/46 a 1280 y ~60/40 a 1440, y la derecha deja de crecer más arriba. El techo de lectura de
  420px se mudó del grid al contenido del detalle — si la geometría dependiera del ocupante, la
  columna daría un salto de ancho justo al abrir un movimiento.
- Del diseño entran cuatro cosas que faltaban: **semana de lunes a domingo**, **leyenda de
  intensidad** (un heatmap sin escala no se puede leer), **días futuros atenuados y `disabled` de
  verdad** —elegirlos siempre daba una lista vacía, o sea era una interacción sin salida— y el
  **conteo de movimientos** en la cabecera del día, solo con el calendario abierto. El día elegido
  va con `--selection-surface` + `--selection-ring` y no con el relleno solo que pide el diseño: la
  auditoría midió eso en 1,065:1 en modo claro.
- La ruta vieja queda como **redirect de servidor**: el chip la abría con `push`, así que hay
  historial real en cualquier PWA instalada y un 404 ahí sería una regresión.
- Queda una divergencia declarada: el diseño pide un `SegmentedControl ['Lista','Calendario']` y
  quedó el chip toggle, porque con la lista visible debajo un segmentado que dice "Calendario" es
  engañoso. Registrada en `docs/plan-de-trabajo.md` (CONS-D05), junto con la deuda de `MonthCalendar`
  **invertida**: hay que subir el componente de biblioteca al contrato de D5, no bajar la pantalla.

### Arreglado — en un iPhone SE la lista de movimientos del calendario no se veía

- El calendario era fijo en los dos layouts y la lista se quedaba con la altura sobrante, que en un
  teléfono chico es **cero**: a 568px de alto, menos 56 de header y 64 de tab bar quedan ~448, y el
  mes solo ya mide ~400px. El panel arrancaba con ~48px útiles.
- **No se arreglaba achicando el mes**: cualquier techo que deje lugar a tres filas de lista pone
  las celdas por debajo del mínimo táctil de 44px. El calendario no es un encabezado fijo, es
  contenido — así que en móvil scrollea junto con la lista. Lo que queda pegado es la franja de
  totales, que es una línea y sobrevive a cualquier alto.
- Esto corrige la línea de la 0.19.0 que decía que "en los dos layouts el calendario queda fijo":
  dejó de ser cierto en móvil.
- Consecuencia para el virtualizador: la lista ya no arranca en el origen del scroller, así que esa
  distancia se **mide** contra el DOM y se le pasa como `scrollMargin`, con un `ResizeObserver` que
  la recalcula al rotar y al cambiar de mes. Se mide en vez de calcularse porque depende del ancho
  del teléfono (las celdas son cuadradas), de cuántas filas tenga el mes y de si hay banner.
- El aire superior va en el wrapper del calendario y no como `paddingTop` del scroller: Chrome ancla
  los `sticky` al borde del content box, y ese padding bajaba la franja de totales dejando una
  banda transparente por la que se veían pasar las filas.
- El despeje del FAB se mudó adentro del scroller. Con el padding afuera, las filas aparecían y
  desaparecían contra una línea varios píxeles por encima del tab bar — se leía como una banda
  opaca pegada abajo.
- La barra de scroll quedaba pegada al texto y al calendario. Se ensancha la caja de scroll hasta el
  borde de la pantalla con `marginInline` negativo y el mismo valor de vuelta como padding: el borde
  del contenido no se mueve ni un píxel.
- El chip de alcance decía "miércoles, 5 de agosto", se partía en dos renglones y quedaba más alto
  que los chips de al lado. Va abreviado —"mar, 4 ago" · "Wed, Aug 5" · "qua., 5 de ago."— vía un
  `formatDateMedium` nuevo, que deja la abreviatura en manos de `Intl` porque cada idioma corta
  distinto y cambia el orden de los campos.

### Arreglado — dos bugs de fecha que el refactor destapó

- **Los límites de rango se arman con medianoche LOCAL serializada a UTC**, la misma receta que ya
  usaba `periodStartFor`, que se mudó al mismo módulo para que las dos no puedan divergir. Un
  `${iso}T00:00:00Z` —lo natural de escribir— habría corrido los días tres horas en UTC−3. Hay un
  test que compara las dos recetas.
- **La suite pasó a correr con `TZ=America/Montevideo`.** Sin eso, en una CI en UTC ese test pasa
  sin probar nada: ahí los dos strings coinciden.
- **Las cabeceras por día agrupaban con `occurredAt.slice(0, 10)`, que es el día en UTC.** Un
  movimiento de la noche caía en el día siguiente. Era invisible mientras el calendario tenía su
  propia lista, porque agrupaba y filtraba con el mismo criterio equivocado; al pasar a filtrar por
  rango local, el heatmap habría contado un día y la lista mostrado otro. Va por `dayKeyOf`.

### Nota de implementación — la transición del panel

- Meter los tres estados de la segunda columna (vacío, calendario, detalle) en el mismo
  `AnimatePresence mode="wait"` lo deja **trabado**: la salida del estado vacío no resuelve nunca y
  el hijo nuevo no llega a montarse, así que el calendario no aparecía. El `transitionKey` de
  `DetailPanelTransition` cambia ahora solo cuando cambia el **detalle**, y el calendario entra con
  `PageEnter`, que es exactamente animación de montaje.

## [0.20.0] — 2026-08-05

### Agregado — las categorías se pueden borrar, y las archivadas se pueden recuperar

- **Archivar dejó de ser un borrado irreversible disfrazado.** `restoreMany` estaba cableado
  únicamente al "Deshacer" del toast, así que apenas ese toast se iba no quedaba ninguna pantalla
  desde donde recuperar la categoría — justo lo contrario de lo que promete la nota de esa
  pantalla. Ahora hay una sección **"Archivadas"** al final del árbol, espejando la de
  `/accounts`, y un tap revive.
- **Y el botón decía lo que no hacía.** Era "Borrar categoría" en rojo, pero llamaba a
  `archiveWithChildren()`: ponía `archivedAt` y no borraba nada. La app se contradecía sola — el
  toast que salía después ya decía "archivada". Ahora dice **"Archivar categoría"** y es
  `secondary`, porque es reversible. Se renombraron también las claves que mentían
  (`deleteCategory` → `archiveCategory`, `categoryDeleted` → `categoryArchived`).
- **Borrado de verdad, con la regla escrita en pantalla.** Debajo del botón siempre se lee el
  criterio; cuando algo bloquea, el texto nombra QUÉ lo bloquea ("No se puede borrar: 4
  movimientos") para saber dónde ir a soltarlo.
- **El criterio no es "0 movimientos", aunque así se pidió.** Una categoría se referencia desde
  **seis** tablas, no una: transacciones, **repartos**, presupuestos, recurrentes, reglas de
  auto-categorización y el comercio por defecto. La lista sale de `reassignAllReferences`
  (`merge-duplicate-categories.ts`), que ya era la autoritativa del repo. El caso que obliga a
  mirar más allá de las transacciones es `transaction_splits.categoryId`, que **no admite null**:
  un reparto cuya categoría se borró no se puede renderizar ni reparar desde la interfaz.
- **Borrar arrastra a las subcategorías, y se avisa antes.** Tener hijas no bloquea; bloquea que
  alguna de ellas tenga algo asociado. El subárbol se borra de **hoja a raíz**, así que en ningún
  instante queda una hija colgando de una madre que ya no está.
- **Las archivadas se muestran anidadas.** Eran una lista plana, y con duplicados era imposible
  saber de cuál "Salud" colgaba cada "Farmacia" — la archivada o la activa. Una archivada cuya
  madre no lo está aparece al primer nivel diciendo de quién viene.
- `categoriesRepo.list()` no filtraba `deletedAt`. Nadie lo había notado porque hasta ahora nada
  escribía esa columna para categorías.

### Agregado — las reglas de auto-categorización se editan y se borran

- La fila de la lista no era tocable: una regla mal escrita no se podía corregir ni sacar, solo
  apagar con el switch — y apagada seguía ocupando la lista igual. Ahora abre un editor en
  `/more/rules/[id]/edit`.
- Borrar no pregunta: ejecuta, vuelve a la lista y ofrece **Deshacer**, que es el patrón por
  defecto del proyecto.
- El formulario se extrajo a **`RuleForm`**, compartido entre crear y editar, en vez de duplicar
  el segmentado, el sheet de categorías y la validación en dos archivos.
- **`archive()` de este repo tampoco archivaba**: ponía `deletedAt`, que `list()` filtra, y no
  existe ninguna pantalla de reglas archivadas. Como no tenía callers, pasó a llamarse `remove()`,
  con un `restore()` para el deshacer.
- El `update()` de reglas fallaba en silencio con el mismo `if (!existing) return;` que se corrigió
  en cuentas. Ahora lanza.

### Arreglado — el índice de uso quedaba desfasado y bloqueaba borrados válidos

- Borrabas una categoría archivada y la siguiente aparecía bloqueada por subcategorías que ya no
  existían, hasta recargar la página. **No era el caché de Next**: las categorías viven en Dexie y
  TanStack Query, que ese toggle no toca; el reload lo tapaba porque reconstruye el estado desde
  la base.
- La causa: seis de las siete fuentes se leían frescas de Dexie dentro del cálculo, y la séptima
  —la lista de categorías, que alimenta el conteo de subcategorías— llegaba por parámetro desde el
  estado de React. Al borrar se invalidan las dos queries a la vez y el índice se recalculaba con
  el array del render anterior, que todavía tenía adentro lo recién borrado.
- Ahora **las siete se leen en la misma pasada**, así que el índice es consistente consigo mismo
  por construcción. Cubierto por una regresión explícita.
- Como efecto colateral de ese bug pueden haber quedado subcategorías archivadas cuya madre fue
  borrada. Aparecen al primer nivel de "Archivadas" y se borran normalmente; no se tocan solas.

### Cambiado — "Nueva categoría" deja de ser un botón al pie

- En escritorio quedaba tan abajo que había que scrollear la pantalla entera para llegar. Pasa a
  ser la **última fila de la lista**, con el mismo `ListRow` de variante `action` que ya usaban
  `/more/tags` y `/more/rules` — las tres pantallas de gestión quedan parejas. Al dejar de ser un
  botón primario, además, no hay conflicto con la regla de que el primario vive en los últimos
  200px de la pantalla.

## [0.19.0] — 2026-08-05

### Cambiado — el calendario muestra el mes entero, no solo el día que elijas

- Entrar a `/transactions/calendar` **no mostraba ningún movimiento**: el panel solo existía con
  un día seleccionado. Ahora arranca con el mes visible completo y se angosta al día que se
  toque; el chip "Todo el mes" —o volver a tocar el mismo día— devuelve al mes.
- **La grilla tiene un techo propio de 400px.** Las celdas son cuadradas (`aspectRatio: "1"`), así
  que heredar el ancho del shell (1200px) hacía que el mes creciera de **alto**: cada día medía
  ~162px y el calendario pasaba de 1000px, o sea que había que scrollear para ver un mes entero.
- En los dos layouts el calendario queda **fijo** y el único scroller vertical es la lista: en
  escritorio como columna derecha, en móvil como bloque de abajo. Un solo scroller es además lo
  que permite virtualizar la lista sin ramificar el código.
- El corte a dos columnas usa `DESKTOP_BREAKPOINT` (1024px) y no el `SPLIT_BREAKPOINT` de
  `/transactions`: ese umbral más ancho existe porque allá la lista de la izquierda tiene que ser
  legible, y acá la izquierda está topeada en 400px.
- **Los totales excluyen los movimientos sin cotización** y declaran el conteo con
  `NeedsFxBanner`, en vez de sumarlos como si valieran cero.
- Dos correcciones de fecha que ya habían mordido antes: `todayIso()` en lugar de
  `new Date().toISOString().slice(0, 10)` —que adelanta el día entre las 21:00 y la medianoche en
  cualquier huso negativo— y un helper `noonUtc()` para los días sintetizados en el cliente, por
  la misma razón.
- El header pasa a registrarse con `usePageHeader` y su "volver" usa `push`, no `back()`: al
  calendario se llega desde el chip de `/transactions` pero también por deep link con el historial
  vacío.
- Se extrajo **`TransactionsSummaryStrip`** (Ingresos · Gastos · Balance), que vivía inline en la
  lista de movimientos, al aparecer este segundo consumidor.

### Cambiado — la navegación de escritorio deja de scrollear

- Con varios módulos encendidos el sidebar no entraba en pantalla: **21 entradas** entre los
  primarios, DINERO, PERSONAS, los siete destinos de SISTEMA y "Más", más de 1100px de alto.
- **SISTEMA colapsa en una sola entrada.** Perfil, Seguridad, Notificaciones, Estado de
  sincronización, Ajustes, Datos y backup y Acerca de son configuración que se visita de vez en
  cuando, y desplegados ocupaban un tercio del panel. Se llega a los siete por `/more`.
- **Desaparece "Más" del sidebar**, porque apuntaba al mismo `/more`. En escritorio esa página era
  una copia de lo que el sidebar ya muestra al costado; en móvil sigue siendo el 5º tab y la
  única puerta a todo, así que ahí no cambia nada.
- Resultado: **14 entradas**, sin scroll (medido: `scrollHeight` = `clientHeight`).
- `/more` se adapta: en escritorio muestra solo el bloque Sistema —con **Panel del operador
  adentro de la tarjeta**, no suelto abajo— y el header dice "Sistema". La columna que queda
  libre la llena el `ZMark`, con la versión debajo: antes esa línea se centraba respecto del grid
  entero y quedaba descentrada respecto de lo único visible.
- Se agrega el ícono `gear` al set (`GearSix` de Phosphor: a 20px los seis dientes se leen y los
  ocho del otro se empastan). No aparece como ícono elegible para una categoría, que usa su
  propia lista curada.

### Agregado — la lista de movimientos resalta el que estás viendo

- Con el detalle en la columna de al lado no había ninguna señal de qué fila estaba abierta.
  Ahora la fila seleccionada lleva el par canónico del sistema: `--selection-surface` más anillo
  `--selection-ring`, el mismo que `SegmentedControl`, `DateStrip`, `OptionCard` y las tarjetas de
  `/accounts`. Nada de violeta, que está reservado a la acción primaria.
- El resalte **sangra 12px hacia cada lado sin mover el contenido**: la caja crece contra el
  `--screen-padding` y el texto queda en el mismo píxel que el de las demás filas. Sin eso el
  anillo pasaba justo por el borde del ícono y del monto.
- Vive por detrás de `SwipeableRow` y no adentro, porque ese componente tiene `overflow: hidden`
  y lo recortaría. De paso es lo correcto durante el swipe: la fila es transparente en reposo y
  solo se vuelve opaca mientras se arrastra, así que se despega del resalte con el gesto.
- Lleva `aria-current` para no depender solo del color, y **no se dibuja durante la selección
  múltiple**: ahí manda el checkbox, y dos lenguajes de selección a la vez se leen como "esta fila
  también está tildada".
- El `AccountCard` compacto de `/accounts` recupera el anillo que solo tenía su variante de
  escritorio: la superficie sola da 1,24:1 en modo claro, que es el defecto 2 de la auditoría
  visual.

## [0.18.1] — 2026-08-05

### Arreglado — tres cosas que fallaban sin hacer ruido

- **Archivar una cuenta que no está en Dexie ya no resuelve con éxito.** `enqueueAccountUpdate`
  hacía `if (!existing) return;`, así que la operación terminaba bien sin escribir ni encolar
  nada: la UI mostraba el toast de "archivada", la cuenta seguía ahí, y no quedaba rastro en
  ningún lado. Ahora lanza, igual que ya hacía `applyBalanceDelta`. Todos los call sites pasan el
  id de una fila que acaban de leer, así que no encontrarla es un error de verdad y no un caso
  esperado.
- **El header de página dejó de re-renderizar el shell entero en cada render de cada pantalla.**
  `usePageHeader` llama al `setState` del layout con un objeto nuevo en cada render; que eso no
  terminara en "Maximum update depth exceeded" dependía de un bail-out de React, y un wrapper sin
  `useMemo` en el medio alcanzaba para romperlo. El proveedor ahora descarta lo que es equivalente
  a lo que ya tenía, y el `onBack` que recibe tiene identidad estable.
- **El efecto sin dependencias se dejó como estaba, a propósito.** Es load-bearing y no era obvio:
  en el master-detail de escritorio hay dos consumidores montados a la vez, y lo único que
  devuelve el header a su estado de lista cuando el detalle se desmonta es que la lista vuelva a
  registrarse en el render siguiente. Con un array de dependencias quedaría el botón de volver de
  un detalle que ya no existe.
- **Las dos recargas automáticas del service worker ahora dejan rastro en la consola.** La app
  tenía un segundo camino por el que podía recargarse sola —borrando todo el Cache Storage— ante
  cualquier error que pareciera un chunk que no carga. Es un mecanismo de recuperación legítimo
  para un deploy nuevo, pero sin log era indistinguible de un bug. El mensaje que lo disparó queda
  registrado, así que si algún día lo activa un import dinámico que falla por otra razón, se ve.
  El patrón de match se dejó igual: la queja era la falta de rastro, no que matcheara de más.

### Documentación

- `docs/auditoria-rutas-interceptoras.md` queda cerrado. Se sumó la **decisión sobre las dos rutas
  interceptoras que siguen vivas: las dos se quedan.** El argumento para tocarlas era que
  acumulaban y forzaban recargas, y la medición no lo sostuvo. `(.)accounts/new` era el candidato
  a eliminar, pero sacarlo cambiaría crear una cuenta de modal sobre la lista a pantalla completa:
  pagar en experiencia por un beneficio que no existe. Queda anotado lo único sin verificar — el
  riesgo de portal huérfano en mobile.

## [0.18.0] — 2026-08-05

### Cambiado — el detalle de movimiento pasa a search param, como ya lo había hecho el de cuenta

- `/transactions/<id>` deja de ser una ruta y pasa a ser una selección dentro de la lista:
  **`/transactions?tx=<id>`**. Es la gemela de lo que v0.17.0 hizo con cuentas, y se hizo por el
  mismo motivo de producto: pasar de un movimiento a otro **es la misma pantalla**, y hacerlo
  pasar por una navegación de ruta desmontaba el layout y remontaba el detalle para cambiar una
  sola columna. Eso se veía como un parpadeo en cada cambio de registro.
- Como efecto colateral desaparece la ruta interceptora, que es la que sufría el bug abierto de
  Next ([#91265](https://github.com/vercel/next.js/issues/91265)) por el que en desarrollo se
  acumula un marcador `(.)` hasta que el server tira `Invalid interception route` y fuerza una
  recarga completa de página.
- **Se borraron `transactions/layout.tsx` (96 líneas) y todo `transactions/@detail/`**: el
  interceptor, el `default.tsx` obligatorio del slot paralelo y el archivo de especificidad que
  existía solo para que el interceptor no reclamara `"calendar"` como si fuera un id de
  movimiento. Con ellos se va la detección vieja de hard-nav (`initialPathname` congelado), que
  hacía que al abrir un segundo movimiento el detalle se dibujara en la columna de la lista.
- **El botón "Calendario" vuelve a ser una navegación blanda.** Era `window.location.href`, o sea
  una recarga dura de documento puesta a propósito para esquivar al interceptor. Sin interceptor
  no hay nada que esquivar.
- **Al abrir un movimiento se conservan los filtros de la URL.** La lista recibe `?kind=`,
  `?from=`, `?to=` y `?pending=` desde el home, y `?category=` y `?payee=` desde el buscador;
  ahora el id se suma a los que ya estaban en vez de reemplazarlos, así que la lista de atrás
  mantiene su filtro y cerrar el detalle no devuelve a una lista sin filtrar.
- `/transactions/<id>` sigue viva como **redirect de compatibilidad** — hay una PWA instalada con
  historial largo y un 404 ahí sería una regresión real. Editar y repartir siguen siendo rutas
  propias (`/transactions/<id>/edit`, `/split`): son pantallas completas, no una selección.

### Agregado — transiciones de motion en el panel de detalle y en la entrada del dashboard

- **`DetailPanelTransition`** — al cambiar de registro, la columna de detalle funde y se desplaza
  en vez de reemplazarse de golpe. Con el search param el cambio es instantáneo, y sin nada que
  lo acompañe se leía como un salto. Va en `/transactions` y en `/accounts`.
- Usa `mode="wait"` (el panel saliente se va antes de que entre el nuevo) porque superponerlos en
  el mismo track del grid hacía que la columna diera un estirón a mitad de camino, ya que el
  detalle de dos registros rara vez mide lo mismo de alto. La salida es un tween de 120 ms y la
  entrada un spring `default`; el total queda por debajo del techo de 320 ms.
- **`PageEnter`** — entrada suave del dashboard: funde y sube 10 px una sola vez, al montarse.
  Usa `spring.soft`, que es la curva declarada para "sheets, pantallas". **No es intercambiable
  con `DetailPanelTransition`**, que lleva `initial={false}` y justamente no anima en el primer
  render. Envuelve el retorno con datos y no los estados de carga, así el gesto ocurre cuando el
  contenido reemplaza al skeleton en vez de animar dos veces.
- Los dos respetan el ajuste propio de intensidad además de `prefers-reduced-motion`: en
  "Reducida" solo funden, sin desplazamiento, y en "Mínima" no animan. Los dos entraron en
  `/dev/components`.

### Documentación

- **`CLAUDE.md` gana la regla que faltaba**: un master-detail se hace con search param, nunca con
  slot paralelo más ruta interceptora, con la receta de siete pasos y los seis pares pendientes
  de CONS-DESK nombrados (metas, presupuestos, recurrentes, deudas, familia, inversiones). El
  patrón viejo se venía copiando de `accounts/` y `transactions/`, que eran los dos ejemplos
  vivos; ahora no queda ninguno del que copiarlo mal.
- **`docs/auditoria-rutas-interceptoras.md` se actualizó con la medición.** El resultado corrige
  al propio documento: **61 recompiles de HMR con ~90 navegaciones por rutas interceptoras dieron
  cero errores**, así que el bug de Next es real pero **no se reproduce a pedido**, y el modelo de
  "cada guardado suma un marcador" no se sostiene. Queda anotada la hipótesis vigente —que la
  acumulación la dispara mutar el árbol de rutas, no editar el contenido de un archivo— y sin
  verificar.

## [0.17.1] — 2026-08-05

### Cambiado — cada subcategoría deja de heredar el ícono genérico de su padre

- En la plantilla "Completa", las nueve subcategorías arrancaban con el glifo del padre
  (`shopping-cart` para las tres de supermercado, `car` para las tres de transporte,
  `heart-pulse` para las tres de salud). En la lista de categorías las tres hijas se veían
  idénticas entre sí y también idénticas al padre, así que el ícono no aportaba nada para
  distinguirlas: **Verdulería** → `carrot`, **Carnicería** → `cow`, **Almacén** → `basket`,
  **Transporte público** → `bus`, **Estacionamiento** → `letter-circle-p`, **Consultas** →
  `stethoscope`, **Seguro médico** → `shield`.
- Cuatro categorías de primer nivel tenían un ícono directamente equivocado, heredado de cuando
  el set no tenía alternativa: **Ropa** (`tag` → `shirt`), **Educación** (`briefcase` →
  `graduation`), **Mascotas** (`heart-pulse` → `paw`) y **Regalos** (`handshake` → `gift`).
- Esto cambia **solo los defaults de plantilla**, o sea lo que se aplica al crear un household
  nuevo. Las categorías existentes guardan su `icon` en la fila, así que las que ya se editaron
  a mano no se tocan y las que no, siguen con el ícono viejo hasta que se editen.

### Agregado — el picker de íconos de categorías pasa de 61 a 104 glifos

- El set venía dimensionado para el *chrome* de la app, no para categorías, así que había rubros
  enteros que no tenían glifo y terminaban en `tag` o `briefcase`. Los huecos más notorios que
  quedan cubiertos: **impuestos, suscripciones/streaming, internet, expensas, limpieza, peaje,
  delivery, terapia y donaciones**.
- Los 43 nuevos, por grupo — Comida: `bread`, `fish`, `ice-cream`, `bowl-food`, `wine`, `cake`.
  Transporte: `taxi`, `motorcycle`, `road`, `globe`. Casa y servicios: `building`, `broom`,
  `washing-machine`, `plant`, `wifi`, `toolbox`. Salud: `pill`, `syringe`, `brain`, `hospital`.
  Ocio: `monitor-play`, `guitar`, `confetti`, `tent`, `mountains`, `running`, `camera`. Compras:
  `sneaker`, `bag`, `watch`, `laptop`, `smartphone`. Plata: `vault`, `percent`, `calculator`,
  `invoice`, `invest`. Otros: `scales`, `gavel`, `hand-heart`, `dog`, `cat`, `cloud`.
- Ocho de esos ya existían en `ICONS` y nunca se habían ofrecido en el picker (`building`,
  `wifi`, `toolbox`, `globe`, `camera`, `smartphone`, `scales`, `invest`); los otros 35 son
  imports nuevos de Phosphor. `bone` se sumó como alternativa a `cow` para carnicería.
- Todos con su clave `reference.icon.*` traducida a ES/EN/PT, que es lo que alimenta el buscador
  del picker y el `aria-label` de cada botón: se busca por rubro ("peaje", "streaming",
  "donaciones"), no por el nombre del glifo en inglés.
- **`letter-circle-p` para estacionamiento no es un capricho**: Phosphor no tiene glifo de
  parking, y la P en círculo es la señalética universal.
- La grilla es `auto-fill` con scroll, así que los 104 entran sin tocar el layout del sheet.

---

## [0.17.0] — 2026-08-05

### Cambiado — el detalle de cuenta deja de ser una ruta y pasa a ser un search param

- **`/accounts/[id]` → `/accounts?account=<id>`.** El detalle de cuenta era una ruta
  interceptada por un slot paralelo (`accounts/@detail/(.)[id]`). Eso disparaba un bug abierto de
  Next.js 16 ([vercel/next.js#91265](https://github.com/vercel/next.js/issues/91265)): las rutas
  interceptoras acumulan un marcador `(.)` **en cada actualización de HMR**, sin limpiar las
  anteriores. Tras un rato de desarrollo la ruta quedaba como `/accounts/(.)(.)…(.)<uuid>`, el
  server tiraba `Invalid interception route` y Next forzaba una recarga completa de página. Medido
  sobre un log real de ~5 h: **45 errores, 44 de ellos seguidos de recarga en menos de un segundo,
  y 26 recargas encadenadas** en ráfagas de 3–4. Eso era el "loading en loop del que no se sale" y
  el "golpe" de UI al cambiar de cuenta — no era una transición mal animada, era una recarga real
  de documento. **Es solo en desarrollo** (HMR/Turbopack); producción nunca estuvo afectada.
- **Sin ruta interceptora no hay nada que acumule marcadores**, así que el bug deja de aplicar por
  construcción y no por parche. Se borraron los 4 archivos del slot `@detail` (incluidos
  `new/page.tsx` y `resolve-fx/page.tsx`, que eran puros hacks de especificidad para que el
  interceptor no reclamara `"new"` o `"resolve-fx"` como si fueran un id de cuenta) y
  `accounts/layout.tsx` entero, cuyas ~100 líneas eran todas compensación de rarezas de
  interceptación. Neto en `accounts/`: **−503 líneas, +162**.
- **De paso, seleccionar una cuenta dejó de ser una navegación de ruta**: la lista ya no se
  desmonta, conserva su scroll (`{ scroll: false }`) y solo cambia la columna de detalle. El
  detalle se abre con `push` —para que el botón atrás del navegador y el de Android lo cierren,
  que es el gesto esperado en una PWA— y se cierra siempre con `router.back()`.
- **Cierra además un bug latente de portal huérfano**: el detalle interceptado se dibujaba dentro
  de `<Modal>`, que hace `createPortal` a `document.body`. Con `cacheComponents: true`,
  `router.back()` no desmonta una pantalla de ruta —la deja oculta en modo `Activity`— y `Activity`
  **no puede ocultar contenido portaleado**, así que el overlay opaco podía sobrevivir tapando la
  pantalla entera. Ahora el modal es un render condicional común dentro de la misma ruta.
- `/accounts/<id>` sigue vivo como redirect de compatibilidad: hay una PWA instalada con historial
  largo y un 404 ahí sería una regresión real.

### Corregido — "volver" necesitaba dos toques en ~16 pantallas

- Al guardar, archivar, borrar, conciliar o dividir, las pantallas hacían
  `router.replace(urlDeLaLista)`. Pero esa URL **ya estaba justo debajo en el historial** (se había
  llegado con un `push` desde ahí), así que `replace` no evitaba la entrada: la **duplicaba**. El
  historial quedaba `[lista, lista]` y el primer "volver" caía en el duplicado, indistinguible de
  "no pasó nada"; recién el segundo salía de verdad. Reportado en recurrentes y confirmado por
  construcción en los ~16 sitios que compartían el patrón.
- Reemplazado por `router.back()`, que recorre el historial existente sin agregar nada, en cuentas,
  metas, presupuestos, deudas, reglas, inversiones, movimientos y recurrentes.
- **Como efecto secundario, dos flujos mejoraron solos**: editar un movimiento ahora vuelve al
  detalle del que se venía en vez de saltar siempre a la lista, y crear un instrumento como
  sub-paso de una operación vuelve a la operación que se estaba llenando en vez de a una vacía
  (esto último estaba anotado como "limitación aceptada").

### Corregido — editar una conciliación la convertía en un gasto, en silencio

- El detalle de movimiento ofrecía "Editar" para cualquier `kind`, incluidas las conciliaciones
  (`kind === "adjustment"`). `EditTransactionFlow` no sabe representarlas: las cargaba como
  `expense`, exigía elegir una categoría (una conciliación no tiene) y, si se guardaba,
  **persistía el cambio de tipo de forma permanente**. El ajuste dejaba de excluirse de los
  agregados que hoy lo tratan aparte (resumen del período, flujo de dinero, ciclo de tarjeta,
  patrimonio neto) y, si era negativo, violaba la regla de que todo `kind !== "adjustment"` tiene
  monto positivo. Era corrupción de datos, no solo una UX rara.
- "Editar" ya no se ofrece para conciliaciones. Corregir el monto de una es borrarla y volver a
  conciliar. "Dividir en categorías" también se ocultó para ajustes y transferencias, donde no
  tiene sentido (no hay con quién repartir una transferencia entre cuentas propias).

### Corregido — el modo demo dejaba ocho pantallas de escritura en blanco

- El modo demo **nunca crea sesión de Supabase** a propósito, así que `useCurrentUserId()` resuelve
  a `null` para siempre. Ocho pantallas de alta gateaban su render entero con `if (!userId) return
  null` esperando un id real que nunca iba a llegar: editar cuenta, conciliar, crear meta,
  presupuesto, deuda, regla, operación e instrumento quedaban permanentemente en blanco para
  cualquiera que entrara con "Probar con datos de ejemplo".
- Nuevo `useEffectiveUserId()`: sustituye por `DEMO_USER_ID` **solo** cuando el tri-estado ya
  confirmó que no hay sesión (`null`, no `undefined` — mientras carga sigue devolviendo `undefined`
  para no repetir el bug de escrituras con id demo que este archivo ya documentaba). Fuera del
  demo es idéntico a `useCurrentUserId()`.

### Corregido — el teclado de "editar movimiento" borraba de a cuatro toques

- `EditTransactionFlow` sembraba el buffer del teclado con `formatAmount()`, que es un formateador
  de **presentación**: separadores de miles y decimales rellenados (`"25.000,00"`). El borrado hace
  `slice(0,-1)` sobre ese string crudo, así que había que comerse cuatro toques (`,00` → `,0` →
  `,` → `.000`) antes de que desapareciera un dígito real.
- Cambiado a `amountToExpression()`, que es lo que usa el resto de la app (`PayCardSheet`,
  `recurring/[id]/edit`): sin separadores de miles, sin ceros de relleno y en el separador decimal
  del locale. Corrige de paso un bug latente: `formatAmount` sin `locale` explícito asumía `es-UY`
  sin importar el idioma de la UI, así que en `en-US` el monto se abría mal parseado.

### Agregado — desarchivar una cuenta

- El detalle de una cuenta archivada seguía ofreciendo "Archivar", sin ninguna acción inversa: una
  vez archivada no había forma de recuperarla desde la UI. Ahora la fila alterna entre "Archivar" y
  "Desarchivar" según `archivedAt`, con `accountsRepo.unarchive()`.
- Archivar o desarchivar ahora invalida **las dos** query keys —la lista y el detalle puntual— y
  espera a que terminen antes de navegar. Sin la del detalle, reabrir la misma cuenta seguía
  mostrando la acción vieja hasta recargar.

### Corregido — metas y presupuestos: monto heredado del anterior y hero sin evaluar

- Crear una segunda meta o presupuesto arrancaba con el monto (y el nombre, y la cuenta) del
  anterior. Con `cacheComponents: true`, `router.back()` no desmonta la pantalla: la deja oculta en
  `Activity` con su `useState` intacto. Se agregó el mismo efecto de limpieza que ya tenía
  `recurring/new`, que es el gancho confiable para "se abandonó este formulario".
- El monto se mostraba como la **expresión cruda tal como se tipea** (`"10000+5000"` literal, sin
  separador de miles y sin evaluar), sin ningún label que dijera qué era ese número, y sin tecla
  `=` para resolverlo — el usuario no veía el valor que iba a guardar hasta después de guardarlo.
  Ahora el hero muestra el monto ya evaluado y formateado, con su label. Corregido también un
  desajuste de separador decimal: la sugerencia de "colchón de 3 meses" usaba el del locale pero
  tipear una coma insertaba siempre `","`.

### Corregido — dos gates podían dejar la app clavada en el spinner de arranque

- **`DbOwnerSync`** resolvía la base Dexie activa en una cadena async **sin `try`/`catch`**. Si
  cualquier paso rechazaba (Dexie cerrada a mitad de operación, una query que no resuelve sin
  sesión), `setSettled(true)` nunca corría y `OnboardingGate` mostraba su spinner en toda la app
  para siempre. Ahora va en `try`/`finally`: el gate se libera pase lo que pase, y el error queda
  logueado en vez de tragarse en silencio dentro de una IIFE.
- **`OnboardingGate`** disparaba su `router.replace` de rescate **una sola vez** por transición de
  `blocked`, sin reintento. Si ese replace se perdía, el gate quedaba clavado: `blocked` no
  cambiaba, las deps del efecto tampoco, y el efecto no volvía a dispararse. Se agregó `pathname` a
  las deps para que cualquier cambio de ruta lo reintente.

### Agregado — regresión de navegación, e2e y documento de auditoría

- `src/app/__tests__/navigation-uses-replace.test.ts`: guardarraíl barato que cuenta los
  `router.back()` esperados por archivo y prohíbe que vuelva a aparecer un `router.replace(` en los
  ~16 sitios corregidos, sin levantar Playwright.
- `e2e/navigation-replace.spec.ts`: 12 casos que ejercitan cada flujo de punta a punta y confirman
  que **un solo** "volver" sale de verdad. La aserción es deliberadamente doble: que el back no
  caiga en el formulario abandonado **y** que no deje la URL igual que antes — sin la segunda, el
  bug de la entrada duplicada pasaba el test sin que la pantalla se moviera. Cuatro casos quedan en
  `skip` con el motivo documentado: deudas, inversiones y repartir un gasto leen directo de Supabase
  y no tienen historia offline/demo todavía.
- `docs/auditoria-rutas-interceptoras.md`: informe de causa raíz del bug de Next 16 más el encargo
  de auditoría para las tres rutas interceptoras que siguen vivas (`transactions/@detail/(.)[id]`,
  `@modal/(.)add`, `@modal/(.)accounts`) — 19 de aquellos 45 errores eran de `/transactions/`, así
  que ahí sigue pasando. Incluye el procedimiento de detección (el error vive en el log del dev
  server, **nunca** en la consola del navegador, que es lo que hizo que costara tres intentos
  fallidos encontrarlo) y la convención para los ~6 pares lista/detalle que todavía faltan.

### Corregido — ícono de "Categorías" en el menú "Más"

- La fila de "Categorías" de `/more` seguía usando `tag`, el mismo ícono que "Tags y comercios".
  Pasa a `square-half`, completando la unificación que 0.16.0 empezó por la sidebar de escritorio.

---

## [0.16.0] — 2026-08-05

### Agregado — gestor completo de categorías: crear, subcategorías, más íconos

- **Ajustes → Categorías deja de ser solo un selector de plantilla.** Antes ocultaba con
  `!isSystem` todas las categorías que vienen de la plantilla —o sea, todas las que el usuario
  tiene al empezar— y no ofrecía crear ninguna. Ahora muestra el árbol completo (raíces + hijas,
  siempre expandidas), permite crear una categoría nueva o una subcategoría dentro de una
  existente (`CategorySheet`, reemplaza a `EditCategorySheet`), editar nombre e ícono de
  cualquiera —incluidas las de plantilla— y archivar en cascada (`archiveWithChildren`, con un
  solo "Deshacer" que restaura todo el subárbol).
- **Picker de íconos: de 16 a ~57, agrupados por tema y con buscador.** `Icon.tsx` suma ~38
  glifos de Phosphor que el set anterior no tenía (transporte, casa y servicios, salud, ocio,
  educación, familia, compras, viajes) — antes no había gimnasio, mascotas ni educación. El
  `aria-label` de cada ícono pasa a estar traducido (antes era la clave cruda en inglés, ej.
  `"heart-pulse"`).
- **En desktop, cada categoría raíz es un bloque en un layout de masonry real** (`columns-2` +
  `break-inside-avoid`), no un grid de 2 columnas: un grid fuerza a cada fila a la altura de su
  bloque más alto, así que una categoría sin subcategorías quedaba con hueco muerto al lado de
  una con 3. Con `columns-2` cada bloque ocupa solo su propia altura y el siguiente sube a
  llenar el espacio — mismo mecanismo que un masonry de Pinterest.

### Corregido — categorías duplicadas ("Supermercado" x2, "Transporte" x2, …)

- **Causa raíz: `detachFromTemplate` anulaba `i18nKey` al editar una categoría de plantilla.**
  Renombrar "Salud" → "Médicos" la desprendía de la plantilla (`isSystem: false`) pero también
  le borraba la clave que `applyCategoryTemplate` usa para reconocerla — un cambio de plantilla
  posterior no la encontraba y creaba una "Salud" nueva. Ahora `i18nKey` queda intacto a
  propósito (es la identidad estable) y solo `isSystem` pasa a `false`; `useCategoryLabel` y
  `createOrReviveOne` se ajustaron para seguir mostrando el nombre editado y no volver a tocar
  (revivir/archivar) una fila que el usuario ya hizo propia.
- **Los duplicados que ya existían se fusionan solos.** `mergeDuplicateCategories()` corre una
  vez por entrada a la pantalla (idempotente): agrupa raíces activas por nombre+tipo, se queda
  con la que tiene más movimientos como titular, reasigna transacciones, presupuestos, reglas
  recurrentes, reglas de auto-categorización (`actions.categoryId`, anidado), el comercio por
  defecto y los splits, fusiona o reparenta las subcategorías, y archiva la duplicada — con un
  toast avisando cuántas unificó.
- **La plantilla (Básica/Completa/Empezar de cero) se aplica una sola vez.** El módulo de las 3
  opciones solo aparece mientras el household nunca la aplicó explícitamente
  (`categoryTemplateChoice` sin escribir en `settings`); al tocar "Aplicar" desaparece para
  siempre de la pantalla principal. Para cambiarla después hay una fila discreta "Cambiar
  plantilla" que la reabre en un sheet aparte — nunca como bloque permanente compitiendo con
  "Nueva categoría" por la única acción primaria de la pantalla.

### Corregido — layout de `/more/categories`

- El picker de íconos se estiraba a ~90% del ancho del overlay en desktop (mismo bug que ya se
  había resuelto en el monto de `recurring/[id]/edit`): el `Sheet` no tenía `maxWidth`, así que
  el grid de íconos quedaba en una sola fila larguísima con huecos enormes en vez de envolver en
  varias filas. Capado a `--content-max-width` (560px).
- **El botón "Nueva categoría" parecía fijo.** Vivía por fuera del contenedor con
  `overflowY: auto`, así que ni scrolleaba con la lista ni era realmente el último ítem —quedaba
  clavado abajo estuvieras donde estuvieras. Ahora es el último elemento dentro del scroller.
- En desktop, tanto ese botón como la fila "Cambiar plantilla" se estiraban por debajo de las
  dos columnas del masonry de arriba. Capados al mismo `--content-max-width` que el resto de los
  overlays de esta pantalla.
- **Faltaba el degradé de fundido del borde inferior y el corte no caía en el borde del
  viewport.** La pantalla maneja su propio scroller interno pero nunca se agregó a
  `OWN_SCROLLER_ROUTES` (`(app)/layout.tsx`) — el `<main>` compartido del shell seguía
  intentando scrollear también, dos contenedores de scroll anidados en conflicto, con el corte
  cayendo en el borde más corto del scroller interno en vez del viewport real. Registrada la
  ruta, y conectado `scroll-fade-bottom` + `useScrollOverflow` (mismo patrón que `/more`,
  `/accounts`, `/transactions` y el home).
- `padding-bottom` del scroller +50% en mobile (24px → 36px, `pb-9`) para que el botón no quede
  pegado contra la tab bar al llegar al final; en desktop vuelve a 24px (`lg:pb-6`), donde no
  hay tab bar debajo.

### Corregido — ícono de conciliación y de categorías inconsistentes

- Las filas de movimientos de conciliación (`kind === "adjustment"`) usaban `target` —el mismo
  ícono que presupuestos— en los 4 lugares donde aparecen (home, detalle de cuenta,
  `/transactions`, calendario), mientras que el botón "Conciliar" del menú de una cuenta ya
  usaba `circle-half-tilt` correctamente. Unificado a `circle-half-tilt` en los cuatro.
- La sidebar de escritorio usaba `tag` (compartido con "Tags y comercios") para "Categorías";
  la vista móvil de "Más" ya usaba `square-half`. Unificado.
- El teclado de monto de `recurring/[id]/edit` arrancaba en 0 en vez de precargar el monto
  vigente al tocar el héroe para editarlo — el comentario que lo justificaba describía un
  comportamiento contrario al del resto de la app (`PayCardSheet` sí precarga). Corregido con
  `amountToExpression()`, mismo patrón que `PayCardSheet`.

---

## [0.15.0] — 2026-08-04

### Agregado — recurrentes v3: auto-registro por regla, catch-up y multi-frecuencia

- **La idempotencia deja de ser "¿ya se cargó este período?" y pasa a ser
  `(recurring_id, fecha_de_ocurrencia)`** — de ahí caen, de un solo mecanismo, el catch-up, las
  cuatro frecuencias y la ausencia de duplicados. Antes `materialize_recurring_transactions()`
  solo corría si hoy era exactamente el día objetivo de la regla: si el `pg_cron` no corría ese
  día —y el proyecto es plan gratuito, que se pausa a la semana sin actividad— el movimiento se
  perdía para siempre. Migración `20260805000000_recurring_v3.sql`: columnas `frequency`,
  `anchor_date`, `auto_post`, `last_materialized_on`, `end_date`, `detected`; índice único
  `transactions_recurring_occurrence_uniq` sobre `(recurring_id, occurred_at::date UTC)`, sin
  filtro `deleted_at IS NULL` a propósito (una ocurrencia deshecha con "Deshacer" no se recrea);
  función SQL `recurring_occurrences_between()` espejo exacto de `src/lib/recurring/occurrences.ts`.
  De paso corrige un `WITH CHECK` tautológico en la política RLS de `UPDATE` de `recurring_rules`
  que permitía mover una regla a otro household.
- **Switch "Auto-registro" por regla, default ON.** Apagado, la regla nunca se materializa sola
  y aparece en una sección "Pendientes de cargar" con "Cargar ahora". Motor cliente
  (`src/lib/recurring/materialize.ts` + `use-recurring-materializer.ts`) corre en paralelo al
  cron server-side —necesario porque el proyecto gratuito se pausa, y porque un miembro del
  household sin ser el dueño de la regla no debería depender de que otro abra la app—, con la
  misma clave de idempotencia contra Dexie. Colisión entre los dos (`23505` sobre el índice
  único) manejada en `sync-worker.ts`: la fila local que perdió la carrera se descarta sin
  reintentar (`transactionsRepo.discardLocal`).
- **Cuatro frecuencias**: semanal · quincenal · mensual · anual, con selector de mes para la
  anual (antes solo pedía el día, y una regla anual sin mes no tiene sentido). Editar la
  frecuencia o el día reancla la regla a hoy — nunca hacia atrás, las ocurrencias ya
  materializadas no se tocan.
- **Editar el monto afecta solo el futuro.** El historial de montos se deriva de las
  transacciones ya generadas (`src/lib/analytics/recurring-history.ts`), no de una columna
  aparte — si se corrige un movimiento puntual, el gráfico lo refleja; si la regla sube de
  precio, las ocurrencias pasadas quedan intactas. Detecta aumentos ≥10% y calcula el impacto
  anual, no el delta mensual.
- **`computeMonthlyCommitted()` corregido**: sumaba `expectedAmount` de reglas en monedas
  distintas como si fueran la misma. Ahora convierte cada regla a la moneda base, normaliza por
  frecuencia y declara cuántas quedaron sin cotización (`NeedsFxBanner`, conteo nunca monto) en
  vez de mostrar un número sin significado.
- **La pantalla de lista deja de decir "Todavía no se cargó este mes"** — un texto que no existe
  en ningún documento de diseño y que además usaba mes calendario en vez del período del
  household. Ahora dice cuándo es el próximo cobro ("Próximo: Netflix mañana, US$ 3.100 de Itaú
  Crédito") y lista los próximos 30 días con fechas nombradas.
- Nuevas rutas `recurring/[id]/edit` (edición separada del detalle) y wiring de "Convertir en
  recurrente" desde el detalle de un movimiento (antes era un stub que solo mostraba un toast).

### Corregido — fechas de recurrentes mostradas un día antes en husos negativos

- Las ocurrencias se construían a medianoche UTC; en Uruguay/Argentina (UTC-3) eso se interpreta
  como las 21:00 del día anterior al formatearse en hora local, así que "1 de septiembre"
  aparecía como "31 de agosto". Corregido a mediodía UTC en todos los puntos que sintetizan una
  fecha-sin-hora, igual criterio que ya usa `occurred_at` de una transacción real.
- Dos usos de `new Date().toISOString().slice(0, 10)` (el bug ya documentado como D10 en
  `CLAUDE.md`, reintroducido acá) reemplazados por `todayIso()`.
- "Próximas ocurrencias" y la tabla de historial de montos mostraban ISO crudo (`2026-09-01`) en
  vez del formato elegido en Ajustes — ahora pasan por `formatNumericDate()` +
  `useDateFormatPreference()`. Nueva regla en `CLAUDE.md`: toda fecha/hora/decimal se muestra
  con el formato de Ajustes, nunca hardcodeado, y toda fecha-sin-hora sintética se construye a
  mediodía UTC.

### Corregido — teclado de monto y navegación en crear/editar recurrente

- El teclado del monto (dentro de un `Sheet` en la edición) se estiraba a ~90% del ancho del
  overlay en desktop. Ahora el `Sheet` entero queda capado a `--content-max-width` (560px, el
  mismo token que usa `/add`) — pasado como `style` al `Sheet`, no solo a su contenido interno.
- Tecla "=" con el mismo comportamiento que `/add`: comparte fila con "Guardar", 1:3 en reposo,
  2:2 mientras hay un operador pendiente, animado con `motion` — reproduce
  `AmountStep.tsx:322-349` en vez del prop `equals` de `Keypad` (estático, sin usar en el resto
  de la app).
- **Estado de borrador que sobrevivía a "volver atrás".** Con `cacheComponents: true` (Next
  16.2.6), `router.back()` no desmonta la pantalla — la deja oculta (`Activity`, modo hidden) con
  su `useState` intacto, así que un monto editado sin guardar reaparecía intacto al volver a
  entrar a la misma ruta. Fix: la *cleanup* de un `useEffect` de dependencias vacías, que corre
  exactamente cuando `Activity` oculta el árbol, resetea el borrador. Aplicado en
  `recurring/new` y `recurring/[id]/edit`.
- **Guardar dejaba "Editar" atrapado en el historial.** Al confirmar, ambas pantallas hacían
  `router.push()` hacia el detalle/lista en vez de `router.replace()` — el historial quedaba
  `[lista, detalle, editar, detalle]`, así que "volver" desde el detalle post-guardado caía en
  el formulario de edición abandonado en vez de saltar a la lista. Mismo patrón encontrado en
  otras ~14 pantallas de la app (`accounts`, `goals`, `budgets`, `debts`, `transactions`,
  `investments`, `more/rules`) — pendiente de una pasada aparte.

### Cambiado — Tailwind por defecto en las pantallas de recurrentes

- `RecurringPageContent.tsx`, `RecurringMonthCalendar.tsx`, `recurring/new` y
  `recurring/[id]/edit` convertidos de `style={{}}` a clases de Tailwind para layout estructural
  y tokens ya mapeados en `@theme inline` (`bg-surface-2`, `text-text-muted`, `rounded-card`,
  etc.). Nueva regla en `CLAUDE.md`: Tailwind por defecto hacia adelante, `style={{}}` reservado
  para props de componentes del design system (no aceptan `className`), valores dinámicos y
  custom properties — no dispara una migración retroactiva del resto de la app.

---

## [0.14.0] — 2026-08-04

### Corregido — el swipe izquierda ya no borra en el acto

- `SwipeableRow` (`/transactions` y ahora también el home) pasaba directo de "soltar el
  swipe" a `softDelete`, sin paso intermedio — un gesto de una mano bastaba para borrar un
  movimiento. Ahora el swipe izquierda pasado el umbral convierte la fila en una
  confirmación destructiva (tacho + "¿Borrar movimiento?" + botón "Borrar"), del mismo alto
  que la fila normal para no desincronizar el virtualizador de `/transactions`. Recién al
  tocar "Borrar" corre el `softDelete` de siempre, con el mismo toast de "Deshacer".
- La confirmación se cancela con swipe inverso hacia la derecha, tap fuera de la fila,
  scroll, o sola a los 4 segundos — nunca queda pegada esperando un tap explícito de "no".

### Agregado — swipe para editar/borrar en "Últimos movimientos" del home

- Los mismos gestos de `/transactions` (swipe derecha edita, swipe izquierda confirma y
  borra) ahora también están disponibles en la lista de últimos movimientos del dashboard,
  que es donde más se busca corregir o borrar algo recién cargado. Sin long-press ni
  multi-selección — eso sigue siendo exclusivo de `/transactions`.
- Se extrajo `useDeleteTransactionWithUndo()` (`src/features/movements/use-delete-transaction.ts`)
  del `softDelete` + toast "Deshacer" que estaba copiado en la lista y el detalle, para que
  el home lo reuse sin triplicarlo de nuevo.

---

## [0.13.0] — 2026-08-04

### Agregado — "Pago de tarjeta" trazable, vinculado al resumen del ciclo

- **Unifica los dos caminos que existían para pagar una tarjeta** en un solo módulo,
  `src/features/cards/pay-card.ts`, montado desde un único componente (`PayCardSheet`) en los
  dos puntos de entrada (`/accounts/[id]` y `/accounts/[id]/card`). Antes uno de los dos
  caminos guardaba una transferencia genérica sin ningún vínculo a `card_statements`, así que
  un pago de tarjeta era indistinguible de cualquier otra transferencia en el historial.
- **Los resúmenes de ciclo (`card_statements`) ahora se abren solos.** Nueva migración con
  `open_card_statements()` (cron diario a las 02:00, antes del despacho de notificaciones):
  abre el resumen del ciclo en curso, recalcula su saldo sumando las transacciones del
  período y cierra los que ya vencieron (`paid`/`closed`/`overdue`) — sin FX, porque
  `amount`/`currency_code` de una cuenta ya están en su propia moneda. Esto también
  desbloqueó el recordatorio de vencimiento por push que ya existía en el código pero nunca
  se disparaba por falta de una fila de resumen contra la cual evaluar `due_date`.
  `dispatch_due_notifications()` suma un aviso a vencidos, con clave de dedup semanal para no
  avisar una sola vez y nunca más.
- **Editor de monto cruzado en `PayCardSheet`**: dos campos (origen ↔ tarjeta) con tasa
  siempre mostrada anclada a USD, editable con teclado propio, congelando el rate implícito
  al salir del campo de origen — antes la tasa quedaba pegada a un valor viejo en memoria en
  vez de volver a tomar la de `/currencies` en cada pago nuevo.
  `src/lib/fx/rate.ts` suma `rateFromAmounts()` para derivar esa tasa implícita.
- **Saldo insuficiente bloquea antes, no después.** El selector de cuenta de origen muestra
  "saldo insuficiente en X" en rojo por cada cuenta que no alcanza (incluida la resolución
  cruzada de moneda) y el botón de confirmar queda deshabilitado — antes solo se descubría
  después de abrir la calculadora completa.
- **Reconciliación al pagar**: si lo pagado no coincide con lo esperado, un paso adicional
  ofrece "fue un pago parcial" o "con esto queda saldada" (esta última genera el ajuste sobre
  la cuenta de la tarjeta), nunca un diálogo de confirmación bloqueante.
- Nuevo `src/lib/analytics/card-cycle.ts` (con test): `isCreditCardAccount`,
  `cardPaymentSources` (excluye la tarjeta misma, archivadas y cualquier otra tarjeta de
  crédito como origen), `cardCycle`, `cycleExpenseTotal`, `expectedDueAmount` — antes vivían
  duplicados o inline solo en `card/page.tsx`.

### Agregado — saldo insuficiente bloquea un gasto en cuentas de liquidez real

- Al cargar un `expense`, si el monto ingresado supera el saldo de la cuenta seleccionada, el
  monto se marca en rojo ("saldo insuficiente") y el guardado queda bloqueado — incluido el
  atajo de categoría rápida de un toque, no solo el botón "Guardar" principal.
- **Nunca bloquea en tarjetas de crédito ni préstamos** (`LIABILITY_ACCOUNT_KINDS`): esas
  cuentas pueden ir en negativo por diseño, a diferencia de una caja de ahorro, billetera
  virtual o cuenta de crypto, que representan liquidez real.
- Nuevo `computeExpenseDebitAmount()` en `save-transaction.ts`, mismo criterio que ya usaba
  el gate de saldo insuficiente de las transferencias.

### Agregado — `ChartCard` + `DataList`: todo gráfico con su alternativa en tabla

- `docs/contrato-componentes.md` documentaba `ChartCard` (el wrapper obligatorio de todo
  gráfico, con el toggle "ver como tabla") como `[spec]`, sin código en ningún lado. Se
  implementa junto con `DataList` (la tabla sin bordes que sirve de alternativa accesible) y
  se cablea en el gráfico de evolución de `/accounts/[id]`, el primer caso real. Selección por
  superficie, nunca violeta — ese color queda reservado para la acción primaria de la
  pantalla.

### Agregado — radar de gastos por categoría en el panel de detalle de `/transactions`

- En desktop, el panel derecho (antes solo "Elegí un movimiento de la lista...") suma, debajo
  de un separador, un radar de las 5 categorías con más gasto + "Otros" del último período
  cerrado — mismo cálculo que `/analytics/categories`, excluyendo `needs_fx` en vez de
  sumarlo como si valiera 0. Si el período cerrado no tiene datos todavía (cuenta nueva),
  cae al período en curso en vez de dejar el panel vacío, mismo criterio que ya usan los
  presupuestos para leer mientras el mes corre.
- Único componente del sistema de gráficos construido sobre una librería (`recharts`) en vez
  de SVG a mano — evaluado a propósito: los otros 12 primitivos de `charts/` (Sankey, mapa de
  calor de calendario, waterfall, etc.) no tienen equivalente en `recharts`, así que migrar el
  resto habría significado mantener dos sistemas en paralelo. El radar es la excepción porque
  un polígono de N ejes variable no valía la pena reimplementar, y queda completamente
  repintado con los tokens del sistema (grilla hairline, `--data-1`, tooltip idéntico al de
  `LineChart`) — nada del look por defecto de `recharts` queda visible. Carga solo en esta
  pantalla vía import dinámico, no entra al bundle del resto de la app.

### Corregido — `<Amount showSign={false}>` ocultaba el signo negativo, no solo el "+"

- El saldo de una cuenta en descubierto (o una tarjeta con deuda) se mostraba como si fuera
  positivo en cualquier lugar que pasara `showSign={false}` — que es la mayoría de los saldos
  de cuenta de la app. `showSign` ahora solo controla si el "+" de un monto positivo se
  dibuja; el "−" de un monto negativo se muestra siempre. La UI debe mostrar la realidad.

### Corregido — "Pasivos" del home sumaba tarjetas en otra moneda 1:1, sin convertir

- El subtotal de pasivos de `/accounts` sumaba `currentBalance` de cuentas de distinta moneda
  sin conversión — una tarjeta en ARS con saldo −15.700 se sumaba como si fueran −15.700 USD.
  `computeNetWorth()` ahora devuelve `assets`/`liabilities` ya convertidos a la moneda base
  con la misma tasa por cuenta que arma el patrimonio neto, y `/accounts` los consume
  directo en vez de recalcularlos a mano con un `reduce` propio.

### Corregido — conciliaciones nunca resolvían tipo de cambio de verdad

- `/accounts/[id]/reconcile` y el ajuste de reconciliación al pagar una tarjeta tenían el
  mismo bug de copiar-pegar: las dos ramas de un ternario fijaban `fxRate: null`, así que una
  conciliación quedaba `pending` incluso con una cotización perfectamente disponible. Se
  extrae `resolveFxForAccountCurrency()` en `save-transaction.ts` — la misma resolución real
  que ya usa cualquier captura normal — y las dos pantallas pasan a usarla.
- El cartel "no suma al total" de un movimiento sin cotizar era engañoso para una
  conciliación (si el ajuste es en la moneda de la cuenta, sí suma al patrimonio neto) — se
  reescribe a "no es gasto ni ingreso del período", y las conciliaciones dejan de contarse en
  el aviso de "sin resolver" del home: el patrimonio neto y el resto de los agregados nunca
  leen el `amount_base` propio de una transacción, así que pedirle un tipo de cambio a una
  conciliación no tenía ningún efecto real.

### Corregido — `fxRepo` no encontraba overrides guardados en el par de moneda inverso

- Un override cargado en `/currencies` como `nonBaseCurrency → baseCurrency` no aparecía al
  consultarlo en la dirección opuesta (p. ej. desde `PayCardSheet`), y el pago de tarjeta caía
  a una tasa vieja en memoria en vez de la cargada en ajustes. `getManualOverride()` ahora
  intenta el par exacto y, si no hay nada, el inverso, invirtiendo la tasa encontrada.
- `/currencies` invalida también la cache de `fx-suggested-rate` al guardar un override o
  refrescar — antes quedaba una tasa sugerida vieja cacheada en cualquier otra pantalla que
  la usara.

### Corregido — gráfico de evolución de tarjeta al revés, pagos de tarjeta ausentes de su propia lista de movimientos, formato de fecha ignorado

- El gráfico de evolución de una cuenta de tarjeta de crédito graficaba el saldo (negativo,
  bajando al gastar) en vez del consumo acumulado — ahora se invierte el signo solo para
  tarjetas: sube al gastar, baja al pagar, se va a cero al saldar. Las cuentas de liquidez
  siguen graficando el saldo tal cual.
- Un pago de tarjeta solo aparecía en los movimientos de la cuenta de ORIGEN, nunca en los de
  la tarjeta misma — `useTransactions` se amplía para traer movimientos donde la cuenta es
  origen o contraparte, y la fila muestra el monto/moneda del lado que corresponde según
  desde qué cuenta se está mirando.
- La preferencia "Formato de fecha" de los ajustes no se respetaba en "Movimientos de esta
  cuenta": se mostraba el string ISO crudo en vez de la fecha formateada.

### Corregido — `mirror_transactions` sin `counter_account_id`

- Una migración posterior había redefinido la función sin devolver esta columna, así que el
  modo espejo (`/family/mirror/[memberId]`) no podía distinguir un pago de tarjeta de una
  transferencia común del lado del miembro mirado. Nueva migración que la repone; se retira
  el cast provisorio del lado de TypeScript en `mirror-repo.ts`.

### Agregado — filtro y renderizado de "Conciliación" en toda la app

- `/transactions` suma "Conciliación" como tipo de filtro. Ícono, texto y color distintos
  (nunca "Transferencia" genérico) en el home, la lista, el calendario y el detalle de
  movimiento — más un `Sheet` de resolución de tipo de cambio por movimiento (`FxEditor` +
  `Keypad`) accesible desde el propio detalle cuando queda sin resolver.

---

## [0.12.1] — 2026-08-04

### Corregido — bento del dashboard: sin card redundante, sin columnas alineadas

- **Se elimina la card "Total convertido"** del bento de cuentas del home. Su saldo era
  literalmente el mismo número que ya se muestra como patrimonio neto en el héroe de la
  pantalla — repetir la misma cifra dos veces violaba el presupuesto de ruido (una sola cifra
  héroe por pantalla) sin aportar nada. El bento pasa a mostrar solo cuentas reales; la card
  destacada la decide el layout, no una card sintética con un id `"__total"`.
- **El ancho de cada card ya no sale de cuánto mide el saldo formateado.** El algoritmo
  anterior (`computeBaseSpans` + `packBentoRows`) normalizaba el largo del monto contra el
  rango de la pantalla y repartía el sobrante en la card de mayor peso — con 6 cuentas eso
  daba filas de `[7,5] / [8,4] / [8,4]`: dos columnas con anchos que saltaban de 4 a 8
  columnas sin significado, y agregar una cuenta con un saldo distinto reacomodaba toda la
  grilla. Se reemplaza por `bentoLayout(n)`: una forma ELEGIDA por cantidad de cuentas (fila 1
  ancla con `[7,5]` o `[6,3,3]`, el resto en filas de 3 y de 2 asimétricas, nunca `[4,4,4]`
  parejo). El contenido pasa a solo ORDENAR las cuentas dentro de esa forma —el saldo más
  largo va al slot más ancho de su fila—, nunca a decidir el ancho del slot.
- **Ninguna fila del bento comparte un límite de columna con la fila de arriba.** Dos cards
  apiladas del mismo ancho en la misma posición se leen como columnas de una tabla, no como
  bento. `pickRow()` elige, entre las variantes de cada forma de fila, la que no repite
  ningún límite de columna con la fila inmediata anterior — verificado con un test que corre
  las 24 primeras cantidades de cuentas.
- Nuevo test unitario `AccountCarousel.test.ts` sobre `bentoLayout` (145 aserciones): suma
  exacta de 12 columnas por fila, ninguna cuenta perdida ni duplicada, ninguna fila de una
  sola card salvo con una cuenta, ningún span menor a 3, y sin límites de columna compartidos
  entre filas vecinas.

---

## [0.12.0] — 2026-08-04

### Agregado — borrar todos los datos del household

- **`/more/data` suma una zona de riesgo: "Borrar todos mis datos".** Solo visible para el
  `owner` del household (chequeo contra Supabase, no contra el caché local — un miembro
  agregado desde otro dispositivo puede no estar todavía en Dexie). Un sheet de confirmación
  enumera lo que se va a perder con conteos reales (cuentas, movimientos, categorías, tags,
  presupuestos/metas, recurrentes/deudas, inversiones) y, si el household es compartido,
  agrega cuántos miembros más pierden sus datos también. Al confirmar, una barra de progreso
  real avanza en 7 pasos — cada uno un round-trip genuino al servidor, no un timer simulado —
  y termina en un mensaje de éxito o, si algún paso falla, un error que nombra qué paso fue y
  permite reintentar desde ahí (los pasos son idempotentes, nunca hace falta reiniciar).
- **Hallazgo que cambió el diseño**: en las 44 tablas del esquema no existe ni una sola
  política RLS de `DELETE` — el proyecto es soft-delete en todas partes por diseño (`UPDATE
  ... SET deleted_at`, nunca un borrado real desde el cliente). Un borrado "para siempre" de
  verdad necesitó una excepción consciente: una función Postgres nueva `SECURITY DEFINER`
  (`is_household_owner`, `purge_household_step`) que valida el permiso ella misma y ejecuta
  el `DELETE` real, en el orden correcto de FKs (ninguna tabla de household tiene `ON DELETE
  CASCADE`, así que el orden entre los 7 pasos se resolvió a mano contra el esquema real).
  Con su test de RLS correspondiente: un member no puede ejecutarla, un owner ajeno tampoco,
  y solo se borran filas del household indicado — verificado con un household de control que
  sobrevive intacto.
- **Qué NO se borra**: `households`/`household_members`/`household_invites`/`profiles`
  (estructura y datos de registro — el household queda vacío, no se borra, para no forzar un
  re-onboarding) y `audit_log` (append-only, nunca se purga).

---

## [0.11.3] — 2026-08-04

### Agregado — ancho consistente en desktop, rediseño de listas/formularios y `ZMark` animado

- **El header ya no cambia de ancho según la ruta.** Antes solo `/`, `/transactions` y
  `/accounts` usaban el ancho ancho (1200px) del layout; el resto de la app (`/analytics`,
  `/more` y casi todas las subpáginas) caía a un ancho angosto (560px) por una lista corta de
  rutas "wide" en `contentWidthFor()` — el header, que comparte el mismo `maxWidth` que el
  contenido, quedaba visiblemente más chico ahí. Se retira esa lista: el layout usa siempre
  el ancho ancho, y cada página decide su propio ancho de lectura por dentro cuando le hace
  falta uno más angosto (formularios cortos), en vez de heredarlo del layout. Se borra
  `src/lib/nav/content-width.ts` y su test, que quedaron sin uso.
- **`/analytics`**: las dos secciones ("Ya se puede ver" / "Todavía no") pasan de una columna
  de cards de ancho completo a un grid de 2 columnas en desktop, cada card completamente
  clickeable (antes solo el ancho del texto respondía al toque).
- **`/recurring`**: el calendario de vencimientos (antes solo accesible navegando a
  `/recurring/calendar`) se extrajo a un componente compartido y ahora vive al lado de la
  lista en desktop — el botón "Ver el mes en calendario" desaparece ahí (sigue en mobile) y
  se puede navegar el mes sin perder la lista de la izquierda.
- **`/more/categories`** y **`/more/tags`**: pasan a 2 columnas reales en desktop (categorías
  propias / plantilla; tags / comercios) en vez de una sola lista larga.
- **`/more/settings`** y **`/more`**: se agrupan en 2 columnas por afinidad (regional/moneda
  vs. app/apariencia en Ajustes; Dinero+Personas vs. Sistema en Más) para que entren sin
  scroll de sobra en desktop.
- **`ZMark`, nuevo `variant="flip"`.** Mismo componente y recorrido de siempre (la Z de 3×3
  bloques), pero cada celda "voltea" sobre su eje vertical (`scaleX` a cero y de vuelta,
  cambiando de color en el medio) en vez de solo cambiar de color — un giro lateral tipo
  tablero de aeropuerto, no un parpadeo. Respeta el ajuste de intensidad de movimiento
  (completa/reducida/mínima) igual que el resto del componente. Rellena la columna vacía de
  `/more/profile` y de siete formularios cortos (deudas, metas, recurrente, invitar
  familiar, regla nueva, trade e instrumento nuevos) que antes quedaban centrados con aire
  libre a los dos lados o con una columna sin nada del lado derecho.
- **`/more/profile`**: los campos (nombre, email, fecha de nacimiento, país) vuelven a una
  sola columna a la izquierda — son pocos y entran sin scroll — con el `ZMark` a la derecha.

### Corregido — `/more/about`

- **Se quitaron las filas "Código fuente" y "Licencia"** (y la mención de licencia MIT en el
  texto de créditos) de la pantalla "Acerca de".
- **Cita nueva al pie**, anclada al fondo del área de contenido de la pantalla (no del
  viewport — sigue el flujo normal, nunca se superpone ni queda fija), traducida a los tres
  idiomas.

---

## [0.11.2] — 2026-08-03

### Corregido — navegación de detalle en mobile (PWA), tarjetas desde el home y modo privacidad

- **Tocar un movimiento o una cuenta en mobile no abría el detalle.** `transactions/layout.tsx`
  y `accounts/layout.tsx` distinguían un hard-reload de una navegación interceptada mirando
  solo el `pathname` actual, pero ambos casos cambian la URL de la misma forma — una
  navegación blanda (tocar un ítem con la lista ya montada) tomaba la misma rama que un
  hard-reload y descartaba el slot `detail` (el `Modal` con el detalle real). Ahora se compara
  contra el `pathname` del primer render del layout, que solo coincide en el hard-reload real.
- **El detalle interceptado, cuando sí abría, quedaba sin header ni forma de volver** salvo el
  gesto de swipe — el `AppHeader` único del shell queda tapado debajo del overlay del `Modal`.
  `Modal` ahora se monta con `createPortal` (inmune a cualquier ancestro con `transform`/
  `filter`/`contain` que lo recortara) y trae su propio botón de volver en modo `contained`.
- **Al scrollear en la PWA instalada, se movía toda la pantalla, incluido el tab bar** —
  rebote de documento propio de iOS standalone. Se corta con `overscroll-behavior: none` y
  bloqueando el scroll del documento en las rutas con el shell de `(app)/`.
- **Tocar una tarjeta de crédito desde el home** ya no manda a `/accounts/[id]/card` (una
  pantalla sin las acciones del resto de las cuentas) sino a `/accounts/[id]`, igual que
  `/accounts` y `/debts` — "Pagar tarjeta" y "Resumen del ciclo" siguen accesibles desde ahí.
- **Modo privacidad, rediseñado:** ya no blureaba los glifos reales (`filter: blur(8px)` sobre
  texto se recorta contra cualquier ancestro con `overflow: hidden`, dejando manchones
  cortados) — ahora el monto real sigue en el DOM con `visibility: hidden` (define la caja,
  cero salto de layout al prender/apagar) cubierto por una píldora con blur + degradé del
  mismo ancho/alto exacto. La primera versión de este cambio todavía se veía prolija en
  cifras chicas pero con bordes cortados en la hero de patrimonio neto y el bento de cuentas:
  ahí la píldora vivía adentro de la misma caja con `overflow: hidden` que usa `fit` para
  medirse, así que su propio blur no tenía sangría. Se resuelve envolviendo esa caja en otra
  sin recorte, del mismo tamaño. De paso quedan cubiertos dos montos que el modo privacidad
  no alcanzaba: el delta "vs. semana pasada" del home, "gastado"/"ingresado este período", y
  el monto convertido a la moneda base que se muestra bajo el monto original en cada
  movimiento de la lista.

---

## [0.11.1] — 2026-08-03

### Agregado — header único por página y "Nueva cuenta" como card discontinua

- **Un solo header por pantalla, siempre.** Antes el shell dibujaba su propio `AppHeader`
  únicamente en la raíz de cada tab y cada subpágina traía el suyo por separado; ahora hay
  un único `AppHeader` que vive en `(app)/layout.tsx` y cada página le pasa su título/volver/
  slot extra a través de un contexto nuevo (`usePageHeader`, `page-header-context.tsx`) en vez
  de instanciar el componente ella misma. Elimina la duplicación de punto de sync y hace que
  el ancho del header nunca se desalinee del contenido de la ruta activa.
- **Ícono del tab "Home" pasa de casa a grilla** (`squares-four`) en tab bar, sidebar y menú
  desktop — refleja mejor el resumen tipo dashboard que muestra esa pantalla.
- **"Nueva cuenta" en `/accounts` es ahora una card con trazo discontinuo violeta**, mismo
  ancho que las cards de cuenta vecinas, al final del listado (mobile y desktop) en vez de al
  principio — el trazo se dibuja a mano con SVG porque `border-style: dashed` no permite
  elegir el largo del guion.
- **El panel de detalle de `/accounts` en desktop es un 20% más ancho** (420px → 504px de
  tope), y recargar directo una URL de detalle (`/accounts/<id>`, `/transactions/<id>`) ya no
  rompe el split view: antes el detalle aparecía en la columna equivocada en desktop y
  duplicado (detalle + placeholder) en mobile, porque las rutas interceptoras de Next.js solo
  activan en navegación blanda, nunca en un hard reload — ambos layouts ahora detectan ese
  caso por la URL y arman el split a mano.

### Corregido — precisión del tipo de cambio, saldo insuficiente y detalle de cuenta

- **El tipo de cambio ya no muestra ruido de 12 decimales** ("0,00065563", "1.507,42499...")
  en `/add` ni en `/currencies`: se redondea a 2 decimales cuando el valor es ≥ 1 y a 6 cuando
  es menor, en cada punto donde se muestra o se guarda un valor editado a mano — incluye el
  slider y el texto de `FxEditor`, la lista de `/currencies` y su toggle de inversión.
- **El override manual de `/currencies` ahora guarda exactamente el valor tipeado** ("1525,25"
  quedaba guardado como "1525,249998960923" por la falta del mismo redondeo).
- **El ícono de lápiz del tipo de cambio en `/add` ahora abre el teclado numérico** para
  editarlo a mano — antes no hacía nada porque `FxEditor` se llamaba sin `onOpenKeypad`.
- **Transferencias: no se puede elegir la misma cuenta como origen y destino**, ni al revés.
- **"Saldo insuficiente" en una transferencia bloquea "Guardar"** y muestra el aviso, en vez
  de permitir que una cuenta quede en negativo.
- **Overflow del bloque "Resumen del ciclo"** en el detalle de una tarjeta de crédito: `all:
  "unset"` resetea `box-sizing` a `content-box`, así que `width: 100%` + `padding` lo dejaba
  32 px más ancho que su contenedor — se repone `box-sizing: border-box` en el mismo `style`.

---

## [0.11.0] — 2026-08-03

### Agregado — bento grid de cuentas, fondo de puntos y "pagar tarjeta" ancla al destino

- **Resumen de cuentas del home, en desktop: bento grid de 12 columnas en vez de un carrusel
  de una fila.** El ancho de cada card se deriva del largo real del monto que muestra
  (dataset-relativo: se recalcula contra el mínimo/máximo presentes en pantalla, no un corte
  fijo de caracteres) — la cuenta con el saldo más largo se ve más grande, la más corta más
  chica, sin huecos vacíos y sin que ninguna fila deje de sumar sus 12 columnas exactas.
  "Total convertido" queda fija como ancla visual (2 columnas más ancha que el resto).
  Verificado con un conjunto de escenarios sintéticos (1, 2, 3, 10, 12 y 20 cuentas, montos
  parecidos y muy distintos) para confirmar que el reparto se sostiene ante cualquier cantidad
  de cuentas. En mobile sigue siendo el carrusel horizontal de siempre, ahora con drag real de
  mouse en desktop (antes solo funcionaba con mayús + rueda).
- **En desktop, el home pasa a 2 columnas** (patrimonio/cuentas/tarjetas a la izquierda,
  gastado-ingresado/insight/movimientos a la derecha) a partir de 1280px — no 1024px, para no
  apretar el bento grid contra la sidebar en anchos intermedios.
- **Fondo de puntos enmascarado, opt-in y apagado por defecto** (`Ajustes → Apariencia`):
  retícula sutil que se desvanece hacia los bordes del viewport, con densidad e intensidad
  ajustables en 3 niveles cada una (incluida una intensidad "vívida" adicional). Nunca se ve en
  header, tab bar, sidebar, modales ni sheets — solo en el área de contenido.
- **Degradado de scroll inferior generalizado.** El mismo fade suave que ya tenía `/accounts`
  se aplica ahora también al Sidebar de escritorio (antes cortaba el contenido de forma recta y
  abrupta) y a `/transactions`, con aire real después del último ítem en los tres casos.
- **"Pagar tarjeta" ancla el monto al destino, no al origen.** El monto tipeado en el flujo de
  pago de tarjeta ahora se interpreta siempre en la moneda de la tarjeta (el dato fijo es
  "cuánto hay que cubrir"), incluso mientras la cuenta de origen todavía no está elegida; una
  vista previa de solo lectura muestra cuánto sale realmente de esa cuenta una vez elegida.

### Corregido — scroll horizontal del home, cumpleaños, calendario y headers de subpáginas

- **Scroll horizontal indebido en el home en mobile.** El scroller propio de la página definía
  `overflow-y: auto` sin `overflow-x` explícito — por la coacción de CSS que ya rompió el mismo
  patrón antes en este proyecto, el navegador terminaba habilitando `overflow-x: auto` también,
  dejando toda la pantalla arrastrable de costado en vez de solo el carrusel de cuentas. Se
  corrigió en el home y, preventivamente, en `/accounts`, `/transactions` y `/more`.
  - **Sidebar recortado de forma abrupta al final** (en vez de un fade suave): el
    `padding-bottom` de aire vivía en el contenedor no-scrolleable en lugar de dentro del
    `<nav>` que scrollea — el degradado gastaba la mayor parte de su alto sobre superficie
    sólida y le quedaba muy poco margen sobre contenido real.
- **El banner de cumpleaños nunca coincidía con "hoy" para usuarios en husos horarios
  negativos** (Uruguay, Argentina): `new Date("YYYY-MM-DD")` parsea como medianoche UTC, y en
  UTC-3 eso cae en el día anterior en horario local. Se parsean los componentes de fecha a
  mano, como fecha local.
- **Formato de fecha del calendario de movimientos** mostraba "Septiembre De 2026" (con el
  conector capitalizado por error) — ahora "Septiembre 2026", sin conector.
- **Falta el `AppHeader` propio en los estados de carga y vacío** de las subpáginas de `/more`
  (deudas, grupo familiar, metas, recurrentes): antes solo aparecía con datos cargados, dejando
  esos estados sin forma de volver atrás.
- **AccountCarousel no permitía click-and-drag con mouse en desktop** (solo mayús + rueda) y,
  en una iteración intermedia del bento grid, dejó de navegar al hacer click — ambos corregidos
  vía Pointer Events con umbral de 8px para distinguir click de arrastre.

## [0.10.0] — 2026-08-03

### Agregado — tarjetas de crédito, pago por transferencia y cumpleaños

- **Liquidación real de resumen de tarjeta.** "Pagar tarjeta" ya no enruta genérico a
  `/add`: precarga el módulo de transferencia con la tarjeta como destino y el monto a pagar,
  deja la cuenta de origen sin elegir a propósito, y si el origen termina en otra moneda
  muestra la tasa de cambio ajustable (`FxEditor`, mismo componente y misma dirección de
  lectura que Ajustes/Monedas: "1 USD = X", nunca "1 ARS = 0,00066 USD"). Al confirmar,
  `cardStatementsRepo.markPaid` acumula el pago (soporta parcial) y cascadea a
  `debtsRepo.markInstallmentPaid` sobre las cuotas del período liquidado — antes esas dos
  funciones existían pero nadie las llamaba.
- **Reconciliación del "dólar tarjeta".** Si la tarjeta se paga desde una cuenta de otra
  moneda, la transferencia convierte con la cotización normal (no la marcada del resumen
  bancario) — la diferencia entre el nominal y lo efectivamente aplicado se muestra sola, sin
  que la app calcule ningún impuesto. La pantalla de ciclo de la tarjeta suma un desglose de
  consumos por moneda.
- **Recordatorio de vencimiento.** Nuevo tipo de notificación `card_statement_due` (aviso 3
  días antes de vencer, con el mismo mecanismo de opt-in/de-dup que `budget_alerts` y
  `recurring_reminders`), y `creditLimit` ahora editable al crear/editar una tarjeta.
- **Sección propia para tarjetas en el home**, separada del carrusel de cuentas de liquidez —
  una tarjeta no es plata disponible, es gasto acumulado pendiente de pagar.
- **Cumpleaños.** La fecha de nacimiento (opcional, solo estadística) ahora muestra la edad
  calculada en el perfil, alimenta un desglose por rango etario en el panel de operador, y
  dispara un banner no bloqueante y descartable en el home el día del cumpleaños.

### Corregido — carrusel de cuentas, transferencias, recurrentes, símbolos de moneda

- **El carrusel de cuentas del home quedaba recortado e inutilizable en mobile** — `<main>`
  activaba `overflow-x: auto` implícito (regla de CSS: `overflow-y` sin `overflow-x`
  explícito) que le ganaba el gesto táctil al scroll propio del carrusel. En desktop, sin
  touch ni scrollbar visible, tampoco había forma de moverlo con mouse — ahora la rueda
  vertical hace scroll horizontal cuando el contenido desborda.
- **Transferencias entre monedas distintas no mostraban ni dejaban ajustar el tipo de
  cambio** — se resolvía en silencio contra `fxRepo`. Ahora `AmountStep` muestra `FxEditor`
  siempre que las dos cuentas de una transferencia tengan monedas distintas, con override
  manual persistido en el movimiento.
- **Un origen de transferencia podía quedar elegido sin que el usuario lo tocara** —
  `CaptureFlow` caía a `accounts[0]` por default; ahora ese fallback no aplica a
  transferencias, así que "Guardar" queda deshabilitado hasta elegir las dos cuentas.
- **Recurrentes: la moneda del monto ignoraba la cuenta elegida** y usaba siempre la moneda
  base del household — el propio `currency_code` guardado en la regla también estaba mal, no
  solo la vista. El detalle ahora muestra cuenta + moneda (antes solo el nombre). `/recurring`
  suma filtros por cuenta y moneda, y el detalle de cualquier cuenta (o la pantalla dedicada
  de tarjeta) enlaza a sus recurrentes asociadas.
- **`/recurring` esperaba el historial completo de movimientos** para renderizar incluso las
  reglas ya resueltas — se acotó al mes en curso, más rápido y sin motivo para pedir más.
- **Símbolos de moneda: el peso uruguayo no tenía uno propio**, usaba el "$" genérico
  indistinguible de cualquier otro peso en la misma lista — ahora es "$U". Se sumaron más
  símbolos reales y los siete decimales de 3 cifras de ISO 4217 (BHD, IQD, JOD, KWD, LYD, OMR,
  TND) que faltaban en la tabla. Nueva nota en Acerca de explicando que ISO 4217 define
  códigos, no símbolos.
- **Scroll horizontal no pedido en el panel de detalle de escritorio** (`/accounts` y
  `/transactions`, columna derecha) — mismo origen que el bug del carrusel: `overflow-y: auto`
  sin `overflow-x` explícito. Ahora esa columna tiene `min-width`/`max-width` fijos y
  `overflow-x: hidden`.
- Franja blanca en el borde inferior del sidebar y de `/accounts` en desktop, reemplazada por
  un degradé de desvanecido. Ícono de comercio para payees (antes billetera). "Cerrar sesión"
  al final del sidebar de escritorio.

## [0.9.31] — 2026-08-03

### Corregido — categoría seleccionada visible, etiquetas en home, patrimonio neto y cuentas del home

- **La categoría elegida en `/add` no se distinguía de las demás** — a diferencia de las
  etiquetas (violeta cuando están activas), los chips de categoría nunca marcaban cuál
  estaba seleccionada. Ahora sí.
- **Los últimos movimientos del home tenían el mismo problema que ya se había arreglado en
  `/transactions`**: la segunda línea repetía la categoría en vez de mostrar la etiqueta
  cuando el movimiento tenía una. De paso, tocar un movimiento del home llevaba al listado
  general en vez de al detalle de ESE movimiento — mismo bug, mismo lugar, se corrigió junto.
- **"Patrimonio neto" se desbordaba a dos líneas en Análisis.** El bloque pasa de 50/50 a
  60/40 con "tasa de ahorro" (la cifra de patrimonio es la que más se estira: moneda + miles;
  la otra es casi siempre corta, "12,3%"), y `StatTile` suma una prop `fit` — mismo mecanismo
  que `Amount` (encoge el `font-size` en vez de pasar a una segunda línea), para cuando ni el
  60% alcanza.
- **Las cards de cuenta del home llevaban al listado general de Cuentas**, no al detalle de
  la cuenta tocada — `AccountCarousel.onSelect` recibe el id pero no se estaba usando.

## [0.9.30] — 2026-08-03

### Agregado/Corregido — etiquetas visibles en movimientos, ancho de filtros, scroll en desktop, sync y monto en cero

- **Etiquetas visibles donde faltaban.** En la lista de movimientos, la segunda línea ("Cuenta
  · Categoría") repetía la categoría que el ícono y el título ya muestran — ahora, si el
  movimiento tiene etiquetas, se ven ELLAS ahí en vez de la categoría de nuevo. El detalle de
  un movimiento suma una fila de Etiquetas (antes no aparecían en ningún lado). Y los Filtros
  suman una sección de Etiquetas debajo de Categorías, con el mismo filtrado real.
- **El sheet de "Filtros" ocupaba el 100% del ancho en desktop** — a partir de `lg` pasa a
  90% con un techo de 1500px, como cualquier sheet ancho debería comportarse en un monitor.
- **Las barras de scroll quedaban pegadas al texto en desktop** — en la lista de movimientos,
  la de cuentas, y sobre todo en la tercera columna del split-view (el panel de detalle no
  tenía ningún padding del lado derecho) se agregó separación real.
- **"[object Object]" en Ajustes → Estado de sincronización.** `error instanceof Error` daba
  falso para un `PostgrestError` de Supabase (un objeto plano, no una subclase de `Error`),
  así que caía a `String(error)` — que para un objeto da literalmente eso. Ahora se extrae
  `.message` de cualquier error con esa forma, no solo de instancias reales de `Error`.
- **Elegir la categoría antes de tipear el monto guardaba un movimiento en $0.** `canSave()`
  solo miraba que la expresión no estuviera vacía, nunca que el monto evaluado fuera
  distinto de cero. Ahora lo exige — y el chip de categoría rápida en el monto (que antes
  guardaba directo sin importar el monto) solo guarda directo si YA hay un monto tipeado;
  si no, deja la categoría marcada y espera a que se tipee el monto, ahorrando el paso
  extra solo cuando el orden (monto → categoría) lo permite.

## [0.9.29] — 2026-08-02

### Agregado/Corregido — borrar categorías, animación de sheets, un paso menos y duplicados en ingresos

- **Ajustes → Categorías suma un botón de borrar** (solo en las propias, nunca en las de
  sistema) — antes solo se podía editar nombre/ícono, no sacarla. Archiva, no borra (una
  categoría con movimientos históricos sigue existiendo para ellos); toast con "Deshacer" en
  vez de un diálogo de confirmación, porque hoy no hay otra forma de restaurarla desde la UI.
- **Toda hoja modal ahora entra y sale con una animación real** — antes `Overlay` desmontaba
  en el mismo frame en que se cerraba, sin nada que animar. Ahora "cerrado" es una fase más
  del ciclo de vida: al cerrar, el panel se sigue viendo un instante deslizándose/desvaneciéndose
  hacia afuera antes de salir del DOM de verdad. El cierre por arrastre (la sesión anterior)
  se integra con esto: si el gesto llega al umbral, el panel sigue el mismo recorrido en vez
  de saltar a 0 y recién ahí empezar a irse.
- **"Otras" en categorías pedía un paso de más** — tocar el chip de `AmountStep` mostraba de
  nuevo las 5 más usadas + "Otras" (la propia grilla que `CategoryStep` armaba antes de
  llegar a la grilla completa), redundante con lo que ya se había visto. Ahora entra directo
  a "Elegí una categoría" con el buscador y la grilla completa.
- **"Otras"/"Crear etiqueta" en Detalles** distingue si hay algo más detrás de las 5 más
  usadas: con más de 5 etiquetas en total dice "Otras" y abre la grilla completa; con 5 o
  menos (donde ya se ve todo) dice "Crear etiqueta" y va directo ahí con el buscador enfocado.
- **"Sueldo" y "Otros ingresos" seguían duplicados en la grilla completa** — el fix de la
  sesión anterior dedupeaba el top-5 de más usadas, pero la grilla con TODAS las categorías
  la seguía mostrando dos veces. Nuevo `dedupeCategoriesByIdentity`, aplicado antes de pasarle
  la lista a `CategoryStep` — sobrevive la fila con más uso real.

## [0.9.28] — 2026-08-02

### Agregado — etiquetar movimientos, de punta a punta

- **No había forma de ponerle una etiqueta a un movimiento.** El campo existía en el
  borrador de captura (`CaptureDraft.tagIds`) desde hace tiempo, pero no se leía ni se
  escribía en ningún lado — ni la UI, ni el guardado, ni la sincronización: la tabla
  `transaction_tags` tenía RLS lista desde el schema original pero cero camino de escritura
  desde el cliente.
- Primero en "Detalles" (antes de cuenta): las 5 etiquetas más usadas + "Otras", que
  despliega una grilla con todas y una opción para crear una nueva — misma lógica que
  categorías, pero multi-select (tocar prende/apaga, nunca cierra el sheet).
- Nuevo `transactionTagsRepo` (reemplaza el set completo de una vez, vía outbox) — la única
  tabla con clave compuesta en vez de `id`, así que `sync-worker.ts` suma un caso especial
  para el borrado (`transaction_id`+`tag_id` en vez de `.eq("id", ...)`). `save-transaction.ts`
  y `update-transaction.ts` ahora escriben las etiquetas del borrador al guardar/editar.
- Nuevo `rankTagsByUsage` (mismo patrón que las categorías) y los hooks para rankear y
  precargar etiquetas existentes al editar un movimiento.

## [0.9.27] — 2026-08-02

### Agregado — picker de categorías rediseñado: grilla completa, long-press para subcategorías

- **"Otro" pasa a "Otras" (plural — refiere a otras categorías) y ya no abre un buscador
  primero.** Ahora muestra una grilla con TODAS las categorías del `kind` actual más una
  burbuja para crear una nueva; el buscador sigue disponible arriba, sin autofocus, para
  cuando hay muchas.
- **Tap corto siempre selecciona la categoría general, mantener presionado ~500ms despliega
  las subcategorías** en una vista aparte (con volver) donde se puede confirmar la general o
  elegir una hija — antes tocar un padre con hijas expandía en el lugar y nunca lo
  seleccionaba directo. Las categorías con subcategorías llevan un punto violeta que indica
  que el long-press tiene algo detrás. `CategoryBubble` suma `onLongPress`/`hasChildren`.
- La burbuja "Agregar categoría" enfoca el buscador para escribir el nombre — ahí sí es
  intencional que aparezca el teclado, a diferencia de abrir el sheet.
- La edición de nombre/ícono que vivía en este picker se sacó: ya existe en Ajustes →
  Categorías (agregado la sesión anterior), que ve el household completo en vez de acotarse
  al `kind` de la captura en curso — un solo lugar para editar, no dos.

## [0.9.26] — 2026-08-02

### Agregado/Corregido — deslizar para cerrar en toda hoja modal, y scroll horizontal en Detalles

- **Toda hoja (`Sheet`) se puede cerrar deslizando hacia abajo**, no solo tocando afuera —
  el gesto se capta en una franja de 44px sobre la agarradera/título, no en el contenido, así
  que no compite con el scroll de una lista larga adentro. Se cierra pasado 120px de arrastre
  o con velocidad alta hacia abajo; si no llega, vuelve a su lugar con spring.
- **La hoja de "Detalles" de la captura tenía scroll horizontal en todo el módulo** — el
  panel del sheet no acotaba `overflow-x`, así que un hijo de ancho fijo (el carrousel de
  cuentas) podía abrir scroll lateral en el sheet ENTERO en vez de quedar contenido en su
  propio carrousel. `Overlay` pasa a `overflowX: "hidden"` en la variante `sheet` — el
  carrousel de cuentas y la tira de fechas, que sí necesitan desplazarse lateral, ya declaran
  su propio `overflowX` contenido y siguen funcionando igual.

## [0.9.25] — 2026-08-02

### Corregido/Agregado — idioma y tema en Ajustes, keypad de captura y monedas

- **Idioma y tema vuelven a Ajustes** — Perfil ahora es solo datos de la persona (nombre,
  email, fecha de nacimiento, país); esas dos preferencias de la app viven donde el resto de
  las preferencias.
- El botón "=" del keypad de captura quedaba 8px más alto que "Siguiente" (`--keypad-key-height`
  64px vs `--primary-button-height` 56px, compartiendo fila desde la versión anterior) — `KeypadKey`
  suma una prop `height` para que este uso puntual calce con el botón de al lado.
- **Después de resolver una cuenta con "=", seguir tipeando no hacía nada.** `amountToExpression`
  devolvía el resultado con la fracción completa rellenada ("25,00"), y como `appendToAmount`
  solo concatena texto, el siguiente dígito se perdía dentro de una fracción que
  `parseAmountString` ya trunca al tamaño fijo de la moneda — tipear "0" nunca cambiaba el
  monto mostrado. Ahora los ceros finales se recortan ("25,00" → "25"), así que seguir
  tipeando extiende la parte entera como se espera.
- **"Supermercado" seguía duplicado en las 5 más usadas** — el fix de la sesión anterior
  evitaba duplicados nuevos, pero households con datos de antes de ese fix podían tener dos
  filas vivas con el mismo `i18nKey`. `rankCategoriesByUsage` ahora dedupea también por
  identidad (`i18nKey` o nombre normalizado si no hay), no solo por `id`.
- El widget "usuarios por país" del panel de operador no tenía padding horizontal y mostraba
  el código de país en vez del nombre completo.
- **Monedas y tipos de cambio: se puede elegir la dirección de cada fila de la lista**, no
  solo dentro del editor — un botón chico al lado de cada par la invierte solo para mostrar
  (nunca toca lo guardado, que sigue siendo siempre la dirección canónica).

## [0.9.24] — 2026-08-02

### Agregado/Corregido — "=" comparte fila con Siguiente, resolver FX pendiente y tab bar de cuentas

- **"=" y "Siguiente"/"Guardar" comparten fila en `/add`**, ahorrando el alto de una fila
  entera de keypad. En reposo, "=" ocupa 1 columna y el botón 3; con una cuenta pendiente
  (`12+8` sin resolver), pasan a 2 y 2 con una transición animada, y vuelven al reparto
  original apenas se confirma con "=". `AmountStep` suma una prop `footerButton` para esto —
  el botón lo sigue armando el caller (`CaptureFlow`/`EditTransactionFlow`, con su propio
  `onConfirm`/`onComplete`), `AmountStep` solo le arma el lugar al lado de "=".
- **"Resolver tipos de cambio pendientes" (dentro de Cuentas) tenía el keypad sin conectar**
  — tocar la cifra no abría nada, la única forma de ajustar el rate era el slider ±5%. Es un
  componente distinto de `/currencies` a propósito (resuelve movimientos `pending`
  existentes en lote, algo que fijar un override no hace solo — CLAUDE.md § `needs_fx`), así
  que no se unificó con esa pantalla; se le wireó el mismo patrón de keypad que ya funciona
  bien ahí (`onOpenKeypad`, `operators={false}`, botón `Button` en vez de uno inline).
- **`/accounts` tenía el mismo problema visual de tab bar que `/transactions`** (la banda de
  despeje del FAB quedaba fija y pegada al tab bar en vez de formar parte del scroll,
  porque la pantalla usa su propio scroller interno en vez del de `<main>`) — mismo arreglo:
  el padding pasa a vivir dentro del scroller propio de la pantalla.

## [0.9.23] — 2026-08-02

### Corregido/Agregado — header, keypad "=", foco del picker, plantilla persistida, draft sucio y edición de categorías

- **El logo ocupa el hueco que dejaba el selector de ámbito oculto.** Con un solo miembro en
  el household ese espacio quedaba vacío en el header — ahora muestra el wordmark "PERZE"
  (la "Z" en violeta, `--primary-ink`), ya adaptado a claro/oscuro por token. Nota: esto
  contradice la regla cerrada de `CLAUDE.md` ("el logotipo no aparece dentro de la app") —
  se implementó igual porque el pedido fue explícito y puntual, pero queda señalado por si
  hace falta reabrir esa decisión más adelante.
- **El botón "=" del keypad se veía roto.** La fila que lo contiene (`gridColumn: 1 / -1`)
  estiraba bien el `<div>`, pero `KeypadKey` nunca le pasaba `width: 100%` al propio
  `<button>`, que quedaba angosto y pegado a un costado. Nueva prop `fullWidth` en
  `KeypadKey`.
- **El picker de categorías seguía levantando el teclado.** Dos causas superpuestas:
  `Overlay` enfocaba el primer elemento focuseable del panel al abrir, y ese elemento
  resultaba ser el buscador de texto (aunque ya no tuviera `autoFocus`) — ahora prefiere un
  control que no sea un `<input>` (botón, fila) y, si no hay ninguno, enfoca el panel mismo.
  Además, `Sheet` pasaba un `onClose` con una referencia nueva en cada render
  (`onClose ?? (() => {})`), lo que hacía que el efecto de foco de `Overlay` se
  re-ejecutara en CADA re-render mientras el sheet seguía abierto — desplegar las
  subcategorías de "Salud" disparaba un `setState` que volvía a robar el foco hacia el
  buscador. El `onClose` ahora vive en un `ref`, desacoplado de las dependencias del efecto.
- **La plantilla de categorías ("básica"/"completa") no se acordaba de la elección.** Vivía
  en un `useState` que arrancaba siempre en `"basic"`, sin leer nada guardado. Ahora se
  persiste en `households.settings` (jsonb, ya sincroniza a Supabase) — acompaña a la
  cuenta entre dispositivos, no queda solo en un navegador.
- **El botón "+" a veces arrancaba con un monto viejo en memoria.** El store del draft de
  captura es un singleton en memoria sin `persist`, así que sobrevivía a cualquier cierre
  que no pasara por el guardado exitoso o el botón de cancelar explícito — el backdrop del
  modal, un swipe-back, cambiar de tab. Ahora se reinicia una vez por cada montaje de
  `CaptureFlow`, así que tocar "+" siempre arranca en blanco sin importar cómo terminó la
  sesión anterior.
- **No había forma de editar nombre/ícono de una categoría desde Ajustes → Categorías** — la
  edición que se agregó la sesión pasada solo estaba enganchada al picker de "Otro" de la
  captura. Ahora la misma pantalla de plantillas lista las categorías propias del household
  con el mismo lápiz y la misma hoja de edición.

## [0.9.22] — 2026-08-02

### Agregado — tope de 80% para las hojas modales, y botón "=" con preview en la captura

- **Ninguna hoja modal pasa el 80% del alto útil.** `Overlay` (la primitiva detrás de
  `Sheet`) suma `max-height: 80dvh` a la variante `sheet` — aplica a las ~26 hojas de la app
  sin tocar cada una. Las dos de `/currencies` (donde el problema se notaba de verdad: el
  editor de tipo de cambio con el keypad abierto necesitaba scroll) pasan de un alto fijo en
  píxeles a `height="auto"`: crecen con su contenido y recién ahí, si hace falta, tocan el
  tope
- El teclado de tipo de cambio en `/currencies` ya no dibuja los operadores `+ − × ÷` —
  `rate-keypad.ts` los ignoraba al procesar la tecla, así que eran botones sin efecto. Nueva
  prop `operators` en `Keypad` (default `true`, sin cambios para el resto de los callers)
- **La captura de gasto suma un botón "=" y una vista previa de la cuenta que se está
  armando.** Antes, tipear "12+8" mostraba el resultado parcial en cada tecla — el héroe
  pasaba por 12 apenas se tocaba el "+", sin que se viera la cuenta en construcción. Ahora el
  héroe se congela en el último valor confirmado, aparece "12 + 8" debajo en una línea chica,
  y recién al tocar "=" se resuelve y reemplaza la expresión por el resultado plano. Nueva
  prop `equals` en `Keypad`, y `firstOperand`/`hasKeypadOperator`/`formatKeypadExpressionPreview`
  en `lib/money/keypad.ts`

## [0.9.21] — 2026-08-02

### Corregido/Agregado — categorías: duplicados, subcategorías desplegables y edición

- **"Supermercado" y "Otros ingresos" aparecían duplicados.** `applyCategoryTemplate` (el
  cambio de plantilla en Ajustes) archivaba solo las categorías de sistema sin uso y después
  recreaba la plantilla entera sin condición — cualquier categoría con movimientos ya
  cargados sobrevivía al archivado y le nacía un duplicado al lado. Ahora reconcilia por
  `i18nKey` (identidad estable de una categoría de plantilla): lo que ya existe, usado o
  archivado, no se vuelve a crear; una archivada que reaparece en la plantilla nueva se
  revive en vez de duplicarse
- Abrir "Otro" en el selector de categorías levantaba el teclado solo (`autoFocus`), tapando
  media lista antes de que el usuario llegara a tocar nada
- Las categorías con subcategorías (Salud → Farmacia/Consultas, Transporte → Nafta/etc.) se
  seleccionaban directo al tocarlas — no había forma de ver ni elegir una hija más
  específica. Ahora despliegan sus hijas en el lugar; la primera fila del grupo abierto es
  la categoría general, que sigue siendo seleccionable. Buscando, el árbol se aplana
- **Nuevo: editar nombre e ícono de una categoría propia.** No existía ninguna forma de
  hacerlo — ni siquiera el nombre, pese a que `categoriesRepo.update()` ya lo soportaba
  desde hace rato sin un solo caller real. Un lápiz en el picker de "Otro" (solo en
  categorías creadas por el usuario, nunca en las de sistema) abre una hoja chica con
  nombre + una grilla de 16 íconos curados
- Los chips de categorías frecuentes en la captura de gasto no truncaban — con nombres
  largos ("Supermercado", "Entretenimiento") el set de 5 + "Otros" pasaba a 3 filas en un
  teléfono angosto. `Chip` suma un `maxWidth` opcional con elipsis (el ícono nunca se
  recorta, el nombre completo queda en el `title`)

## [0.9.20] — 2026-08-02

### Corregido — precisión del tipo de cambio manual y selector de ámbito con un solo miembro

- **En `/currencies`, modo invertido, tipear "1500" guardaba "1499,99999925".**
  `manualRate` se guardaba siempre en la dirección canónica y se volvía a invertir cada vez
  que había que mostrarlo — `invertRate()` redondea porque casi ningún recíproco termina, y
  aplicarlo dos veces en el mismo round-trip (al guardar y de nuevo al mostrar) componía el
  error. Ahora el estado vive en la dirección que se está mostrando y la única inversión de
  todo el flujo pasa a `handleSaveOverride`, una sola vez, justo antes de persistir
- `parseRate()` truncaba en silencio cuando el usuario tipeaba más de los 12 decimales que
  entran en `numeric(24,12)` — ahora redondea (half-even) el último dígito, como pide la
  regla de nunca perder precisión sin avisar
- El slider ±5% de `FxEditor` calculaba el ajuste con `Number()` y `.toFixed(12)` — el único
  camino de punto flotante que quedaba sobre un rate. Pasa a aritmética `bigint` completa;
  el único `Number` que sobrevive es la posición del propio `<input type="range">`, que no
  tiene otra forma de recibirla
- El segmentado Personal/Compartido/Todo del header se dibujaba siempre, incluso con un solo
  miembro en el household — no hay nada que discriminar. Ahora se oculta con
  `useHouseholdMembers`, y se resuelve a `false` (no a un estado intermedio) mientras la
  query carga, para que no aparezca y desaparezca al montar

## [0.9.19] — 2026-08-02

### Corregido — la cifra héroe nunca encogía (`fit` no funcionaba), chevron de volver y tab bar

- **El mecanismo `fit` de `Amount` nunca funcionó, en ningún lado.** El `<span>` interno que
  mide el ancho del texto no tenía `display` explícito — quedaba `inline`, y una caja
  `inline` da `scrollWidth: 0` en Blink/WebKit al medirla desde JS. `fitScale()` recibía
  siempre 0 y devolvía la escala anterior (1) sin cambios: los números nunca se encogían,
  se cortaban por los bordes cuando no entraban. El arreglo es una línea (`display:
  inline-block` en el span medido) más una nueva prop `fitFloor` para pisos custom — el
  keypad de captura (`AmountScrubber`, sin cota superior en la cifra que el usuario está
  tecleando) pasa a un piso de 35% en vez del 55% general, para que un monto de 9+ dígitos
  siga entrando completo en un teléfono angosto
- El chevron de "volver" en el detalle de un movimiento no hacía nada visible: usaba
  `router.push("/transactions")` hacia una ruta que ya estaba montada por detrás del slot
  interceptor `@detail`, así que Next no desmontaba nada pero sí apilaba una entrada en el
  historial — de ahí que el gesto de volver necesitara después dos swipes en vez de uno.
  Ahora usa `router.back()`, el mismo patrón que el resto de las pantallas interceptadas
- El tab bar no tenía separación visual del fondo de la página (mismo color) — ahora lleva
  un hairline superior. Y en `/transactions` específicamente se veía más alto que en el
  resto: su scroller virtualizado llena exacto la caja de `<main>` y por eso nunca scrollea
  a través del padding de despeje del FAB, que quedaba como una banda fija pegada al tab
  bar. Ese padding pasa a vivir dentro del propio scroller de la pantalla en vez de en
  `<main>`, igual que en el resto de las pantallas
- La fecha de nacimiento del perfil seguía desbordando el ancho de la página. El arreglo
  anterior (`minWidth: 0` en el `<label>` de `Input`) partía de un diagnóstico equivocado —
  ese contenedor es flex en columna, y `min-width` solo gobierna el eje principal, que ahí
  es el vertical. La causa real es que `input[type="date"]` trae su propio ancho mínimo en
  WebKit/Blink que ignora `width: 100%`; el arreglo va sobre el control mismo, en
  `globals.css`

## [0.9.18] — 2026-08-02

### Corregido — navegación lenta entre tabs en la PWA instalada

- Tocar un tab (Inicio → Movimientos) no daba ningún feedback hasta que la navegación
  commiteaba: la `TabBar`/`Sidebar` usaban `<button onClick>` + `router.push`, sin prefetch,
  sin press state, sin un solo `loading.tsx` en todo el repo. Ahora `TabItem` lleva `href` y
  se renderiza como `<Link prefetch>` (con fallback a `<button>` donde no hay `href`, p. ej.
  `/dev/components`): las cuatro rutas quedan prefetcheadas apenas hidrata la tab bar, el tab
  tocado se pinta activo en el mismo frame (activo optimista, se descarta solo cuando el
  pathname real lo alcanza), y cada ruta de tab tiene su propio `loading.tsx`
- `proxy.ts` hacía `supabase.auth.getUser()` — un round-trip al Auth server — más un `SELECT`
  a `profiles` en CADA navegación, antes de que Next empezara a renderizar. El proyecto ya
  firma con JWT asimétrico (ES256), así que pasa a `getClaims()` (verificación local del JWT,
  sin red) y cachea el resultado de `access_status` en una cookie httpOnly de 15 minutos
  atada al `userId`; revocar un acceso ahora tarda hasta ese TTL en expulsar a alguien ya
  navegando — RLS sigue siendo la barrera real, esto es solo el gate de UX
- El sync loop invalidaba TODO el cache de TanStack Query cada 30 segundos
  (`queryClient.invalidateQueries()` sin key), tirara o no el pull una sola fila nueva —
  incluidas queries con `staleTime: Infinity` como el household actual. Ahora solo invalida
  cuando el pull trajo transacciones nuevas o detectó borrados, y nunca toca lo que
  `pullFromRemote` no puede haber tocado (sesión, inversiones). `staleTime`/`gcTime` del
  `QueryClient` pasan a 5 min / 24h — la fuente de verdad es Dexie local, no un servidor
  remoto, así que volver a un tab ya no muestra el skeleton de vuelta solo por haberse
  quedado quieto
- El service worker no tenía `networkTimeoutSeconds` en las reglas de navegación/RSC: con
  señal pobre, una navegación esperaba a la red sin límite en vez de caer al cache. Ahora cae
  en 3 segundos; el prefetch de rutas usa `StaleWhileRevalidate` (nunca bloquea), y las
  respuestas de Supabase quedan `NetworkOnly` explícito en vez de caer en el bucket genérico
  `cross-origin` que las cacheaba hasta 1 hora
- `design-system/index.ts` reexportaba `charts` (13 componentes SVG) y `systems` desde el
  barril raíz: cualquier pantalla que solo necesitaba `Card`/`Skeleton` arrastraba el grafo
  completo. Ahora se importan directo desde `@/design-system/charts`/`@/design-system/systems`
  donde se usan; `next.config.ts` suma `optimizePackageImports` para `@phosphor-icons/react`,
  `motion` y `date-fns`
- El arranque en frío de la PWA quedaba con un spinner hasta que `getUser()` resolvía por
  red. Ahora resuelve primero con `getSession()` (local, sin red) y confirma con `getUser()`
  en segundo plano, sin bloquear el primer paint

## [0.9.17] — 2026-08-02

### Agregado — historial de tipo de cambio: promedio mensual

- Base para métricas/gráficos de tendencia a lo largo del tiempo (pedido explícitamente para
  después, no para esta sesión) — no un registro diario perfecto, un promedio por mes
  alcanza. Resulta que ya existía un cron diario (`daily-fx-sync`, E20) juntando una foto de
  `fx_rates` todos los días — no hizo falta un snapshot semanal nuevo, el promedio mensual
  se calcula agregando lo que esa tabla ya junta sola
- Tabla nueva `fx_rate_monthly_averages` (Patrón C, igual que `fx_rates`/`price_snapshots`:
  lectura para todo autenticado, escritura solo por el cron) + función
  `compute_fx_monthly_averages()`, programada a diario a las 9:10 UTC, justo después del
  sync existente. Un solo `quote_kind` por par ("oficial"/"default", la misma referencia que
  ya usa el resto de la app) — promediar oficial/blue/mep/ccl juntos mezclaría cotizaciones
  que no son la misma cosa
- Nuevo `fxRateHistoryRepo.monthlyAverages(base, quote)` del lado cliente, listo para
  cuando se construya la pantalla que lo consuma — ninguna pantalla lo usa todavía

## [0.9.16] — 2026-08-02

### Corregido — filtrar por "gasto" en movimientos ponía "ingresos" en 0

- El resumen "Ingresos/Gastos/Balance" se calculaba de la misma lista ya filtrada por
  tipo/cuenta/categoría/pendientes que alimenta el listado — filtrar por "gasto" vaciaba
  la lista de ingresos a cero, y el resumen mostraba eso literal. El resumen ahora es del
  PERÍODO (solo respeta el rango de fecha, mismo concepto que "gastado este período" del
  home); el resto de los filtros narrowean qué se ve en la lista, nunca el resumen

## [0.9.15] — 2026-08-02

### Agregado — color de identidad por cuenta

- `accounts.color` ya existía en el schema (columna sin usar desde siempre) — sin migración.
  El formulario de cuenta suma un picker de 12 colores (grilla que se reacomoda sola según
  el ancho de pantalla); default sin elegir sigue con el `--surface-2` neutro de siempre. Los
  primeros 5 son los mismos slots de datos ya validados por contraste/daltonismo
  (`--data-1..5`); los 7 restantes son una extensión de una sola pasada, sin la misma
  validación formal — señalado en el propio código para una auditoría de color futura
- El color pinta el fondo del ícono en todos los lugares que YA dibujaban uno: lista de
  cuentas (mobile y desktop) y el selector de cuenta de la captura. El carrusel del home y
  el header de detalle de cuenta no tienen ícono hoy — agregarles uno queda fuera de este
  cambio, es una pieza de diseño aparte
- `ListRow` suma `iconBackground` (opcional, default sin cambios) — con un fondo propio el
  glifo pasa a blanco para contraste, mismo criterio que ya usaba `InstitutionTile`

## [0.9.14] — 2026-08-02

### Corregido — el detalle de cuenta ocupaba el 100% del ancho sin control en mobile

- Mismo caso que el detalle de movimiento, pero del lado del padding/ancho máximo en vez del
  fondo: el detalle de cuenta no usa `ScreenShell` (asume el centrado y el padding lateral
  que le da `(app)/layout.tsx` normalmente), así que interceptado en `Modal` quedaba pegado
  borde a borde. Nueva prop `contained` en `Modal` — replica el padding y el
  `--content-max-width` centrado que la pantalla pierde al salir del shell. Se activa en los
  dos detalles que lo necesitan (cuenta, movimiento); `/add` y `/accounts/new` quedan igual
  que antes porque ya se centran solos vía `ScreenShell`

## [0.9.13] — 2026-08-02

### Agregado — separador decimal y formato de fecha configurables en Ajustes

- Dos preferencias nuevas, con ejemplos en vivo al elegir: separador decimal (coma/punto/según
  el idioma) y formato de fecha numérica (DD/MM/AAAA, MM/DD/AAAA, AAAA-MM-DD, según el
  idioma). Puramente de visualización — nunca tocan cómo se guarda un monto o una fecha
- El separador decimal se resuelve centralizado en `decimalSeparatorForLocale`, así que
  todo lo que ya pasaba por ahí (`Amount`, `Keypad`, `FxEditor`, `RateRow`, `/currencies`) lo
  respeta sin tocar esos ~20 call sites uno por uno
- El formato de fecha numérica es nuevo (`formatNumericDate`) — la mayoría de las fechas de
  la app son "narrativas" a propósito (nombre de mes/día, no números) y esa elección de
  diseño no cambia; se aplicó a las dos pantallas que sí mostraban una fecha puramente
  numérica (actividad de familia, panel de admin)

### Cambiado — "Habilitar más funciones" pasa a vivir dentro de Ajustes

- Antes era una entrada suelta al final de "Más". Ahora es una fila más de Ajustes, junto al
  resto de las preferencias del household

### Corregido — desborde horizontal en el home y en el input de fecha del perfil

- Las cards de "gastado"/"ingresado este período" ya tenían el clamp de tamaño de texto,
  pero el `<button>` que las envuelve es un ítem flex sin `minWidth: 0` — por default no
  encoge por debajo del ancho intrínseco de su contenido, así que la fila entera (y la
  página) se forzaba más ancha que la pantalla aunque el texto de adentro ya se hubiera
  achicado. Mismo bug en el input de fecha de nacimiento del perfil (`type="date"` puede
  tener un ancho intrínseco grande): se agrega `minWidth: 0` al `<label>` raíz de `Input`,
  así queda blindado en cualquier pantalla que lo use dentro de un contenedor flex, no solo
  en el perfil

### Corregido — cargar un tipo de cambio a mano completaba/redondeaba el valor tipeado

- El campo de texto para una tasa sin cotización sugerida pasaba lo tipeado por `Number()` +
  `.toFixed(12)` antes de guardarlo — la regla que el proyecto prohíbe para plata y tasas.
  Nuevo `parseTypedRate` parsea el string tal cual, sin pasar por punto flotante: "1500.00"
  queda exactamente 1500, "0.0023478" queda exactamente eso, nunca se completa ni redondea

## [0.9.12] — 2026-08-02

### Corregido — el tipo de cambio se cortaba a 2 decimales, incluso cuando eso perdía precisión

- Con el toggle de dirección invertible (v0.9.11), una tasa como "1 ARS = 0,00064 USD" se
  mostraba y editaba como "0,00" — el corte fijo a 2 decimales servía para tasas grandes
  pero rompía cualquier tasa chica. Nuevo `formatRateTrimmed` (reemplaza `formatRateShort`,
  eliminado): muestra la precisión completa pero saca los ceros finales que no aportan nada
  ("1560,000000000000" → "1560"; "0,025000000000" → "0,025"; una tasa chica como
  "0,000641025641" se sigue leyendo entera). Aplica al número héroe de `FxEditor`, al
  prefill del teclado numérico, a `RateRow` (lista de `/currencies`) y al "tipo de cambio
  usado" del detalle de movimiento — de paso este último deja de ignorar el separador
  decimal del locale

## [0.9.11] — 2026-08-02

### Agregado — `/currencies`: código libre, catálogo real de Frankfurter y dirección invertible

- **Catálogo de "agregar moneda" ampliado**: antes solo se podía elegir entre las 7 monedas
  del picker de cuentas. Ahora suma las 30 que realmente cubre el proveedor `frankfurter`
  (antes su `SUPPORTED` estaba recortado a 14 de esas 30 sin motivo — dolarapi sí tiene un
  recorte deliberado a Argentina, este no lo era). Al elegir una, se intenta resolver un rate
  sugerido al toque (en vez de arrancar siempre en 1:1) si el proveedor cubre el par
- **Código de moneda libre**: además del catálogo, un campo de texto acepta cualquier código
  (2-10 letras/números, mismo patrón que ya valida `/api/fx`) para lo que ningún catálogo
  lista — cripto, USDT, etc. — igual que ya funcionaba el override manual sin esto
- **Dirección de tasa invertible**: un segmentado deja elegir si tipear "1 USD = ? ARS" o
  "1 ARS = ? USD", lo que sea más cómodo — se invierte antes de guardar, el par almacenado
  nunca cambia de sentido
- Migración `20260802040000_seed_frankfurter_currencies.sql`: sube el catálogo global
  `currencies` (Patrón C) a la cobertura real de Frankfurter — sin esto, `/api/fx` rechazaba
  con `MONEDA_DESCONOCIDA` cualquier código fuera de los 7 sembrados originalmente, sin
  importar que el proveedor sí tuviera el par

## [0.9.10] — 2026-08-02

### Cambiado — reorganización de "Más": Perfil agrupa identidad, Sync se fusiona, Datos y backup se fusiona

- **Tema claro/oscuro/sistema** tenía toda la infraestructura (`THEME_STORAGE_KEY`, script
  anti-flash) pero cero control de usuario — el tema era 100% del sistema operativo. Nuevo
  selector en Perfil (`lib/theme/apply-theme.ts` + `use-theme-preference.ts`), aplicación
  inmediata sin remount
- **Perfil** (K2) ahora agrupa lo que antes vivía suelto en el índice de Más — decisión de
  producto explícita: nombre (editable), email (solo lectura, es el dato de identificación de
  `auth.users`, cambiarlo requiere confirmación y queda fuera de alcance), país (editable,
  aplica al toque), **fecha de nacimiento** (nueva, opcional, solo para estadística agregada —
  columna `profiles.birth_date`, migración `20260802030000_profile_birth_date.sql`), idioma y
  tema (movidos desde el índice de Más)
- **Sync** — "Conflictos" y "Estado de sincronización" eran dos pantallas separadas sin
  cruzarse; ahora una sola (`/more/sync`) con dos secciones apiladas: conflictos pendientes
  arriba solo si los hay, diagnóstico del outbox siempre abajo. `/more/conflicts` se elimina
- **Datos y backup** — "Exportar backup" e "Importar CSV" eran dos filas sueltas; ahora un
  hub (`/more/data`) con dos accesos a las mismas pantallas (`/more/export`, `/more/import`),
  sin tocarlas
- **Instalar app** — Ajustes (K3) tenía una promesa sin cumplir ("Podés instalarla más tarde
  desde Ajustes", copy del onboarding) y ningún botón real. Nuevo: detecta plataforma
  (iOS/Android/macOS/Windows) y usa el prompt nativo del navegador cuando está disponible, o
  instrucciones específicas por plataforma cuando no. El listener de `beforeinstallprompt` se
  centralizó (`pwa-store.ts` + `PwaInstallListener`, montado una vez en `Providers`) — antes
  vivía duplicado en el flujo de onboarding (A10), ahora ambos puntos de entrada comparten el
  mismo evento capturado
- **Nota:** verificado con `pnpm build`/`lint`/`test` limpios y probado en el navegador con
  datos demo (índice de Más, Ajustes, Sync, Datos y backup). Perfil no se pudo probar
  interactivamente ahí porque el modo demo no tiene sesión real de Supabase — comportamiento
  preexistente de `useCurrentUserId()`, no algo que cambió acá; con una cuenta logueada de
  verdad debería andar normal

## [0.9.9] — 2026-08-02

### Agregado — "gastado"/"ingresado este período" también respetan el toggle de moneda del home

- El toggle base⇄USD del patrimonio neto ahora también convierte los dos `StatTile` de
  "gastado"/"ingresado este período" — antes solo se aplicaba a la cifra héroe. Mismo criterio
  de `needs_fx`: si no hay cotización hoy, cada tile cae a la moneda base sin inventar un valor

## [0.9.8] — 2026-08-02

### Agregado — clamp de tamaño en "gastado"/"ingresado este período" del home + clickeables

- Mismo mecanismo del patrimonio (`ResizeObserver` + `fitScale`, piso de legibilidad al 55%),
  ahora también en los dos `StatTile` del home. No pasan por `<Amount>` (usan
  `formatAmountCompact`, que abrevia — "$ 1,2 M" — algo que `Amount` no sabe hacer), así que
  se extrae el clamp a un componente local (`FitStatValue`) en vez de forzarlo dentro de
  `Amount`
- Las dos cards ahora navegan a `/transactions` filtrado por tipo (gasto/ingreso) y por el
  inicio del período del household — mismo `periodStartDay` que ya usaba el cálculo de
  "este período", no el mes calendario. `transactions/page.tsx` suma soporte para
  `?kind=&from=&to=` como deep link, mismo patrón que ya tenía para `?category=`/`?payee=`
  del buscador

## [0.9.7] — 2026-08-02

### Corregido — el detalle de movimiento se veía encimado con la lista en mobile

- `Modal` (`position: fixed; inset: 0`) no tenía color de fondo — funcionaba bien para
  `/add` y `/accounts/new` porque esas pantallas pintan el suyo propio vía `ScreenShell`,
  pero el detalle de movimiento no usa `ScreenShell` (asume el fondo de `(app)/layout.tsx`,
  de donde normalmente vive). En mobile, `transactions/layout.tsx` apila lista y detalle en
  el mismo DOM (`<>{children}{detail}</>`) — sin un fondo sólido en el medio, el texto de
  la lista de atrás se transparentaba a través del modal. Se agrega `background: var(--page)`
  al `Modal` compartido (y `overflowY: auto` para contenido más alto que el viewport, que
  antes no tenía scroll propio) — beneficia a las tres rutas que lo usan, no solo a esta

## [0.9.6] — 2026-08-02

### Corregido — el monto se salía de la pantalla en `/add` con números grandes

- `AmountScrubber` (la cifra arrastrable de C1, `hero-xl` 64px) quedó afuera cuando se agregó
  la prop `fit` a `Amount`: su contenedor era `inline-flex`, que se ajusta al contenido y
  nunca puede medir cuánto espacio hay disponible — nada contra qué encoger. Pasa a `flex` +
  `width: 100%` y usa `fit` con `style={{ width: "90%" }}`: el 10% restante es el padding
  fijo a los costados que pide `fit`, con el mismo piso de legibilidad (55% del tamaño
  nominal) que ya usan el patrimonio del home y de `/accounts`

## [0.9.5] — 2026-08-02

### Corregido — PWA instalada rota en iPhone con isla dinámica (safe areas)

- La tab bar inferior desbordaba sus íconos y solapaba el FAB en cualquier equipo con
  `safe-area-inset-bottom` (iPhone con isla dinámica/notch, PWA instalada): `TabBar.tsx`
  fijaba `height: 64px` y además `paddingBottom: env(safe-area-inset-bottom)` sobre
  `box-sizing: border-box`, así que el inset (34px en iPhone 16 Pro) se restaba del alto en
  vez de sumarse — la caja de contenido real quedaba en ~30px para un ícono de 22px + label.
  `docs/02-design-system.md` § 4 ya documentaba "Tab bar 64px + safe area"; el código
  implementaba lo contrario. Nuevo token `--tabbar-total-height` (`--tabbar-height` + safe
  area) resuelve la caja a 64px reales en cualquier equipo; `--tabbar-height` no cambia de
  valor porque `globals-tokens.test.ts` lo assertea contra el doc
- El alto de pantalla tampoco se ajustaba al área utilizable: `viewport-fit: cover` +
  `statusBarStyle: "black-translucent"` extienden el layout bajo la isla dinámica, pero
  `env(safe-area-inset-top)` no se usaba en ningún lugar del repo — el header y ~59px de
  contenido quedaban tapados. `.app-shell` ahora absorbe el inset superior una sola vez;
  las pantallas full-screen fuera del shell de `(app)` (`ScreenShell`, `LockScreen`,
  `/offline`, el loader de `onboarding-gate`) suman el mismo inset a su padding superior
- El `<main>` del shell de `(app)` restaba `var(--tabbar-height) + 24px` de su alto de
  scroll aunque la tab bar es un hermano flex, no un overlay — quedaban ~88px de scroll
  muertos abajo de cada pantalla; ahora solo deja aire para el voladizo del FAB
- Splash screens de iOS (`apple-touch-startup-image`): faltaban las entradas de iPhone 16
  Pro y 16 Pro Max en la tabla de dispositivos, así que esos equipos no matcheaban ninguna
  media query y el arranque de la PWA mostraba una pantalla lisa en vez del splash — se
  agregaron y se regeneraron los 4 PNG (`scripts/generate-splash-screens.mjs`)
- **Nota:** todo esto se verificó con `pnpm lint`/`pnpm test`/`pnpm build` limpios y con
  `env()` inspeccionado a mano contra los insets documentados de iPhone 16 Pro (59px top,
  34px bottom) — la validación real en el dispositivo, con la PWA reinstalada para
  descartar HTML/CSS cacheado por el service worker, queda pendiente

## [0.9.4] — 2026-08-02

### Agregado — captura por voz determina tipo y categoría, no solo el monto

- "Gasté 2500 en transporte" solo cargaba el monto — el parser (`parse-voice.ts`) nunca
  intentó determinar el tipo de movimiento ni matchear una categoría; "transporte" quedaba
  como texto libre en el campo de comercio, sin comparar contra nada. Ahora detecta el tipo
  por el verbo (gasté/pagué/compré → gasto; cobré/recibí/ingresé → ingreso; transferí →
  transferencia) y matchea el texto capturado contra el nombre de las categorías del
  household (sin acentos/mayúsculas, en cualquiera de los dos sentidos)
- El resumen de la hoja de voz ahora muestra tipo y categoría interpretados, además de monto
  y comercio, antes de aplicar — la confirmación real sigue siendo el paso normal de captura
  (toggle de tipo + chip de categoría + el botón "Guardar" de siempre), así que un acierto
  parcial nunca bloquea ni fuerza un dato mal interpretado

### Corregido — un error de voz quedaba completamente silencioso

- `onerror` descartaba el evento entero y solo apagaba el estado de "escuchando" — sin
  distinguir "navegador sin soporte" de "soportado pero falló" (permiso de micrófono
  denegado, sin micrófono, sin red, no se entendió nada). El código de error real ahora se
  mapea a un mensaje específico y se muestra en la hoja; también se agrega un `try/catch`
  alrededor de `recognition.start()` para que un fallo síncrono no deje el botón colgado.
  **Nota:** esto da diagnóstico donde antes no había nada, pero no puedo confirmar sin
  probar en el dispositivo real si el permiso de micrófono es justo lo que está fallando en
  la PWA instalada — `docs/plan-de-trabajo.md` (CONS-C09) ya marcaba el soporte de Web
  Speech API fuera de una pestaña de escritorio como sin verificar

## [0.9.3] — 2026-08-02

### Corregido — la sesión por contraseña no sobrevivía a cerrar la PWA instalada

- Login por email+contraseña era el único camino de auth de la app que nunca pasaba por el
  servidor: `signInWithPassword` corría en el cliente y la cookie de sesión se escribía por
  `document.cookie`. OAuth, magic link y OTP ya canjean su sesión en `/auth/callback` (Route
  Handler, `Set-Cookie` real) — password quedaba afuera de ese camino. Una cookie escrita
  solo por script queda sujeta al recorte de vida real que aplican Safari/WebKit (y las PWA
  standalone que corren sobre ese motor) sin importar el `Max-Age` pedido, que es
  exactamente el síntoma reportado: funciona después de loguearse, pero al cerrar y reabrir
  la PWA instalada vuelve a pedir contraseña en vez de restaurar la sesión
- Nueva Server Action `signInWithPasswordAction` (`src/features/auth/sign-in-with-password.action.ts`):
  mismo `signInWithPassword`, corriendo del lado del servidor con el cliente de
  `next/headers` `cookies()`, así la sesión sale como `Set-Cookie` real. `/login` la usa en
  vez de la versión de cliente
- El bloqueo por PIN (opcional) no se toca — sigue gateando con sesión viva, independiente
  de esto

## [0.9.2] — 2026-08-02

### Agregado — cambiar la moneda base desde Ajustes

- "Moneda base" en Ajustes llevaba a `/currencies`, una pantalla que solo edita tipos de
  cambio contra la base — no existía ningún control para cambiar la base en sí. Ahora abre
  un picker propio. Solo se ofrece si el household **todavía no cargó ningún movimiento**:
  `fx_rate`/`amount_base` se congelan para siempre en cada transacción, así que cambiar la
  base con movimientos ya cargados dejaría el histórico mezclado en dos monedas sin aviso.
  Con movimientos, la fila queda deshabilitada con una nota explicando por qué. La fila
  separada "Tipos de cambio" (multi-moneda) sigue yendo a `/currencies` sin cambios

### Corregido — dos opciones para lo mismo en el login del onboarding

- A2 tenía "Prefiero usar mi contraseña" (togglea un campo de contraseña en la misma
  pantalla) y "Ya tengo cuenta" (navega a `/login`) — dos caminos al mismo destino
  (`signInWithPassword`). Se elimina el primero: el mock de A2 es explícitamente sin
  contraseña ("no hay contraseñas, ni acá ni nunca"), y `/login` ya cubre ese caso con más
  contexto (incluida la recuperación de contraseña, que el toggle inline no ofrecía)

## [0.9.1] — 2026-08-02

### Agregado — E6 completa: agregar moneda, teclado numérico y "Actualizar" real

- **"Agregar una moneda"**: hasta ahora `/currencies` solo listaba las monedas que ya
  respaldaban una cuenta — no había forma de trackear un par sin tener una cuenta en esa
  moneda. Ahora una fila de acción abre el catálogo completo (`CURRENCIES`) y, al guardar un
  override manual para un par nuevo, ese par persiste y reaparece solo (nuevo
  `fxRepo.listOverrideCurrencies`)
- **Teclado numérico en el editor de tipo de cambio**: `FxEditor` ya tenía el número héroe y
  el slider de ajuste fino ±5%, pero tocarlo no abría nada (`onOpenKeypad` sin conectar en
  ningún lugar de la app). Se agrega el ícono de lápiz junto al número y se conecta un
  teclado numérico real (dígitos + separador decimal + backspace, sin operadores — un tipo
  de cambio no es una cuenta) que después vuelve al slider para el ajuste fino
- **"Actualizar" ahora fuerza la red de verdad**: antes `invalidateQueries` solo
  recalculaba desde el mismo cache local — `fxRepo.resolve` solo pegaba a `/api/fx` cuando
  el estado era `pending` o `inherited` de hoy. Nuevo parámetro `forceRefresh` que salta esa
  condición (el override manual sigue ganando siempre, esto nunca lo pisa), con spinner y
  toast de resultado

### Corregido — "tipo de cambio usado" mostraba 12 decimales

- El detalle de un movimiento mostraba `1 USD = 1560.000000000000 ARS` — `formatRate` es el
  formateador interno (12 decimales, `numeric(24,12)`), nunca pensado para mostrarse al
  usuario, y su propio comentario ya lo decía. Nuevo `formatRateShort` (trunca a 2
  decimales, mismo criterio que ya usaba `RateRow`) reemplaza el uso directo en el detalle
  de transacción y en `RateRow`

### Corregido — la fila de cuenta en el detalle de movimiento no mostraba la moneda

- Mostraba solo el nombre ("Itaú"); ahora suma el código de moneda ("Itaú · USD"), relevante
  para households con cuentas en más de una moneda

### Agregado — toggle para ver el patrimonio neto del home en USD

- Nuevo segmentado (superficie neutra, no compite con el violeta del scope switcher) junto
  al ícono de privacidad: alterna la cifra grande de "Patrimonio neto" entre la moneda base
  y USD. Preferencia persistida por dispositivo (Zustand + `persist`, mismo patrón que el
  modo privacidad). Solo la cifra grande — el delta semanal y el sparkline se quedan en
  moneda base, porque convertirlos pediría cotización histórica día a día. Si no hay
  cotización base→USD hoy, cae a la moneda base y avisa — nunca inventa un valor

## [0.9.0] — 2026-08-02

### Agregado — sincronización incremental multi-dispositivo (AC-14)

- Diseño cerrado en `docs/plan-sync-incremental.md` desde v0.8.3, implementado en las tres
  fases previstas. Hasta ahora la app solo bajaba datos del servidor una vez, al entrar en un
  dispositivo sin datos (`hydrate.ts`): después de eso, un segundo dispositivo nunca volvía a
  mirar el servidor y un cambio hecho en el teléfono no aparecía en la tablet sin restaurar
  manual. Cubre el multi-dispositivo *simultáneo* que la hidratación no resolvía
- **F1 — el pull incremental (`pull.ts`).** `transactions` (la única tabla sin cota de tamaño)
  se trae por cursor, paginado por keyset sobre `(updated_at, id)` — no por offset, que puede
  saltear una fila que entra al conjunto mientras se pagina — con un watermark en `meta` que
  guarda 5 segundos de solape contra el skew de reloj entre dispositivos. El resto de las
  tablas (households, members, accounts, categories, tags, payees, budgets, goals,
  recurring_rules, rules) se refrescan completas en cada ciclo y podan localmente lo que ya no
  vino del servidor — con la excepción de cualquier fila que tenga una entrada en el outbox
  local, que nunca se pisa ni se poda: está en camino al servidor o esperando resolución
  explícita de un conflicto. `accounts.currentBalance` tiene además su propia excepción:
  mientras el outbox tenga una transaction pendiente, el saldo remoto puede estar calculado
  sin ella todavía, así que no se pisa el valor local hasta que esa cola se vacíe. Nueva
  migración: índice `transactions_household_updated_idx (household_id, updated_at, id)`
- **F2 — cableado al ciclo de sync.** `use-sync-loop.ts` corre el pull siempre que hay un
  household activo, sin importar si el outbox local tiene algo pendiente (a diferencia del
  push): un dispositivo que solo lee tiene el outbox vacío por definición, y antes el pull
  hubiera quedado sin correr nunca ahí. Push primero, pull después, mismo tick de 30s
- **F3 — Realtime como atajo de latencia (opcional).** Suscripción `postgres_changes` sobre
  `transactions` filtrada por household, con el pull de 30s como red de seguridad para
  reconexiones y eventos perdidos — nunca aplica el payload del evento directo, solo dispara
  el mismo `pullFromRemote`. Nueva migración: `REPLICA IDENTITY FULL` + alta en la publication
  de `transactions`; sin policy de RLS nueva, `tx_select` ya filtra los eventos por household,
  visibilidad y `can_see` de la cuenta

## [0.8.5] — 2026-08-02

### Corregido — `/more/categories` no scrolleaba (A8)

- Mismo bug de `min-height: auto` en un hijo flex de columna que ya se había corregido en
  `/accounts` y `/transactions`: el contenedor de las tres opciones no tenía `minHeight: 0`
  ni `overflowY: auto`, así que si el contenido no entraba en la pantalla quedaba
  inalcanzable. Ahora el contenido scrollea en su propio contenedor y el botón "Guardar"
  queda fijo abajo, fuera del área de scroll

### Agregado — vista previa de categorías y subcategorías por plantilla (A8)

- Las tres opciones ("Básica", "Completa", "Empezar de cero") solo mostraban un conteo
  ("21 categorías") sin decir cuáles son. La opción seleccionada ahora despliega los
  nombres reales: las categorías con subcategorías (Supermercado, Transporte, Salud en
  "Completa") en su propia línea con las hijas debajo, el resto agrupado en una línea final

## [0.8.4] — 2026-08-02

### Corregido — "Nueva cuenta" no abría nada (E3)

- Desde `/accounts`, tocar "Nueva cuenta" cambiaba la URL a `/accounts/new` pero la pantalla
  no cambiaba: el interceptor de detalle `accounts/@detail/(.)[id]` se quedaba con la
  navegación blanda y trataba `"new"` como si fuera un id de cuenta. Se agregó la
  interceptora `@modal/(.)accounts/new` (mismo patrón que `/add`) y una guarda en
  `@detail/new` para que el interceptor de `[id]` deje de reclamarlo — el formulario (E3.1/E3.2,
  ya programado) ahora abre como modal sobre la lista, con back nativo
- `/accounts/new` por navegación dura (deep link) ya no queda en blanco mientras resuelve
  sesión, ni para siempre si no hay sesión: muestra skeleton mientras carga y redirige a
  `/login` cuando no hay usuario

### Corregido — la cifra de "Patrimonio neto" se salía de la pantalla

- Con un monto de varios millones, la cifra héroe del home (`hero-xl`, 64px, mono) medía más
  que el ancho del teléfono y se recortaba por los dos lados. El home usaba `hero-xl` +
  `tabular` en contra de lo que ya mandaba la spec (`CON-28`: un patrimonio es cifra
  "protagonista pero ya resuelta" → `hero` 40 sans, no la cifra en construcción del keypad)
- `Amount` suma una prop `fit`: mide el contenedor con `ResizeObserver` y encoge
  `font-size`/`line-height` (nunca `transform`, para no perder nitidez) hasta un piso del 55%
  cuando el número no entra. Aplicada al patrimonio del home y de `/accounts`, y al resto de
  las cifras héroe de detalle (cuenta, deuda, meta, recurrente, transacción, split)

## [0.8.3] — 2026-08-02

Cierre de los pendientes accionables de la auditoría de acceso (`docs/auditoria-acceso.md`):
AC-5, AC-6 y AC-16 corregidos; AC-14 queda con diseño cerrado en
`docs/plan-sync-incremental.md` para una sesión dedicada. AC-12 (preferencias de UI
sincronizadas) sigue diferido a propósito.

### Corregido — la base legacy ya no se muestra a otra cuenta (AC-5)

- La salvaguarda de migración de `DbOwnerSync` mantenía la base anónima `perze` activa con
  CUALQUIER household no-demo: una segunda cuenta en el mismo navegador (cambio de sesión sin
  `signOut`) veía los datos de la primera. Ahora solo aplica si TODOS los households legacy son
  de la sesión actual (`createdBy === userId`); si no, la sesión abre su propia base y lo
  legacy queda intacto en `perze` para su dueño — no se muestra ni se borra

### Corregido — redirect muerto del shell y A1 (welcome) huérfana (AC-6)

- El redirect de `(app)/layout.tsx` sobre `household === null` era código muerto desde AC-18
  (el gate retiene el render hasta resolver sesión y base) — y escondía un bug: la decisión
  welcome-vs-A2 vivía ahí, así que **ningún camino llevaba al splash de bienvenida**. Se
  eliminó el efecto y la decisión ahora la toma `/onboarding` al montar sin sesión
  (`hasSeenWelcome()`), el único lugar al que proxy y gate realmente mandan

### Corregido — recuperación automática del SW con caché vieja (AC-16)

- Un deploy nuevo con PWA instalada podía dejar pestañas clavadas (o en loop de recarga): el
  precache viejo servía HTML que referencia chunks que ya no existen. `ServiceWorkerRegister`
  ahora detecta el fallo de carga de chunks, purga CacheStorage, fuerza la actualización del
  service worker y recarga UNA vez por ventana de 5 minutos — el guard en sessionStorage evita
  recrear el loop que corrige

### Documentado — plan de sincronización incremental (AC-14)

- `docs/plan-sync-incremental.md`: pull incremental por `updated_at` solo para `transactions`,
  refresh completo de las tablas chicas, watermark con solape en `meta`, merge que nunca pisa
  filas con entradas pendientes en el outbox, realtime como fase opcional. Listo para
  implementarse en una sesión dedicada

## [0.8.2] — 2026-08-02

### Corregido — flash de `/onboarding` en cada reload con sesión viva (AC-18)

- **Causa raíz**: en un reload, `useCurrentHousehold` resolvía contra la base Dexie **anónima**
  antes de que `DbOwnerSync` cambiara a `perze-<uid>` — el `null` falso se leía como "sin
  household" y la app mostraba la pantalla de alta un instante antes de volver
- `DbOwnerSync` publica ahora `settled` (`stores/db-owner-store.ts`) recién cuando la base
  activa es la correcta **y** el refetch de la invalidación terminó (se espera
  `invalidateQueries()` — si no, el gate leería el `null` viejo por otra puerta)
- Mientras se valida sesión/base, `OnboardingGate` muestra una pantalla de carga con el `ZMark`
  animado en las rutas no exentas — nunca el flash del onboarding ni un blanco sin explicación

## [0.8.1] — 2026-08-02

Probando v0.8.0 en producción, la restauración devolvió "nada que restaurar" — y la base remota
resultó estar **completamente vacía** pese a varios onboardings completados. La hidratación
funcionaba; lo que nunca funcionó, desde ningún navegador, fue la **subida**. Diagnóstico
verificado sentencia por sentencia contra el proyecto remoto (adenda de
`docs/auditoria-acceso.md`).

### Corregido — nada sincronizó jamás: el upsert moría con RLS en el primer insert (AC-17)

- **Causa raíz**: `syncOne` usaba `upsert` para todo. `upsert` genera
  `INSERT ... ON CONFLICT`, y bajo RLS esa forma exige poder ver/actualizar la fila en
  conflicto — para un household recién creado la membresía todavía no existe
  (`current_households()` vacío hasta que sincronice el member), así que el primer insert moría
  con 42501, pasaba a dead-letter tras 8 reintentos, y arrastraba a toda la cola: member,
  cuentas, categorías y movimientos dependen de ese household. Verificado: `INSERT` plano pasa;
  `ON CONFLICT DO NOTHING` y `DO UPDATE` fallan sin membresía; `DO UPDATE` pasa con membresía
- op `insert` ahora usa `INSERT` plano, con `23505` (duplicate key) tratado como "ya
  sincronizada por un intento anterior interrumpido" — la idempotencia que el upsert daba, sin
  su problema de RLS. op `update` conserva el `upsert`: a esa altura la fila y la membresía ya
  existen en el servidor

### Corregido — el loop de sync moría en silencio para toda la sesión (AC-17b)

- En `use-sync-loop.ts`, `outbox.count()` corría fuera de todo catch: un rechazo suyo (típico:
  `DatabaseClosedError`, porque `DbOwnerSync` cierra/borra la base Dexie justo en el login)
  tumbaba la promesa del tick **antes** de re-armar el timer — nada volvía a drenar hasta
  recargar la página. Ahora el timer se re-arma en un `finally`, siempre

### Agregado — "Reintentar todas" en el diagnóstico de sincronización

- Después del fix, lo normal en un dispositivo con datos viejos es una cola entera en `dead` —
  `outbox.retryAllDead()` + botón en Más → Sincronización las devuelve a la cola de un tap, en
  vez de resucitarlas de a una

## [0.8.0] — 2026-08-02

Auditoría completa del flujo de acceso (`docs/auditoria-acceso.md`, hallazgos `AC-1`…`AC-16`)
y su corrección central: **hidratación desde el servidor**. La sincronización era exclusivamente
push (outbox → Supabase); no existía ningún camino que bajara datos a un dispositivo nuevo, así
que toda sesión sin Dexie poblado moría en el onboarding — duplicando el household o, desde
v0.7.1, en un freno sin salida. Un usuario existente ahora entra desde cualquier dispositivo y
recupera sus cuentas, categorías, movimientos, presupuestos y configuración del household.

### Agregado — `hydrateFromRemote()` y `/onboarding/restore` (AC-1)

- `src/lib/offline/hydrate.ts`: baja las once tablas sincronizadas (households, members,
  accounts, categories, tags, payees, transactions, budgets, goals, recurring_rules, rules) al
  Dexie local. Contracara de `sync-config.ts`, con las mismas reglas de dinero: todo
  `bigint`/`numeric` viaja como `::text` (PostgREST pierde precisión arriba de 2^53 en
  silencio), rates por `parseRate`, `NULL` de FX preservado como `needs_fx` legítimo, y
  `current_balance` tomado del servidor tal cual (recomputar localmente con datos parciales por
  `can_see` daría un saldo falso). Todo paginado y dentro de `withoutOutbox()`
- `/onboarding/restore` reemplaza al freno `/onboarding/existing-household` de v0.7.1: en vez de
  avisar que los datos no están, los trae y entra a la app
- `/login` y `/reset-password` resuelven destino con `resolveOnboardingDestination()` en vez de
  ir a `/` a secas — dispositivo con datos → app; dispositivo nuevo → restauración

### Corregido — el invitado nunca llegaba al household que aceptó (AC-2)

- `/join` solo escribía `meta.currentHouseholdId`: sin ninguna fila local, el gate lo rebotaba
  al onboarding y podía crear un household duplicado. Ahora hidrata (scoped) el household de la
  invitación — sin tocar el resto de la base local

### Corregido — el household activo nunca salía del dispositivo (AC-3)

- `profiles.default_household_id` existía en el schema y nada lo escribía ni leía. Se publica al
  cerrar A11 y la hidratación lo usa para elegir qué household activar en un dispositivo nuevo

### Corregido — flujo y descubribilidad

- **AC-4**: `DbOwnerSync` cambiaba de base Dexie sin invalidar React Query — con
  `staleTime: Infinity`, un household cacheado contra la base anónima seguía sirviéndose después
  del cambio a `perze-<uid>`
- **AC-7**: A2 no tenía "Ya tengo cuenta" — el único camino al login (y a "olvidé mi
  contraseña") era el toggle de contraseña, poco descubrible
- **AC-8**: el login con contraseña desde A2 (y la detección de sesión existente) no seteaban la
  cookie `perze_registered`
- **AC-9**: `resolveOnboardingDestination()` sin manejo de error — sin red, la promesa rechazaba
  dentro del efecto y el usuario quedaba en A2 sin feedback. Nunca degrada hacia A4 (el camino
  que duplica): avisa y deja reintentar
- **AC-11**: el PIN local bloqueaba `/login`, `/forgot-password`, `/reset-password` y
  `/pending` — pantallas sin datos que pueden pertenecer a otra cuenta que la del PIN
- **AC-15**: `hasRemoteHousehold()` contaba households soft-deleted (la policy de SELECT ya no
  filtra `deleted_at` a propósito) — un household borrado disparaba la restauración para siempre

### Documentado — pendientes con dueño (`docs/auditoria-acceso.md`)

- **AC-5** salvaguarda legacy pegajosa de `DbOwnerSync` · **AC-6** doble redirect
  `OnboardingGate`/`(app)/layout` · **AC-12** preferencias de UI solo locales
  (`profiles.settings` sin uso) · **AC-14** la hidratación es de una sola vez, no continua (el
  multi-dispositivo simultáneo sigue siendo trabajo futuro) · **AC-16** loop de recarga del
  service worker tras un deploy

## [0.7.1] — 2026-08-02

Un fix sobre v0.7.0, encontrado probando el reset de contraseña real: el gate del shell
mandaba de vuelta a `/login` a cualquier sesión válida sin household local, en vez de dejarla
seguir el onboarding — loop infinito de login. De paso, evita que completar el onboarding en un
dispositivo nuevo cree un household duplicado cuando el usuario ya tiene uno.

### Corregido — loop infinito entre `/login` y `/` después de un reset de contraseña exitoso

- **Causa raíz**: `OnboardingGate` trata como "bloqueado" tanto la falta de sesión como una
  sesión válida sin household local (dispositivo/navegador donde nunca se completó el
  onboarding). El redirect a `/login` que decide la cookie `perze_registered` (v0.7.0) solo
  tiene sentido en el primer caso — con sesión viva, volver a loguearse nunca crea el household
  local, así que el gate seguía bloqueado después de cada login exitoso y volvía a mandar a
  `/login`
- Ahora solo la ausencia real de sesión (`userId === null`) consulta la cookie; con sesión viva
  y sin household local, sigue siempre a `/onboarding`, que ya detecta la sesión existente y
  salta directo a A4

### Agregado — guarda contra el household duplicado en un dispositivo nuevo

- Si el onboarding va a crear un household nuevo pero el usuario ya es miembro de uno en el
  servidor (típico de un navegador distinto al que usó para registrarse), se frena antes de A4:
  `resolveOnboardingDestination()` usa `households_select` (RLS, ya filtra por membresía) para
  detectarlo, y `/onboarding/existing-household` explica que este dispositivo no tiene los datos
  sincronizados todavía. No hay pull-sync completo (BASE-05, sigue diferido) — esta pantalla es
  el freno, no una solución

## [0.7.0] — 2026-08-02

Arregla la causa raíz de que el link de verificación no iniciara sesión, y agrega una vía de
acceso con contraseña — registro, login y recuperación — mientras no haya Google Auth ni Resend
con plantilla propia. Es una solución de transición documentada como tal
(`docs/mejora-auth-oauth-y-email.md` § 0.1): el diseño real de A2/A3/A4 sigue siendo sin
contraseñas, y este flujo se revierte en un solo movimiento cuando esas dos piezas estén.

### Corregido — el link del mail volvía a pedir el email, ahora sin señal de qué pasó

- **Causa raíz**: `signInWithOtp` no pasaba `emailRedirectTo`, así que GoTrue armaba el link con
  el `site_url` pelado. Un token PKCE ahí vuelve como `?code=...` a la raíz del sitio — en el
  query string, no en el fragment — y `src/proxy.ts` lo descartaba (`url.search = ""`) antes de
  que nadie lo canjeara. El código se perdía sin que la app pudiera saber si el mail se había
  validado o no
- `signInWithOtp` ahora pasa `emailRedirectTo` apuntando a `/auth/callback`, que ya sabía canjear
  `code`/`token_hash` pero nunca era el destino real del link
- `src/proxy.ts` reenvía a `/auth/callback` conservando el query completo apenas detecta
  `code`/`token_hash`/`error_code`, cualquiera sea el pathname — red de seguridad para los links
  ya enviados con el `redirect_to` viejo
- `additional_redirect_urls` en Supabase Auth pasa a comodín (`/**`): un link con querystring no
  matcheaba la URL exacta que exigía la config anterior

### Agregado — registro con contraseña, login y recuperación (transición)

- `/onboarding/register` — nombre y contraseña (con confirmación y ver/ocultar), destino real del
  link ya canjeado. País y moneda siguen siendo A4 (`/onboarding/country`), sin duplicar nada
- `/login` — email y contraseña para quien ya se registró; `/forgot-password` → `/reset-password`
  para recuperarla (`resetPasswordForEmail`, mismo canje de `/auth/callback` que ya sabía manejar
  `recovery`)
- Cookie `perze_registered` (`lib/auth/registered-cookie.ts`): sin sesión viva, decide entre
  `/login` (ya hubo una cuenta en este dispositivo) y `/onboarding` (primera vez) —
  `src/proxy.ts` y `OnboardingGate` la consultan por igual
- El código de 6 dígitos de A3 no se borró: queda detrás de `NEXT_PUBLIC_AUTH_OTP_CODE` (apagado
  por default), listo para reactivarse con una plantilla de mail propia
- `Input` (design system) suma `readOnly`, `disabled` y `revealable` — el toggle ver/ocultar
  contraseña que hasta ahora no existía en ningún campo, ni en `more/security`
- Errores de `signInWithPassword`/`setOwnPassword`/`requestPasswordReset` pasan a códigos
  tipados + `translateAuthError()`, traducidos en ES/EN/PT (antes hardcodeados en español)

### Corregido — de paso

- Loop infinito `/pending` ↔ `/onboarding`: `OnboardingGate` no eximía `/pending`, así que un
  usuario sin aprobar y sin household local rebotaba entre las dos pantallas sin parar
- `profiles.country` nunca se escribía pese a estar documentado como completado en A4 — la
  métrica `byCountry` del panel de operador leía siempre "desconocido". Ahora se escribe al
  confirmar el país en `/onboarding/country`

## [0.6.1] — 2026-08-01

Tres fixes sobre el acceso controlado de v0.6.0, encontrados probando el registro real del
operador: el link del mail de verificación no iniciaba sesión (devolvía a la pantalla del
email), el bootstrap de operador no cubría cuentas creadas después de la migración, y los
datos de ejemplo del demo sobrevivían al registro.

### Corregido — el link del mail de verificación devolvía a pedir el email

- **Causa raíz**: la plantilla propia del mail (`eea7061`) nunca llegó al proyecto remoto —
  `supabase config push` quedó pendiente y el plan free la rechaza — así que el mail real es el
  default de Supabase: un botón de link sin código. Ese link usa el flujo implícito de GoTrue y
  deja los tokens en el fragment de la URL (`#access_token=...`), que el proxy no puede ver (el
  fragment no viaja al servidor) y el cliente PKCE de `@supabase/ssr` no consume solo. El
  usuario aterrizaba en A2 con una sesión válida colgando de la URL y la pantalla le volvía a
  pedir el email
- A2 ahora consume esos tokens (`lib/auth/hash-tokens.ts` + `setSession()`) y redirige según el
  estado real: `/pending` sin aprobación del operador, la app si ya hay household local, o A4
  para seguir el registro. También saltea A2 cuando ya hay sesión, y un link vencido o inválido
  muestra el aviso proponiendo pedir un código nuevo (`onboarding.auth.linkError`, ES/EN/PT)
- `/auth/callback` acepta además links `?token_hash=...&type=email` verificados server-side
  (`verifyOtp`), y la plantilla `supabase/templates/magic_link.html` ahora trae las dos vías:
  el código de 6 dígitos para tipear y un botón "O continuá con un click" que apunta ahí —
  nunca a `{{ .ConfirmationURL }}`, que es el que termina en el flujo implícito

### Corregido — el bootstrap de operador no cubría cuentas nuevas

- El bootstrap de `20260801180000` corría una sola vez contra los perfiles ya existentes: si la
  cuenta del operador se creaba (o recreaba) después de la migración, nacía `pending` y la
  instancia quedaba sin nadie que pudiera aprobar — el operador bloqueado por su propio gate.
  Migración `20260801190000_operator_bootstrap_on_signup.sql`: `handle_new_user()` otorga
  operador + aprobación directamente en el alta cuando el email es el del operador (el trigger
  `profiles_protect_access` es `BEFORE UPDATE`, así que el `INSERT` no lo pelea), y re-corre el
  bootstrap original de forma idempotente

### Corregido — los datos de ejemplo del demo sobrevivían al registro

- **Causa raíz**: la salvaguarda de migración de `DbOwnerSync` (B4) leía el household demo de la
  base Dexie anónima como "datos legacy reales" y nunca cambiaba a la base namespaced del
  usuario — quien exploraba el demo y después se registraba quedaba mirando los datos de
  ejemplo para siempre
- `DbOwnerSync` ahora distingue el household demo (`createdBy === DEMO_USER_ID`): al aparecer
  una sesión real borra la base anónima entera y la cookie `perze-demo`, y recién ahí abre la
  base del usuario. La salvaguarda para datos legacy reales queda intacta
- A2 también mata la cookie demo en el momento del registro (`clearDemoCookie()`), para que la
  señal muera aunque el wipe de Dexie corra después

## [0.6.0] — 2026-08-01

Acceso controlado: contraseña como alternativa al OTP, desbloqueo por biometría además del PIN,
y un rol de operador de instancia con aprobación manual de altas nuevas y métricas simples — para
que una instancia personal, publicada como open source, no quede abierta a cualquiera con un
email válido. Incluye también el fix de un bug reportado en vivo: "Probar con datos de ejemplo"
dejó de entrar a la app después del blindaje de sesión de la versión anterior.

### Corregido — el modo demo no entraba a la app

- **Causa raíz**: `a21e02c` (v0.5.0) sumó tres gates de sesión de Supabase (`proxy.ts`,
  `OnboardingGate`, `useCurrentUserId()`) que no existían cuando se escribió el atajo de demo —
  `seedDemoHousehold()` nunca crea sesión real a propósito, así que los tres lo rebotaban a
  `/onboarding` apenas terminaba de sembrar. El "load" rapidísimo reportado era exactamente eso
- Nuevo modo demo local explícito (`lib/demo/demo-mode.ts`, cookie `perze-demo`) en vez de
  `signInAnonymously()` — crear una sesión real habría disparado `handle_new_user()` y, con el
  gate de aprobación nuevo de esta misma versión, el usuario demo hubiera nacido `pending` y
  quedado bloqueado igual
- **B15 cerrada** — el seed encolaba ~55 mutaciones al outbox con `created_by = DEMO_USER_ID`,
  un uuid que ninguna policy de RLS reconoce: se quedaban colgadas para siempre. Nuevo
  `outbox.withoutOutbox()` las suprime en el origen
- `handleDemo` ahora atrapa errores (antes un fallo del seed se veía igual que el bug: spinner y
  nada); "Salir del demo" nuevo en Más, que borra la base local y vuelve a `/onboarding`

### Agregado — operador de instancia: aprobación de acceso y métricas

- Migración `20260801180000_access_control.sql`: `profiles.is_app_admin`/`access_status`
  (`pending`/`approved`/`rejected`), trigger `protect_access_columns` (nadie se auto-aprueba ni
  se auto-asciende con un `UPDATE` directo — verificado con pgTAP, `22_access_control.sql`,
  9/9), y tres RPC `SECURITY DEFINER` (`admin_list_access_requests`, `admin_metrics`,
  `admin_set_access_status`) que rechazan a cualquiera que no sea `is_app_admin()`. Ninguna
  nombra `transactions`/`accounts`/`budgets` ni ninguna tabla financiera — el límite es
  estructural, no una convención. Bootstrap automático de la cuenta existente a operador +
  aprobada
- `proxy.ts` redirige a `/pending` (pantalla nueva) cualquier sesión sin aprobar antes de tocar
  el resto de la app; `/onboarding/verify` y `/onboarding/success` hacen el mismo chequeo del
  lado cliente, ya que `/onboarding/*` queda exento de sesión en el proxy
- Nueva pantalla "Panel del operador" (Más, solo visible con `is_app_admin`): cola de
  solicitudes pendientes con aprobar/rechazar, y métricas simples sin gráficos — totales,
  distribución por país, actividad por recencia (`last_seen_at`, actualizado desde el proxy como
  mucho una vez por día)
- Nota de privacidad (qué ve y qué nunca ve quien opera la instancia) en `/pending`, en el About
  y en la plantilla de mail — enmarcada como de primera parte, nunca como analytics de terceros
  (`docs/00-producto.md` § "cero analytics de terceros por defecto")

### Agregado — contraseña como alternativa al OTP

- Toggle en la pantalla de login ("Prefiero usar mi contraseña" / "Prefiero el código por
  email") — el código sigue siendo el default, la contraseña es opcional y se define desde
  Ajustes → Seguridad (`updateUser({ password })`)
- Errores de Supabase mapeados a copy que propone la corrección en vez de nombrarla
  (`features/auth/password-auth.ts`)
- `Input` (design system) gana `type`/`autoComplete` opcionales para poder enmascarar
  contraseñas — antes no existía forma de pedirle un campo `password` sin salir del componente

### Agregado — desbloqueo biométrico

- WebAuthn puramente local (`lib/security/webauthn.ts`) — re-entrada al mismo dispositivo ya
  logueado, mismo modelo de confianza que el PIN, nunca un passkey remoto de Supabase
- Toggle en Ajustes → Seguridad, visible solo si el dispositivo tiene sensor Y el PIN ya está
  configurado (el PIN sigue siendo el fallback obligatorio); `LockScreen`/`PinGate` traen la
  conexión a `onBiometric` desde hace tiempo sin usar — queda wireada, con intento automático y
  silencioso al mostrarse el gate

### Sin tocar en esta pasada (declarado, no silencioso)

- Recuperación de contraseña por email: `resetPasswordForEmail` depende de la misma plantilla
  bloqueada por el plan free de Supabase que `magic_link`, y `auth/callback/route.ts` hoy solo
  procesa el callback de OAuth. Conectar el flujo entero es trabajo aparte, no una casilla de
  esta pasada

### Técnico

- `supabase db push --linked` aplicado y verificado en vivo contra el proyecto real; pgTAP
  nuevo (9/9), `database.types.ts` regenerado
- `pnpm vitest run` (374/374, +8 nuevos), `tsc --noEmit`, `eslint` (limpio salvo los problemas
  preexistentes en `docs/design/*`/`docs/library/*`, ajenos a esta pasada), `next build`

---

## [0.5.0] — 2026-08-01

Resolución completa de `docs/plan-resolucion-auditoria-tecnica.md` (126 hallazgos de cinco
auditorías paralelas) en las diez fases que el propio documento proponía, F0 a F9, cada una en
su rama y su commit, mergeadas a `main` en orden. Corrección de datos, identidad y sesión,
superficie de API, schema/RLS reproducible y sync confiable quedan completos; accesibilidad,
bundle y deuda menor quedan parciales y declarados abajo. Suma además dos fixes de post-mortem
sobre el flujo de login real: el mail de verificación llegaba con link a `localhost` en vez de
código, y pegar el código de a uno por casilla no era descubrible.

### Corregido — F0, higiene inmediata

- `.dockerignore` (faltaba del todo): `.env*` horneaba en cualquier `docker build`
- `@tanstack/react-virtual`/`sharp` movidos de `devDependencies` a `dependencies`
  (`package.json`) — un build de producción con `--prod` los perdía

### Corregido — F1, corrupción de datos en FX/captura/outbox

- `sync-config.ts`: `fx_rate`/`original_rate`/`counter_fx_rate` viajaban al outbox con
  `bigintToString` en vez de `formatRate()` — un rate escalado ×10¹² podía llegar a Supabase sin
  desescalar
- **A3** — sin cotización de captura, el número tipeado se reinterpretaba como si ya estuviera
  en la moneda de la cuenta. Corregido para preservarlo en `original_*` con `original_rate:
  NULL`; migración `20260801090000` relaja el `CHECK original_triple` y agrega
  `needs_capture_fx` (columna generada) — decisión tomada con el usuario ante el conflicto con
  el constraint existente
- **A4** — nuevo `resolve-pending-fx.ts`: única escritura legítima de `amount_base` después de
  la inserción, cuando un movimiento `pending` se resuelve; antes vivía duplicado inline en
  `accounts/resolve-fx/page.tsx`
- **C3** — `sync-worker.ts` no reseteaba una entrada `syncing` interrumpida (pestaña cerrada a
  mitad de drenaje) — quedaba huérfana para siempre. `outbox.recoverInterrupted()` la recupera
  al reiniciar
- **C4** — 11 repos (`accounts`/`categories`/`tags`/`payees`/`budgets`/`goals`/
  `recurring-rules`/`households`/`categorization-rules`/`conflicts`/`transactions`) encolaban al
  outbox FUERA de la transacción de Dexie de la escritura — un crash entre medio perdía la
  entrada de sync sin dejar rastro. Todos reescritos para encolar en la misma transacción
- **D10** — `todayIso()` (nuevo, `lib/dates/today.ts`, vía `Intl.DateTimeFormat`) reemplaza 5
  ocurrencias crudas de `new Date().toISOString().slice(0,10)` más un duplicado en
  `api/fx/route.ts` — todas en UTC puro, rompían la fecha "de hoy" pasadas las 21h en UY/AR

### Corregido — F2, identidad y sesión

- `proxy.ts` no usaba el resultado real de `getUser()` — cualquier ruta fuera de una allowlist
  corta quedaba accesible sin sesión
- `useCurrentUserId()` pasa a tri-estado (`string | null | undefined`) — ~20 sitios de escritura
  ya no asumen un uid que puede no existir todavía
- No existía `signOut()` real: nuevo `lib/auth/sign-out.ts` (Supabase + `db.delete()` + limpieza
  de stores persistidos + purga de `CacheStorage` + `unsubscribeFromPush()`), Dexie
  namespaced por usuario (`perze-${userId}`, `db-owner-sync.tsx`)
- **B9/B14** — `PinGate` vivía solo en `(app)/layout.tsx`: `/search`,
  `/transactions/[id]/edit`, `/accounts/new`, `/accounts/[id]/edit` filtraban datos sin pedir
  PIN. Movido a `providers.tsx` con allowlist pre-auth explícita; excepción real de edición sin
  desbloquear durante 60 s (`capture-recency-store.ts`)
- **C22** — `AccountPickerSheet` mostraba saldos con la app bloqueada (long-press evadía el PIN
  desde el shortcut de captura); ahora los oculta pre-desbloqueo
- **B8** — `failedAttempts`/`lockedUntil` del PIN vivían solo en memoria — recargar la página
  anulaba el lockout de 3 intentos. Persistidos en `pin-store.ts`
- **B12** — hash del PIN pasa de SHA-256 sin sal a PBKDF2-SHA256 con sal por dispositivo,
  migración transparente del hash viejo

### Corregido — F3, superficie de servidor

- `/api/fx`: sin auth (401 ahora obligatorio), sin Zod, interpolación cruda en un `.or()`, sin
  `Cache-Control: no-store` — cualquiera podía leer/envenenar cotizaciones ajenas
- `supabase/functions/send-push`: sin resolver el usuario desde `Authorization`, sin chequeo de
  membresía del household (403 ahora), body sin validar, errores no opacos, sin limpieza de
  suscripciones muertas (410/404)
- **E4** — códigos de invitación con `Math.random()` (recuperable) → `crypto.getRandomValues`;
  nueva migración valida email contra `auth.users`, `expires_at DEFAULT now() + 7 días`,
  `CHECK (role <> 'owner')`
- `otp_expiry`/`minimum_password_length`/composición de contraseña endurecidos en
  `supabase/config.toml`; `safe-next-path.ts` (nuevo) valida `next` contra open redirect en
  `auth/callback`

### Corregido — F4, schema reproducible y RLS real

- **A5/A13** — ~25 policies con `WITH CHECK` tautológico (`household_id = (SELECT
  tabla.household_id)`, siempre `TRUE` porque RLS no tiene `OLD`) en 12 archivos: un miembro de
  dos households podía mover cualquier fila propia entre ellos. Reemplazado por un trigger
  `BEFORE UPDATE` genérico de inmutabilidad real + trigger de protección de rol (solo un owner
  cambia roles a/desde `owner`, nunca degrada al último)
- **A11/A12** — cero `GRANT`/`REVOKE` en 30 migraciones: nueva migración con `GRANT` explícito
  (sin `DELETE`, coherente con soft-delete) y `REVOKE EXECUTE … FROM PUBLIC, anon` en toda
  función `SECURITY DEFINER`
- **A6** — `transaction_splits`/`transaction_shares` sin `fx_source`: cuando el padre resolvía
  su `pending`, los hijos quedaban `NULL` para siempre. Columnas + `CHECK` pareado + trigger
  `AFTER UPDATE ON transactions` que propaga la resolución hacia abajo
- **A2** — diagnóstico contra el remoto: `budgets`/`goals`/`recurring_rules` ya tenían el shape
  v2 (`040000`), no el viejo de `010900`/`011000`. Reconciliado con una migración nueva en vez
  de reescribir migraciones ya pusheadas
- pgTAP: 8 archivos actualizados (el trigger de inmutabilidad cambia el mensaje de error, no la
  protección real), nuevo `20_fx_propagation.sql`; `scripts/db-reset.sh` nuevo

### Corregido — F5, sync confiable y visible

- **A7** — `inherited` podía tomar una cotización posterior a la fecha del movimiento
  (`resolve.ts` no filtraba `asOf <= date`) — un import retroactivo heredaba el rate de hoy
- **A8** — el override manual ignoraba `householdId`/vigencia; ahora filtrado por household y
  fecha (límite conocido y documentado: dos households escribiendo el mismo par el mismo día
  todavía pueden pisarse en el `put()`, corregirlo del todo pide mover `householdId` a la clave
  primaria)
- **C10/C11/A10/C12** — `clientRev` estaba hardcodeado a `1` en 9 tablas fuera de
  `transactions`: el versionado optimista era ficticio. Ahora real e incremental, con
  `conflictSensitive` extendido a esas tablas; conflictos se detectan, se guardan y se muestran
  (badge en Más, banner critical en home, ícono en `TransactionRow`) en vez de resolverse en
  silencio "el último que sincroniza gana"
- **C8/C9/C32** — el outbox se drenaba en orden de `status`, no de llegada; sin backoff ni
  techo de reintentos (un error permanente reintentaba cada 30 s para siempre). FIFO real por
  PK, backoff exponencial con jitter, dead-letter a partir de 8 intentos, pantalla de
  diagnóstico en Más con reintento manual
- **C7** — `SyncDot` inferìa "offline" de `pending > 0`: tener cola y no tener red son cosas
  distintas. `useOnlineStatus()` nuevo, con listeners reales
- **B6/B7** — `completeOnboarding()` sin transacción (un fallo a mitad de camino dejaba un
  household activo sin cuenta) y `/onboarding/success` con un guard de `useRef` que no
  sobrevive a un remount real (duplicaba el household). Transacción única + idempotencia real
  vía `getCurrentHouseholdId()` + estado de error con reintento
- **B10** — reenvío de OTP sin cooldown; ahora 60 s con contador visible
- **C24** — borrado/restauración masiva de movimientos en `Promise.all` — dos seleccionados de
  la misma cuenta podían pisarse el delta de saldo. Pasa a secuencial
- **C5/C6 (alcance acotado)** — `createOptimisticMutation()` sin un solo caller en toda la app.
  Se adoptó `invalidateAfterTransactionWrite()` en los 8 sitios reales que escriben
  transacciones; la adopción completa en cada mutación de la app queda pendiente, es un cambio
  de arquitectura

### Corregido — F6, motores que faltaban

- **E20** — `fx_rates` vacía para siempre (nada la escribía). Nueva Edge Function
  `daily-fx-sync` (desplegada, probada contra el proyecto real — 26 cotizaciones cargadas) +
  cron diario
- **E9a** — ninguna `recurring_rule` se materializaba sola.
  `materialize_recurring_transactions()` la crea en su `day_of_month`, idempotente por período,
  con la misma cadena de resolución de FX que el resto de la app
- **E9b/E9d** — `send-push` documentaba textualmente que nadie la llamaba.
  `dispatch_due_notifications()` dispara `budget_alerts`/`recurring_reminders`/`weekly_summary`
  con de-dup vía `audit_log`; `insights` (detección de anomalías) queda declarado como feature
  nueva, no hay motor de detección del lado servidor que reusar
- **E9c/E9e/E9f** — `card_statements` nunca pasaba a `overdue`, `audit_log`/
  `push_subscriptions` crecían sin límite. Tres funciones + cron: transición por vencimiento,
  purga por retención (nunca borra `delete`/`role_change`), tope de 5 + caducidad a 270 días

### Corregido — F7, accesibilidad e i18n

- **D3** — `Sheet` no tenía portal, trampa de foco, Escape ni scroll lock (28 archivos la usan);
  ahora reusa `Overlay` internamente (`variant="sheet"`)
- **D2** — `TransactionRow` era siempre `<div>`: un movimiento clickeable no entraba en el orden
  de tabulación. Mismo patrón que `ListRow` (`Tag = onClick ? "button" : "div"`)
- **D1** — `<html lang>` se corregía solo en un `useEffect` post-hidratación — un lector de
  pantalla podía alcanzar a anunciar con la voz equivocada antes de que corriera. Script
  síncrono pre-paint (mismo patrón que el anti-flash de tema)
- **D4-D7** — cuatro tokens de contraste bajo AA: `--text-muted` (2,95–3,92:1), `--aqua-light`/
  `--orange-light` en claro (única polaridad que fallaba), `--critical` en oscuro (3,58:1).
  Corregidos con tests reales de fórmula WCAG, no solo de presencia de string. `--warning` sale
  del texto de `Banner`/`NeedsFxBanner` (1,76:1 en claro) — queda solo en ícono/tinte de fondo
- **D8/D9** — `Input` sin `aria-describedby`/`aria-invalid`/`role="alert"`; `OtpInput` con seis
  casillas mudas sin contexto. Corregidos con asociación real y "dígito N de M" por casilla
- **D11** — cero `<h1>` en toda `(app)` — `AppHeader` renderizaba el título en un `<div>`
- **D13/D14** — la tecla decimal del `Keypad` estaba hardcodeada a "," — en un locale `en-US`
  corrompía el monto 10x si el "." se leía como separador de miles. Corregido en los 9 call
  sites reales (captura, edición, cuentas, metas, deudas, presupuestos, recurrentes,
  onboarding, conciliación), con `aria-label` traducido en `KeypadKey`
- **D15** — nuevo `<IconButton>` (44×44 real); 13 de 17 botones solo-ícono migrados
- **D12 (parcial)** — `role="img"` + resumen calculado en los 8 charts SVG; el toggle "ver como
  tabla" página por página no se cableó

### Corregido — F8, fluidez y bundle (parcial)

- **C14** — `Toaster` global importaba el barrel completo de `@phosphor-icons/react`
  (+9.000 íconos) en vez del subpath `dist/ssr`
- **C16/C15** — los 6 módulos opcionales repetían `useEffect(router.replace) + if-en-render`
  después de que sus hooks de datos ya habían disparado sus queries. Nuevo `<ModuleGate>`
  declarativo + cada página dividida en `page.tsx` delgado y un `XxxPageContent` cargado con
  `next/dynamic`: si el módulo está apagado, ni el código ni las queries corren
- **C15** — `BarChart`/`LineChart`/`Donut`/`Sankey` diferidos con `next/dynamic` en las 5
  páginas de Análisis/cuentas que los usan — antes cero usos de `next/dynamic` en toda la app
- **C18** — `skipWaiting: true` activaba el service worker nuevo a mitad de sesión (causa
  clásica de "chunk load error" post-deploy). Ahora queda esperando hasta que
  `ServiceWorkerRegister` ofrece un toast de actualización

### Corregido — F9, deuda menor (parcial)

- **A18** — 77 columnas de foreign key sin índice cubriente en `public` (barrido completo
  contra `information_schema`, no solo las puntuales que nombraba la auditoría)

### Corregido — Login por email: código real, no un link a localhost

- El mail de `signInWithOtp` mandaba la plantilla "magic_link" default de Supabase — un botón
  de link, nunca el código de 6 dígitos que `/onboarding/verify` pide tipear a mano — y ese link
  apuntaba a `site_url`, que en `supabase/config.toml` seguía en `http://127.0.0.1:3000` (el
  default de desarrollo local, nunca actualizado). `site_url` pasa al dominio real; plantilla
  propia (`supabase/templates/magic_link.html`) muestra `{{ .Token }}` grande, sin ningún link
  — el flujo real de la app nunca consume ese link (`auth/callback` solo atiende OAuth)
- **Bug de fondo encontrado en el mismo diagnóstico**: el proyecto generaba códigos de **8**
  caracteres con vigencia de **1 hora**, mientras la pantalla de verificación solo tiene 6
  casillas — la verificación probablemente venía fallando por eso, no solo por el link.
  Corregido a 6 dígitos / 10 minutos
- **Bloqueado**: la plantilla de mail no se pudo pushear al proyecto real — Supabase rechaza la
  edición de plantillas en el plan free con su proveedor de mail default. Necesita SMTP propio
  (sección `[auth.email.smtp]` ya preparada en `config.toml`) o upgrade de plan
- `OtpInput`: nuevo botón "Pegar código" (`navigator.clipboard.readText()`) — pegar en una
  casilla de un solo dígito ya funcionaba pero no era descubrible

### Sin tocar en esta pasada (declarado, no silencioso)

- F8: manifest estático, `share_target` POST, `queryKeys` centralizados, `<VirtualList>`
  extraído, Dexie `versionchange`/`blocked`, demo aislado y purgable, Zod en el onboarding,
  `headers()`/CSP (los scripts inline de tema/lang necesitan nonce), cascada de soft-delete +
  regla ESLint de `deleted_at`, rates de usuario por string crudo
- F9: A17 (no es un bug real), A19 (re-sincronizar `01-arquitectura-datos.md` con el schema
  real), A20, B19-B21, D28/D29, E17/E18. E19 (notificación persistente de captura) se reporta
  como feature nueva, no como fix
- D16-D30, B17, B22 (prioridad media/baja) y la revisión de copy en portugués (D23) — marcada
  para hablante nativo, no para este fix

### Técnico

- 10 ramas (`fix/f0-higiene-inmediata` … `fix/f9-deuda-menor`), 10 commits, mergeadas a `main`
  en orden con conflictos reales resueltos a mano en F5 (`clientRev` real + encolado
  transaccional, complementarios, no excluyentes), F7 (`numberLocale` + `existing` combinados
  en `update-transaction.ts`) y F8 (páginas de módulo ya divididas)
- `database.types.ts` regenerado contra el remoto ya reconciliado en vez de resolverlo a mano
- Verificación end-to-end contra el proyecto real (`perze-app`) en cada fase:
  `supabase db push --linked`, pgTAP re-corrido (12 suites, sin fallas después del merge —
  las que venían fallando por F4/A2 dejan de fallar apenas esas fases quedan mergeadas),
  `tsc --noEmit`, `pnpm vitest run` (363/363), `eslint` (68 problemas — sin cambios, todos en
  archivos vendored/generados ajenos a esta pasada), `next build`

---

## [0.4.1] — 2026-08-01

El hueco central de la pantalla de acceso (A2) deja de estar vacío: la grilla 3×3 de la marca
lo ocupa con una animación de barrido — un bloque violeta que recorre la Z — y la misma
variante pasa a ser el loader del flujo de onboarding.

### Agregado

- Variante `sweep` en `ZMark`: un solo bloque encendido en `--primary-ink` recorre la Z
  (400 ms por celda, ciclo de 2,8 s, keyframe `zsweep` en la hoja base). El default sigue
  siendo `pulse`, así que los usos existentes no cambian
- Colocación: centro de A2 (`/onboarding`, tamaño 32), loader de A11 mientras se crea el
  household (reemplaza el `Skeleton`) y loader de A3 mientras se verifica el código OTP
  (antes no había indicador visible)

### Cambiado

- `ZMark` con `Movimiento: reducida` ya no anima celda por celda: el conjunto pulsa entero
  con `zpulse`, sin stagger ni violeta (`02-design-system.md` § 5.4); con `mínima` sigue
  quedando estática
- `aria-label` de `ZMark` es ahora una prop (default `"PERZE"`) y las pantallas pasan
  `t("app.name")` — cierra la deuda D29 del plan de auditoría técnica
- Ficha de `ZMark` en `contrato-componentes.md` actualizada con `variant`, tiempos y
  comportamiento por intensidad

## [0.4.0] — 2026-08-01

Conecta la app al backend real por primera vez — Supabase deja de ser un plan en
`01-arquitectura-datos.md` y pasa a ser un proyecto linkeado (`perze-app`) con 32 tablas, RLS
probado con pgTAP, y programa 84 de las 119 pantallas del plan de diseño. Suma también el
resultado de una auditoría completa de escritorio (sidebar, layout de dos columnas, buscador
flotante) y de la selección de categoría en la captura. Detalle completo del estado ítem por
ítem en `docs/plan-de-trabajo.md` (122/124 ítems).

### Agregado

#### Schema y RLS — 29 migraciones contra un proyecto Supabase real

- 12 migraciones base (`supabase/migrations/20260801010000` a `20260801011100`) escriben de
  cero el schema de `01-arquitectura-datos.md`: `extensions`, `reference`
  (`currencies`/`countries`/`fx_rates`), `identity` (`profiles`/`households`/
  `household_members`/`household_invites`/`household_fx_preferences` +
  `current_households()`/`can_write()`), `visibility` (`visibility_grants` + `can_see()`),
  `catalog` (`institutions`/`asset_classes`/`instruments`, Patrón C con clonado),
  `accounts` (+ `account_balance_snapshots`), `classification`
  (`categories`/`tags`/`payees`), `transactions` (+ `transaction_tags`/`splits`/`shares`,
  triggers `inherit_fx_state_*`, recompute de `current_balance`), `fx_overrides`,
  `budgets_goals`, `recurring_debts`, `investments` (`portfolios`/`trades`/
  `price_snapshots`/`target_allocations`/`portfolio_snapshots`) y `system`
  (`settlements`/`rules`/`insights`/`audit_log`/`import_batches`)
- El orden de creación se reescribió respecto al de `05-prompts-desarrollo.md`, que era
  irresoluble tal cual estaba: `current_households()`/`can_see()` se usan en policies de
  `accounts`/`categories` pero dependían de tablas creadas después, y `accounts.institution_id`
  referenciaba una tabla que el orden viejo creaba en la migración siguiente
- Toda policy de `UPDATE`/`ALL` de esta sesión usa `household_id = (SELECT tabla.household_id)`
  (o el FK al padre equivalente en las hijas) en vez del patrón de `01-arquitectura-datos.md` §3
  (`household_id IN (SELECT current_households())`), que no impide que un usuario miembro de
  dos households mueva una fila propia de uno a otro
- Migraciones adicionales de features que no tenían tabla: `budgets_goals_recurring`
  (`household_invites`), `mirror_mode` (`mirror_accounts`/`mirror_transactions` para J4b, con
  `can_see_as()` parametrizado por `viewer_id`), `seed_asset_classes`, `card_statements_
  price_index_benchmarks_notifications` (`card_statements`, `price_index`, `benchmarks`/
  `benchmark_series`, `notification_preferences` + push subscriptions), `auth_new_user_trigger`,
  `household_insert_policies`, `seed_reference_data`
- **Decisión de simplificación deliberada**: `budgets`/`goals` no tienen tablas de estado
  derivado — el gastado de un presupuesto se calcula on-the-fly desde `transactions` en vez de
  persistir en `budget_periods`, y el progreso de una meta es el saldo de una cuenta vinculada
  (`goals.account_id`) en vez de una tabla `goal_contributions`. Menos estado que reconciliar,
  mismo resultado visible
- Proyecto real enlazado: `perze-app` (ref `dhnyihwcsexraivhokoc`, org `torto-dev`,
  `us-east-2`), migraciones aplicadas con `supabase db push --linked`
- `pnpm db:types` / `pnpm db:push` agregados a `package.json`, y `@supabase/ssr` +
  `@supabase/supabase-js` como dependencias nuevas

#### GATE-1 (RLS) cerrado — 86/86 aserciones pgTAP en verde

- `supabase/tests/database/` — 10 archivos (`10_accounts_rls` a `19_identity_rls`) cubren
  las ~32 tablas del esquema con el patrón: household A no puede leer/escribir/actualizar/
  **mover** una fila de household B, y las 4 fallan
- Sin `supabase test db` disponible en esta máquina (necesita Docker), los tests corren con
  `supabase db query --linked -f <archivo>` contra la Management API. Como esa vía no soporta
  `\gset` de psql ni devuelve más que el último statement, el fixture (`00_setup.sql`) pasa
  valores entre pasos con `set_config`/`current_setting` bajo `tests.*`
  (`tests.stash()`/`tests.get()`) y acumula el reporte TAP en una tabla `tests.tap_log` que se
  imprime entera antes del `ROLLBACK` final

### Corregido

#### Tres bugs de RLS encontrados corriendo GATE-1, ninguno detectable con un test que solo prueba "A no ve la fila de B"

- **Soft-delete roto por RLS en 18 tablas**: `UPDATE ... SET deleted_at = now()` — el único
  mecanismo de borrado de todo el esquema — fallaba porque Postgres exige que la fila
  *resultante* de un UPDATE también satisfaga la policy de SELECT, no solo el `WITH CHECK`.
  Sin este fix nadie podría haber borrado nada nunca. Corregido sacando `deleted_at IS NULL`
  de 18 policies de SELECT (`20260801020000`/`020100`/`020200`).
  **Consecuencia para todo código nuevo**: RLS ya no filtra soft-deletes — cualquier query que
  no los quiera ver tiene que agregar `.eq('deleted_at', null)` explícitamente
- `household_id`/FK-al-padre no era realmente inmutable en `tags`, `payees`, `institutions`,
  `asset_classes`, `instruments` — permitía mover una fila propia a otro household del mismo
  usuario. Corregido en `20260801020300_fix_tags_payees_immutability.sql`
- Recursión infinita en la policy de `household_members_update` (consultaba la propia tabla
  sin pasar por una función `SECURITY DEFINER`). Nuevo helper `is_household_admin()` en
  `20260801020400_fix_household_members_recursion.sql`
- `household_members_insert` solo dejaba auto-insertarse — invitar a otra persona necesitaba
  su propia función `SECURITY DEFINER`. Se creó por error una tabla `invites` nueva sin
  comprobar que ya existía `household_invites` (mismo error que "un documento, una copia" pero
  en schema); corregido tirando la duplicada y reescribiendo `accept_invite(invite_code)`
  contra la tabla real (`20260801050100_fix_duplicate_invites_table.sql`)
- `mirror_accounts`/`mirror_transactions` (J4b) devolvían `SETOF` completo, dejando que
  PostgREST serialice `bigint` como `number` de JS — reescrita con `RETURNS TABLE` explícito y
  `::text` en cada bigint (`20260801060100_fix_mirror_bigint_precision.sql`), mismo patrón que
  `/api/fx`
- Semilla de `asset_classes` con nombres en español ("Cripto") en vez de los que
  `01-arquitectura-datos.md` prescribe ("Crypto") — `lib/money/decimals.ts` busca por nombre
  exacto para asignar 8 decimales, y con "Cripto" el lookup fallaba en silencio. Corregido en
  `20260801070100_fix_asset_classes_seed.sql`

#### `lib/fx` conectado de verdad a Supabase

- `/api/fx` ya no usa un override hardcodeado en `null` ni cachea solo en memoria de proceso
  (se perdía en cada cold start) — ahora lee `fx_overrides`/`fx_rates` reales. Verificado
  end-to-end contra `perze-app`: trajo una cotización real de dolarapi.com
- **Bug de precisión encontrado**: `numeric(24,12)` vuelve de PostgREST como JSON `number` si
  no se pide `::text` explícito — le vuela precisión a un rate igual que a un monto. El route
  ahora pide `rate::text` y parsea con `parseRate()`, nunca confía en el `number` del tipo
  generado
- `fxRepo.resolve()` pasa `householdId` a `/api/fx` para que el lookup de `fx_overrides` no
  quede sin uso
- Falta a propósito, para una pasada futura: cron diario de cotizaciones y la excepción de
  `inherited` → histórico real al reconectar

#### Modelo de dos conversiones de FX implementado en la captura

- `TransactionRow`/`SettlementRow`/`TransactionShareRow`/`TransactionSplitRow`
  (`src/lib/db/schema.ts`) ganan `originalAmount`/`originalCurrencyCode`/`originalRate`
  (transacciones) y `fxRate`/`fxSource`/`amountBase` (settlements)
- **Bug real encontrado y corregido**: `save-transaction.ts`/`update-transaction.ts` usaban la
  moneda capturada como `currencyCode` de la transacción en vez de la de la cuenta — violaba
  la regla de las dos conversiones. Ahora la primera conversión (capturada → cuenta) resuelve
  por `fxRepo` y llena `original_*`; `amount`/`currencyCode` quedan siempre en moneda de cuenta

#### Sincronización offline real, no solo infraestructura sin usar

- **Encontrado**: `createOptimisticMutation()` y el outbox (`lib/offline/outbox.ts`) ya
  existían, pero nada los llamaba — los repos de accounts/categories/tags/payees/transactions
  escribían directo a Dexie sin encolar nada
- `lib/offline/sync-config.ts` (nuevo): mapea camelCase → snake_case por tabla, `bigint`
  siempre como `string`, nunca `number`, ni siquiera para un rate
- `lib/offline/sync-worker.ts` (`drainOutbox`, nuevo): traduce cada entrada del outbox a un
  `upsert`/`update`/`delete` real contra Supabase, con "falla una fila, siguen las demás"
- `lib/offline/use-sync-loop.ts` (nuevo): dispara el drenaje al montar, al volver la conexión,
  y cada 30s
- `households`/`household_members` sumadas a `SYNC_TABLES`; verificado de punta a punta contra
  `perze-app` que un household creado localmente sincroniza de verdad
- Sin hacer a propósito: Realtime (pull de cambios de otros miembros) y el registro de
  Background Sync en el service worker — necesitan dos sesiones autenticadas simuladas, quedan
  para la próxima pasada

#### Conflictos de edición concurrente ya no se resuelven en silencio

- **Hallazgo de la auditoría final**: `client_rev` se guardaba y se mandaba a Supabase pero
  nada lo comparaba nunca — dos ediciones offline del mismo movimiento se resolvían "el último
  que sincroniza gana", exactamente lo que la app promete que no pasa
- `TransactionRow.syncState`/`syncError` (Dexie `version(5)`), `conflictSensitive` en
  `sync-config.ts` (solo `transactions`, la única tabla con edición multi-miembro real hoy),
  `detectRevisionConflict()` en `sync-worker.ts`, tabla local `conflicts` para no perder
  ninguna versión, `conflicts-repo.ts` + `(app)/more/conflicts/page.tsx` para resolver
  (quedarse con la versión local o la del servidor)

#### `lib/money` y `lib/fx` extendidos

- `formatNumber(value: number, decimals: number)` en `lib/money/format.ts` — no existía en
  absoluto; sin default en `decimals`
- `decimalsForQuantity()` en `lib/money/decimals.ts` — crypto por símbolo, FCI/Crypto por
  asset class, default 0 para acciones/CEDEARs/bonos
- `interpolateAmount()` (nuevo, con test) en `CountUp.tsx`: `animate()` de Motion ahora anima
  un ratio 0→1, no un monto — el monto en sí nunca pasa por `Number()` durante la animación,
  ni siquiera para interpolar. Test cubre un monto de 10^19 unidades, muy por encima de
  `Number.MAX_SAFE_INTEGER`
- Sparkline/delta del hero de Home (`(app)/page.tsx`) reescrito para no pasar por
  `Number()`/`Math.round()`/`BigInt()` — grep de `Number(` sobre variables de plata en el
  archivo da cero. Falta un test unitario dedicado con montos que excedan
  `Number.MAX_SAFE_INTEGER`
- `interest_rate`/`coupon_rate numeric(8,4)` e `instruments.ratio numeric(12,6)` documentados
  como excepción explícita en `catalog.sql` — no son montos ni tipos de cambio, no había que
  "corregirlos" a la escala estándar
- `transaction_splits`/`transaction_shares` con `deleted_at` y policies separadas
  SELECT/INSERT/UPDATE sin `DELETE` (reemplaza un `FOR ALL` que exponía DELETE, violando la
  regla de que DELETE nunca se expone)

### Agregado — Biblioteca de componentes (GATE-3 cerrado, 29/29 piezas `[spec]`)

- **18 componentes genuinamente nuevos**: `PriceStatus`, `PositionRow`, `NeedsFxBanner`
  (solo conteo, nunca `amount` — un movimiento sin rate no tiene `amount_base`, sumar montos
  de monedas distintas da un número falso), `MonthCalendar`, `CalendarHeatmap` (con
  `--ramp-1..7`), `Donut`, `Waterfall` (con invariante de dev-time de que los deltas suman el
  total), `Sankey`, `RankingBar`, `BenchmarkBars`, `StoryFrame`, `InfoCard`, `DragRow` (handle
  44px), `ComparisonBars`, `MirrorBanner`, `SectionGroup` (unifica `AccountRow`/`RateRow`/
  `GroupCard`/`ResultGroup`/`ResolutionChain`), íconos nuevos (`mail`, `lock`, `fingerprint`,
  `install`, `globe`, `bank-checking`), `StackedBar`/`DivergingBar`
- `EmptyState` reemplaza el ícono de línea por `ZMark` (nuevo) al 20%/28% — el fix #1 de la
  auditoría visual, afecta a los 68 estados vacíos ya diseñados
- Token de superficie de selección + anillo (`--selection-surface`/`--selection-ring` en
  `globals.css`, documentado en `02-design-system.md` §2.2): la vieja selección por superficie
  daba 1,065:1 de contraste en claro (indistinguible); el nuevo da 1,24:1/1,52:1 en claro y
  1,24:1/1,45:1 en oscuro, verificado por fórmula WCAG. Migrado a `SegmentedControl`,
  `CategoryBubble`, `DateStrip`, `AccountCarousel`, `OptionCard`, `InstitutionTile`. `Chip` se
  dejó a propósito con `--primary-fill` (filtro activo, permitido por el presupuesto de ruido)
- `InstitutionTile`: logos de institución reemplazados por baldosa de monograma (dos letras
  sobre `institutions.color`) — sin binarios de terceros en el repo, funciona offline;
  `institutions.logo_url` queda como slot opcional para logos reales en carpeta local
  ignorada por git
- Cero banderas en toda la app: `CurrencyChip` sin emoji (tenía el comentario literal "el
  único lugar del sistema donde aparece emoji"); `onboarding/country`, formulario de cuenta,
  lista y detalle de cuenta muestran el nombre del país, no la bandera —
  incluido un tercer sitio no anticipado en el plan (lista/detalle de cuentas mostraban la
  bandera *sola*, sin nombre). `countryFlag()`/`CountryRef.flag` eliminados
- `StatusBadge`: el escalamiento por edad (`neutral` + `ageDays >= 7` → `warning`) se movió
  adentro del componente — antes lo decidía cada caller
- `Skeleton`/`Sheet`: props de tamaño string-o-number normalizadas adentro del componente
  (`<Skeleton height="20" />` ya no colapsa a 0px)
- `SplitBar`: paleta de datos (`--data-1..5`) reemplazada por un token de "partes" propio, no
  ligado a la paleta de gráficos; thumb visible y arrastrable con hit-area de 44px;
  `showThumb`/`showValues`/`tolerance` nuevos
- `KeypadKey` extraído y compartido entre `Keypad`/`PinKeypad` (antes cada uno duplicaba su
  propio botón); ambos anuncian por `aria-live` (`Keypad` el monto, `PinKeypad` "N de M
  dígitos" sin revelar el valor)
- `TabBar`: `badge?: number` por slot y 4to slot configurable por preferencia de usuario
  (default Análisis)
- `TransactionRow`: 4 estados nuevos (`pending`, `shared`, `attachment`, `installment`)
- `AccountCarousel`: `secondaryBalance?: ReactNode` para cuentas de broker en dos monedas
- `ErrorState`: segunda acción (`alternativeLabel`/`onAlternative`), camino alternativo
  primero
- `UndoToast`: variante `progress` (sin botón de acción, contador + barra)
- `OfflineBanner` renombrado a `Banner` con `status: 'offline' | 'warning' | 'error'` +
  `action?`
- `useQueryErrorState` (hook, nuevo): patrón reusable de estado de error sobre `ErrorState`,
  usado en Home, cuentas y movimientos como referencia para el resto de la app
- Regla de lint (`eslint-rules/no-excess-primary-fill.mjs`, nueva): cuenta usos de
  `--primary-fill` por archivo de pantalla, con excepciones declaradas (`Switch` encendido,
  identidad de `SegmentedControl`, `UndoToast`)
- Documentadas por escrito las 3 reglas que la auditoría pedía y no existían en ningún lado:
  cuándo se gana `hero-xl` 64 vs. `hero` 40; `critical` (estado) vs. naranja de polaridad
  (rendimiento negativo); cuándo se repite `$` en una lista

### Agregado — Autenticación y onboarding (Bloque A, 11 pantallas + L6)

- Auth real contra Supabase: `signInWithOtp`/`verifyOtp`, ya no simulado. Con OAuth sin
  configurar (`NEXT_PUBLIC_AUTH_OAUTH_PROVIDERS` vacío), el campo de email es primario y los
  botones de Google/Apple no se renderizan — ausentes, no deshabilitados
- `completeOnboarding()` corregido para recibir el `userId` real de la sesión en vez de un
  `DEMO_USER_ID` hardcodeado que nunca iba a poder sincronizar (`created_by` no coincidía con
  ningún `auth.uid()`). Mismo fix aplicado a los otros 4 sitios que usaban `DEMO_USER_ID`
  (`useCurrentUserId()`, nuevo hook) fuera de onboarding: conciliación, alta/edición de
  cuenta, `CaptureFlow`
- Verificado de punta a punta contra `perze-app` con un usuario de prueba real: login →
  trigger crea `profiles` → household → household_members (self, owner) → accounts →
  categories, los 5 pasos con RLS real y aislamiento cross-household confirmado
- `onboarding/welcome` (A1), `onboarding/usage` (A5, decide `enabled_modules` incluye
  `family`), `onboarding/account` (A6, monograma de institución), `onboarding/complete` (A7,
  A10 — saldo inicial e instalación de PWA pedidos después del primer gasto, nunca antes)
- `(app)/more/categories` (A8): plantilla "Completa" nueva (20 categorías con subcategorías de
  super/transporte/salud) en `category-templates.ts`; `applyCategoryTemplate()` nunca borra
  categorías con movimientos cargados, solo archiva las del sistema sin uso
- `(app)/more/modules` (A9): apagar un módulo con datos reales pide confirmación con el número
  real de recurrentes/cuotas/cuentas de inversión/otros miembros afectados, nunca inventado
- **L6 (pantalla de bloqueo, vive en `bloque-a-onboarding.html` no en el bloque L)**:
  `usePinStore` (hash SHA-256, nunca texto plano; 3 intentos errados → 30s de espera, nunca
  borra el PIN) + `PinGate` en `(app)/layout.tsx` (nunca en `/add` ni en la ventana de edición
  de 60s) + `(app)/more/security` para activar/definir el PIN. Apagado por defecto

### Agregado — Captura rápida (Bloque C)

- `save-transaction.ts` resuelve `original_*` vs. moneda de cuenta vía `fxRepo.resolve()` — las
  dos conversiones reales, no una
- Transferencia cross-currency (selector origen/destino + invertir) en `CaptureFlow`
- Guardado optimista con `MorphButton` (botón → check → vuelo) + `UndoToast` vía `sonner`,
  sobrevive al desmontaje del flow
- Burst mode: `resetForBurst()` + contador en el header del flow
- Captura por voz: `VoiceCaptureSheet.tsx` + parser rioplatense con test, con fallback
  explícito a "no soportado" — sin verificar en dispositivo real fuera de Chrome/Safari
- Foto de ticket: solo el entry point (botón + toast "todavía no disponible"), como pide el
  diseño para esta fase
- Error/offline al guardar: toast post-guardado distingue needs_fx vs. offline
  (`navigator.onLine`); `Banner status="offline"` con conteo real también en la lista de
  movimientos, antes solo en Home. **Corrección de este mismo plan**: C11 es "sin conexión al
  guardar" según `docs/design/INDEX.md`, no "auto-categorización por reglas" — esto último no
  está en ningún archivo de diseño, se había anotado por error

### Agregado — Movimientos (Bloque D)

- `(app)/transactions/calendar` (D5): heatmap por día de 90 días, click al detalle del día —
  reimplementa su propia grilla en vez de consumir `MonthCalendar` (deuda de DRY documentada,
  escrita después que esta pantalla)
- Selección múltiple por long-press en la lista de movimientos (D7)
- Filtros de movimientos (`MovementsFiltersSheet.tsx`, D2)

### Agregado — Cuentas (Bloque E)

- `(app)/accounts` (E1): reorden real de cuentas vía `DragRow`, persiste `sortOrder`
- `accounts/[id]/reconcile` (E5): los 3 pasos del diseño (pregunta → diferencia → ajuste)
  resueltos como una sola pantalla continua; crea el movimiento de ajuste con needs_fx si la
  cuenta no está en moneda base
- `(app)/currencies` (E6): lista de pares, editor de rate, override manual
  (`fxRepo.setManualOverride`). Falta E6.4 (histórico de rates a lo largo del tiempo)
- `accounts/resolve-fx` (E8, no estaba ni en código ni en los prompts originales): agrupa
  movimientos sin cotización por moneda origen, aplica el rate resuelto a todo el grupo y
  setea el override
- E4 (tarjeta de crédito) queda bloqueado de verdad: requiere `card_statements`, sin schema
  decidido hasta esta pasada (ahora existe la tabla pero la pantalla no se construyó)

### Agregado — Análisis (Bloque H, dos partes)

- `(app)/analytics` (H1): hero de patrimonio + tasa de ahorro/gasto diario,
  `NeedsFxBanner`, lista de qué se puede ver ya vs. qué falta (con mínimos reales de
  `lib/analytics/history.ts`/`period-summary.ts`)
- `analytics/categories` (H2, `Donut`): composición del último período cerrado, 5 slots +
  "Otros"
- `analytics/trends` (H3): implementado con `BarChart` (gasto diario 14 días + delta semana
  vs. semana) en vez de `StackedBar`/`DivergingBar` — simplificación de alcance declarada, el
  diseño no tenía series apiladas que mostrar acá
- `analytics/net-worth` (H5): `Sparkline` de tendencia de 30 días en vez de `Waterfall` — no
  hay snapshots de patrimonio que descomponer en deltas todavía
- `analytics/calendar` (H8, `CalendarHeatmap`): heatmap real de 90 días de gasto
- `analytics/merchants` (H9, `RankingBar`): ranking real por comercio del último período
  cerrado
- `analytics/flow` (H4, `Sankey`) + `lib/analytics/money-flow.ts`: tres columnas
  ingresos→cuentas→destinos, top 5 por lado + "otros", needs_fx excluido y declarado
- `analytics/currencies` (H6) + `lib/analytics/currency-exposure.ts`: exposición por moneda
  nativa y convertida a base, % de patrimonio, cuentas sin cotización excluidas y contadas.
  El "impacto del tipo de cambio" del diseño queda afuera (necesita snapshots históricos)
- `analytics/insights` (H10) + `lib/analytics/insights.ts`: racha de días registrando + fecha
  estimada de sobregiro si el ritmo de gasto actual se mantiene
- `analytics/weekly` (H11) + `lib/analytics/weekly-summary.ts`: total de la semana, día más
  caro, comercio más visitado, categoría con mayor cambio vs. la semana anterior, needs_fx
  excluido y contado
- `analytics/wrapped` (H12, Wrapped) + `lib/analytics/wrapped.ts`: seis frames con datos
  reales (patrimonio, movimientos, comercio top, tasa de ahorro, días activos). Gate real: 12
  meses cerrados, no los 6 que decía la anotación original del diseño ("gastos hormiga" no se
  programó, necesita heurística de categorización que no existe — se reemplazó por días
  activos, un dato real)
- `analytics/export` (H13): CSV de movimientos de un período con cuentas/saldos opcionales;
  needs_fx se exporta igual, columna de conversión vacía a propósito
- H7 (gasto en USD constantes) queda bloqueado de verdad: requiere `price_index`, cuya tabla
  se agregó recién en esta pasada pero sin la vista construida encima

### Agregado — Presupuestos, metas, recurrentes, deudas (Bloques F+G)

- `(app)/budgets`: lista con `BudgetRing`, progreso real del período en curso,
  `NeedsFxBanner` con conteo real de excluidos (`computeBudgetProgress`, con tests) en lista y
  detalle
- `hooks/use-budget-alerts.ts` (`identifyBudgetAlerts`): insight en Home + badge en la tab de
  presupuestos al cruzar 80%/100%. Sin disparador de push automático — repetir el aviso sin
  volverse ruidoso es una decisión de producto que no se tomó sola
- `(app)/goals`: progreso = saldo de la cuenta vinculada, no una tabla de aportes
  (simplificación de schema documentada arriba)
- `(app)/recurring`: plantilla real vinculada a `transactions.recurring_id`, declara si ya se
  cargó el mes en curso. Falta la vista de calendario (G1) y editar/archivar una regla ya
  creada (G3)
- `(app)/debts`: vista de solo lectura sobre cuentas `loan`/`receivable`/`credit_card` con
  saldo pendiente, `NeedsFxBanner` para cuotas sin cotización. G5/G6/G6a (detalle con
  cronograma, plan de cuotas) quedan bloqueados de verdad: requieren `debts.origin_transaction_id`/
  `installment_count` con una decisión de schema propia, más profunda que la de budgets/goals

### Agregado — Grupo familiar (Bloque J)

- `(app)/family`: lista de miembros + invitaciones pendientes; `family/invite` (generar
  código de 8 caracteres) + `/join` (aceptar, ruta hermana) — sin envío de email real (falta
  Edge Function + proveedor), sin QR todavía
- `family/permissions` (J4): private/household/custom por cuenta y categoría, selector de
  miembros para "custom" contra `visibility_grants` real
- `family/mirror/[memberId]` (J4b, modo espejo): `mirror_accounts`/`mirror_transactions`
  (`SECURITY DEFINER`, `can_see_as()` parametrizado por `viewer_id`, nunca amplía el acceso de
  quien mira)
- `transactions/[id]/split` (J5/J6): `split-shares.ts` con reparto igual y por porcentaje,
  exactos al centavo, el resto nunca se pierde. Solo "partes iguales" tiene UI — porcentaje/
  monto exacto necesitan un input por miembro no construido todavía
- `family/settle` (J7, **el needs_fx más grave**: un gasto compartido en USD sin cotización
  cambia quién le debe a quién): `computeNetBalances()` (con 6 tests) excluye shares sin
  `share_amount_base` del neto y declara el conteo excluido, nunca los cuenta como si valieran
  cero
- `family/compare` (J8, `ComparisonBars`): comparación real por categoría del último período
  cerrado, apoyada en `visibility_grants` — sin el opt-in mutuo explícito del diseño
- `family/activity` (J9): auditoría de altas/bajas de `visibility_grants`, quién se lo dio o
  sacó a quién
- Sacar a un miembro (J10) chequea `computeNetBalances`: si el neto de ese miembro no es cero,
  bloquea y manda primero a `/family/settle`
- `accept_invite(invite_code)` (`SECURITY DEFINER`, quien acepta todavía no es miembro) —
  ver corrección de schema arriba

### Agregado — Inversiones (Bloque I)

- **Decisión de arquitectura deliberada**: este módulo no pasa por Dexie/outbox — lee y
  escribe directo contra Supabase, mismo patrón que invitaciones y splits familiares. Cargar
  una operación de inversión no tiene el objetivo de 5 segundos de un gasto
- `(app)/investments` (I1/I2, `Donut`): activación del módulo, creación del primer
  portfolio, composición por clase de activo
- `PositionRow` (I3, objetivo duro: 8 posiciones heterogéneas legibles en 390px) +
  `computePositions()` (5 tests: acumula compras, prorratea costo base en venta parcial,
  cierra una posición vendida del todo), needs_fx
- `investments/[portfolioId]/trades/new` (I4-I6): un solo formulario cubre compra y venta,
  comisiones y fecha no se separaron a un paso propio
- `investments/[portfolioId]/instruments/new` (I7b): crear instrumento a mano cuando el
  picker no lo encuentra — símbolo, nombre, clase de activo, moneda, siempre clonado al
  household, nunca escribe una fila global
- `investments/allocation` (I9): `SplitBar` sin paleta de datos de marca
- I8 (reordenar posiciones con `DragRow`) no se construye: las posiciones son un agregado
  calculado de `trades`, no una lista con orden propio. I10 (`BenchmarkBars`) e I11 (XIRR)
  quedan bloqueados de verdad: requieren `benchmarks`/`benchmark_series` e
  `instrument_cashflows`, tablas que no se inventaron sin decisión de schema

### Agregado — Ajustes (Bloque K)

- `(app)/more/profile` (K2) — `household_members.display_name` no se sincroniza todavía: no
  hay policy que deje escribir su propia fila a un `member` común
- `(app)/more/settings` (K3): 4to slot del tab bar, día de cierre del período por household
  (solo owner/admin), moneda base. K3c (color de marca por household) diferido — no hay
  mecanismo de theming
- `(app)/more/tags` (K6): crear/renombrar/borrar tags y comercios
- `(app)/more/export` (K10) + `lib/export/export-household.ts`: backup JSON completo de lo
  local-first, con conteo real por tabla; no incluye lo que vive solo en Supabase (invites,
  shares, settlements, inversiones), declarado en pantalla
- `(app)/more/notifications` (K12): preferencias por tipo + suscripción push real (VAPID,
  `lib/push/subscribe.ts`), `push`/`notificationclick` en el service worker.
  `supabase/functions/send-push` escrita y **desplegada** con secrets VAPID configurados —
  sin disparador automático (cron/trigger) a propósito, encender un envío recurrente es una
  decisión de producto que no se tomó sola
- `(app)/more/about` (K13): licencia MIT mostrada directo
- K7 (reglas de auto-categorización), K9 (importador CSV de 3 pasos) diferidos: necesitan un
  motor de reglas contra transacciones nuevas y un wizard de mapping/duplicados propio,
  respectivamente — ninguno es una pantalla de ajustes suelta

### Agregado — PWA y marca

- `share_target` en el manifest (faltaba del todo): `action: /add`, `method: GET`, mapea
  `title`/`text`/`url` a la nota del borrador sin pisar lo que el usuario ya escribió
- Verificado en runtime (`next build && next start` + `curl`): `/serwist/sw.js` con 148
  entradas de precache (~5.2 MB), `/manifest.webmanifest` y `/offline` responden 200
- 5 íconos de `public/icons/` (`any`/`maskable`/`monochrome`, archivos distintos donde
  corresponde — declarar el mismo PNG en `any` y `maskable` hace que Android recorte el
  ícono), ícono de shortcut de "agregar gasto", 28 splash screens de iOS (`scripts/
  generate-splash-screens.mjs`, 14 dispositivos × esquema claro/oscuro) referenciados en
  `layout.tsx` — commiteados en `public/` en vez de generados en build, discrepancia menor
  con el criterio original, no bloquea nada

### Agregado — Preparación open source

- `LICENSE` (MIT) + `"license": "MIT"` en `package.json`
- `README.md` reescrito de cero — el anterior describía el paquete de diseño, no la app
  construida
- `docs/self-hosting.md`, `CONTRIBUTING.md`, `.env.example` con todas las env vars reales que
  usa el código (incluida `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, sumada a `src/env.ts`)
- `Dockerfile` + `docker-compose.yml` — sin `output: standalone` a propósito, porque
  `@serwist/turbopack` compila el service worker en runtime leyendo `src/app/sw.ts` de disco
  y necesita el árbol completo. No probado contra un build real (sin Docker en esta máquina)
- `lib/seed/demo-household.ts` revisado: sin datos personales, solo nombres de comercios
  reales uruguayos para realismo

### Agregado — Escritorio: sidebar completo y buscador flotante

- Un solo breakpoint de navegación (1024px, `DESKTOP_BREAKPOINT`/`SPLIT_BREAKPOINT` en
  `use-is-desktop.ts`) — antes el `Sidebar`/`TabBar` conmutaban en `md` (768px) mientras
  `useIsDesktop()` conmutaba en 1024px, dejando una banda 768-1023px donde se veía el chrome
  de escritorio pero `/transactions`/`/accounts` seguían abriendo el detalle como modal
- Shell fijo al viewport (`.app-shell`/`.app-shell-column`/`.app-shell-main` en `globals.css`,
  `height: 100dvh` + cadena de `min-height: 0`) — `<main>` pasa a ser el único contenedor de
  scroll de la app, en todos los anchos. Corrige que el sidebar se fuera con la página (no
  tenía `height`/`overflow` propios) y el doble scroll del virtualizador de `/transactions`
- `Sidebar` (`buildDesktopNav()`, nuevo, en `lib/nav/desktop-nav.ts`) pasa de mostrar los 4
  tabs del móvil a toda la navegación agrupada (Dinero/Personas/Sistema, misma taxonomía que
  `/more`), con match de activo por prefijo más largo (`activeNavId()`, con tests)
- `/transactions` y `/accounts` en escritorio: nuevo ancho de contenido por ruta
  (`content-width.ts`, `--content-max-width-wide` 1200px) — el layout de dos columnas vivía
  adentro de los 560px de ancho global, dejando ~76px para la lista. El split ahora arranca en
  1280px (`SPLIT_BREAKPOINT`), no 1024: a 1024 el sidebar + un panel de detalle legible no
  dejan lugar para una lista usable
- `/accounts` en escritorio (≥1024px) pasa a grilla de tarjetas; reorden por menú (subir/
  bajar) en vez de arrastre, que sigue siendo el único mecanismo en la lista móvil (`DragRow`
  asume índices 1-D, una grilla es 2-D)
- Buscador flotante (`Overlay.tsx`, primitiva nueva de diálogo con portal y foco atrapado;
  `search-overlay.tsx`; `lib/search/rank.ts` con normalización de acentos, con tests) —
  reemplaza la navegación a `/search` y el ⌘K de `command-palette.tsx` (borrado, unificado
  acá). Resultados de categoría/comercio llevan a `/transactions` ya filtrado
  (`?category=`/`?payee=`) en vez de a una lista sin filtrar

### Agregado — Categorías más usadas reales en la captura

- `lib/analytics/category-usage.ts` (nuevo, con tests): ranking por uso real —
  `countCategoryUsage()`/`rankCategoriesByUsage()`, ventana de 90 días con fallback a
  histórico completo si no hay suficiente actividad reciente para llenar el límite
- `use-frequent-categories.ts` deja de ser un stub que devolvía las primeras N por
  `sortOrder` — ahora usa el ranking real sobre las transacciones del household
- `CategoryStep.tsx` rediseñado: grilla de 6 burbujas (5 más usadas + "Otro", mismo patrón de
  burbuja sintética que `budgets/new` usa para "todo el hogar"). "Otro" abre un sheet con
  buscador, lista completa y «Crear "{nombre}"» — primera entrada de UI a
  `categoriesRepo.create()`, que hasta ahora tenía cero llamadores (`create-category.ts`,
  con tests, para los defaults y el chequeo de duplicado por nombre)
- Los chips rápidos de `AmountStep` pasan de 4 a 5 (con la misma fuente de ranking que
  `CategoryStep`) y de una fila con scroll horizontal a `flexWrap: wrap` — en escritorio
  desbordaban el ancho disponible sin scroll ni wrap visible

### Corregido — `/transactions/calendar` y `/accounts/resolve-fx` rotos por una intercepción de ruta

- `transactionsRepo.get()`/`accountsRepo.get()` devolvían `undefined` cuando no encontraban
  la fila — TanStack Query v5 no lo permite en un `queryFn` y tiraba "Query data cannot be
  undefined" en cualquier navegación a un id inexistente. Ahora normalizan a `null`
- La causa real del crash reportado: `calendar`/`resolve-fx` son hermanas estáticas de `[id]`
  bajo el mismo directorio que interceptan `@detail/(.)[id]` en `/transactions` y `/accounts`
  — cualquier navegación blanda (`router.push`/`Link`) hacia ahí desde dentro de esas rutas
  hace que el interceptor trate el segmento como si fuera un id de movimiento/cuenta, sin
  importar que exista una página estática con ese nombre. Es un comportamiento estructural de
  Next con intercepting routes, no algo que una página sombra pueda anular en navegación de
  cliente — los dos botones que llevan ahí ahora fuerzan una recarga completa
  (`window.location.href`) en vez de navegación de cliente
- `e2e/offline-no-duplicates.spec.ts`: el regex del toast no contemplaba
  `capture.savedOffline` ("Guardado en el teléfono..."), el mensaje real que muestra
  `CaptureFlow.doSave()` al guardar sin conexión — el test nunca veía el toast y fallaba
  siempre en ese punto, antes de llegar a la parte que decía cubrir

### Técnico

- **i18n**: paridad de claves verificada entre `es.json`/`en.json`/`pt.json` — 889 claves en
  cada uno, 0 faltantes en cualquier dirección. `react/jsx-no-literals` en 0 sobre todo
  `src/**` fuera de `dev/`
- **Accesibilidad**: auditoría de botones solo-ícono sin `aria-label` — 1 caso real corregido,
  el resto de ~30 ya estaba correcto. Sin verificar: axe-core real, VoiceOver/TalkBack en
  dispositivo físico, zoom de texto al 200% (necesitan navegador real)
- **Performance**: confirmado que ningún módulo apagado llega al cliente — la app navega con
  `router.push()` imperativo en todos lados, sin `next/link`, así que Next nunca prefetchea
  una ruta de módulo apagado. Sin N+1 real en los `Promise.all(...map(...))` revisados
  (siempre sobre colecciones chicas y acotadas). Un `toFixed(2)` sobre plata encontrado y
  corregido en `more/import/page.tsx` (pasa a `formatAmountCompact`)
- **Auditoría de seguridad final**: sin `service_role` en el bundle del cliente, sin secretos
  en archivos versionados, RLS de las tablas nuevas revisado a mano (`USING`+`WITH CHECK`
  pareados). Rate limiting no verificado (necesita infraestructura de servidor fuera de este
  repo). 50 mutaciones offline simultáneas no probadas con dos clientes reales — cubierto en
  cambio por `sync-worker.test.ts` (8 casos: inserts/updates/deletes, aislamiento de errores,
  el conflicto real)
- `tsconfig.json`, `eslint.config.mjs` ajustados; suite de Vitest y build verificados en verde
  a lo largo de toda la pasada
- Escritorio/buscador/categorías más usadas verificados aparte: `tsc --noEmit`, `eslint` y
  314 tests de Vitest en verde; los flujos de escritorio (sidebar, split de dos columnas,
  buscador, "Otro"/crear categoría) probados a mano en navegador a 1024/1280/1440px

### Pendiente

- Backend: Realtime (pull de cambios de otros miembros), registro de Background Sync en el
  service worker, cron diario de cotizaciones, disparador automático de push (presupuestos/
  recurrentes)
- Pantallas bloqueadas de verdad por falta de schema/decisión propia: E4 (tarjeta de
  crédito), G1/G3 (calendario y edición de recurrentes), G5/G6/G6a (detalle y cronograma de
  deudas), H7 (gasto en USD constantes), I8/I10/I11 (reorden de posiciones, benchmarks, XIRR)
- K7 (reglas de auto-categorización) y K9 (importador CSV) diferidos — motor de reglas y
  wizard de mapping/duplicados propios, no encajan como pantalla de ajustes suelta
- Sin verificar en dispositivo real: instalación de la PWA, VoiceOver/TalkBack, zoom de texto
  al 200%, captura por voz fuera de Chrome/Safari de escritorio
- `Dockerfile`/`docker-compose.yml` sin probar contra un build real (sin Docker en esta
  máquina, y no lo va a haber — ver `CLAUDE.md`)
- Falta una revisión manual completa de la app antes de considerar esta pasada cerrada

---

## [0.3.0] — 2026-07-28

### Corregido

#### Botones de Google/Apple en el onboarding con logo real

- `design-system/core/Icon.tsx`: sumados `google` (`GoogleLogoIcon`) y `apple`
  (`AppleLogoIcon`) de Phosphor — antes ambos botones de OAuth en
  `onboarding/page.tsx` usaban el ícono genérico de `mail`, sin distinguir un
  proveedor del otro

### Agregado

#### Versión de la app visible en el front

- `src/lib/version.ts` — única fuente de verdad, lee `version` directo de `package.json`
  (nada hardcodeado en un segundo lugar que se pueda desincronizar en el próximo bump)
- Expuesta en la metadata de `src/app/layout.tsx` (`generator`, `other["app-version"]`)
- Visible para el usuario como footer en "Más" (`(app)/mas/page.tsx` → ahora
  `(app)/more/page.tsx`), formato `PERZE v{version}`, se actualiza sola en cada bump

### Cambiado

#### Rutas de navegación traducidas al inglés

Todos los segmentos de URL bajo `src/app/` pasan de español a inglés — cambia el path, no
las pantallas ni los textos de la interfaz (que siguen en `next-intl`, ES/EN/PT):

| Antes                                   | Ahora                      |
| --------------------------------------- | -------------------------- |
| `/agregar`, `(.)agregar` (interceptada) | `/add`, `(.)add`           |
| `/cuentas`                              | `/accounts`                |
| `/cuentas/nueva`                        | `/accounts/new`            |
| `/cuentas/[id]/editar`                  | `/accounts/[id]/edit`      |
| `/cuentas/[id]/conciliar`               | `/accounts/[id]/reconcile` |
| `/cuentas/resolver-fx`                  | `/accounts/resolve-fx`     |
| `/movimientos`                          | `/transactions`            |
| `/movimientos/[id]/editar`              | `/transactions/[id]/edit`  |
| `/movimientos/calendario`               | `/transactions/calendar`   |
| `/mas`                                  | `/more`                    |
| `/monedas`                              | `/currencies`              |
| `/analisis`                             | `/analytics`               |
| `/buscar`                               | `/search`                  |
| `/onboarding/pais`                      | `/onboarding/country`      |
| `/onboarding/uso`                       | `/onboarding/usage`        |
| `/onboarding/cuenta`                    | `/onboarding/account`      |
| `/onboarding/exito`                     | `/onboarding/success`      |
| `/onboarding/completar`                 | `/onboarding/complete`     |
| `/onboarding/verificar`                 | `/onboarding/verify`       |

- También traducidos, aunque las pantallas todavía no existen: `/inversiones` →
  `/investments`, `/presupuestos` → `/budgets` (`FOURTH_TAB_ROUTE` en `(app)/layout.tsx`)
- Actualizados todos los `router.push`/`router.back` de las pantallas afectadas, el shortcut
  de la PWA en `manifest.webmanifest`, y los cuatro tests E2E (`page.goto`/`waitForURL`)

### Técnico

- `package.json` `0.2.0` → `0.3.0`
- Build, lint, suite de Vitest (116 tests) y los 4 E2E de Playwright verificados en verde
  después del rename de rutas

---

## [0.2.0] — 2026-07-28

Rediseño completo de la app contra `perze-design/` — nueva base de código, nuevo modelo de
datos, nuevo sistema de diseño. El MVP anterior (`[0.1.0]`/`[0.1.1]`) queda archivado en
`src/app-old/` (ignorado por git, no se toca ni se migra) y este changelog documenta la app
que lo reemplaza: PERZE, PWA de finanzas personales multi-cuenta, multi-moneda y multi-país.
Plan completo en [`docs/perze-plan-redesign-first-5-blocks.md`](docs/perze-plan-redesign-first-5-blocks.md).

Cubre las Fases 0 a 9 del plan — fundaciones, y los Bloques C, B, D, E y A en ese orden de
construcción (C primero porque sus componentes los consume todo el resto; A último porque es
el único bloque que se podía saltear con un household de demo mientras se construía todo lo
demás) — más el trabajo posterior de responsive, auditoría PWA, migración de íconos y tests E2E.

### Infraestructura y stack (Fase 0-1)

- Next.js 16 (App Router, Turbopack como bundler por defecto), TypeScript estricto
  (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`,
  `verbatimModuleSyntax`), Tailwind CSS v4 con `@theme inline`
- **Dexie.js** (IndexedDB) como persistencia local-first, detrás de una capa de repositorios
  (`lib/repos/*`) pensada para enchufar Supabase más adelante sin rediseñar pantallas
- TanStack Query v5 para estado de servidor/Dexie; Zustand solo para estado de UI efímera
  (scope activo, borrador de captura, estado del keypad, intensidad de animación) — nunca
  datos de dominio
- `next-intl` con ES rioplatense como idioma fuente, EN y PT (`messages/{es,en,pt}.json`);
  cero strings hardcodeadas en toda la app
- Zod v4 como fuente de tipos de validación; Serwist para el service worker; ESLint (no Biome)
  como único linter/formateador
- Vitest + Testing Library para unitarios, Playwright para E2E
- `src/app/globals.css`: tokens portados de `perze-design/PERZE-Design-System/tokens/`; DS
  dark-first (`:root` es oscuro, `.light` invierte) con `@custom-variant dark` para no pelear
  contra la convención por defecto de Tailwind
- `src/lib/motion/springs.ts`: las 4 curvas y 4 duraciones exactas del design system

### Núcleo de dominio (Fase 2)

- `lib/money/` — `Money = { amount: bigint; currency: CurrencyCode }`. Cero `number`, cero
  `parseFloat`, cero `toFixed` sobre montos; parser de expresiones del keypad
  (`1200+350*2`), redondeo bancario explícito, formateo vía `Intl.NumberFormat`
- `lib/fx/` — `convert()` con resolución en orden estricto: override manual > cotización del
  día > último valor conocido (`isStale`) > `pending`. Nunca cae a rate = 1. `needs_fx`
  completo, con ascenso `neutral → warning` a los 7 días sin resolver
- `lib/db/` — schema completo de Dexie (households, accounts, transactions, categories,
  payees, tags, fx_rates, outbox, meta), versionado, con IDs UUID v7 generados en el cliente
  antes de la mutación (idempotencia)
- `lib/repos/` — una interfaz por agregado (`AccountsRepo`, `TransactionsRepo`, …); ninguna
  pantalla toca Dexie directo
- `lib/offline/outbox.ts` — cola de mutaciones + `createOptimisticMutation()`, lista para
  cuando exista un backend real que la drene
- `lib/seed/demo-household.ts` — household de demo (5 cuentas, incluida una en USD distinta a
  la moneda base, ~40 movimientos verosímiles en UYU/USD/ARS) accesible desde "Probar con
  datos de ejemplo" en el onboarding

### Sistema de diseño (Fase 3)

Portado desde `perze-design/PERZE-Design-System/` a `src/design-system/{core,money,finance,
nav,feedback,charts}/` con inline styles sobre CSS vars (fidelidad 1:1, sin traducir a clases
de Tailwind dentro del DS). Componentes: `Button`, `Card`, `Chip`, `Input`, `ListRow`,
`OtpInput`, `ProgressSteps`, `ResultGroup`, `SegmentedControl`, `Sheet`, `StatusBadge`,
`Switch`, `DismissibleNotice`; `Amount`, `AmountScrubber`, `CurrencyChip`, `FxEditor`,
`Keypad`, `PinKeypad`, `PrivacyBlur`; `AccountCarousel`, `AccountRow`, `BudgetRing`,
`CategoryBubble`, `DateStrip`, `GroupCard`, `InsightCard`, `InstitutionTile`, `OptionCard`,
`ProgressBar`, `RateRow`, `ResolutionChain`, `SplitBar`, `StatTile`, `TransactionRow`;
`EmptyState`, `ErrorState`, `OfflineBanner`, `Skeleton`/`SkeletonRow`, `UndoToast`;
`BarChart`, `LineChart`, `SeriesLegend`, `Sparkline`.

- Selección por **superficie** como default (segmentados, día activo, cuenta activa,
  categoría activa); el relleno violeta reservado para chip activo, tab activo y switch
  encendido — corregido en `SegmentedControl`, `CategoryBubble`, `DateStrip`,
  `AccountCarousel` y el slider de `FxEditor`, que originalmente gastaban el violeta sin ser
  la acción primaria de la pantalla
- `Amount` recibe `Money` (bigint + moneda), no `number` — único lugar de la app que formatea
  plata
- `aria-checked` agregado a `SegmentedControl` (accesibilidad real, no cosmética)
- `ScopeSwitcher` eliminado (quedó como alias trivial de `SegmentedControl`)
- Primitivas de motion en `components/motion/`: `Pressable` (scale 0.96 + haptic 8 ms),
  `CountUp` (odómetro 400 ms), `StaggerList`, `MorphButton` (botón → círculo → check),
  `useHaptics()`, `useMotionIntensity()` (completa/reducida/mínima + `prefers-reduced-motion`)
- Referencia viva en `/dev/components` (todos los estados de cada componente) y `/dev/tokens`

### Bloque C — Captura rápida (Fase 5)

- Ruta interceptada `/(app)/@modal/(.)agregar` con URL propia y back nativo; acceso directo
  por `/agregar` también funciona (shortcut de la PWA, share target)
- C1: monto con `Keypad` de pantalla completa + fila de categorías frecuentes **sobre** el
  keypad — el camino feliz baja a 2 taps (monto + categoría frecuente guarda directo, sin
  pasar por la grilla de categorías ni un botón "Guardar")
- C2: grid de burbujas de categoría como fallback, no camino principal
- C3: detalles en sheet (cuenta, fecha, comercio, nota, tags, modo ráfaga) — todo con default,
  nada obligatorio
- C5/C6: ingreso y transferencia (entre monedas partida en dos pasos: salida en pantalla,
  entrada confirmada en sheet; nunca cuenta como gasto ni ingreso)
- C7: guardado y deshacer en 4 frames, ≤700 ms, interactivo desde el frame 1
- C8: modo ráfaga con `Switch` real y contador, para cargar varios gastos sin volver a home
- C9: captura por voz (Web Speech API, parser rioplatense, todo editable antes de confirmar)
- C11: los tres badges — pendiente de sincronizar, sin conversión (`needs_fx`), rechazado —
  ninguno cancela el guardado
- **Invariante duro**: guardar no puede fallar. Sin red o sin tipo de cambio disponible, el
  movimiento se guarda igual (`needs_fx`); no existe el estado "no se guardó", solo "no se subió"
- Defaults inteligentes: cuenta más usada en la categoría con fallback a la última,
  frecuentes ponderadas por hora/día, comercio autocompletado desde `payees`

### Bloque B — Home y navegación (Fase 6)

- Home (B1) en sus variantes por flags ortogonales (monedas > 1, miembros > 1, módulos
  activos): hero de una cifra (patrimonio neto, con delta y sparkline) → tira de cuentas con
  snap → estado del mes → una insight card → últimos 5 movimientos
- Estados vacío, skeleton, offline con contador, scope abierto
- Tab bar con FAB central y regla del cuarto slot elegible (Análisis por default) — la
  navegación nunca se reconfigura sola
- Búsqueda global (`/buscar`, B8) agrupada por movimientos, cuentas, categorías y comercios

### Bloque D — Movimientos (Fase 7)

- Lista agrupada por día, headers sticky, resumen del período, virtualizada
  (`@tanstack/react-virtual`)
- Swipe para editar/borrar con deshacer de 5 s (equivalente por tap en el detalle)
- Filtros en bottom sheet con contador de resultados en vivo; calendario del mes con total
  por día; selección múltiple
- Sin un solo separador de fila ni borde de caja: densidad resuelta con espaciado y
  tipografía. Gastos en tinta neutra; el aqua reservado solo para ingresos; transferencias
  marcadas "no suma al total"
- Detalle de movimiento con el rate de cambio usado, su fuente y badge `needs_fx` cuando
  corresponde

### Bloque E — Cuentas y monedas (Fase 8)

- Lista de cuentas agrupada por moneda con subtotales; detalle con evolución del saldo a 90
  días; nueve tipos de cuenta con campos condicionales (incluye tarjeta de crédito: ciclo,
  cierre, vencimiento, proyección)
- Conciliación de saldo; monedas y tipos de cambio por par (proveedor, cotización preferida,
  override manual con vigencia, histórico)
- Resolución en lote de tipos de cambio pendientes (`/cuentas/resolver-fx`), la vista que
  cierra el estado `needs_fx`
- Estados: sin cuentas, rate viejo, API caída — nunca bloquean la pantalla

### Bloque A — Onboarding y auth (Fase 9)

- Camino crítico recortado: auth → país → uso (define si el grupo familiar arranca
  encendido) → primera cuenta → éxito → primer gasto. Google/Apple como camino visualmente
  principal (simulados, sin backend real todavía), magic link como alternativa
- Saldo inicial de la cuenta e instalación de la PWA se piden **después** del primer gasto,
  nunca antes — el primer contacto real con el keypad es el gasto, no un formulario
- Abandono a mitad de camino: al volver, entra directo a un home vacío con cuenta "Efectivo"
  por default; el onboarding no se repite
- Al terminar: household + primera cuenta con saldo inicial + plantilla de categorías Básica,
  todo en una sola transacción de Dexie
- Atajo "Probar con datos de ejemplo" para construir B/D/E antes de tener el flujo completo

### Responsive — tablet y desktop

- Navegación: `Sidebar` fijo a partir de `md`, reemplaza la `TabBar` inferior (mismos tabs,
  mismo handler)
- Contenido en una sola columna centrada (`--content-max-width`) en cualquier tamaño de
  pantalla — nunca multi-columna
- `ScreenShell` para las rutas standalone (onboarding, `/agregar` sin modal); `Sheet` capado a
  `position: relative` de su contenedor para no desbordar en pantallas grandes

### PWA — auditoría de instalación

- Service worker migrado de `@serwist/next` (nunca generaba `sw.js` real bajo Turbopack) a
  `@serwist/turbopack` (`createSerwistRoute` en `src/app/serwist/[path]/route.ts`), con
  `defaultCache` + fallback de navegación a `/offline`
- Registro manual del service worker (`ServiceWorkerRegister`, Serwist no lo inyecta solo a
  diferencia de `next-pwa`)
- Assets de marca completos desde `perze-brand/`: íconos `any`/`maskable`/`monochrome`,
  splash screens de iOS generados por dispositivo (`scripts/generate-splash-screens.mjs`,
  cubre el catálogo vigente de iPhone/iPad), `apple-touch-startup-image` vía Metadata API
- `manifest.webmanifest`: sin lock de orientación portrait, shortcut "Cargar un gasto" con
  ícono propio (`scripts/generate-shortcut-icon.mjs`, ícono de la app + insignia violeta con
  "+"), `metadataBase` configurado para que las URLs de `og:image` resuelvan en producción

### Migración de íconos: Lucide → Phosphor

- `design-system/core/Icon.tsx` migrado íntegro de `lucide-react` a `@phosphor-icons/react`
  (variante `/dist/ssr` para no forzar `"use client"` en las pantallas que lo consumen desde
  Server Components), preservando la API pública (`IconName`, props de `Icon`)
- Ícono propio para cuenta corriente (`bank`), distinto de caja de ahorro (`piggy-bank`) —
  antes ambos compartían el mismo glifo genérico y se veían igual en la lista de cuentas y en
  el picker de cuenta de la captura
- `lucide-react` eliminado por completo del `package.json`; los toasts de `sonner.tsx`
  migrados a sus equivalentes Phosphor; borrados los componentes de `shadcn/ui` que quedaron
  sin uso (`sheet`, `command`, `select`, `dialog`, `dropdown-menu`) por ser la única otra
  fuente de imports de Lucide en el repo

### Testing

- 4 tests E2E (Playwright, viewport mobile 390×844): gasto en 2 taps con cronómetro, gasto en
  moneda extranjera sin cotización disponible (`needs_fx`), 3 gastos con la red cortada y
  reconexión sin duplicados, onboarding completo → primer gasto en menos de 90 s
- Suite de Vitest existente (dominio, repos, componentes) manteniendo cobertura sobre
  `lib/money`, `lib/fx` y sus fallbacks, y la máquina de estados del borrador de captura

### Pendiente

- Backend real (Supabase: Postgres, Auth, Storage, Realtime, Edge Functions) — hoy todo es
  local-first sobre Dexie
- Bloques F en adelante (Presupuestos, Metas, Recurrentes, Deudas, Inversiones, Grupo
  familiar) y features diferidas de captura (C4 completo, C10 foto de ticket)
- Ajustes / Importar-Exportar / Acerca de siguen como stubs
- `src/app-old/` (MVP `[0.1.0]`/`[0.1.1]`) sigue en el repo, ignorado por git, pendiente de
  borrado definitivo al cerrar el bloque A original del plan

---

## [0.1.1] — 2026-05-30

Resuelve los cuatro ítems pendientes de la Fase 0 identificados en la revisión de código.

### Corregido

#### PWA — íconos PNG generados correctamente

- Generados `icon-192.png`, `icon-512.png`, `icon-192-maskable.png`, `icon-512-maskable.png` a partir del SVG existente con `sharp`
- El ícono maskable incluye fondo esmeralda con 10 % de safe-zone (contenido al 80 %) según la especificación W3C
- `manifest.webmanifest` actualizado: 4 entradas separadas con `purpose` correcto (`"any"` y `"maskable"` como entradas distintas)
- El PWA ahora puede instalarse correctamente en Android/Chrome

#### Auth — contraseñas hasheadas en lugar de texto plano

- Introducido `src/lib/hash.ts` con hash FNV-1a 32-bit + salt de aplicación, sincrónico y sin dependencias externas
- `auth-store` actualizado: el campo `_passwordHash` reemplaza a `_password`; ninguna contraseña en texto plano se persiste en localStorage
- Login, registro y reset de contraseña actualizados para comparar/guardar el hash
- `partialize` explícito en el persist documenta qué se almacena; los hashes de contraseña se almacenan (para permitir login tras recarga) pero nunca el texto plano
- Nota: sigue siendo mock — la autenticación real con Supabase Auth se implementa en Fase 6

#### `formatMoney` — negativos con signo correcto

- `src/lib/money.ts`: separa el signo antes de formatear con `Math.abs(amount)`, produciendo `-$1.200` en lugar de `$-1.200`
- Comportamiento ahora consistente con `formatCompact` que ya lo manejaba correctamente

#### Validación en mutaciones del store de transacciones

- Creado `src/lib/schemas.ts` con `TransactionSchema` (Zod) como única fuente de verdad para la estructura de una transacción
- `transactions-store` actualizado: `addTransaction` y `updateTransaction` validan con Zod antes de persistir; retornan `{ success, error? }` en lugar de `void`/`Transaction`
- `transaction-sheet.tsx` actualizado para manejar los nuevos tipos de retorno
- También corregido el bug BUG-M2: `getRecentTransactions` ahora ordena por `t.date` (fecha real de la transacción) en lugar de `createdAt`

### Técnico

- Instalado `sharp@0.34.5` como devDependency para generación de íconos
- Script de generación de íconos en `/tmp/gen-icons.mjs` (puede incorporarse a `postinstall` en el futuro)

---

## [0.1.0] — 2026-05-30

Primera versión funcional de la app. MVP completo con todas las secciones principales, diseño fintech premium, soporte multi-moneda/multi-país e integración con IA de Gemini.

### Infraestructura y stack

- Scaffold con **Next.js 16.2** (App Router, Turbopack en dev, webpack en build)
- **Tailwind v4** con sistema `@theme inline` y variables OKLCH
- **shadcn/ui** inicializado y customizado: button, card, input, select, sheet, dialog, tabs, switch, dropdown, badge, avatar, calendar, command, popover, skeleton, sonner, progress, scroll-area, tooltip
- **Zustand 5** con `persist` middleware a localStorage para todos los stores
- **TypeScript** estricto en todo el proyecto
- **pnpm** como package manager
- **PWA** via Serwist (service worker, manifest, soporte offline)
- Fuente **Outfit** (Google Fonts) para toda la UI; Geist Mono para código

### Sistema de diseño

- Tema **claro/oscuro** con toggle y soporte de preferencia del sistema
- **5 colores de acento** configurables: esmeralda (default), violeta, azul, rosa, ámbar
- Acento aplicado vía clases CSS en el `<html>` por el `Providers` component
- Fondo dark: azul-gris profundo `oklch(0.095 0.018 265)` (no negro puro)
- Fuente Outfit cargada correctamente vía variable CSS `--font-outfit` (corrige bug de referencia circular del scaffold)
- Colores semánticos por tipo de transacción: `--income` (esmeralda), `--expense` (rojo), `--investment` (azul)
- `suppressHydrationWarning` en `<html>` y `<body>` para compatibilidad con extensiones de browser
- `dark accent-emerald` como clases SSR por defecto en el `<html>` para evitar flash de tema incorrecto

### Modelo de datos (`src/lib/types.ts`)

- `Currency` — código, nombre, símbolo, decimales. Defaults: USD, ARS, UYU, EUR
- `Country` — código, nombre, emoji bandera, monedas habilitadas. Defaults: Argentina (AR), Uruguay (UY)
- `ExchangeRate` — cotización relativa a USD como pivote (carga manual, arquitectura lista para API)
- `Category` — id, nombre, ícono (lucide), tipo, color. 22 categorías default (ingresos, gastos, inversiones)
- `Transaction` — id, tipo (income/expense/investment), monto, moneda, país, categoría, fecha, descripción, notas, source (manual/ai-receipt), createdAt
- `User` (mock) — id, nombre, email, createdAt
- `AccentColor` — union type de 5 acentos
- `Theme` — "light" | "dark" | "system"

### Stores Zustand (`src/stores/`)

- **`auth-store`** — autenticación mock local: register, login, logout, requestPasswordReset, resetPassword, updateProfile. Usuarios y sesión persistidos en localStorage (mock únicamente, no para producción)
- **`settings-store`** — moneda de visualización, tema, acento, lista de monedas y países configurados
- **`rates-store`** — tasas de cambio manuales con upsert por código de moneda
- **`categories-store`** — CRUD de categorías con seed de las 22 categorías default
- **`transactions-store`** — CRUD de movimientos con `crypto.randomUUID()` para IDs y `getRecentTransactions`
- **`analysis-store`** — análisis IA persistido: análisis actual + historial de hasta 10 análisis anteriores con fecha y snapshot de datos

### Utilidades (`src/lib/`)

- **`money.ts`** — `formatMoney` (Intl.NumberFormat por locale), `convertAmount` (conversión via pivote USD, retorna null si falta la tasa), `formatCompact` (sufijos K/M/B), `getCurrencyDisplay`
- **`aggregations.ts`** — `filterTransactions` (7 criterios), `computeTotals` (net = income - expenses - investments), `groupByMonth`, `groupByCategory`, `groupByCountry`

### Autenticación (`src/app/(auth)/`)

Layout con panel split en desktop: izquierda con branding/gradiente, derecha con el formulario.

- **`/login`** — email + contraseña, link a recuperar, redirección post-login
- **`/registro`** — nombre, email, contraseña, confirmación, redirección post-registro
- **`/recuperar`** — ingreso de email, mensaje neutral de confirmación
- **`/restablecer`** — nueva contraseña + confirmación, email prellenado por query param

Todas las páginas usan react-hook-form + Zod para validación. El logo se oculta en desktop donde ya aparece en el panel izquierdo.

### App layout (`src/app/(app)/layout.tsx`)

- Guard de autenticación con `useEffect` post-hidratación (evita redirect race con Zustand persist)
- Spinner de carga durante la ventana de hidratación (nav siempre visible)
- `<BottomNav />` renderizado incondicionalmente para que aparezca en todas las rutas

### Bottom navigation (`src/components/bottom-nav.tsx`)

- 4 items + botón central: Inicio · Movimientos · **+** · Análisis · Ajustes
- Indicador de ítem activo: barra de 3px sobre el ícono en color acento
- Botón central (+): círculo con glow de acento, navega a `/movimientos?new=true`
- Fondo con `backdropFilter: blur` y sombra ascendente para distinguirse del contenido
- `safe-area-inset-bottom` para iOS

### Dashboard (`/`)

- Saludo con hora del día + nombre del usuario; fecha en español
- Selector de período: Este mes / 3 meses / Este año
- **Hero card**: balance neto en grande (text-5xl), mini-stats (ingresos/gastos/inversiones), selector de moneda de visualización, patrón de puntos decorativo
- Breakdown **Por país**: tarjetas scrollables con bandera, nombre y balance neto por país (net = income - expenses - investments)
- **Gráfico de últimos 6 meses**: BarChart de Recharts con 3 barras por mes (ingresos/gastos/inversiones), leyenda, tooltip customizado
- **Movimientos recientes**: últimos 5 ordenados por fecha, con ícono de categoría, descripción, fecha en español y monto con signo/color por tipo
- **Acciones rápidas**: 3 cards (Nuevo gasto / Nuevo ingreso / Nueva inversión) con colores semánticos
- Estado vacío con CTA cuando no hay transacciones

### Movimientos (`/movimientos`)

- Lista agrupada por fecha con headers ("Hoy", "Ayer", nombre del día, fecha completa)
- **Pills de filtro rápido por tipo** sobre el listado: Todos / Gastos / Ingresos / Inversiones (con colores semánticos en activo)
- **Filter sheet** (desliza desde abajo): búsqueda por texto, país (con bandera), moneda (con símbolo), categoría, rango de fechas
- Selects del filtro con triggers customizados que muestran el valor legible ("Todos" cuando no hay selección, bandera+nombre para países, símbolo+código para monedas)
- **Chips de filtros activos** debajo del header, cada uno eliminable individualmente
- Contador de movimientos filtrados en el header
- Cada item: ícono de categoría en círculo coloreado, descripción + categoría, monto con signo y color, código de moneda y bandera del país
- Menú contextual por item: editar o eliminar con confirmación
- **Transaction Sheet** para alta/edición:
  - Tabs de tipo (Gasto/Ingreso/Inversión) con colores
  - Selector de moneda con símbolo en acento + código
  - Selector de país con emoji bandera + código
  - Input de monto en grande con símbolo de moneda
  - Grid visual de selección de categoría (4 columnas, íconos coloreados)
  - Date picker via Calendar + Popover
  - Campo de descripción y notas opcionales
  - Confirmación antes de eliminar en modo edición
  - Source `"ai-receipt"` para movimientos cargados desde análisis de ticket

### Inversiones (`/inversiones`)

- Hero card con total invertido en moneda de visualización
- Barra de distribución horizontal por categoría (segmentos proporcionales)
- Lista de categorías con barra de progreso individual y porcentaje
- Últimos 5 movimientos de tipo inversión
- Estado vacío con link a agregar inversión
- FAB en esquina inferior derecha para nuevo movimiento de tipo inversión

### Análisis IA (`/analisis`)

- Selector de período: Este mes / 3 meses / Todo
- Mini stats del período (ingresos/gastos/inversiones) en el header
- Botón "Generar análisis" / "Regenerar análisis"
- **Health score ring**: SVG circular con color según puntuación (≥81 verde, ≥61 teal, ≥41 ámbar, <41 rojo)
- Resumen ejecutivo del análisis
- Cards de oportunidad de ahorro
- **Alertas** con severity (high=rojo, medium=ámbar, low=verde)
- **Observaciones** por categoría con tipo (positive/warning/critical/info)
- **Sugerencias** con prioridad y acción concreta, borde de color por prioridad
- Timestamp del análisis generado
- **Historial** colapsable: hasta 10 análisis anteriores, cada uno expandible con score, resumen y primeras 2 sugerencias. Eliminación individual o total.
- Card feature "Escanear ticket" con link a `/escanear`
- Manejo de errores específico por tipo: quota agotada, API key inválida, modelo no disponible

### Escanear ticket (`/escanear`)

- Input de imagen con `capture="environment"` para cámara del dispositivo
- Preview de la imagen seleccionada con opción de cambiar
- Botón "Analizar con IA" deshabilitado hasta seleccionar imagen, con spinner durante análisis
- Resultado: comercio, confianza (badge verde/amarillo/rojo), fecha, moneda, tabla de items, subtotal/IVA/total
- Botón "Guardar como gasto" → abre TransactionSheet prellenado con datos del ticket
- Manejo de error cuando no hay API key (con link a Configuración)

### Configuración (`/configuracion`)

- **Perfil**: avatar con iniciales, edición de nombre inline, email, botón de logout
- **Apariencia**: selector de tema (3 botones), 5 círculos de color de acento, selector de moneda de visualización
- **Tipos de cambio**: lista de monedas con input de tasa por USD, timestamp de última actualización, tip específico para ARS (dólar blue)
- **Monedas configuradas**: lista con símbolo, badge "en uso", eliminar (con validación de uso activo), dialog para agregar nueva moneda
- **Países configurados**: lista con bandera, nombre, badges de monedas habilitadas, eliminar, dialog para agregar nuevo país

### API routes (`src/app/api/ai/`)

- **`/api/ai/insights`** (POST) — agrega summary financiero → Gemini 2.5 Flash → schema Zod `InsightsSchema` → respuesta estructurada (healthScore, observations, suggestions, alerts, savingsOpportunity)
- **`/api/ai/scan-receipt`** (POST, multipart) — imagen en base64 → Gemini 2.5 Flash Vision → schema Zod `ReceiptSchema` → merchant, date, currency, total, items[], category, confidence
- Manejo de errores diferenciado: quota (429), API key inválida (401), modelo no disponible (503)
- API key solo en servidor (`GEMINI_API_KEY` en `.env.local`)

### PWA

- `public/manifest.webmanifest` — nombre, short_name, start_url, display standalone, orientación portrait
- Service worker generado por Serwist en build (`pnpm build --webpack`)
- SW deshabilitado en desarrollo (evita conflicto con Turbopack)
- `turbopack: {}` en next.config.ts para silenciar advertencia en dev
- Meta `appleWebApp` para instalación en iOS
- Viewport `viewportFit: "cover"` para soporte de notch

### Fixes y ajustes iterativos (post-MVP)

- Corregido bug de referencia circular de fuente (`--font-sans: var(--font-sans)` → `var(--font-outfit)`)
- Corregido enrutamiento: eliminado `src/app/page.tsx` que impedía que `(app)/layout.tsx` aplicara al root `/` y ocultaba el BottomNav en el dashboard
- Corregido bug de hidratación Zustand: guard de auth con estado `hydrated` antes de redirigir
- Corregida inconsistencia en neto por país: `income - expenses - investments` (inversiones también son salida de efectivo)
- Eliminado FAB redundante de la página de movimientos (el botón + del BottomNav cumple la misma función)
- Corregido modelo de Gemini: `gemini-2.0-flash-exp` (deprecado) → `gemini-2.5-flash` (disponible con la API key configurada)
- Corregido `__all__` visible en selects de filtros: triggers customizados con display legible
- Agregadas pills de filtro rápido por tipo directamente sobre el listado de movimientos
- Análisis IA persistido en `analysis-store` con historial de hasta 10 análisis anteriores
- Inversiones incluidas en el gráfico de 6 meses del dashboard (tercera barra)

### Conocido y pendiente (ver `docs/plan-next-steps.md`)

- Contraseñas en texto plano en localStorage (mock — no usar en producción)
- Íconos PNG del PWA no generados (solo existe SVG; falla la instalación en Android)
- Rutas de IA sin autenticación (cualquiera puede consumir la cuota de Gemini)
- `formatMoney` produce `$-1.200` en negativos en lugar de `-$1.200`
- `useMemo` con `Date` inestables en el dashboard (memoización se invalida en cada render)
- Pérdida de datos al cerrar el sheet sin guardar (sin confirmación de descarte)

---

*Para el plan completo de próximas versiones ver [`docs/plan-next-steps.md`](docs/plan-next-steps.md).*
