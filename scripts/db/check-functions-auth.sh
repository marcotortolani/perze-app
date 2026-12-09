#!/usr/bin/env bash
# `pnpm db:check-functions-auth` — pruebas negativas de auth de las Edge
# Functions (#093).
#
# Las 7 funciones de sistema corren con `verify_jwt = false` y autorizan en
# el código (`supabase/functions/_shared/auth.ts`): si alguna quedara sin
# `authorize`, estaría abierta. Este script llama a las 8 funciones SIN una
# credencial válida y falla si alguna no responde como se espera.
#
# Modo por defecto (TEST): proyecto linkeado, que no puede ser producción.
#   casos: sin credencial · publishable en `apikey` y en Bearer · anon legacy
#   (si existe) en Bearer · JWT basura.
# Modo `--prod`: solo los casos que no necesitan ninguna key (sin credencial y
#   JWT basura), contra `SUPABASE_PROD_PROJECT_REF`. Lo corre Marco.
#
# NO hace `source` de `.env.local`: lee solo las keys públicas con
# `db_guard_env_value` y nunca imprime una variable, solo
# `función · caso · código HTTP`.
source "$(dirname "${BASH_SOURCE[0]}")/guard.sh"
cd "$DB_GUARD_ROOT"

mode="test"
[[ "${1:-}" == "--prod" ]] && mode="prod"

FUNCTIONS=(daily-fx-sync daily-price-sync daily-inflation-sync monthly-summary notify-access-request notify-invite-accepted send-push delete-user)
# JWT con forma válida pero firma inexistente.
JUNK_JWT="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwIn0.firma-invalida"
# `delete-user` parsea el body antes de autenticar: sin un `targetId` válido se
# quedaría en un 400 y nunca llegaría a la autenticación.
DELETE_USER_BODY='{"targetId":"00000000-0000-0000-0000-000000000000"}'

if [[ "$mode" == "prod" ]]; then
  ref="$(db_guard_prod_ref)"
  [[ -n "$ref" ]] || db_guard_fail "Falta SUPABASE_PROD_PROJECT_REF (en .env.local o en el entorno)."
  base_url="https://${ref}.supabase.co"
  echo "⚠️  PRODUCCIÓN ($ref): solo casos sin credencial y con JWT basura."
  publishable=""
  anon=""
else
  db_guard_require_not_prod
  url="$(db_guard_env_value NEXT_PUBLIC_SUPABASE_URL)"
  publishable="$(db_guard_env_value NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)"
  anon="$(db_guard_env_value NEXT_PUBLIC_SUPABASE_ANON_KEY)"
  [[ -n "$publishable" ]] || db_guard_fail "Falta NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local (la de TEST). Sin ella no se prueba el caso de la publishable."
  [[ -n "$url" ]] || db_guard_fail "Falta NEXT_PUBLIC_SUPABASE_URL en .env.local."
  url_ref="$(printf '%s' "$url" | sed -E -n 's#^https://([a-z0-9]+)\.supabase\.co/?$#\1#p')"
  linked="$(db_guard_linked_ref || true)"
  [[ -n "$url_ref" ]] || db_guard_fail "NEXT_PUBLIC_SUPABASE_URL no tiene la forma https://<ref>.supabase.co."
  [[ "$url_ref" == "$linked" ]] || db_guard_fail "El ref de NEXT_PUBLIC_SUPABASE_URL ($url_ref) no es el del proyecto linkeado ($linked). No pruebo un proyecto distinto del que se cree."
  base_url="https://${url_ref}.supabase.co"
fi

failures=0

# check <función> <caso> <esperados separados por espacio> [header ...]
check() {
  local fn="$1" case_name="$2" expected="$3"
  shift 3
  local body='{}'
  [[ "$fn" == "delete-user" ]] && body="$DELETE_USER_BODY"
  local args=() h
  for h in "$@"; do args+=(-H "$h"); done
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST \
    -H 'Content-Type: application/json' "${args[@]+"${args[@]}"}" \
    --data "$body" "$base_url/functions/v1/$fn" || true)"
  local ok="✗"
  local e
  for e in $expected; do [[ "$code" == "$e" ]] && ok="✓"; done
  [[ "$ok" == "✓" ]] || failures=$((failures + 1))
  printf '%s %s · %s · %s (esperado %s)\n' "$ok" "$fn" "$case_name" "$code" "${expected// /|}"
}

for fn in "${FUNCTIONS[@]}"; do
  # Solo `delete-user` mantiene `verify_jwt = true`, y el gateway deja pasar
  # tanto la anon legacy como la publishable (verificado en TEST): las
  # rechaza la RPC `admin_purge_user` con 401 o 403.
  anon_expected="401"
  [[ "$fn" == "delete-user" ]] && anon_expected="401 403"

  check "$fn" "sin credencial" "401"
  check "$fn" "JWT basura" "401" "Authorization: Bearer $JUNK_JWT"
  if [[ "$mode" == "test" ]]; then
    check "$fn" "publishable en apikey" "401" "apikey: $publishable"
    check "$fn" "publishable en Bearer" "$anon_expected" "Authorization: Bearer $publishable"
    if [[ -n "$anon" ]]; then
      check "$fn" "anon legacy en Bearer" "$anon_expected" "Authorization: Bearer $anon"
    fi
  fi
done

if [[ "$failures" -gt 0 ]]; then
  db_guard_fail "$failures caso(s) no dieron lo esperado: revisá config.toml y que cada función llame a authorize()."
fi
echo "✅ Todos los casos dieron lo esperado."
