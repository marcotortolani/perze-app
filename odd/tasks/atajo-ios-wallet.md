# Atajo de iOS: gastos de Apple Pay automáticos

Tarjeta #089 (https://trello.com/c/RbTBkd68). Un pago con Apple Pay/Wallet en iPhone dispara una automatización de Atajos que hace POST a la instancia con un token personal; el gasto entra como borrador en "Por revisar" con la cuenta mapeada a esa tarjeta y llega un push.
Rama: `ticket-89-feat-perze-atajo-de-ios-gastos-de-apple`. Plan aprobado por Marco en la tarjeta (L3).

## Specs

- S1 Token personal: tabla `public.capture_tokens` (`id`, `profile_id`, `household_id`, `token_hash` = sha256 hex, único; `default_account_id`; `created_at`, `last_used_at`, `revoked_at`). Solo se guarda el hash. Un token activo por (perfil, hogar). RLS: el dueño ve sus filas; nadie inserta/actualiza directo. RPC `create_capture_token(p_household_id uuid, p_default_account_id uuid) RETURNS text` (authenticated; miembro activo; cuenta del hogar, no archivada/borrada; revoca el anterior; devuelve el token en claro una sola vez, prefijo `perze_`) y `revoke_capture_token(p_household_id uuid) RETURNS void`.
- S2 Mapeo tarjeta de Wallet → cuenta: tabla `public.wallet_card_accounts` (`id`, `household_id`, `card_name`, `account_id`, `created_by`, `created_at`), único por (`household_id`, `lower(btrim(card_name))`). RLS: miembros activos del hogar leen, crean y borran; la cuenta debe ser del mismo hogar.
- S3 RPC `capture_wallet_expense(p_token text, p_merchant text, p_amount text, p_card text, p_occurred_at timestamptz) RETURNS uuid` (SECURITY DEFINER, GRANT a `anon` y `authenticated`): token inválido/revocado/miembro inactivo → error `28000`; `p_amount` es decimal normalizado (`^[0-9]+(\.[0-9]+)?$`) y se pasa a unidades mínimas con los decimales de la moneda de la cuenta; ≤ 0, mal formado o fuera de rango → `22023`. Dueño del token debe ser owner/admin/member (viewer → `28000`); la cuenta debe ser visible para él (`can_see_as`), viva y no archivada; sin cuenta usable → `P0002`. Cuenta = mapeo de `p_card` (sin mayúsculas/espacios de borde, cuenta viva) o la `default_account_id` del token. Inserta `transactions` `kind='expense'`, `status='draft'`, `source='shortcut'`, descripción = comercio, `created_by` = dueño del token, FX igual que una carga normal (identity si la cuenta está en la moneda base, si no `pending` sin rate). Actualiza `last_used_at`.
- S4 Push "entró un gasto": kind nuevo `draft_received` (household) en `send-push`, columna `notification_preferences.draft_received boolean NOT NULL DEFAULT true`, envío a `profileIds = [dueño del token]` vía `net.http_post` como el resto (`url` `/transactions/review`), y toggle en `more/notifications`.
- S5 Endpoint `POST /api/capture/wallet` con `Authorization: Bearer <token>` y JSON `{ merchant, amount, card?, date? }`. `amount` llega como lo entrega Wallet (ej. `$1.234,56`, `US$12.50`, `12,5 €`) y se normaliza en TS a decimal antes de la RPC. Respuestas: 201 `{ id }`; 401 `UNAUTHENTICATED` (sin token o token inválido); 400 `INVALID_JSON` / `PARAMS_INVALIDOS`; 422 `INVALID_AMOUNT`; 409 `NO_ACCOUNT` (`P0002`); 500 `INTERNAL_ERROR`. `Cache-Control: no-store`.
- S6 Página `more/wallet-shortcut` (fila en "Más"): generar/revocar token (se muestra una vez, con copiar), URL del endpoint de esta instancia, cuenta por defecto, mapeo tarjeta→cuenta (agregar/quitar), guía paso a paso para la automatización "Transacción" de Wallet (Atajos → Automatización → Wallet → elegir tarjetas → "Obtener contenido de URL" POST con encabezado y cuerpo JSON `merchant`/`amount`/`card`), botón de atajo descargable cuando haya link de iCloud. Textos en ES/EN/PT.
- S7 Alcance: "**No:** Android/Google Pay (una PWA no lee notificaciones de otras apps)."
- S8 Migración en `supabase/migrations/` con rollback explicado y fila en `supabase/MIGRACIONES.md`; la aplica Marco en producción. Build, lint, tipos y tests en verde; capturas mobile (375×812) y desktop (1440×900).

## Tasks

- T1 S1-S4, S8 — migración + pgTAP + `send-push` + MIGRACIONES.md (worker) — commit: 27c6aa4; pgTAP sin correr (sin link a TEST)
- T2 S5 — endpoint + normalizador de monto + tests (worker) — commit: 675681f
- T3 S4 (toggle), S6 — página, repo, i18n, fila en Más (worker) — commit: d593663 (v0.61.0)
- T4 S8 — checks, verificación, revisión, PR — pendiente

## Log

- L1 (tarjeta, verbatim): "En iPhone, pagar con Apple Pay/Wallet y que el gasto aparezca solo en "Por revisar", con la cuenta mapeada a esa tarjeta." Alcance: "**Sí:** atajo descargable, guía paso a paso dentro de la app, mapeo tarjeta de Wallet → cuenta de PERZE, notificación push "entró un gasto"." Criterios: "Probado en un iPhone real con datos de ejemplo (lo prueba Marco)", "Guía con capturas; textos en ES/EN/PT", "Build, lint, tipos y tests en verde".
- L2 Plan propuesto (corrida anterior): tabla de tokens hasheados, tabla de mapeo tarjeta→cuenta, `POST /api/capture/wallet` con Bearer y push con o sin dependencia nueva; campos de Wallet: comercio, monto y nombre de tarjeta, monto como texto parseado en el servidor.
- L3 Marco (verbatim): "OK"
- L4 Decisiones técnicas (parent): sin secret key en Next (CLAUDE.md): el endpoint usa el cliente con publishable key y la RPC SECURITY DEFINER valida el hash; push por `net.http_post` a `send-push` desde la RPC (patrón existente, sin dependencia nueva). Tarjeta sin mapeo → cuenta por defecto del token (el borrador se revisa igual). El monto se registra en la moneda de la cuenta tal cual llega. El `.shortcut` firmado solo se genera desde un iPhone (link de iCloud): la página muestra el botón si hay link configurado; la guía manual cubre el caso sin link.
- L5 Sin humano en la corrida: entrega `feature-branch-chain` (commits por unidad en esta rama, un PR).
- L6 Verificación independiente (gentle-ai-verify): S2, S4, S7 pass; S1/S3/S5/S6/S8 fail: viewer podía crear token y capturar; FKs bloqueaban la purga; sin chequeo de visibilidad de cuenta; normalizador aceptaba montos inválidos (`−12,50`, `1e3`); fixture pgTAP con un solo owner; revocar sin cuentas; overflow bigint. Corregido por worker (S3 y S5 actualizados: `28000` viewer, `P0002`/409 `NO_ACCOUNT`). Capturas reales de iPhone pendientes (las hace Marco al probar); la guía usa ilustraciones SVG.
- L7 Tamaño: ~2000 líneas en una rama; se entrega en un PR (pedido de la tarjeta: un PR por tarjeta).
