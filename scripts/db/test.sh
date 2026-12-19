#!/usr/bin/env bash
# `pnpm db:test` — corre los tests pgTAP de supabase/tests/database contra
# el proyecto linkeado, que tiene que ser TEST (#094).
#
# Sin Docker no existe `supabase test db`: cada archivo corre con
# `supabase db query --linked -f`, dentro de BEGIN…ROLLBACK, y devuelve sus
# líneas TAP en JSON (ver 00_setup.sql, tests.log). Acá se cuentan
# `ok` / `not ok` contra el plan de cada archivo.
#
# Uso: pnpm db:test            → todos
#      pnpm db:test 25 31      → solo los archivos que empiezan así
source "$(dirname "${BASH_SOURCE[0]}")/guard.sh"
cd "$DB_GUARD_ROOT"
db_guard_require_not_prod

out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
failed=0

files=()
if [[ $# -eq 0 ]]; then
  files=(supabase/tests/database/*.sql)
else
  files=(supabase/tests/database/00_setup.sql)
  for prefix in "$@"; do
    matches=(supabase/tests/database/"$prefix"*.sql)
    [[ -e "${matches[0]}" ]] || { echo "✗ No hay ningún test que empiece con $prefix en supabase/tests/database/ (¿estás en la rama que lo agrega?)"; exit 1; }
    files+=("${matches[@]}")
  done
fi

for f in "${files[@]}"; do
  name="$(basename "$f" .sql)"
  if ! "$DB_GUARD_SUPABASE" db query --linked -f "$f" > "$out/$name.json" 2>&1; then
    echo "✗ $name — error al ejecutar:"
    grep -o '"message":"[^"]*"' "$out/$name.json" | head -n 1
    failed=1
    continue
  fi
  [[ "$name" == "00_setup" ]] && { echo "· $name"; continue; }
  ok=$(grep -cE '"line": "ok [0-9]+' "$out/$name.json" || true)
  # `not ok … # TODO` es un fallo conocido declarado con todo() de pgTAP: no
  # rompe la corrida, pero se lista para que no quede olvidado.
  nok=$(grep -E '"line": "not ok' "$out/$name.json" | grep -vc '# TODO' || true)
  todo=$(grep -E '"line": "not ok' "$out/$name.json" | grep -c '# TODO' || true)
  plan=$(grep -oE '"line": "1\.\.[0-9]+' "$out/$name.json" | grep -oE '[0-9]+$' || true)
  if [[ "$nok" -eq 0 && -n "$plan" && $((ok + todo)) -eq "$plan" ]]; then
    echo "✓ $name ($ok/$plan)$([[ "$todo" -gt 0 ]] && echo ", $todo TODO conocido")"
    grep -oE '"line": "not ok[^"]*' "$out/$name.json" | sed 's/"line": "/    /' || true
  else
    echo "✗ $name ($ok/${plan:-?}, $nok fallidos)"
    grep -oE '"line": "not ok[^"]*' "$out/$name.json" | sed 's/"line": "/    /' || true
    failed=1
  fi
done

exit "$failed"
