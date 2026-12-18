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

# Sin link pero con SUPABASE_TEST_PROJECT_REF: el guard linkea TEST solo (copias nuevas, corridas de la factory).
# `supabase` falso: anota los argumentos y escribe el ref linkeado como lo hace `supabase link`.
fake="$tmp/fake-supabase"
cat > "$fake" <<'FAKE'
#!/usr/bin/env bash
echo "$*" >> "$DB_GUARD_ROOT/calls.log"
[[ "$1" == link ]] && mkdir -p "$DB_GUARD_ROOT/supabase/.temp" && printf '%s\n' "$3" > "$DB_GUARD_ROOT/supabase/.temp/project-ref"
exit 0
FAKE
chmod +x "$fake"

autolink() {
  local name="$1" want="$2" repo="$3" test_ref="$4" got
  printf 'SUPABASE_TEST_PROJECT_REF=%s\n' "$test_ref" >> "$repo/.env.local"
  ( unset SUPABASE_PROD_PROJECT_REF SUPABASE_TEST_PROJECT_REF; DB_GUARD_ROOT="$repo" DB_GUARD_SUPABASE="$fake" bash -c "source '$here/guard.sh'; db_guard_require_not_prod" ) > /dev/null 2>&1
  got=$?
  [[ "$got" -ne 0 ]] && got=1
  if [[ "$got" == "$want" ]]; then pass=$((pass + 1)); echo "ok   $name"; else fail=$((fail + 1)); echo "FAIL $name (esperaba $want, salió $got)"; fi
}

repo="$(make_repo autolink '' bbbbbbbbbbbbbbbbbbbb)"
autolink "sin link + SUPABASE_TEST_PROJECT_REF: linkea TEST y deja seguir" 0 "$repo" aaaaaaaaaaaaaaaaaaaa
if [[ "$(tr -d '[:space:]' < "$repo/supabase/.temp/project-ref")" == aaaaaaaaaaaaaaaaaaaa ]] && grep -q '^link --project-ref aaaaaaaaaaaaaaaaaaaa' "$repo/calls.log"; then
  pass=$((pass + 1)); echo "ok   el link quedó en el ref de TEST"
else fail=$((fail + 1)); echo "FAIL el link no quedó en el ref de TEST"; fi

repo="$(make_repo autoprod '' bbbbbbbbbbbbbbbbbbbb)"
autolink "SUPABASE_TEST_PROJECT_REF igual a producción: se niega" 1 "$repo" bbbbbbbbbbbbbbbbbbbb
if [[ ! -e "$repo/calls.log" ]]; then pass=$((pass + 1)); echo "ok   ...y no corre supabase link"; else fail=$((fail + 1)); echo "FAIL corrió supabase link con el ref de producción"; fi

# Un repo ya linkeado no se re-linkea aunque haya SUPABASE_TEST_PROJECT_REF.
repo="$(make_repo linked aaaaaaaaaaaaaaaaaaaa bbbbbbbbbbbbbbbbbbbb)"
autolink "ya linkeado: no vuelve a linkear" 0 "$repo" cccccccccccccccccccc
if [[ ! -e "$repo/calls.log" ]]; then pass=$((pass + 1)); echo "ok   ...y no corre supabase link"; else fail=$((fail + 1)); echo "FAIL re-linkeó un repo ya linkeado"; fi

# db:test con un número que no corresponde a ningún archivo: lo dice claro y falla, sin llamar a supabase.
repo="$(make_repo notest aaaaaaaaaaaaaaaaaaaa bbbbbbbbbbbbbbbbbbbb)"
mkdir -p "$repo/supabase/tests/database" && echo 'select 1;' > "$repo/supabase/tests/database/00_setup.sql"
msg="$( ( unset SUPABASE_PROD_PROJECT_REF; DB_GUARD_ROOT="$repo" DB_GUARD_SUPABASE="$fake" bash "$here/test.sh" 99 ) 2>&1 )"; code=$?
if [[ "$code" -ne 0 && "$msg" == *"No hay ningún test que empiece con 99"* && ! -e "$repo/calls.log" ]]; then
  pass=$((pass + 1)); echo "ok   db:test con un número sin archivo: avisa y falla"
else fail=$((fail + 1)); echo "FAIL db:test con un número sin archivo (salida: $msg)"; fi

echo "$pass ok, $fail fallidos"
[[ "$fail" -eq 0 ]]
