#!/usr/bin/env bash
# Guard de entorno para los comandos `pnpm db:*` (#094).
#
# Hay dos proyectos de Supabase: producción (datos reales) y DEV/TEST. El
# repo queda linkeado (`supabase link`) al de TEST, y todo comando que
# escribe en la base pasa por acá antes de tocar nada. Si el proyecto
# linkeado es el de producción, el comando se niega: un `db push`, un seed o
# un reset contra producción por error no tiene vuelta atrás.
#
# El ref de producción se lee de `SUPABASE_PROD_PROJECT_REF` (entorno o
# `.env.local`). Si no está definido, el guard falla cerrado: sin saber cuál
# es producción no hay forma de garantizar que no se la está tocando.
#
# Se usa con `source scripts/db/guard.sh` desde los otros scripts.

set -euo pipefail

DB_GUARD_ROOT="${DB_GUARD_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
# CLI de Supabase (los tests lo reemplazan por uno falso).
DB_GUARD_SUPABASE="${DB_GUARD_SUPABASE:-supabase}"

# Lee una sola clave de `.env.local` sin evaluar el archivo entero (tiene
# secretos que no hace falta cargar en el entorno de cada comando).
db_guard_env_value() {
  local key="$1" file="$DB_GUARD_ROOT/.env.local"
  [[ -f "$file" ]] || return 0
  # `|| true`: con pipefail, una clave ausente cortaría al script que la pide.
  grep -E "^${key}=" "$file" | tail -n 1 | cut -d= -f2- | tr -d '"'"'" || true
}

db_guard_prod_ref() {
  local ref="${SUPABASE_PROD_PROJECT_REF:-}"
  [[ -n "$ref" ]] || ref="$(db_guard_env_value SUPABASE_PROD_PROJECT_REF)"
  printf '%s' "$ref"
}

db_guard_linked_ref() {
  local file="$DB_GUARD_ROOT/supabase/.temp/project-ref"
  # `|| true`: sin link devuelve vacío; con `set -e` un estado 1 cortaría antes de poder linkear TEST.
  [[ -f "$file" ]] && tr -d '[:space:]' < "$file" || true
}

db_guard_test_ref() {
  local ref="${SUPABASE_TEST_PROJECT_REF:-}"
  [[ -n "$ref" ]] || ref="$(db_guard_env_value SUPABASE_TEST_PROJECT_REF)"
  printf '%s' "$ref"
}

db_guard_fail() {
  echo "✋ $1" >&2
  exit 1
}

# Corta si el proyecto linkeado es producción (o si no se puede saber).
db_guard_require_not_prod() {
  local prod linked
  prod="$(db_guard_prod_ref)"
  linked="$(db_guard_linked_ref)"
  [[ -n "$prod" ]] || db_guard_fail "Falta SUPABASE_PROD_PROJECT_REF (en .env.local o en el entorno). Sin saber cuál es producción, no corro nada."
  # Una copia nueva del repo (worktree, corrida de la factory) no trae el link: `supabase/.temp` no está en git.
  # Con SUPABASE_TEST_PROJECT_REF se linkea sola a TEST, nunca a producción.
  if [[ -z "$linked" ]]; then
    local test_ref
    test_ref="$(db_guard_test_ref)"
    if [[ -n "$test_ref" ]]; then
      [[ "$test_ref" != "$prod" ]] || db_guard_fail "SUPABASE_TEST_PROJECT_REF ($test_ref) es PRODUCCIÓN. No linkeo."
      echo "🔗 Sin proyecto linkeado: linkeo TEST ($test_ref)"
      (cd "$DB_GUARD_ROOT" && "$DB_GUARD_SUPABASE" link --project-ref "$test_ref" < /dev/null) >&2 || db_guard_fail "No pude linkear TEST ($test_ref)."
      linked="$(db_guard_linked_ref)"
    fi
  fi
  [[ -n "$linked" ]] || db_guard_fail "No hay proyecto linkeado. Corré: supabase link --project-ref <ref de TEST>, o poné SUPABASE_TEST_PROJECT_REF en .env.local"
  [[ "$linked" != "$prod" ]] || db_guard_fail "El proyecto linkeado ($linked) es PRODUCCIÓN. Este comando es solo para TEST. Para producción: pnpm db:push:prod"
  echo "🧪 Proyecto linkeado: $linked (no es producción)"
}
