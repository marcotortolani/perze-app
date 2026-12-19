# Token personal y endpoint de captura

Tarjeta #088 (https://trello.com/c/n6b30kaE). Algo externo (atajo de iOS, script, MCP) crea borradores en PERZE con un token personal: solo escritura de borradores, revocable, sin sesión.
Rama: `ticket-88-feat-perze-token-personal-y-endpoint-de`. Plan aprobado por Marco en la tarjeta ("OK, va de la mano con ticket #89").

## Specs

- S1 "tabla de tokens (hash, nunca en claro)": `capture_tokens` (la del #089, un token activo por perfil y hogar, con cuenta por defecto) guarda solo el hash sha256 del token; el token en claro se muestra una sola vez al crearlo. Sin prefijo ni nombre.
- S2 "`POST /api/capture` (monto, moneda, comercio, fecha, cuenta opcional) que crea un borrador": crea un movimiento `status = 'draft'` en el hogar del token, a nombre del dueño del token. Sin cuenta: la `default_account_id` del token si es de esa moneda; si no, la última usada en esa moneda.
- S3 "Token revocado → 401; token de otro household no puede escribir".
- S4 "rate limit": 30 capturas por minuto por token, ventana fija con lock de fila (columnas `window_started_at`/`window_count` en `capture_tokens`).
- S5 "UI de tokens": una sola, la del #089 en Más › Atajo de Apple Pay (crear con cuenta por defecto, revocar). No hay sección de tokens en Más › Seguridad ni tokens con nombre.
- S6 "No: lectura de datos con el token; el atajo en sí."
- S7 "Tests del endpoint (válido, inválido, revocado, payload malo)". "Build, lint, tipos y tests en verde". Migración en `supabase/migrations/` con rollback, registrada en `supabase/MIGRACIONES.md`.

## Tasks

- T1 S1-S4, S6, S7 — migración `capture_tokens` (reemplazada por `20261219090000_capture_draft`, ver L11) + RPCs + pgTAP + MIGRACIONES.md (inline, Risk item 2) — commit: e7c2238 (+ fix de verify); pgTAP no corrido (worktree sin link a TEST)
- T2 S2-S4, S6, S7 — `POST /api/capture` + tests de la ruta (inline, Risk item 2) — commit: 40ba6f3 (+ fix de verify); RED observado antes
- T3 S5 — (retirada por L11: se usa la UI del #089) UI de tokens en Más › Seguridad + i18n (inline + worker por context backstop) — commits: 64dcf89 (v0.61.0), f97d5eb; capturas 375×812 y 1440×900 en demo (en demo la sección dice "no disponible")
- T4 S7 — checks, verificación, revisión, PR — lint 0 errores, tsc OK, suite completa verde, build OK; verify independiente con fixes

## Log

- L1 (tarjeta, verbatim): "Que algo externo (atajo de iOS, script, MCP) pueda crear borradores en PERZE con un **token personal**: solo escritura de borradores, revocable, sin sesión." Alcance: "**Sí:** tabla de tokens (hash, nunca en claro), `POST /api/capture` (monto, moneda, comercio, fecha, cuenta opcional) que crea un borrador, rate limit, UI de tokens." "**No:** lectura de datos con el token; el atajo en sí." Criterios: "Token revocado → 401; token de otro household no puede escribir", "Tests del endpoint (válido, inválido, revocado, payload malo)", "Build, lint, tipos y tests en verde".
- L2 Plan propuesto (corrida anterior): tabla `capture_tokens` con hash sha256 y RLS por dueño; RPC SECURITY DEFINER que valida token, membresía y cuenta del mismo hogar e inserta el borrador; `POST /api/capture` con Bearer, zod, 401/400/403/429/201; rate limit 30/min por token en la base; UI en Más › Seguridad. Preguntas abiertas: cuenta por defecto, `source`, ubicación UI, límite.
- L3 Marco (verbatim): "OK, va de la mano con ticket #89"
- L4 Decisiones técnicas (parent, sin humano en la corrida; las preguntas (b)-(e) no se respondieron):
  - Sin cuenta: criterio de `lastUsedAccount` del cliente acotado a la moneda pedida (movimiento con `created_at` más reciente, sin borradores ni patas de factura; si no hay, primera por `sort_order`); nunca una cuenta `payable`. Sin cuenta en esa moneda → 422. La moneda tiene que ser la de la cuenta (sin conversión en el servidor); otra moneda → 422.
  - `source`: el payload acepta `source` opcional `'shortcut' | 'mcp'` (default `'shortcut'`), porque #089 (MCP) usa el mismo endpoint.
  - UI en Más › Seguridad. Límite 30 capturas por minuto por token (ventana fija, con lock de fila).
  - El hash se calcula dentro de la base (la RPC recibe el token en claro por TLS): si la ruta pasara el hash, quien tenga los hashes podría llamar la RPC.
  - Sin service role: la ruta llama la RPC con la clave publicable (rol `anon`); la RPC es la única puerta y no devuelve datos salvo el id del borrador.
  - Comercio → `note`; `payee_id` solo si ya existe un payee del hogar con ese nombre (no se crean payees).
  - Fecha `YYYY-MM-DD` → `T12:00:00Z` (mismo criterio que el cliente). FX: cuenta en moneda base → identity; si no, `pending` (sin inventar cotización).
- L5 Sin humano en la corrida: entrega `feature-branch-chain` (commits por unidad en esta rama, un PR).
- L6 Verificación independiente (gentle-ai-verify, Risk item 2): S1, S3-S6 pass por inspección; S2 fail: (a) una fecha inexistente (`2026-02-30`) daba 500 → `z.iso.date()` y test; (b) la cuenta automática no replicaba `lastUsedAccount` (usaba `occurred_at`, incluía patas de factura y cuentas `payable`) → corregido, también se excluye `payable` en la cuenta explícita. No bloqueantes aplicados: el token en claro se limpia de la caché de la mutación al tocar Listo; el log de error de la RPC registra solo el código. pgTAP ampliado (viewer, revocación ajena, contador del rate limit, privilegio de columna) a 18 aserciones, sin correr: el worktree no está linkeado a TEST.
- L7 Re-verificación (gentle-ai-verify): S1-S6 pass; S7 fail: el fixture pgTAP degradaba al único owner a viewer (lo rechaza `enforce_household_role_changes`). Corregido: el viewer es un usuario aparte insertado como miembro `viewer` con un token sembrado. No bloqueante aplicado: `mutationFn` ya no devuelve el token (va directo al estado), así no queda en la caché de la mutación.
- L8 Revisión nativa (RDD, riesgo high, escalada item 2): pidió consentimiento humano; lineage no creado. La corrida es desatendida y nadie puede responderlo.
- L9 Marco (verbatim, en la tarjeta): "Siempre acepta la revision nativa"
- L10 Revisión nativa (lineage review-dedfd3f21e06d751, lentes risk y reliability): aprobada y cerrada sobre b325ab6. Hallazgos no bloqueantes, para otra tarjeta: R1-001 el borrador siempre queda `visibility = 'household'` aunque la cuenta sea privada o custom (la RLS de `transactions` igual exige ver la cuenta); R3-001 la UI no mira el booleano de `revoke_capture_token`; R3-002 el pgTAP de cuenta automática no tiene cuentas en competencia ni historial; R3-003 el pgTAP no prueba que el token vuelve a capturar cuando vence la ventana. El push sigue pidiendo confirmación interactiva de la política de seguridad de Gentle.
- L11 Marco (verbatim), ante el conflicto con PR #11 (#089, ya en main: misma versión de migración `20261212090000` y mismas funciones `create_capture_token`/`revoke_capture_token` con otro esquema): "Adaptar #13 sobre el modelo del #11". Se aplica así: gana el modelo del #11 (tabla, formato de token y RPC de tokens intactos); se borra `20261212090000_capture_tokens.sql` (nunca aplicada); migración nueva `20261219090000_capture_draft.sql` con solo el rate limit y `capture_draft`; sin nombre ni prefijo (la UI del #11 no los usa); `CaptureTokensSection` retirada, hay un único gestor de tokens (Más › Atajo de Apple Pay); pgTAP renumerado a `43_capture_draft.sql`. Decisión técnica: sin `account_id` se usa primero la cuenta por defecto del token si es de la moneda pedida (es la elección explícita del usuario y la misma que usa el atajo), y recién después `lastUsedAccount` acotado a la moneda (L4 sigue valiendo para ese segundo paso). Sin push `draft_received` en `capture_draft` y sin rate limit en `capture_wallet_expense` (fuera de alcance).
