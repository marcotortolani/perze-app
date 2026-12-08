#!/usr/bin/env bash
# Test del guard de entorno (#094). Corre contra repos falsos en una carpeta
# temporal: nunca toca Supabase ni el `.env.local` real.
#
# Uso: bash scripts/db/guard.test.sh
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
pass=0
fail=0

# Arma un repo falso con un ref linkeado y (opcional) el ref de prod en .env.local.
make_repo() {
  local dir="$tmp/$1" linked="$2" prod="$3"
  mkdir -p "$dir/supabase/.temp"
  [[ -n "$linked" ]] && printf '%s\n' "$linked" > "$dir/supabase/.temp/project-ref"
  [[ -n "$prod" ]] && printf 'OTRA=1\nSUPABASE_PROD_PROJECT_REF=%s\n' "$prod" > "$dir/.env.local"
  printf '%s' "$dir"
}

# expect <nombre> <0|1> <repo> — corre el guard y compara el código de salida.
expect() {
  local name="$1" want="$2" repo="$3" got
  ( unset SUPABASE_PROD_PROJECT_REF; DB_GUARD_ROOT="$repo" bash -c "source '$here/guard.sh'; db_guard_require_not_prod" ) > /dev/null 2>&1
  got=$?
  [[ "$got" -ne 0 ]] && got=1
  if [[ "$got" == "$want" ]]; then pass=$((pass + 1)); echo "ok   $name"; else fail=$((fail + 1)); echo "FAIL $name (esperaba $want, salió $got)"; fi
}

expect "linkeado a TEST: deja seguir"            0 "$(make_repo test aaaaaaaaaaaaaaaaaaaa bbbbbbbbbbbbbbbbbbbb)"
expect "linkeado a PRODUCCIÓN: se niega"         1 "$(make_repo prod bbbbbbbbbbbbbbbbbbbb bbbbbbbbbbbbbbbbbbbb)"
expect "sin SUPABASE_PROD_PROJECT_REF: se niega" 1 "$(make_repo noprod aaaaaaaaaaaaaaaaaaaa '')"
expect "sin proyecto linkeado: se niega"         1 "$(make_repo nolink '' bbbbbbbbbbbbbbbbbbbb)"

# La variable de entorno pisa a .env.local (CI o una terminal puntual).
repo="$(make_repo envwins aaaaaaaaaaaaaaaaaaaa '')"
if ( SUPABASE_PROD_PROJECT_REF=aaaaaaaaaaaaaaaaaaaa DB_GUARD_ROOT="$repo" bash -c "source '$here/guard.sh'; db_guard_require_not_prod" ) > /dev/null 2>&1; then
  fail=$((fail + 1)); echo "FAIL ref de prod por variable de entorno: debió negarse"
else
  pass=$((pass + 1)); echo "ok   ref de prod por variable de entorno: se niega"
fi

echo "$pass ok, $fail fallidos"
[[ "$fail" -eq 0 ]]
